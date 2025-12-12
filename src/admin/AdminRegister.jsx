import { useState } from "react";
import axios from "axios";
import { API_BASE_URL } from "../config";
import { useNavigate } from "react-router-dom";

export default function AdminRegister() {
  const [data, setData] = useState({ username: "", password: "" });
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await axios.post(`${API_BASE_URL}/admin/register`, {
        username: data.username,
        password: data.password
      });

      localStorage.setItem("adminToken", response.data.token);
      localStorage.setItem("admin-auth", "true");
      
      alert("Admin registered successfully!");
      navigate("/admin");
      
    } catch (error) {
      console.error("Registration error:", error);
      alert(error.response?.data?.message || "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-login">
      <h2>Admin Registration</h2>
      <p>Create your admin account</p>

      <form onSubmit={handleSubmit} className="admin-login-form">
        <input
          type="text"
          placeholder="Username"
          value={data.username}
          onChange={(e) => setData({...data, username: e.target.value})}
          required
          minLength={3}
        />

        <input
          type="password"
          placeholder="Password"
          value={data.password}
          onChange={(e) => setData({...data, password: e.target.value})}
          required
          minLength={6}
        />

        <button type="submit" disabled={loading}>
          {loading ? "Creating Account..." : "Register"}
        </button>
        
        <p style={{marginTop: "20px"}}>
          Already have an account? 
          <button type="button" onClick={() => navigate("/admin/login")} style={{marginLeft: "10px", background: "none", border: "none", color: "#007bff", cursor: "pointer"}}>
            Login here
          </button>
        </p>
      </form>
    </div>
  );
}