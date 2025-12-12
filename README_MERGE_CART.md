# Merge Cart After Login Feature

This document outlines the implementation of the **Merge Cart After Login** feature for the FUNKY FOX e-commerce application.

## Overview

The merge cart feature allows customers to:
- Add items to cart before logging in (guest cart stored in localStorage)
- Login or register while preserving their cart items
- Choose how to merge guest cart with server-side cart
- Automatically sync cart across sessions

## Architecture

### Backend Components

1. **Customer Model Enhancement** (`backend/models/Customer.js`)
   - Added `cart` array field to store cart items server-side
   - Added `setCart()` and `mergeCart()` helper methods
   - Enforces cart limits (200 items max, 99 qty per item max)

2. **Cart Routes** (`backend/routes/cartRoutes.js`)
   - `GET /customer/cart` - Fetch server cart
   - `POST /customer/cart` - Replace server cart
   - `POST /customer/cart/merge` - Merge guest and server carts
   - `DELETE /customer/cart` - Clear server cart

3. **Server Integration** (`backend/server.js`)
   - Mounted cart routes at `/api/customer/cart`

### Frontend Components

1. **Cart Utilities** (`src/utils/cartUtils.js`)
   - `normalizeCartItems()` - Standardize cart item structure
   - `mergeCarts()` - Client-side merge logic
   - `calculateCartTotals()` - Cart summary calculations
   - `validateCartItems()` - Item validation

2. **Cart Merge Modal** (`src/components/CartMergeModal.jsx`)
   - Interactive merge strategy selection
   - Side-by-side cart comparison
   - Preview of merge results

3. **Auth Context Enhancement** (`src/context/AuthContext.jsx`)
   - Added cart merge functionality
   - Automatic merge trigger on login/register
   - Server cart API methods

4. **Toast Notifications** (`src/context/ToastContext.jsx`)
   - Global notification system
   - Success/error feedback

## Merge Strategies

### 1. Merge (Default)
- Combines items from both carts
- Sums quantities for identical items (same productId + size)
- Keeps most recent price/title from guest cart
- Preserves all unique items

### 2. Replace/Client
- Overwrites server cart with guest cart
- Useful when local cart is more up-to-date

## Usage Flow

### Automatic Merge (Login/Register)
1. User logs in or registers with items in guest cart
2. System fetches server cart automatically
3. If server cart is empty → saves guest cart directly
4. If both have items → shows merge modal
5. User selects merge strategy
6. Cart is merged and synced

### Manual Merge (Profile/Cart Page)
Users can trigger manual merge from:
- Cart page "Sync with saved cart" button
- Profile page cart management section

## API Endpoints

### Get Server Cart
```
GET /api/customer/cart
Authorization: Bearer <token>

Response:
{
  "success": true,
  "cart": [...],
  "itemCount": 5,
  "totalItems": 12
}
```

### Merge Carts
```
POST /api/customer/cart/merge
Authorization: Bearer <token>
Content-Type: application/json

Body:
{
  "cart": [...],
  "strategy": "merge|replace|client"
}

Response:
{
  "success": true,
  "cart": [...],
  "serverCartBefore": [...],
  "diff": {
    "added": [...],
    "updated": [...],
    "skipped": [...],
    "totalItems": 3
  }
}
```

## Integration Points

### CartContext Integration
```javascript
// Global function for auth to update cart
window.updateCartFromAuth = (newCart) => {
  setCart(newCart);
};
```

### Toast Notifications
```javascript
// Global function for success/error messages
window.showToast = (message, type = 'success') => {
  // Shows toast notification
};
```

## Security & Validation

### Server-side
- Cart size limit: 200 items maximum
- Quantity limits: 1-99 per item
- Input sanitization and validation
- Authentication required for all cart routes

### Client-side
- Item structure validation
- Graceful error handling
- Fallback to local cart on server errors

## Testing

### Test Scenarios

1. **Empty Server Cart**
   - Guest adds items → logs in → items saved to server

2. **Identical Items**
   - Guest cart: Item A (qty 2)
   - Server cart: Item A (qty 1)
   - Merge result: Item A (qty 3)

3. **Different Sizes**
   - Guest cart: Item A size M (qty 2)
   - Server cart: Item A size L (qty 1)
   - Merge result: Both items preserved

4. **Strategy Testing**
   - Test all three merge strategies
   - Verify correct cart state after merge

### cURL Examples

```bash
# Get server cart
curl -X GET "http://localhost:5000/api/customer/cart" \
  -H "Authorization: Bearer <token>"

# Merge carts
curl -X POST "http://localhost:5000/api/customer/cart/merge" \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "cart": [
      {
        "productId": "609c1f5e8f8e6f001f1b6789",
        "title": "T-Shirt",
        "price": 29.99,
        "size": "M",
        "qty": 2,
        "image": "/images/tshirt.jpg"
      }
    ],
    "strategy": "merge"
  }'
```

## Error Handling

### Common Error Cases
- Network failures → Keep local cart, show error
- Invalid cart data → Skip invalid items, log warnings
- Server errors → Fallback to local cart
- Authentication failures → Redirect to login

### User Experience
- Non-blocking errors (cart still functions)
- Clear error messages
- Graceful degradation to local cart

## Performance Considerations

### Optimization
- Lazy loading of merge modal
- Debounced cart updates
- Efficient array operations
- Minimal re-renders

### Monitoring
- Cart merge success/failure rates
- Average merge operation time
- User strategy preferences

## Configuration

### Environment Variables
```
# Default cart limits (optional)
MAX_CART_ITEMS=200
MAX_QTY_PER_ITEM=99
```

### Feature Flags
```javascript
// Enable/disable auto-merge
const AUTO_MERGE_ON_LOGIN = true;

// Show merge modal timeout
const MERGE_MODAL_DELAY = 500;
```

## Future Enhancements

1. **Inventory Validation**
   - Check product availability during merge
   - Remove out-of-stock items

2. **Price Synchronization**
   - Update cart with current product prices
   - Show price change notifications

3. **Merge History**
   - Track merge operations
   - Provide undo functionality

4. **Advanced Conflict Resolution**
   - Custom merge rules per product type
   - Promotion/discount preservation

## Troubleshooting

### Common Issues

1. **Modal Not Showing**
   - Check `cartMergeState.showModal` in AuthContext
   - Verify ToastProvider is properly wrapped

2. **Cart Not Syncing**
   - Check `window.updateCartFromAuth` function
   - Verify localStorage permissions

3. **Merge Failures**
   - Check network connectivity
   - Verify authentication token validity
   - Review cart item structure

### Debug Tools
- Browser localStorage inspector
- Network tab for API calls
- React DevTools for context state

---

## Quick Setup Checklist

✅ Backend cart routes mounted
✅ Customer model updated with cart fields
✅ Frontend AuthContext enhanced
✅ CartMergeModal component created
✅ ToastProvider added to app
✅ Cart utilities implemented
✅ Global functions exposed (updateCartFromAuth, showToast)

The merge cart feature is now ready for testing and deployment!