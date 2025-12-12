import { Routes, Route } from "react-router-dom";
import { CartProvider } from "./context/CartContext";
import AuthProvider, { useAuth } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import CartMergeModal from "./components/CartMergeModal";

import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import ProtectedRoute from "./components/ProtectedRoute";

import Home from "./Pages/Home";
import ProductDetails from "./Pages/ProductDetails";
import Cart from "./Pages/Cart";
import Wishlist from "./Pages/Wishlist";
import Collection from "./Pages/Collection";
import Login from "./Pages/Login";
import Register from "./Pages/Register";
import ForgotPassword from "./Pages/ForgotPassword";
import ResetPassword from "./Pages/ResetPassword";
import EmailVerification from "./Pages/EmailVerification";
import MyOrders from "./Pages/MyOrders";
import OrderDetail from "./Pages/OrderDetail";

import AdminLayout from "./admin/AdminLayout";
import AdminLogin from "./admin/AdminLogin";
import AdminRegister from "./admin/AdminRegister";
import AdminDashboard from "./admin/AdminDashboard";
import AdminAddProducts from "./admin/AdminAddProduct";
import AdminProducts from "./admin/AdminProducts";
import AdminEditProduct from "./admin/pages/AdminEditProduct";
import AdminOrders from "./admin/pages/AdminOrders";
import AdminOrdersTrash from "./admin/pages/AdminOrdersTrash";
// import AdminExportJobs from "./admin/pages/AdminExportJobs";
// import AdminJobsList from "./admin/pages/AdminJobsList";
import Checkout from "./pages/Checkout";
import OrderSuccess from "./pages/OrderSuccess";

import "./styles/global.css";

// Cart Merge Modal Wrapper Component
function CartMergeWrapper() {
  const { cartMergeState } = useAuth();
  
  return (
    <CartMergeModal
      guestCart={cartMergeState.guestCart}
      serverCart={cartMergeState.serverCart}
      mergedCart={cartMergeState.mergedCart}
      onConfirm={cartMergeState.onConfirm}
      onCancel={cartMergeState.onCancel}
      isVisible={cartMergeState.showModal}
    />
  );
}

function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <CartProvider>
          <Navbar />

        <Routes>
          {/* USER ROUTES */}
          <Route path="/" element={<Home />} />
          <Route path="/collection" element={<Collection />} />
          <Route path="/product/:id" element={<ProductDetails />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/order-success/:id" element={<OrderSuccess />} />
          <Route path="/wishlist" element={<Wishlist />} />

          {/* CUSTOMER AUTH ROUTES */}
          <Route 
            path="/login" 
            element={
              <ProtectedRoute requireAuth={false}>
                <Login />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/register" 
            element={
              <ProtectedRoute requireAuth={false}>
                <Register />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/forgot-password" 
            element={
              <ProtectedRoute requireAuth={false}>
                <ForgotPassword />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/reset-password/:token" 
            element={
              <ProtectedRoute requireAuth={false}>
                <ResetPassword />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/verify-email/:token" 
            element={
              <ProtectedRoute requireAuth={false}>
                <EmailVerification />
              </ProtectedRoute>
            } 
          />

          {/* PROTECTED CUSTOMER ROUTES */}
          <Route 
            path="/orders" 
            element={
              <ProtectedRoute>
                <MyOrders />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/orders/:orderId" 
            element={
              <ProtectedRoute>
                <OrderDetail />
              </ProtectedRoute>
            } 
          />

          {/* ADMIN ROUTES */}
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin/register" element={<AdminRegister />} />

          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboard />} />
            <Route path="add-product" element={<AdminAddProducts />} />
            <Route path="products" element={<AdminProducts />} />
            <Route path="edit-product/:id" element={<AdminEditProduct />} />
            <Route path="orders" element={<AdminOrders />} />
            <Route path="orders/trash" element={<AdminOrdersTrash />} />
            {/* <Route path="jobs/export" element={<AdminExportJobs />} />
            <Route path="jobs/list" element={<AdminJobsList />} /> */}
          </Route>
        </Routes>

        <Footer />
        
        {/* Cart Merge Modal */}
        <CartMergeWrapper />
      </CartProvider>
    </AuthProvider>
  </ToastProvider>
  );
}

export default App;
