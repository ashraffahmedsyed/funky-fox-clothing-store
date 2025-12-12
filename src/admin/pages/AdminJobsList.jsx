import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../../config';
import { useToast } from '../../components/ToastProvider';
import '../../styles/adminJobs.css';

const AdminJobsList = () => {
  const toast = useToast();
  
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    pages: 0
  });
  
  const [filters, setFilters] = useState({
    status: '',
    type: '',
    sortBy: 'createdAt',
    sortOrder: 'desc'
  });
  
  useEffect(() => {
    loadJobs();
  }, [pagination.page, filters]);
  
  // Load jobs with current filters
  const loadJobs = async () => {
    try {
      setLoading(true);
      
      const adminToken = localStorage.getItem('adminToken');
      const params = new URLSearchParams({
        page: pagination.page,
        limit: pagination.limit,
        ...filters
      });
      
      const response = await axios.get(`${API_BASE_URL}/jobs/list?${params}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      
      if (response.data.success) {
        setJobs(response.data.jobs);
        setPagination(prev => ({
          ...prev,
          ...response.data.pagination
        }));
      }
      
    } catch (error) {
      console.error('Failed to load jobs:', error);
      toast.error('Failed to load jobs');
    } finally {
      setLoading(false);
    }
  };
  
  // Handle filter changes
  const handleFilterChange = (field, value) => {
    setFilters(prev => ({ ...prev, [field]: value }));
    setPagination(prev => ({ ...prev, page: 1 })); // Reset to first page
  };
  
  // Handle pagination
  const handlePageChange = (newPage) => {
    setPagination(prev => ({ ...prev, page: newPage }));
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
        loadJobs(); // Refresh list
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to cancel job');
    }
  };
  
  // Download result
  const handleDownload = (jobId, fileName) => {
    const adminToken = localStorage.getItem('adminToken');
    const downloadUrl = `${API_BASE_URL}/jobs/${jobId}/download?token=${adminToken}`;
    
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = fileName || `job-result-${jobId}.csv`;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };
  
  // View job details
  const handleViewDetails = async (jobId) => {
    try {
      const adminToken = localStorage.getItem('adminToken');
      const response = await axios.get(`${API_BASE_URL}/jobs/${jobId}/status`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      
      if (response.data.success) {
        // You could open a modal or navigate to a details page
        console.log('Job details:', response.data);
        
        // For now, just show an alert with key info
        const job = response.data;
        const details = [
          `Status: ${job.status}`,
          `Progress: ${job.progress?.percentage || 0}%`,
          job.result?.recordsProcessed ? `Records: ${job.result.recordsProcessed}/${job.result.recordsTotal}` : '',
          job.error ? `Error: ${job.error.message}` : '',
          `Created: ${new Date(job.createdAt).toLocaleString()}`
        ].filter(Boolean).join('\\n');
        
        alert(`Job Details for ${jobId}:\\n\\n${details}`);
      }
    } catch (error) {
      toast.error('Failed to load job details');
    }
  };
  
  // Format duration
  const formatDuration = (ms) => {
    if (!ms) return 'N/A';
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    
    if (hours > 0) {
      return `${hours}h ${minutes % 60}m`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds % 60}s`;
    } else {
      return `${seconds}s`;
    }
  };
  
  // Get status badge class
  const getStatusClass = (status) => {
    const statusMap = {
      waiting: 'waiting',
      active: 'active',
      completed: 'completed',
      failed: 'failed',
      cancelled: 'cancelled'
    };
    return `admin-status-badge admin-status-badge--${statusMap[status] || 'unknown'}`;
  };
  
  // Get type display name
  const getTypeDisplayName = (type) => {
    const typeMap = {
      'export-csv': 'CSV Export',
      'bulk-delete': 'Bulk Delete',
      'email-broadcast': 'Email Broadcast'
    };
    return typeMap[type] || type;
  };
  
  return (
    <div className="admin-jobs-list">
      <div className="admin-jobs-header">
        <h2>Background Jobs</h2>
        <p>Monitor and manage background processing jobs</p>
      </div>
      
      {/* Filters */}
      <div className="admin-jobs-filters">
        <div className="admin-filter-row">
          <div className="admin-filter-group">
            <label>Status:</label>
            <select
              value={filters.status}
              onChange={(e) => handleFilterChange('status', e.target.value)}
              className="admin-filter-select"
            >
              <option value="">All Statuses</option>
              <option value="waiting">Waiting</option>
              <option value="active">Active</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          
          <div className="admin-filter-group">
            <label>Type:</label>
            <select
              value={filters.type}
              onChange={(e) => handleFilterChange('type', e.target.value)}
              className="admin-filter-select"
            >
              <option value="">All Types</option>
              <option value="export-csv">CSV Export</option>
              <option value="bulk-delete">Bulk Delete</option>
              <option value="email-broadcast">Email Broadcast</option>
            </select>
          </div>
          
          <div className="admin-filter-group">
            <label>Sort:</label>
            <select
              value={`${filters.sortBy}-${filters.sortOrder}`}
              onChange={(e) => {
                const [sortBy, sortOrder] = e.target.value.split('-');
                handleFilterChange('sortBy', sortBy);
                handleFilterChange('sortOrder', sortOrder);
              }}
              className="admin-filter-select"
            >
              <option value="createdAt-desc">Newest First</option>
              <option value="createdAt-asc">Oldest First</option>
              <option value="status-asc">Status A-Z</option>
              <option value="type-asc">Type A-Z</option>
            </select>
          </div>
          
          <button
            onClick={loadJobs}
            disabled={loading}
            className="admin-filter-refresh"
          >
            🔄 Refresh
          </button>
        </div>
      </div>
      
      {/* Jobs Table */}
      <div className="admin-jobs-table-container">
        {loading ? (
          <div className="admin-jobs-loading">Loading jobs...</div>
        ) : jobs.length === 0 ? (
          <div className="admin-jobs-empty">No jobs found</div>
        ) : (
          <table className="admin-jobs-table">
            <thead>
              <tr>
                <th>Job ID</th>
                <th>Type</th>
                <th>Status</th>
                <th>Progress</th>
                <th>Records</th>
                <th>Admin</th>
                <th>Created</th>
                <th>Duration</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map(job => (
                <tr key={job.jobId}>
                  <td>
                    <code className="admin-job-id">{job.jobId.slice(-8)}</code>
                  </td>
                  <td>
                    <span className="admin-job-type">
                      {getTypeDisplayName(job.type)}
                    </span>
                  </td>
                  <td>
                    <span className={getStatusClass(job.status)}>
                      {job.status}
                    </span>
                  </td>
                  <td>
                    <div className="admin-job-progress-cell">
                      <div className="admin-progress-bar-small">
                        <div 
                          className="admin-progress-fill-small"
                          style={{ width: `${job.progress?.percentage || 0}%` }}
                        ></div>
                      </div>
                      <span className="admin-progress-percent">
                        {job.progress?.percentage || 0}%
                      </span>
                    </div>
                  </td>
                  <td>
                    {job.recordsTotal > 0 ? (
                      <span className="admin-records-count">
                        {job.recordsProcessed} / {job.recordsTotal}
                      </span>
                    ) : (
                      <span className="admin-records-none">—</span>
                    )}
                  </td>
                  <td>
                    <span className="admin-job-admin">{job.admin}</span>
                  </td>
                  <td>
                    <span className="admin-job-date">
                      {new Date(job.createdAt).toLocaleDateString()}
                    </span>
                    <br />
                    <small className="admin-job-time">
                      {new Date(job.createdAt).toLocaleTimeString()}
                    </small>
                  </td>
                  <td>
                    <span className="admin-job-duration">
                      {formatDuration(job.duration)}
                    </span>
                  </td>
                  <td>
                    <div className="admin-job-actions">
                      <button
                        onClick={() => handleViewDetails(job.jobId)}
                        className="admin-action-btn admin-action-btn--view"
                        title="View Details"
                      >
                        👁️
                      </button>
                      
                      {job.status === 'completed' && job.downloadUrl && (
                        <button
                          onClick={() => handleDownload(job.jobId)}
                          className="admin-action-btn admin-action-btn--download"
                          title="Download Result"
                        >
                          📥
                        </button>
                      )}
                      
                      {['waiting', 'active'].includes(job.status) && (
                        <button
                          onClick={() => handleCancelJob(job.jobId)}
                          className="admin-action-btn admin-action-btn--cancel"
                          title="Cancel Job"
                        >
                          ✖️
                        </button>
                      )}
                      
                      {job.hasError && (
                        <span
                          className="admin-action-btn admin-action-btn--error"
                          title="Job has errors"
                        >
                          ⚠️
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      
      {/* Pagination */}
      {pagination.pages > 1 && (
        <div className="admin-jobs-pagination">
          <div className="admin-pagination-info">
            Showing page {pagination.page} of {pagination.pages} ({pagination.total} total jobs)
          </div>
          
          <div className="admin-pagination-controls">
            <button
              onClick={() => handlePageChange(1)}
              disabled={pagination.page === 1}
              className="admin-pagination-btn"
            >
              First
            </button>
            
            <button
              onClick={() => handlePageChange(pagination.page - 1)}
              disabled={pagination.page === 1}
              className="admin-pagination-btn"
            >
              Previous
            </button>
            
            <span className="admin-pagination-current">
              {pagination.page}
            </span>
            
            <button
              onClick={() => handlePageChange(pagination.page + 1)}
              disabled={pagination.page === pagination.pages}
              className="admin-pagination-btn"
            >
              Next
            </button>
            
            <button
              onClick={() => handlePageChange(pagination.pages)}
              disabled={pagination.page === pagination.pages}
              className="admin-pagination-btn"
            >
              Last
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminJobsList;
