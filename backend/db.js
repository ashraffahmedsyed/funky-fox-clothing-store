const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    // MongoDB Atlas connection with proper options
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      // Additional options for Atlas
      retryWrites: true,
      w: 'majority'
    });

    console.log('✅ MongoDB Connected Successfully!');
    console.log(`📊 Database: ${conn.connection.name}`);
    console.log(`🌐 Host: ${conn.connection.host}`);
    console.log(`⚡ Port: ${conn.connection.port}`);
    console.log('🚀 Ready to store persistent data!');
    
    // Connection event listeners
    mongoose.connection.on('error', (err) => {
      console.error('❌ MongoDB connection error:', err);
    });
    
    mongoose.connection.on('disconnected', () => {
      console.log('⚠️  MongoDB disconnected');
    });
    
    process.on('SIGINT', async () => {
      await mongoose.connection.close();
      console.log('🔴 MongoDB connection closed due to app termination');
      process.exit(0);
    });
    
  } catch (error) {
    console.error('❌ Database connection failed:', error.message);
    
    // Check if it's an Atlas-specific error
    if (error.message.includes('ENOTFOUND') || error.message.includes('authentication')) {
      console.log('\n🔧 MongoDB Atlas Connection Troubleshooting:');
      console.log('1. ✓ Check your connection string in .env file');
      console.log('2. ✓ Verify username/password are correct');
      console.log('3. ✓ Ensure IP 0.0.0.0/0 is whitelisted');
      console.log('4. ✓ Replace <password> with actual password');
      console.log('5. ✓ Check cluster is running in Atlas dashboard');
    }
    
    console.log('\n⚠️  Server will continue with in-memory storage');
    console.log('💡 Fix the connection to enable persistent data');
  }
};

module.exports = connectDB;