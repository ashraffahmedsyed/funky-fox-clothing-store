import { useCart } from "../context/CartContext";
import { Link } from "react-router-dom";

export default function Wishlist() {
  const { wishlist, addToCart } = useCart();

  if (wishlist.length === 0)
    return <h2 style={{ textAlign: "center", marginTop: "40px" }}>No items in Wishlist</h2>;

  return (
    <div style={{ padding: "40px" }}>
      <h2>Your Wishlist</h2>

      <div style={{ display: "flex", gap: "20px", flexWrap: "wrap" }}>
        {wishlist.map((item) => (
          <div
            key={item.id}
            style={{
              width: "200px",
              background: "white",
              padding: "10px",
              borderRadius: "6px",
              textAlign: "center",
              border: "1px solid #ddd"
            }}
          >
            <Link to={`/product/${item.id}`}>
              <img src={item.image} width={150} alt={item.title} />
            </Link>
            <p>{item.title}</p>
            <p>₹{item.price}</p>
            
            <button 
              style={{
                background: "#007bff",
                color: "white",
                border: "none",
                padding: "8px 12px",
                borderRadius: "4px",
                cursor: "pointer",
                margin: "5px"
              }}
              onClick={() => addToCart(item, "M")}
            >
              Add to Cart
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
