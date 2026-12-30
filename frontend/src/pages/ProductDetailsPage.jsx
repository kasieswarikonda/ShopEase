import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Heart,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Star,
  Trash2,
  Truck,
  XCircle,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useToast } from '../context/ToastContext';
import { catalogService } from '../services/catalogService';
import { getErrorMessage, resolveImageUrl } from '../services/api';
import { formatDate, formatPrice } from '../utils/format';
import Loader from '../components/Loader';
import StarRating from '../components/StarRating';
import ProductCard from '../components/ProductCard';
import SectionHeader from '../components/SectionHeader';
import EmptyState from '../components/EmptyState';
import useDocumentTitle from '../hooks/useDocumentTitle';

function initials(name = '') {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

const EMPTY_REVIEW_FORM = { rating: 5, title: '', comment: '' };

export default function ProductDetailsPage() {
  const { productId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { user } = useAuth();
  const { addItem } = useCart();
  const { addToWishlist, removeFromWishlist, isWishlisted } = useWishlist();

  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [reviews, setReviews] = useState({ items: [], average: 0, count: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [buying, setBuying] = useState(false);
  const [wishlistBusy, setWishlistBusy] = useState(false);

  const [reviewForm, setReviewForm] = useState(EMPTY_REVIEW_FORM);
  const [editingId, setEditingId] = useState(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [hoverRating, setHoverRating] = useState(0);
  const reviewFormRef = useRef(null);

  useDocumentTitle(product ? product.name : 'Product details');

  const loadPage = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [productData, relatedData, reviewData] = await Promise.all([
        catalogService.getProduct(productId),
        catalogService.getRelated(productId, 4),
        catalogService.getReviews(productId),
      ]);
      setProduct(productData);
      setRelated(relatedData);
      setReviews(reviewData);
      setQuantity(1);
      setEditingId(null);
      setReviewForm(EMPTY_REVIEW_FORM);
    } catch (err) {
      setProduct(null);
      setRelated([]);
      setError(getErrorMessage(err, 'Could not load this product. It may no longer be available.'));
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    loadPage();
  }, [loadPage]);

  const refreshReviews = useCallback(async () => {
    try {
      const [reviewData, productData] = await Promise.all([
        catalogService.getReviews(productId),
        catalogService.getProduct(productId),
      ]);
      setReviews(reviewData);
      setProduct(productData);
    } catch {
      // The action already succeeded; the page keeps its current data until the next refresh.
    }
  }, [productId]);

  const requireLogin = () => {
    navigate('/login', {
      state: {
        from: `${location.pathname}${location.search}`,
        message: 'Please log in to continue.',
      },
    });
  };

  const changeQuantity = (next) => {
    if (!product) return;
    const maximum = Math.max(1, product.stock);
    const numeric = Number(next);
    if (Number.isNaN(numeric)) {
      setQuantity(1);
      return;
    }
    setQuantity(Math.max(1, Math.min(maximum, Math.floor(numeric))));
  };

  const handleAddToCart = async () => {
    if (!user) {
      requireLogin();
      return;
    }
    if (!product || product.stock <= 0) return;
    setAdding(true);
    try {
      await addItem(product.id, quantity);
      toast.success(`${quantity} × ${product.name} added to your cart.`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not add this product to your cart.'));
    } finally {
      setAdding(false);
    }
  };

  const handleBuyNow = async () => {
    if (!user) {
      requireLogin();
      return;
    }
    if (!product || product.stock <= 0) return;
    setBuying(true);
    try {
      await addItem(product.id, quantity);
      navigate('/checkout');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not start checkout. Please try again.'));
    } finally {
      setBuying(false);
    }
  };

  const handleWishlist = async () => {
    if (!user) {
      requireLogin();
      return;
    }
    setWishlistBusy(true);
    try {
      if (isWishlisted(product.id)) {
        await removeFromWishlist(product.id);
        toast.info(`${product.name} removed from your wishlist.`);
      } else {
        await addToWishlist(product.id);
        toast.success(`${product.name} saved to your wishlist.`);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update your wishlist.'));
    } finally {
      setWishlistBusy(false);
    }
  };

  const resetReviewForm = () => {
    setReviewForm(EMPTY_REVIEW_FORM);
    setEditingId(null);
    setHoverRating(0);
  };

  const startEditReview = (review) => {
    setEditingId(review.id);
    setReviewForm({ rating: review.rating, title: review.title || '', comment: review.comment });
    window.setTimeout(() => {
      reviewFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const submitReview = async (event) => {
    event.preventDefault();
    if (!user) {
      requireLogin();
      return;
    }
    const comment = reviewForm.comment.trim();
    if (comment.length < 3) {
      toast.error('Please write a few words about the product (at least 3 characters).');
      return;
    }
    const payload = {
      rating: Number(reviewForm.rating),
      title: reviewForm.title.trim() || null,
      comment,
    };
    setReviewBusy(true);
    try {
      if (editingId) {
        await catalogService.updateReview(editingId, payload);
        toast.success('Your review has been updated.');
      } else {
        await catalogService.createReview(product.id, payload);
        toast.success('Thank you! Your review is now live.');
      }
      resetReviewForm();
      await refreshReviews();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save your review. Please try again.'));
    } finally {
      setReviewBusy(false);
    }
  };

  const deleteReview = async (reviewId) => {
    if (!window.confirm('Delete this review? This cannot be undone.')) return;
    setDeletingId(reviewId);
    try {
      await catalogService.deleteReview(reviewId);
      toast.success('Review deleted.');
      if (editingId === reviewId) resetReviewForm();
      await refreshReviews();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete the review. Please try again.'));
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <div className="page-loading">
        <Loader label="Loading product details…" />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="container section">
        <EmptyState
          icon={ShoppingBag}
          title="We could not find that product"
          text={error || 'The product may have been removed from the catalogue.'}
          actionLabel="Back to all products"
          actionTo="/products"
        />
      </div>
    );
  }

  const outOfStock = product.stock <= 0;
  const lowStock = product.stock > 0 && product.stock <= 5;
  const wishlisted = isWishlisted(product.id);
  const myReview = user ? reviews.items.find((review) => review.user_id === user.id) : null;
  const canWriteReview = user && user.role === 'customer';
  const showReviewForm = canWriteReview && (!myReview || editingId === myReview.id);
  const specs = Object.entries(product.specifications || {});
  const activeRating = hoverRating || reviewForm.rating;

  return (
    <div className="product-details-page">
      <div className="container">
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <ChevronRight size={14} aria-hidden="true" />
          <Link to="/products">Products</Link>
          <ChevronRight size={14} aria-hidden="true" />
          <Link to={`/products?category=${product.category?.slug || ''}`}>{product.category?.name}</Link>
          <ChevronRight size={14} aria-hidden="true" />
          <span aria-current="page">{product.name}</span>
        </nav>

        <section className="product-hero">
          <div className="product-gallery">
            <div className="product-main-image">
              <img src={resolveImageUrl(product.image_url)} alt={product.name} />
              {product.discount_percent > 0 ? (
                <span className="badge badge-sale product-main-badge">Save {product.discount_percent}%</span>
              ) : null}
            </div>
            <div className="product-gallery-trust">
              <span>
                <ShieldCheck size={17} aria-hidden="true" /> Secure checkout
              </span>
              <span>
                <RotateCcw size={17} aria-hidden="true" /> 30-day returns
              </span>
              <span>
                <Truck size={17} aria-hidden="true" /> Free delivery over $100
              </span>
            </div>
          </div>

          <div className="product-info">
            <Link to={`/products?category=${product.category?.slug || ''}`} className="product-category">
              {product.category?.name}
            </Link>
            <h1>{product.name}</h1>

            <div className="product-info-rating">
              <StarRating value={reviews.average} showValue count={reviews.count} size={17} />
              <a href="#reviews" className="text-link">
                Read reviews
              </a>
            </div>

            <div className="product-info-price">
              <span className="price-current price-large">{formatPrice(product.final_price)}</span>
              {Number(product.price) > Number(product.final_price) ? (
                <>
                  <span className="price-original price-original-large">{formatPrice(product.price)}</span>
                  <span className="badge badge-sale">-{product.discount_percent}%</span>
                </>
              ) : null}
            </div>
            <p className="price-note">Price shown in USD. Taxes calculated at checkout where applicable.</p>

            <p className="product-description">{product.description}</p>

            <div className={`stock-line ${outOfStock ? 'stock-out' : lowStock ? 'stock-low' : 'stock-in'}`}>
              {outOfStock ? (
                <>
                  <XCircle size={18} aria-hidden="true" /> Out of stock — check back soon
                </>
              ) : lowStock ? (
                <>
                  <AlertTriangle size={18} aria-hidden="true" /> Only {product.stock} left in stock — order soon
                </>
              ) : (
                <>
                  <CheckCircle2 size={18} aria-hidden="true" /> In stock — {product.stock} unit{product.stock === 1 ? '' : 's'} available
                </>
              )}
            </div>

            <div className="purchase-row">
              <div className="qty-control" aria-label="Quantity selector">
                <button
                  type="button"
                  onClick={() => changeQuantity(quantity - 1)}
                  disabled={outOfStock || quantity <= 1}
                  aria-label="Decrease quantity"
                >
                  <Minus size={17} />
                </button>
                <input
                  type="number"
                  min="1"
                  max={Math.max(1, product.stock)}
                  value={quantity}
                  onChange={(event) => changeQuantity(event.target.value)}
                  disabled={outOfStock}
                  aria-label="Quantity"
                />
                <button
                  type="button"
                  onClick={() => changeQuantity(quantity + 1)}
                  disabled={outOfStock || quantity >= product.stock}
                  aria-label="Increase quantity"
                >
                  <Plus size={17} />
                </button>
              </div>

              <button
                type="button"
                className="btn btn-primary btn-lg purchase-cart"
                onClick={handleAddToCart}
                disabled={outOfStock || adding || buying}
              >
                <ShoppingBag size={19} aria-hidden="true" />
                {outOfStock ? 'Out of stock' : adding ? 'Adding…' : 'Add to Cart'}
              </button>

              <button
                type="button"
                className={`btn btn-outline btn-lg wishlist-detail-btn ${wishlisted ? 'active' : ''}`}
                onClick={handleWishlist}
                disabled={wishlistBusy}
                aria-pressed={wishlisted}
              >
                <Heart size={19} fill={wishlisted ? 'currentColor' : 'none'} aria-hidden="true" />
                <span className="wishlist-btn-label">{wishlisted ? 'Saved' : 'Wishlist'}</span>
              </button>
            </div>

            <button
              type="button"
              className="btn btn-accent btn-lg full-width buy-now-btn"
              onClick={handleBuyNow}
              disabled={outOfStock || buying || adding}
            >
              <Zap size={18} aria-hidden="true" /> {buying ? 'Preparing checkout…' : 'Buy Now'}
            </button>

            <div className="product-perks">
              <div>
                <Truck size={19} aria-hidden="true" />
                <span>
                  <strong>Delivery</strong>
                  Free over $100, otherwise $9.99
                </span>
              </div>
              <div>
                <ShieldCheck size={19} aria-hidden="true" />
                <span>
                  <strong>Payment</strong>
                  Cash on Delivery{user ? '' : ' · secure online options'}
                </span>
              </div>
              <div>
                <RotateCcw size={19} aria-hidden="true" />
                <span>
                  <strong>Returns</strong>
                  30-day return window
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="section product-extra">
          <div className="product-extra-grid">
            <article className="info-panel">
              <h2>Product description</h2>
              <p>{product.description}</p>
              <p>
                Every ShopEase product is checked before dispatch. Model SKU <strong>{product.specifications?.SKU || `SE-${product.id}`}</strong>,
                listed in {product.category?.name}.
              </p>
            </article>

            <article className="info-panel">
              <h2>Specifications</h2>
              {specs.length ? (
                <table className="specs-table">
                  <tbody>
                    {specs.map(([key, value]) => (
                      <tr key={key}>
                        <th scope="row">{key}</th>
                        <td>{value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p>No extra specifications are listed for this product.</p>
              )}
            </article>
          </div>
        </section>

        {/* ------------------------------------------------------------- Reviews */}
        <section className="section reviews-section" id="reviews" aria-labelledby="reviews-title">
          <SectionHeader
            eyebrow="Customer feedback"
            title="Ratings & reviews"
            text="Honest opinions from verified ShopEase shoppers."
          />
          <div className="reviews-layout">
            <div className="reviews-summary">
              <div className="reviews-score">
                <strong>{Number(reviews.average || 0).toFixed(1)}</strong>
                <div>
                  <StarRating value={reviews.average} size={19} />
                  <span>Based on {reviews.count} review{reviews.count === 1 ? '' : 's'}</span>
                </div>
              </div>
              <div className="reviews-breakdown" aria-hidden="true">
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = reviews.items.filter((review) => review.rating === star).length;
                  const percent = reviews.count ? Math.round((count / reviews.count) * 100) : 0;
                  return (
                    <div key={star} className="breakdown-row">
                      <span>
                        {star} <Star size={12} fill="currentColor" />
                      </span>
                      <span className="breakdown-bar">
                        <span style={{ width: `${percent}%` }} />
                      </span>
                      <em>{count}</em>
                    </div>
                  );
                })}
              </div>

              {showReviewForm ? (
                <form className="review-form" onSubmit={submitReview} ref={reviewFormRef}>
                  <h3>{editingId ? 'Edit your review' : 'Write a review'}</h3>
                  <p className="form-hint">
                    {editingId ? 'Update your rating or comments and save the changes.' : 'Share your experience to help other shoppers.'}
                  </p>

                  <div className="rating-input" role="group" aria-label="Your rating">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        className={star <= activeRating ? 'active' : ''}
                        onClick={() => setReviewForm((form) => ({ ...form, rating: star }))}
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(0)}
                        aria-label={`${star} star${star === 1 ? '' : 's'}`}
                        aria-pressed={reviewForm.rating === star}
                      >
                        <Star size={26} fill={star <= activeRating ? 'currentColor' : 'none'} />
                      </button>
                    ))}
                    <span>{activeRating} / 5</span>
                  </div>

                  <label className="form-field">
                    <span>Review title <em>(optional)</em></span>
                    <input
                      type="text"
                      maxLength={120}
                      placeholder="Sum up your experience"
                      value={reviewForm.title}
                      onChange={(event) => setReviewForm((form) => ({ ...form, title: event.target.value }))}
                    />
                  </label>

                  <label className="form-field">
                    <span>Your review</span>
                    <textarea
                      rows={4}
                      maxLength={2000}
                      placeholder="What did you like or dislike? How did you use the product?"
                      value={reviewForm.comment}
                      onChange={(event) => setReviewForm((form) => ({ ...form, comment: event.target.value }))}
                      required
                    />
                  </label>

                  <div className="review-form-actions">
                    <button type="submit" className="btn btn-primary" disabled={reviewBusy}>
                      {reviewBusy ? 'Saving…' : editingId ? 'Save changes' : 'Submit review'}
                    </button>
                    {editingId ? (
                      <button type="button" className="btn btn-outline" onClick={resetReviewForm} disabled={reviewBusy}>
                        Cancel
                      </button>
                    ) : null}
                  </div>
                </form>
              ) : null}

              {!user ? (
                <div className="review-login-prompt">
                  <h3>Share your experience</h3>
                  <p>Log in with a customer account to rate and review this product.</p>
                  <Link
                    to="/login"
                    state={{ from: `/products/${product.id}`, message: 'Please log in to write a review.' }}
                    className="btn btn-primary"
                  >
                    Log in to review
                  </Link>
                </div>
              ) : null}

              {user && myReview && editingId !== myReview.id ? (
                <div className="review-login-prompt">
                  <h3>You reviewed this product</h3>
                  <p>You can edit or delete your review from the list.</p>
                </div>
              ) : null}

              {user && user.role === 'admin' ? (
                <div className="review-login-prompt">
                  <h3>Administrator account</h3>
                  <p>Only customer accounts can submit product reviews.</p>
                </div>
              ) : null}
            </div>

            <div className="reviews-list">
              {reviews.items.length === 0 ? (
                <div className="reviews-empty">
                  <Star size={28} aria-hidden="true" />
                  <h3>No reviews yet</h3>
                  <p>Be the first customer to review {product.name}.</p>
                </div>
              ) : (
                reviews.items.map((review) => (
                  <article key={review.id} className={`review-card ${review.user_id === user?.id ? 'review-mine' : ''}`}>
                    <div className="review-card-head">
                      <span className="avatar">{initials(review.user_name)}</span>
                      <div className="review-meta">
                        <strong>{review.user_name}</strong>
                        <span>
                          {formatDate(review.created_at)}
                          {review.updated_at && review.updated_at !== review.created_at ? ' · edited' : ''}
                        </span>
                      </div>
                      <StarRating value={review.rating} size={15} />
                    </div>
                    {review.title ? <h4>{review.title}</h4> : null}
                    <p>{review.comment}</p>
                    {review.user_id === user?.id ? (
                      <div className="review-card-actions">
                        <span className="badge badge-soft">Your review</span>
                        <button type="button" className="text-btn" onClick={() => startEditReview(review)}>
                          <Pencil size={14} /> Edit
                        </button>
                        <button
                          type="button"
                          className="text-btn text-danger"
                          onClick={() => deleteReview(review.id)}
                          disabled={deletingId === review.id}
                        >
                          <Trash2 size={14} /> {deletingId === review.id ? 'Deleting…' : 'Delete'}
                        </button>
                      </div>
                    ) : null}
                  </article>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      {/* ------------------------------------------------------ Related products */}
      {related.length > 0 ? (
        <section className="section section-tinted">
          <div className="container">
            <SectionHeader
              eyebrow="You may also like"
              title="Related products"
              text={`More from ${product.category?.name || 'this collection'}.`}
              linkTo={`/products?category=${product.category?.slug || ''}`}
              linkLabel="View category"
            />
            <div className="product-grid grid-4">
              {related.map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
