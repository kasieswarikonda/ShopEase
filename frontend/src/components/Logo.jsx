import { Link } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';

export default function Logo({ light = false, onClick, to = '/' }) {
  return (
    <Link to={to} className={`brand ${light ? 'brand-light' : ''}`} onClick={onClick} aria-label="ShopEase home">
      <span className="brand-mark">
        <ShoppingBag size={20} strokeWidth={2.2} aria-hidden="true" />
      </span>
      <span className="brand-text">
        Shop<span>Ease</span>
      </span>
    </Link>
  );
}
