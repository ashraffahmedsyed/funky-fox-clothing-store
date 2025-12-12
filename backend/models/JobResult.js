const mongoose = require('mongoose');

const jobResultSchema = new mongoose.Schema({
  jobId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  type: {
    type: String,
    required: true,
    enum: ['export-csv', 'bulk-delete', 'email-broadcast']
  },
  adminId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    required: true,
    index: true
  },
  status: {
    type: String,
    enum: ['waiting', 'active', 'completed', 'failed', 'cancelled'],
    default: 'waiting',
    index: true
  },
  progress: {
    percentage: { type: Number, default: 0, min: 0, max: 100 },
    current: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    message: { type: String }
  },
  filters: {
    type: mongoose.Schema.Types.Mixed // Store job-specific filter criteria
  },
  options: {
    type: mongoose.Schema.Types.Mixed // Store job-specific options
  },
  result: {
    resultUrl: { type: String },
    downloadUrl: { type: String },
    fileKey: { type: String },
    fileName: { type: String },
    fileSize: { type: Number },
    recordsProcessed: { type: Number, default: 0 },
    recordsTotal: { type: Number, default: 0 },
    summary: { type: mongoose.Schema.Types.Mixed }
  },
  error: {
    message: { type: String },
    stack: { type: String },
    code: { type: String },
    attemptsMade: { type: Number, default: 0 }
  },
  logs: [{
    timestamp: { type: Date, default: Date.now },
    level: { type: String, enum: ['info', 'warn', 'error'], default: 'info' },
    message: { type: String },
    data: { type: mongoose.Schema.Types.Mixed }
  }],
  timing: {
    queuedAt: { type: Date, default: Date.now },
    startedAt: { type: Date },
    finishedAt: { type: Date },
    duration: { type: Number } // milliseconds
  },
  metadata: {
    workerPid: { type: Number },
    workerHostname: { type: String },
    retryCount: { type: Number, default: 0 },
    priority: { type: Number, default: 0 }
  }
}, {
  timestamps: true,
  collection: 'job_results'
});

// Indexes for efficient querying
jobResultSchema.index({ adminId: 1, createdAt: -1 });
jobResultSchema.index({ type: 1, status: 1 });
jobResultSchema.index({ 'timing.queuedAt': 1 });
jobResultSchema.index({ status: 1, 'timing.finishedAt': 1 });

// Virtual for total duration calculation
jobResultSchema.virtual('totalDuration').get(function() {
  if (this.timing.startedAt && this.timing.finishedAt) {
    return this.timing.finishedAt.getTime() - this.timing.startedAt.getTime();
  }
  return null;
});

// Instance methods
jobResultSchema.methods.addLog = function(level, message, data = null) {
  this.logs.push({
    level,
    message,
    data,
    timestamp: new Date()
  });
  
  // Keep only last 50 log entries to prevent document bloat
  if (this.logs.length > 50) {
    this.logs = this.logs.slice(-50);
  }
  
  return this.save();
};

jobResultSchema.methods.updateProgress = function(current, total, message) {
  const percentage = total > 0 ? Math.round((current / total) * 100) : 0;
  
  this.progress = {
    percentage: Math.min(100, Math.max(0, percentage)),
    current: current || 0,
    total: total || 0,
    message: message || this.progress.message
  };
  
  return this.save();
};

jobResultSchema.methods.markStarted = function(workerInfo = {}) {
  this.status = 'active';
  this.timing.startedAt = new Date();
  this.metadata.workerPid = workerInfo.pid || process.pid;
  this.metadata.workerHostname = workerInfo.hostname || require('os').hostname();
  
  return this.save();
};

jobResultSchema.methods.markCompleted = function(result = {}) {
  this.status = 'completed';
  this.timing.finishedAt = new Date();
  this.timing.duration = this.totalDuration;
  this.result = { ...this.result, ...result };
  this.progress.percentage = 100;
  
  return this.save();
};

jobResultSchema.methods.markFailed = function(error, attemptsMade = 0) {
  this.status = 'failed';
  this.timing.finishedAt = new Date();
  this.timing.duration = this.totalDuration;
  this.error = {
    message: error.message || String(error),
    stack: error.stack || '',
    code: error.code || 'UNKNOWN_ERROR',
    attemptsMade
  };
  
  return this.save();
};

jobResultSchema.methods.markCancelled = function() {
  this.status = 'cancelled';
  this.timing.finishedAt = new Date();
  this.timing.duration = this.totalDuration;
  
  return this.save();
};

// Static methods for querying
jobResultSchema.statics.findByAdmin = function(adminId, options = {}) {
  const {
    status,
    type,
    limit = 50,
    skip = 0,
    sortBy = 'createdAt',
    sortOrder = -1
  } = options;
  
  const query = { adminId };
  if (status) query.status = status;
  if (type) query.type = type;
  
  return this.find(query)
    .sort({ [sortBy]: sortOrder })
    .limit(limit)
    .skip(skip)
    .populate('adminId', 'name email');
};

jobResultSchema.statics.cleanup = async function(daysOld = 7) {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysOld);
  
  const result = await this.deleteMany({
    status: { $in: ['completed', 'failed', 'cancelled'] },
    'timing.finishedAt': { $lt: cutoffDate }
  });
  
  console.log(`🧹 Cleaned up ${result.deletedCount} old job results`);
  return result;
};

// Pre-save middleware
jobResultSchema.pre('save', function(next) {
  if (this.isModified('status') || this.isNew) {
    this.markModified('timing');
  }
  next();
});

module.exports = mongoose.model('JobResult', jobResultSchema);