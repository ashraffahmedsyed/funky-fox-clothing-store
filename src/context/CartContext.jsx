import { createContext, useContext, useState, useEffect } from "react";
import axios from "axios";
import { API_BASE_URL } from "../config";

const CartContext = createContext();

export function CartProvider({ children }) {
  const [cart, setCart] = useState([]);
  const [wishlist, setWishlist] = useState([]);

  // Load cart from localStorage on mount
  useEffect(() => {
    const savedCart = localStorage.getItem('funkyFoxCart');
    if (savedCart) {
      try {
        setCart(JSON.parse(savedCart));
      } catch (error) {
        console.error('Error loading cart:', error);
      }
    }
  }, []);

  // Save cart to localStorage whenever cart changes
  useEffect(() => {
    localStorage.setItem('funkyFoxCart', JSON.stringify(cart));
  }, [cart]);

  // Global function for auth context to update cart
  useEffect(() => {
    window.updateCartFromAuth = (newCart) => {
      setCart(newCart);
    };
    
    return () => {
      delete window.updateCartFromAuth;
    };
  }, []);

  // ADD TO CART
  const addToCart = (productId, size, qty = 1, price, title, image) => {
    const existing = cart.find(
      (item) => item.productId === productId && item.size === size
    );

    if (existing) {
      // increase qty if already added
      setCart(
        cart.map((item) =>
          item.productId === productId && item.size === size
            ? { ...item, qty: item.qty + qty }
            : item
        )
      );
    } else {
      // add new item
      const newItem = {
        productId,
        title,
        price: parseFloat(price),
        size,
        qty: parseInt(qty),
        image
      };
      setCart([...cart, newItem]);
    }
  };

  // REMOVE FROM CART
  const removeFromCart = (productId, size) => {
    setCart(cart.filter((item) => 
      !(item.productId === productId && item.size === size)
    ));
  };

  // UPDATE QUANTITY
  const updateQty = (productId, size, newQty) => {
    if (newQty <= 0) {
      removeFromCart(productId, size);
      return;
    }

    setCart(
      cart.map((item) =>
        item.productId === productId && item.size === size
          ? { ...item, qty: parseInt(newQty) }
          : item
      )
    );
  };

  // INCREASE QTY
  const increaseQty = (productId, size) => {
    updateQty(productId, size, cart.find(item => 
      item.productId === productId && item.size === size
    )?.qty + 1 || 1);
  };

  // DECREASE QTY
  const decreaseQty = (productId, size) => {
    const item = cart.find(item => 
      item.productId === productId && item.size === size
    );
    if (item && item.qty > 1) {
      updateQty(productId, size, item.qty - 1);
    } else {
      removeFromCart(productId, size);
    }
  };

  // CLEAR CART
  const clearCart = () => {
    setCart([]);
    localStorage.removeItem('funkyFoxCart');
  };

  // GET CART TOTALS
  const getCartTotals = () => {
    const subtotal = cart.reduce((total, item) => total + (item.price * item.qty), 0);
    const itemCount = cart.reduce((total, item) => total + item.qty, 0);
    const shipping = subtotal >= 999 ? 0 : 99; // Free shipping over ₹999
    const total = subtotal + shipping;

    return { subtotal, itemCount, shipping, total };
  };

  // CREATE ORDER
  const createOrder = async (orderData) => {
    try {
      const { shippingAddress, customerName, customerPhone, customerEmail } = orderData;

      if (!cart || cart.length === 0) {
        throw new Error('Cart is empty');
      }

      // Format items for order
      const items = cart.map(item => ({
        productId: item.productId,
        qty: item.qty,
        size: item.size,
        price: item.price
      }));

      const response = await axios.post(`${API_BASE_URL}/orders/create`, {
        items,
        shippingAddress,
        customerName,
        customerPhone,
        customerEmail
      });

      if (response.data.success) {
        clearCart(); // Clear cart on successful order
        return response.data;
      } else {
        throw new Error(response.data.message || 'Order creation failed');
      }

    } catch (error) {
      console.error('Create order error:', error);
      throw error.response?.data || error;
    }
  };

  // WISHLIST FUNCTIONS (keep existing)
  const addToWishlist = (product) => {
    if (!wishlist.find((w) => w.id === product.id)) {
      setWishlist([...wishlist, product]);
    }
  };

  const removeFromWishlist = (productToRemove) => {
    setWishlist(wishlist.filter((item) => item.id !== productToRemove.id));
  };

  return (
    <CartContext.Provider
      value={{
        cart,
        wishlist,
        addToCart,
        removeFromCart,
        updateQty,
        increaseQty,
        decreaseQty,
        clearCart,
        getCartTotals,
        createOrder,
        addToWishlist,
        removeFromWishlist
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}
