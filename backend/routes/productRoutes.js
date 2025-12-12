const express = require('express');
const multer = require('multer');
const jwt = require('jsonwebtoken');
const Product = require('../models/Product');

const router = express.Router();

// JWT Secret
const JWT_SECRET = process.env.JWT_SECRET || 'supersecretkey123';

// In-memory product storage (fallback when DB is not available)
let products = [
  {
    _id: '1',
    title: 'Classic T-Shirt',
    description: 'Comfortable cotton t-shirt',
    price: 599,
    category: 'tops',
    sizes: ['S', 'M', 'L', 'XL'],
    colors: ['White', 'Black', 'Navy'],
    images: [{ url: 'https://via.placeholder.com/400', public_id: 'placeholder1' }],
    inStock: true,
    createdAt: new Date(),
    updatedAt: new Date()
  },
  {
    _id: '2',
    title: 'Denim Jeans',
    description: 'Classic fit denim jeans',
    price: 1299,
    category: 'bottoms',
    sizes: ['28', '30', '32', '34', '36'],
    colors: ['Blue', 'Black'],
    images: [{ url: 'https://via.placeholder.com/400', public_id: 'placeholder2' }],
    inStock: true,
    createdAt: new Date(),
    updatedAt: new Date()
  },
  {
    _id: '3',
    title: 'Cotton Hoodie',
    description: 'Warm and cozy cotton hoodie',
    price: 899,
    category: 'tops',
    sizes: ['S', 'M', 'L', 'XL'],
    colors: ['Gray', 'Black', 'Navy'],
    images: [{ url: 'https://via.placeholder.com/400', public_id: 'placeholder3' }],
    inStock: true,
    createdAt: new Date(),
    updatedAt: new Date()
  }
];

// Middleware to verify admin JWT token
const verifyAdmin = (req, res, next) => {
  const token = req.header('Authorization')?.replace('Bearer ', '');
  
  if (!token) {
    return res.status(401).json({ success: false, message: 'Access denied. No token provided.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.admin = decoded;
    next();
  } catch (error) {
    res.status(401).json({ success: false, message: 'Invalid token.' });
  }
};

// Configure multer for memory storage
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB per file
    files: 8 // Maximum 8 files
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'), false);
    }
  }
});

