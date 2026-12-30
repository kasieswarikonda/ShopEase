import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Heart, Plus, ShoppingBag } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage, resolveImageUrl } from '../services/api';
import { formatPrice } from '../utils/format';
import StarRating from './StarRating';

export default function ProductCard({ product }) {
  const { user } = useAuth();
  const { addItem } = useCart();
  const { addToWishlist, removeFromWishlist, isWishlisted } = useWishlist();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [adding, setAdding] = useState(false);
  const [savingWishlist, setSavingWishlist] = useState(false);

  const wishlisted = isWishlisted(product.id);
  const outOfStock = product.stock <= 0;
  const lowStock = product.stock > 0 && product.stock <= 5;
  const productPath = `/products/${product.id}`;
  const originalPrice = Number(product.price);
  const finalPrice = Number(product.final_price);

  const requireLogin = (message) => {
    navigate('/login', {
      state: { from: `${location.pathname}${location.search}`, message },
    });
  };

  const handleAddToCart = async () => {
    if (!user) {
      requireLogin('Please log in to add items to your cart.');
      return;
    }
    if (outOfStock) return;
    setAdding(true);
    try {
      await addItem(product.id, 1);
      toast.success(`${product.name} added to your cart.`);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not add this product to your cart.'));
    } finally {
      setAdding(false);
    }
  };

  const handleWishlist = async () => {
    if (!user) {
      requireLogin('Please log in to save products to your wishlist.');
      return;
    }
    setSavingWishlist(true);
    try {
      if (wishlisted) {
        await removeFromWishlist(product.id);
        toast.info(`${product.name} removed from your wishlist.`);
      } else {
        await addToWishlist(product.id);
        toast.success(`${product.name} saved to your wishlist.`);
      }
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not update your wishlist.'));
    } finally {
      setSavingWishlist(false);
    }
  };

  return (
    <article className={`product-card ${outOfStock ? 'is-out-of-stock' : ''}`}>
      <div className="product-card-media">
        <Link to={productPath} aria-label={`View ${product.name}`}>
          <img src={resolveImageUrl(product.image_url)} alt={product.name} loading="lazy" />
        </Link>
        <div className="product-badges">
          {product.discount_percent > 0 ? <span className="badge badge-sale">-{product.discount_percent}%</span> : null}
          {outOfStock ? <span className="badge badge-dark">Out of stock</span> : null}
          {lowStock ? <span className="badge badge-warning">Only {product.stock} left</span> : null}
        </div>
        <button
          type="button"
          className={`wishlist-toggle ${wishlisted ? 'active' : ''}`}
          onClick={handleWishlist}
          disabled={savingWishlist}
          aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
          aria-pressed={wishlisted}
        >
          <Heart size={18} fill={wishlisted ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div className="product-card-body">
        <Link to={`/products?category=${product.category?.slug || ''}`} className="product-category">
          {product.category?.name}
        </Link>
        <h3 className="product-title">
          <Link to={productPath}>{product.name}</Link>
        </h3>
        <StarRating value={product.rating} count={product.review_count} />
        <div className="product-price-row">
          <span className="price-current">{formatPrice(finalPrice)}</span>
          {originalPrice > finalPrice ? <span className="price-original">{formatPrice(originalPrice)}</span> : null}
        </div>
        <button
          type="button"
          className="btn btn-add-cart full-width"
          onClick={handleAddToCart}
          disabled={outOfStock || adding}
        >
          {outOfStock ? (
            'Out of stock'
          ) : adding ? (
            'Adding…'
          ) : (
            <>
              <ShoppingBag size={17} aria-hidden="true" /> Add to cart
              <Plus size={15} aria-hidden="true" />
            </>
          )}
        </button>
      </div>
    </article>
  );
}
