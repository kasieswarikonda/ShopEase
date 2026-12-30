import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardList, Eye, Search, X } from 'lucide-react';
import { adminService } from '../../services/adminService';
import { getErrorMessage, resolveImageUrl } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import {
  ADMIN_TRANSITIONS,
  ORDER_STATUSES,
  formatAddress,
  formatDateTime,
  formatPaymentMethod,
  formatPaymentStatus,
  formatPrice,
} from '../../utils/format';
import Loader from '../../components/Loader';
import EmptyState from '../../components/EmptyState';
import Modal from '../../components/Modal';
import StatusBadge from '../../components/StatusBadge';
import Pagination from '../../components/Pagination';
import useDocumentTitle from '../../hooks/useDocumentTitle';

const PAGE_SIZE = 8;

export default function AdminOrders() {
  useDocumentTitle('Manage orders');
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const initialSearch = searchParams.get('search') || '';

  const [orders, setOrders] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, pages: 0 });
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderLoading, setOrderLoading] = useState(false);
  const [newStatus, setNewStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState('');

  // Read a new ?search= value when arriving from the dashboard.
  useEffect(() => {
    const querySearch = searchParams.get('search') || '';
    if (querySearch) {
      setSearchInput(querySearch);
      setSearchQuery(querySearch);
      setPage(1);
    }
  }, [searchParams]);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, page_size: PAGE_SIZE };
      if (statusFilter) params.status = statusFilter;
      if (searchQuery) params.search = searchQuery;
      const data = await adminService.getOrders(params);
      setOrders(data.items);
      setMeta({ total: data.total, page: data.page, pages: data.pages });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load orders. Please try again.'));
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, searchQuery]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim());
  };

  const clearSearch = () => {
    setSearchInput('');
    setSearchQuery('');
    setPage(1);
  };

  const selectStatus = (status) => {
    setStatusFilter(status);
    setPage(1);
  };

  const openOrder = async (order) => {
    setSelectedOrder(order);
    setOrderLoading(true);
    setNewStatus('');
    setStatusNote('');
    setUpdateError('');
    try {
      const fresh = await adminService.getOrder(order.id);
      setSelectedOrder(fresh);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not refresh the order details.'));
    } finally {
      setOrderLoading(false);
    }
  };

  const closeModal = () => {
    if (updating) return;
    setSelectedOrder(null);
    setNewStatus('');
    setStatusNote('');
    setUpdateError('');
  };

  const handleUpdateStatus = async (event) => {
    event.preventDefault();
    if (!selectedOrder || !newStatus) {
      setUpdateError('Choose the next status for this order.');
      return;
    }
    if (
      newStatus === 'Cancelled' &&
      !window.confirm(
        `Cancel order ${selectedOrder.order_number}? Stock will be restored and any paid online amount will be refunded through Stripe.`,
      )
    ) {
      return;
    }
    setUpdating(true);
    setUpdateError('');
    try {
      const updated = await adminService.updateOrderStatus(selectedOrder.id, {
        status: newStatus,
        note: statusNote.trim() || null,
      });
      setSelectedOrder(updated);
      setNewStatus('');
      setStatusNote('');
      toast.success(`Order ${updated.order_number} is now ${updated.status}.`);
      await loadOrders();
    } catch (err) {
      const message = getErrorMessage(err, 'Could not update the order status.');
      setUpdateError(message);
      toast.error(message);
    } finally {
      setUpdating(false);
    }
  };

  const hasFilters = Boolean(statusFilter || searchQuery);
  const nextStatuses = selectedOrder ? ADMIN_TRANSITIONS[selectedOrder.status] || [] : [];

  return (
    <div className="admin-page">
      <div className="admin-page-intro">
        <div>
          <h2>Orders</h2>
          <p>Search, review and move customer orders through fulfilment. Only the next valid status is offered.</p>
        </div>
      </div>

      <div className="admin-card">
        <div className="table-toolbar">
          <form className="table-search" onSubmit={handleSearch} role="search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Order number, customer or email"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              aria-label="Search orders"
              maxLength={100}
            />
            {searchInput ? (
              <button type="button" className="icon-btn icon-btn-sm" onClick={clearSearch} aria-label="Clear search">
                <X size={15} />
              </button>
            ) : null}
            <button type="submit" className="btn btn-outline btn-sm">
              Search
            </button>
          </form>
          <div className="table-filters">
            <select value={statusFilter} onChange={(event) => selectStatus(event.target.value)} aria-label="Filter by order status">
              <option value="">All statuses</option>
              {ORDER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
            {hasFilters ? (
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  setStatusFilter('');
                  clearSearch();
                }}
              >
                Clear filters
              </button>
            ) : null}
          </div>
        </div>

        <div className="orders-tabs admin-tabs" role="group" aria-label="Filter orders by status">
          <button type="button" className={`chip-btn ${statusFilter === '' ? 'active' : ''}`} onClick={() => selectStatus('')}>
            All
          </button>
          {ORDER_STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              className={`chip-btn ${statusFilter === status ? 'active' : ''}`}
              onClick={() => selectStatus(status)}
            >
              {status}
            </button>
          ))}
        </div>

        {error ? (
          <div className="alert alert-error">
            <span>{error}</span>
            <button type="button" className="btn btn-sm btn-outline" onClick={loadOrders}>
              Try again
            </button>
          </div>
        ) : null}

        {loading && !orders.length && !error ? (
          <Loader label="Loading orders…" />
        ) : !loading && !error && orders.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title={hasFilters ? 'No orders match these filters' : 'No orders yet'}
            text={hasFilters ? 'Try another status or search term.' : 'Orders will appear here when customers check out.'}
            actionLabel={hasFilters ? 'Clear filters' : undefined}
            onAction={
              hasFilters
                ? () => {
                    setStatusFilter('');
                    clearSearch();
                  }
                : undefined
            }
          />
        ) : (
          <>
            <div className={`table-wrap ${loading ? 'is-refreshing' : ''}`}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Customer</th>
                    <th>Date</th>
                    <th>Items</th>
                    <th>Total</th>
                    <th>Payment</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <span className="cell-strong">{order.order_number}</span>
                        <span className="cell-sub">#{order.id}</span>
                      </td>
                      <td>
                        <span className="cell-strong">{order.customer_name}</span>
                        <span className="cell-sub">{order.email}</span>
                      </td>
                      <td>{formatDateTime(order.created_at)}</td>
                      <td>{order.items.reduce((sum, item) => sum + item.quantity, 0)}</td>
                      <td className="cell-strong">{formatPrice(order.total)}</td>
                      <td>
                        <span className="cell-strong">{order.payment_method === 'online' ? 'Online' : 'COD'}</span>
                        <span className="cell-sub">{formatPaymentStatus(order.payment_status)}</span>
                      </td>
                      <td>
                        <StatusBadge status={order.status} />
                      </td>
                      <td>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => openOrder(order)}>
                          <Eye size={15} aria-hidden="true" /> View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={meta.page} pages={meta.pages} onChange={setPage} />
          </>
        )}
      </div>

      <Modal
        open={Boolean(selectedOrder)}
        onClose={closeModal}
        title={selectedOrder ? `Order ${selectedOrder.order_number}` : 'Order'}
        subtitle={selectedOrder ? `Placed ${formatDateTime(selectedOrder.created_at)}` : ''}
        size="lg"
      >
        {selectedOrder ? (
          <div className="order-modal">
            {orderLoading ? <Loader label="Refreshing order details…" /> : null}
            {updateError ? (
              <div className="alert alert-error" role="alert">
                {updateError}
              </div>
            ) : null}

            <div className="order-modal-top">
              <div>
                <span className="detail-label">Current status</span>
                <StatusBadge status={selectedOrder.status} />
              </div>
              <div>
                <span className="detail-label">Payment</span>
                <strong>
                  {formatPaymentMethod(selectedOrder.payment_method)} · {formatPaymentStatus(selectedOrder.payment_status)}
                </strong>
              </div>
              <div>
                <span className="detail-label">Order total</span>
                <strong>{formatPrice(selectedOrder.total)}</strong>
              </div>
            </div>

            <div className="order-modal-grid">
              <section>
                <h4>Customer &amp; delivery</h4>
                <div className="address-block">
                  <strong>{selectedOrder.customer_name}</strong>
                  <span>{formatAddress(selectedOrder)}</span>
                  <span>{selectedOrder.phone}</span>
                  <span>{selectedOrder.email}</span>
                </div>
                {selectedOrder.notes ? (
                  <p className="order-note">
                    <strong>Order note:</strong> {selectedOrder.notes}
                  </p>
                ) : null}
              </section>
              <section>
                <h4>Items</h4>
                <div className="order-modal-items">
                  {selectedOrder.items.map((item) => (
                    <div key={item.id} className="order-modal-item">
                      <img src={resolveImageUrl(item.product_image)} alt="" />
                      <div>
                        <strong>{item.product_name}</strong>
                        <span>
                          {item.quantity} × {formatPrice(item.unit_price)}
                        </span>
                      </div>
                      <span>{formatPrice(item.line_total)}</span>
                    </div>
                  ))}
                </div>
                <dl className="summary-lines">
                  <div>
                    <dt>Subtotal</dt>
                    <dd>{formatPrice(selectedOrder.subtotal)}</dd>
                  </div>
                  {Number(selectedOrder.discount) > 0 ? (
                    <div className="summary-savings">
                      <dt>Coupon {selectedOrder.coupon_code ? `(${selectedOrder.coupon_code})` : ''}</dt>
                      <dd>−{formatPrice(selectedOrder.discount)}</dd>
                    </div>
                  ) : null}
                  <div>
                    <dt>Delivery</dt>
                    <dd>{Number(selectedOrder.delivery_fee) > 0 ? formatPrice(selectedOrder.delivery_fee) : 'Free'}</dd>
                  </div>
                </dl>
                <div className="summary-total">
                  <span>Total</span>
                  <strong>{formatPrice(selectedOrder.total)}</strong>
                </div>
              </section>
            </div>

            <section className="order-modal-status">
              <h4>Update status</h4>
              {nextStatuses.length === 0 ? (
                <p className="muted">
                  This order is {selectedOrder.status}. No further status changes are allowed.
                </p>
              ) : (
                <form className="status-update-form" onSubmit={handleUpdateStatus}>
                  <label className="form-field">
                    <span>Move order to</span>
                    <select value={newStatus} onChange={(event) => setNewStatus(event.target.value)} required>
                      <option value="">Select next status</option>
                      {nextStatuses.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                    <small className="form-hint">
                      {selectedOrder.payment_method === 'online' && selectedOrder.payment_status !== 'paid'
                        ? 'Online payment is still pending. Cancelling is the only available action.'
                        : 'Cancelling restores stock and refunds paid online orders automatically.'}
                    </small>
                  </label>
                  <label className="form-field">
                    <span>Note for the customer <em>(optional)</em></span>
                    <input
                      type="text"
                      value={statusNote}
                      onChange={(event) => setStatusNote(event.target.value)}
                      maxLength={300}
                      placeholder="e.g. Left our warehouse with UPS"
                    />
                  </label>
                  <button
                    type="submit"
                    className={`btn ${newStatus === 'Cancelled' ? 'btn-danger' : 'btn-primary'}`}
                    disabled={updating || !newStatus}
                  >
                    {updating ? 'Updating…' : newStatus === 'Cancelled' ? 'Cancel order' : 'Update status'}
                  </button>
                </form>
              )}
              {selectedOrder.payment_method === 'online' && selectedOrder.payment_status !== 'paid' && nextStatuses.includes('Cancelled') ? (
                <p className="form-hint order-modal-hint">
                  Payment is pending. The customer will see the change in their order tracking immediately.
                </p>
              ) : null}
            </section>

            <section className="order-modal-activity">
              <h4>Activity</h4>
              <ol className="activity-list">
                {[...(selectedOrder.events || [])].reverse().map((event) => (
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
        ) : null}
      </Modal>
    </div>
  );
}