// @route   GET /products
// @desc    Get all products with filtering and pagination
// @access  Public
router.get('/', async (req, res) => {
  try {
    const { category, search, page = 1, limit = 12, sort } = req.query;
    
    // Build query object
    let query = {};
    
    // Filter by category
    if (category && category !== 'all') {
      query.category = new RegExp(category, 'i');
    }

    // Filter by search term
    if (search) {
      query.$or = [
        { name: new RegExp(search, 'i') },
        { description: new RegExp(search, 'i') },
        { category: new RegExp(search, 'i') }
      ];
    }

    // Sort options
    let sortOption = {};
    if (sort) {
      switch (sort) {
        case 'price_low':
          sortOption = { price: 1 };
          break;
        case 'price_high':
          sortOption = { price: -1 };
          break;
        case 'name_asc':
          sortOption = { name: 1 };
          break;
        case 'name_desc':
          sortOption = { name: -1 };
          break;
        case 'newest':
          sortOption = { createdAt: -1 };
          break;
        default:
          sortOption = { createdAt: -1 };
      }
    } else {
      sortOption = { createdAt: -1 };
    }

    // Get total count
    const totalProducts = await Product.countDocuments(query);
    
    // Pagination
    const startIndex = (page - 1) * limit;
    const products = await Product.find(query)
      .sort(sortOption)
      .limit(limit * 1)
      .skip(startIndex);

    // Calculate pagination
    const totalPages = Math.ceil(totalProducts / limit);
    const hasNext = page < totalPages;
    const hasPrev = page > 1;

    res.json({
      success: true,
      products,
      pagination: {
        totalProducts,
        totalPages,
        currentPage: parseInt(page),
        hasNext,
        hasPrev,
        limit: parseInt(limit)
      }
    });

  } catch (error) {
    console.error('Get products error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching products',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @route   GET /products/:id
// @desc    Get single product by ID
// @access  Public
router.get('/:id', async (req, res) => {
  try {
    const productId = req.params.id;
    const product = await Product.findById(productId);

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    res.json({
      success: true,
      product
    });

  } catch (error) {
    console.error('Get product error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching product',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// @route   POST /products
// @desc    Create new product (Admin only)
// @access  Private (Admin)
router.post('/', verifyAdmin, upload.array('images', 8), async (req, res) => {
  try {
    const { title, description, price, category, sizes, colors } = req.body;

    // Validation
    if (!title || !description || !price || !category) {
      return res.status(400).json({
        success: false,
        message: 'Please provide all required fields'
      });
    }

    // Parse sizes and colors if they are strings
    let parsedSizes = sizes;
    let parsedColors = colors;
    
    if (typeof sizes === 'string') {
      parsedSizes = JSON.parse(sizes);
    }
    
    if (typeof colors === 'string') {
      parsedColors = JSON.parse(colors);
    }

    // Handle images (placeholder for now since Cloudinary might not be configured)
    let imageUrls = [];
    if (req.files && req.files.length > 0) {
      // For now, use placeholder images
      imageUrls = req.files.map((file, index) => ({
        url: `https://via.placeholder.com/400?text=Product+Image+${index + 1}`,
        public_id: `placeholder_${Date.now()}_${index}`
      }));
    } else {
      // Default placeholder image
      imageUrls = [{ url: 'https://via.placeholder.com/400', public_id: 'default_placeholder' }];
    }

    // Create new product
    const newProduct = {
      _id: (products.length + 1).toString(),
      title,
      description,
      price: parseFloat(price),
      category,
      sizes: parsedSizes || [],
      colors: parsedColors || [],
      images: imageUrls,
      inStock: true,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    // Add to products array
    products.push(newProduct);

    res.status(201).json({
      success: true,
      message: 'Product created successfully',
      product: newProduct
    });

  } catch (error) {
    console.error('Create product error:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating product'
    });
  }
});

// @route   PUT /products/:id
// @desc    Update product (Admin only)
// @access  Private (Admin)
router.put('/:id', verifyAdmin, upload.array('images', 8), async (req, res) => {
  try {
    const productId = req.params.id;
    const { title, description, price, category, sizes, colors, removeImages } = req.body;

    const productIndex = products.findIndex(p => p._id === productId);
    if (productIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Parse data
    let parsedSizes = sizes;
    let parsedColors = colors;
    let parsedRemoveImages = removeImages;
    
    if (typeof sizes === 'string') {
      parsedSizes = JSON.parse(sizes);
    }
    if (typeof colors === 'string') {
      parsedColors = JSON.parse(colors);
    }
    if (typeof removeImages === 'string') {
      parsedRemoveImages = JSON.parse(removeImages);
    }

    // Update product
    const updatedProduct = {
      ...products[productIndex],
      title: title || products[productIndex].title,
      description: description || products[productIndex].description,
      price: price ? parseFloat(price) : products[productIndex].price,
      category: category || products[productIndex].category,
      sizes: parsedSizes || products[productIndex].sizes,
      colors: parsedColors || products[productIndex].colors,
      updatedAt: new Date()
    };

    // Handle image updates (placeholder for now)
    if (req.files && req.files.length > 0) {
      const newImages = req.files.map((file, index) => ({
        url: `https://via.placeholder.com/400?text=Updated+Image+${index + 1}`,
        public_id: `updated_${Date.now()}_${index}`
      }));
      updatedProduct.images = [...updatedProduct.images, ...newImages];
    }

    products[productIndex] = updatedProduct;

    res.json({
      success: true,
      message: 'Product updated successfully',
      product: updatedProduct
    });

  } catch (error) {
    console.error('Update product error:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating product'
    });
  }
});

// @route   DELETE /products/:id
// @desc    Delete product (Admin only)
// @access  Private (Admin)
router.delete('/:id', verifyAdmin, async (req, res) => {
  try {
    const productId = req.params.id;
    const productIndex = products.findIndex(p => p._id === productId);

    if (productIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Remove from products array
    products.splice(productIndex, 1);

    res.json({
      success: true,
      message: 'Product deleted successfully'
    });

  } catch (error) {
    console.error('Delete product error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting product'
    });
  }
});

module.exports = router;