import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, CreditCard, MapPin, PackageCheck, ShoppingBag } from 'lucide-react';
import { orderService } from '../services/orderService';
import { getErrorMessage, resolveImageUrl } from '../services/api';
import {
  formatAddress,
  formatDateTime,
  formatPaymentMethod,
  formatPaymentStatus,
  formatPrice,
} from '../utils/format';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import useDocumentTitle from '../hooks/useDocumentTitle';

export default function OrderConfirmationPage() {
  useDocumentTitle('Order confirmed');
  const { orderId } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await orderService.getOrder(orderId);
      setOrder(data);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load your order confirmation.'));
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  if (loading) {
    return (
      <div className="page-loading">
        <Loader label="Loading your order…" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="container section">
        <EmptyState
          icon={ShoppingBag}
          title="Order not available"
          text={error || 'We could not find this order in your account.'}
          actionLabel="View my orders"
          actionTo="/orders"
        />
      </div>
    );
  }

  return (
    <div className="confirmation-page">
      <div className="container section">
        <div className="confirmation-card">
          <span className="confirmation-icon" aria-hidden="true">
            <CheckCircle2 size={40} />
          </span>
          <span className="eyebrow">Order confirmed</span>
          <h1>Thank you, {order.customer_name.split(' ')[0]}!</h1>
          <p className="confirmation-lead">
            Your order has been placed successfully. We have added a confirmation to your notifications and will
            keep you updated as it moves.
          </p>

          <div className="confirmation-meta">
            <div>
              <span>Order number</span>
              <strong>{order.order_number}</strong>
            </div>
            <div>
              <span>Order date</span>
              <strong>{formatDateTime(order.created_at)}</strong>
            </div>
            <div>
              <span>Total paid / due</span>
              <strong>{formatPrice(order.total)}</strong>
            </div>
            <div>
              <span>Payment</span>
              <strong>
                {formatPaymentMethod(order.payment_method)} · {formatPaymentStatus(order.payment_status)}
              </strong>
            </div>
          </div>

          <div className="confirmation-grid">
            <section className="confirmation-panel">
              <h2>
                <PackageCheck size={19} aria-hidden="true" /> Items in this order
              </h2>
              <div className="confirmation-items">
                {order.items.map((item) => (
                  <div key={item.id} className="confirmation-item">
                    <img src={resolveImageUrl(item.product_image)} alt={item.product_name} />
                    <div>
                      <strong>{item.product_name}</strong>
                      <span>
                        Qty {item.quantity} × {formatPrice(item.unit_price)}
                      </span>
                    </div>
                    <span>{formatPrice(item.line_total)}</span>
                  </div>
                ))}
              </div>
              <dl className="summary-lines">
                <div>
                  <dt>Subtotal</dt>
                  <dd>{formatPrice(order.subtotal)}</dd>
                </div>
                {Number(order.discount) > 0 ? (
                  <div className="summary-savings">
                    <dt>Coupon discount{order.coupon_code ? ` (${order.coupon_code})` : ''}</dt>
                    <dd>−{formatPrice(order.discount)}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>Delivery</dt>
                  <dd>{Number(order.delivery_fee) > 0 ? formatPrice(order.delivery_fee) : 'Free'}</dd>
                </div>
              </dl>
              <div className="summary-total">
                <span>Order total</span>
                <strong>{formatPrice(order.total)}</strong>
              </div>
            </section>

            <section className="confirmation-panel">
              <h2>
                <MapPin size={19} aria-hidden="true" /> Delivery address
              </h2>
              <div className="address-block">
                <strong>{order.customer_name}</strong>
                <span>{formatAddress(order)}</span>
                <span>
                  {order.phone} · {order.email}
                </span>
              </div>
              {order.notes ? (
                <p className="order-note">
                  <strong>Order note:</strong> {order.notes}
                </p>
              ) : null}
              <div className="confirmation-payment">
                <CreditCard size={18} aria-hidden="true" />
                <span>
                  <strong>{formatPaymentMethod(order.payment_method)}</strong>
                  {order.payment_method === 'cod'
                    ? 'Please keep the exact amount ready at delivery.'
                    : 'Your payment is handled securely by Stripe.'}
                </span>
              </div>
            </section>
          </div>

          <div className="confirmation-actions">
            <Link to={`/orders/${order.id}`} className="btn btn-primary btn-lg">
              Track your order <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <Link to="/products" className="btn btn-outline btn-lg">
              Continue shopping
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
