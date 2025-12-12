import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../../config';

const AdminOrderDetails = ({ order, orderId, onClose }) => {
  const [orderData, setOrderData] = useState(order || null);
  const [loading, setLoading] = useState(!order && !!orderId);
  const [error, setError] = useState('');

  useEffect(() => {
    if (orderId && !order) {
      fetchOrderDetails();
    }
  }, [orderId, order]);

  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [onClose]);

  const fetchOrderDetails = async () => {
    try {
      setLoading(true);
      const adminToken = localStorage.getItem('adminToken');
      if (!adminToken) {
        setError('No admin token found. Please login again.');
        return;
      }

      const response = await axios.get(`${API_BASE_URL}/orders/${orderId}`, {
        headers: {
          Authorization: `Bearer ${adminToken}`
        }
      });

      if (response.data.success) {
        setOrderData(response.data.order);
      } else {
        setError('Failed to fetch order details');
      }
    } catch (error) {
      console.error('Fetch order details error:', error);
      setError(error.response?.data?.message || 'Error fetching order details');
    } finally {
      setLoading(false);
    }
  };

  if (!orderData && !loading) return null;

  if (loading) {
    return (
      <div className="admin-order-details">
        <div className="admin-order-details-header">
          <h2>Loading Order Details...</h2>
          <button onClick={onClose} className="admin-order-details-btn admin-order-details-btn--close">
            ×
          </button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="admin-order-details">
        <div className="admin-order-details-header">
          <h2>Error</h2>
          <button onClick={onClose} className="admin-order-details-btn admin-order-details-btn--close">
            ×
          </button>
        </div>
        <div className="admin-order-details-content">
          <div className="admin-order-details-error">{error}</div>
        </div>
      </div>
    );
  }

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
  };

  const getStatusBadgeClass = (status) => {
    const baseClass = 'admin-order-details-status-badge';
    switch (status) {
      case 'pending': return `${baseClass} ${baseClass}--pending`;
      case 'paid': return `${baseClass} ${baseClass}--paid`;
      case 'shipped': return `${baseClass} ${baseClass}--shipped`;
      case 'delivered': return `${baseClass} ${baseClass}--delivered`;
      case 'cancelled': return `${baseClass} ${baseClass}--cancelled`;
      default: return baseClass;
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="admin-order-details">
      <div className="admin-order-details-header">
        <h2>Order Details</h2>
        <div className="admin-order-details-header-actions">
          <button onClick={handlePrint} className="admin-order-details-btn admin-order-details-btn--print">
            Print
          </button>
          <button onClick={onClose} className="admin-order-details-btn admin-order-details-btn--close" aria-label="Close modal">
            ×
          </button>
        </div>
      </div>

      <div className="admin-order-details-content">
        {/* Order Information */}
        <div className="admin-order-details-section">
          <h3>Order Information</h3>
          <div className="admin-order-details-grid">
            <div className="admin-order-details-field">
              <span className="admin-order-details-label">Order ID:</span>
              <span className="admin-order-details-value">
                {orderData._id}
              </span>
            </div>
            <div className="admin-order-details-field">
              <span className="admin-order-details-label">Short ID:</span>
              <span className="admin-order-details-value">
                {orderData._id.slice(0, 8)}
              </span>
            </div>
            <div className="admin-order-details-field">
              <span className="admin-order-details-label">Status:</span>
              <span className={getStatusBadgeClass(orderData.status)}>
                {orderData.status}
              </span>
            </div>
            <div className="admin-order-details-field">
              <span className="admin-order-details-label">Date Placed:</span>
              <span className="admin-order-details-value">
                {formatDate(orderData.createdAt || orderData.placedAt)}
              </span>
            </div>
            <div className="admin-order-details-field">
              <span className="admin-order-details-label">Payment Method:</span>
              <span className="admin-order-details-value">
                {orderData.paymentMethod || 'COD (Cash on Delivery)'}
              </span>
            </div>
          </div>
        </div>

        {/* Customer Information */}
        <div className="admin-order-details-section">
          <h3>Customer Information</h3>
          <div className="admin-order-details-grid">
            <div className="admin-order-details-field">
              <span className="admin-order-details-label">Name:</span>
              <span className="admin-order-details-value">{orderData.customerName || 'N/A'}</span>
            </div>
            {orderData.customerEmail && (
              <div className="admin-order-details-field">
                <span className="admin-order-details-label">Email:</span>
                <span className="admin-order-details-value">{orderData.customerEmail}</span>
              </div>
            )}
            {orderData.customerPhone && (
              <div className="admin-order-details-field">
                <span className="admin-order-details-label">Phone:</span>
                <span className="admin-order-details-value">{orderData.customerPhone}</span>
              </div>
            )}
          </div>
        </div>

        {/* Shipping Address */}
        {orderData.shippingAddress && (
          <div className="admin-order-details-section">
            <h3>Shipping Address</h3>
            <div className="admin-order-details-address">
              <div>{orderData.shippingAddress.street}</div>
              <div>{orderData.shippingAddress.city}, {orderData.shippingAddress.state}</div>
              <div>{orderData.shippingAddress.postalCode}</div>
              {orderData.shippingAddress.country && (
                <div>{orderData.shippingAddress.country}</div>
              )}
            </div>
          </div>
        )}

        {/* Order Items */}
        <div className="admin-order-details-section">
          <h3>Order Items</h3>
          <div className="admin-order-details-items">
            {orderData.items && orderData.items.length > 0 ? (
              orderData.items.map((item, index) => (
                <div key={index} className="admin-order-details-item">
                  <div className="admin-order-details-item-image">
                    {item.image ? (
                      <img 
                        src={item.image} 
                        alt={item.name || 'Product'} 
                        className="admin-order-details-item-img"
                      />
                    ) : (
                      <div className="admin-order-details-item-placeholder">
                        No Image
                      </div>
                    )}
                  </div>
                  <div className="admin-order-details-item-info">
                    <h4 className="admin-order-details-item-name">{item.name || item.title || 'Product'}</h4>
                    {item.size && (
                      <div className="admin-order-details-item-detail">
                        Size: {item.size}
                      </div>
                    )}
                    {item.color && (
                      <div className="admin-order-details-item-detail">
                        Color: {item.color}
                      </div>
                    )}
                    <div className="admin-order-details-item-quantity">
                      Quantity: {item.quantity || 1}
                    </div>
                    <div className="admin-order-details-item-price">
                      ₹{item.price ? (item.price * (item.quantity || 1)).toFixed(2) : '0.00'}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="admin-order-details-no-items">No items found</div>
            )}
          </div>
        </div>

        {/* Order Summary */}
        <div className="admin-order-details-section">
          <h3>Order Summary</h3>
          <div className="admin-order-details-summary">
            <div className="admin-order-details-summary-row">
              <span>Subtotal:</span>
              <span>₹{orderData.subtotal?.toFixed(2) || '0.00'}</span>
            </div>
            {orderData.shipping && orderData.shipping > 0 && (
              <div className="admin-order-details-summary-row">
                <span>Shipping:</span>
                <span>₹{orderData.shipping.toFixed(2)}</span>
              </div>
            )}
            {orderData.tax && orderData.tax > 0 && (
              <div className="admin-order-details-summary-row">
                <span>Tax:</span>
                <span>₹{orderData.tax.toFixed(2)}</span>
              </div>
            )}
            <div className="admin-order-details-summary-row admin-order-details-summary-total">
              <span>Total:</span>
              <span>₹{orderData.total?.toFixed(2) || '0.00'}</span>
            </div>
          </div>
        </div>

        {/* Notes */}
        {orderData.notes && (
          <div className="admin-order-details-section">
            <h3>Order Notes</h3>
            <div className="admin-order-details-notes">
              {orderData.notes}
            </div>
          </div>
        )}

        {/* Tracking Information */}
        {orderData.trackingNumber && (
          <div className="admin-order-details-section">
            <h3>Tracking Information</h3>
            <div className="admin-order-details-field">
              <span className="admin-order-details-label">Tracking Number:</span>
              <span className="admin-order-details-value">{orderData.trackingNumber}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminOrderDetails;