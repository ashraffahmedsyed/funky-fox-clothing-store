const { createQueue } = require('./connection');

// Job concurrency configuration from environment
const JOB_CONCURRENCY = parseInt(process.env.JOB_CONCURRENCY) || 3;
const MAX_EXPORT_CONCURRENCY = parseInt(process.env.MAX_EXPORT_CONCURRENCY) || 2;
const MAX_DELETE_CONCURRENCY = parseInt(process.env.MAX_DELETE_CONCURRENCY) || 1;
const MAX_EMAIL_CONCURRENCY = parseInt(process.env.MAX_EMAIL_CONCURRENCY) || 5;

// CSV Export Queue - for generating large CSV files
const exportCsvQueue = createQueue('export-csv', {
  defaultJobOptions: {
    removeOnComplete: 20,
    removeOnFail: 10,
    attempts: 2,
    delay: 1000, // 1 second delay before starting
    backoff: {
      type: 'exponential',
      delay: 5000,
    },
  },
  settings: {
    maxStalledCount: 1,
    stalledInterval: 60 * 1000, // 1 minute
  }
});

// Bulk Delete Queue - for large delete operations
const bulkDeleteQueue = createQueue('bulk-delete', {
  defaultJobOptions: {
    removeOnComplete: 15,
    removeOnFail: 10,
    attempts: 3,
    delay: 2000, // 2 second delay before starting
    backoff: {
      type: 'fixed',
      delay: 10000, // 10 seconds between retries
    },
  },
  settings: {
    maxStalledCount: 2,
    stalledInterval: 45 * 1000, // 45 seconds
  }
});

// Email Broadcast Queue - for sending mass emails
const emailBroadcastQueue = createQueue('email-broadcast', {
  defaultJobOptions: {
    removeOnComplete: 50,
    removeOnFail: 20,
    attempts: 3,
    delay: 500, // 500ms delay before starting
    backoff: {
      type: 'exponential',
      delay: 3000,
    },
  },
  settings: {
    maxStalledCount: 1,
    stalledInterval: 30 * 1000, // 30 seconds
  }
});

// Configure queue processing concurrency
exportCsvQueue.process('*', MAX_EXPORT_CONCURRENCY, require('../workers/exportWorker'));
bulkDeleteQueue.process('*', MAX_DELETE_CONCURRENCY, require('../workers/bulkDeleteWorker'));
emailBroadcastQueue.process('*', MAX_EMAIL_CONCURRENCY, require('../workers/emailWorker'));

// Graceful shutdown handling
const gracefulShutdown = async () => {
  console.log('🛑 Graceful shutdown initiated...');
  
  const queues = [exportCsvQueue, bulkDeleteQueue, emailBroadcastQueue];
  
  try {
    await Promise.all(queues.map(async (queue) => {
      await queue.close();
      console.log(`✅ Queue ${queue.name} closed`);
    }));
    
    console.log('✅ All queues closed successfully');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error during graceful shutdown:', error);
    process.exit(1);
  }
};

// Handle shutdown signals
process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

module.exports = {
  exportCsvQueue,
  bulkDeleteQueue,
  emailBroadcastQueue,
  JOB_CONCURRENCY,
  gracefulShutdown,
};