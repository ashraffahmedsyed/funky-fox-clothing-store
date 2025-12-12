/*
ROUTE TO ADD IN App.jsx:
<Route path="/admin/edit-product/:id" element={<AdminEditProduct />} />

EDIT LINK IN AdminProducts.jsx:
<Link to={`/admin/edit-product/${product._id}`} className="admin-btn admin-btn-secondary">Edit</Link>

NOTE: Backend already supports PUT /products/:id with multipart/form-data and removePublicIds field
*/

import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API_BASE_URL } from '../../config';
import '../../styles/adminEdit.css';

const AdminEditProduct = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  // Form state
  const [formData, setFormData] = useState({
    title: '',
    price: '',
    category: '',
    sizes: '', // comma-separated string
    description: '',
    stock: '',
    featured: false
  });

  // Image states
  const [existingImages, setExistingImages] = useState([]); // { url, public_id, markedForRemoval }
  const [newImageFiles, setNewImageFiles] = useState([]);
  const [newImagePreviews, setNewImagePreviews] = useState([]);

  // UI states
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Fetch product data on mount
  useEffect(() => {
    const fetchProduct = async () => {
      try {
        setLoading(true);
        let product = null;

        // Try direct fetch first
        try {
          const response = await axios.get(`${API_BASE_URL}/products/${id}`);
          product = response.data;
        } catch (directError) {
          console.log('Direct fetch failed, trying list endpoint...');
          
          // Fallback to list endpoint
          const listResponse = await axios.get(`${API_BASE_URL}/products`);
          const products = listResponse.data.products || listResponse.data;
          product = products.find(p => p._id === id);
          
          if (!product) {
            throw new Error('Product not found');
          }
        }

        // Populate form
        setFormData({
          title: product.title || '',
          price: product.price?.toString() || '',
          category: product.category || '',
          sizes: Array.isArray(product.sizes) ? product.sizes.join(', ') : '',
          description: product.description || '',
          stock: product.stock?.toString() || '',
          featured: product.featured || false
        });

        // Set existing images
        const images = Array.isArray(product.images) ? product.images : [];
        setExistingImages(images.map(img => ({
          ...img,
          markedForRemoval: false
        })));

      } catch (error) {
        console.error('Error fetching product:', error);
        setError(error.response?.data?.message || 'Failed to load product');
      } finally {
        setLoading(false);
      }
    };

    if (id) {
      fetchProduct();
    }
  }, [id]);

  // Warn before leaving with unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      newImagePreviews.forEach(url => URL.revokeObjectURL(url));
    };
  }, [newImagePreviews]);

  // Handle form field changes
  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
    setHasUnsavedChanges(true);
  };

  // Handle new image selection
  const handleImageSelect = (e) => {
    const files = Array.from(e.target.files);
    
    if (files.length > 8) {
      alert('Maximum 8 images allowed');
      return;
    }

    // Clean up old previews
    newImagePreviews.forEach(url => URL.revokeObjectURL(url));

    // Create new previews
    const previews = files.map(file => URL.createObjectURL(file));
    
    setNewImageFiles(files);
    setNewImagePreviews(previews);
    setHasUnsavedChanges(true);
  };

  // Toggle existing image for removal
  const toggleImageRemoval = (index) => {
    setExistingImages(prev => prev.map((img, i) => 
      i === index ? { ...img, markedForRemoval: !img.markedForRemoval } : img
    ));
    setHasUnsavedChanges(true);
  };

  // Remove new image preview
  const removeNewImage = (index) => {
    URL.revokeObjectURL(newImagePreviews[index]);
    
    setNewImageFiles(prev => prev.filter((_, i) => i !== index));
    setNewImagePreviews(prev => prev.filter((_, i) => i !== index));
    setHasUnsavedChanges(true);
  };

  // Handle form submission
  const handleSubmit = async (e) => {
    e.preventDefault();
    setUploading(true);
    setError('');
    setUploadProgress(0);

    try {
      // Validate required fields
      if (!formData.title || !formData.price || !formData.category) {
        throw new Error('Please fill in all required fields');
      }

      // Check if at least one image will remain
      const remainingExistingImages = existingImages.filter(img => !img.markedForRemoval);
      if (remainingExistingImages.length === 0 && newImageFiles.length === 0) {
        throw new Error('Product must have at least one image');
      }

      // Build FormData
      const formDataToSend = new FormData();
      formDataToSend.append('title', formData.title);
      formDataToSend.append('price', formData.price);
      formDataToSend.append('category', formData.category);
      formDataToSend.append('description', formData.description);
      formDataToSend.append('stock', formData.stock || '0');
      formDataToSend.append('featured', formData.featured);

      // Parse and append sizes
      const sizesArray = formData.sizes
        .split(',')
        .map(s => s.trim())
        .filter(s => s);
      formDataToSend.append('sizes', JSON.stringify(sizesArray));

      // Append new images
      newImageFiles.forEach(file => {
        formDataToSend.append('images', file);
      });

      // Append public IDs to remove
      const publicIdsToRemove = existingImages
        .filter(img => img.markedForRemoval)
        .map(img => img.public_id);
      
      if (publicIdsToRemove.length > 0) {
        formDataToSend.append('removePublicIds', JSON.stringify(publicIdsToRemove));
      }

      // Get admin token
      const adminToken = localStorage.getItem('adminToken');
      if (!adminToken) {
        throw new Error('No admin token found. Please login again.');
      }

      // Submit update
      const response = await axios.put(
        `${API_BASE_URL}/products/${id}`,
        formDataToSend,
        {
          headers: {
            'Authorization': `Bearer ${adminToken}`,
            'Content-Type': 'multipart/form-data'
          },
          onUploadProgress: (progressEvent) => {
            const progress = Math.round(
              (progressEvent.loaded * 100) / progressEvent.total
            );
            setUploadProgress(progress);
            console.log(`Upload progress: ${progress}%`);
          }
        }
      );

      if (response.data) {
        alert('Product updated successfully!');
        setHasUnsavedChanges(false);
        navigate('/admin/products');
      }

    } catch (error) {
      console.error('Error updating product:', error);
      setError(error.response?.data?.message || error.message || 'Failed to update product');
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  if (loading) {
    return (
      <div className="admin-container">
        <div className="loading-spinner">Loading product...</div>
      </div>
    );
  }

  if (error && !formData.title) {
    return (
      <div className="admin-container">
        <div className="error-message">
          <h2>Error</h2>
          <p>{error}</p>
          <button onClick={() => navigate('/admin/products')} className="admin-btn">
            Back to Products
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-container">
      <div className="admin-header">
        <h1>Edit Product</h1>
        <button 
          onClick={() => navigate('/admin/products')} 
          className="admin-btn admin-btn-secondary"
          disabled={uploading}
        >
          Back to Products
        </button>
      </div>

      <form onSubmit={handleSubmit} className="admin-form">
        {error && <div className="error-message">{error}</div>}

        {/* Basic Info */}
        <div className="form-section">
          <h3>Basic Information</h3>
          
          <div className="form-group">
            <label htmlFor="title">Product Title *</label>
            <input
              type="text"
              id="title"
              name="title"
              value={formData.title}
              onChange={handleInputChange}
              required
              disabled={uploading}
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="price">Price *</label>
              <input
                type="number"
                id="price"
                name="price"
                value={formData.price}
                onChange={handleInputChange}
                min="0"
                step="0.01"
                required
                disabled={uploading}
              />
            </div>

            <div className="form-group">
              <label htmlFor="stock">Stock Quantity</label>
              <input
                type="number"
                id="stock"
                name="stock"
                value={formData.stock}
                onChange={handleInputChange}
                min="0"
                disabled={uploading}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="category">Category *</label>
              <select
                id="category"
                name="category"
                value={formData.category}
                onChange={handleInputChange}
                required
                disabled={uploading}
              >
                <option value="">Select Category</option>
                <option value="tshirts">T-Shirts</option>
                <option value="hoodies">Hoodies</option>
                <option value="jeans">Jeans</option>
                <option value="jackets">Jackets</option>
                <option value="shoes">Shoes</option>
                <option value="accessories">Accessories</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="sizes">Sizes (comma-separated)</label>
              <input
                type="text"
                id="sizes"
                name="sizes"
                value={formData.sizes}
                onChange={handleInputChange}
                placeholder="e.g., S, M, L, XL"
                disabled={uploading}
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="description">Description *</label>
            <textarea
              id="description"
              name="description"
              value={formData.description}
              onChange={handleInputChange}
              rows="4"
              required
              disabled={uploading}
            />
          </div>

          <div className="form-group">
            <label className="checkbox-label">
              <input
                type="checkbox"
                name="featured"
                checked={formData.featured}
                onChange={handleInputChange}
                disabled={uploading}
              />
              Featured Product
            </label>
          </div>
        </div>

        {/* Existing Images */}
        {existingImages.length > 0 && (
          <div className="form-section">
            <h3>Current Images</h3>
            <div className="existing-images-grid">
              {existingImages.map((image, index) => (
                <div key={image.public_id || index} className="image-item">
                  <div className={`image-preview ${image.markedForRemoval ? 'marked-for-removal' : ''}`}>
                    <img 
                      src={image.url} 
                      alt={`Product image ${index + 1}`}
                      loading="lazy"
                    />
                    <div className="image-overlay">
                      <label className="remove-checkbox">
                        <input
                          type="checkbox"
                          checked={image.markedForRemoval}
                          onChange={() => toggleImageRemoval(index)}
                          disabled={uploading}
                        />
                        <span>Remove</span>
                      </label>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* New Images */}
        <div className="form-section">
          <h3>Add New Images</h3>
          
          <div className="form-group">
            <label htmlFor="images">Select Images (Max 8)</label>
            <input
              type="file"
              id="images"
              ref={fileInputRef}
              accept="image/*"
              multiple
              onChange={handleImageSelect}
              disabled={uploading}
            />
            <small className="help-text">
              Supported formats: JPG, PNG, WebP. Max 5MB per image.
            </small>
          </div>

          {newImagePreviews.length > 0 && (
            <div className="new-images-grid">
              {newImagePreviews.map((preview, index) => (
                <div key={index} className="image-item">
                  <div className="image-preview">
                    <img 
                      src={preview} 
                      alt={`New image ${index + 1}`}
                    />
                    <div className="image-overlay">
                      <button
                        type="button"
                        className="remove-btn"
                        onClick={() => removeNewImage(index)}
                        disabled={uploading}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                  <small className="image-name">
                    {newImageFiles[index]?.name}
                  </small>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upload Progress */}
        {uploading && uploadProgress > 0 && (
          <div className="upload-progress">
            <div className="progress-bar">
              <div 
                className="progress-fill" 
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
            <span>{uploadProgress}% uploaded</span>
          </div>
        )}

        {/* Submit */}
        <div className="form-actions">
          <button
            type="button"
            onClick={() => navigate('/admin/products')}
            className="admin-btn admin-btn-secondary"
            disabled={uploading}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="admin-btn admin-btn-primary"
            disabled={uploading || (!hasUnsavedChanges && newImageFiles.length === 0)}
          >
            {uploading ? `Updating... ${uploadProgress}%` : 'Update Product'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default AdminEditProduct;