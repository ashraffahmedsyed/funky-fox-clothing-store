import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { API_BASE_URL } from "../config";

export default function AdminProducts() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingProduct, setEditingProduct] = useState(null);

  // Fetch products from API
  const fetchProducts = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/products`);
      setProducts(response.data.products || []);
    } catch (error) {
      console.error("Error fetching products:", error);
      alert("Error fetching products");
    } finally {
      setLoading(false);
    }
  };

  // Delete product
  const deleteProduct = async (productId, productTitle) => {
    if (!confirm(`Are you sure you want to delete "${productTitle}"?`)) {
      return;
    }

    try {
      const token = localStorage.getItem("adminToken");
      await axios.delete(`${API_BASE_URL}/products/${productId}`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      
      // Remove from local state
      setProducts(products.filter(p => p.id !== productId));
      alert("Product deleted successfully!");
    } catch (error) {
      console.error("Delete error:", error);
      alert("Error deleting product");
    }
  };

  // Edit product
  const editProduct = (product) => {
    setEditingProduct(product);
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner"></div>
        <p>Loading products...</p>
      </div>
    );
  }

  return (
    <div>
      <div className="dashboard-stats">
        <div className="stat-card">
          <div className="stat-icon">📦</div>
          <div className="stat-number">{products.length}</div>
          <div className="stat-label">Total Products</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">🛍️</div>
          <div className="stat-number">{products.filter(p => p.featured).length}</div>
          <div className="stat-label">Featured</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">📈</div>
          <div className="stat-number">{products.filter(p => p.inStock).length}</div>
          <div className="stat-label">In Stock</div>
        </div>
      </div>

      <div className="admin-table">
        <div className="table-header">
          <h3>All Products</h3>
          <button className="btn-edit" onClick={() => window.location.href = '/admin/add-product'}>
            + Add New Product
          </button>
        </div>

        {products.length === 0 ? (
          <div style={{padding: '40px', textAlign: 'center', color: '#64748b'}}>
            <p>No products found. Start by adding your first product!</p>
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Image</th>
                <th>Product Name</th>
                <th>Price</th>
                <th>Category</th>
                <th>Sizes</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {products.map((product) => (
                <tr key={product.id}>
                  <td>
                    <img 
                      src={product.images?.[0] || '/placeholder.jpg'} 
                      alt={product.title}
                      className="product-img-small"
                    />
                  </td>
                  <td>
                    <strong>{product.title}</strong>
                    {product.featured && (
                      <span style={{background: '#ff6b35', color: 'white', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', marginLeft: '8px'}}>FEATURED</span>
                    )}
                  </td>
                  <td>₹{product.price}</td>
                  <td style={{textTransform: 'capitalize'}}>{product.category}</td>
                  <td>{product.sizes?.join(', ')}</td>
                  <td>
                    <span style={{
                      background: product.inStock ? '#22c55e' : '#ef4444',
                      color: 'white',
                      padding: '4px 8px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: '600'
                    }}>
                      {product.inStock ? 'In Stock' : 'Out of Stock'}
                    </span>
                  </td>
                  <td>
                    <div className="action-buttons">
                      <Link 
                        to={`/admin/edit-product/${product._id}`}
                        className="btn-edit"
                        style={{ marginRight: '0.5rem', textDecoration: 'none' }}
                      >
                        Edit
                      </Link>
                      <button 
                        className="btn-delete"
                        onClick={() => deleteProduct(product.id, product.title)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {editingProduct && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.8)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 2000
        }}>
          <div style={{
            background: 'white',
            padding: '40px',
            borderRadius: '12px',
            width: '90%',
            maxWidth: '500px',
            maxHeight: '90vh',
            overflow: 'auto'
          }}>
            <h3>Edit Product</h3>
            <p>Edit functionality will be implemented soon!</p>
            <p><strong>Product:</strong> {editingProduct.title}</p>
            <button 
              onClick={() => setEditingProduct(null)}
              style={{
                marginTop: '20px',
                background: '#6b7280',
                color: 'white',
                padding: '10px 20px',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer'
              }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
