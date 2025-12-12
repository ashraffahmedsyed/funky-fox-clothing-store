const Redis = require('ioredis');
const Queue = require('bull');

// Redis connection configuration
const redisConfig = {
  host: process.env.REDIS_HOST || 'localhost',
  port: process.env.REDIS_PORT || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
  // Connection options for production
  maxRetriesPerRequest: 3,
  retryDelayOnFailover: 100,
  lazyConnect: true,
  keepAlive: 30000,
};

// Parse REDIS_URL if provided (for cloud deployments)
if (process.env.REDIS_URL) {
  const url = new URL(process.env.REDIS_URL);
  redisConfig.host = url.hostname;
  redisConfig.port = parseInt(url.port) || 6379;
  if (url.password) redisConfig.password = url.password;
}

// Create Redis connection
const redis = new Redis(redisConfig);

redis.on('connect', () => {
  console.log('✅ Redis connected successfully');
});

redis.on('error', (err) => {
  console.error('❌ Redis connection error:', err.message);
});

redis.on('close', () => {
  console.warn('⚠️ Redis connection closed');
});

// Queue factory function
const createQueue = (name, options = {}) => {
  const defaultOptions = {
    redis: redisConfig,
    defaultJobOptions: {
      removeOnComplete: 10, // Keep last 10 completed jobs
      removeOnFail: 5,      // Keep last 5 failed jobs
      attempts: 3,          // Retry failed jobs 3 times
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
    },
    settings: {
      stalledInterval: 30 * 1000,    // Check for stalled jobs every 30s
      retryProcessDelay: 5 * 1000,   // Delay before retrying failed jobs
    },
    ...options,
  };

  const queue = new Queue(name, defaultOptions);

  // Queue event logging
  queue.on('ready', () => {
    console.log(`🚀 Queue "${name}" is ready`);
  });

  queue.on('error', (error) => {
    console.error(`❌ Queue "${name}" error:`, error.message);
  });

  queue.on('waiting', (jobId) => {
    console.log(`⏳ Job ${jobId} waiting in queue "${name}"`);
  });

  queue.on('active', (job) => {
    console.log(`🔄 Job ${job.id} started in queue "${name}"`);
  });

  queue.on('completed', (job, result) => {
    console.log(`✅ Job ${job.id} completed in queue "${name}":`, {
      duration: Date.now() - job.timestamp,
      result: typeof result === 'object' ? JSON.stringify(result).substring(0, 100) : result
    });
  });

  queue.on('failed', (job, err) => {
    console.error(`❌ Job ${job.id} failed in queue "${name}":`, err.message);
  });

  queue.on('stalled', (job) => {
    console.warn(`⚠️ Job ${job.id} stalled in queue "${name}"`);
  });

  return queue;
};

module.exports = {
  redis,
  createQueue,
  redisConfig,
};