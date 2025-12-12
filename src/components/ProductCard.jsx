import React from "react";
import { Link } from "react-router-dom";
import "../styles/productCard.css";

export default function ProductCard({ product }) {
  const productName = product.name || product.title;
  const productImage = product.images && product.images.length > 0 
    ? product.images[0].url 
    : product.image || '/placeholder-image.jpg';
  
  return (
    <Link to={`/product/${product._id || product.id}`} className="product-card">
      <div className="product-image-container">
        <img 
          src={productImage} 
          alt={productName} 
          className="product-img"
          onError={(e) => {
            e.target.src = '/placeholder-image.jpg';
          }}
        />
        {product.bestseller && <span className="product-badge">Bestseller</span>}
      </div>
      <div className="product-info">
        <p className="product-name">{productName}</p>
        <p className="product-price">₹{product.price}</p>
        {product.sizes && product.sizes.length > 0 && (
          <p className="product-sizes">Sizes: {product.sizes.join(', ')}</p>
        )}
      </div>
    </Link>
  );
}
