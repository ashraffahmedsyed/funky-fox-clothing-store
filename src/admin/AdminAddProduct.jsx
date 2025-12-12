import { useState } from "react";
import { API_BASE_URL } from "../config";

export default function AdminAddProducts() {
  const [data, setData] = useState({
    name: "",
    price: "",
    category: "",
    subcategory: "",
    sizes: [],
    description: "",
    bestseller: false
  });

  const [images, setImages] = useState([]);
  const [imagePreviews, setImagePreviews] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const handleSizeChange = (size) => {
    setData(prev => ({
      ...prev,
      sizes: prev.sizes.includes(size) 
        ? prev.sizes.filter(s => s !== size)
        : [...prev.sizes, size]
    }));
  };

  const handleImageUpload = (e) => {
    const files = Array.from(e.target.files);
    
    if (files.length > 8) {
      setMessage("Maximum 8 images allowed");
      return;
    }

    setImages(files);
    
    // Create preview URLs
    const previews = files.map(file => URL.createObjectURL(file));
    setImagePreviews(previews);
  };

  const removeImage = (index) => {
    const newImages = images.filter((_, i) => i !== index);
    const newPreviews = imagePreviews.filter((_, i) => i !== index);
    
    // Revoke the URL to free up memory
    URL.revokeObjectURL(imagePreviews[index]);
    
    setImages(newImages);
    setImagePreviews(newPreviews);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const token = localStorage.getItem("adminToken");
      
      if (!token) {
        setMessage("Please login first");
        setLoading(false);
        return;
      }

      if (images.length === 0) {
        setMessage("Please select at least one image");
        setLoading(false);
        return;
      }

      // Create FormData
      const formData = new FormData();
      formData.append('name', data.name);
      formData.append('price', data.price);
      formData.append('category', data.category);
      formData.append('subcategory', data.subcategory);
      formData.append('description', data.description);
      formData.append('bestseller', data.bestseller);
      formData.append('sizes', JSON.stringify(data.sizes));

      // Append all images
      images.forEach((image) => {
        formData.append('images', image);
      });

      const response = await fetch(
        `${API_BASE_URL}/admin/products/add-product`,
        {
          method: 'POST',
          body: formData,
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const result = await response.json();

      if (result.success) {
        setMessage("Product uploaded successfully!");
        
        // Reset form
        setData({
          name: "",
          price: "",
          category: "",
          subcategory: "",
          sizes: [],
          description: "",
          bestseller: false
        });
        setImages([]);
        setImagePreviews([]);
        
        // Reset file input
        document.getElementById('imageInput').value = '';
      } else {
        setMessage(result.message || "Error adding product");
      }
      
    } catch (error) {
      console.error("Error adding product:", error);
      setMessage("Error adding product");
    } finally {
      setLoading(false);
    }
  };

  const availableSizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

  return (
    <div className="admin-add-product">
      <h2>Add New Product</h2>

      {message && (
        <div className={`message ${message.includes('success') ? 'success' : 'error'}`}>
          {message}
        </div>
      )}

      <form className="admin-form" onSubmit={handleSubmit}>
        <div className="form-group">
          <label>Product Name *</label>
          <input
            type="text"
            name="name"
            placeholder="Product Name"
            value={data.name}
            onChange={handleInputChange}
            required
          />
        </div>

        <div className="form-group">
          <label>Price *</label>
          <input
            type="number"
            name="price"
            placeholder="Price"
            value={data.price}
            onChange={handleInputChange}
            required
            step="0.01"
            min="0"
          />
        </div>

        <div className="form-group">
          <label>Category *</label>
          <select
            name="category"
            value={data.category}
            onChange={handleInputChange}
            required
          >
            <option value="">Select Category</option>
            <option value="Men">Men</option>
            <option value="Women">Women</option>
            <option value="Kids">Kids</option>
          </select>
        </div>

        <div className="form-group">
          <label>Subcategory</label>
          <input
            type="text"
            name="subcategory"
            placeholder="Subcategory (e.g., Topwear, Bottomwear)"
            value={data.subcategory}
            onChange={handleInputChange}
          />
        </div>

        <div className="form-group">
          <label>Sizes</label>
          <div className="size-selector">
            {availableSizes.map(size => (
              <label key={size} className="size-option">
                <input
                  type="checkbox"
                  checked={data.sizes.includes(size)}
                  onChange={() => handleSizeChange(size)}
                />
                <span>{size}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="form-group">
          <label>
            <input
              type="checkbox"
              name="bestseller"
              checked={data.bestseller}
              onChange={handleInputChange}
            />
            Bestseller
          </label>
        </div>

        <div className="form-group">
          <label>Description *</label>
          <textarea
            name="description"
            placeholder="Product Description"
            value={data.description}
            onChange={handleInputChange}
            required
            rows="4"
          />
        </div>

        <div className="form-group">
          <label>Product Images * (Max 8 images)</label>
          <input
            id="imageInput"
            type="file"
            multiple
            accept="image/*"
            onChange={handleImageUpload}
            required
          />
          <p className="help-text">Select up to 8 images (JPG, PNG, WebP)</p>
        </div>

        {imagePreviews.length > 0 && (
          <div className="image-previews">
            <h4>Image Previews:</h4>
            <div className="preview-grid">
              {imagePreviews.map((preview, index) => (
                <div key={index} className="preview-item">
                  <img src={preview} alt={`Preview ${index + 1}`} />
                  <button 
                    type="button" 
                    className="remove-btn"
                    onClick={() => removeImage(index)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <button 
          type="submit" 
          disabled={loading}
          className="submit-btn"
        >
          {loading ? "Adding Product..." : "Add Product"}
        </button>
      </form>
    </div>
  );
}
