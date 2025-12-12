const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const Product = require('../models/Product');
const upload = require('../config/multerConfig');
const { uploadToCloudinary, deleteFromCloudinary } = require('../utils/cloudinaryUpload');
const { verifyAdmin } = require('../middleware/adminAuth');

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

// @route   POST /api/admin/products/add-product
// @desc    Add new product with Cloudinary image upload
// @access  Admin only
router.post('/products/add-product', verifyAdmin, upload.array('images', 8), async (req, res) => {
  try {
    const { name, category, subcategory, price, description, sizes, bestseller } = req.body;

    // Validate required fields
    if (!name || !category || !price || !description) {
      return res.status(400).json({
        success: false,
        message: 'Please provide all required fields: name, category, price, description'
      });
    }

    // Validate images
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one image is required'
      });
    }

    if (req.files.length > 8) {
      return res.status(400).json({
        success: false,
        message: 'Maximum 8 images allowed'
      });
    }

    // Upload all images to Cloudinary
    const imageUploadPromises = req.files.map(file => 
      uploadToCloudinary(file.buffer, 'products')
    );

    const uploadedImages = await Promise.all(imageUploadPromises);

    // Parse sizes if it's a string
    let parsedSizes = [];
    if (sizes) {
      try {
        parsedSizes = typeof sizes === 'string' ? JSON.parse(sizes) : sizes;
      } catch (error) {
        parsedSizes = Array.isArray(sizes) ? sizes : [sizes];
      }
    }

    // Create new product
    const newProduct = new Product({
      name,
      category,
      subcategory: subcategory || '',
      price: parseFloat(price),
      description,
      sizes: parsedSizes,
      bestseller: bestseller === 'true' || bestseller === true,
      images: uploadedImages,
      date: new Date()
    });

    // Save product to database
    const savedProduct = await newProduct.save();

    res.status(201).json({
      success: true,
      message: 'Product added successfully',
      product: savedProduct
    });

  } catch (error) {
    console.error('Error adding product:', error);
    
    // If product creation fails, try to delete uploaded images from Cloudinary
    if (req.uploadedImages) {
      try {
        await Promise.all(
          req.uploadedImages.map(img => deleteFromCloudinary(img.public_id))
        );
      } catch (deleteError) {
        console.error('Error cleaning up images:', deleteError);
      }
    }

    res.status(500).json({
      success: false,
      message: 'Error adding product',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @route   DELETE /api/admin/products/:id
// @desc    Delete product and its images
// @access  Admin only
router.delete('/products/:id', verifyAdmin, async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Delete images from Cloudinary
    if (product.images && product.images.length > 0) {
      const deletePromises = product.images.map(img => 
        deleteFromCloudinary(img.public_id)
      );
      await Promise.all(deletePromises);
    }

    // Delete product from database
    await Product.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'Product deleted successfully'
    });

  } catch (error) {
    console.error('Error deleting product:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting product',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

module.exports = router;