const fs = require('fs');
const path = require('path');
const csv = require('csv-stringify');
const Order = require('../models/Order');
const JobResult = require('../models/JobResult');
const s3Uploader = require('../utils/s3Uploader');

/**
 * CSV Export Worker - Processes large CSV export jobs
 * @param {Object} job - Bull job object
 * @returns {Promise<Object>} Job result
 */
module.exports = async function exportWorker(job) {
  const { filters = {}, adminId, requestId, options = {} } = job.data;
  const jobId = job.id;
  
  let jobResult = null;
  let outputPath = null;
  let writeStream = null;
  let csvStream = null;
  let totalRecords = 0;
  let processedRecords = 0;
  
  try {
    console.log(`📊 Starting CSV export job ${jobId} for admin ${adminId}`);
    
    // Find or create job result record
    jobResult = await JobResult.findOneAndUpdate(
      { jobId },
      {
        jobId,
        type: 'export-csv',
        adminId,
        filters,
        options,
        status: 'active'
      },
      { upsert: true, new: true }
    );
    
    await jobResult.markStarted();
    await jobResult.addLog('info', 'CSV export job started', { filters, options });
    
    // Update job progress
    await job.progress(5);
    
    // Build MongoDB query from filters
    const query = buildOrderQuery(filters);
    console.log(`📋 Export query:`, JSON.stringify(query));
    
    // Get total count for progress tracking
    totalRecords = await Order.countDocuments(query);
    await jobResult.updateProgress(0, totalRecords, `Found ${totalRecords} orders to export`);
    
    if (totalRecords === 0) {
      await jobResult.markCompleted({
        recordsProcessed: 0,
        recordsTotal: 0,
        summary: { message: 'No orders found matching filters' }
      });
      
      return { success: true, recordsProcessed: 0, message: 'No orders found' };
    }
    
    // Generate unique filename
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `orders-export-${timestamp}-${jobId}.csv`;
    
    // Determine output location (S3 or local)
    const useS3 = s3Uploader.isConfigured;
    let s3Key = null;
    
    if (useS3) {
      s3Key = `exports/${filename}`;
      console.log(`☁️ Will upload to S3: ${s3Key}`);
    } else {
      outputPath = s3Uploader.getLocalPath(filename);
      console.log(`💾 Will save locally: ${outputPath}`);
    }
    
    // Set up CSV stream
    const csvOptions = {
      header: true,
      columns: getCsvColumns(options.includeFields),
      cast: {
        date: (value) => value ? value.toISOString() : '',
        object: (value) => typeof value === 'object' ? JSON.stringify(value) : String(value || ''),
        boolean: (value) => value ? 'Yes' : 'No'
      }
    };
    
    csvStream = csv(csvOptions);
    
    // Set up output stream
    if (useS3) {
      // For S3, we'll use a pipeline to upload the stream directly
      const uploadPromise = s3Uploader.uploadStream(csvStream, s3Key, {
        contentType: 'text/csv',
        metadata: {
          jobId,
          adminId: adminId.toString(),
          totalRecords: totalRecords.toString(),
          filters: JSON.stringify(filters)
        }
      });
      
      // Process orders and write to CSV stream
      await processOrdersToStream(csvStream, query, job, jobResult, totalRecords);
      
      // Wait for S3 upload to complete
      const uploadResult = await uploadPromise;
      
      await jobResult.markCompleted({
        resultUrl: uploadResult.downloadUrl,
        downloadUrl: uploadResult.downloadUrl,
        fileKey: uploadResult.key,
        fileName: filename,
        recordsProcessed: processedRecords,
        recordsTotal: totalRecords,
        summary: {
          bucket: uploadResult.bucket,
          s3Key: uploadResult.key,
          downloadExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 hours
        }
      });
      
    } else {
      // For local storage
      writeStream = fs.createWriteStream(outputPath);
      csvStream.pipe(writeStream);
      
      await processOrdersToStream(csvStream, query, job, jobResult, totalRecords);
      
      // Get file stats
      const stats = fs.statSync(outputPath);
      
      await jobResult.markCompleted({
        resultUrl: `/api/jobs/${jobId}/download`,
        downloadUrl: `/api/jobs/${jobId}/download`,
        fileName: filename,
        fileSize: stats.size,
        recordsProcessed: processedRecords,
        recordsTotal: totalRecords,
        summary: {
          localPath: outputPath,
          fileSize: stats.size
        }
      });
    }
    
    await jobResult.addLog('info', 'CSV export completed successfully', {
      recordsProcessed: processedRecords,
      recordsTotal: totalRecords,
      useS3
    });
    
    console.log(`✅ CSV export job ${jobId} completed: ${processedRecords}/${totalRecords} records`);
    
    return {
      success: true,
      recordsProcessed: processedRecords,
      recordsTotal: totalRecords,
      fileName: filename,
      downloadUrl: jobResult.result.downloadUrl
    };
    
  } catch (error) {
    console.error(`❌ CSV export job ${jobId} failed:`, error);
    
    // Clean up partial files
    if (outputPath && fs.existsSync(outputPath)) {
      try {
        fs.unlinkSync(outputPath);
      } catch (cleanupError) {
        console.error(`Failed to cleanup partial file ${outputPath}:`, cleanupError);
      }
    }
    
    if (jobResult) {
      await jobResult.markFailed(error, job.attemptsMade);
      await jobResult.addLog('error', 'CSV export failed', {
        error: error.message,
        stack: error.stack,
        processedRecords: processedRecords
      });
    }
    
    throw error;
  } finally {
    // Close streams
    if (csvStream && !csvStream.destroyed) {
      csvStream.end();
    }
    if (writeStream && !writeStream.destroyed) {
      writeStream.end();
    }
  }
  
  /**
   * Process orders and write to CSV stream
   */
  async function processOrdersToStream(stream, query, job, jobResult, totalRecords) {
    const batchSize = 100;
    let skip = 0;
    processedRecords = 0;
    
    while (true) {
      // Check for job cancellation
      const jobData = await job.getState();
      if (jobData === 'failed' || jobData === 'cancelled') {
        console.log(`⚠️ Job ${jobId} cancelled during processing`);
        break;
      }
      
      // Fetch batch of orders
      const orders = await Order.find(query)
        .populate('customer', 'name email phone')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(batchSize)
        .lean();
      
      if (orders.length === 0) {
        break;
      }
      
      // Write orders to CSV stream
      for (const order of orders) {
        const csvRow = formatOrderForCsv(order);
        stream.write(csvRow);
        processedRecords++;
      }
      
      // Update progress
      const progressPercent = Math.min(95, Math.round((processedRecords / totalRecords) * 100));
      await job.progress(progressPercent);
      
      await jobResult.updateProgress(
        processedRecords,
        totalRecords,
        `Processed ${processedRecords}/${totalRecords} orders`
      );
      
      skip += batchSize;
      
      // Log progress every 1000 records
      if (processedRecords % 1000 === 0) {
        await jobResult.addLog('info', `Progress update: ${processedRecords}/${totalRecords} orders processed`);
      }
    }
    
    // End the stream
    stream.end();
    
    // Final progress update
    await job.progress(100);
  }
};

