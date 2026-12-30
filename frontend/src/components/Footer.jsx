import { Link } from 'react-router-dom';
import { CreditCard, Mail, MapPin, ShieldCheck, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Logo from './Logo';

const SHOP_CATEGORIES = [
  { label: 'Electronics', slug: 'electronics' },
  { label: 'Fashion', slug: 'fashion' },
  { label: 'Home & Kitchen', slug: 'home-kitchen' },
  { label: 'Beauty', slug: 'beauty' },
  { label: 'Footwear', slug: 'footwear' },
  { label: 'Accessories', slug: 'accessories' },
];

export default function Footer() {
  const { user } = useAuth();
  const year = new Date().getFullYear();

  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <Logo light />
          <p>
            Thoughtfully chosen products, honest prices and a smooth shopping experience from your first click to
            your front door.
          </p>
          <div className="footer-trust">
            <span>
              <Truck size={16} aria-hidden="true" /> Fast delivery
            </span>
            <span>
              <ShieldCheck size={16} aria-hidden="true" /> Secure checkout
            </span>
            <span>
              <CreditCard size={16} aria-hidden="true" /> COD &amp; online
            </span>
          </div>
        </div>

        <div className="footer-col">
          <h3>Shop</h3>
          <Link to="/products">All products</Link>
          <Link to="/categories">Categories</Link>
          <Link to="/products?sort=newest">New arrivals</Link>
          <Link to="/products?sort=best_seller">Best sellers</Link>
          <Link to="/products?featured=true">Featured picks</Link>
        </div>

        <div className="footer-col">
          <h3>Categories</h3>
          {SHOP_CATEGORIES.map((category) => (
            <Link key={category.slug} to={`/products?category=${category.slug}`}>
              {category.label}
            </Link>
          ))}
        </div>

        <div className="footer-col">
          <h3>Your account</h3>
          {user ? (
            <>
              <Link to="/profile">My profile</Link>
              <Link to="/orders">My orders</Link>
              <Link to="/wishlist">Wishlist</Link>
              <Link to="/notifications">Notifications</Link>
              {user.role === 'admin' ? <Link to="/admin">Admin dashboard</Link> : null}
            </>
          ) : (
            <>
              <Link to="/login">Log in</Link>
              <Link to="/register">Create account</Link>
              <Link to="/cart">Shopping cart</Link>
              <Link to="/wishlist">Wishlist</Link>
              <Link to="/orders">Track an order</Link>
            </>
          )}
        </div>

        <div className="footer-col footer-contact">
          <h3>Help &amp; contact</h3>
          <a href="mailto:support@shopease.example">
            <Mail size={16} aria-hidden="true" /> support@shopease.example
          </a>
          <span>
            <MapPin size={16} aria-hidden="true" /> Serving customers across the United States
          </span>
          <span>Mon – Sat, 9:00 AM – 7:00 PM</span>
        </div>
      </div>

      <div className="footer-bottom">
        <div className="container footer-bottom-inner">
          <span>© {year} ShopEase. All rights reserved.</span>
          <span>Built with React, FastAPI and SQLAlchemy.</span>
        </div>
      </div>
    </footer>
  );
}
