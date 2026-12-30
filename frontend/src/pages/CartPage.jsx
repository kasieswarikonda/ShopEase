import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Minus, Plus, ShieldCheck, ShoppingBag, Trash2, Truck } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage, resolveImageUrl } from '../services/api';
import { formatPrice } from '../utils/format';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import useDocumentTitle from '../hooks/useDocumentTitle';

export default function CartPage() {
  useDocumentTitle('Shopping cart');
  const navigate = useNavigate();
  const toast = useToast();
  const { cart, items, count, loading, updateItem, removeItem, clearCart } = useCart();

  const [busyItem, setBusyItem] = useState(null);
  const [clearing, setClearing] = useState(false);

  const remainingForFreeDelivery = Math.max(0, Number(cart.free_delivery_threshold || 100) - Number(cart.subtotal || 0));
  const progress = Math.min(100, Math.round((Number(cart.subtotal || 0) / Number(cart.free_delivery_threshold || 100)) * 100));

  const changeQuantity = async (item, nextQuantity) => {
    if (nextQuantity < 1) return;
    if (nextQuantity > item.product.stock) {
      toast.error(`Only ${item.product.stock} unit(s) of ${item.product.name} are available.`);
      return;
    }
    setBusyItem(item.id);
    try {
      await updateItem(item.id, nextQuantity);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not update the quantity.'));
    } finally {
      setBusyItem(null);
    }
  };

  const handleRemove = async (item) => {
    setBusyItem(item.id);
    try {
      await removeItem(item.id);
      toast.info(`${item.product.name} removed from your cart.`);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not remove the item.'));
    } finally {
      setBusyItem(null);
    }
  };

  const handleClear = async () => {
    if (!window.confirm('Remove all items from your cart?')) return;
    setClearing(true);
    try {
      await clearCart();
      toast.info('Your cart is now empty.');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not clear your cart.'));
    } finally {
      setClearing(false);
    }
  };

  if (loading && !items.length) {
    return (
      <div className="page-loading">
        <Loader label="Loading your cart…" />
      </div>
    );
  }

  return (
    <div className="cart-page">
      <div className="page-banner">
        <div className="container">
          <span className="eyebrow">Your bag</span>
          <h1>Shopping cart</h1>
          <p>{count > 0 ? `You have ${count} item${count === 1 ? '' : 's'} ready to go.` : 'Your next great find is one click away.'}</p>
        </div>
      </div>

      <div className="container section section-tight-top">
        {items.length === 0 ? (
          <EmptyState
            icon={ShoppingBag}
            title="Your cart is empty"
            text="Explore the catalogue and add something you love. Your cart is saved to your account."
            actionLabel="Start shopping"
            actionTo="/products"
          />
        ) : (
          <div className="cart-layout">
            <div className="cart-items">
              <div className="cart-items-head">
                <span>{count} item{count === 1 ? '' : 's'} in your cart</span>
                <button type="button" className="text-btn text-danger" onClick={handleClear} disabled={clearing}>
                  <Trash2 size={15} /> {clearing ? 'Clearing…' : 'Clear cart'}
                </button>
              </div>

              {items.map((item) => {
                const product = item.product;
                const busy = busyItem === item.id;
                return (
                  <article key={item.id} className="cart-item">
                    <Link to={`/products/${product.id}`} className="cart-item-media" aria-label={`View ${product.name}`}>
                      <img src={resolveImageUrl(product.image_url)} alt={product.name} />
                    </Link>

                    <div className="cart-item-info">
                      <Link to={`/products?category=${product.category?.slug || ''}`} className="product-category">
                        {product.category?.name}
                      </Link>
                      <h3>
                        <Link to={`/products/${product.id}`}>{product.name}</Link>
                      </h3>
                      <div className="cart-item-prices">
                        <span className="price-current">{formatPrice(item.unit_price)}</span>
                        {Number(product.price) > Number(item.unit_price) ? (
                          <span className="price-original">{formatPrice(product.price)}</span>
                        ) : null}
                      </div>
                      {product.stock <= 0 ? (
                        <span className="cart-stock-note stock-out">Out of stock. Remove this item to continue.</span>
                      ) : product.stock <= 5 ? (
                        <span className="cart-stock-note stock-low">Only {product.stock} left in stock</span>
                      ) : null}
                    </div>

                    <div className="cart-item-controls">
                      <div className="qty-control qty-small" aria-label={`Quantity for ${product.name}`}>
                        <button
                          type="button"
                          onClick={() => changeQuantity(item, item.quantity - 1)}
                          disabled={busy || item.quantity <= 1}
                          aria-label="Decrease quantity"
                        >
                          <Minus size={15} />
                        </button>
                        <span>{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => changeQuantity(item, item.quantity + 1)}
                          disabled={busy || item.quantity >= product.stock}
                          aria-label="Increase quantity"
                        >
                          <Plus size={15} />
                        </button>
                      </div>
                      <span className="cart-line-total">{formatPrice(item.line_total)}</span>
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        onClick={() => handleRemove(item)}
                        disabled={busy}
                        aria-label={`Remove ${product.name} from cart`}
                        title="Remove item"
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </article>
                );
              })}

              <div className="cart-continue">
                <Link to="/products" className="text-link">
                  ← Continue shopping
                </Link>
              </div>
            </div>

            <aside className="summary-card" aria-label="Order summary">
              <h2>Order summary</h2>

              <div className="delivery-progress">
                <div className="delivery-progress-copy">
                  <Truck size={17} aria-hidden="true" />
                  {remainingForFreeDelivery <= 0 ? (
                    <span>You unlocked <strong>free delivery</strong>.</span>
                  ) : (
                    <span>
                      Add <strong>{formatPrice(remainingForFreeDelivery)}</strong> more for free delivery.
                    </span>
                  )}
                </div>
                <div className="progress-track" aria-hidden="true">
                  <span style={{ width: `${progress}%` }} />
                </div>
              </div>

              <dl className="summary-lines">
                <div>
                  <dt>Subtotal</dt>
                  <dd>{formatPrice(cart.subtotal)}</dd>
                </div>
                {cart.savings > 0 ? (
                  <div className="summary-savings">
                    <dt>Product savings</dt>
                    <dd>−{formatPrice(cart.savings)}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>Delivery</dt>
                  <dd>{cart.delivery_fee > 0 ? formatPrice(cart.delivery_fee) : 'Free'}</dd>
                </div>
              </dl>

              <div className="summary-total">
                <span>Total</span>
                <strong>{formatPrice(cart.total)}</strong>
              </div>

              <p className="summary-note">Have a coupon? You can apply it on the checkout page.</p>

              <button type="button" className="btn btn-primary btn-lg full-width" onClick={() => navigate('/checkout')}>
                Proceed to checkout <ArrowRight size={18} aria-hidden="true" />
              </button>

              <div className="summary-trust">
                <ShieldCheck size={17} aria-hidden="true" /> Secure checkout · Cash on Delivery available
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
