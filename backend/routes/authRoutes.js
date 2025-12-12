const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { body, validationResult } = require('express-validator');
const Customer = require('../models/Customer');
const { customerAuth, refreshTokenAuth, clientInfo, authRateLimit } = require('../middleware/customerAuth');

const router = express.Router();

// Helper function to generate tokens
const generateTokens = (customerId) => {
  const customerJwtSecret = process.env.CUSTOMER_JWT_SECRET;
  const refreshTokenSecret = process.env.CUSTOMER_REFRESH_TOKEN_SECRET || customerJwtSecret;
  
  const accessToken = jwt.sign(
    { id: customerId, type: 'customer' },
    customerJwtSecret,
    { expiresIn: process.env.CUSTOMER_JWT_EXPIRES || '15m' }
  );
  
  const refreshToken = jwt.sign(
    { id: customerId, type: 'refresh' },
    refreshTokenSecret,
    { expiresIn: process.env.CUSTOMER_REFRESH_EXPIRES || '30d' }
  );
  
  return { accessToken, refreshToken };
};

// Helper function to send verification email
const sendVerificationEmail = async (customer, verificationToken) => {
  // Optional: Implement email sending using nodemailer
  // This requires MAIL configuration in environment
  try {
    if (process.env.MAIL_HOST && process.env.MAIL_USER) {
      const nodemailer = require('nodemailer');
      
      const transporter = nodemailer.createTransporter({
        host: process.env.MAIL_HOST,
        port: process.env.MAIL_PORT || 587,
        secure: process.env.MAIL_SECURE === 'true',
        auth: {
          user: process.env.MAIL_USER,
          pass: process.env.MAIL_PASS
        }
      });
      
      const verificationUrl = `${process.env.FRONTEND_URL}/verify-email?token=${verificationToken}`;
      
      await transporter.sendMail({
        from: process.env.MAIL_FROM || process.env.MAIL_USER,
        to: customer.email,
        subject: 'Verify Your Email - FUNKY FOX',
        html: `
          <h2>Welcome to FUNKY FOX!</h2>
          <p>Hi ${customer.name},</p>
          <p>Thank you for registering. Please click the link below to verify your email address:</p>
          <p><a href=\"${verificationUrl}\" style=\"background: #ff6b35; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;\">Verify Email</a></p>
          <p>If you didn't create this account, please ignore this email.</p>
          <p>This link expires in 24 hours.</p>
        `
      });
      
      console.log(`Verification email sent to ${customer.email}`);
    }
  } catch (error) {
    console.error('Failed to send verification email:', error);
    // Don't throw error - registration should still succeed
  }
};

// Validation middleware
const validateRegister = [
  body('name')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Name must be between 2 and 100 characters'),
  body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Please provide a valid email address'),
  body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
    .withMessage('Password must contain at least one uppercase letter, one lowercase letter, and one number'),
  body('phone')
    .optional()
    .isMobilePhone()
    .withMessage('Please provide a valid phone number')
];

const validateLogin = [
  body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Please provide a valid email address'),
  body('password')
    .notEmpty()
    .withMessage('Password is required')
];

