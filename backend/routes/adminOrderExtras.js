const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const { verifyAdmin } = require('../middleware/adminAuth');
const csv = require('csv-stringify');

// Bulk status update
router.post('/orders/bulk-status', verifyAdmin, async (req, res) => {
  try {
    const { ids, status } = req.body;

    // Validate input
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or empty ids array'
      });
    }

    if (!['pending', 'paid', 'shipped', 'delivered', 'cancelled'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status value'
      });
    }

    // Update orders
    const result = await Order.updateMany(
      { _id: { $in: ids } },
      { $set: { status: status, updatedAt: new Date() } }
    );

    res.json({
      success: true,
      updatedCount: result.modifiedCount,
      message: `Successfully updated ${result.modifiedCount} orders to ${status}`
    });

  } catch (error) {
    console.error('Bulk status update error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating order statuses'
    });
  }
});

// Bulk delete
router.delete('/orders/bulk-delete', verifyAdmin, async (req, res) => {
  try {
    const { ids } = req.body;

    // Validate input
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or empty ids array'
      });
    }

    // Delete orders
    const result = await Order.deleteMany({
      _id: { $in: ids }
    });

    res.json({
      success: true,
      deletedCount: result.deletedCount,
      message: `Successfully deleted ${result.deletedCount} orders`
    });

  } catch (error) {
    console.error('Bulk delete error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting orders'
    });
  }
});

// CSV export with streaming
router.get('/orders/export-csv', verifyAdmin, async (req, res) => {
  try {
    const { status, dateFrom, dateTo, search } = req.query;

    // Build query
    let query = {};
    
    if (status && status !== 'all') {
      query.status = status;
    }

    if (dateFrom || dateTo) {
      query.createdAt = {};
      if (dateFrom) {
        query.createdAt.$gte = new Date(dateFrom);
      }
      if (dateTo) {
        query.createdAt.$lte = new Date(dateTo);
      }
    }

    if (search) {
      query.$or = [
        { _id: { $regex: search, $options: 'i' } },
        { customerEmail: { $regex: search, $options: 'i' } },
        { customerName: { $regex: search, $options: 'i' } }
      ];
    }

    // Set CSV headers
    const filename = `orders-${new Date().toISOString().split('T')[0]}.csv`;
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=${filename}`);

    // Create CSV stringifier
    const stringifier = csv({
      header: true,
      columns: [
        { key: 'orderId', header: 'Order ID' },
        { key: 'createdAt', header: 'Date Created' },
        { key: 'buyerName', header: 'Buyer Name' },
        { key: 'buyerEmail', header: 'Buyer Email' },
        { key: 'itemsCount', header: 'Items Count' },
        { key: 'subtotal', header: 'Subtotal' },
        { key: 'shipping', header: 'Shipping' },
        { key: 'total', header: 'Total' },
        { key: 'status', header: 'Status' },
        { key: 'shippingAddress', header: 'Shipping Address' }
      ]
    });

    // Pipe to response
    stringifier.pipe(res);

    // Stream orders using cursor
    const cursor = Order.find(query).cursor();

    cursor.on('data', (order) => {
      // Format shipping address as single line
      let addressLine = '';
      if (order.shippingAddress) {
        const addr = order.shippingAddress;
        addressLine = [addr.street, addr.city, addr.state, addr.postalCode, addr.country]
          .filter(Boolean)
          .join(', ');
      }

      // Write row to CSV
      stringifier.write({
        orderId: order._id.toString(),
        createdAt: order.createdAt ? order.createdAt.toISOString() : '',
        buyerName: order.customerName || '',
        buyerEmail: order.customerEmail || '',
        itemsCount: order.items ? order.items.length : 0,
        subtotal: order.subtotal || 0,
        shipping: order.shipping || 0,
        total: order.total || 0,
        status: order.status || '',
        shippingAddress: addressLine
      });
    });

    cursor.on('end', () => {
      stringifier.end();
    });

    cursor.on('error', (error) => {
      console.error('CSV export cursor error:', error);
      stringifier.end();
    });

  } catch (error) {
    console.error('CSV export error:', error);
    res.status(500).json({
      success: false,
      message: 'Error exporting orders to CSV'
    });
  }
});

// Note: In production, add rate limiting middleware:
// const rateLimit = require('express-rate-limit');
// const bulkActionsLimiter = rateLimit({
//   windowMs: 15 * 60 * 1000, // 15 minutes
//   max: 10, // limit each IP to 10 requests per windowMs
//   message: 'Too many bulk operations, please try again later'
// });
// Apply to bulk endpoints: router.post('/orders/bulk-status', bulkActionsLimiter, verifyAdmin, ...)

module.exports = router;