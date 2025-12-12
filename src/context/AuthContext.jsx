import React, { createContext, useContext, useState, useEffect } from 'react';

const AuthContext = createContext(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [accessToken, setAccessToken] = useState(null);
  const [refreshToken, setRefreshToken] = useState(null);
  const [cartMergeState, setCartMergeState] = useState({
    showModal: false,
    guestCart: [],
    serverCart: [],
    mergedCart: [],
    onConfirm: null,
    onCancel: null
  });

  // API base URL
  const API_URL = 'http://localhost:5000/api';

  // Initialize auth state from localStorage
  useEffect(() => {
    initializeAuth();
  }, []);

  const initializeAuth = async () => {
    try {
      const storedAccessToken = localStorage.getItem('accessToken');
      const storedRefreshToken = localStorage.getItem('refreshToken');
      const storedUser = localStorage.getItem('user');

      if (storedAccessToken && storedUser) {
        setAccessToken(storedAccessToken);
        setRefreshToken(storedRefreshToken);
        setUser(JSON.parse(storedUser));

        // Verify token is still valid
        const isValid = await verifyToken(storedAccessToken);
        if (!isValid && storedRefreshToken) {
          // Try to refresh token
          const refreshed = await refreshAccessToken(storedRefreshToken);
          if (!refreshed) {
            logout();
          }
        }
      }
    } catch (error) {
      console.error('Auth initialization error:', error);
      logout();
    } finally {
      setIsLoading(false);
    }
  };

  const verifyToken = async (token) => {
    try {
      const response = await fetch(`${API_URL}/auth/me`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setUser(data.user);
          localStorage.setItem('user', JSON.stringify(data.user));
          return true;
        }
      }
      return false;
    } catch (error) {
      console.error('Token verification error:', error);
      return false;
    }
  };

  const refreshAccessToken = async (refreshTokenValue) => {
    try {
      const response = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          refreshToken: refreshTokenValue
        })
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          const newAccessToken = data.accessToken;
          const newRefreshToken = data.refreshToken;
          const userData = data.user;

          setAccessToken(newAccessToken);
          setRefreshToken(newRefreshToken);
          setUser(userData);

          localStorage.setItem('accessToken', newAccessToken);
          localStorage.setItem('refreshToken', newRefreshToken);
          localStorage.setItem('user', JSON.stringify(userData));

          return true;
        }
      }
      return false;
    } catch (error) {
      console.error('Token refresh error:', error);
      return false;
    }
  };

  const loginUser = async (email, password, rememberMe = false) => {
    try {
      setIsLoading(true);
      
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          email,
          password,
          rememberMe
        })
      });

      const data = await response.json();

      if (response.ok && data.success) {
        const newAccessToken = data.accessToken;
        const newRefreshToken = data.refreshToken;
        const userData = data.user;

        setAccessToken(newAccessToken);
        setRefreshToken(newRefreshToken);
        setUser(userData);

        localStorage.setItem('accessToken', newAccessToken);
        localStorage.setItem('refreshToken', newRefreshToken);
        localStorage.setItem('user', JSON.stringify(userData));

        return { success: true, message: data.message, user: userData };
      } else {
        return { 
          success: false, 
          message: data.message || 'Login failed',
          errors: data.errors 
        };
      }
    } catch (error) {
      console.error('Login error:', error);
      return { 
        success: false, 
        message: 'Network error. Please try again.' 
      };
    } finally {
      setIsLoading(false);
    }
  };

  const registerUser = async (userData) => {
    try {
      setIsLoading(true);
      
      const response = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(userData)
      });

      const data = await response.json();

      if (response.ok && data.success) {
        const newAccessToken = data.accessToken;
        const newRefreshToken = data.refreshToken;
        const newUser = data.user;

        setAccessToken(newAccessToken);
        setRefreshToken(newRefreshToken);
        setUser(newUser);

        localStorage.setItem('accessToken', newAccessToken);
        localStorage.setItem('refreshToken', newRefreshToken);
        localStorage.setItem('user', JSON.stringify(newUser));

        return { 
          success: true, 
          message: data.message,
          emailVerificationSent: data.emailVerificationSent,
          user: newUser
        };
      } else {
        return { 
          success: false, 
          message: data.message || 'Registration failed',
          errors: data.errors 
        };
      }
    } catch (error) {
      console.error('Registration error:', error);
      return { 
        success: false, 
        message: 'Network error. Please try again.' 
      };
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    try {
      // Call logout endpoint to invalidate refresh token
      if (refreshToken) {
        await fetch(`${API_URL}/auth/logout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            refreshToken: refreshToken
          })
        });
      }
    } catch (error) {
      console.error('Logout API error:', error);
      // Continue with local logout even if API call fails
    } finally {
      // Clear local state
      setAccessToken(null);
      setRefreshToken(null);
      setUser(null);

      // Clear localStorage
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      localStorage.removeItem('user');
    }
  };

  // Authenticated fetch wrapper
  const authenticatedFetch = async (url, options = {}) => {
    let token = accessToken;

    // If no access token or it's about to expire, try to refresh
    if (!token && refreshToken) {
      const refreshed = await refreshAccessToken(refreshToken);
      if (refreshed) {
        token = accessToken;
      } else {
        logout();
        throw new Error('Authentication required');
      }
    }

    // Add authorization header
    const authOptions = {
      ...options,
      headers: {
        ...options.headers,
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    };

    try {
      const response = await fetch(url, authOptions);

      // If unauthorized, try to refresh token once
      if (response.status === 401 && refreshToken) {
        const refreshed = await refreshAccessToken(refreshToken);
        if (refreshed) {
          // Retry with new token
          const retryOptions = {
            ...authOptions,
            headers: {
              ...authOptions.headers,
              'Authorization': `Bearer ${accessToken}`
            }
          };
          return fetch(url, retryOptions);
        } else {
          logout();
          throw new Error('Session expired');
        }
      }

      return response;
    } catch (error) {
      console.error('Authenticated fetch error:', error);
      throw error;
    }
  };

  // Cart merge functionality
  const getServerCart = async () => {
    if (!accessToken) return { success: false, cart: [] };
    
    try {
      const response = await authenticatedFetch(`${API_URL}/customer/cart`);
      const data = await response.json();
      
      if (response.ok && data.success) {
        return { success: true, cart: data.cart || [] };
      }
      return { success: false, cart: [] };
    } catch (error) {
      console.error('Error fetching server cart:', error);
      return { success: false, cart: [] };
    }
  };

  const mergeCart = async (guestCart, strategy = 'merge') => {
    if (!accessToken) return { success: false, message: 'Not authenticated' };
    
    try {
      const response = await authenticatedFetch(`${API_URL}/customer/cart/merge`, {
        method: 'POST',
        body: JSON.stringify({ cart: guestCart, strategy })
      });
      
      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error merging cart:', error);
      return { success: false, message: 'Failed to merge cart' };
    }
  };

  const saveCart = async (cart) => {
    if (!accessToken) return { success: false };
    
    try {
      const response = await authenticatedFetch(`${API_URL}/customer/cart`, {
        method: 'POST',
        body: JSON.stringify({ cart })
      });
      
      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error saving cart:', error);
      return { success: false };
    }
  };

  const handleCartMergeAfterLogin = async () => {
    try {
      // Get guest cart from localStorage
      const guestCartData = localStorage.getItem('funkyFoxCart');
      const guestCart = guestCartData ? JSON.parse(guestCartData) : [];
      
      if (guestCart.length === 0) return; // No guest cart to merge
      
      // Get server cart
      const serverResult = await getServerCart();
      const serverCart = serverResult.cart || [];
      
      if (serverCart.length === 0) {
        // No server cart, just save guest cart
        await saveCart(guestCart);
        return;
      }
      
      // Both carts have items, show merge modal
      const { mergeCarts } = await import('../utils/cartUtils');
      const { mergedCart } = mergeCarts(guestCart, serverCart, 'merge');
      
      setCartMergeState({
        showModal: true,
        guestCart,
        serverCart,
        mergedCart,
        onConfirm: async (strategy) => {
          const result = await mergeCart(guestCart, strategy);
          if (result.success) {
            // Update local cart context if available
            if (window.updateCartFromAuth) {
              window.updateCartFromAuth(result.cart);
            }
            
            // Show success message
            if (window.showToast) {
              const addedItems = result.diff?.totalItems || 0;
              window.showToast(`Cart merged successfully! ${addedItems} items added.`);
            }
          }
          
          setCartMergeState(prev => ({ ...prev, showModal: false }));
        },
        onCancel: () => {
          setCartMergeState(prev => ({ ...prev, showModal: false }));
        }
      });
    } catch (error) {
      console.error('Error handling cart merge:', error);
    }
  };

  const value = {
    user,
    accessToken,
    isLoading,
    isAuthenticated: !!user,
    login: async (email, password, rememberMe = false) => {
      const result = await loginUser(email, password, rememberMe);
      if (result.success) {
        // Trigger cart merge after successful login
        setTimeout(handleCartMergeAfterLogin, 500);
      }
      return result;
    },
    register: async (userData) => {
      const result = await registerUser(userData);
      if (result.success) {
        // Trigger cart merge after successful registration
        setTimeout(handleCartMergeAfterLogin, 500);
      }
      return result;
    },
    logout,
    authenticatedFetch,
    refreshAccessToken: () => refreshAccessToken(refreshToken),
    // Cart merge functions
    getServerCart,
    mergeCart,
    saveCart,
    handleCartMergeAfterLogin,
    cartMergeState
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export default AuthProvider;