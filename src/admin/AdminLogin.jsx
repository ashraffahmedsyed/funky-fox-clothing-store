import { useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { API_BASE_URL } from "../config";
import "./admin.css";

export default function AdminLogin() {
  const [data, setData] = useState({ username: "", password: "" });
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await axios.post(`${API_BASE_URL}/admin/login`, {
        username: data.username,
        password: data.password
      });

      // Save token to localStorage
      localStorage.setItem("adminToken", response.data.token);
      localStorage.setItem("admin-auth", "true");
      
      alert("Login successful!");
      navigate("/admin");
      
    } catch (error) {
      console.error("Login error:", error);
      
      if (error.response?.status === 401) {
        alert("Invalid username or password. Please check your credentials.");
      } else if (error.code === 'ECONNREFUSED' || !error.response) {
        alert("Cannot connect to server. Please make sure the backend is running on port 5000.");
      } else {
        alert(error.response?.data?.message || "Login failed. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-login">
      <h2>Admin Login</h2>

      <form onSubmit={handleSubmit} className="admin-login-form">
        <input
          type="text"
          placeholder="Username"
          value={data.username}
          onChange={(e) => setData({...data, username: e.target.value})}
          required
        />

        <input
          type="password"
          placeholder="Password"
          value={data.password}
          onChange={(e) => setData({...data, password: e.target.value})}
          required
        />

        <button type="submit" disabled={loading}>
          {loading ? "Logging in..." : "Login"}
        </button>
        
        <p style={{marginTop: "20px", textAlign: "center"}}>
          Don't have an account? 
          <button 
            type="button" 
            onClick={() => navigate("/admin/register")} 
            style={{marginLeft: "10px", background: "none", border: "none", color: "#007bff", cursor: "pointer"}}
          >
            Register here
          </button>
        </p>
      </form>
    </div>
  );
}
