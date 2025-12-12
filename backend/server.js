const express = require('express');
const cors = require('cors');
const connectDB = require('./db');
require('dotenv').config();

// Import Routes
const productRoutes = require('./routes/productRoutes');
const adminRoutes = require('./routes/adminRoutes');
const orderRoutes = require('./routes/orderRoutes');
const adminOrderExtras = require('./routes/adminOrderExtras');
const orderSoftDeleteRoutes = require('./routes/orderSoftDeleteRoutes');
const authRoutes = require('./routes/authRoutes');
const customerRoutes = require('./routes/customerRoutes');
const verificationRoutes = require('./routes/verificationRoutes');
const passwordResetRoutes = require('./routes/passwordResetRoutes');
const cartRoutes = require('./routes/cartRoutes');

const app = express();

// Connect to MongoDB
connectDB();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/products', productRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/admin-extras', adminOrderExtras);
app.use('/api/admin-extras/orders', orderSoftDeleteRoutes);
app.use('/api/jobs', require('./routes/jobRoutes')); // Background job management
app.use('/api/auth', authRoutes); // Customer authentication
app.use('/api/customer', customerRoutes); // Customer order management
app.use('/api/customer/cart', cartRoutes); // Customer cart management
app.use('/api/verification', verificationRoutes); // Email verification
app.use('/api/password-reset', passwordResetRoutes); // Password reset

// Default route
app.get('/', (req, res) => {
  res.json({ message: 'Clothing Store API is running!' });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ message: 'Something went wrong!', error: err.message });
});

// Handle 404
app.use('*', (req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  console.log(`API URL: http://localhost:${PORT}`);
});