import { Link } from 'react-router-dom';
import { Home, ShoppingBag } from 'lucide-react';
import useDocumentTitle from '../hooks/useDocumentTitle';

export default function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <div className="container section">
      <div className="empty-state not-found">
        <span className="not-found-code">404</span>
        <h3>We could not find that page</h3>
        <p>The link may be out of date, or the page may have moved.</p>
        <div className="not-found-actions">
          <Link to="/" className="btn btn-primary">
            <Home size={17} aria-hidden="true" /> Back to home
          </Link>
          <Link to="/products" className="btn btn-outline">
            <ShoppingBag size={17} aria-hidden="true" /> Browse products
          </Link>
        </div>
      </div>
    </div>
  );
}
