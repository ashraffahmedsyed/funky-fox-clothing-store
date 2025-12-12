import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../../config';
import { useToast } from '../../components/ToastProvider';
import BulkProgressBar from '../components/BulkProgressBar';
import UndoSnackbar from '../../components/UndoSnackbar';
import { chunkArray, processChunksSequential, createCancellationController } from '../utils/chunkUtils';
import '../../styles/adminOrders.css';

const AdminOrdersTrash = () => {
  const toast = useToast();
  
  const [trashOrders, setTrashOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const ordersPerPage = 10;
  
  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  
  // Selections
  const [selectedOrderIds, setSelectedOrderIds] = useState(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);
  
  // Permanent delete state
  const [showPermanentDeleteConfirm, setShowPermanentDeleteConfirm] = useState(false);
  const [permanentDeleteStep, setPermanentDeleteStep] = useState(0);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  
  // Progress tracking for bulk operations
  const [chunkProgress, setChunkProgress] = useState({
    running: false,
    totalItems: 0,
    processedItems: 0,
    failedCount: 0,
    operation: ''
  });

  useEffect(() => {
    fetchTrashOrders();
  }, [currentPage, searchTerm, statusFilter, dateFilter]);

  const fetchTrashOrders = async () => {
    try {
      setLoading(true);
      setError('');
      
      const adminToken = localStorage.getItem('adminToken');
      if (!adminToken) {
        setError('No admin token found. Please login again.');
        return;
      }

      const params = new URLSearchParams({
        page: currentPage.toString(),
        limit: ordersPerPage.toString(),
        sortBy: 'deletedAt',
        sortOrder: 'desc'
      });

      if (searchTerm) params.append('search', searchTerm);
      if (statusFilter && statusFilter !== 'all') params.append('status', statusFilter);
      
      if (dateFilter !== 'all') {
        const now = new Date();
        let startDate;
        
        switch (dateFilter) {
          case 'today':
            startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            break;
          case '7days':
            startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            break;
          case '30days':
            startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            break;
        }
        
        if (startDate) {
          params.append('dateFrom', startDate.toISOString());
        }
      }

      const response = await axios.get(`${API_BASE_URL}/admin-extras/orders/trash?${params}`, {
        headers: {
          Authorization: `Bearer ${adminToken}`
        }
      });

      if (response.data.success) {
        setTrashOrders(response.data.orders || []);
        setTotalPages(response.data.totalPages || 1);
        setTotalOrders(response.data.total || 0);
      } else {
        setError('Failed to fetch trash orders');
      }
    } catch (error) {
      console.error('Fetch trash orders error:', error);
      setError(error.response?.data?.message || 'Error fetching trash orders');
    } finally {
      setLoading(false);
    }
  };

  // Selection handlers
  const handleOrderSelection = (orderId, checked) => {
    const newSelected = new Set(selectedOrderIds);
    if (checked) {
      newSelected.add(orderId);
    } else {
      newSelected.delete(orderId);
    }
    setSelectedOrderIds(newSelected);
  };

  const handleSelectAll = (checked) => {
    const newSelected = new Set(selectedOrderIds);
    
    if (checked) {
      trashOrders.forEach(order => newSelected.add(order._id));
    } else {
      trashOrders.forEach(order => newSelected.delete(order._id));
    }
    setSelectedOrderIds(newSelected);
  };

  const isAllSelected = () => {
    return trashOrders.length > 0 && 
           trashOrders.every(order => selectedOrderIds.has(order._id));
  };

  // Restore operations
  const handleBulkRestore = async () => {
    if (selectedOrderIds.size === 0) {
      toast.warning('Please select orders to restore');
      return;
    }

    try {
      setBulkLoading(true);
      const adminToken = localStorage.getItem('adminToken');
      const idsArray = Array.from(selectedOrderIds);
      
      toast.info(`Restoring ${idsArray.length} orders...`);

      const response = await axios.post(`${API_BASE_URL}/admin-extras/orders/bulk-restore`, {
        ids: idsArray
      }, {
        headers: {
          Authorization: `Bearer ${adminToken}`
        }
      });

      if (response.data.success) {
        // Remove restored orders from trash view
        setTrashOrders(prevOrders =>
          prevOrders.filter(order => !selectedOrderIds.has(order._id))
        );
        
        setSelectedOrderIds(new Set());
        toast.success(`Successfully restored ${response.data.restoredCount} orders`);
        
        // Refresh to update pagination
        await fetchTrashOrders();
      } else {
        toast.error('Failed to restore orders');
      }
    } catch (error) {
      console.error('Bulk restore error:', error);
      toast.error(error.response?.data?.message || 'Error restoring orders');
    } finally {
      setBulkLoading(false);
    }
  };

  const handleSingleRestore = async (orderId) => {
    try {
      const adminToken = localStorage.getItem('adminToken');
      
      const response = await axios.post(`${API_BASE_URL}/admin-extras/orders/${orderId}/restore`, {}, {
        headers: {
          Authorization: `Bearer ${adminToken}`
        }
      });

      if (response.data.success) {
        // Remove restored order from trash view
        setTrashOrders(prevOrders =>
          prevOrders.filter(order => order._id !== orderId)
        );
        
        toast.success('Order restored successfully');
        
        // Refresh to update pagination
        await fetchTrashOrders();
      } else {
        toast.error('Failed to restore order');
      }
    } catch (error) {
      console.error('Single restore error:', error);
      toast.error(error.response?.data?.message || 'Error restoring order');
    }
  };

  // Permanent delete operations
  const handlePermanentDeleteClick = () => {
    if (selectedOrderIds.size === 0) {
      toast.warning('Please select orders to permanently delete');
      return;
    }
    
    setShowPermanentDeleteConfirm(true);
    setPermanentDeleteStep(0);
    setDeleteConfirmText('');
  };

  const handlePermanentDeleteConfirm = async () => {
    if (deleteConfirmText !== 'DELETE') {
      toast.error('Please type DELETE to confirm');
      return;
    }

    try {
      setBulkLoading(true);
      const adminToken = localStorage.getItem('adminToken');
      const idsArray = Array.from(selectedOrderIds);
      
      toast.warning(`Permanently deleting ${idsArray.length} orders...`);

      const response = await axios.delete(`${API_BASE_URL}/admin-extras/orders/bulk-permanent-delete`, {
        data: { ids: idsArray },
        headers: {
          Authorization: `Bearer ${adminToken}`
        }
      });

      if (response.data.success) {
        // Remove permanently deleted orders from trash view
        setTrashOrders(prevOrders =>
          prevOrders.filter(order => !selectedOrderIds.has(order._id))
        );
        
        setSelectedOrderIds(new Set());
        setShowPermanentDeleteConfirm(false);
        toast.success(`Permanently deleted ${response.data.deletedCount} orders`);
        
        // Refresh to update pagination
        await fetchTrashOrders();
      } else {
        toast.error('Failed to permanently delete orders');
      }
    } catch (error) {
      console.error('Permanent delete error:', error);
      if (error.response?.status === 403) {
        toast.error('Permanent delete is disabled or insufficient permissions');
      } else {
        toast.error(error.response?.data?.message || 'Error permanently deleting orders');
      }
    } finally {
      setBulkLoading(false);
      setShowPermanentDeleteConfirm(false);
      setPermanentDeleteStep(0);
      setDeleteConfirmText('');
    }
  };

  // Format date for display
  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
  };

  // Get status badge class
  const getStatusBadgeClass = (status) => {
    const baseClass = 'admin-orders-status-badge';
    switch (status) {
      case 'pending': return `${baseClass} ${baseClass}--pending`;
      case 'paid': return `${baseClass} ${baseClass}--paid`;
      case 'shipped': return `${baseClass} ${baseClass}--shipped`;
      case 'delivered': return `${baseClass} ${baseClass}--delivered`;
      case 'cancelled': return `${baseClass} ${baseClass}--cancelled`;
      default: return baseClass;
    }
  };

  if (loading && trashOrders.length === 0) {
    return (
      <div className="admin-orders-container">
        <div className="admin-orders-loading">Loading trash orders...</div>
      </div>
    );
  }

  return (
    <div className="admin-orders-container">
      <div className="admin-orders-header">
        <h1>🗑️ Trash - Deleted Orders</h1>
        <div className="admin-orders-stats">
          <span>Total: {totalOrders} deleted orders</span>
        </div>
      </div>

      {/* Navigation */}
      <div className="admin-orders-nav">
        <button 
          onClick={() => window.history.back()}
          className="admin-orders-back-btn"
        >
          ← Back to Orders
        </button>
      </div>

      {/* Filters */}
      <div className="admin-orders-filters">
        <div className="admin-orders-search">
          <input
            type="text"
            placeholder="Search deleted orders..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            className="admin-orders-search-input"
            aria-label="Search deleted orders"
          />
        </div>

        <div className="admin-orders-filter-group">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="admin-orders-filter-select"
            aria-label="Filter by status"
          >
            <option value="all">All Status</option>
            <option value="pending">Pending</option>
            <option value="paid">Paid</option>
            <option value="shipped">Shipped</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <select
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="admin-orders-filter-select"
            aria-label="Filter by deletion date"
          >
            <option value="all">All Time</option>
            <option value="today">Deleted Today</option>
            <option value="7days">Last 7 Days</option>
            <option value="30days">Last 30 Days</option>
          </select>
        </div>
      </div>

      {/* Bulk Actions Bar */}
      {selectedOrderIds.size > 0 && (
        <div className="admin-orders-bulkbar admin-orders-bulkbar--trash">
          <div className="admin-orders-selected-count">
            {selectedOrderIds.size} order(s) selected
          </div>
          
          <div className="admin-orders-bulk-actions">
            <button
              onClick={handleBulkRestore}
              disabled={bulkLoading}
              className="admin-orders-bulk-btn admin-orders-bulk-btn--restore"
            >
              {bulkLoading ? 'Restoring...' : 'Restore Selected'}
            </button>
            
            <button
              onClick={handlePermanentDeleteClick}
              disabled={bulkLoading}
              className="admin-orders-bulk-btn admin-orders-bulk-btn--permanent-delete"
            >
              Permanently Delete
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="admin-orders-error">
          {error}
          <button onClick={fetchTrashOrders} className="admin-orders-retry-btn">
            Retry
          </button>
        </div>
      )}

      {/* Orders Table */}
      <div className="admin-orders-table-container">
        <table className="admin-orders-table">
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  checked={isAllSelected()}
                  onChange={(e) => handleSelectAll(e.target.checked)}
                  className="admin-orders-checkbox"
                  disabled={bulkLoading}
                  aria-label="Select all orders on this page"
                />
              </th>
              <th>Order ID</th>
              <th>Customer</th>
              <th>Total</th>
              <th>Status</th>
              <th>Deleted Date</th>
              <th>Deleted By</th>
              <th>Reason</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {trashOrders.length === 0 ? (
              <tr>
                <td colSpan="9" className="admin-orders-empty">
                  {loading ? 'Loading...' : 'No deleted orders found'}
                </td>
              </tr>
            ) : (
              trashOrders.map((order) => (
                <tr key={order._id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={selectedOrderIds.has(order._id)}
                      onChange={(e) => handleOrderSelection(order._id, e.target.checked)}
                      className="admin-orders-checkbox"
                      disabled={bulkLoading}
                      aria-label={`Select order ${order.orderNumber}`}
                    />
                  </td>
                  <td className="admin-orders-order-id">
                    {order.orderNumber}
                  </td>
                  <td>
                    <div className="admin-orders-customer">
                      <div className="admin-orders-customer-name">
                        {order.customerName}
                      </div>
                      {order.customerEmail && (
                        <div className="admin-orders-customer-email">
                          {order.customerEmail}
                        </div>
                      )}
                    </div>
                  </td>
                  <td>₹{order.total?.toFixed(2) || '0.00'}</td>
                  <td>
                    <span className={getStatusBadgeClass(order.status)}>
                      {order.status}
                    </span>
                  </td>
                  <td>{formatDate(order.deletedAt)}</td>
                  <td>{order.deletedBy || 'Unknown'}</td>
                  <td>
                    <span 
                      className="admin-orders-delete-reason" 
                      title={order.deleteReason}
                    >
                      {order.deleteReason && order.deleteReason.length > 30 
                        ? `${order.deleteReason.substring(0, 30)}...` 
                        : order.deleteReason || '-'
                      }
                    </span>
                  </td>
                  <td>
                    <button
                      onClick={() => handleSingleRestore(order._id)}
                      disabled={bulkLoading}
                      className="admin-orders-btn admin-orders-btn--restore"
                      aria-label="Restore order"
                    >
                      Restore
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="admin-orders-pagination">
          <button
            onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
            disabled={currentPage === 1 || bulkLoading}
            className="admin-orders-pagination-btn"
            aria-label="Previous page"
          >
            Previous
          </button>
          
          <div className="admin-orders-pagination-pages">
            {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
              const page = Math.max(1, Math.min(totalPages - 4, currentPage - 2)) + i;
              return (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  disabled={bulkLoading}
                  className={`admin-orders-pagination-btn ${
                    currentPage === page ? 'admin-orders-pagination-btn--active' : ''
                  }`}
                  aria-label={`Page ${page}`}
                >
                  {page}
                </button>
              );
            })}
          </div>
          
          <button
            onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
            disabled={currentPage === totalPages || bulkLoading}
            className="admin-orders-pagination-btn"
            aria-label="Next page"
          >
            Next
          </button>
        </div>
      )}

      {/* Permanent Delete Confirmation Modal */}
      {showPermanentDeleteConfirm && (
        <div className="admin-orders-modal-overlay">
          <div className="admin-orders-modal admin-orders-modal--danger">
            <h3>⚠️ Permanent Delete Confirmation</h3>
            <p>
              You are about to <strong>permanently delete</strong> {selectedOrderIds.size} order(s). 
              This action <strong>CANNOT BE UNDONE</strong>.
            </p>
            <p>
              Type <strong>DELETE</strong> to confirm:
            </p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              className="admin-orders-confirm-input"
              placeholder="Type DELETE here"
              autoFocus
            />
            
            <div className="admin-orders-modal-actions">
              <button
                onClick={() => {
                  setShowPermanentDeleteConfirm(false);
                  setDeleteConfirmText('');
                }}
                className="admin-orders-btn admin-orders-btn--cancel"
                disabled={bulkLoading}
              >
                Cancel
              </button>
              <button
                onClick={handlePermanentDeleteConfirm}
                disabled={deleteConfirmText !== 'DELETE' || bulkLoading}
                className="admin-orders-btn admin-orders-btn--danger"
              >
                {bulkLoading ? 'Deleting...' : 'Permanently Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminOrdersTrash;