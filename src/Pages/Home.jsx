import { Link } from "react-router-dom";
import LazyImage from "../components/LazyImage";
import "../styles/home.css";

const categories = [
  {
    slug: "shirts",
    title: "Casual Shirts",
    subtitle: "Daily Comfort",
    image: "https://images.unsplash.com/photo-1525171254930-643fc658b64e?w=400&h=300&q=80&fm=webp&fit=crop"
  },
  {
    slug: "tshirts",
    title: "T-Shirts",
    subtitle: "Essential Basics",
    image: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=400&h=300&q=80&fm=webp&fit=crop"
  },
  {
    slug: "oversized",
    title: "Oversized Tees",
    subtitle: "Street Style",
    image: "https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?w=400&h=300&q=80&fm=webp&fit=crop"
  },
  {
    slug: "hoodies",
    title: "Hoodies",
    subtitle: "Urban Layers",
    image: "https://images.unsplash.com/photo-1556821840-3a9c6e1fcb94?w=400&h=300&q=80&fm=webp&fit=crop"
  },
  {
    slug: "jeans",
    title: "Denim",
    subtitle: "Classic Fits",
    image: "https://images.unsplash.com/photo-1542272604-787c3835535d?w=400&h=300&q=80&fm=webp&fit=crop"
  },
  {
    slug: "joggers",
    title: "Joggers",
    subtitle: "Athletic Comfort",
    image: "https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?w=400&h=300&q=80&fm=webp&fit=crop"
  },
  {
    slug: "formal-pants",
    title: "Formal Wear",
    subtitle: "Business Ready",
    image: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=300&q=80&fm=webp&fit=crop"
  },
  {
    slug: "jackets",
    title: "Jackets",
    subtitle: "Outer Layers",
    image: "https://images.unsplash.com/photo-1551028719-00167b16eac5?w=400&h=300&q=80&fm=webp&fit=crop"
  }
];

export default function Home() {
  return (
    <div className="home-wrap">

      {/* HERO SECTION */}
      <section className="hero">
        <div className="hero-overlay"></div>
        <div className="hero-inner">
          <h1>FUNKY FOX</h1>
          <p>Premium Men's Fashion • Bold & Confident Style</p>
          <button className="btn btn-accent hero-cta">Shop Men's Collection</button>
        </div>
      </section>

      <h2 className="section-title">Shop by Category</h2>

      <div className="category-grid">
        {categories.map((cat) => (
          <Link
            key={cat.slug}
            to={`/category/${cat.slug}`}
            className="category-tile"
          >
            <div
              className="tile-img"
              style={{ backgroundImage: `url(${cat.image})` }}
            ></div>

            <div className="tile-overlay"></div>

            <div className="tile-info">
              <h3>{cat.title}</h3>
              <p>{cat.subtitle}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
