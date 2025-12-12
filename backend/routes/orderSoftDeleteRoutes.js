const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const { verifyAdmin } = require('../middleware/adminAuth');
const mongoose = require('mongoose');

// Helper function to get admin identifier from request
const getAdminIdentifier = (req) => {
  return req.admin?.email || req.admin?.id || req.admin?._id || 'Unknown Admin';
};

// Helper function to validate ObjectIds
const validateObjectIds = (ids) => {
  return ids.filter(id => mongoose.Types.ObjectId.isValid(id));
};

// POST /admin-extras/orders/bulk-soft-delete
router.post('/bulk-soft-delete', verifyAdmin, async (req, res) => {
  try {
    const { ids, reason } = req.body;
    
    // Validate input
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or empty ids array'
      });
    }

    // Validate ObjectIds
    const validIds = validateObjectIds(ids);
    if (validIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid ObjectIds provided'
      });
    }

    const adminIdentifier = getAdminIdentifier(req);
    const now = new Date();

    // Update orders with soft delete
    const result = await Order.updateMany(
      { 
        _id: { $in: validIds },
        deleted: { $ne: true } // Only update non-deleted orders
      },
      {
        $set: {
          deleted: true,
          deletedAt: now,
          deletedBy: adminIdentifier,
          deleteReason: reason || 'Bulk soft delete'
        },
        $push: {
          statusHistory: {
            status: 'soft-deleted',
            by: adminIdentifier,
            at: now,
            note: reason || 'Bulk soft delete operation'
          }
        }
      }
    );

    // Get failed IDs (orders that weren't updated)
    const updatedOrders = await Order.find({
      _id: { $in: validIds },
      deleted: true,
      deletedAt: now
    }).select('_id');
    
    const updatedIds = updatedOrders.map(order => order._id.toString());
    const failedIds = validIds.filter(id => !updatedIds.includes(id));

    res.json({
      success: true,
      message: `Soft deleted ${result.modifiedCount} orders`,
      modifiedCount: result.modifiedCount,
      requestedCount: validIds.length,
      failedIds: failedIds,
      invalidIds: ids.filter(id => !mongoose.Types.ObjectId.isValid(id))
    });

  } catch (error) {
    console.error('Bulk soft delete error:', error);
    res.status(500).json({
      success: false,
      message: 'Error performing bulk soft delete'
    });
  }
});

// POST /admin-extras/orders/bulk-restore
router.post('/bulk-restore', verifyAdmin, async (req, res) => {
  try {
    const { ids } = req.body;
    
    // Validate input
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or empty ids array'
      });
    }

    // Validate ObjectIds
    const validIds = validateObjectIds(ids);
    if (validIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid ObjectIds provided'
      });
    }

    const adminIdentifier = getAdminIdentifier(req);
    const now = new Date();

    // Restore orders
    const result = await Order.updateMany(
      { 
        _id: { $in: validIds },
        deleted: true // Only restore deleted orders
      },
      {
        $set: {
          deleted: false,
          deletedAt: null,
          deletedBy: null,
          deleteReason: null
        },
        $push: {
          statusHistory: {
            status: 'restored',
            by: adminIdentifier,
            at: now,
            note: 'Bulk restore operation'
          }
        }
      }
    );

    res.json({
      success: true,
      message: `Restored ${result.modifiedCount} orders`,
      restoredCount: result.modifiedCount,
      requestedCount: validIds.length
    });

  } catch (error) {
    console.error('Bulk restore error:', error);
    res.status(500).json({
      success: false,
      message: 'Error performing bulk restore'
    });
  }
});

// PATCH /admin-extras/orders/:id/soft-delete
router.patch('/:id/soft-delete', verifyAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID'
      });
    }

    const adminIdentifier = getAdminIdentifier(req);
    const now = new Date();

    const order = await Order.findOneAndUpdate(
      { _id: id, deleted: { $ne: true } },
      {
        $set: {
          deleted: true,
          deletedAt: now,
          deletedBy: adminIdentifier,
          deleteReason: reason || 'Single soft delete'
        },
        $push: {
          statusHistory: {
            status: 'soft-deleted',
            by: adminIdentifier,
            at: now,
            note: reason || 'Single soft delete operation'
          }
        }
      },
      { new: true, select: 'orderNumber status deleted deletedAt' }
    );

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found or already deleted'
      });
    }

    res.json({
      success: true,
      message: 'Order soft deleted successfully',
      order: order
    });

  } catch (error) {
    console.error('Single soft delete error:', error);
    res.status(500).json({
      success: false,
      message: 'Error performing soft delete'
    });
  }
});

