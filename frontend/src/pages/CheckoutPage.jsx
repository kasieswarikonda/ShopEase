import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Banknote,
  Check,
  CreditCard,
  Lock,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { orderService } from '../services/orderService';
import { catalogService } from '../services/catalogService';
import { getErrorMessage, resolveImageUrl } from '../services/api';
import { formatPrice } from '../utils/format';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import useDocumentTitle from '../hooks/useDocumentTitle';

const INITIAL_FORM = {
  customer_name: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  state: '',
  postal_code: '',
  country: 'United States',
  notes: '',
};

export default function CheckoutPage() {
  useDocumentTitle('Checkout');
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const { items, loading: cartLoading, refreshCart, resetCart } = useCart();

  const [form, setForm] = useState({
    ...INITIAL_FORM,
    customer_name: user?.full_name || '',
    email: user?.email || '',
    phone: user?.phone || '',
  });
  const [summary, setSummary] = useState(null);
  const [config, setConfig] = useState({ online_payments_enabled: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState('');
  const [placing, setPlacing] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('cod');

  const loadCheckout = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [summaryData, configData] = await Promise.all([
        orderService.getSummary(),
        catalogService.getConfig().catch(() => ({ online_payments_enabled: false })),
      ]);
      setSummary(summaryData);
      setConfig(configData);
    } catch (err) {
      setSummary(null);
      setError(getErrorMessage(err, 'Could not load your checkout summary. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCheckout();
  }, [loadCheckout]);

  const updateField = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
  };

  const applyCoupon = async (event) => {
    event.preventDefault();
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponError('Enter a coupon code first.');
      return;
    }
    setCouponBusy(true);
    setCouponError('');
    try {
      const data = await orderService.applyCoupon(code);
      setSummary(data);
      setCouponInput('');
      toast.success(data.coupon_message || `Coupon ${data.coupon_code} applied.`);
    } catch (err) {
      const message = getErrorMessage(err, 'This coupon could not be applied.');
      setCouponError(message);
      toast.error(message);
    } finally {
      setCouponBusy(false);
    }
  };

  const removeCoupon = async () => {
    setCouponBusy(true);
    setCouponError('');
    try {
      const data = await orderService.getSummary();
      setSummary(data);
      toast.info('Coupon removed.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the order summary.'));
    } finally {
      setCouponBusy(false);
    }
  };

  const handlePlaceOrder = async (event) => {
    event.preventDefault();
    if (!summary) return;
    setPlacing(true);
    try {
      const payload = {
        customer_name: form.customer_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        postal_code: form.postal_code.trim(),
        country: form.country.trim(),
        notes: form.notes.trim() || null,
        payment_method: paymentMethod,
        coupon_code: summary.coupon_code || null,
      };
      const result = await orderService.placeOrder(payload);
      if (result.checkout_url) {
        // Real Stripe Checkout: the order stays pending until Stripe confirms payment.
        toast.info('Redirecting you to Stripe’s secure checkout…');
        window.location.assign(result.checkout_url);
        return;
      }
      resetCart();
      toast.success('Order placed successfully.');
      navigate(`/order-confirmation/${result.order.id}`, { replace: true });
    } catch (err) {
      const message = getErrorMessage(err, 'Could not place your order. Please try again.');
      toast.error(message);
      // Stock or cart may have changed; refresh both before the customer retries.
      try {
        await refreshCart();
        const data = await orderService.getSummary();
        setSummary(data);
      } catch {
        // The original error message is more useful than a refresh failure.
      }
    } finally {
      setPlacing(false);
    }
  };

  if (loading || cartLoading) {
    return (
      <div className="page-loading">
        <Loader label="Preparing your checkout…" />
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="container section">
        <div className="alert alert-error">
          <span>{error}</span>
          <button type="button" className="btn btn-sm btn-outline" onClick={loadCheckout}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!summary || items.length === 0) {
    return (
      <div className="container section">
        <EmptyState
          icon={ShoppingBag}
          title="Nothing to check out yet"
          text="Your cart is empty. Add a few products and come back to complete your order."
          actionLabel="Browse products"
          actionTo="/products"
        />
      </div>
    );
  }

  const onlineEnabled = Boolean(config.online_payments_enabled);

  return (
    <div className="checkout-page">
      <div className="page-banner">
        <div className="container">
          <span className="eyebrow">Almost there</span>
          <h1>Checkout</h1>
          <p>Enter your delivery details, review your order and place it securely.</p>
        </div>
      </div>

      <div className="container section section-tight-top">
        <form className="checkout-layout" onSubmit={handlePlaceOrder} noValidate={false}>
          <div className="checkout-main">
            {/* ------------------------------------------------- Customer details */}
            <section className="checkout-card">
              <div className="checkout-card-head">
                <span className="step-number">1</span>
                <div>
                  <h2>Delivery details</h2>
                  <p>Where should we send your order?</p>
                </div>
              </div>

              <div className="form-grid">
                <label className="form-field">
                  <span>Full name</span>
                  <input
                    type="text"
                    value={form.customer_name}
                    onChange={updateField('customer_name')}
                    required
                    minLength={2}
                    maxLength={120}
                    autoComplete="name"
                    placeholder="Your full name"
                  />
                </label>
                <label className="form-field">
                  <span>Email address</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={updateField('email')}
                    required
                    maxLength={255}
                    autoComplete="email"
                    placeholder="you@example.com"
                  />
                </label>
                <label className="form-field">
                  <span>Phone number</span>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={updateField('phone')}
                    required
                    minLength={7}
                    maxLength={20}
                    autoComplete="tel"
                    placeholder="+1 555 010 1234"
                  />
                </label>
                <label className="form-field">
                  <span>Country</span>
                  <input
                    type="text"
                    value={form.country}
                    onChange={updateField('country')}
                    required
                    minLength={2}
                    maxLength={100}
                    autoComplete="country-name"
                    placeholder="United States"
                  />
                </label>
                <label className="form-field form-field-full">
                  <span>Street address</span>
                  <input
                    type="text"
                    value={form.address}
                    onChange={updateField('address')}
                    required
                    minLength={5}
                    maxLength={255}
                    autoComplete="street-address"
                    placeholder="House number, street and apartment"
                  />
                </label>
                <label className="form-field">
                  <span>City</span>
                  <input
                    type="text"
                    value={form.city}
                    onChange={updateField('city')}
                    required
                    minLength={2}
                    maxLength={100}
                    autoComplete="address-level2"
                    placeholder="City"
                  />
                </label>
                <label className="form-field">
                  <span>State / Province</span>
                  <input
                    type="text"
                    value={form.state}
                    onChange={updateField('state')}
                    required
                    minLength={2}
                    maxLength={100}
                    autoComplete="address-level1"
                    placeholder="State"
                  />
                </label>
                <label className="form-field">
                  <span>Postal code</span>
                  <input
                    type="text"
                    value={form.postal_code}
                    onChange={updateField('postal_code')}
                    required
                    minLength={3}
                    maxLength={12}
                    autoComplete="postal-code"
                    placeholder="e.g. 78701"
                  />
                </label>
                <label className="form-field form-field-full">
                  <span>Order notes <em>(optional)</em></span>
                  <textarea
                    rows={3}
                    value={form.notes}
                    onChange={updateField('notes')}
                    maxLength={500}
                    placeholder="Delivery instructions, landmark or gift note"
                  />
                </label>
              </div>
              <p className="checkout-card-foot">
                <MapPin size={15} aria-hidden="true" /> We use these details only to deliver your order and send
                updates.
              </p>
            </section>

            {/* ---------------------------------------------------- Payment method */}
            <section className="checkout-card">
              <div className="checkout-card-head">
                <span className="step-number">2</span>
                <div>
                  <h2>Payment method</h2>
                  <p>Choose how you want to pay.</p>
                </div>
              </div>

              <div className="payment-options">
                <label className={`payment-option ${paymentMethod === 'cod' ? 'selected' : ''}`}>
                  <input
                    type="radio"
                    name="payment_method"
                    value="cod"
                    checked={paymentMethod === 'cod'}
                    onChange={() => setPaymentMethod('cod')}
                  />
                  <span className="payment-icon">
                    <Banknote size={22} aria-hidden="true" />
                  </span>
                  <span className="payment-copy">
                    <strong>Cash on Delivery</strong>
                    <span>Pay in cash when your order arrives at your door.</span>
                  </span>
                  {paymentMethod === 'cod' ? (
                    <span className="payment-check">
                      <Check size={16} aria-hidden="true" />
                    </span>
                  ) : null}
                </label>

                <label
                  className={`payment-option ${onlineEnabled ? '' : 'disabled'} ${paymentMethod === 'online' ? 'selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="payment_method"
                    value="online"
                    checked={paymentMethod === 'online'}
                    disabled={!onlineEnabled}
                    onChange={() => setPaymentMethod('online')}
                  />
                  <span className="payment-icon">
                    <CreditCard size={22} aria-hidden="true" />
                  </span>
                  <span className="payment-copy">
                    <strong>Pay online with Stripe {onlineEnabled ? '' : '(not enabled)'}</strong>
                    <span>
                      {onlineEnabled
                        ? 'You will be redirected to Stripe’s secure checkout to pay by card. Your order is confirmed only after Stripe confirms the payment.'
                        : 'Online payments are not enabled on this store. Cash on Delivery is available.'}
                    </span>
                  </span>
                  {paymentMethod === 'online' ? (
                    <span className="payment-check">
                      <Check size={16} aria-hidden="true" />
                    </span>
                  ) : null}
                </label>
              </div>

              <p className="checkout-card-foot">
                <Lock size={15} aria-hidden="true" /> We never store your card details. Online card payments, when
                enabled, are handled by Stripe.
              </p>
            </section>

            <div className="checkout-back">
              <Link to="/cart" className="text-link">
                ← Back to cart
              </Link>
            </div>
          </div>

          {/* ------------------------------------------------------ Order summary */}
          <aside className="summary-card checkout-summary" aria-label="Order summary">
            <h2>Order summary</h2>

            <div className="checkout-items">
              {items.map((item) => (
                <div key={item.id} className="checkout-item">
                  <span className="checkout-item-media">
                    <img src={resolveImageUrl(item.product.image_url)} alt="" />
                    <em>{item.quantity}</em>
                  </span>
                  <span className="checkout-item-name">{item.product.name}</span>
                  <strong>{formatPrice(item.line_total)}</strong>
                </div>
              ))}
            </div>

            <div className="coupon-box">
              {summary.coupon_code ? (
                <div className="coupon-applied">
                  <span className="coupon-applied-copy">
                    <Tag size={16} aria-hidden="true" />
                    <span>
                      <strong>{summary.coupon_code}</strong> applied
                    </span>
                  </span>
                  <button
                    type="button"
                    className="icon-btn icon-btn-danger icon-btn-sm"
                    onClick={removeCoupon}
                    disabled={couponBusy}
                    aria-label="Remove coupon"
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <form className="coupon-form" onSubmit={applyCoupon}>
                  <label htmlFor="coupon-code" className="sr-only">
                    Coupon code
                  </label>
                  <div className="coupon-input-row">
                    <Tag size={16} aria-hidden="true" />
                    <input
                      id="coupon-code"
                      type="text"
                      placeholder="Coupon code"
                      value={couponInput}
                      onChange={(event) => {
                        setCouponInput(event.target.value.toUpperCase());
                        setCouponError('');
                      }}
                      maxLength={30}
                      disabled={couponBusy}
                    />
                    <button type="submit" className="btn btn-outline btn-sm" disabled={couponBusy}>
                      {couponBusy ? 'Checking…' : 'Apply'}
                    </button>
                  </div>
                  {couponError ? <p className="field-error">{couponError}</p> : null}
                  <p className="coupon-hint">Try WELCOME10, SAVE20 or FLAT15.</p>
                </form>
              )}
            </div>

            <dl className="summary-lines">
              <div>
                <dt>Subtotal ({summary.item_count} item{summary.item_count === 1 ? '' : 's'})</dt>
                <dd>{formatPrice(summary.subtotal)}</dd>
              </div>
              {summary.savings > 0 ? (
                <div className="summary-savings">
                  <dt>Product savings</dt>
                  <dd>−{formatPrice(summary.savings)}</dd>
                </div>
              ) : null}
              {summary.coupon_discount > 0 ? (
                <div className="summary-savings">
                  <dt>Coupon ({summary.coupon_code})</dt>
                  <dd>−{formatPrice(summary.coupon_discount)}</dd>
                </div>
              ) : null}
              <div>
                <dt>Delivery</dt>
                <dd>{summary.delivery_fee > 0 ? formatPrice(summary.delivery_fee) : 'Free'}</dd>
              </div>
            </dl>

            <div className="summary-total">
              <span>Total</span>
              <strong>{formatPrice(summary.total)}</strong>
            </div>

            <button type="submit" className="btn btn-primary btn-lg full-width" disabled={placing}>
              {placing ? 'Placing your order…' : (
                <>
                  <ShieldCheck size={19} aria-hidden="true" /> Place order · {formatPrice(summary.total)}
                </>
              )}
            </button>

            <p className="summary-note">
              Final prices, discounts, delivery and stock are checked again on our server before your order is
              confirmed.
            </p>

            <div className="checkout-mini-trust">
              <span>
                <Truck size={16} aria-hidden="true" /> Free delivery over {formatPrice(summary.free_delivery_threshold)}
              </span>
              <span>
                <ShieldCheck size={16} aria-hidden="true" /> Secure &amp; protected
              </span>
            </div>
          </aside>
        </form>
      </div>
    </div>
  );
}
