import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CircleX,
  Clock,
  CreditCard,
  MapPin,
  Package,
  RefreshCw,
  ShoppingBag,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { orderService } from '../services/orderService';
import { getErrorMessage, resolveImageUrl } from '../services/api';
import {
  CUSTOMER_CANCELLABLE,
  STATUS_FLOW,
  formatAddress,
  formatDateTime,
  formatPaymentMethod,
  formatPaymentStatus,
  formatPrice,
} from '../utils/format';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import useDocumentTitle from '../hooks/useDocumentTitle';

function buildSteps(order) {
  const eventMap = Object.fromEntries((order.events || []).map((event) => [event.status, event]));
  if (order.status === 'Cancelled') {
    return (order.events || []).map((event, index, list) => ({
      key: `${event.status}-${event.id}`,
      label: event.status,
      state: event.status === 'Cancelled' ? 'cancelled' : 'done',
      date: event.created_at,
      note: event.note,
      isLast: index === list.length - 1,
    }));
  }
  const currentIndex = STATUS_FLOW.indexOf(order.status);
  return STATUS_FLOW.map((step, index) => {
    const event = eventMap[step];
    const reached = Boolean(event) || index < currentIndex;
    const isCurrent = step === order.status;
    return {
      key: step,
      label: step,
      state: isCurrent ? 'active' : reached ? 'done' : 'upcoming',
      date: event?.created_at || null,
      note: event?.note || null,
      isLast: index === STATUS_FLOW.length - 1,
    };
  });
}

