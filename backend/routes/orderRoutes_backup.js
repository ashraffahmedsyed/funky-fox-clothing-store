const express = require('express');
const jwt = require('jsonwebtoken');
const Order = require('../models/Order');
const User = require('../models/User');
const Product = require('../models/Product');
const { sendNewOrderNotification } = require('../config/mailer');

const router = express.Router();

// JWT Secret
const JWT_SECRET = process.env.JWT_SECRET || 'supersecretkey123';

// Middleware to verify admin JWT token
const verifyAdmin = (req, res, next) => {
  const token = req.header('Authorization')?.replace('Bearer ', '');
  
  if (!token) {
    return res.status(401).json({ 
      success: false, 
      message: 'Access denied. No token provided.' 
    });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.admin = decoded;
    next();
  } catch (error) {
    res.status(401).json({ 
      success: false, 
      message: 'Invalid token.' 
    });
  }
};

// @route   POST /orders/create
// @desc    Create new order
// @access  Public
router.post('/create', async (req, res) => {
  try {
    const { 
      items, 
      shippingAddress, 
      customerEmail, 
      customerName, 
      customerPhone 
    } = req.body;

    // Validation
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Order must contain at least one item'
      });
    }

    if (!shippingAddress || !customerName || !customerPhone) {
      return res.status(400).json({
        success: false,
        message: 'Shipping address, name, and phone are required'
      });
    }

    // Validate shipping address fields
    const requiredAddressFields = ['name', 'phone', 'line1', 'city', 'state', 'pincode'];
    for (const field of requiredAddressFields) {
      if (!shippingAddress[field]) {
        return res.status(400).json({
          success: false,
          message: `Shipping address ${field} is required`
        });
      }
    }

    // Validate and enrich order items
    const enrichedItems = [];
    let subtotal = 0;

    for (const item of items) {
      if (!item.productId || !item.qty || !item.size || !item.price) {
        return res.status(400).json({
          success: false,
          message: 'Each item must have productId, qty, size, and price'
        });
      }

      // Fetch product to get title and image
      const product = await Product.findById(item.productId);
      if (!product) {
        return res.status(400).json({
          success: false,
          message: `Product not found: ${item.productId}`
        });
      }

      // Validate size
      if (!product.sizes.includes(item.size)) {
        return res.status(400).json({
          success: false,
          message: `Size ${item.size} not available for ${product.title}`
        });
      }

      // Use first image or fallback
      const productImage = product.images && product.images.length > 0 
        ? { url: product.images[0].url, public_id: product.images[0].public_id }
        : null;

      const enrichedItem = {
        productId: product._id,
        title: product.title,
        price: parseFloat(item.price),
        qty: parseInt(item.qty),
        size: item.size,
        image: productImage
      };

      enrichedItems.push(enrichedItem);
      subtotal += enrichedItem.price * enrichedItem.qty;
    }

    // Calculate shipping (free shipping over ₹999)
    const shipping = subtotal >= 999 ? 0 : 99;
    const total = subtotal + shipping;

    // Find or create user if email provided
    let user = null;
    if (customerEmail) {
      user = await User.findOne({ email: customerEmail });
      if (!user) {
        user = new User({
          email: customerEmail,
          name: customerName,
          phone: customerPhone,
          defaultAddress: shippingAddress
        });
        await user.save();
      }
    }

    // Create order
    const order = new Order({
      items: enrichedItems,
      subtotal,
      shipping,
      total,
      customerEmail,
      customerName,
      customerPhone,
      shippingAddress,
      user: user?._id
    });

    await order.save();

    // Add order to user if exists
    if (user) {
      user.orders.push(order._id);
      await user.save();
    }

    // Send email notification in background (don't wait for completion)
    setImmediate(() => {
      sendNewOrderNotification(order);
    });

    res.status(201).json({
      success: true,
      message: 'Order created successfully',
      order: {
        _id: order._id,
        orderNumber: order.orderNumber,
        total: order.total,
        status: order.status,
        placedAt: order.placedAt
      }
    });

  } catch (error) {
    console.error('Create order error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while creating order',
      error: error.message
    });
  }
});

// @route   GET /orders/list
// @desc    Get all orders (admin only)
// @access  Private (Admin)
router.get('/list', verifyAdmin, async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    
    // Build filter
    let filter = {};
    if (status) {
      filter.status = status;
    }

    // Pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    const orders = await Order.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('user', 'name email')
      .select('-items.image.public_id'); // Exclude sensitive image data
      
    const total = await Order.countDocuments(filter);
    
    res.json({
      success: true,
      orders,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    });

  } catch (error) {
    console.error('Get orders error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching orders',
      error: error.message
    });
  }
});

// @route   GET /orders/:id
// @desc    Get single order (admin only)
// @access  Private (Admin)
router.get('/:id', verifyAdmin, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('user', 'name email phone')
      .populate('items.productId', 'title category');
    
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    res.json({
      success: true,
      order
    });

  } catch (error) {
    console.error('Get order error:', error);
    
    if (error.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID'
      });
    }
    
    res.status(500).json({
      success: false,
      message: 'Server error while fetching order',
      error: error.message
    });
  }
});

// @route   PUT /orders/:id/status
// @desc    Update order status (admin only)
// @access  Private (Admin)
router.put('/:id/status', verifyAdmin, async (req, res) => {
  try {
    const { status } = req.body;
    
    const validStatuses = ['pending', 'paid', 'shipped', 'delivered', 'cancelled'];
    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Must be one of: ${validStatuses.join(', ')}`
      });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    // Update status and relevant timestamps
    order.status = status;
    
    if (status === 'paid' && !order.paymentInfo.paid) {
      order.paymentInfo.paid = true;
      order.paymentInfo.paidAt = new Date();
    }
    
    if (status === 'shipped' && !order.shippedAt) {
      order.shippedAt = new Date();
    }
    
    if (status === 'delivered' && !order.deliveredAt) {
      order.deliveredAt = new Date();
    }

    await order.save();

    res.json({
      success: true,
      message: `Order status updated to ${status}`,
      order: {
        _id: order._id,
        orderNumber: order.orderNumber,
        status: order.status,
        shippedAt: order.shippedAt,
        deliveredAt: order.deliveredAt
      }
    });

  } catch (error) {
    console.error('Update order status error:', error);
    
    if (error.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID'
      });
    }
    
    res.status(500).json({
      success: false,
      message: 'Server error while updating order status',
      error: error.message
    });
  }
});

module.exports = router;