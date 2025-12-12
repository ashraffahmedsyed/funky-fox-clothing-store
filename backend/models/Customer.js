const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const addressSchema = new mongoose.Schema({
  label: {
    type: String,
    required: true,
    trim: true
  },
  line1: {
    type: String,
    required: true,
    trim: true
  },
  line2: {
    type: String,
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
    required: true,
    trim: true,
    default: 'India'
  },
  isDefault: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

const customerSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
    maxlength: [100, 'Name cannot exceed 100 characters']
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email']
  },
  passwordHash: {
    type: String,
    required: [true, 'Password is required'],
    minlength: 6
  },
  phone: {
    type: String,
    trim: true,
    match: [/^[\+]?[1-9][\d]{0,15}$/, 'Please provide a valid phone number']
  },
  addresses: [addressSchema],
  
  // Email verification
  isEmailVerified: {
    type: Boolean,
    default: false
  },
  emailVerifyTokenHash: {
    type: String
  },
  emailVerifyTokenExpires: {
    type: Date
  },
  
  // Password reset
  passwordResetTokenHash: {
    type: String
  },
  passwordResetTokenExpires: {
    type: Date
  },
  
  // Refresh tokens for JWT rotation
  refreshTokens: [{
    token: String,
    createdAt: { type: Date, default: Date.now },
    expiresAt: Date,
    userAgent: String,
    ipAddress: String
  }],
  
  // Account status
  isActive: {
    type: Boolean,
    default: true
  },
  lastLoginAt: {
    type: Date
  },
  
  // User role
  role: {
    type: String,
    enum: ['customer', 'admin'],
    default: 'customer'
  },
  
  // Shopping preferences
  preferences: {
    newsletter: { type: Boolean, default: true },
    smsAlerts: { type: Boolean, default: false },
    currency: { type: String, default: 'INR' },
    language: { type: String, default: 'en' }
  },

  // Cart items stored on server
  cart: [{
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true
    },
    qty: {
      type: Number,
      required: true,
      min: 1,
      max: 99,
      default: 1
    },
    size: {
      type: String,
      required: true,
      trim: true
    },
    price: {
      type: Number,
      required: true,
      min: 0
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    image: {
      type: String,
      trim: true
    },
    addedAt: {
      type: Date,
      default: Date.now
    }
  }]
}, {
  timestamps: true
});

// Indexes for performance
customerSchema.index({ email: 1 });
customerSchema.index({ phone: 1 });
customerSchema.index({ emailVerificationToken: 1 });
customerSchema.index({ passwordResetToken: 1 });
customerSchema.index({ 'refreshTokens.token': 1 });

// Virtual for full name formatting
customerSchema.virtual('displayName').get(function() {
  return this.name;
});

// Ensure only one default address per customer
customerSchema.pre('save', function(next) {
  if (this.addresses && this.addresses.length > 0) {
    const defaultAddresses = this.addresses.filter(addr => addr.isDefault);
    if (defaultAddresses.length > 1) {
      // Keep only the last marked as default
      this.addresses.forEach((addr, index) => {
        if (index < this.addresses.length - 1) {
          addr.isDefault = false;
        }
      });
    }
  }
  next();
});

// Instance methods
customerSchema.methods.setPassword = async function(plainPassword) {
  try {
    const saltRounds = 12;
    this.passwordHash = await bcrypt.hash(plainPassword, saltRounds);
    return this.passwordHash;
  } catch (error) {
    throw new Error('Error hashing password: ' + error.message);
  }
};

customerSchema.methods.validatePassword = async function(plainPassword) {
  try {
    return await bcrypt.compare(plainPassword, this.passwordHash);
  } catch (error) {
    throw new Error('Error validating password: ' + error.message);
  }
};

customerSchema.methods.addRefreshToken = function(token, expiresAt, userAgent = '', ipAddress = '') {
  // Remove old expired tokens
  this.refreshTokens = this.refreshTokens.filter(rt => rt.expiresAt > new Date());
  
  // Add new token
  this.refreshTokens.push({
    token,
    expiresAt,
    userAgent,
    ipAddress
  });
  
  // Keep only last 5 tokens per user
  if (this.refreshTokens.length > 5) {
    this.refreshTokens = this.refreshTokens.slice(-5);
  }
  
  return this.save();
};

customerSchema.methods.removeRefreshToken = function(token) {
  this.refreshTokens = this.refreshTokens.filter(rt => rt.token !== token);
  return this.save();
};

customerSchema.methods.clearAllRefreshTokens = function() {
  this.refreshTokens = [];
  return this.save();
};

// Cart helper methods
customerSchema.methods.setCart = function(cartArray) {
  this.cart = cartArray.map(item => ({
    ...item,
    addedAt: item.addedAt || new Date()
  }));
  return this.save();
};

customerSchema.methods.mergeCart = function(guestCart, strategy = 'merge') {
  const MAX_CART_ITEMS = 200;
  const MAX_QTY_PER_ITEM = 99;
  
  let mergedCart = [...this.cart];
  let diff = {
    added: [],
    updated: [],
    skipped: [],
    totalItems: 0
  };

  // Validate guest cart
  if (!Array.isArray(guestCart)) {
    guestCart = [];
  }

  if (strategy === 'replace' || strategy === 'client') {
    // Replace server cart with guest cart
    mergedCart = guestCart.slice(0, MAX_CART_ITEMS).map(item => ({
      ...item,
      qty: Math.min(item.qty, MAX_QTY_PER_ITEM),
      addedAt: new Date()
    }));
    diff.added = mergedCart;
  } else if (strategy === 'merge') {
    // Merge by productId + size
    for (const guestItem of guestCart) {
      if (mergedCart.length >= MAX_CART_ITEMS) {
        diff.skipped.push({...guestItem, reason: 'Cart limit reached'});
        continue;
      }

      const existingIndex = mergedCart.findIndex(
        serverItem => 
          serverItem.productId.toString() === guestItem.productId && 
          serverItem.size === guestItem.size
      );

      if (existingIndex >= 0) {
        // Item exists, sum quantities
        const oldQty = mergedCart[existingIndex].qty;
        const newQty = Math.min(oldQty + guestItem.qty, MAX_QTY_PER_ITEM);
        
        mergedCart[existingIndex] = {
          ...mergedCart[existingIndex],
          qty: newQty,
          // Keep most recent price from guest cart
          price: guestItem.price || mergedCart[existingIndex].price,
          title: guestItem.title || mergedCart[existingIndex].title,
          image: guestItem.image || mergedCart[existingIndex].image
        };
        
        diff.updated.push({
          ...mergedCart[existingIndex],
          oldQty,
          newQty
        });
      } else {
        // New item, add to cart
        const newItem = {
          ...guestItem,
          qty: Math.min(guestItem.qty, MAX_QTY_PER_ITEM),
          addedAt: new Date()
        };
        mergedCart.push(newItem);
        diff.added.push(newItem);
      }
    }
  }

  diff.totalItems = diff.added.length + diff.updated.length;
  
  this.cart = mergedCart;
  return { mergedCart, diff };
};

customerSchema.methods.getDefaultAddress = function() {
  return this.addresses.find(addr => addr.isDefault) || this.addresses[0] || null;
};

customerSchema.methods.setDefaultAddress = function(addressId) {
  this.addresses.forEach(addr => {
    addr.isDefault = addr._id.toString() === addressId.toString();
  });
  return this.save();
};

customerSchema.methods.toSafeObject = function() {
  const customer = this.toObject();
  delete customer.passwordHash;
  delete customer.refreshTokens;
  delete customer.emailVerificationToken;
  delete customer.passwordResetToken;
  return customer;
};

// Static methods
customerSchema.statics.findByEmail = function(email) {
  return this.findOne({ email: email.toLowerCase(), isActive: true });
};

customerSchema.statics.findByVerificationToken = function(token) {
  const crypto = require('crypto');
  const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
  
  return this.findOne({ 
    emailVerifyTokenHash: hashedToken,
    emailVerifyTokenExpires: { $gt: Date.now() },
    isActive: true 
  });
};

customerSchema.statics.findByResetToken = function(token) {
  const crypto = require('crypto');
  const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
  
  return this.findOne({ 
    passwordResetTokenHash: hashedToken,
    passwordResetTokenExpires: { $gt: Date.now() },
    isActive: true 
  });
};

// Generate email verification token
customerSchema.methods.generateEmailVerificationToken = function() {
  const crypto = require('crypto');
  
  // Generate random token
  const rawToken = crypto.randomBytes(32).toString('hex');
  
  // Hash the token for storage
  this.emailVerifyTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  
  // Set expiry (default 24 hours, configurable via env)
  const expiryMinutes = parseInt(process.env.EMAIL_VERIFY_TOKEN_EXPIRES_MIN) || 1440; // 24 hours
  this.emailVerifyTokenExpires = new Date(Date.now() + expiryMinutes * 60 * 1000);
  
  return rawToken; // Return unhashed token for email
};

// Verify email token
customerSchema.methods.verifyEmailToken = function(rawToken) {
  if (!rawToken || !this.emailVerifyTokenHash || !this.emailVerifyTokenExpires) {
    return false;
  }
  
  // Check if token has expired
  if (this.emailVerifyTokenExpires < Date.now()) {
    return false;
  }
  
  // Hash the provided token and compare
  const crypto = require('crypto');
  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
  
  return hashedToken === this.emailVerifyTokenHash;
};

// Generate password reset token
customerSchema.methods.generatePasswordResetToken = function() {
  const crypto = require('crypto');
  
  // Generate random token
  const rawToken = crypto.randomBytes(32).toString('hex');
  
  // Hash the token for storage
  this.passwordResetTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  
  // Set expiry (default 1 hour, configurable via env)
  const expiryMinutes = parseInt(process.env.PASSWORD_RESET_TOKEN_EXPIRES_MIN) || 60; // 1 hour
  this.passwordResetTokenExpires = new Date(Date.now() + expiryMinutes * 60 * 1000);
  
  return rawToken; // Return unhashed token for email
};

// Validate password reset token
customerSchema.methods.validatePasswordResetToken = function(rawToken) {
  if (!rawToken || !this.passwordResetTokenHash || !this.passwordResetTokenExpires) {
    return false;
  }
  
  // Check if token has expired
  if (this.passwordResetTokenExpires < Date.now()) {
    return false;
  }
  
  // Hash the provided token and compare
  const crypto = require('crypto');
  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
  
  return hashedToken === this.passwordResetTokenHash;
};

// Clear email verification token
customerSchema.methods.clearEmailVerificationToken = function() {
  this.emailVerifyTokenHash = undefined;
  this.emailVerifyTokenExpires = undefined;
};

// Clear password reset token
customerSchema.methods.clearPasswordResetToken = function() {
  this.passwordResetTokenHash = undefined;
  this.passwordResetTokenExpires = undefined;
};

// Clean up expired tokens periodically
customerSchema.statics.cleanupExpiredTokens = async function() {
  const now = new Date();
  
  await this.updateMany(
    {
      $or: [
        { emailVerifyTokenExpires: { $lt: now } },
        { passwordResetTokenExpires: { $lt: now } }
      ]
    },
    {
      $unset: {
        emailVerifyTokenHash: 1,
        emailVerifyTokenExpires: 1,
        passwordResetTokenHash: 1,
        passwordResetTokenExpires: 1
      }
    }
  );
  
  // Clean up expired refresh tokens
  await this.updateMany(
    { 'refreshTokens.expiresAt': { $lt: now } },
    { $pull: { refreshTokens: { expiresAt: { $lt: now } } } }
  );
};

// Pre-save middleware to update timestamps
customerSchema.pre('save', function(next) {
  if (!this.isNew && this.isModified('passwordHash')) {
    this.passwordResetTokenHash = undefined;
    this.passwordResetTokenExpires = undefined;
  }
  next();
});

// Note: If you need to integrate with existing Admin model, you can:
// 1. Create a base User schema with common fields (name, email, passwordHash)
// 2. Use discriminators for Admin and Customer
// 3. Or keep them separate as they serve different purposes and access levels

module.exports = mongoose.model('Customer', customerSchema);