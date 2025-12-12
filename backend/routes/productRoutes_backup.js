const express = require('express');
const multer = require('multer');
const cloudinary = require('../config/cloudinary');
const Product = require('../models/Product');
const jwt = require('jsonwebtoken');

const router = express.Router();

// JWT Secret
const JWT_SECRET = process.env.JWT_SECRET || 'supersecretkey123';

// Middleware to verify admin JWT token
const verifyAdmin = (req, res, next) => {
  const token = req.header('Authorization')?.replace('Bearer ', '');
  
  if (!token) {
    return res.status(401).json({ message: 'Access denied. No token provided.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.admin = decoded;
    next();
  } catch (error) {
    res.status(401).json({ message: 'Invalid token.' });
  }
};

// Configure multer for memory storage (file buffers)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB per file
    files: 8 // Maximum 8 files
  },
  fileFilter: (req, file, cb) => {
    // Accept only image files
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'), false);
    }
  }
});

// Helper function to upload buffer to Cloudinary
const uploadToCloudinary = async (buffer, folder = 'funkyfox_products') => {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: folder,
        resource_type: 'image',
        transformation: [
          { width: 800, height: 800, crop: 'limit', quality: 'auto:good' }
        ]
      },
      (error, result) => {
        if (error) {
          reject(error);
        } else {
          resolve({
            url: result.secure_url,
            public_id: result.public_id
          });
        }
      }
    );
    uploadStream.end(buffer);
  });
};

// @route   POST /products/add-product
// @desc    Add new product with image uploads
// @access  Private (Admin only)
router.post('/add-product', verifyAdmin, upload.array('images', 8), async (req, res) => {
  try {
    const { title, price, category, sizes, description, stock, featured } = req.body;

    // Validation
    if (!title || !price || !category || !sizes || !description) {
      return res.status(400).json({ 
        message: 'Please provide all required fields: title, price, category, sizes, description' 
      });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ 
        message: 'At least one product image is required' 
      });
    }

    // Parse sizes if it's a string
    let sizesArray;
    try {
      sizesArray = typeof sizes === 'string' ? JSON.parse(sizes) : sizes;
    } catch (error) {
      return res.status(400).json({ 
        message: 'Invalid sizes format. Expected JSON array.' 
      });
    }

    if (!Array.isArray(sizesArray) || sizesArray.length === 0) {
      return res.status(400).json({ 
        message: 'Sizes must be a non-empty array' 
      });
    }

    // Check if product with same title exists
    const existingProduct = await Product.findOne({ title });
    if (existingProduct) {
      return res.status(400).json({ 
        message: 'Product with this title already exists' 
      });
    }

    // Upload all images to Cloudinary
    const imageUploads = req.files.map(file => 
      uploadToCloudinary(file.buffer, 'funkyfox_products')
    );

    const uploadedImages = await Promise.all(imageUploads);

    // Create new product
    const product = new Product({
      title,
      price: parseFloat(price),
      category,
      sizes: sizesArray,
      description,
      stock: parseInt(stock) || 0,
      images: uploadedImages,
      featured: featured === 'true' || featured === true,
      inStock: parseInt(stock) > 0
    });

    await product.save();

    res.status(201).json({
      message: 'Product added successfully with images!',
      product
    });

  } catch (error) {
    console.error('Add product error:', error);

    res.status(500).json({ 
      message: 'Server error while adding product',
      error: error.message 
    });
  }
});

// @route   GET /products/list
// @desc    Get all products (newest first)
// @access  Public
router.get('/list', async (req, res) => {
  try {
    const { category, featured, search, page = 1, limit = 10 } = req.query;
    
    // Build filter object for MongoDB
    let filter = {};
    
    // Filter by category
    if (category) {
      filter.category = { $regex: category, $options: 'i' };
    }
    
    // Filter by featured
    if (featured === 'true') {
      filter.featured = true;
    }
    
    // Search functionality
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { category: { $regex: search, $options: 'i' } }
      ];
    }

    // Pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    const products = await Product.find(filter)
      .sort({ createdAt: -1 }) // Newest first
      .skip(skip)
      .limit(parseInt(limit));
      
    const total = await Product.countDocuments(filter);
    
    res.json({
      products,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    });

  } catch (error) {
    console.error('Get products error:', error);
    res.status(500).json({ 
      message: 'Server error while fetching products',
      error: error.message 
    });
  }
});

