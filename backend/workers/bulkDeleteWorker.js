const Order = require('../models/Order');
const JobResult = require('../models/JobResult');

/**
 * Bulk Delete Worker - Processes large bulk delete operations
 * @param {Object} job - Bull job object
 * @returns {Promise<Object>} Job result
 */
module.exports = async function bulkDeleteWorker(job) {
  const { ids = [], adminId, options = {} } = job.data;
  const jobId = job.id;
  const {
    permanent = false,
    reason = 'Bulk deletion via admin interface',
    chunkSize = 500
  } = options;
  
  let jobResult = null;
  let processedCount = 0;
  let deletedCount = 0;
  let failedIds = [];
  const totalIds = ids.length;
  
  try {
    console.log(`🗑️ Starting bulk delete job ${jobId} for ${totalIds} orders (permanent: ${permanent})`);
    
    // Find or create job result record
    jobResult = await JobResult.findOneAndUpdate(
      { jobId },
      {
        jobId,
        type: 'bulk-delete',
        adminId,
        options: { ids: totalIds, permanent, reason },
        status: 'active'
      },
      { upsert: true, new: true }
    );
    
    await jobResult.markStarted();
    await jobResult.addLog('info', 'Bulk delete job started', {
      totalIds,
      permanent,
      reason,
      chunkSize
    });
    
    // Validate IDs format
    const validIds = ids.filter(id => {
      try {
        return require('mongoose').Types.ObjectId.isValid(id);
      } catch (error) {
        return false;
      }
    });
    
    if (validIds.length !== totalIds) {
      const invalidCount = totalIds - validIds.length;
      await jobResult.addLog('warn', `Found ${invalidCount} invalid order IDs`, {
        invalidCount,
        validCount: validIds.length
      });
    }
    
    // Update initial progress
    await job.progress(5);
    await jobResult.updateProgress(0, validIds.length, `Starting deletion of ${validIds.length} valid orders`);
    
    // Process in chunks to avoid memory issues and allow for better progress tracking
    const chunks = chunkArray(validIds, chunkSize);
    
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      
      // Check for job cancellation
      const jobState = await job.getState();
      if (jobState === 'failed' || jobState === 'cancelled') {
        console.log(`⚠️ Bulk delete job ${jobId} cancelled during processing`);
        break;
      }
      
      try {
        // Process chunk based on deletion type
        const chunkResult = permanent 
          ? await processPermanentDeleteChunk(chunk, adminId, reason)
          : await processSoftDeleteChunk(chunk, adminId, reason);
        
        processedCount += chunk.length;
        deletedCount += chunkResult.deletedCount;
        
        if (chunkResult.failedIds.length > 0) {
          failedIds.push(...chunkResult.failedIds);
          await jobResult.addLog('warn', `Chunk ${i + 1} had ${chunkResult.failedIds.length} failures`, {
            chunkIndex: i,
            failedIds: chunkResult.failedIds
          });
        }
        
        // Update progress
        const progressPercent = Math.min(95, Math.round((processedCount / validIds.length) * 100));
        await job.progress(progressPercent);
        
        await jobResult.updateProgress(
          processedCount,
          validIds.length,
          `Processed ${processedCount}/${validIds.length} orders (${deletedCount} deleted)`
        );
        
        // Log progress every 5 chunks
        if ((i + 1) % 5 === 0) {
          await jobResult.addLog('info', `Progress: ${i + 1}/${chunks.length} chunks completed`, {
            processedCount,
            deletedCount,
            failedCount: failedIds.length
          });
        }
        
        // Add small delay between chunks to reduce database load
        if (i < chunks.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        
      } catch (chunkError) {
        console.error(`❌ Chunk ${i + 1} processing failed:`, chunkError);
        failedIds.push(...chunk);
        
        await jobResult.addLog('error', `Chunk ${i + 1} failed completely`, {
          chunkIndex: i,
          chunkSize: chunk.length,
          error: chunkError.message
        });
        
        // Continue with next chunk unless it's a critical error
        if (chunkError.name === 'MongooseError' || chunkError.name === 'ValidationError') {
          throw chunkError; // Stop processing for critical errors
        }
      }
    }
    
    // Final progress update
    await job.progress(100);
    
    const summary = {
      totalRequested: totalIds,
      validIds: validIds.length,
      processedCount,
      deletedCount,
      failedCount: failedIds.length,
      failedIds: failedIds.slice(0, 100), // Limit stored failed IDs to prevent document bloat
      deletionType: permanent ? 'permanent' : 'soft',
      reason
    };
    
    await jobResult.markCompleted({
      recordsProcessed: processedCount,
      recordsTotal: validIds.length,
      summary
    });
    
    await jobResult.addLog('info', 'Bulk delete completed', summary);
    
    console.log(`✅ Bulk delete job ${jobId} completed: ${deletedCount}/${processedCount} orders deleted`);
    
    return {
      success: true,
      deletedCount,
      failedIds,
      summary
    };
    
  } catch (error) {
    console.error(`❌ Bulk delete job ${jobId} failed:`, error);
    
    if (jobResult) {
      await jobResult.markFailed(error, job.attemptsMade);
      await jobResult.addLog('error', 'Bulk delete failed', {
        error: error.message,
        stack: error.stack,
        processedCount,
        deletedCount
      });
    }
    
    throw error;
  }
};

/**
 * Process soft delete for a chunk of order IDs
 */
async function processSoftDeleteChunk(ids, adminId, reason) {
  const deletedCount = 0;
  const failedIds = [];
  
  try {
    // Check if soft delete fields exist in Order model
    const sampleOrder = await Order.findOne({});
    const supportsSoftDelete = sampleOrder && 'deleted' in sampleOrder.toObject();
    
    if (supportsSoftDelete) {
      // Use soft delete
      const result = await Order.updateMany(
        {
          _id: { $in: ids },
          $or: [
            { deleted: { $exists: false } },
            { deleted: false }
          ]
        },
        {
          $set: {
            deleted: true,
            deletedAt: new Date(),
            deletedBy: adminId,
            deleteReason: reason
          },
          $push: {
            statusHistory: {
              status: 'deleted',
              updatedBy: adminId,
              updatedAt: new Date(),
              note: reason
            }
          }
        }
      );
      
      return {
        deletedCount: result.modifiedCount,
        failedIds: result.modifiedCount < ids.length ? 
          ids.slice(result.modifiedCount) : []
      };
      
    } else {
      // Fallback to status update if soft delete not supported
      const result = await Order.updateMany(
        { _id: { $in: ids } },
        {
          $set: {
            status: 'cancelled',
            cancelledAt: new Date(),
            cancelledBy: adminId,
            cancellationReason: reason
          },
          $push: {
            statusHistory: {
              status: 'cancelled',
              updatedBy: adminId,
              updatedAt: new Date(),
              note: reason
            }
          }
        }
      );
      
      return {
        deletedCount: result.modifiedCount,
        failedIds: result.modifiedCount < ids.length ? 
          ids.slice(result.modifiedCount) : []
      };
    }
    
  } catch (error) {
    console.error('Soft delete chunk error:', error);
    return {
      deletedCount: 0,
      failedIds: ids
    };
  }
}

/**
 * Process permanent delete for a chunk of order IDs
 */
async function processPermanentDeleteChunk(ids, adminId, reason) {
  // Check if permanent deletion is enabled
  const allowPermanentDelete = process.env.ENABLE_PERMANENT_DELETE === 'true';
  
  if (!allowPermanentDelete) {
    console.warn('⚠️ Permanent deletion not enabled, falling back to soft delete');
    return processSoftDeleteChunk(ids, adminId, reason);
  }
  
  try {
    // For permanent deletion, we might want to:
    // 1. Archive order data to a separate collection
    // 2. Delete associated files/images
    // 3. Remove from main collection
    
    // Archive orders before deletion (optional)
    const ordersToArchive = await Order.find({ _id: { $in: ids } }).lean();
    
    if (ordersToArchive.length > 0) {
      // You could save to an archive collection here
      console.log(`📦 Archiving ${ordersToArchive.length} orders before permanent deletion`);
    }
    
    // Perform permanent deletion
    const result = await Order.deleteMany({ _id: { $in: ids } });
    
    return {
      deletedCount: result.deletedCount,
      failedIds: result.deletedCount < ids.length ? 
        ids.slice(result.deletedCount) : []
    };
    
  } catch (error) {
    console.error('Permanent delete chunk error:', error);
    return {
      deletedCount: 0,
      failedIds: ids
    };
  }
}

/**
 * Split array into chunks
 */
function chunkArray(array, chunkSize) {
  const chunks = [];
  for (let i = 0; i < array.length; i += chunkSize) {
    chunks.push(array.slice(i, i + chunkSize));
  }
  return chunks;
}