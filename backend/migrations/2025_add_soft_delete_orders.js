const mongoose = require('mongoose');
require('dotenv').config();

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/clothing-store';

async function migrateSoftDeleteFields() {
  console.log('🔄 Starting soft delete migration for Orders...');
  
  try {
    // Connect to MongoDB
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    const Order = require('../models/Order');

    // Count existing orders
    const totalOrders = await mongoose.connection.db.collection('orders').countDocuments();
    console.log(`📊 Found ${totalOrders} orders in database`);

    if (totalOrders === 0) {
      console.log('ℹ️  No orders found, migration not needed');
      return;
    }

    // Update orders missing the deleted field
    const updateResult1 = await mongoose.connection.db.collection('orders').updateMany(
      { deleted: { $exists: false } },
      { 
        $set: { 
          deleted: false 
        } 
      }
    );
    console.log(`✅ Added deleted:false to ${updateResult1.modifiedCount} orders`);

    // Update orders missing the statusHistory field
    const updateResult2 = await mongoose.connection.db.collection('orders').updateMany(
      { statusHistory: { $exists: false } },
      { 
        $set: { 
          statusHistory: [] 
        } 
      }
    );
    console.log(`✅ Added empty statusHistory to ${updateResult2.modifiedCount} orders`);

    // Add initial status history entry for existing orders that don't have any
    const ordersWithoutHistory = await mongoose.connection.db.collection('orders').find({
      $or: [
        { statusHistory: { $size: 0 } },
        { statusHistory: { $exists: false } }
      ]
    }).toArray();

    if (ordersWithoutHistory.length > 0) {
      const bulkOps = ordersWithoutHistory.map(order => ({
        updateOne: {
          filter: { _id: order._id },
          update: {
            $push: {
              statusHistory: {
                status: order.status || 'pending',
                by: 'System Migration',
                at: order.createdAt || order.placedAt || new Date(),
                note: 'Initial status from migration'
              }
            }
          }
        }
      }));

      await mongoose.connection.db.collection('orders').bulkWrite(bulkOps);
      console.log(`✅ Added initial status history to ${ordersWithoutHistory.length} orders`);
    }

    // Create indexes for better performance
    await mongoose.connection.db.collection('orders').createIndex({ deleted: 1, deletedAt: -1 });
    console.log('✅ Created indexes for soft delete fields');

    // Verify migration
    const verificationCounts = await mongoose.connection.db.collection('orders').aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          withDeletedField: { 
            $sum: { 
              $cond: [{ $exists: ["$deleted", true] }, 1, 0] 
            } 
          },
          withStatusHistory: { 
            $sum: { 
              $cond: [{ $exists: ["$statusHistory", true] }, 1, 0] 
            } 
          },
          activeOrders: { 
            $sum: { 
              $cond: [{ $eq: ["$deleted", false] }, 1, 0] 
            } 
          },
          deletedOrders: { 
            $sum: { 
              $cond: [{ $eq: ["$deleted", true] }, 1, 0] 
            } 
          }
        }
      }
    ]).toArray();

    const verification = verificationCounts[0];
    console.log('\n📊 Migration Verification:');
    console.log(`   Total orders: ${verification.total}`);
    console.log(`   With deleted field: ${verification.withDeletedField}`);
    console.log(`   With statusHistory field: ${verification.withStatusHistory}`);
    console.log(`   Active orders: ${verification.activeOrders}`);
    console.log(`   Deleted orders: ${verification.deletedOrders}`);

    if (verification.withDeletedField === verification.total && 
        verification.withStatusHistory === verification.total) {
      console.log('\n✅ Migration completed successfully!');
    } else {
      console.log('\n⚠️  Migration may have issues - please verify manually');
    }

  } catch (error) {
    console.error('❌ Migration failed:', error);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log('🔌 Disconnected from MongoDB');
  }
}

// Run migration if called directly
if (require.main === module) {
  console.log('⚠️  WARNING: This migration will modify your database');
  console.log('⚠️  Make sure you have backed up your database before proceeding');
  console.log('⚠️  Press Ctrl+C to cancel, or wait 5 seconds to continue...\n');
  
  setTimeout(() => {
    migrateSoftDeleteFields()
      .then(() => {
        console.log('\n🎉 Migration process completed');
        process.exit(0);
      })
      .catch(error => {
        console.error('💥 Migration process failed:', error);
        process.exit(1);
      });
  }, 5000);
}

module.exports = { migrateSoftDeleteFields };