// POST /auth/register
router.post('/register', [
  clientInfo,
  authRateLimit(5, 15 * 60 * 1000), // 5 attempts per 15 minutes
  ...validateRegister
], async (req, res) => {
  try {
    // Check validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }
    
    const { name, email, password, phone } = req.body;
    
    // Check if customer already exists
    const existingCustomer = await Customer.findOne({ email: email.toLowerCase() });
    if (existingCustomer) {
      return res.status(400).json({
        success: false,
        message: 'Customer with this email already exists'
      });
    }
    
    // Create new customer
    const customer = new Customer({
      name,
      email: email.toLowerCase(),
      phone
    });
    
    // Hash password
    await customer.setPassword(password);
    
    // Generate email verification token (optional)
    const verificationToken = crypto.randomBytes(32).toString('hex');
    customer.emailVerificationToken = crypto.createHash('sha256').update(verificationToken).digest('hex');
    customer.emailVerificationExpires = Date.now() + 24 * 60 * 60 * 1000; // 24 hours
    
    // Save customer
    await customer.save();
    
    // Generate tokens
    const { accessToken, refreshToken } = generateTokens(customer._id);
    
    // Store refresh token
    const refreshExpiry = new Date();
    refreshExpiry.setDate(refreshExpiry.getDate() + 30); // 30 days
    
    await customer.addRefreshToken(
      refreshToken,
      refreshExpiry,
      req.clientInfo.userAgent,
      req.clientInfo.ipAddress
    );
    
    // Send verification email (optional)
    if (process.env.MAIL_HOST) {
      await sendVerificationEmail(customer, verificationToken);
    }
    
    // Return success with tokens
    res.status(201).json({
      success: true,
      message: 'Registration successful',
      accessToken,
      refreshToken,
      user: customer.toSafeObject(),
      emailVerificationSent: !!process.env.MAIL_HOST
    });
    
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({
      success: false,
      message: 'Registration failed',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// POST /auth/login
router.post('/login', [
  clientInfo,
  authRateLimit(5, 15 * 60 * 1000), // 5 attempts per 15 minutes
  ...validateLogin
], async (req, res) => {
  try {
    // Check validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }
    
    const { email, password, rememberMe } = req.body;
    
    // Find customer
    const customer = await Customer.findByEmail(email);
    if (!customer) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }
    
    // Validate password
    const isPasswordValid = await customer.validatePassword(password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }
    
    // Generate tokens
    const { accessToken, refreshToken } = generateTokens(customer._id);
    
    // Store refresh token
    const refreshExpiry = new Date();
    const refreshDays = rememberMe ? 30 : 7; // 30 days if remember me, otherwise 7 days
    refreshExpiry.setDate(refreshExpiry.getDate() + refreshDays);
    
    await customer.addRefreshToken(
      refreshToken,
      refreshExpiry,
      req.clientInfo.userAgent,
      req.clientInfo.ipAddress
    );
    
    // Update last login
    customer.lastLoginAt = new Date();
    await customer.save();
    
    // Set refresh token cookie (optional - comment out if using localStorage)
    const cookieOptions = {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: refreshDays * 24 * 60 * 60 * 1000
    };
    
    res.cookie('refreshToken', refreshToken, cookieOptions);
    
    res.json({
      success: true,
      message: 'Login successful',
      accessToken,
      refreshToken, // Include in response for localStorage option
      user: customer.toSafeObject()
    });
    
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Login failed',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// POST /auth/refresh
router.post('/refresh', [clientInfo, refreshTokenAuth], async (req, res) => {
  try {
    const { refreshToken } = req;
    
    // Verify refresh token
    const refreshTokenSecret = process.env.CUSTOMER_REFRESH_TOKEN_SECRET || process.env.CUSTOMER_JWT_SECRET;
    const decoded = jwt.verify(refreshToken, refreshTokenSecret);
    
    // Find customer and validate refresh token
    const customer = await Customer.findById(decoded.id);
    if (!customer || !customer.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Invalid refresh token'
      });
    }
    
    // Check if refresh token exists in customer's tokens
    const tokenExists = customer.refreshTokens.some(
      rt => rt.token === refreshToken && rt.expiresAt > new Date()
    );
    
    if (!tokenExists) {
      return res.status(401).json({
        success: false,
        message: 'Refresh token not found or expired'
      });
    }
    
    // Generate new tokens
    const { accessToken, refreshToken: newRefreshToken } = generateTokens(customer._id);
    
    // Rotate refresh token (remove old, add new)
    await customer.removeRefreshToken(refreshToken);
    
    const newRefreshExpiry = new Date();
    newRefreshExpiry.setDate(newRefreshExpiry.getDate() + 30);
    
    await customer.addRefreshToken(
      newRefreshToken,
      newRefreshExpiry,
      req.clientInfo.userAgent,
      req.clientInfo.ipAddress
    );
    
    // Update refresh token cookie
    const cookieOptions = {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 30 * 24 * 60 * 60 * 1000
    };
    
    res.cookie('refreshToken', newRefreshToken, cookieOptions);
    
    res.json({
      success: true,
      accessToken,
      refreshToken: newRefreshToken,
      user: customer.toSafeObject()
    });
    
  } catch (error) {
    console.error('Token refresh error:', error);
    
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired refresh token'
      });
    }
    
    res.status(500).json({
      success: false,
      message: 'Token refresh failed',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// POST /auth/logout
router.post('/logout', [refreshTokenAuth], async (req, res) => {
  try {
    const { refreshToken } = req;
    
    // Decode token to get customer ID (don't verify expiry)
    const decoded = jwt.decode(refreshToken);
    
    if (decoded && decoded.id) {
      const customer = await Customer.findById(decoded.id);
      if (customer) {
        await customer.removeRefreshToken(refreshToken);
      }
    }
    
    // Clear refresh token cookie
    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict'
    });
    
    res.json({
      success: true,
      message: 'Logged out successfully'
    });
    
  } catch (error) {
    console.error('Logout error:', error);
    // Still return success even if token cleanup fails
    res.json({
      success: true,
      message: 'Logged out successfully'
    });
  }
});

// GET /auth/me
router.get('/me', customerAuth, async (req, res) => {
  try {
    res.json({
      success: true,
      user: req.customer.toSafeObject()
    });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get profile',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// POST /auth/verify-email (Optional)
router.post('/verify-email', [
  body('token').notEmpty().withMessage('Verification token is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }
    
    const { token } = req.body;
    
    // Hash the token to match stored hash
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    
    // Find customer with this verification token
    const customer = await Customer.findByVerificationToken(hashedToken);
    if (!customer) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification token'
      });
    }
    
    // Update customer
    customer.isEmailVerified = true;
    customer.emailVerificationToken = undefined;
    customer.emailVerificationExpires = undefined;
    await customer.save();
    
    res.json({
      success: true,
      message: 'Email verified successfully'
    });
    
  } catch (error) {
    console.error('Email verification error:', error);
    res.status(500).json({
      success: false,
      message: 'Email verification failed',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// POST /auth/request-password-reset (Optional)
router.post('/request-password-reset', [
  authRateLimit(3, 15 * 60 * 1000), // 3 attempts per 15 minutes
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }
    
    const { email } = req.body;
    
    const customer = await Customer.findByEmail(email);
    
    // Always return success to prevent email enumeration
    if (!customer) {
      return res.json({
        success: true,
        message: 'If an account with this email exists, a password reset link has been sent.'
      });
    }
    
    // Generate reset token
    const resetToken = crypto.randomBytes(32).toString('hex');
    customer.passwordResetToken = crypto.createHash('sha256').update(resetToken).digest('hex');
    customer.passwordResetExpires = Date.now() + 60 * 60 * 1000; // 1 hour
    await customer.save();
    
    // Send reset email (requires email configuration)
    if (process.env.MAIL_HOST) {
      try {
        const nodemailer = require('nodemailer');
        
        const transporter = nodemailer.createTransporter({
          host: process.env.MAIL_HOST,
          port: process.env.MAIL_PORT || 587,
          secure: process.env.MAIL_SECURE === 'true',
          auth: {
            user: process.env.MAIL_USER,
            pass: process.env.MAIL_PASS
          }
        });
        
        const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${resetToken}`;
        
        await transporter.sendMail({
          from: process.env.MAIL_FROM || process.env.MAIL_USER,
          to: customer.email,
          subject: 'Password Reset - FUNKY FOX',
          html: `
            <h2>Password Reset Request</h2>
            <p>Hi ${customer.name},</p>
            <p>We received a request to reset your password. Click the link below to set a new password:</p>
            <p><a href=\"${resetUrl}\" style=\"background: #ff6b35; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;\">Reset Password</a></p>
            <p>If you didn't request this reset, please ignore this email.</p>
            <p>This link expires in 1 hour.</p>
          `
        });
        
        console.log(`Password reset email sent to ${customer.email}`);
      } catch (emailError) {
        console.error('Failed to send reset email:', emailError);
      }
    }
    
    res.json({
      success: true,
      message: 'If an account with this email exists, a password reset link has been sent.'
    });
    
  } catch (error) {
    console.error('Password reset request error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to process password reset request',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// POST /auth/reset-password (Optional)
router.post('/reset-password', [
  body('token').notEmpty().withMessage('Reset token is required'),
  body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)/)
    .withMessage('Password must contain at least one uppercase letter, one lowercase letter, and one number')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }
    
    const { token, password } = req.body;
    
    // Hash the token to match stored hash
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    
    // Find customer with this reset token
    const customer = await Customer.findByResetToken(hashedToken);
    if (!customer) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset token'
      });
    }
    
    // Set new password
    await customer.setPassword(password);
    customer.passwordResetToken = undefined;
    customer.passwordResetExpires = undefined;
    
    // Clear all refresh tokens for security
    await customer.clearAllRefreshTokens();
    
    await customer.save();
    
    res.json({
      success: true,
      message: 'Password reset successfully. Please login with your new password.'
    });
    
  } catch (error) {
    console.error('Password reset error:', error);
    res.status(500).json({
      success: false,
      message: 'Password reset failed',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// POST /auth/make-admin - Make a user admin (for development/testing)
// Note: In production, this should be protected and only accessible to super admins
router.post('/make-admin', async (req, res) => {
  try {
    const { email } = req.body;
    
    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email is required'
      });
    }
    
    const customer = await Customer.findByEmail(email);
    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    customer.role = 'admin';
    await customer.save();
    
    res.json({
      success: true,
      message: `User ${email} has been made an admin`,
      user: customer.toSafeObject()
    });
    
  } catch (error) {
    console.error('Make admin error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to make user admin',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

module.exports = router;