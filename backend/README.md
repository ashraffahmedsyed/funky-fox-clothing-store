# Clothing Store Backend

## Setup Instructions

### 1. Install Dependencies
```bash
cd backend
npm install
```

### 2. Environment Setup
```bash
# Copy the example environment file
cp .env.example .env

# Edit .env file with your MongoDB URI and JWT secret
```

### 3. Start MongoDB
Make sure MongoDB is running on your system.

### 4. Run the Server
```bash
# Development mode (with nodemon)
npm run dev

# Production mode
npm start
```

## API Endpoints

### Admin Routes
- `POST /api/admin/register` - Register new admin
- `POST /api/admin/login` - Admin login
- `GET /api/admin/verify` - Verify JWT token

### Product Routes
- `GET /api/products` - Get all products (with pagination and filters)
- `GET /api/products/:id` - Get single product
- `POST /api/products/add-product` - Add new product (Admin only)
- `PUT /api/products/edit-product/:id` - Update product (Admin only)
- `DELETE /api/products/:id` - Delete product (Admin only)
- `GET /api/products/category/:category` - Get products by category

## Example Usage

### Register Admin
```bash
curl -X POST http://localhost:5000/api/admin/register \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "password123"}'
```

### Add Product
```bash
curl -X POST http://localhost:5000/api/products/add-product \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -d '{
    "title": "Black T-Shirt",
    "price": 799,
    "category": "t-shirts",
    "sizes": ["S", "M", "L", "XL"],
    "description": "Premium cotton black t-shirt",
    "images": ["https://example.com/image1.jpg"],
    "featured": true
  }'
```

## Database Schema

### Product
- title: String (required)
- price: Number (required)
- category: String (required)
- sizes: Array of Strings (required)
- description: String (required)
- images: Array of Strings (required)
- inStock: Boolean (default: true)
- featured: Boolean (default: false)

### Admin
- username: String (required, unique)
- password: String (required, hashed)
- role: String (default: "admin")
- isActive: Boolean (default: true)