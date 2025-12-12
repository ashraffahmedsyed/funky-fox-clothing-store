import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../../config';
import { useToast } from '../../components/ToastProvider';
import JobPoller from '../utils/jobPoller';
import '../../styles/adminJobs.css';

const AdminExportJobs = () => {
  const toast = useToast();
  
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    status: '',
    customerEmail: '',
    minTotal: '',
    maxTotal: '',
    paymentStatus: '',
    includeDeleted: false
  });
  
  const [options, setOptions] = useState({
    includeFields: [],
    format: 'csv'
  });
  
  const [activeJobs, setActiveJobs] = useState(new Map());
  const [jobHistory, setJobHistory] = useState([]);
  const [isCreatingJob, setIsCreatingJob] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  
  // Available export fields
  const availableFields = [
    { key: 'orderId', label: 'Order ID' },
    { key: 'orderNumber', label: 'Order Number' },
    { key: 'createdAt', label: 'Order Date' },
    { key: 'status', label: 'Status' },
    { key: 'paymentStatus', label: 'Payment Status' },
    { key: 'total', label: 'Total Amount' },
    { key: 'customerName', label: 'Customer Name' },
    { key: 'customerEmail', label: 'Customer Email' },
    { key: 'customerPhone', label: 'Customer Phone' },
    { key: 'shippingAddress', label: 'Shipping Address' },
    { key: 'billingAddress', label: 'Billing Address' },
    { key: 'itemCount', label: 'Item Count' },
    { key: 'items', label: 'Order Items' },
    { key: 'paymentMethod', label: 'Payment Method' },
    { key: 'notes', label: 'Notes' },
    { key: 'updatedAt', label: 'Last Updated' }
  ];
  
  useEffect(() => {
    loadJobHistory();
  }, []);
  
  // Load recent job history
  const loadJobHistory = async () => {
    try {
      const adminToken = localStorage.getItem('adminToken');
      const response = await axios.get(`${API_BASE_URL}/jobs/list?type=export-csv&limit=10`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      
      if (response.data.success) {
        setJobHistory(response.data.jobs);
      }
    } catch (error) {
      console.error('Failed to load job history:', error);
    }
  };
  
  // Handle form input changes
  const handleFilterChange = (field, value) => {
    setFilters(prev => ({ ...prev, [field]: value }));
  };
  
  const handleOptionsChange = (field, value) => {
    setOptions(prev => ({ ...prev, [field]: value }));
  };
  
  const handleFieldToggle = (fieldKey) => {
    setOptions(prev => ({
      ...prev,
      includeFields: prev.includeFields.includes(fieldKey)
        ? prev.includeFields.filter(f => f !== fieldKey)
        : [...prev.includeFields, fieldKey]
    }));
  };
  
  // Create export job
  const handleCreateExport = async () => {
    try {
      setIsCreatingJob(true);
      
      const adminToken = localStorage.getItem('adminToken');
      const response = await axios.post(`${API_BASE_URL}/jobs/export-csv`, {
        filters,
        options
      }, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      
      if (response.data.success) {
        const { jobId, statusUrl } = response.data;
        
        toast.success(`Export job created! Job ID: ${jobId}`);
        
        // Start monitoring the job
        monitorJob(jobId);
        
        // Clear form
        resetForm();
        
        // Reload history
        loadJobHistory();
        
      } else {
        toast.error(response.data.message || 'Failed to create export job');
      }
      
    } catch (error) {
      console.error('Export job creation error:', error);
      toast.error(error.response?.data?.message || 'Error creating export job');
    } finally {
      setIsCreatingJob(false);
    }
  };
  
  // Monitor job progress
  const monitorJob = (jobId) => {
    const poller = new JobPoller(jobId, {
      onUpdate: (jobStatus) => {
        setActiveJobs(prev => new Map(prev.set(jobId, jobStatus)));
      },
      onComplete: (jobStatus) => {
        toast.success(`Export completed! ${jobStatus.result?.recordsProcessed || 0} records exported`);
        setActiveJobs(prev => {
          const updated = new Map(prev);
          updated.delete(jobId);
          return updated;
        });
        loadJobHistory();
      },
      onError: (error) => {
        toast.error(`Export job failed: ${error.message}`);
        setActiveJobs(prev => {
          const updated = new Map(prev);
          updated.delete(jobId);
          return updated;
        });
        loadJobHistory();
      }
    });
    
    poller.start();
  };
  
  // Cancel job
  const handleCancelJob = async (jobId) => {
    try {
      const adminToken = localStorage.getItem('adminToken');
      const response = await axios.post(`${API_BASE_URL}/jobs/${jobId}/cancel`, {}, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      
      if (response.data.success) {
        toast.success('Job cancelled successfully');
        setActiveJobs(prev => {
          const updated = new Map(prev);
          updated.delete(jobId);
          return updated;
        });
        loadJobHistory();
      }
    } catch (error) {
      toast.error('Failed to cancel job');
    }
  };
  
  // Download result
  const handleDownload = (jobId, fileName) => {
    const adminToken = localStorage.getItem('adminToken');
    const downloadUrl = `${API_BASE_URL}/jobs/${jobId}/download?token=${adminToken}`;
    
    // Create hidden link and click it
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = fileName || `export-${jobId}.csv`;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };
  
  // Reset form
  const resetForm = () => {
    setFilters({
      startDate: '',
      endDate: '',
      status: '',
      customerEmail: '',
      minTotal: '',
      maxTotal: '',
      paymentStatus: '',
      includeDeleted: false
    });
    setOptions({
      includeFields: [],
      format: 'csv'
    });
  };
  
  return (
    <div className="admin-export-jobs">
      <div className="admin-export-jobs-header">
        <h2>CSV Export Jobs</h2>
        <p>Create and monitor large CSV export jobs that run in the background</p>
      </div>
      
      {/* Active Jobs */}
      {activeJobs.size > 0 && (
        <div className="admin-active-jobs">
          <h3>Active Jobs</h3>
          {Array.from(activeJobs.entries()).map(([jobId, job]) => (
            <div key={jobId} className="admin-job-monitor">
              <div className="admin-job-info">
                <strong>Job {jobId.slice(-8)}</strong>
                <span className={`admin-job-status admin-job-status--${job.status}`}>
                  {job.status}
                </span>
              </div>
              
              <div className="admin-job-progress">
                <div className="admin-progress-bar">
                  <div 
                    className="admin-progress-fill"
                    style={{ width: `${job.progress?.percentage || 0}%` }}
                  ></div>
                </div>
                <span className="admin-progress-text">
                  {job.progress?.message || `${job.progress?.percentage || 0}%`}
                </span>
              </div>
              
              {job.result?.recordsProcessed && (
                <div className="admin-job-stats">
                  Processed: {job.result.recordsProcessed} / {job.result.recordsTotal || '?'}
                </div>
              )}
              
              <div className="admin-job-actions">
                {job.status === 'completed' && job.result?.downloadUrl && (
                  <button 
                    onClick={() => handleDownload(jobId, job.result.fileName)}
                    className="admin-job-btn admin-job-btn--download"
                  >
                    📥 Download
                  </button>
                )}
                
                {['waiting', 'active'].includes(job.status) && (
                  <button 
                    onClick={() => handleCancelJob(jobId)}
                    className="admin-job-btn admin-job-btn--cancel"
                  >
                    ✖️ Cancel
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      
      {/* Export Form */}
      <div className="admin-export-form">
        <h3>Create New Export</h3>
        
        <div className="admin-form-section">
          <h4>Filters</h4>
          <div className="admin-form-grid">
            <div className="admin-form-group">
              <label>Start Date</label>
              <input
                type="date"
                value={filters.startDate}
                onChange={(e) => handleFilterChange('startDate', e.target.value)}
                className="admin-form-input"
              />
            </div>
            
            <div className="admin-form-group">
              <label>End Date</label>
              <input
                type="date"
                value={filters.endDate}
                onChange={(e) => handleFilterChange('endDate', e.target.value)}
                className="admin-form-input"
              />
            </div>
            
            <div className="admin-form-group">
              <label>Status</label>
              <select
                value={filters.status}
                onChange={(e) => handleFilterChange('status', e.target.value)}
                className="admin-form-select"
              >
                <option value="">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="paid">Paid</option>
                <option value="shipped">Shipped</option>
                <option value="delivered">Delivered</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            
            <div className="admin-form-group">
              <label>Customer Email</label>
              <input
                type="email"
                value={filters.customerEmail}
                onChange={(e) => handleFilterChange('customerEmail', e.target.value)}
                className="admin-form-input"
                placeholder="Filter by customer email"
              />
            </div>
            
            <div className="admin-form-group">
              <label>Min Total</label>
              <input
                type="number"
                value={filters.minTotal}
                onChange={(e) => handleFilterChange('minTotal', e.target.value)}
                className="admin-form-input"
                placeholder="0.00"
              />
            </div>
            
            <div className="admin-form-group">
              <label>Max Total</label>
              <input
                type="number"
                value={filters.maxTotal}
                onChange={(e) => handleFilterChange('maxTotal', e.target.value)}
                className="admin-form-input"
                placeholder="1000.00"
              />
            </div>
          </div>
          
          <div className="admin-form-checkboxes">
            <label className="admin-checkbox-label">
              <input
                type="checkbox"
                checked={filters.includeDeleted}
                onChange={(e) => handleFilterChange('includeDeleted', e.target.checked)}
              />
              Include deleted orders
            </label>
          </div>
        </div>
        
        <div className="admin-form-section">
          <h4>
            Export Options
            <button
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="admin-toggle-btn"
            >
              {showAdvanced ? 'Hide' : 'Show'} Advanced
            </button>
          </h4>
          
          {showAdvanced && (
            <div className="admin-advanced-options">
              <div className="admin-form-group">
                <label>Fields to Export</label>
                <div className="admin-field-grid">
                  {availableFields.map(field => (
                    <label key={field.key} className="admin-field-checkbox">
                      <input
                        type="checkbox"
                        checked={options.includeFields.includes(field.key)}
                        onChange={() => handleFieldToggle(field.key)}
                      />
                      {field.label}
                    </label>
                  ))}
                </div>
                <p className="admin-form-help">
                  Leave empty to export all fields
                </p>
              </div>
            </div>
          )}
        </div>
        
        <div className="admin-form-actions">
          <button
            onClick={resetForm}
            className="admin-btn admin-btn--secondary"
            disabled={isCreatingJob}
          >
            Reset Form
          </button>
          
          <button
            onClick={handleCreateExport}
            disabled={isCreatingJob}
            className="admin-btn admin-btn--primary"
          >
            {isCreatingJob ? 'Creating Export...' : '📊 Start Export Job'}
          </button>
        </div>
      </div>
      
      {/* Job History */}
      {jobHistory.length > 0 && (
        <div className="admin-job-history">
          <h3>Recent Export Jobs</h3>
          <div className="admin-job-list">
            {jobHistory.map(job => (
              <div key={job.jobId} className="admin-job-item">
                <div className="admin-job-summary">
                  <strong>Job {job.jobId.slice(-8)}</strong>
                  <span className={`admin-job-status admin-job-status--${job.status}`}>
                    {job.status}
                  </span>
                  <span className="admin-job-date">
                    {new Date(job.createdAt).toLocaleDateString()}
                  </span>
                </div>
                
                {job.status === 'completed' && (
                  <div className="admin-job-results">
                    <span>✅ {job.recordsProcessed} records exported</span>
                    {job.downloadUrl && (
                      <button
                        onClick={() => handleDownload(job.jobId)}
                        className="admin-job-btn admin-job-btn--small"
                      >
                        📥 Download
                      </button>
                    )}
                  </div>
                )}
                
                {job.status === 'failed' && job.hasError && (
                  <div className="admin-job-error">
                    ❌ Export failed
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminExportJobs;