export default function OrderTrackingPage() {
  const { orderId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const toast = useToast();
  const sessionId = searchParams.get('session_id');
  const paymentFlag = searchParams.get('payment');

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  useDocumentTitle(order ? `Order ${order.order_number}` : 'Track order');

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await orderService.trackOrder(orderId);
      setOrder(data);
    } catch (err) {
      setOrder(null);
      setError(getErrorMessage(err, 'Could not load this order.'));
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  // Handle the return from Stripe Checkout (success or cancel).
  useEffect(() => {
    if (paymentFlag === 'cancelled') {
      toast.info('Online payment was cancelled. Your order is still pending, and you can cancel it if you wish.');
      setSearchParams({}, { replace: true });
      return;
    }
    if (!sessionId) return;
    let cancelled = false;
    setVerifying(true);
    orderService
      .verifyPayment(sessionId)
      .then((result) => {
        if (cancelled) return;
        setOrder(result.order);
        if (result.paid) toast.success(result.message);
        else toast.info(result.message);
      })
      .catch((err) => {
        if (!cancelled) toast.error(getErrorMessage(err, 'Could not verify the online payment with Stripe.'));
      })
      .finally(() => {
        if (!cancelled) {
          setVerifying(false);
          setSearchParams({}, { replace: true });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, paymentFlag, setSearchParams, toast]);

  const handleCancel = async () => {
    if (!order) return;
    setCancelling(true);
    try {
      const updated = await orderService.cancelOrder(order.id, cancelReason.trim() || undefined);
      setOrder(updated);
      setCancelOpen(false);
      setCancelReason('');
      toast.success(`Order ${order.order_number} has been cancelled. Stock has been restored.`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not cancel this order.'));
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="page-loading">
        <Loader label="Loading order tracking…" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="container section">
        <EmptyState
          icon={Package}
          title="Order not found"
          text={error || 'This order does not exist or does not belong to your account.'}
          actionLabel="Back to my orders"
          actionTo="/orders"
        />
      </div>
    );
  }

  const steps = buildSteps(order);
  const isOwner = user?.id === order.user_id;
  const canCancel = isOwner && CUSTOMER_CANCELLABLE.includes(order.status);
  const paymentPending = order.payment_method === 'online' && order.payment_status === 'pending';

  return (
    <div className="tracking-page">
      <div className="container section">
        <Link to="/orders" className="text-link tracking-back">
          <ArrowLeft size={16} aria-hidden="true" /> Back to my orders
        </Link>

        <div className="tracking-head">
          <div>
            <span className="eyebrow">Order tracking</span>
            <h1>Order {order.order_number}</h1>
            <p>
              Placed on {formatDateTime(order.created_at)} · Last updated {formatDateTime(order.updated_at)}
            </p>
          </div>
          <div className="tracking-head-actions">
            <StatusBadge status={order.status} />
            <button type="button" className="btn btn-outline btn-sm" onClick={loadOrder}>
              <RefreshCw size={15} aria-hidden="true" /> Refresh
            </button>
          </div>
        </div>

        {verifying ? (
          <div className="alert alert-info">
            <RefreshCw size={17} aria-hidden="true" />
            <span>Confirming your payment with Stripe…</span>
          </div>
        ) : null}

        {paymentPending ? (
          <div className="alert alert-warning">
            <AlertTriangle size={18} aria-hidden="true" />
            <span>
              Online payment is still pending for this order. It will be confirmed automatically after Stripe
              confirms your payment. You can cancel the order while it is Pending.
            </span>
          </div>
        ) : null}

        {order.status === 'Cancelled' ? (
          <div className="alert alert-error">
            <CircleX size={18} aria-hidden="true" />
            <span>
              This order was cancelled on {formatDateTime(order.cancelled_at)}. Reserved stock has been returned to
              our inventory
              {order.payment_status === 'refunded' ? ', and your online payment has been refunded.' : '.'}
            </span>
          </div>
        ) : null}

        {/* -------------------------------------------------------- Order progress */}
        <section className="tracking-panel">
          <h2>Delivery progress</h2>
          <div className={`tracking-steps ${order.status === 'Cancelled' ? 'tracking-steps-cancelled' : ''}`}>
            {steps.map((step) => (
              <div key={step.key} className={`tracking-step step-${step.state}`}>
                <div className="tracking-step-top">
                  <span className="tracking-step-dot">
                    {step.state === 'done' || step.state === 'active' ? (
                      step.state === 'cancelled' ? (
                        <X size={16} />
                      ) : (
                        <Check size={16} />
                      )
                    ) : step.state === 'cancelled' ? (
                      <X size={16} />
                    ) : (
                      <Clock size={15} />
                    )}
                  </span>
                  {!step.isLast ? <span className="tracking-step-line" aria-hidden="true" /> : null}
                </div>
                <div className="tracking-step-copy">
                  <strong>{step.label}</strong>
                  <span>{step.date ? formatDateTime(step.date) : 'Waiting'}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="tracking-grid">
          {/* ------------------------------------------------------------ Items */}
          <section className="tracking-panel">
            <h2>
              <ShoppingBag size={19} aria-hidden="true" /> Items in this order
            </h2>
            <div className="tracking-items">
              {order.items.map((item) => (
                <div key={item.id} className="tracking-item">
                  {item.product_id ? (
                    <Link to={`/products/${item.product_id}`} className="tracking-item-media">
                      <img src={resolveImageUrl(item.product_image)} alt={item.product_name} />
                    </Link>
                  ) : (
                    <span className="tracking-item-media">
                      <img src={resolveImageUrl(item.product_image)} alt={item.product_name} />
                    </span>
                  )}
                  <div className="tracking-item-info">
                    {item.product_id ? (
                      <Link to={`/products/${item.product_id}`}>
                        <strong>{item.product_name}</strong>
                      </Link>
                    ) : (
                      <strong>{item.product_name}</strong>
                    )}
                    <span>
                      Qty {item.quantity} × {formatPrice(item.unit_price)}
                    </span>
                  </div>
                  <strong className="tracking-item-total">{formatPrice(item.line_total)}</strong>
                </div>
              ))}
            </div>

            <dl className="summary-lines tracking-summary">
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
              <span>Total</span>
              <strong>{formatPrice(order.total)}</strong>
            </div>
          </section>

          <div className="tracking-side">
            {/* -------------------------------------------------------- Address */}
            <section className="tracking-panel">
              <h2>
                <MapPin size={19} aria-hidden="true" /> Delivery address
              </h2>
              <div className="address-block">
                <strong>{order.customer_name}</strong>
                <span>{formatAddress(order)}</span>
                <span>{order.phone}</span>
                <span>{order.email}</span>
              </div>
              {order.notes ? (
                <p className="order-note">
                  <strong>Note:</strong> {order.notes}
                </p>
              ) : null}
            </section>

            {/* -------------------------------------------------------- Payment */}
            <section className="tracking-panel">
              <h2>
                <CreditCard size={19} aria-hidden="true" /> Payment
              </h2>
              <dl className="detail-list">
                <div>
                  <dt>Method</dt>
                  <dd>{formatPaymentMethod(order.payment_method)}</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>{formatPaymentStatus(order.payment_status)}</dd>
                </div>
                <div>
                  <dt>Amount</dt>
                  <dd>{formatPrice(order.total)}</dd>
                </div>
              </dl>
            </section>

            {canCancel ? (
              <button type="button" className="btn btn-outline btn-danger-outline full-width" onClick={() => setCancelOpen(true)}>
                <CircleX size={17} aria-hidden="true" /> Cancel this order
              </button>
            ) : null}
            {isOwner && order.status === 'Processing' ? (
              <p className="tracking-cancel-note">
                This order is already being prepared and can no longer be cancelled online.
              </p>
            ) : null}
          </div>
        </div>

        {/* --------------------------------------------------------- Timeline log */}
        <section className="tracking-panel">
          <h2>Order activity</h2>
          <ol className="activity-list">
            {[...(order.events || [])].reverse().map((event) => (
              <li key={event.id} className={`activity-item activity-${event.status.toLowerCase()}`}>
                <span className="activity-dot" aria-hidden="true" />
                <div>
                  <strong>{event.status}</strong>
                  <span>{formatDateTime(event.created_at)}</span>
                  {event.note ? <p>{event.note}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <Modal
        open={cancelOpen}
        onClose={() => {
          if (!cancelling) {
            setCancelOpen(false);
            setCancelReason('');
          }
        }}
        title="Cancel this order?"
        subtitle={`Order ${order.order_number} · ${formatPrice(order.total)}`}
        footer={
          <>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setCancelOpen(false);
                setCancelReason('');
              }}
              disabled={cancelling}
            >
              Keep my order
            </button>
            <button type="button" className="btn btn-danger" onClick={handleCancel} disabled={cancelling}>
              {cancelling ? 'Cancelling…' : 'Cancel order'}
            </button>
          </>
        }
      >
        <p>
          Cancelling releases your reserved items back to stock. If you paid online, the refund goes back to your
          original payment method through Stripe.
        </p>
        <label className="form-field">
          <span>Reason <em>(optional)</em></span>
          <textarea
            rows={3}
            maxLength={300}
            placeholder="Tell us why you are cancelling (optional)"
            value={cancelReason}
            onChange={(event) => setCancelReason(event.target.value)}
          />
        </label>
      </Modal>
    </div>
  );
}
