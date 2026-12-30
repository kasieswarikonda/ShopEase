import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingBag, Trash2 } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage, resolveImageUrl } from '../services/api';
import { formatPrice } from '../utils/format';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import StarRating from '../components/StarRating';
import useDocumentTitle from '../hooks/useDocumentTitle';

export default function WishlistPage() {
  useDocumentTitle('Wishlist');
  const toast = useToast();
  const { addItem } = useCart();
  const { items, count, loading, removeFromWishlist } = useWishlist();
  const [busyId, setBusyId] = useState(null);

  const handleRemove = async (product) => {
    setBusyId(product.id);
    try {
      await removeFromWishlist(product.id);
      toast.info(`${product.name} removed from your wishlist.`);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not remove this product from your wishlist.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleMoveToCart = async (product) => {
    if (product.stock <= 0) {
      toast.error(`${product.name} is out of stock right now.`);
      return;
    }
    setBusyId(product.id);
    try {
      await addItem(product.id, 1);
      await removeFromWishlist(product.id);
      toast.success(`${product.name} moved to your cart.`);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not move this product to your cart.'));
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !items.length) {
    return (
      <div className="page-loading">
        <Loader label="Loading your wishlist…" />
      </div>
    );
  }

  return (
    <div className="wishlist-page">
      <div className="page-banner">
        <div className="container">
          <span className="eyebrow">Saved for later</span>
          <h1>Your wishlist</h1>
          <p>{count > 0 ? `${count} product${count === 1 ? '' : 's'} saved to your account.` : 'Tap the heart on any product to save it here.'}</p>
        </div>
      </div>

      <div className="container section section-tight-top">
        {items.length === 0 ? (
          <EmptyState
            icon={Heart}
            title="Your wishlist is empty"
            text="Found something you love? Tap the heart icon and it will wait for you here."
            actionLabel="Discover products"
            actionTo="/products"
          />
        ) : (
          <div className="wishlist-grid">
            {items.map(({ id, product }) => {
              const busy = busyId === product.id;
              const outOfStock = product.stock <= 0;
              return (
                <article key={id} className="wishlist-card">
                  <Link to={`/products/${product.id}`} className="wishlist-media" aria-label={`View ${product.name}`}>
                    <img src={resolveImageUrl(product.image_url)} alt={product.name} />
                    {outOfStock ? <span className="badge badge-dark wishlist-badge">Out of stock</span> : null}
                  </Link>
                  <div className="wishlist-body">
                    <Link to={`/products?category=${product.category?.slug || ''}`} className="product-category">
                      {product.category?.name}
                    </Link>
                    <h3>
                      <Link to={`/products/${product.id}`}>{product.name}</Link>
                    </h3>
                    <StarRating value={product.rating} count={product.review_count} />
                    <div className="product-price-row">
                      <span className="price-current">{formatPrice(product.final_price)}</span>
                      {Number(product.price) > Number(product.final_price) ? (
                        <span className="price-original">{formatPrice(product.price)}</span>
                      ) : null}
                    </div>
                    <div className="wishlist-actions">
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => handleMoveToCart(product)}
                        disabled={busy || outOfStock}
                      >
                        <ShoppingBag size={17} aria-hidden="true" /> {busy ? 'Please wait…' : outOfStock ? 'Out of stock' : 'Move to cart'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline icon-text-btn"
                        onClick={() => handleRemove(product)}
                        disabled={busy}
                        aria-label={`Remove ${product.name} from wishlist`}
                      >
                        <Trash2 size={17} aria-hidden="true" /> Remove
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
