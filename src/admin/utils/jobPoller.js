import axios from 'axios';
import { API_BASE_URL } from '../../config';

class JobPoller {
  constructor(jobId, options = {}) {
    this.jobId = jobId;
    this.options = {
      pollInterval: 2000,           // Poll every 2 seconds
      maxRetries: 5,                // Max failed attempts before giving up
      backoffMultiplier: 1.5,       // Exponential backoff multiplier
      maxBackoffInterval: 30000,    // Max 30 seconds between polls
      onUpdate: null,               // Callback for job updates
      onComplete: null,             // Callback when job completes
      onError: null,                // Callback for errors
      onCancel: null,               // Callback when polling is cancelled
      ...options
    };
    
    this.isPolling = false;
    this.retryCount = 0;
    this.currentInterval = this.options.pollInterval;
    this.timeoutId = null;
    this.lastStatus = null;
  }
  
  /**
   * Start polling for job status
   */
  start() {
    if (this.isPolling) {
      console.warn(`Already polling job ${this.jobId}`);
      return;
    }
    
    this.isPolling = true;
    this.retryCount = 0;
    this.currentInterval = this.options.pollInterval;
    
    console.log(`🔄 Starting to poll job ${this.jobId}`);
    this.poll();
  }
  
  /**
   * Stop polling
   */
  stop() {
    if (!this.isPolling) return;
    
    this.isPolling = false;
    
    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
    
    console.log(`⏹️ Stopped polling job ${this.jobId}`);
    
    if (this.options.onCancel) {
      this.options.onCancel(this.jobId);
    }
  }
  
  /**
   * Perform a single poll
   */
  async poll() {
    if (!this.isPolling) return;
    
    try {
      const adminToken = localStorage.getItem('adminToken');
      if (!adminToken) {
        throw new Error('No admin token found');
      }
      
      const response = await axios.get(`${API_BASE_URL}/jobs/${this.jobId}/status`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        timeout: 10000 // 10 second timeout
      });
      
      if (response.data.success) {
        const jobStatus = response.data;
        
        // Reset retry count on successful poll
        this.retryCount = 0;
        this.currentInterval = this.options.pollInterval;
        
        // Check if status changed
        const statusChanged = this.lastStatus?.status !== jobStatus.status;
        
        // Log status changes
        if (statusChanged) {
          console.log(`📊 Job ${this.jobId} status changed: ${this.lastStatus?.status || 'unknown'} → ${jobStatus.status}`);
        }
        
        this.lastStatus = jobStatus;
        
        // Call update callback
        if (this.options.onUpdate) {
          this.options.onUpdate(jobStatus, statusChanged);
        }
        
        // Check if job is finished
        if (['completed', 'failed', 'cancelled'].includes(jobStatus.status)) {
          this.isPolling = false;
          
          if (jobStatus.status === 'completed') {
            console.log(`✅ Job ${this.jobId} completed successfully`);
            if (this.options.onComplete) {
              this.options.onComplete(jobStatus);
            }
          } else {
            console.log(`❌ Job ${this.jobId} finished with status: ${jobStatus.status}`);
            if (this.options.onError) {
              const error = new Error(jobStatus.error?.message || `Job ${jobStatus.status}`);
              error.jobStatus = jobStatus;
              this.options.onError(error);
            }
          }
          
          return; // Stop polling
        }
        
        // Schedule next poll
        this.scheduleNextPoll();
        
      } else {
        throw new Error(response.data.message || 'Failed to get job status');
      }
      
    } catch (error) {
      this.handlePollError(error);
    }
  }
  
  /**
   * Handle polling errors with exponential backoff
   */
  handlePollError(error) {
    this.retryCount++;
    
    console.error(`❌ Job ${this.jobId} poll error (attempt ${this.retryCount}):`, error.message);
    
    // Check if we should give up
    if (this.retryCount >= this.options.maxRetries) {
      this.isPolling = false;
      
      const finalError = new Error(`Failed to poll job status after ${this.options.maxRetries} attempts: ${error.message}`);
      finalError.originalError = error;
      
      if (this.options.onError) {
        this.options.onError(finalError);
      }
      
      return;
    }
    
    // Calculate backoff interval
    this.currentInterval = Math.min(
      this.currentInterval * this.options.backoffMultiplier,
      this.options.maxBackoffInterval
    );
    
    console.log(`⏳ Retrying job ${this.jobId} poll in ${this.currentInterval}ms (attempt ${this.retryCount + 1}/${this.options.maxRetries})`);
    
    // Schedule retry
    this.scheduleNextPoll();
  }
  
  /**
   * Schedule the next poll
   */
  scheduleNextPoll() {
    if (!this.isPolling) return;
    
    this.timeoutId = setTimeout(() => {
      this.poll();
    }, this.currentInterval);
  }
  
  /**
   * Get current job status (last polled)
   */
  getLastStatus() {
    return this.lastStatus;
  }
  
  /**
   * Check if currently polling
   */
  isActive() {
    return this.isPolling;
  }
}

/**
 * Utility function to create and start a job poller
 */
export function pollJob(jobId, options = {}) {
  const poller = new JobPoller(jobId, options);
  poller.start();
  return poller;
}

/**
 * Utility function to poll multiple jobs simultaneously
 */
export function pollMultipleJobs(jobIds, options = {}) {
  const pollers = new Map();
  
  for (const jobId of jobIds) {
    const poller = new JobPoller(jobId, {
      ...options,
      onUpdate: (jobStatus, statusChanged) => {
        if (options.onUpdate) {
          options.onUpdate(jobId, jobStatus, statusChanged);
        }
      },
      onComplete: (jobStatus) => {
        if (options.onComplete) {
          options.onComplete(jobId, jobStatus);
        }
        pollers.delete(jobId);
      },
      onError: (error) => {
        if (options.onError) {
          options.onError(jobId, error);
        }
        pollers.delete(jobId);
      }
    });
    
    poller.start();
    pollers.set(jobId, poller);
  }
  
  return {
    pollers,
    stopAll: () => {
      for (const poller of pollers.values()) {
        poller.stop();
      }
      pollers.clear();
    }
  };
}

export default JobPoller;