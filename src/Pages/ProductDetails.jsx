import { useParams } from "react-router-dom";
import { useState, useEffect } from "react";
import { useCart } from "../context/CartContext";
import "../styles/productDetails.css";

export default function ProductDetails() {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedSize, setSelectedSize] = useState("");
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);

  const { addToCart, addToWishlist } = useCart();

  useEffect(() => {
    fetchProduct();
  }, [id]);

  const fetchProduct = async () => {
    try {
      // Replace with your API endpoint
      const response = await fetch(`/api/products/${id}`);
      if (response.ok) {
        const productData = await response.json();
        setProduct(productData);
      } else {
        console.error('Product not found');
      }
    } catch (error) {
      console.error('Error fetching product:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div className="loading">Loading...</div>;
  if (!product) return <h2>Product Not Found</h2>;

  const handleAddCart = () => {
    if (product.sizes && product.sizes.length > 0 && !selectedSize) {
      alert("Please select a size!");
      return;
    }
    addToCart(product, selectedSize);
    alert("Added to Cart!");
  };

  const handleWishlist = () => {
    addToWishlist(product);
    alert("Added to Wishlist!");
  };

  const productImages = product.images || [];
  const currentImage = productImages.length > 0 
    ? productImages[selectedImageIndex].url 
    : '/placeholder-image.jpg';

  return (
    <div className="product-details">
      <div className="product-left">
        <div className="product-images">
          {/* Main Image */}
          <div className="main-image">
            <img 
              src={currentImage} 
              alt={product.name}
              onError={(e) => {
                e.target.src = '/placeholder-image.jpg';
              }}
            />
          </div>
          
          {/* Image Thumbnails */}
          {productImages.length > 1 && (
            <div className="image-thumbnails">
              {productImages.map((image, index) => (
                <img
                  key={index}
                  src={image.url}
                  alt={`${product.name} ${index + 1}`}
                  className={`thumbnail ${selectedImageIndex === index ? 'active' : ''}`}
                  onClick={() => setSelectedImageIndex(index)}
                  onError={(e) => {
                    e.target.src = '/placeholder-image.jpg';
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="product-right">
        <h1>{product.name}</h1>
        <p className="brand">FUNKY FOX</p>
        {product.category && <p className="category">{product.category}</p>}
        {product.subcategory && <p className="subcategory">{product.subcategory}</p>}
        <h2>₹{product.price}</h2>

        {product.sizes && product.sizes.length > 0 && (
          <div className="sizes">
            <h4>Select Size:</h4>
            <div className="size-options">
              {product.sizes.map((size) => (
                <button
                  key={size}
                  className={`size-btn ${
                    selectedSize === size ? "active-size" : ""
                  }`}
                  onClick={() => setSelectedSize(size)}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>
        )}

        <button className="add-cart-btn" onClick={handleAddCart}>
          Add to Cart
        </button>

        <button className="wishlist-btn" onClick={handleWishlist}>
          ♡ Add to Wishlist
        </button>

        <div className="description">
          <h4>Description:</h4>
          <p>{product.description}</p>
        </div>

        {product.bestseller && (
          <div className="bestseller-badge">
            ⭐ Bestseller
          </div>
        )}
      </div>
    </div>
  );
}