// @route   DELETE /products/:id
// @desc    Delete product and associated Cloudinary images
// @access  Private (Admin only)
router.delete('/:id', verifyAdmin, async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    
    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }

    // Delete all associated images from Cloudinary
    const deletePromises = product.images.map(image => 
      cloudinary.uploader.destroy(image.public_id)
    );

    await Promise.all(deletePromises);

    // Delete product from database
    await Product.findByIdAndDelete(req.params.id);

    res.json({ 
      message: 'Product and associated images deleted successfully!',
      deletedProduct: {
        id: product._id,
        title: product.title,
        imagesDeleted: product.images.length
      }
    });

  } catch (error) {
    console.error('Delete product error:', error);
    
    if (error.name === 'CastError') {
      return res.status(400).json({ message: 'Invalid product ID' });
    }
    
    res.status(500).json({ 
      message: 'Server error while deleting product',
      error: error.message 
    });
  }
});

// @route   PUT /products/:id
// @desc    Update product, optionally add new images or remove existing ones
// @access  Private (Admin only)
router.put('/:id', verifyAdmin, upload.array('images', 8), async (req, res) => {
  try {
    const { title, price, category, sizes, description, stock, featured, removePublicIds } = req.body;

    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }

    // Update basic fields
    if (title) product.title = title;
    if (price) product.price = parseFloat(price);
    if (category) product.category = category;
    if (description) product.description = description;
    if (stock !== undefined) {
      product.stock = parseInt(stock);
      product.inStock = parseInt(stock) > 0;
    }
    if (featured !== undefined) {
      product.featured = featured === 'true' || featured === true;
    }

    // Update sizes if provided
    if (sizes) {
      let sizesArray;
      try {
        sizesArray = typeof sizes === 'string' ? JSON.parse(sizes) : sizes;
        if (Array.isArray(sizesArray)) {
          product.sizes = sizesArray;
        }
      } catch (error) {
        return res.status(400).json({ 
          message: 'Invalid sizes format. Expected JSON array.' 
        });
      }
    }

    // Remove specified images from Cloudinary and database
    if (removePublicIds) {
      let idsToRemove;
      try {
        idsToRemove = typeof removePublicIds === 'string' ? JSON.parse(removePublicIds) : removePublicIds;
        
        if (Array.isArray(idsToRemove) && idsToRemove.length > 0) {
          // Delete from Cloudinary
          const deletePromises = idsToRemove.map(publicId => 
            cloudinary.uploader.destroy(publicId)
          );
          await Promise.all(deletePromises);

          // Remove from product images array
          product.images = product.images.filter(img => 
            !idsToRemove.includes(img.public_id)
          );
        }
      } catch (error) {
        console.error('Error removing images:', error);
      }
    }

    // Add new images if provided
    if (req.files && req.files.length > 0) {
      const imageUploads = req.files.map(file => 
        uploadToCloudinary(file.buffer, 'funkyfox_products')
      );

      const uploadedImages = await Promise.all(imageUploads);
      
      // Add new images to existing array
      product.images.push(...uploadedImages);
    }

    // Ensure at least one image remains
    if (product.images.length === 0) {
      return res.status(400).json({ 
        message: 'Product must have at least one image' 
      });
    }

    await product.save();

    res.json({
      message: 'Product updated successfully!',
      product
    });

  } catch (error) {
    console.error('Update product error:', error);
    
    if (error.name === 'CastError') {
      return res.status(400).json({ message: 'Invalid product ID' });
    }
    
    res.status(500).json({ 
      message: 'Server error while updating product',
      error: error.message 
    });
  }
});

module.exports = router;