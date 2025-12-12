import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import '../styles/checkout.css';

const Checkout = () => {
  const navigate = useNavigate();
  const { cart, getCartTotals, createOrder } = useCart();
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  const [formData, setFormData] = useState({
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    shippingAddress: {
      name: '',
      phone: '',
      line1: '',
      city: '',
      state: '',
      pincode: '',
      country: 'India'
    }
  });

  // Redirect if cart is empty
  if (!cart || cart.length === 0) {
    navigate('/collection');
    return null;
  }

  const { subtotal, itemCount, shipping, total } = getCartTotals();

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    
    if (name.startsWith('address.')) {
      const addressField = name.split('.')[1];
      setFormData(prev => ({
        ...prev,
        shippingAddress: {
          ...prev.shippingAddress,
          [addressField]: value
        }
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        [name]: value
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      // Validation
      if (!formData.customerName || !formData.customerPhone) {
        throw new Error('Name and phone are required');
      }

      if (!formData.shippingAddress.name || !formData.shippingAddress.phone || 
          !formData.shippingAddress.line1 || !formData.shippingAddress.city || 
          !formData.shippingAddress.state || !formData.shippingAddress.pincode) {
        throw new Error('Please fill in all shipping address fields');
      }

      // Create order
      const orderData = {
        customerName: formData.customerName,
        customerPhone: formData.customerPhone,
        customerEmail: formData.customerEmail || null,
        shippingAddress: formData.shippingAddress
      };

      const result = await createOrder(orderData);
      
      if (result.success) {
        navigate(`/order-success/${result.order._id}`);
      } else {
        throw new Error(result.message || 'Order creation failed');
      }

    } catch (error) {
      console.error('Checkout error:', error);
      setError(error.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="checkout-container">
      <div className="checkout-wrapper">
        
        {/* Order Summary */}
        <div className="order-summary">
          <h2>Order Summary</h2>
          
          <div className="order-items">
            {cart.map((item, index) => (
              <div key={index} className="order-item">
                <div className="item-image">
                  <img 
                    src={item.image?.url || '/placeholder.jpg'} 
                    alt={item.title}
                  />
                </div>
                <div className="item-details">
                  <h4>{item.title}</h4>
                  <p>Size: {item.size}</p>
                  <p>Qty: {item.qty}</p>
                  <p className="item-price">₹{item.price}</p>
                </div>
              </div>
            ))}
          </div>
          
          <div className="order-totals">
            <div className="total-row">
              <span>Items ({itemCount}):</span>
              <span>₹{subtotal.toFixed(2)}</span>
            </div>
            <div className="total-row">
              <span>Shipping:</span>
              <span>{shipping === 0 ? 'FREE' : `₹${shipping}`}</span>
            </div>
            <div className="total-row total-final">
              <span>Total:</span>
              <span>₹{total.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Checkout Form */}
        <div className="checkout-form-section">
          <h2>Checkout</h2>
          
          {error && <div className="error-message">{error}</div>}
          
          <form onSubmit={handleSubmit} className="checkout-form">
            
            {/* Customer Info */}
            <div className="form-section">
              <h3>Contact Information</h3>
              
              <div className="form-group">
                <label htmlFor="customerName">Full Name *</label>
                <input
                  type="text"
                  id="customerName"
                  name="customerName"
                  value={formData.customerName}
                  onChange={handleInputChange}
                  required
                  disabled={loading}
                />
              </div>

              <div className="form-group">
                <label htmlFor="customerPhone">Phone Number *</label>
                <input
                  type="tel"
                  id="customerPhone"
                  name="customerPhone"
                  value={formData.customerPhone}
                  onChange={handleInputChange}
                  required
                  disabled={loading}
                />
              </div>

              <div className="form-group">
                <label htmlFor="customerEmail">Email (Optional)</label>
                <input
                  type="email"
                  id="customerEmail"
                  name="customerEmail"
                  value={formData.customerEmail}
                  onChange={handleInputChange}
                  disabled={loading}
                />
              </div>
            </div>

            {/* Shipping Address */}
            <div className="form-section">
              <h3>Shipping Address</h3>
              
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="address.name">Recipient Name *</label>
                  <input
                    type="text"
                    id="address.name"
                    name="address.name"
                    value={formData.shippingAddress.name}
                    onChange={handleInputChange}
                    required
                    disabled={loading}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="address.phone">Phone *</label>
                  <input
                    type="tel"
                    id="address.phone"
                    name="address.phone"
                    value={formData.shippingAddress.phone}
                    onChange={handleInputChange}
                    required
                    disabled={loading}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="address.line1">Address Line *</label>
                <input
                  type="text"
                  id="address.line1"
                  name="address.line1"
                  value={formData.shippingAddress.line1}
                  onChange={handleInputChange}
                  placeholder="House number, street, area"
                  required
                  disabled={loading}
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="address.city">City *</label>
                  <input
                    type="text"
                    id="address.city"
                    name="address.city"
                    value={formData.shippingAddress.city}
                    onChange={handleInputChange}
                    required
                    disabled={loading}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="address.state">State *</label>
                  <input
                    type="text"
                    id="address.state"
                    name="address.state"
                    value={formData.shippingAddress.state}
                    onChange={handleInputChange}
                    required
                    disabled={loading}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="address.pincode">PIN Code *</label>
                  <input
                    type="text"
                    id="address.pincode"
                    name="address.pincode"
                    value={formData.shippingAddress.pincode}
                    onChange={handleInputChange}
                    pattern="[0-9]{6}"
                    required
                    disabled={loading}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="address.country">Country</label>
                  <input
                    type="text"
                    id="address.country"
                    name="address.country"
                    value={formData.shippingAddress.country}
                    onChange={handleInputChange}
                    disabled={true}
                  />
                </div>
              </div>
            </div>

            {/* Payment Info */}
            <div className="form-section">
              <h3>Payment Method</h3>
              <div className="payment-option">
                <label className="payment-label">
                  <input type="radio" checked readOnly />
                  Cash on Delivery (COD)
                </label>
                <p className="payment-note">
                  Pay when your order is delivered to your doorstep
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="form-actions">
              <button 
                type="button" 
                onClick={() => navigate('/cart')}
                className="btn-secondary"
                disabled={loading}
              >
                Back to Cart
              </button>
              
              <button 
                type="submit" 
                className="btn-primary"
                disabled={loading}
              >
                {loading ? 'Placing Order...' : `Place Order (₹${total.toFixed(2)})`}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default Checkout;