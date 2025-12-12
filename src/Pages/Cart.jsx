import { useCart } from "../context/CartContext";
import "../styles/cart.css"

export default function Cart() {
  const { cart, removeFromCart, increaseQty, decreaseQty } = useCart();

  const total = cart.reduce((sum, item) => sum + item.price * item.qty, 0);

  if (cart.length === 0)
    return <h2 style={{ textAlign: "center", padding: "40px" }}>Your Cart Is Empty</h2>;

  return (
    <div className="cart-page">
      <h2>Your Cart</h2>

      {cart.map((item) => (
        <div className="cart-item" key={item.id + item.size}>
          <img src={item.image} alt={item.title} />

          <div className="cart-info">
            <h3>{item.title}</h3>
            <p>Size: {item.size}</p>
            <p>₹{item.price}</p>

            <div className="qty-box">
              <button onClick={() => decreaseQty(item)}>-</button>
              <span>{item.qty}</span>
              <button onClick={() => increaseQty(item)}>+</button>
            </div>

            <button
              className="remove-btn"
              onClick={() => removeFromCart(item)}
            >
              Remove
            </button>
          </div>
        </div>
      ))}

      <h2 className="total">Total: ₹{total}</h2>

      <button className="checkout-btn">Proceed to Checkout</button>
    </div>
  );
}