/**
 * Build MongoDB query from filters
 */
function buildOrderQuery(filters) {
  const query = {};
  
  // Date range filter
  if (filters.startDate || filters.endDate) {
    query.createdAt = {};
    if (filters.startDate) {
      query.createdAt.$gte = new Date(filters.startDate);
    }
    if (filters.endDate) {
      query.createdAt.$lte = new Date(filters.endDate);
    }
  }
  
  // Status filter
  if (filters.status && filters.status !== 'all') {
    query.status = filters.status;
  }
  
  // Customer email filter
  if (filters.customerEmail) {
    query['customer.email'] = new RegExp(filters.customerEmail, 'i');
  }
  
  // Total amount range
  if (filters.minTotal || filters.maxTotal) {
    query.total = {};
    if (filters.minTotal) {
      query.total.$gte = parseFloat(filters.minTotal);
    }
    if (filters.maxTotal) {
      query.total.$lte = parseFloat(filters.maxTotal);
    }
  }
  
  // Payment status
  if (filters.paymentStatus) {
    query.paymentStatus = filters.paymentStatus;
  }
  
  // Soft delete filter (exclude deleted orders unless specifically requested)
  if (!filters.includeDeleted) {
    query.$or = [
      { deleted: { $exists: false } },
      { deleted: false }
    ];
  }
  
  return query;
}

/**
 * Get CSV column configuration
 */
function getCsvColumns(includeFields = []) {
  const allColumns = {
    orderId: 'Order ID',
    orderNumber: 'Order Number',
    createdAt: 'Order Date',
    status: 'Status',
    paymentStatus: 'Payment Status',
    total: 'Total Amount',
    currency: 'Currency',
    customerName: 'Customer Name',
    customerEmail: 'Customer Email',
    customerPhone: 'Customer Phone',
    shippingAddress: 'Shipping Address',
    billingAddress: 'Billing Address',
    itemCount: 'Item Count',
    items: 'Order Items',
    paymentMethod: 'Payment Method',
    notes: 'Notes',
    updatedAt: 'Last Updated'
  };
  
  // If specific fields are requested, use only those
  if (includeFields.length > 0) {
    const columns = {};
    for (const field of includeFields) {
      if (allColumns[field]) {
        columns[field] = allColumns[field];
      }
    }
    return columns;
  }
  
  return allColumns;
}

/**
 * Format order object for CSV output
 */
function formatOrderForCsv(order) {
  return {
    orderId: order._id.toString(),
    orderNumber: order.orderNumber || order._id.toString().slice(-8).toUpperCase(),
    createdAt: order.createdAt,
    status: order.status,
    paymentStatus: order.paymentStatus || 'unknown',
    total: order.total,
    currency: order.currency || 'USD',
    customerName: order.customer?.name || order.customerInfo?.name || 'Unknown',
    customerEmail: order.customer?.email || order.customerInfo?.email || 'Unknown',
    customerPhone: order.customer?.phone || order.customerInfo?.phone || 'Unknown',
    shippingAddress: formatAddress(order.shippingAddress),
    billingAddress: formatAddress(order.billingAddress),
    itemCount: order.items?.length || 0,
    items: order.items?.map(item => 
      `${item.productName || item.name} (${item.quantity}x @ ${item.price})`
    ).join('; ') || '',
    paymentMethod: order.paymentMethod || 'unknown',
    notes: order.notes || '',
    updatedAt: order.updatedAt
  };
}

/**
 * Format address object for CSV
 */
function formatAddress(address) {
  if (!address) return '';
  
  const parts = [
    address.street,
    address.city,
    address.state,
    address.zipCode,
    address.country
  ].filter(Boolean);
  
  return parts.join(', ');
}