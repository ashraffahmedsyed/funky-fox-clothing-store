import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API_BASE_URL } from '../../config';
import AdminOrderDetails from './AdminOrderDetails';
import BulkProgressBar from '../components/BulkProgressBar';
import BulkTimeline from '../components/BulkTimeline';
import UndoSnackbar from '../../components/UndoSnackbar';
import { useToast } from '../../components/ToastProvider';
import { chunkArray, processChunksSequential, retryFailedChunks, createCancellationController } from '../utils/chunkUtils';
import '../../styles/adminOrders.css';

const AdminOrders = () => {
  const toast = useToast();
  const navigate = useNavigate();
  
  const [allOrders, setAllOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [showOrderDetails, setShowOrderDetails] = useState(false);
  
  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const ordersPerPage = 10;
  
  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  
  // Loading states for individual order operations
  const [updatingOrders, setUpdatingOrders] = useState(new Set());
  
  // Bulk selection
  const [selectedOrderIds, setSelectedOrderIds] = useState(new Set());
  const [bulkStatus, setBulkStatus] = useState('');
  const [bulkLoading, setBulkLoading] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  
  // Chunked bulk operations
  const [chunkProgress, setChunkProgress] = useState({
    running: false,
    cancelled: false,
    totalItems: 0,
    processedItems: 0,
    totalChunks: 0,
    completedChunks: 0,
    failedCount: 0,
    chunkResults: [],
    failedIds: [],
    operation: ''
  });
  const [concurrencyEnabled, setConcurrencyEnabled] = useState(false);
  const [showRetryFailed, setShowRetryFailed] = useState(false);
  const cancellationController = useRef(null);
  
  // Undo snackbar state
  const [undoState, setUndoState] = useState({
    show: false,
    pendingDeleteIds: [],
    undoRunning: false
  });
  
  // Constants
  const CHUNK_SIZE = 300;
  const MAX_CONCURRENCY = 3;

  useEffect(() => {
    fetchOrders();
  }, []);

  // Fetch orders from API
  const fetchOrders = async () => {
    try {
      setLoading(true);
      setError('');
      
      const adminToken = localStorage.getItem('adminToken');
      if (!adminToken) {
        setError('No admin token found. Please login again.');
        return;
      }

      const response = await axios.get(`${API_BASE_URL}/orders/list`, {
        headers: {
          Authorization: `Bearer ${adminToken}`
        }
      });

      if (response.data.success) {
        setAllOrders(response.data.orders || []);
      } else {
        setError('Failed to fetch orders');
      }
    } catch (error) {
      console.error('Fetch orders error:', error);
      setError(error.response?.data?.message || 'Error fetching orders');
    } finally {
      setLoading(false);
    }
  };

  // Update order status
  const updateOrderStatus = async (orderId, newStatus) => {
    try {
      setUpdatingOrders(prev => new Set([...prev, orderId]));
      
      const adminToken = localStorage.getItem('adminToken');
      if (!adminToken) {
        window.alert('No admin token found. Please login again.');
        return;
      }

      const response = await axios.put(
        `${API_BASE_URL}/orders/${orderId}/status`,
        { status: newStatus },
        {
          headers: {
            Authorization: `Bearer ${adminToken}`
          }
        }
      );

      if (response.data.success) {
        // Optimistically update UI
        setAllOrders(prevOrders =>
          prevOrders.map(order =>
            order._id === orderId
              ? { ...order, status: newStatus }
              : order
          )
        );
        
        // Show success message
        toast.success(`Order status updated to ${newStatus}`);
      } else {
        toast.error('Failed to update order status');
      }
    } catch (error) {
      console.error('Update status error:', error);
      toast.error(error.response?.data?.message || 'Error updating order status');
    } finally {
      setUpdatingOrders(prev => {
        const newSet = new Set([...prev]);
        newSet.delete(orderId);
        return newSet;
      });
    }
  };

  // View order details
  const viewOrderDetails = async (orderId) => {
    try {
      const adminToken = localStorage.getItem('adminToken');
      if (!adminToken) {
        toast.error('No admin token found. Please login again.');
        return;
      }

      const response = await axios.get(`${API_BASE_URL}/orders/${orderId}`, {
        headers: {
          Authorization: `Bearer ${adminToken}`
        }
      });

      if (response.data.success) {
        setSelectedOrder(response.data.order);
        setShowOrderDetails(true);
      } else {
        toast.error('Failed to fetch order details');
      }
    } catch (error) {
      console.error('Fetch order details error:', error);
      toast.error(error.response?.data?.message || 'Error fetching order details');
    }
  };

  // Filter orders based on current filters
  const getFilteredOrders = () => {
    let filtered = allOrders;

    // Search filter
    if (searchTerm) {
      const searchLower = searchTerm.toLowerCase();
      filtered = filtered.filter(order => 
        order._id.toLowerCase().includes(searchLower) ||
        order.customerEmail?.toLowerCase().includes(searchLower) ||
        order.customerName?.toLowerCase().includes(searchLower)
      );
    }

    // Status filter
    if (statusFilter !== 'all') {
      filtered = filtered.filter(order => order.status === statusFilter);
    }

    // Date filter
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
        filtered = filtered.filter(order => {
          const orderDate = new Date(order.createdAt || order.placedAt);
          return orderDate >= startDate;
        });
      }
    }

    return filtered;
  };

  // Get current page orders
  const getCurrentPageOrders = () => {
    const filtered = getFilteredOrders();
    const startIndex = (currentPage - 1) * ordersPerPage;
    const endIndex = startIndex + ordersPerPage;
    return filtered.slice(startIndex, endIndex);
  };

  // Get total pages
  const getTotalPages = () => {
    const filtered = getFilteredOrders();
    return Math.ceil(filtered.length / ordersPerPage);
  };

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, dateFilter]);

  // Clear selections when page changes
  useEffect(() => {
    setSelectedOrderIds(new Set());
  }, [currentPage, searchTerm, statusFilter, dateFilter]);

  // Handle individual order selection
  const handleOrderSelection = (orderId, checked) => {
    const newSelected = new Set(selectedOrderIds);
    if (checked) {
      newSelected.add(orderId);
    } else {
      newSelected.delete(orderId);
    }
    setSelectedOrderIds(newSelected);
  };

  // Handle select all on current page
  const handleSelectAll = (checked) => {
    const currentPageOrders = getCurrentPageOrders();
    const newSelected = new Set(selectedOrderIds);
    
    if (checked) {
      currentPageOrders.forEach(order => newSelected.add(order._id));
    } else {
      currentPageOrders.forEach(order => newSelected.delete(order._id));
    }
    setSelectedOrderIds(newSelected);
  };

  // Check if all current page orders are selected
  const isAllSelected = () => {
    const currentPageOrders = getCurrentPageOrders();
    return currentPageOrders.length > 0 && 
           currentPageOrders.every(order => selectedOrderIds.has(order._id));
  };

  // Reset chunk progress
  const resetChunkProgress = () => {
    setChunkProgress({
      running: false,
      cancelled: false,
      totalItems: 0,
      processedItems: 0,
      totalChunks: 0,
      completedChunks: 0,
      failedCount: 0,
      chunkResults: [],
      failedIds: [],
      operation: ''
    });
  };

  // Cancel ongoing operation
  const cancelOperation = () => {
    if (cancellationController.current) {
      cancellationController.current.abort();
    }
    setChunkProgress(prev => ({ ...prev, cancelled: true, running: false }));
    setBulkLoading(false);
    toast.warning('Bulk operation cancelled by user');
  };

  // Handle undo delete
  const handleUndoDelete = () => {
    setUndoState({
      show: false,
      pendingDeleteIds: [],
      undoRunning: false
    });
    toast.info('Delete operation cancelled');
  };

  // Handle confirm delete (after undo timer expires)
  const handleConfirmDelete = async () => {
    setUndoState(prev => ({ ...prev, show: false }));
    
    if (undoState.pendingDeleteIds.length === 0) return;
    
    try {
      await performBulkDelete(undoState.pendingDeleteIds);
    } catch (error) {
      toast.error('Failed to delete orders');
    } finally {
      setUndoState({
        show: false,
        pendingDeleteIds: [],
        undoRunning: false
      });
    }
  };

  // Process chunk for status update
  const processStatusChunk = async (chunk) => {
    const adminToken = localStorage.getItem('adminToken');
    const response = await axios.post(`${API_BASE_URL}/admin-extras/orders/bulk-status`, {
      ids: chunk,
      status: bulkStatus
    }, {
      headers: { Authorization: `Bearer ${adminToken}` },
      signal: cancellationController.current?.signal
    });

    if (response.data.success) {
      return { count: response.data.updatedCount || chunk.length };
    } else {
      throw new Error(response.data.message || 'Failed to update status');
    }
  };

  // Process chunk for soft delete
  const processDeleteChunk = async (chunk) => {
    const adminToken = localStorage.getItem('adminToken');
    const response = await axios.patch(`${API_BASE_URL}/admin-extras/orders/bulk-soft-delete`, {
      ids: chunk,
      reason: 'Bulk deletion via admin interface'
    }, {
      headers: { Authorization: `Bearer ${adminToken}` },
      signal: cancellationController.current?.signal
    });

    if (response.data.success) {
      return { count: response.data.deletedCount || chunk.length };
    } else {
      throw new Error(response.data.message || 'Failed to move orders to trash');
    }
  };

  // Bulk status update with chunking
  const handleBulkStatusUpdate = async () => {
    if (!bulkStatus || selectedOrderIds.size === 0) {
      toast.warning('Please select orders and status');
      return;
    }

    try {
      setBulkLoading(true);
      const idsArray = Array.from(selectedOrderIds);
      
      // Reset progress
      resetChunkProgress();
      
      if (idsArray.length <= 500) {
        // Single request for small selections
        toast.info(`Updating ${idsArray.length} orders...`);
        
        await processStatusChunk(idsArray);
        
        // Optimistically update UI
        setAllOrders(prevOrders =>
          prevOrders.map(order =>
            selectedOrderIds.has(order._id)
              ? { ...order, status: bulkStatus }
              : order
          )
        );
        
        setSelectedOrderIds(new Set());
        setBulkStatus('');
        toast.success(`Successfully updated ${idsArray.length} orders to ${bulkStatus}`);
        
      } else {
        // Chunked processing for large selections
        const chunks = chunkArray(idsArray, CHUNK_SIZE);
        
        toast.info(`Starting bulk status update for ${idsArray.length} orders...`);
        
        // Setup cancellation
        cancellationController.current = createCancellationController();
        
        // Initialize progress
        setChunkProgress({
          running: true,
          cancelled: false,
          totalItems: idsArray.length,
          processedItems: 0,
          totalChunks: chunks.length,
          completedChunks: 0,
          failedCount: 0,
          chunkResults: [],
          failedIds: [],
          operation: 'Updating status'
        });
        
        const results = await processChunksSequential(chunks, processStatusChunk, {
          signal: cancellationController.current.signal,
          concurrency: concurrencyEnabled ? MAX_CONCURRENCY : 1,
          onProgress: (completed, total, processed) => {
            setChunkProgress(prev => ({
              ...prev,
              completedChunks: completed,
              processedItems: processed
            }));
          },
          onChunkComplete: (index, result) => {
            setChunkProgress(prev => ({
              ...prev,
              chunkResults: [...prev.chunkResults, { ...result, success: true, index }]
            }));
          },
          onError: (index, error, attempt) => {
            console.error(`Chunk ${index} error (attempt ${attempt}):`, error);
            setChunkProgress(prev => ({
              ...prev,
              chunkResults: [...prev.chunkResults, { success: false, error: error.message, index, attempt }]
            }));
          }
        });
        
        // Update final progress
        setChunkProgress(prev => ({
          ...prev,
          running: false,
          failedCount: results.failedItems,
          failedIds: results.failedIds
        }));
        
        if (!results.cancelled) {
          // Update UI for successful items
          const successfulIds = idsArray.filter(id => !results.failedIds.includes(id));
          setAllOrders(prevOrders =>
            prevOrders.map(order =>
              successfulIds.includes(order._id)
                ? { ...order, status: bulkStatus }
                : order
            )
          );
          
          // Show summary
          const successCount = results.successfulItems;
          if (results.failedItems > 0) {
            toast.warning(`Updated ${successCount} orders successfully. ${results.failedItems} failed.`);
            setShowRetryFailed(true);
          } else {
            toast.success(`Successfully updated all ${successCount} orders to ${bulkStatus}`);
            setSelectedOrderIds(new Set());
            setBulkStatus('');
          }
        }
      }
      
    } catch (error) {
      console.error('Bulk status update error:', error);
      if (error.name !== 'AbortError') {
        toast.error(error.response?.data?.message || 'Error updating orders');
      }
      setChunkProgress(prev => ({ ...prev, running: false }));
    } finally {
      setBulkLoading(false);
    }
  };

  // Bulk delete with chunking
  const handleBulkDelete = async () => {
    if (selectedOrderIds.size === 0) {
      toast.warning('Please select orders to move to trash');
      return;
    }

    // Show undo snackbar instead of immediate deletion
    const idsArray = Array.from(selectedOrderIds);
    setUndoState({
      show: true,
      pendingDeleteIds: idsArray,
      undoRunning: true
    });
    
    // Clear selection immediately to show user the action was registered
    setSelectedOrderIds(new Set());
  };

  // Perform the actual bulk delete
  const performBulkDelete = async (idsArray) => {
    try {
      setBulkLoading(true);
      
      // Reset progress
      resetChunkProgress();
      
      if (idsArray.length <= 500) {
        // Single request for small selections
        toast.info(`Moving ${idsArray.length} orders to trash...`);
        
        await processDeleteChunk(idsArray);
        
        // Remove deleted orders from UI
        setAllOrders(prevOrders =>
          prevOrders.filter(order => !idsArray.includes(order._id))
        );
        
        toast.success(`Successfully moved ${idsArray.length} orders to trash`);
        
      } else {
        // Chunked processing for large selections
        const chunks = chunkArray(idsArray, CHUNK_SIZE);
        
        toast.info(`Starting bulk move to trash for ${idsArray.length} orders...`);
        
        // Setup cancellation
        cancellationController.current = createCancellationController();
        
        // Initialize progress
        setChunkProgress({
          running: true,
          cancelled: false,
          totalItems: idsArray.length,
          processedItems: 0,
          totalChunks: chunks.length,
          completedChunks: 0,
          failedCount: 0,
          chunkResults: [],
          failedIds: [],
          operation: 'Moving orders to trash'
        });
        
        const results = await processChunksSequential(chunks, processDeleteChunk, {
          signal: cancellationController.current.signal,
          concurrency: concurrencyEnabled ? MAX_CONCURRENCY : 1,
          onProgress: (completed, total, processed) => {
            setChunkProgress(prev => ({
              ...prev,
              completedChunks: completed,
              processedItems: processed
            }));
          },
          onChunkComplete: (index, result) => {
            setChunkProgress(prev => ({
              ...prev,
              chunkResults: [...prev.chunkResults, { ...result, success: true, index }]
            }));
          },
          onError: (index, error, attempt) => {
            console.error(`Chunk ${index} error (attempt ${attempt}):`, error);
            setChunkProgress(prev => ({
              ...prev,
              chunkResults: [...prev.chunkResults, { success: false, error: error.message, index, attempt }]
            }));
          }
        });
        
        // Update final progress
        setChunkProgress(prev => ({
          ...prev,
          running: false,
          failedCount: results.failedItems,
          failedIds: results.failedIds
        }));
        
        if (!results.cancelled) {
          // Remove successfully deleted orders from UI
          const successfulIds = idsArray.filter(id => !results.failedIds.includes(id));
          setAllOrders(prevOrders =>
            prevOrders.filter(order => !successfulIds.includes(order._id))
          );
          
          // Show summary
          const successCount = results.successfulItems;
          if (results.failedItems > 0) {
            toast.warning(`Moved ${successCount} orders to trash successfully. ${results.failedItems} failed.`);
            setShowRetryFailed(true);
          } else {
            toast.success(`Successfully moved all ${successCount} orders to trash`);
          }
        }
      }
      
    } catch (error) {
      console.error('Bulk soft delete error:', error);
      if (error.name !== 'AbortError') {
        toast.error(error.response?.data?.message || 'Error moving orders to trash');
      }
      setChunkProgress(prev => ({ ...prev, running: false }));
    } finally {
      setBulkLoading(false);
    }
  };

  // Retry failed operations
  const handleRetryFailed = async () => {
    if (chunkProgress.failedIds.length === 0) return;

    try {
      setBulkLoading(true);
      setShowRetryFailed(false);
      
      toast.info(`Retrying ${chunkProgress.failedIds.length} failed items...`);
      
      // Setup new cancellation controller
      cancellationController.current = createCancellationController();
      
      // Reset progress for retry
      const retryProgress = {
        running: true,
        cancelled: false,
        totalItems: chunkProgress.failedIds.length,
        processedItems: 0,
        totalChunks: Math.ceil(chunkProgress.failedIds.length / CHUNK_SIZE),
        completedChunks: 0,
        failedCount: 0,
        chunkResults: [],
        failedIds: [],
        operation: `Retrying ${chunkProgress.operation.toLowerCase()}`
      };
      setChunkProgress(retryProgress);
      
      const processFn = chunkProgress.operation.includes('Moving') || chunkProgress.operation.includes('Deleting') ? processDeleteChunk : processStatusChunk;
      
      const results = await retryFailedChunks(
        chunkProgress.failedIds,
        CHUNK_SIZE,
        processFn,
        {
          signal: cancellationController.current.signal,
          concurrency: concurrencyEnabled ? MAX_CONCURRENCY : 1,
          onProgress: (completed, total, processed) => {
            setChunkProgress(prev => ({
              ...prev,
              completedChunks: completed,
              processedItems: processed
            }));
          },
          onChunkComplete: (index, result) => {
            setChunkProgress(prev => ({
              ...prev,
              chunkResults: [...prev.chunkResults, { ...result, success: true, index }]
            }));
          },
          onError: (index, error, attempt) => {
            console.error(`Retry chunk ${index} error (attempt ${attempt}):`, error);
            setChunkProgress(prev => ({
              ...prev,
              chunkResults: [...prev.chunkResults, { success: false, error: error.message, index, attempt }]
            }));
          }
        }
      );
      
      // Update final progress
      setChunkProgress(prev => ({
        ...prev,
        running: false,
        failedCount: results.failedItems,
        failedIds: results.failedIds
      }));
      
      if (!results.cancelled) {
        const successCount = results.successfulItems;
        if (results.failedItems > 0) {
          toast.warning(`Retry: ${successCount} succeeded, ${results.failedItems} still failed.`);
          setShowRetryFailed(true);
        } else {
          toast.success(`All ${successCount} failed items were successfully processed!`);
          setSelectedOrderIds(new Set());
          setBulkStatus('');
          resetChunkProgress();
        }
      }
      
    } catch (error) {
      console.error('Retry failed error:', error);
      if (error.name !== 'AbortError') {
        toast.error('Error retrying failed operations');
      }
      setChunkProgress(prev => ({ ...prev, running: false }));
    } finally {
      setBulkLoading(false);
    }
  };

  // Download failed IDs as CSV
  const downloadFailedIds = () => {
    const csvContent = 'Order ID\n' + chunkProgress.failedIds.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `failed-orders-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Export selected orders as CSV
  const handleExportSelected = async () => {
    if (selectedOrderIds.size === 0) {
      toast.warning('Please select orders to export');
      return;
    }

    try {
      setBulkLoading(true);
      toast.info('Exporting selected orders...');
      
      const adminToken = localStorage.getItem('adminToken');
      
      const response = await axios.post(`${API_BASE_URL}/admin-extras/orders/export-selected`, {
        ids: Array.from(selectedOrderIds)
      }, {
        headers: { Authorization: `Bearer ${adminToken}` },
        responseType: 'blob'
      });
      
      const filename = `selected-orders-${new Date().toISOString().split('T')[0]}.csv`;
      downloadCsvFromResponse(response, filename);
      
      toast.success('Selected orders exported successfully');
    } catch (error) {
      console.error('Export selected error:', error);
      toast.error(error.response?.data?.message || 'Error exporting selected orders');
    } finally {
      setBulkLoading(false);
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (cancellationController.current) {
        cancellationController.current.abort();
      }
    };
  }, []);

  // Download CSV helper
  const downloadCsvFromResponse = (response, filename) => {
    try {
      const blob = new Blob([response.data], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('CSV download error:', error);
      window.alert('Error downloading CSV file');
    }
  };

  // Export CSV
  const handleExportCSV = async () => {
    try {
      setBulkLoading(true);
      const adminToken = localStorage.getItem('adminToken');
      
      // Build query params based on current filters
      const params = new URLSearchParams();
      
      if (statusFilter !== 'all') {
        params.append('status', statusFilter);
      }
      
      if (searchTerm) {
        params.append('search', searchTerm);
      }
      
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
      
      const response = await axios.get(`${API_BASE_URL}/admin-extras/orders/export-csv?${params}`, {
        headers: {
          Authorization: `Bearer ${adminToken}`
        },
        responseType: 'blob'
      });
      
      const filename = `orders-${new Date().toISOString().split('T')[0]}.csv`;
      downloadCsvFromResponse(response, filename);
      
      toast.success('CSV export completed successfully');
    } catch (error) {
      console.error('CSV export error:', error);
      toast.error(error.response?.data?.message || 'Error exporting CSV');
    } finally {
      setBulkLoading(false);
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

  // Filter orders based on search term
  const filteredOrders = getCurrentPageOrders();
  const totalPages = getTotalPages();

  if (loading && allOrders.length === 0) {
    return (
      <div className="admin-orders-container">
        <div className="admin-orders-loading">Loading orders...</div>
      </div>
    );
  }

  return (
    <div className="admin-orders-container">
      <div className="admin-orders-header">
        <h1>Orders Management</h1>
        <div className="admin-orders-stats">
          <span>Total: {getFilteredOrders().length} orders</span>
        </div>
      </div>

      {/* Filters */}
        <div className="admin-orders-filters">
        <div className="admin-orders-search">
          <input
            type="text"
            placeholder="Search by Order ID or email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="admin-orders-search-input"
            aria-label="Search orders"
          />
        </div>

        <div className="admin-orders-filter-group">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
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
            onChange={(e) => setDateFilter(e.target.value)}
            className="admin-orders-filter-select"
            aria-label="Filter by date"
          >
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="7days">Last 7 Days</option>
            <option value="30days">Last 30 Days</option>
          </select>
        </div>
      </div>

      {/* Bulk Actions Bar */}
      {selectedOrderIds.size > 0 && (
        <div className="admin-orders-bulkbar">
          <div className="admin-orders-bulk-info">
            <div className="admin-orders-selected-count">
              Selected: {selectedOrderIds.size}
            </div>
            
            {/* Concurrency Toggle */}
            <label className="admin-orders-concurrency-toggle">
              <input
                type="checkbox"
                checked={concurrencyEnabled}
                onChange={(e) => setConcurrencyEnabled(e.target.checked)}
                disabled={chunkProgress.running}
              />
              Fast mode ({MAX_CONCURRENCY} concurrent)
            </label>
          </div>
          
          <div className="admin-orders-bulk-controls">
            <select
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value)}
              className="admin-orders-bulk-select"
              disabled={bulkLoading || chunkProgress.running}
            >
              <option value="">Select Status</option>
              <option value="pending">Pending</option>
              <option value="paid">Paid</option>
              <option value="shipped">Shipped</option>
              <option value="delivered">Delivered</option>
              <option value="cancelled">Cancelled</option>
            </select>
            
            <button
              onClick={handleBulkStatusUpdate}
              disabled={!bulkStatus || bulkLoading || chunkProgress.running}
              className="admin-orders-bulk-btn admin-orders-bulk-btn--update"
            >
              Apply Status
            </button>
            
            <button
              onClick={handleBulkDelete}
              disabled={bulkLoading || chunkProgress.running}
              className="admin-orders-bulk-btn admin-orders-bulk-btn--delete"
            >
              Move to Trash
            </button>
            
            <button
              onClick={handleExportSelected}
              disabled={bulkLoading || chunkProgress.running}
              className="admin-orders-bulk-btn admin-orders-bulk-btn--export"
            >
              Export Selected
            </button>

            {chunkProgress.running && (
              <button
                onClick={cancelOperation}
                className="admin-orders-cancel-btn"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      )}

      {/* Progress Bar */}
      {(chunkProgress.running || chunkProgress.failedCount > 0 || chunkProgress.cancelled) && (
        <BulkProgressBar
          totalItems={chunkProgress.totalItems}
          processedItems={chunkProgress.processedItems}
          totalChunks={chunkProgress.totalChunks}
          completedChunks={chunkProgress.completedChunks}
          failedCount={chunkProgress.failedCount}
          onCancel={chunkProgress.running ? cancelOperation : null}
          running={chunkProgress.running}
          chunkResults={chunkProgress.chunkResults}
          cancelled={chunkProgress.cancelled}
          operation={chunkProgress.operation}
        />
      )}

      {/* Bulk Timeline - Show detailed chunk progress for large operations */}
      {chunkProgress.running && chunkProgress.totalChunks > 1 && (
        <BulkTimeline
          chunks={chunkProgress.chunkResults}
          totalChunks={chunkProgress.totalChunks}
          completedChunks={chunkProgress.completedChunks}
          processedItems={chunkProgress.processedItems}
          operation={chunkProgress.operation}
          running={chunkProgress.running}
        />
      )}

      {/* Retry Failed Actions */}
      {showRetryFailed && chunkProgress.failedIds.length > 0 && !chunkProgress.running && (
        <div className="admin-orders-retry-section">
          <div className="admin-orders-retry-info">
            <span>❌ {chunkProgress.failedIds.length} items failed</span>
          </div>
          <div className="admin-orders-retry-actions">
            <button
              onClick={handleRetryFailed}
              disabled={bulkLoading}
              className="admin-orders-bulk-btn admin-orders-bulk-btn--retry"
            >
              Retry Failed
            </button>
            <button
              onClick={downloadFailedIds}
              className="admin-orders-bulk-btn admin-orders-bulk-btn--download"
            >
              Download Failed IDs
            </button>
            <button
              onClick={() => {
                setShowRetryFailed(false);
                resetChunkProgress();
                setSelectedOrderIds(new Set());
                setBulkStatus('');
              }}
              className="admin-orders-bulk-btn admin-orders-bulk-btn--dismiss"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Export and Filter Actions */}
      <div className="admin-orders-actions-bar">
        <button
          onClick={handleExportCSV}
          disabled={bulkLoading}
          className="admin-orders-export-btn"
        >
          {bulkLoading ? 'Exporting...' : 'Export CSV'}
        </button>
        
        <button
          onClick={() => navigate('/admin/orders/trash')}
          className="admin-orders-trash-btn"
          title="View deleted orders"
        >
          🗑️ Trash
        </button>
      </div>      {error && (
        <div className="admin-orders-error">
          {error}
          <button onClick={fetchOrders} className="admin-orders-retry-btn">
            Retry
          </button>
        </div>
      )}

      {/* Desktop Table View */}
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
                  disabled={chunkProgress.running}
                  aria-label="Select all orders on this page"
                />
              </th>
              <th>Order ID</th>
              <th>Customer</th>
              <th>Items</th>
              <th>Subtotal</th>
              <th>Total</th>
              <th>Status</th>
              <th>Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredOrders.length === 0 ? (
              <tr>
                <td colSpan="9" className="admin-orders-empty">
                  No orders found
                </td>
              </tr>
            ) : (
              filteredOrders.map((order) => (
                <tr key={order._id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={selectedOrderIds.has(order._id)}
                      onChange={(e) => handleOrderSelection(order._id, e.target.checked)}
                      className="admin-orders-checkbox"
                      disabled={chunkProgress.running}
                      aria-label={`Select order ${order._id.slice(0, 8)}`}
                    />
                  </td>
                  <td className="admin-orders-order-id">
                    {order._id.slice(0, 8)}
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
                  <td>{order.items?.length || 0} items</td>
                  <td>₹{order.subtotal?.toFixed(2) || '0.00'}</td>
                  <td>₹{order.total?.toFixed(2) || '0.00'}</td>
                  <td>
                    <span className={getStatusBadgeClass(order.status)}>
                      {order.status}
                    </span>
                  </td>
                  <td>{formatDate(order.createdAt || order.placedAt)}</td>
                  <td>
                    <div className="admin-orders-actions">
                      <button
                        onClick={() => viewOrderDetails(order._id)}
                        className="admin-orders-btn admin-orders-btn--view"
                        disabled={chunkProgress.running}
                        title={chunkProgress.running ? "Bulk operation in progress" : "View order details"}
                        aria-label="View order details"
                      >
                        View
                      </button>
                      
                      {order.status === 'pending' && (
                        <button
                          onClick={() => updateOrderStatus(order._id, 'paid')}
                          disabled={updatingOrders.has(order._id) || chunkProgress.running}
                          className="admin-orders-btn admin-orders-btn--pay"
                          title={chunkProgress.running ? "Bulk operation in progress" : "Mark as paid"}
                          aria-label="Mark as paid"
                        >
                          {updatingOrders.has(order._id) ? '...' : 'Mark Paid'}
                        </button>
                      )}
                      
                      <select
                        value={order.status}
                        onChange={(e) => updateOrderStatus(order._id, e.target.value)}
                        disabled={updatingOrders.has(order._id) || chunkProgress.running}
                        className="admin-orders-status-select"
                        title={chunkProgress.running ? "Bulk operation in progress" : "Change order status"}
                        aria-label="Change order status"
                      >
                        <option value="pending">Pending</option>
                        <option value="paid">Paid</option>
                        <option value="shipped">Shipped</option>
                        <option value="delivered">Delivered</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Card View */}
      <div className="admin-orders-cards">
        {filteredOrders.map((order) => (
          <div key={order._id} className="admin-orders-card">
            <div className="admin-orders-card-header">
              <div className="admin-orders-card-header-left">
                <input
                  type="checkbox"
                  checked={selectedOrderIds.has(order._id)}
                  onChange={(e) => handleOrderSelection(order._id, e.target.checked)}
                  className="admin-orders-checkbox"
                  disabled={chunkProgress.running}
                  aria-label={`Select order ${order._id.slice(0, 8)}`}
                />
                <div className="admin-orders-card-id">
                  {order._id.slice(0, 8)}
                </div>
              </div>
              <span className={getStatusBadgeClass(order.status)}>
                {order.status}
              </span>
            </div>
            
            <div className="admin-orders-card-content">
              <div className="admin-orders-card-customer">
                <strong>{order.customerName}</strong>
                {order.customerEmail && <div>{order.customerEmail}</div>}
              </div>
              
              <div className="admin-orders-card-details">
                <span>{order.items?.length || 0} items</span>
                <span>Sub: ₹{order.subtotal?.toFixed(2) || '0.00'}</span>
                <span>Total: ₹{order.total?.toFixed(2) || '0.00'}</span>
                <span>{formatDate(order.createdAt || order.placedAt)}</span>
              </div>
            </div>
            
            <div className="admin-orders-card-actions">
              <button
                onClick={() => viewOrderDetails(order._id)}
                className="admin-orders-btn admin-orders-btn--view"
                disabled={chunkProgress.running}
                title={chunkProgress.running ? "Bulk operation in progress" : "View order details"}
              >
                View
              </button>
              
              {order.status === 'pending' && (
                <button
                  onClick={() => updateOrderStatus(order._id, 'paid')}
                  disabled={updatingOrders.has(order._id) || chunkProgress.running}
                  className="admin-orders-btn admin-orders-btn--pay"
                  title={chunkProgress.running ? "Bulk operation in progress" : "Mark as paid"}
                >
                  {updatingOrders.has(order._id) ? '...' : 'Mark Paid'}
                </button>
              )}
              
              <select
                value={order.status}
                onChange={(e) => updateOrderStatus(order._id, e.target.value)}
                disabled={updatingOrders.has(order._id) || chunkProgress.running}
                className="admin-orders-status-select"
                title={chunkProgress.running ? "Bulk operation in progress" : "Change order status"}
              >
                <option value="pending">Pending</option>
                <option value="paid">Paid</option>
                <option value="shipped">Shipped</option>
                <option value="delivered">Delivered</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>
        ))}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="admin-orders-pagination">
          <button
            onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
            disabled={currentPage === 1 || chunkProgress.running}
            className="admin-orders-pagination-btn"
            title={chunkProgress.running ? "Bulk operation in progress" : "Previous page"}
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
                  disabled={chunkProgress.running}
                  className={`admin-orders-pagination-btn ${
                    currentPage === page ? 'admin-orders-pagination-btn--active' : ''
                  }`}
                  title={chunkProgress.running ? "Bulk operation in progress" : `Page ${page}`}
                  aria-label={`Page ${page}`}
                >
                  {page}
                </button>
              );
            })}
          </div>
          
          <button
            onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
            disabled={currentPage === totalPages || chunkProgress.running}
            className="admin-orders-pagination-btn"
            title={chunkProgress.running ? "Bulk operation in progress" : "Next page"}
            aria-label="Next page"
          >
            Next
          </button>
        </div>
      )}

      {/* Undo Snackbar */}
      <UndoSnackbar
        show={undoState.show}
        message={`Moving ${undoState.pendingDeleteIds.length} selected orders to trash — undo to cancel`}
        countdown={8}
        onUndo={handleUndoDelete}
        onConfirm={handleConfirmDelete}
        onClose={() => setUndoState(prev => ({ ...prev, show: false }))}
      />

      {/* Order Details Modal */}
      {showOrderDetails && selectedOrder && (
        <div className="admin-orders-modal-overlay" onClick={() => setShowOrderDetails(false)}>
          <div className="admin-orders-modal" onClick={(e) => e.stopPropagation()}>
            <AdminOrderDetails
              order={selectedOrder}
              onClose={() => {
                setShowOrderDetails(false);
                setSelectedOrder(null);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminOrders;