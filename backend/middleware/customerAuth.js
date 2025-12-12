const jwt = require('jsonwebtoken');
const Customer = require('../models/Customer');

/**
 * Middleware to authenticate customer requests
 * Validates JWT token and attaches customer data to request
 */
const customerAuth = async (req, res, next) => {
  try {
    // Get token from header
    const authHeader = req.header('Authorization');
    
    if (!authHeader) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. No authorization header provided.'
      });
    }
    
    // Check if token starts with Bearer
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. Invalid authorization format. Use: Bearer <token>'
      });
    }
    
    // Extract token
    const token = authHeader.substring(7);
    
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. No token provided.'
      });
    }
    
    // Verify token
    const customerJwtSecret = process.env.CUSTOMER_JWT_SECRET;
    if (!customerJwtSecret) {
      console.error('CUSTOMER_JWT_SECRET not configured');
      return res.status(500).json({
        success: false,
        message: 'Server configuration error'
      });
    }
    
    const decoded = jwt.verify(token, customerJwtSecret);
    
    // Get customer from database
    const customer = await Customer.findById(decoded.id).select('-passwordHash -refreshTokens');
    
    if (!customer) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. Customer not found.'
      });
    }
    
    if (!customer.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. Account is deactivated.'
      });
    }
    
    // Attach customer data to request
    req.customer = customer;
    req.customerId = customer._id;
    
    next();
    
  } catch (error) {
    console.error('Customer auth middleware error:', error);
    
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        message: 'Access denied. Invalid token.'
      });
    }
    
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Access denied. Token has expired.',
        tokenExpired: true
      });
    }
    
    res.status(500).json({
      success: false,
      message: 'Server error during authentication'
    });
  }
};

/**
 * Optional middleware to check for refresh token in cookies
 * Used primarily for /auth/refresh endpoint
 */
const refreshTokenAuth = (req, res, next) => {
  try {
    // Try to get refresh token from body first, then from cookies
    let refreshToken = req.body.refreshToken;
    
    if (!refreshToken && req.cookies && req.cookies.refreshToken) {
      refreshToken = req.cookies.refreshToken;
    }
    
    if (!refreshToken) {
      return res.status(401).json({
        success: false,
        message: 'Refresh token not provided'
      });
    }
    
    req.refreshToken = refreshToken;
    next();
    
  } catch (error) {
    console.error('Refresh token auth error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error processing refresh token'
    });
  }
};

/**
 * Middleware to extract user agent and IP for security logging
 */
const clientInfo = (req, res, next) => {
  req.clientInfo = {
    userAgent: req.get('User-Agent') || '',
    ipAddress: req.ip || req.connection.remoteAddress || ''
  };
  next();
};

/**
 * Rate limiting middleware for auth endpoints
 * Basic implementation - use express-rate-limit for production
 */
const authRateLimit = (maxAttempts = 5, windowMs = 15 * 60 * 1000) => {
  const attempts = new Map();
  
  return (req, res, next) => {
    const key = req.ip || req.connection.remoteAddress;
    const now = Date.now();
    
    if (!attempts.has(key)) {
      attempts.set(key, { count: 1, firstAttempt: now });
      return next();
    }
    
    const userAttempts = attempts.get(key);
    
    // Reset if window has passed
    if (now - userAttempts.firstAttempt > windowMs) {
      attempts.set(key, { count: 1, firstAttempt: now });
      return next();
    }
    
    // Check if limit exceeded
    if (userAttempts.count >= maxAttempts) {
      return res.status(429).json({
        success: false,
        message: `Too many attempts. Please try again after ${Math.ceil(windowMs / 1000 / 60)} minutes.`,
        retryAfter: Math.ceil((userAttempts.firstAttempt + windowMs - now) / 1000)
      });
    }
    
    // Increment count
    userAttempts.count++;
    next();
  };
};

module.exports = {
  customerAuth,
  refreshTokenAuth,
  clientInfo,
  authRateLimit
};