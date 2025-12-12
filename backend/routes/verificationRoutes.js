const express = require('express');
const rateLimit = require('express-rate-limit');
const { body, query, validationResult } = require('express-validator');
const Customer = require('../models/Customer');
const { sendMail } = require('../config/mailer');
const fs = require('fs').promises;
const path = require('path');

const router = express.Router();

// Rate limiting for verification endpoints
const verificationRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 3, // Max 3 requests per window
  message: {
    success: false,
    message: 'Too many verification requests. Please try again later.'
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

// POST /auth/send-verification - Send email verification
router.post('/send-verification', [
  verificationRateLimit,
  body('email')
    .optional()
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
        message: 'Invalid email address',
        errors: errors.array()
      });
    }
    
    const { email } = req.body;
    
    // Always return success to prevent email enumeration
    const genericResponse = {
      success: true,
      message: 'If an unverified account exists with this email, a verification link has been sent.'
    };
    
    if (!email) {
      return res.json(genericResponse);
    }
    
    // Find customer by email
    const customer = await Customer.findByEmail(email);
    if (!customer) {
      // Don't reveal that email doesn't exist
      return res.json(genericResponse);
    }
    
    // Check if already verified
    if (customer.isEmailVerified) {
      return res.json({
        success: true,
        message: 'Email is already verified.'
      });
    }
    
    // Generate verification token
    const verificationToken = customer.generateEmailVerificationToken();
    await customer.save();
    
    // Prepare email variables
    const expiryMinutes = parseInt(process.env.EMAIL_VERIFY_TOKEN_EXPIRES_MIN) || 1440;
    const verificationUrl = `${process.env.FRONTEND_URL}/verify-email?token=${verificationToken}&id=${customer._id}`;
    
    const emailVariables = {
      customerName: customer.name,
      verificationUrl: verificationUrl,
      expiryMinutes: expiryMinutes,
      supportEmail: process.env.MAIL_FROM || 'support@funkyfox.com',
      companyName: 'FUNKY FOX'
    };
    
    // Load and send email
    const templates = await loadEmailTemplate('verifyEmail', emailVariables);
    
    await sendMail({
      to: customer.email,
      subject: 'Verify your FUNKY FOX email',
      html: templates.html,
      text: templates.text
    });
    
    console.log(`Email verification sent to ${customer.email}`);
    
    res.json(genericResponse);
    
  } catch (error) {
    console.error('Send verification error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to send verification email',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// GET /auth/verify-email - Verify email with token
router.get('/verify-email', [
  query('token').notEmpty().withMessage('Verification token is required'),
  query('id').isMongoId().withMessage('Valid customer ID is required')
], async (req, res) => {
  try {
    // Check validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Invalid verification request',
        errors: errors.array()
      });
    }
    
    const { token, id } = req.query;
    
    // Find customer by ID
    const customer = await Customer.findById(id);
    if (!customer || !customer.isActive) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification token'
      });
    }
    
    // Check if already verified
    if (customer.isEmailVerified) {
      return res.json({
        success: true,
        message: 'Email is already verified',
        alreadyVerified: true
      });
    }
    
    // Verify the token
    if (!customer.verifyEmailToken(token)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification token'
      });
    }
    
    // Mark as verified and clear token
    customer.isEmailVerified = true;
    customer.clearEmailVerificationToken();
    
    await customer.save();
    
    console.log(`Email verified for customer: ${customer.email}`);
    
    // Check if request is from browser and redirect
    const userAgent = req.get('User-Agent') || '';
    const isBrowser = userAgent.includes('Mozilla') || userAgent.includes('Chrome') || userAgent.includes('Safari');
    
    if (isBrowser) {
      // Redirect to frontend success page
      return res.redirect(`${process.env.FRONTEND_URL}/verify-email?success=true`);
    }
    
    res.json({
      success: true,
      message: 'Email verified successfully! You can now login to your account.'
    });
    
  } catch (error) {
    console.error('Email verification error:', error);
    
    if (error.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid verification request'
      });
    }
    
    res.status(500).json({
      success: false,
      message: 'Email verification failed',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// POST /auth/resend-verification - Resend verification for logged-in user
router.post('/resend-verification', [
  verificationRateLimit,
  // Add customerAuth middleware here if you want this only for logged-in users
  // require('../middleware/customerAuth').customerAuth,
], async (req, res) => {
  try {
    // If using auth middleware, get customer from req.customer
    // For now, we'll require email in body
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
        message: 'Customer not found'
      });
    }
    
    if (customer.isEmailVerified) {
      return res.json({
        success: true,
        message: 'Email is already verified'
      });
    }
    
    // Generate new verification token
    const verificationToken = customer.generateEmailVerificationToken();
    await customer.save();
    
    // Send verification email
    const expiryMinutes = parseInt(process.env.EMAIL_VERIFY_TOKEN_EXPIRES_MIN) || 1440;
    const verificationUrl = `${process.env.FRONTEND_URL}/verify-email?token=${verificationToken}&id=${customer._id}`;
    
    const emailVariables = {
      customerName: customer.name,
      verificationUrl: verificationUrl,
      expiryMinutes: expiryMinutes,
      supportEmail: process.env.MAIL_FROM || 'support@funkyfox.com',
      companyName: 'FUNKY FOX'
    };
    
    const templates = await loadEmailTemplate('verifyEmail', emailVariables);
    
    await sendMail({
      to: customer.email,
      subject: 'Verify your FUNKY FOX email',
      html: templates.html,
      text: templates.text
    });
    
    res.json({
      success: true,
      message: 'Verification email sent successfully'
    });
    
  } catch (error) {
    console.error('Resend verification error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to resend verification email',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// GET /auth/verification-status - Check verification status (optional)
router.get('/verification-status', [
  query('email').isEmail().normalizeEmail().withMessage('Valid email is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Valid email is required'
      });
    }
    
    const { email } = req.query;
    
    const customer = await Customer.findByEmail(email);
    if (!customer) {
      // Don't reveal if customer exists
      return res.json({
        success: true,
        verified: false,
        message: 'Verification status checked'
      });
    }
    
    res.json({
      success: true,
      verified: customer.isEmailVerified,
      message: 'Verification status retrieved'
    });
    
  } catch (error) {
    console.error('Verification status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to check verification status'
    });
  }
});

module.exports = router;