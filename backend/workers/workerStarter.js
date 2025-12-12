#!/usr/bin/env node

/**
 * Worker Starter - Launches all background workers
 * Run this as a separate process: node backend/workers/workerStarter.js
 * For production, use PM2 or similar process manager
 */

require('dotenv').config();
const mongoose = require('mongoose');

// Import queues (this will also start processing)
const { 
  exportCsvQueue, 
  bulkDeleteQueue, 
  emailBroadcastQueue,
  gracefulShutdown 
} = require('../queues/queues');

// Worker configuration
const WORKER_CONFIG = {
  concurrency: {
    export: parseInt(process.env.MAX_EXPORT_CONCURRENCY) || 2,
    bulkDelete: parseInt(process.env.MAX_DELETE_CONCURRENCY) || 1,
    email: parseInt(process.env.MAX_EMAIL_CONCURRENCY) || 5
  },
  settings: {
    stalledInterval: 30000,      // Check for stalled jobs every 30s
    maxStalledCount: 1,          // Max number of times a job can be stalled
    retryProcessDelay: 5000      // Delay before retrying failed jobs
  }
};

async function startWorkers() {
  try {
    console.log('🚀 Starting FUNKY FOX Background Workers...');
    console.log(`📊 Worker concurrency: Export=${WORKER_CONFIG.concurrency.export}, Delete=${WORKER_CONFIG.concurrency.bulkDelete}, Email=${WORKER_CONFIG.concurrency.email}`);
    
    // Connect to MongoDB
    console.log('🔗 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    console.log('✅ MongoDB connected');
    
    // Wait for Redis connections to be ready
    console.log('🔗 Waiting for Redis connections...');
    await Promise.all([
      waitForQueue(exportCsvQueue, 'Export CSV'),
      waitForQueue(bulkDeleteQueue, 'Bulk Delete'),
      waitForQueue(emailBroadcastQueue, 'Email Broadcast')
    ]);
    
    // Set up queue event listeners for monitoring
    setupQueueMonitoring();
    
    // Start health check endpoint (optional)
    if (process.env.WORKER_HEALTH_PORT) {
      startHealthCheckServer();
    }
    
    console.log('🎉 All workers are ready and processing jobs!');
    console.log('📝 Logs will appear below as jobs are processed...');
    console.log('🛑 Press Ctrl+C to gracefully shutdown');
    
    // Keep the process alive
    process.on('SIGTERM', gracefulShutdown);
    process.on('SIGINT', gracefulShutdown);
    
    // Monitor worker health
    setInterval(checkWorkerHealth, 60000); // Check every minute
    
  } catch (error) {
    console.error('❌ Failed to start workers:', error);
    process.exit(1);
  }
}

/**
 * Wait for queue to be ready
 */
async function waitForQueue(queue, name) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Queue ${name} failed to connect within 30 seconds`));
    }, 30000);
    
    queue.on('ready', () => {
      clearTimeout(timeout);
      console.log(`✅ ${name} queue ready`);
      resolve();
    });
    
    queue.on('error', (error) => {
      clearTimeout(timeout);
      reject(new Error(`Queue ${name} error: ${error.message}`));
    });
  });
}

/**
 * Set up comprehensive queue monitoring
 */
function setupQueueMonitoring() {
  const queues = [
    { queue: exportCsvQueue, name: 'Export CSV' },
    { queue: bulkDeleteQueue, name: 'Bulk Delete' },
    { queue: emailBroadcastQueue, name: 'Email Broadcast' }
  ];
  
  queues.forEach(({ queue, name }) => {
    // Job lifecycle events
    queue.on('waiting', (jobId) => {
      console.log(`⏳ [${name}] Job ${jobId} added to queue`);
    });
    
    queue.on('active', (job) => {
      console.log(`🔄 [${name}] Job ${job.id} started processing`);
    });
    
    queue.on('progress', (job, progress) => {
      if (typeof progress === 'object') {
        console.log(`📊 [${name}] Job ${job.id} progress: ${JSON.stringify(progress)}`);
      } else {
        console.log(`📊 [${name}] Job ${job.id} progress: ${progress}%`);
      }
    });
    
    queue.on('completed', (job, result) => {
      const duration = Date.now() - job.timestamp;
      console.log(`✅ [${name}] Job ${job.id} completed in ${duration}ms`);
    });
    
    queue.on('failed', (job, err) => {
      const duration = Date.now() - job.timestamp;
      console.error(`❌ [${name}] Job ${job.id} failed after ${duration}ms: ${err.message}`);
    });
    
    queue.on('stalled', (job) => {
      console.warn(`⚠️ [${name}] Job ${job.id} stalled and will be retried`);
    });
    
    queue.on('removed', (job) => {
      console.log(`🗑️ [${name}] Job ${job.id} removed from queue`);
    });
  });
}

/**
 * Check worker health and log statistics
 */
async function checkWorkerHealth() {
  try {
    const queues = [
      { queue: exportCsvQueue, name: 'Export' },
      { queue: bulkDeleteQueue, name: 'Delete' },
      { queue: emailBroadcastQueue, name: 'Email' }
    ];
    
    console.log('📊 Worker Health Check:');
    
    for (const { queue, name } of queues) {
      const waiting = await queue.getWaiting();
      const active = await queue.getActive();
      const completed = await queue.getCompleted();
      const failed = await queue.getFailed();
      
      console.log(`   ${name}: W:${waiting.length} A:${active.length} C:${completed.length} F:${failed.length}`);
    }
    
    // Log memory usage
    const memUsage = process.memoryUsage();
    console.log(`   Memory: ${Math.round(memUsage.heapUsed / 1024 / 1024)}MB heap, ${Math.round(memUsage.rss / 1024 / 1024)}MB RSS`);
    
  } catch (error) {
    console.error('❌ Health check failed:', error.message);
  }
}

/**
 * Start optional health check HTTP server
 */
function startHealthCheckServer() {
  const http = require('http');
  const port = parseInt(process.env.WORKER_HEALTH_PORT) || 3001;
  
  const server = http.createServer(async (req, res) => {
    if (req.url === '/health') {
      try {
        // Check Redis connectivity
        const ping = await exportCsvQueue.client.ping();
        
        // Get queue stats
        const stats = {
          redis: ping === 'PONG',
          mongodb: mongoose.connection.readyState === 1,
          queues: {
            export: {
              waiting: (await exportCsvQueue.getWaiting()).length,
              active: (await exportCsvQueue.getActive()).length
            },
            bulkDelete: {
              waiting: (await bulkDeleteQueue.getWaiting()).length,
              active: (await bulkDeleteQueue.getActive()).length
            },
            email: {
              waiting: (await emailBroadcastQueue.getWaiting()).length,
              active: (await emailBroadcastQueue.getActive()).length
            }
          },
          memory: process.memoryUsage(),
          uptime: process.uptime()
        };
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(stats, null, 2));
        
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    } else {
      res.writeHead(404);
      res.end('Not Found');
    }
  });
  
  server.listen(port, () => {
    console.log(`🏥 Health check server running on port ${port}`);
    console.log(`   GET http://localhost:${port}/health`);
  });
}

// Handle unhandled errors
process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
  // Don't exit in production - log and continue
  if (process.env.NODE_ENV !== 'production') {
    process.exit(1);
  }
});

process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught Exception:', error);
  // Graceful shutdown on uncaught exceptions
  gracefulShutdown();
});

// Start the workers
if (require.main === module) {
  startWorkers();
}

module.exports = {
  startWorkers,
  checkWorkerHealth
};