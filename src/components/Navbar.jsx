import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import "../styles/navbar.css";

export default function Navbar() {
  const { cart } = useCart();
  const { user, isAuthenticated, logout } = useAuth();
  const [showUserMenu, setShowUserMenu] = useState(false);
  
  const cartCount = cart.reduce((sum, item) => sum + item.qty, 0);

  const handleLogout = async () => {
    await logout();
    setShowUserMenu(false);
  };

  return (
    <nav className="nav">
      <div className="nav-left">
        <Link to="/" className="brand-logo">FUNKY FOX</Link>
      </div>

      <div className="nav-center">
        <Link to="/">Home</Link>
        <Link to="/collection">All Products</Link>
        <Link to="/">T-Shirts</Link>
        <Link to="/">Shirts</Link>
        <Link to="/">Hoodies</Link>
      </div>

      <div className="nav-right">
        <Link to="/cart" className="cart-link">
          <span className="cart-icon">🛒</span>
          Cart {cartCount > 0 && <span className="cart-count">({cartCount})</span>}
        </Link>
        <Link to="/wishlist" className="wishlist-link">
          <span className="wishlist-icon">♡</span>
          Wishlist
        </Link>
        
        {/* User Authentication */}
        {isAuthenticated ? (
          <div className="user-menu">
            <button 
              className="user-button"
              onClick={() => setShowUserMenu(!showUserMenu)}
            >
              <span className="user-icon">👤</span>
              {user?.name?.split(' ')[0]}
            </button>
            
            {showUserMenu && (
              <div className="user-dropdown">
                <Link 
                  to="/orders" 
                  className="dropdown-item"
                  onClick={() => setShowUserMenu(false)}
                >
                  My Orders
                </Link>
                <button 
                  className="dropdown-item logout-button"
                  onClick={handleLogout}
                >
                  Logout
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="auth-links">
            <Link to="/login" className="login-link">Login</Link>
            <Link to="/register" className="register-link">Register</Link>
          </div>
        )}
      </div>
    </nav>
  );
}
