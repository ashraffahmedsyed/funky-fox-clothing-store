import { useState, useEffect } from "react";
import axios from "axios";
import { API_BASE_URL } from "../config";

export default function AdminDashboard() {
  const [stats, setStats] = useState({
    totalProducts: 0,
    featuredProducts: 0,
    inStockProducts: 0,
    categories: 0
  });

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/products`);
      const products = response.data.products || [];
      
      const categories = new Set(products.map(p => p.category)).size;
      
      setStats({
        totalProducts: products.length,
        featuredProducts: products.filter(p => p.featured).length,
        inStockProducts: products.filter(p => p.inStock).length,
        categories
      });
    } catch (error) {
      console.error("Error fetching stats:", error);
    }
  };

  return (
    <div>
      <div className="dashboard-welcome">
        <h2 style={{fontSize: '2.5rem', marginBottom: '10px', color: '#1a1a1a'}}>Welcome to FUNKY FOX Admin! 🎉</h2>
        <p style={{color: '#64748b', fontSize: '16px', marginBottom: '40px'}}>Manage your e-commerce store with style and efficiency</p>
      </div>

      <div className="dashboard-stats">
        <div className="stat-card">
          <div className="stat-icon">📦</div>
          <div className="stat-number">{stats.totalProducts}</div>
          <div className="stat-label">Total Products</div>
        </div>
        
        <div className="stat-card">
          <div className="stat-icon">⭐</div>
          <div className="stat-number">{stats.featuredProducts}</div>
          <div className="stat-label">Featured Products</div>
        </div>
        
        <div className="stat-card">
          <div className="stat-icon">✅</div>
          <div className="stat-number">{stats.inStockProducts}</div>
          <div className="stat-label">In Stock</div>
        </div>
        
        <div className="stat-card">
          <div className="stat-icon">🏷️</div>
          <div className="stat-number">{stats.categories}</div>
          <div className="stat-label">Categories</div>
        </div>
      </div>

      <div className="dashboard-actions">
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: '25px',
          marginTop: '40px'
        }}>
          <div className="action-card" style={{
            background: 'linear-gradient(135deg, #ff6b35 0%, #ff8659 100%)',
            color: 'white',
            padding: '30px',
            borderRadius: '12px',
            textAlign: 'center',
            cursor: 'pointer',
            transition: 'transform 0.3s ease'
          }} onClick={() => window.location.href = '/admin/add-product'}>
            <div style={{fontSize: '48px', marginBottom: '15px'}}>➕</div>
            <h3 style={{marginBottom: '10px'}}>Add New Product</h3>
            <p>Add clothing items to your store</p>
          </div>
          
          <div className="action-card" style={{
            background: 'linear-gradient(135deg, #3b82f6 0%, #60a5fa 100%)',
            color: 'white',
            padding: '30px',
            borderRadius: '12px',
            textAlign: 'center',
            cursor: 'pointer',
            transition: 'transform 0.3s ease'
          }} onClick={() => window.location.href = '/admin/products'}>
            <div style={{fontSize: '48px', marginBottom: '15px'}}>📋</div>
            <h3 style={{marginBottom: '10px'}}>Manage Products</h3>
            <p>View, edit and delete products</p>
          </div>
        </div>
      </div>

      <div className="dashboard-info" style={{
        background: 'white',
        padding: '30px',
        borderRadius: '12px',
        marginTop: '40px',
        boxShadow: '0 4px 25px rgba(0,0,0,0.08)'
      }}>
        <h3 style={{marginBottom: '20px', color: '#1a1a1a'}}>🚀 System Status</h3>
        <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minfix(200px, 1fr))', gap: '20px'}}>
          <div style={{padding: '20px', background: '#f0fdf4', borderRadius: '8px', border: '1px solid #bbf7d0'}}>
            <h4 style={{color: '#166534'}}>✅ Backend Status</h4>
            <p style={{color: '#16a34a', fontSize: '14px'}}>Connected & Running</p>
          </div>
          <div style={{padding: '20px', background: '#fef3c7', borderRadius: '8px', border: '1px solid #fcd34d'}}>
            <h4 style={{color: '#92400e'}}>⚠️ Database</h4>
            <p style={{color: '#d97706', fontSize: '14px'}}>In-Memory (Temporary)</p>
          </div>
          <div style={{padding: '20px', background: '#f0f9ff', borderRadius: '8px', border: '1px solid #93c5fd'}}>
            <h4 style={{color: '#1e40af'}}>💾 Storage</h4>
            <p style={{color: '#2563eb', fontSize: '14px'}}>Ready for MongoDB Atlas</p>
          </div>
        </div>
      </div>
    </div>
  );
}