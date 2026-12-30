export const ORDER_STATUSES = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];

export const CUSTOMER_CANCELLABLE = ['Pending', 'Confirmed'];

// Same rules as the backend: which statuses an administrator can move to next.
export const ADMIN_TRANSITIONS = {
  Pending: ['Confirmed', 'Cancelled'],
  Confirmed: ['Processing', 'Cancelled'],
  Processing: ['Shipped', 'Cancelled'],
  Shipped: ['Delivered'],
  Delivered: [],
  Cancelled: [],
};

export const STATUS_FLOW = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered'];

const priceFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
});

export function formatPrice(value) {
  const numeric = Number(value);
  return priceFormatter.format(Number.isFinite(numeric) ? numeric : 0);
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function toDateInputValue(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatPaymentMethod(method) {
  return method === 'online' ? 'Online payment (Stripe)' : 'Cash on Delivery';
}

export function formatPaymentStatus(status) {
  const labels = {
    unpaid: 'Unpaid',
    pending: 'Payment pending',
    paid: 'Paid',
    refunded: 'Refunded',
    failed: 'Payment failed',
  };
  return labels[status] || status || '—';
}

export function formatAddress(order) {
  return [order.address, order.city, order.state, order.postal_code, order.country].filter(Boolean).join(', ');
}
