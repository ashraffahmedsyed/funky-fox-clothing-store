const express = require('express');
const Order = require('../models/Order');
const { customerAuth } = require('../middleware/customerAuth');

const router = express.Router();

// GET /orders - Get customer's orders
router.get('/orders', customerAuth, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const status = req.query.status;
    const sortBy = req.query.sortBy || 'createdAt';
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;
    
    const skip = (page - 1) * limit;
    
    // Build query
    const query = { 
      customerEmail: req.customer.email,
      isDeleted: { $ne: true } // Only non-deleted orders
    };
    
    if (status) {
      query.status = status;
    }
    
    // Build sort object
    const sort = {};
    sort[sortBy] = sortOrder;
    
    // Get orders with pagination
    const orders = await Order.find(query)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(); // Use lean for better performance
    
    // Get total count for pagination
    const total = await Order.countDocuments(query);
    
    // Calculate pagination info
    const totalPages = Math.ceil(total / limit);
    const hasNextPage = page < totalPages;
    const hasPrevPage = page > 1;
    
    res.json({
      success: true,
      orders,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage,
        hasPrevPage,
        nextPage: hasNextPage ? page + 1 : null,
        prevPage: hasPrevPage ? page - 1 : null
      }
    });
    
  } catch (error) {
    console.error('Get orders error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch orders',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// GET /orders/:id - Get specific order details
router.get('/orders/:id', customerAuth, async (req, res) => {
  try {
    const orderId = req.params.id;
    
    // Find order that belongs to this customer
    const order = await Order.findOne({
      _id: orderId,
      customerEmail: req.customer.email,
      isDeleted: { $ne: true }
    });
    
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
    console.error('Get order details error:', error);
    
    // Handle invalid ObjectId
    if (error.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID'
      });
    }
    
    res.status(500).json({
      success: false,
      message: 'Failed to fetch order details',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// GET /orders/stats - Get order statistics for customer
router.get('/orders/stats', customerAuth, async (req, res) => {
  try {
    const customerEmail = req.customer.email;
    
    // Aggregate order statistics
    const stats = await Order.aggregate([
      {
        $match: { 
          customerEmail: customerEmail,
          isDeleted: { $ne: true }
        }
      },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          totalAmount: { $sum: '$totalAmount' },
          avgOrderValue: { $avg: '$totalAmount' },
          ordersByStatus: {
            $push: '$status'
          }
        }
      },
      {
        $addFields: {
          statusCounts: {
            $reduce: {
              input: '$ordersByStatus',
              initialValue: {},
              in: {
                $mergeObjects: [
                  '$$value',
                  {
                    $let: {
                      vars: { status: '$$this' },
                      in: {
                        $cond: [
                          { $ifNull: [{ $getField: { field: '$$status', input: '$$value' } }, false] },
                          { 
                            $mergeObjects: [
                              '$$value',
                              { $arrayToObject: [[ { k: '$$status', v: { $add: [{ $getField: { field: '$$status', input: '$$value' } }, 1] } } ]] }
                            ]
                          },
                          { $arrayToObject: [[ { k: '$$status', v: 1 } ]] }
                        ]
                      }
                    }
                  }
                ]
              }
            }
          }
        }
      }
    ]);
    
    // Get recent orders
    const recentOrders = await Order.find({
      customerEmail: customerEmail,
      isDeleted: { $ne: true }
    })
    .sort({ createdAt: -1 })
    .limit(5)
    .select('_id orderNumber totalAmount status createdAt')
    .lean();
    
    // Prepare response
    const result = {
      totalOrders: 0,
      totalAmount: 0,
      avgOrderValue: 0,
      statusCounts: {},
      recentOrders
    };
    
    if (stats.length > 0) {
      const stat = stats[0];
      result.totalOrders = stat.totalOrders;
      result.totalAmount = stat.totalAmount;
      result.avgOrderValue = stat.avgOrderValue;
      result.statusCounts = stat.statusCounts || {};
    }
    
    res.json({
      success: true,
      stats: result
    });
    
  } catch (error) {
    console.error('Get order stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch order statistics',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

module.exports = router;