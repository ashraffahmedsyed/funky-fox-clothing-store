const express = require('express');
const jwt = require('jsonwebtoken');
const { sendNewOrderNotification } = require('../config/mailer');

const router = express.Router();

// JWT Secret
const JWT_SECRET = process.env.JWT_SECRET || 'supersecretkey123';

// In-memory orders storage
let orders = [
  {
    _id: 'order1',
    items: [
      {
        productId: '1',
        title: 'Classic T-Shirt',
        price: 599,
        qty: 2,
        size: 'M',
        image: { url: 'https://via.placeholder.com/400', public_id: 'placeholder1' }
      }
    ],
    subtotal: 1198,
    shipping: 0,
    total: 1198,
    customerEmail: 'customer@example.com',
    customerName: 'John Doe',
    customerPhone: '+91 9876543210',
    shippingAddress: {
      street: '123 Main Street',
      city: 'Mumbai',
      state: 'Maharashtra',
      postalCode: '400001',
      country: 'India'
    },
    status: 'pending',
    createdAt: new Date('2024-12-01'),
    updatedAt: new Date('2024-12-01')
  },
  {
    _id: 'order2',
    items: [
      {
        productId: '2',
        title: 'Denim Jeans',
        price: 1299,
        qty: 1,
        size: '32',
        image: { url: 'https://via.placeholder.com/400', public_id: 'placeholder2' }
      }
    ],
    subtotal: 1299,
    shipping: 0,
    total: 1299,
    customerEmail: 'jane@example.com',
    customerName: 'Jane Smith',
    customerPhone: '+91 9876543211',
    shippingAddress: {
      street: '456 Oak Avenue',
      city: 'Delhi',
      state: 'Delhi',
      postalCode: '110001',
      country: 'India'
    },
    status: 'shipped',
    createdAt: new Date('2024-12-02'),
    updatedAt: new Date('2024-12-02')
  }
];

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
        message: 'Items are required'
      });
    }

    if (!shippingAddress) {
      return res.status(400).json({
        success: false,
        message: 'Shipping address is required'
      });
    }

    // Calculate totals
    let subtotal = 0;
    const enrichedItems = items.map(item => {
      const itemTotal = parseFloat(item.price) * parseInt(item.qty);
      subtotal += itemTotal;
      return {
        productId: item.productId,
        title: item.title || item.name,
        price: parseFloat(item.price),
        qty: parseInt(item.qty),
        size: item.size,
        image: item.image || { url: 'https://via.placeholder.com/400', public_id: 'placeholder' }
      };
    });

    // Calculate shipping (free shipping over ₹999)
    const shipping = subtotal >= 999 ? 0 : 99;
    const total = subtotal + shipping;

    // Create order
    const newOrder = {
      _id: `order${Date.now()}`,
      items: enrichedItems,
      subtotal,
      shipping,
      total,
      customerEmail,
      customerName,
      customerPhone,
      shippingAddress,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date()
    };

    // Add to orders array
    orders.push(newOrder);

    // Send email notification in background (don't wait for completion)
    setImmediate(() => {
      sendNewOrderNotification(newOrder);
    });

    res.status(201).json({
      success: true,
      message: 'Order created successfully',
      order: {
        _id: newOrder._id,
        total: newOrder.total,
        status: newOrder.status,
        createdAt: newOrder.createdAt
      }
    });

  } catch (error) {
    console.error('Create order error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while creating order'
    });
  }
});

// @route   GET /orders/list
// @desc    Get all orders (admin only)
// @access  Private (Admin)
router.get('/list', verifyAdmin, async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    
    let filteredOrders = [...orders];

    // Filter by status
    if (status && status !== 'all') {
      filteredOrders = filteredOrders.filter(order => order.status === status);
    }

    // Sort by creation date (newest first)
    filteredOrders.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    // Pagination
    const startIndex = (parseInt(page) - 1) * parseInt(limit);
    const endIndex = startIndex + parseInt(limit);
    const paginatedOrders = filteredOrders.slice(startIndex, endIndex);

    res.json({
      success: true,
      orders: paginatedOrders,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(filteredOrders.length / parseInt(limit)),
        totalOrders: filteredOrders.length
      }
    });

  } catch (error) {
    console.error('Get orders error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching orders'
    });
  }
});

// @route   GET /orders/:id
// @desc    Get single order by ID (admin only)
// @access  Private (Admin)
router.get('/:id', verifyAdmin, async (req, res) => {
  try {
    const orderId = req.params.id;
    const order = orders.find(o => o._id === orderId);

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
    res.status(500).json({
      success: false,
      message: 'Error fetching order'
    });
  }
});

// @route   PUT /orders/:id/status
// @desc    Update order status (admin only)
// @access  Private (Admin)
router.put('/:id/status', verifyAdmin, async (req, res) => {
  try {
    const orderId = req.params.id;
    const { status } = req.body;

    // Validate status
    const validStatuses = ['pending', 'paid', 'shipped', 'delivered', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status'
      });
    }

    const orderIndex = orders.findIndex(o => o._id === orderId);
    if (orderIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    // Update order status
    orders[orderIndex].status = status;
    orders[orderIndex].updatedAt = new Date();

    res.json({
      success: true,
      message: 'Order status updated successfully',
      order: orders[orderIndex]
    });

  } catch (error) {
    console.error('Update order status error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating order status'
    });
  }
});

module.exports = router;