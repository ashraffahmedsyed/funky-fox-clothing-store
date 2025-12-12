const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const router = express.Router();

// JWT Secret (use environment variable in production)
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

// Temporary in-memory admin storage (for demo when DB is not available)
let tempAdmins = [];

// @route   POST /api/admin/register
// @desc    Register new admin
// @access  Public
router.post('/register', async (req, res) => {
  try {
    const { username, password } = req.body;

    // Validation
    if (!username || !password) {
      return res.status(400).json({ 
        message: 'Please provide username and password' 
      });
    }

    // Check if admin already exists (in memory first, then try DB)
    let existingAdmin = tempAdmins.find(admin => admin.username === username);
    
    if (!existingAdmin) {
      try {
        // Try to check MongoDB if available
        const Admin = require('../models/Admin');
        existingAdmin = await Admin.findOne({ username });
      } catch (dbError) {
        console.log('Database not available, using in-memory storage');
      }
    }

    if (existingAdmin) {
      return res.status(400).json({ 
        message: 'Admin with this username already exists' 
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);
    
    // Create admin object
    const adminData = {
      id: Date.now().toString(), // Simple ID for in-memory storage
      username,
      password: hashedPassword,
      role: 'admin',
      createdAt: new Date()
    };

    // Try to save to MongoDB first, fallback to in-memory
    try {
      const Admin = require('../models/Admin');
      const admin = new Admin({
        username,
        password // Admin model will hash this automatically
      });
      const savedAdmin = await admin.save();
      
      // Use MongoDB data
      adminData.id = savedAdmin._id;
      adminData.password = savedAdmin.password; // Use the hashed password from model
      
    } catch (dbError) {
      console.log('Saving to in-memory storage as database is not available');
      // Store in memory as fallback
      tempAdmins.push(adminData);
    }

    // Generate JWT token
    const token = jwt.sign(
      { 
        id: adminData.id, 
        username: adminData.username,
        role: adminData.role 
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.status(201).json({
      message: 'Admin registered successfully',
      token,
      admin: {
        id: adminData.id,
        username: adminData.username,
        role: adminData.role
      }
    });

  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ 
      message: 'Server error during registration',
      error: error.message 
    });
  }
});

// @route   POST /api/admin/login
// @desc    Login admin
// @access  Public
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    // Validation
    if (!username || !password) {
      return res.status(400).json({ 
        message: 'Please provide username and password' 
      });
    }

    // Find admin (check in-memory first, then try DB)
    let admin = tempAdmins.find(a => a.username === username);
    let isPasswordValid = false;

    if (admin) {
      // Check in-memory admin
      isPasswordValid = await bcrypt.compare(password, admin.password);
    } else {
      // Try to find in MongoDB if available
      try {
        const Admin = require('../models/Admin');
        admin = await Admin.findOne({ username });
        if (admin) {
          isPasswordValid = await admin.comparePassword(password);
        }
      } catch (dbError) {
        console.log('Database not available, checking in-memory storage only');
      }
    }

    if (!admin || !isPasswordValid) {
      return res.status(401).json({ 
        message: 'Invalid credentials' 
      });
    }

    // Generate JWT token
    const token = jwt.sign(
      { 
        id: admin._id || admin.id, 
        username: admin.username,
        role: admin.role || 'admin'
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      message: 'Login successful',
      token,
      admin: {
        id: admin._id || admin.id,
        username: admin.username,
        role: admin.role || 'admin'
      }
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ 
      message: 'Server error during login',
      error: error.message 
    });
  }
});

    // Generate JWT token
    const token = jwt.sign(
      { 
        id: admin._id || admin.id, 
        username: admin.username,
        role: admin.role || 'admin'
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      message: 'Login successful',
      token,
      admin: {
        id: admin._id || admin.id,
        username: admin.username,
        role: admin.role || 'admin'
      }
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ 
      message: 'Server error during login',
      error: error.message 
    });
  }
});

// @route   GET /api/admin/verify
// @desc    Verify JWT token
// @access  Private
router.get('/verify', async (req, res) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    
    if (!token) {
      return res.status(401).json({ message: 'No token provided' });
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    
    // Try to find in memory first, then DB
    let admin = tempAdmins.find(a => a.id === decoded.id || a.id.toString() === decoded.id);
    
    if (!admin) {
      try {
        const Admin = require('../models/Admin');
        admin = await Admin.findById(decoded.id).select('-password');
      } catch (dbError) {
        console.log('Database not available for verification');
      }
    }
    
    if (!admin) {
      return res.status(401).json({ message: 'Invalid token' });
    }

    res.json({ 
      valid: true, 
      admin: {
        id: admin._id || admin.id,
        username: admin.username,
        role: admin.role || 'admin'
      }
    });
    
  } catch (error) {
    res.status(401).json({ message: 'Invalid token' });
  }
});

module.exports = router;