// POST /admin-extras/orders/:id/restore
router.post('/:id/restore', verifyAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID'
      });
    }

    const adminIdentifier = getAdminIdentifier(req);
    const now = new Date();

    const order = await Order.findOneAndUpdate(
      { _id: id, deleted: true },
      {
        $set: {
          deleted: false,
          deletedAt: null,
          deletedBy: null,
          deleteReason: null
        },
        $push: {
          statusHistory: {
            status: 'restored',
            by: adminIdentifier,
            at: now,
            note: 'Single restore operation'
          }
        }
      },
      { new: true, select: 'orderNumber status deleted' }
    );

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found or not deleted'
      });
    }

    res.json({
      success: true,
      message: 'Order restored successfully',
      order: order
    });

  } catch (error) {
    console.error('Single restore error:', error);
    res.status(500).json({
      success: false,
      message: 'Error performing restore'
    });
  }
});

// DELETE /admin-extras/orders/bulk-permanent-delete
router.delete('/bulk-permanent-delete', verifyAdmin, async (req, res) => {
  try {
    // Check if permanent delete is enabled
    if (process.env.ENABLE_PERMANENT_DELETE !== 'true') {
      return res.status(403).json({
        success: false,
        message: 'Permanent delete is disabled. Set ENABLE_PERMANENT_DELETE=true to enable.'
      });
    }

    const { ids } = req.body;
    
    // Validate input
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or empty ids array'
      });
    }

    // Validate ObjectIds
    const validIds = validateObjectIds(ids);
    if (validIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid ObjectIds provided'
      });
    }

    // TODO: Add super-admin role check here if RBAC is implemented
    // Example: if (req.admin.role !== 'super-admin') { return 403 }

    // Permanently delete orders
    const result = await Order.deleteMany({
      _id: { $in: validIds }
      // Note: We don't filter by deleted:true to allow emergency cleanup
    });

    console.log(`PERMANENT DELETE: Admin ${getAdminIdentifier(req)} permanently deleted ${result.deletedCount} orders with IDs: ${validIds.join(', ')}`);

    res.json({
      success: true,
      message: `Permanently deleted ${result.deletedCount} orders`,
      deletedCount: result.deletedCount,
      requestedCount: validIds.length
    });

  } catch (error) {
    console.error('Permanent delete error:', error);
    res.status(500).json({
      success: false,
      message: 'Error performing permanent delete'
    });
  }
});

// GET /admin-extras/orders/trash
router.get('/trash', verifyAdmin, async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search,
      status,
      dateFrom,
      dateTo,
      sortBy = 'deletedAt',
      sortOrder = 'desc'
    } = req.query;

    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    // Build filter for deleted orders
    let filter = { deleted: true };

    // Search filter
    if (search) {
      filter.$or = [
        { orderNumber: { $regex: search, $options: 'i' } },
        { customerEmail: { $regex: search, $options: 'i' } },
        { customerName: { $regex: search, $options: 'i' } }
      ];
    }

    // Status filter
    if (status && status !== 'all') {
      filter.status = status;
    }

    // Date range filter for deletedAt
    if (dateFrom || dateTo) {
      filter.deletedAt = {};
      if (dateFrom) filter.deletedAt.$gte = new Date(dateFrom);
      if (dateTo) filter.deletedAt.$lte = new Date(dateTo);
    }

    // Sort configuration
    const sortConfig = {};
    sortConfig[sortBy] = sortOrder === 'asc' ? 1 : -1;

    // Execute queries
    const [orders, total] = await Promise.all([
      Order.find(filter)
        .select('orderNumber customerName customerEmail total status deletedAt deletedBy deleteReason items')
        .sort(sortConfig)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Order.countDocuments(filter)
    ]);

    const totalPages = Math.ceil(total / limitNum);

    res.json({
      success: true,
      total,
      page: pageNum,
      pageSize: limitNum,
      totalPages,
      hasNextPage: pageNum < totalPages,
      hasPrevPage: pageNum > 1,
      orders: orders
    });

  } catch (error) {
    console.error('Trash list error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching trash orders'
    });
  }
});

module.exports = router;