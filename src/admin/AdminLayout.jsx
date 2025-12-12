import { Outlet, Link, useNavigate, useLocation } from "react-router-dom";
import "./admin.css";

export default function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();

  const logout = () => {
    localStorage.removeItem("adminToken");
    localStorage.removeItem("admin-auth");
    alert("Logged out successfully!");
    navigate("/admin/login");
  };

  const isActive = (path) => location.pathname === path;

  return (
    <div className="admin-layout">
      {/* SIDEBAR */}
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <h2>FUNKY FOX</h2>
          <p>Admin Panel</p>
        </div>

        <nav className="admin-nav">
          <Link 
            to="/admin" 
            className={`nav-item ${isActive('/admin') ? 'active' : ''}`}
          >
            <span className="icon">🏠</span>
            Dashboard
          </Link>
          
          <Link 
            to="/admin/add-product" 
            className={`nav-item ${isActive('/admin/add-product') ? 'active' : ''}`}
          >
            <span className="icon">➕</span>
            Add Product
          </Link>
          
          <Link 
            to="/admin/products" 
            className={`nav-item ${isActive('/admin/products') ? 'active' : ''}`}
          >
            <span className="icon">📦</span>
            All Products
          </Link>
          
          <Link 
            to="/admin/orders" 
            className={`nav-item ${location.pathname.includes('orders') ? 'active' : ''}`}
          >
            <span className="icon">🛍️</span>
            Orders
          </Link>
          
          <Link 
            to="/admin/users" 
            className={`nav-item ${location.pathname.includes('users') ? 'active' : ''}`}
          >
            <span className="icon">👥</span>
            Users
            <span className="badge">Soon</span>
          </Link>
        </nav>

        <button className="logout-btn" onClick={logout}>
          <span className="icon">🚪</span>
          Logout
        </button>
      </aside>

      {/* MAIN CONTENT */}
      <main className="admin-main">
        <div className="admin-header">
          <h1>Admin Dashboard</h1>
          <div className="admin-user">
            <span>Welcome, Admin!</span>
            <div className="user-avatar">👤</div>
          </div>
        </div>
        
        <div className="admin-content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
