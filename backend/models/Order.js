const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema({
  productId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true
  },
  title: {
    type: String,
    required: true
  },
  price: {
    type: Number,
    required: true,
    min: 0
  },
  qty: {
    type: Number,
    required: true,
    min: 1
  },
  size: {
    type: String,
    required: true
  },
  image: {
    url: String,
    public_id: String
  }
});

const orderSchema = new mongoose.Schema({
  orderNumber: {
    type: String,
    unique: true,
    required: true
  },
  items: [orderItemSchema],
  
  // Pricing
  subtotal: {
    type: Number,
    required: true,
    min: 0
  },
  shipping: {
    type: Number,
    default: 0,
    min: 0
  },
  total: {
    type: Number,
    required: true,
    min: 0
  },
  
  // Customer Info
  customerEmail: {
    type: String,
    trim: true,
    lowercase: true
  },
  customerName: {
    type: String,
    required: true,
    trim: true
  },
  customerPhone: {
    type: String,
    required: true,
    trim: true
  },
  
  // Shipping Address
  shippingAddress: {
    name: {
      type: String,
      required: true,
      trim: true
    },
    phone: {
      type: String,
      required: true,
      trim: true
    },
    line1: {
      type: String,
      required: true,
      trim: true
    },
    city: {
      type: String,
      required: true,
      trim: true
    },
    state: {
      type: String,
      required: true,
      trim: true
    },
    pincode: {
      type: String,
      required: true,
      trim: true
    },
    country: {
      type: String,
      default: 'India',
      trim: true
    }
  },
  
  // Order Status
  status: {
    type: String,
    enum: ['pending', 'paid', 'shipped', 'delivered', 'cancelled'],
    default: 'pending'
  },
  
  // Payment Info
  paymentInfo: {
    provider: {
      type: String,
      default: 'COD' // Cash on Delivery
    },
    providerOrderId: String,
    paid: {
      type: Boolean,
      default: false
    },
    paidAt: Date
  },
  
  // User reference (optional for guest orders)
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  
  // Order dates
  placedAt: {
    type: Date,
    default: Date.now
  },
  shippedAt: Date,
  deliveredAt: Date,
  
  // Soft Delete Fields
  deleted: {
    type: Boolean,
    default: false,
    index: true
  },
  deletedAt: {
    type: Date
  },
  deletedBy: {
    type: String, // Could be mongoose.Schema.Types.ObjectId if Admin model exists
    // Note: Change to ObjectId and ref: 'Admin' if Admin model is available
  },
  deleteReason: {
    type: String,
    maxLength: 500
  },
  
  // Audit Trail
  statusHistory: [{
    status: {
      type: String,
      required: true
    },
    by: {
      type: String,
      required: true
    },
    at: {
      type: Date,
      default: Date.now
    },
    note: String
  }]
}, {
  timestamps: true
});

// Generate order number before saving
orderSchema.pre('save', async function(next) {
  if (!this.orderNumber) {
    const timestamp = Date.now().toString().slice(-8);
    const random = Math.random().toString(36).substring(2, 6).toUpperCase();
    this.orderNumber = `FF${timestamp}${random}`;
  }
  next();
});

// Query middleware to exclude deleted orders by default
orderSchema.pre(['find', 'findOne', 'findOneAndUpdate', 'count', 'countDocuments'], function() {
  if (!this.getQuery().deleted) {
    this.where({ deleted: { $ne: true } });
  }
});

// Static method to find active (non-deleted) orders
orderSchema.statics.findActive = function(filter = {}) {
  return this.find({ deleted: false, ...filter });
};

// Static method to find deleted orders (for trash view)
orderSchema.statics.findDeleted = function(filter = {}) {
  return this.find({ deleted: true, ...filter });
};

// Index for faster queries
orderSchema.index({ orderNumber: 1 });
orderSchema.index({ customerEmail: 1 });
orderSchema.index({ status: 1 });
orderSchema.index({ createdAt: -1 });
orderSchema.index({ deleted: 1, deletedAt: -1 });

module.exports = mongoose.model('Order', orderSchema);