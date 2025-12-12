import React from "react";
import "../styles/footer.css";

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-content">
        <div className="footer-brand">
          <h3>FUNKY FOX</h3>
          <p>Premium Men's Fashion Store</p>
        </div>
        <div className="footer-links">
          <div className="footer-section">
            <h4>Men's Shop</h4>
            <a href="/collection">All Products</a>
            <a href="/">T-Shirts</a>
            <a href="/">Shirts</a>
            <a href="/">Hoodies</a>
            <a href="/">Jeans</a>
          </div>
          <div className="footer-section">
            <h4>Support</h4>
            <a href="/">Contact Us</a>
            <a href="/">Size Guide</a>
            <a href="/">Returns</a>
            <a href="/">FAQ</a>
          </div>
          <div className="footer-section">
            <h4>Follow Us</h4>
            <a href="/">Instagram</a>
            <a href="/">Facebook</a>
            <a href="/">Twitter</a>
            <a href="/">YouTube</a>
          </div>
        </div>
      </div>
      <div className="footer-bottom">
        <p>&copy; 2025 FUNKY FOX. All rights reserved. | Premium Men's Fashion Store</p>
      </div>
    </footer>
  );
}
