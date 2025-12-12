// Cart utility functions for merge operations

/**
 * Normalize cart items to ensure consistent structure
 * @param {Array} cartItems - Raw cart items
 * @returns {Array} - Normalized cart items
 */
export const normalizeCartItems = (cartItems) => {
  if (!Array.isArray(cartItems)) return [];
  
  return cartItems.map(item => ({
    productId: item.productId,
    title: item.title || 'Unknown Product',
    price: parseFloat(item.price) || 0,
    size: item.size || '',
    qty: Math.max(1, Math.min(99, parseInt(item.qty) || 1)),
    image: item.image || '',
    addedAt: item.addedAt || new Date().toISOString()
  }));
};

/**
 * Merge guest cart with server cart using different strategies
 * @param {Array} guestCart - Guest cart items
 * @param {Array} serverCart - Server cart items
 * @param {string} strategy - 'merge', 'replace', or 'client'
 * @returns {Object} - { mergedCart, diff }
 */
export const mergeCarts = (guestCart, serverCart, strategy = 'merge') => {
  const MAX_QTY_PER_ITEM = 99;
  const normalizedGuestCart = normalizeCartItems(guestCart);
  const normalizedServerCart = normalizeCartItems(serverCart);
  
  let mergedCart = [];
  let diff = {
    added: [],
    updated: [],
    skipped: [],
    totalItems: 0
  };

  if (strategy === 'replace' || strategy === 'client') {
    // Replace server cart with guest cart
    mergedCart = normalizedGuestCart;
    diff.added = [...normalizedGuestCart];
  } else if (strategy === 'merge') {
    // Start with server cart
    mergedCart = [...normalizedServerCart];
    
    // Merge guest items
    for (const guestItem of normalizedGuestCart) {
      const existingIndex = mergedCart.findIndex(
        serverItem => 
          serverItem.productId === guestItem.productId && 
          serverItem.size === guestItem.size
      );

      if (existingIndex >= 0) {
        // Item exists, sum quantities
        const oldQty = mergedCart[existingIndex].qty;
        const newQty = Math.min(oldQty + guestItem.qty, MAX_QTY_PER_ITEM);
        
        mergedCart[existingIndex] = {
          ...mergedCart[existingIndex],
          qty: newQty,
          // Keep most recent price and title from guest cart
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
        mergedCart.push(guestItem);
        diff.added.push(guestItem);
      }
    }
  }

  diff.totalItems = diff.added.length + diff.updated.length;
  
  return { mergedCart, diff };
};

/**
 * Calculate cart totals
 * @param {Array} cartItems - Cart items
 * @returns {Object} - { itemCount, totalQty, subtotal }
 */
export const calculateCartTotals = (cartItems) => {
  if (!Array.isArray(cartItems)) {
    return { itemCount: 0, totalQty: 0, subtotal: 0 };
  }

  return cartItems.reduce(
    (totals, item) => ({
      itemCount: totals.itemCount + 1,
      totalQty: totals.totalQty + (item.qty || 0),
      subtotal: totals.subtotal + ((item.price || 0) * (item.qty || 0))
    }),
    { itemCount: 0, totalQty: 0, subtotal: 0 }
  );
};

/**
 * Compare two cart arrays and find differences
 * @param {Array} cart1 - First cart
 * @param {Array} cart2 - Second cart
 * @returns {Object} - Comparison result
 */
export const compareCartStates = (cart1, cart2) => {
  const totals1 = calculateCartTotals(cart1);
  const totals2 = calculateCartTotals(cart2);
  
  return {
    cart1: {
      items: cart1,
      ...totals1
    },
    cart2: {
      items: cart2,
      ...totals2
    },
    hasDifferences: totals1.itemCount !== totals2.itemCount || 
                   totals1.totalQty !== totals2.totalQty ||
                   totals1.subtotal !== totals2.subtotal
  };
};

/**
 * Validate cart items before sending to server
 * @param {Array} cartItems - Cart items to validate
 * @returns {Object} - { valid, invalid, errors }
 */
export const validateCartItems = (cartItems) => {
  const valid = [];
  const invalid = [];
  const errors = [];

  if (!Array.isArray(cartItems)) {
    return { valid: [], invalid: [], errors: ['Cart must be an array'] };
  }

  for (const item of cartItems) {
    const itemErrors = [];
    
    if (!item.productId) itemErrors.push('Product ID is required');
    if (!item.size) itemErrors.push('Size is required');
    if (!item.qty || item.qty < 1) itemErrors.push('Quantity must be at least 1');
    if (!item.price || item.price < 0) itemErrors.push('Price must be greater than 0');
    if (!item.title) itemErrors.push('Product title is required');

    if (itemErrors.length === 0) {
      valid.push(normalizeCartItems([item])[0]);
    } else {
      invalid.push({ item, errors: itemErrors });
      errors.push(...itemErrors);
    }
  }

  return { valid, invalid, errors };
};

/**
 * Format cart items for display
 * @param {Array} cartItems - Raw cart items
 * @returns {Array} - Formatted cart items
 */
export const formatCartForDisplay = (cartItems) => {
  return normalizeCartItems(cartItems).map(item => ({
    ...item,
    formattedPrice: new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR'
    }).format(item.price),
    totalPrice: item.price * item.qty,
    formattedTotalPrice: new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR'
    }).format(item.price * item.qty)
  }));
};