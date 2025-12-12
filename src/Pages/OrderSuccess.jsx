import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import '../styles/orderSuccess.css';

const OrderSuccess = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [orderDetails, setOrderDetails] = useState(null);

  useEffect(() => {
    // Clear any remaining cart data
    localStorage.removeItem('funkyFoxCart');
  }, []);

  return (
    <div className="order-success-container">
      <div className="success-content">
        
        {/* Success Icon */}
        <div className="success-icon">
          <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="12" cy="12" r="10" fill="#10B981"/>
            <path d="M8.5 12.5L11 15L15.5 9.5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>

        {/* Success Message */}
        <div className="success-message">
          <h1>Order Placed Successfully!</h1>
          <p className="success-subtitle">
            Thank you for your order. We've received your order and will process it soon.
          </p>
        </div>

        {/* Order Info */}
        <div className="order-info">
          <div className="order-detail">
            <span className="label">Order ID:</span>
            <span className="value">{id}</span>
          </div>
          
          <div className="order-detail">
            <span className="label">Payment Method:</span>
            <span className="value">Cash on Delivery</span>
          </div>
          
          <div className="order-detail">
            <span className="label">Estimated Delivery:</span>
            <span className="value">3-5 Business Days</span>
          </div>
        </div>

        {/* What's Next */}
        <div className="next-steps">
          <h3>What's Next?</h3>
          <ul>
            <li>✅ Order confirmation sent</li>
            <li>📦 Order will be processed within 24 hours</li>
            <li>🚚 You'll receive tracking information once shipped</li>
            <li>💰 Pay when your order arrives</li>
          </ul>
        </div>

        {/* Action Buttons */}
        <div className="action-buttons">
          <button 
            onClick={() => navigate('/collection')}
            className="btn-primary"
          >
            Continue Shopping
          </button>
          
          <button 
            onClick={() => navigate('/')}
            className="btn-secondary"
          >
            Go Home
          </button>
        </div>

        {/* Support Info */}
        <div className="support-info">
          <p>
            Need help? Contact us at{' '}
            <a href="mailto:support@funkyfox.com">support@funkyfox.com</a>
          </p>
        </div>
      </div>
    </div>
  );
};

export default OrderSuccess;