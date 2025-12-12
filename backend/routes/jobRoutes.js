const express = require('express');
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const { exportCsvQueue, bulkDeleteQueue, emailBroadcastQueue } = require('../queues/queues');
const JobResult = require('../models/JobResult');
const s3Uploader = require('../utils/s3Uploader');
const { verifyAdmin } = require('../middleware/adminAuth');

const router = express.Router();

// Middleware to validate job IDs
const validateJobId = (req, res, next) => {
  const { id } = req.params;
  if (!id || typeof id !== 'string') {
    return res.status(400).json({
      success: false,
      message: 'Valid job ID is required'
    });
  }
  next();
};

/**
 * POST /jobs/export-csv
 * Create a new CSV export job
 */
router.post('/export-csv', verifyAdmin, async (req, res) => {
  try {
    const { filters = {}, options = {} } = req.body;
    const adminId = req.admin.id;
    
    // Validate filters
    if (typeof filters !== 'object') {
      return res.status(400).json({
        success: false,
        message: 'Filters must be an object'
      });
    }
    
    // Add the job to the queue
    const job = await exportCsvQueue.add('export-orders', {
      filters,
      adminId,
      requestId: `export-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      options
    }, {
      removeOnComplete: 20,
      removeOnFail: 10,
      attempts: 2
    });
    
    console.log(`📊 Created CSV export job ${job.id} for admin ${adminId}`);
    
    res.json({
      success: true,
      message: 'CSV export job created',
      jobId: job.id,
      statusUrl: `/api/jobs/${job.id}/status`,
      downloadUrl: `/api/jobs/${job.id}/download`
    });
    
  } catch (error) {
    console.error('Failed to create CSV export job:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create export job',
      error: error.message
    });
  }
});

/**
 * POST /jobs/bulk-delete
 * Create a new bulk delete job
 */
router.post('/bulk-delete', verifyAdmin, async (req, res) => {
  try {
    const { ids = [], options = {} } = req.body;
    const adminId = req.admin.id;
    
    // Validate input
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'IDs array is required and must not be empty'
      });
    }
    
    if (ids.length > 50000) {
      return res.status(400).json({
        success: false,
        message: 'Maximum 50,000 IDs allowed per job'
      });
    }
    
    // Validate ID format
    const invalidIds = ids.filter(id => !mongoose.Types.ObjectId.isValid(id));
    if (invalidIds.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid ObjectId format in IDs: ${invalidIds.slice(0, 5).join(', ')}${invalidIds.length > 5 ? '...' : ''}`
      });
    }
    
    // Add the job to the queue
    const job = await bulkDeleteQueue.add('bulk-delete-orders', {
      ids,
      adminId,
      options: {
        permanent: options.permanent === true,
        reason: options.reason || 'Bulk deletion via admin interface',
        chunkSize: Math.min(options.chunkSize || 500, 1000)
      }
    }, {
      removeOnComplete: 15,
      removeOnFail: 10,
      attempts: 3
    });
    
    console.log(`🗑️ Created bulk delete job ${job.id} for ${ids.length} orders (permanent: ${options.permanent})`);
    
    res.json({
      success: true,
      message: 'Bulk delete job created',
      jobId: job.id,
      statusUrl: `/api/jobs/${job.id}/status`,
      totalIds: ids.length,
      options: job.data.options
    });
    
  } catch (error) {
    console.error('Failed to create bulk delete job:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create bulk delete job',
      error: error.message
    });
  }
});

/**
 * POST /jobs/email-broadcast
 * Create a new email broadcast job
 */
router.post('/email-broadcast', verifyAdmin, async (req, res) => {
  try {
    const { recipients = [], subject, template, templateData = {}, options = {} } = req.body;
    const adminId = req.admin.id;
    
    // Validate input
    if (!Array.isArray(recipients) || recipients.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Recipients array is required and must not be empty'
      });
    }
    
    if (!subject || typeof subject !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Subject is required'
      });
    }
    
    if (!template || typeof template !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Template name is required'
      });
    }
    
    if (recipients.length > 10000) {
      return res.status(400).json({
        success: false,
        message: 'Maximum 10,000 recipients allowed per job'
      });
    }
    
    // Add the job to the queue
    const job = await emailBroadcastQueue.add('send-bulk-email', {
      recipients,
      subject,
      template,
      templateData,
      adminId,
      options: {
        batchSize: Math.min(options.batchSize || 50, 100),
        delayBetweenBatches: options.delayBetweenBatches || 1000,
        from: options.from || process.env.EMAIL_FROM
      }
    }, {
      removeOnComplete: 50,
      removeOnFail: 20,
      attempts: 3
    });
    
    console.log(`📧 Created email broadcast job ${job.id} for ${recipients.length} recipients`);
    
    res.json({
      success: true,
      message: 'Email broadcast job created',
      jobId: job.id,
      statusUrl: `/api/jobs/${job.id}/status`,
      totalRecipients: recipients.length,
      subject,
      template
    });
    
  } catch (error) {
    console.error('Failed to create email broadcast job:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create email broadcast job',
      error: error.message
    });
  }
});

/**
 * GET /jobs/:id/status
 * Get job status and progress
 */
router.get('/:id/status', verifyAdmin, validateJobId, async (req, res) => {
  try {
    const { id } = req.params;
    const adminId = req.admin.id;
    
    // Get job from queue
    const queues = [exportCsvQueue, bulkDeleteQueue, emailBroadcastQueue];
    let job = null;
    let queueName = null;
    
    for (const queue of queues) {
      job = await queue.getJob(id);
      if (job) {
        queueName = queue.name;
        break;
      }
    }
    
    if (!job) {
      return res.status(404).json({
        success: false,
        message: 'Job not found'
      });
    }
    
    // Get job state and progress
    const state = await job.getState();
    const progress = job.progress();
    
    // Get job result from database
    const jobResult = await JobResult.findOne({ jobId: id });
    
    // Check if admin has access to this job
    if (jobResult && jobResult.adminId.toString() !== adminId && req.admin.role !== 'super-admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied to this job'
      });
    }
    
    const response = {
      success: true,
      jobId: id,
      status: state,
      progress: typeof progress === 'object' ? progress : { percentage: progress || 0 },
      queue: queueName,
      createdAt: new Date(job.timestamp),
      data: {
        type: job.name,
        options: job.data.options
      }
    };
    
    // Add timing information
    if (job.processedOn) {
      response.startedAt = new Date(job.processedOn);
    }
    if (job.finishedOn) {
      response.finishedAt = new Date(job.finishedOn);
      response.duration = job.finishedOn - (job.processedOn || job.timestamp);
    }
    
    // Add result information if available
    if (jobResult) {
      response.result = {
        recordsProcessed: jobResult.result.recordsProcessed || 0,
        recordsTotal: jobResult.result.recordsTotal || 0,
        downloadUrl: jobResult.result.downloadUrl,
        fileName: jobResult.result.fileName,
        fileSize: jobResult.result.fileSize,
        summary: jobResult.result.summary
      };
      
      response.logs = jobResult.logs.slice(-10); // Last 10 log entries
      response.progress = jobResult.progress;
    }
    
    // Add error information if failed
    if (state === 'failed' && job.failedReason) {
      response.error = {
        message: job.failedReason,
        failedAt: new Date(job.finishedOn),
        attemptsMade: job.attemptsMade
      };
    }
    
    res.json(response);
    
  } catch (error) {
    console.error('Failed to get job status:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get job status',
      error: error.message
    });
  }
});

/**
 * GET /jobs/:id/download
 * Download job result file
 */
router.get('/:id/download', verifyAdmin, validateJobId, async (req, res) => {
  try {
    const { id } = req.params;
    const adminId = req.admin.id;
    
    // Get job result from database
    const jobResult = await JobResult.findOne({ jobId: id });
    
    if (!jobResult) {
      return res.status(404).json({
        success: false,
        message: 'Job result not found'
      });
    }
    
    // Check if admin has access
    if (jobResult.adminId.toString() !== adminId && req.admin.role !== 'super-admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied to this job result'
      });
    }
    
    // Check if job is completed
    if (jobResult.status !== 'completed') {
      return res.status(400).json({
        success: false,
        message: `Job is not completed. Current status: ${jobResult.status}`
      });
    }
    
    // Check if download URL exists
    if (!jobResult.result.downloadUrl) {
      return res.status(404).json({
        success: false,
        message: 'Download URL not available for this job'
      });
    }
    
    try {
      // If S3 is configured, redirect to presigned URL
      if (s3Uploader.isConfigured && jobResult.result.fileKey) {
        const downloadUrl = await s3Uploader.getPresignedUrl(jobResult.result.fileKey, 3600); // 1 hour
        return res.redirect(downloadUrl);
      }
      
      // For local files, serve directly
      const fileName = jobResult.result.fileName;
      const filePath = s3Uploader.getLocalPath(fileName);
      
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({
          success: false,
          message: 'Result file not found on server'
        });
      }
      
      // Set appropriate headers
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.setHeader('Content-Type', 'application/octet-stream');
      
      // Get file size for Content-Length header
      const stats = fs.statSync(filePath);
      res.setHeader('Content-Length', stats.size);
      
      // Stream the file
      const fileStream = fs.createReadStream(filePath);
      fileStream.pipe(res);
      
      fileStream.on('error', (error) => {
        console.error('File stream error:', error);
        if (!res.headersSent) {
          res.status(500).json({
            success: false,
            message: 'Error streaming file'
          });
        }
      });
      
    } catch (downloadError) {
      console.error('Download error:', downloadError);
      res.status(500).json({
        success: false,
        message: 'Failed to generate download',
        error: downloadError.message
      });
    }
    
  } catch (error) {
    console.error('Failed to process download request:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to process download request',
      error: error.message
    });
  }
});

/**
 * POST /jobs/:id/cancel
 * Cancel a running or queued job
 */
router.post('/:id/cancel', verifyAdmin, validateJobId, async (req, res) => {
  try {
    const { id } = req.params;
    const adminId = req.admin.id;
    
    // Find the job in queues
    const queues = [exportCsvQueue, bulkDeleteQueue, emailBroadcastQueue];
    let job = null;
    let queueName = null;
    
    for (const queue of queues) {
      job = await queue.getJob(id);
      if (job) {
        queueName = queue.name;
        break;
      }
    }
    
    if (!job) {
      return res.status(404).json({
        success: false,
        message: 'Job not found'
      });
    }
    
    // Check if admin has access
    const jobResult = await JobResult.findOne({ jobId: id });
    if (jobResult && jobResult.adminId.toString() !== adminId && req.admin.role !== 'super-admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied to cancel this job'
      });
    }
    
    // Check if job can be cancelled
    const state = await job.getState();
    if (state === 'completed') {
      return res.status(400).json({
        success: false,
        message: 'Cannot cancel completed job'
      });
    }
    
    if (state === 'failed') {
      return res.status(400).json({
        success: false,
        message: 'Job already failed'
      });
    }
    
    // Cancel the job
    await job.remove();
    
    // Update job result if exists
    if (jobResult) {
      await jobResult.markCancelled();
      await jobResult.addLog('info', 'Job cancelled by admin', { adminId });
    }
    
    console.log(`🛑 Job ${id} cancelled by admin ${adminId}`);
    
    res.json({
      success: true,
      message: 'Job cancelled successfully',
      jobId: id,
      cancelledAt: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('Failed to cancel job:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to cancel job',
      error: error.message
    });
  }
});

/**
 * GET /jobs/list
 * List jobs for admin with pagination
 */
router.get('/list', verifyAdmin, async (req, res) => {
  try {
    const adminId = req.admin.id;
    const {
      page = 1,
      limit = 20,
      status,
      type,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;
    
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const limitNum = Math.min(parseInt(limit), 100); // Max 100 results per page
    
    const options = {
      limit: limitNum,
      skip,
      sortBy,
      sortOrder: sortOrder === 'desc' ? -1 : 1,
      status,
      type
    };
    
    // Get jobs for admin (or all if super-admin)
    const query = req.admin.role === 'super-admin' ? {} : { adminId };
    if (status) query.status = status;
    if (type) query.type = type;
    
    const jobs = await JobResult.find(query)
      .sort({ [sortBy]: options.sortOrder })
      .limit(limitNum)
      .skip(skip)
      .populate('adminId', 'name email')
      .lean();
    
    const totalJobs = await JobResult.countDocuments(query);
    
    const response = {
      success: true,
      jobs: jobs.map(job => ({
        jobId: job.jobId,
        type: job.type,
        status: job.status,
        progress: job.progress,
        admin: job.adminId?.name || 'Unknown',
        createdAt: job.createdAt,
        startedAt: job.timing?.startedAt,
        finishedAt: job.timing?.finishedAt,
        duration: job.timing?.duration,
        recordsProcessed: job.result?.recordsProcessed || 0,
        recordsTotal: job.result?.recordsTotal || 0,
        downloadUrl: job.result?.downloadUrl,
        hasError: Boolean(job.error?.message)
      })),
      pagination: {
        page: parseInt(page),
        limit: limitNum,
        total: totalJobs,
        pages: Math.ceil(totalJobs / limitNum)
      }
    };
    
    res.json(response);
    
  } catch (error) {
    console.error('Failed to list jobs:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to list jobs',
      error: error.message
    });
  }
});

module.exports = router;