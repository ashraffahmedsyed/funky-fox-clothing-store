const mongoose = require('mongoose');
const cron = require('node-cron');
require('dotenv').config();

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/clothing-store';
const RETENTION_DAYS = parseInt(process.env.TRASH_RETENTION_DAYS) || 90;

async function permanentlyDeleteOldTrash() {
  console.log('🗑️  Starting permanent deletion of old trash orders...');
  
  try {
    // Connect to MongoDB
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    const Order = require('../models/Order');

    // Calculate cutoff date
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - RETENTION_DAYS);
    
    console.log(`🗓️  Deleting orders soft-deleted before: ${cutoffDate.toISOString()}`);

    // Find orders to be permanently deleted
    const ordersToDelete = await mongoose.connection.db.collection('orders').find({
      deleted: true,
      deletedAt: { $lte: cutoffDate }
    }).toArray();

    if (ordersToDelete.length === 0) {
      console.log('ℹ️  No old trash orders found for permanent deletion');
      return { deletedCount: 0 };
    }

    console.log(`⚠️  Found ${ordersToDelete.length} orders eligible for permanent deletion`);

    // Log the orders being permanently deleted
    const orderNumbers = ordersToDelete.map(order => order.orderNumber).join(', ');
    console.log(`📋 Order numbers: ${orderNumbers}`);

    // Permanently delete the orders
    const deleteResult = await mongoose.connection.db.collection('orders').deleteMany({
      deleted: true,
      deletedAt: { $lte: cutoffDate }
    });

    console.log(`✅ Permanently deleted ${deleteResult.deletedCount} orders`);

    // Log the operation for audit trail
    const logEntry = {
      operation: 'permanent_delete_old_trash',
      deletedCount: deleteResult.deletedCount,
      retentionDays: RETENTION_DAYS,
      cutoffDate: cutoffDate,
      executedAt: new Date(),
      deletedOrderNumbers: ordersToDelete.map(o => o.orderNumber)
    };

    // You could save this log entry to a separate collection for audit purposes
    // await mongoose.connection.db.collection('admin_logs').insertOne(logEntry);

    console.log('📝 Cleanup operation completed successfully');

    return {
      deletedCount: deleteResult.deletedCount,
      cutoffDate: cutoffDate,
      retentionDays: RETENTION_DAYS
    };

  } catch (error) {
    console.error('❌ Permanent deletion failed:', error);
    throw error;
  } finally {
    await mongoose.disconnect();
    console.log('🔌 Disconnected from MongoDB');
  }
}

// Cron job function (runs daily at 2:00 AM)
function startScheduledCleanup() {
  console.log('⏰ Starting scheduled trash cleanup job...');
  console.log(`🗓️  Retention period: ${RETENTION_DAYS} days`);
  
  // Run daily at 2:00 AM
  cron.schedule('0 2 * * *', async () => {
    console.log('\n⏰ Executing scheduled trash cleanup...');
    try {
      const result = await permanentlyDeleteOldTrash();
      console.log(`✅ Scheduled cleanup completed: ${result.deletedCount} orders deleted`);
    } catch (error) {
      console.error('❌ Scheduled cleanup failed:', error);
      // In production, you might want to send alerts here
    }
  });

  console.log('✅ Scheduled cleanup job started (daily at 2:00 AM)');
}

// Manual execution function
async function runManualCleanup() {
  console.log('🔧 Running manual trash cleanup...');
  try {
    const result = await permanentlyDeleteOldTrash();
    console.log(`✅ Manual cleanup completed: ${result.deletedCount} orders deleted`);
    return result;
  } catch (error) {
    console.error('❌ Manual cleanup failed:', error);
    throw error;
  }
}

// Express route for manual cleanup (add to your admin routes)
const createManualCleanupRoute = () => {
  const express = require('express');
  const router = express.Router();
  const { verifyAdmin } = require('../middleware/auth');

  router.post('/cleanup-old-trash', verifyAdmin, async (req, res) => {
    try {
      // Additional security: check for super-admin role if available
      // if (req.admin.role !== 'super-admin') {
      //   return res.status(403).json({ success: false, message: 'Super admin required' });
      // }

      const result = await runManualCleanup();
      
      res.json({
        success: true,
        message: `Permanently deleted ${result.deletedCount} old orders from trash`,
        deletedCount: result.deletedCount,
        retentionDays: result.retentionDays,
        cutoffDate: result.cutoffDate
      });

    } catch (error) {
      console.error('Manual cleanup route error:', error);
      res.status(500).json({
        success: false,
        message: 'Error performing manual cleanup'
      });
    }
  });

  return router;
};

// Run if called directly
if (require.main === module) {
  const action = process.argv[2];
  
  if (action === 'schedule') {
    startScheduledCleanup();
    // Keep the process alive for cron job
    process.on('SIGINT', () => {
      console.log('\n👋 Stopping scheduled cleanup job...');
      process.exit(0);
    });
  } else if (action === 'manual' || !action) {
    runManualCleanup()
      .then(() => {
        console.log('\n🎉 Manual cleanup completed');
        process.exit(0);
      })
      .catch(error => {
        console.error('💥 Manual cleanup failed:', error);
        process.exit(1);
      });
  } else {
    console.log('Usage:');
    console.log('  node permanentDeleteOldTrash.js          # Run manual cleanup');
    console.log('  node permanentDeleteOldTrash.js manual   # Run manual cleanup');
    console.log('  node permanentDeleteOldTrash.js schedule # Start scheduled cleanup (cron)');
    process.exit(1);
  }
}

module.exports = {
  permanentlyDeleteOldTrash,
  startScheduledCleanup,
  runManualCleanup,
  createManualCleanupRoute
};