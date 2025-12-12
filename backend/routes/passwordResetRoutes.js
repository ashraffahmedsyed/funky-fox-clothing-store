const express = require('express');
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');
const Customer = require('../models/Customer');
const { sendMail } = require('../config/mailer');
const fs = require('fs').promises;
const path = require('path');

const router = express.Router();

// Rate limiting for password reset endpoints
const resetRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 3, // Max 3 requests per window per IP
  message: {
    success: false,
    message: 'Too many password reset requests. Please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// More strict rate limiting for password reset submission
const strictResetRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5, // Max 5 password reset attempts per hour
  message: {
    success: false,
    message: 'Too many password reset attempts. Please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Helper function to load email templates
const loadEmailTemplate = async (templateName, variables) => {
  try {
    const htmlPath = path.join(__dirname, '../templates', `${templateName}.html`);
    const textPath = path.join(__dirname, '../templates', `${templateName}.txt`);
    
    let htmlContent = await fs.readFile(htmlPath, 'utf8');
    let textContent = await fs.readFile(textPath, 'utf8');
    
    // Replace variables in templates
    Object.keys(variables).forEach(key => {
      const regex = new RegExp(`\\{\\{${key}\\}\\}`, 'g');
      htmlContent = htmlContent.replace(regex, variables[key]);
      textContent = textContent.replace(regex, variables[key]);
    });
    
    return { html: htmlContent, text: textContent };
  } catch (error) {
    console.error('Error loading email template:', error);
    // Return fallback template
    return {
      html: `<p>${variables.message}</p>`,
      text: variables.message
    };
  }
};

// POST /auth/request-password-reset - Request password reset
router.post('/request-password-reset', [
  resetRateLimit,
  body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Please provide a valid email address')
], async (req, res) => {
  try {
    // Check validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address',
        errors: errors.array()
      });
    }
    
    const { email } = req.body;
    
    // Always return success to prevent email enumeration
    const genericResponse = {
      success: true,
      message: 'If an account with this email exists, password reset instructions have been sent.'
    };
    
    // Find customer by email
    const customer = await Customer.findByEmail(email);
    if (!customer) {
      // Don't reveal that email doesn't exist - still return success
      console.log(`Password reset requested for non-existent email: ${email}`);
      return res.json(genericResponse);
    }
    
    // Generate password reset token
    const resetToken = customer.generatePasswordResetToken();
    await customer.save();
    
    // Prepare email variables
    const expiryMinutes = parseInt(process.env.PASSWORD_RESET_TOKEN_EXPIRES_MIN) || 60;
    const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${resetToken}&id=${customer._id}`;
    
    const emailVariables = {
      customerName: customer.name,
      resetUrl: resetUrl,
      expiryMinutes: expiryMinutes,
      supportEmail: process.env.MAIL_FROM || 'support@funkyfox.com',
      companyName: 'FUNKY FOX',
      clientIP: req.ip || req.connection.remoteAddress || 'Unknown'
    };
    
    // Load and send email
    const templates = await loadEmailTemplate('resetPassword', emailVariables);
    
    await sendMail({
      to: customer.email,
      subject: 'Reset your FUNKY FOX password',
      html: templates.html,
      text: templates.text
    });
    
    console.log(`Password reset email sent to ${customer.email} from IP: ${req.ip}`);
    
    res.json(genericResponse);
    
  } catch (error) {
    console.error('Password reset request error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to process password reset request',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// POST /auth/reset-password - Reset password with token
router.post('/reset-password', [
  strictResetRateLimit,
  body('id').isMongoId().withMessage('Valid customer ID is required'),
  body('token').notEmpty().withMessage('Reset token is required'),
  body('newPassword')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)/)
    .withMessage('Password must contain at least one uppercase letter, one lowercase letter, and one number')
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
    
    const { id, token, newPassword } = req.body;
    
    // Find customer by ID
    const customer = await Customer.findById(id);
    if (!customer || !customer.isActive) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset token'
      });
    }
    
    // Validate the reset token
    if (!customer.validatePasswordResetToken(token)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset token'
      });
    }
    
    // Set new password
    await customer.setPassword(newPassword);
    
    // Clear reset token
    customer.clearPasswordResetToken();
    
    // Clear all refresh tokens for security (force re-login)
    await customer.clearAllRefreshTokens();
    
    await customer.save();
    
    console.log(`Password reset completed for customer: ${customer.email} from IP: ${req.ip}`);
    
    // Option 1: Return success without auto-login (more secure)
    res.json({
      success: true,
      message: 'Password reset successfully. Please login with your new password.',
      redirectToLogin: true
    });
    
    // Option 2: Auto-login user (less secure but better UX)
    // Uncomment below and comment above if you want auto-login
    /*
    const jwt = require('jsonwebtoken');
    
    // Generate new tokens for auto-login
    const accessToken = jwt.sign(
      { id: customer._id, type: 'customer' },
      process.env.CUSTOMER_JWT_SECRET,
      { expiresIn: process.env.CUSTOMER_JWT_EXPIRES || '15m' }
    );
    
    const refreshToken = jwt.sign(
      { id: customer._id, type: 'refresh' },
      process.env.CUSTOMER_REFRESH_TOKEN_SECRET || process.env.CUSTOMER_JWT_SECRET,
      { expiresIn: process.env.CUSTOMER_REFRESH_EXPIRES || '30d' }
    );
    
    // Store new refresh token
    const refreshExpiry = new Date();
    refreshExpiry.setDate(refreshExpiry.getDate() + 30);
    
    await customer.addRefreshToken(
      refreshToken,
      refreshExpiry,
      req.get('User-Agent') || 'Unknown',
      req.ip || 'Unknown'
    );
    
    res.json({
      success: true,
      message: 'Password reset successfully. You are now logged in.',
      accessToken,
      refreshToken,
      user: customer.toSafeObject(),
      autoLogin: true
    });
    */
    
  } catch (error) {
    console.error('Password reset error:', error);
    
    if (error.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid reset request'
      });
    }
    
    res.status(500).json({
      success: false,
      message: 'Password reset failed',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// POST /auth/validate-reset-token - Validate reset token (optional endpoint)
router.post('/validate-reset-token', [
  body('id').isMongoId().withMessage('Valid customer ID is required'),
  body('token').notEmpty().withMessage('Reset token is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request',
        errors: errors.array()
      });
    }
    
    const { id, token } = req.body;
    
    const customer = await Customer.findById(id);
    if (!customer || !customer.isActive) {
      return res.status(400).json({
        success: false,
        message: 'Invalid token'
      });
    }
    
    const isValid = customer.validatePasswordResetToken(token);
    
    res.json({
      success: true,
      valid: isValid,
      message: isValid ? 'Token is valid' : 'Token is invalid or expired'
    });
    
  } catch (error) {
    console.error('Token validation error:', error);
    res.status(500).json({
      success: false,
      message: 'Token validation failed'
    });
  }
});

module.exports = router;