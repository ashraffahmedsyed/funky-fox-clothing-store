const express = require('express');
const Customer = require('../models/Customer');
const Product = require('../models/Product');
const { customerAuth } = require('../middleware/customerAuth');

const router = express.Router();

// GET /customer/cart - Get current server-side cart
router.get('/', customerAuth, async (req, res) => {
  try {
    const customer = await Customer.findById(req.customer.id).populate('cart.productId', 'title price images');
    
    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found'
      });
    }

    // Format cart items for frontend
    const formattedCart = customer.cart.map(item => ({
      productId: item.productId._id.toString(),
      title: item.title || item.productId.title,
      price: item.price || item.productId.price,
      size: item.size,
      qty: item.qty,
      image: item.image || (item.productId.images && item.productId.images[0]),
      addedAt: item.addedAt
    }));

    res.json({
      success: true,
      cart: formattedCart,
      itemCount: formattedCart.length,
      totalItems: formattedCart.reduce((sum, item) => sum + item.qty, 0)
    });
  } catch (error) {
    console.error('Get cart error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch cart',
      error: error.message
    });
  }
});

// POST /customer/cart - Replace server cart with provided cart
router.post('/', customerAuth, async (req, res) => {
  try {
    const { cart } = req.body;
    const MAX_CART_ITEMS = 200;

    if (!Array.isArray(cart)) {
      return res.status(400).json({
        success: false,
        message: 'Cart must be an array'
      });
    }

    if (cart.length > MAX_CART_ITEMS) {
      return res.status(400).json({
        success: false,
        message: `Cart cannot exceed ${MAX_CART_ITEMS} items`
      });
    }

    const customer = await Customer.findById(req.customer.id);
    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found'
      });
    }

    // Validate cart items
    const validatedCart = [];
    for (const item of cart) {
      // Validate required fields
      if (!item.productId || !item.size || !item.qty || !item.price || !item.title) {
        continue; // Skip invalid items
      }

      // Validate qty bounds
      const qty = Math.max(1, Math.min(99, parseInt(item.qty)));

      validatedCart.push({
        productId: item.productId,
        size: item.size,
        qty: qty,
        price: parseFloat(item.price),
        title: item.title,
        image: item.image || '',
        addedAt: new Date()
      });
    }

    await customer.setCart(validatedCart);

    res.json({
      success: true,
      message: 'Cart saved successfully',
      cart: validatedCart,
      itemCount: validatedCart.length
    });
  } catch (error) {
    console.error('Save cart error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to save cart',
      error: error.message
    });
  }
});

// POST /customer/cart/merge - Merge guest cart with server cart
router.post('/merge', customerAuth, async (req, res) => {
  try {
    const { cart: guestCart = [], strategy = 'merge' } = req.body;
    
    // Validate strategy
    const validStrategies = ['merge', 'replace', 'client'];
    if (!validStrategies.includes(strategy)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid strategy. Must be: merge, replace, or client'
      });
    }

    if (!Array.isArray(guestCart)) {
      return res.status(400).json({
        success: false,
        message: 'Guest cart must be an array'
      });
    }

    const customer = await Customer.findById(req.customer.id);
    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found'
      });
    }

    // Store original server cart for response
    const serverCartBefore = [...customer.cart];

    // Validate and sanitize guest cart
    const validatedGuestCart = [];
    for (const item of guestCart) {
      if (!item.productId || !item.size || !item.qty) {
        continue; // Skip invalid items
      }

      // Optional: Validate product exists (can be enabled for stricter validation)
      // const productExists = await Product.findById(item.productId);
      // if (!productExists) continue;

      const qty = Math.max(1, Math.min(99, parseInt(item.qty)));
      
      validatedGuestCart.push({
        productId: item.productId,
        size: item.size,
        qty: qty,
        price: parseFloat(item.price) || 0,
        title: item.title || 'Unknown Product',
        image: item.image || '',
        addedAt: new Date()
      });
    }

    // Perform merge
    const { mergedCart, diff } = customer.mergeCart(validatedGuestCart, strategy);
    
    // Save merged cart
    await customer.save();

    // Format response
    const formattedCart = mergedCart.map(item => ({
      productId: item.productId.toString(),
      title: item.title,
      price: item.price,
      size: item.size,
      qty: item.qty,
      image: item.image,
      addedAt: item.addedAt
    }));

    res.json({
      success: true,
      message: `Cart merged successfully using ${strategy} strategy`,
      cart: formattedCart,
      serverCartBefore: serverCartBefore.map(item => ({
        productId: item.productId.toString(),
        title: item.title,
        price: item.price,
        size: item.size,
        qty: item.qty,
        image: item.image
      })),
      diff: {
        ...diff,
        strategy: strategy
      },
      itemCount: formattedCart.length,
      totalItems: formattedCart.reduce((sum, item) => sum + item.qty, 0)
    });
  } catch (error) {
    console.error('Merge cart error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to merge cart',
      error: error.message
    });
  }
});

// DELETE /customer/cart - Clear entire cart
router.delete('/', customerAuth, async (req, res) => {
  try {
    const customer = await Customer.findById(req.customer.id);
    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found'
      });
    }

    customer.cart = [];
    await customer.save();

    res.json({
      success: true,
      message: 'Cart cleared successfully',
      cart: []
    });
  } catch (error) {
    console.error('Clear cart error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to clear cart',
      error: error.message
    });
  }
});

module.exports = router;