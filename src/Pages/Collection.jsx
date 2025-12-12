import React, { useState, useEffect, useMemo, useCallback, memo } from "react";
import ProductCard from "../components/ProductCard";
import axios from "axios";
import { API_BASE_URL } from "../config";
import "../styles/collection.css";

// Memoized Filter Button Component
const FilterButton = memo(({ category, isActive, count, onClick, isDisabled }) => {
  return (
    <button
      className={`filter-btn ${isActive ? 'active' : ''}`}
      onClick={() => onClick(category.id)}
      disabled={isDisabled}
    >
      {category.name} ({count || 0})
    </button>
  );
});

FilterButton.displayName = 'FilterButton';

// Memoized Product Grid Component
const ProductGrid = memo(({ products, isFiltering }) => {
  if (products.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 20px', color: '#64748b' }}>
        <h3>No products found</h3>
        <p>Try selecting a different category or check back later!</p>
      </div>
    );
  }

  return (
    <div className={`product-grid ${isFiltering ? 'loading' : ''}`}>
      {products.map((product) => (
        <ProductCard key={product._id || product.id} product={product} />
      ))}
    </div>
  );
});

ProductGrid.displayName = 'ProductGrid';

export default function Collection() {
  const [products, setProducts] = useState([]);
  const [filteredProducts, setFilteredProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filtering, setFiltering] = useState(false);
  const [activeFilter, setActiveFilter] = useState('all');
  const [error, setError] = useState(null);

  const categories = useMemo(() => [
    { id: 'all', name: 'All Products' },
    { id: 'Men', name: "Men's Clothing" },
    { id: 'Women', name: "Women's Clothing" },
    { id: 'Kids', name: "Kids' Clothing" },
  ], []);

  // Memoize category counts to prevent re-calculation on every render
  const categoryCounts = useMemo(() => {
    const counts = {};
    categories.forEach(category => {
      if (category.id === 'all') {
        counts[category.id] = products.length;
      } else {
        counts[category.id] = products.filter(p => 
          p.category?.toLowerCase() === category.id.toLowerCase()
        ).length;
      }
    });
    return counts;
  }, [products, categories]);

  const fetchProducts = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      
      const response = await axios.get(`${API_BASE_URL}/products`, {
        timeout: 10000
      });
      
      if (response.data.success && response.data.products) {
        setProducts(response.data.products);
      } else {
        throw new Error('Invalid response format');
      }
      
    } catch (error) {
      console.error("Error fetching products:", error);
      setError("Failed to load products from server.");
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const filterProducts = useCallback(() => {
    setFiltering(true);
    
    // Use requestAnimationFrame for smoother transitions
    requestAnimationFrame(() => {
      if (activeFilter === 'all') {
        setFilteredProducts(products);
      } else {
        setFilteredProducts(products.filter(product => 
          product.category?.toLowerCase() === activeFilter.toLowerCase()
        ));
      }
      
      // Small delay to show the loading state briefly
      setTimeout(() => setFiltering(false), 100);
    });
  }, [products, activeFilter]);

  const handleFilterChange = useCallback((filterId) => {
    if (filterId !== activeFilter) {
      setActiveFilter(filterId);
    }
  }, [activeFilter]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  useEffect(() => {
    filterProducts();
  }, [filterProducts]);

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner"></div>
        <p>Loading products...</p>
      </div>
    );
  }

  return (
    <div className="collection-container">
      <h1 className="collection-title">Our Collection</h1>
      
      {error && (
        <div className="error-message" style={{ 
          background: '#fee', 
          color: '#c33', 
          padding: '10px', 
          borderRadius: '5px', 
          marginBottom: '20px' 
        }}>
          {error}
        </div>
      )}
      
      <div className={`collection-filter ${filtering ? 'loading' : ''}`}>
        {categories.map((category) => (
          <FilterButton
            key={category.id}
            category={category}
            isActive={activeFilter === category.id}
            count={categoryCounts[category.id]}
            onClick={handleFilterChange}
            isDisabled={filtering}
          />
        ))}
      </div>

      <ProductGrid 
        products={filteredProducts} 
        isFiltering={filtering}
      />
    </div>
  );
}
