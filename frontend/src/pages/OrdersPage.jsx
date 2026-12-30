import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Eye, Package, Search, X } from 'lucide-react';
import { orderService } from '../services/orderService';
import { getErrorMessage, resolveImageUrl } from '../services/api';
import { useToast } from '../context/ToastContext';
import {
  CUSTOMER_CANCELLABLE,
  ORDER_STATUSES,
  formatDate,
  formatPrice,
} from '../utils/format';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import Pagination from '../components/Pagination';
import useDocumentTitle from '../hooks/useDocumentTitle';

const PAGE_SIZE = 5;

export default function OrdersPage() {
  useDocumentTitle('My orders');
  const toast = useToast();

  const [orders, setOrders] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, pages: 0 });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cancellingId, setCancellingId] = useState(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, page_size: PAGE_SIZE };
      if (statusFilter) params.status = statusFilter;
      if (searchQuery) params.search = searchQuery;
      const data = await orderService.listMyOrders(params);
      setOrders(data.items);
      setMeta({ total: data.total, page: data.page, pages: data.pages });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load your orders. Please try again.'));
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

  const handleStatusChange = (event) => {
    setStatusFilter(event.target.value);
    setPage(1);
  };

  const handleCancel = async (order) => {
    const ok = window.confirm(
      `Cancel order ${order.order_number}? Any reserved stock will be released and eligible payments are refunded.`,
    );
    if (!ok) return;
    setCancellingId(order.id);
    try {
      const updated = await orderService.cancelOrder(order.id);
      setOrders((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      toast.success(`Order ${order.order_number} has been cancelled.`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not cancel this order.'));
    } finally {
      setCancellingId(null);
    }
  };

  const hasFilters = Boolean(statusFilter || searchQuery);

  return (
    <div className="orders-page">
      <div className="page-banner">
        <div className="container">
          <span className="eyebrow">Your purchases</span>
          <h1>My orders</h1>
          <p>Track deliveries, view past orders and manage cancellations in one place.</p>
        </div>
      </div>

      <div className="container section section-tight-top">
        <div className="orders-toolbar">
          <div className="orders-tabs" role="group" aria-label="Filter orders by status">
            <button
              type="button"
              className={`chip-btn ${statusFilter === '' ? 'active' : ''}`}
              onClick={() => {
                setStatusFilter('');
                setPage(1);
              }}
            >
              All orders
            </button>
            {ORDER_STATUSES.map((status) => (
              <button
                key={status}
                type="button"
                className={`chip-btn ${statusFilter === status ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter(status);
                  setPage(1);
                }}
              >
                {status}
              </button>
            ))}
          </div>

          <form className="table-search" onSubmit={handleSearch} role="search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search by order number"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              aria-label="Search orders by order number"
              maxLength={60}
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
          <Loader label="Loading your orders…" />
        ) : !loading && !error && orders.length === 0 ? (
          <EmptyState
            icon={Package}
            title={hasFilters ? 'No orders match these filters' : 'You have not placed any orders yet'}
            text={
              hasFilters
                ? 'Try another status or clear the search to see all of your orders.'
                : 'When you place an order, it will appear here with live tracking updates.'
            }
            actionLabel={hasFilters ? 'Clear filters' : 'Start shopping'}
            onAction={
              hasFilters
                ? () => {
                    setStatusFilter('');
                    setSearchInput('');
                    setSearchQuery('');
                    setPage(1);
                  }
                : undefined
            }
            actionTo={hasFilters ? undefined : '/products'}
          />
        ) : (
          <>
            <div className={`orders-list ${loading ? 'is-refreshing' : ''}`}>
              {orders.map((order) => {
                const canCancel = CUSTOMER_CANCELLABLE.includes(order.status);
                const totalItems = order.items.reduce((sum, item) => sum + item.quantity, 0);
                return (
                  <article key={order.id} className="order-card">
                    <div className="order-card-head">
                      <div>
                        <span className="order-number-label">Order</span>
                        <h2>{order.order_number}</h2>
                        <span className="order-date">Placed on {formatDate(order.created_at)}</span>
                      </div>
                      <div className="order-card-head-right">
                        <StatusBadge status={order.status} />
                        <div className="order-total">
                          <span>{totalItems} item{totalItems === 1 ? '' : 's'}</span>
                          <strong>{formatPrice(order.total)}</strong>
                        </div>
                      </div>
                    </div>

                    <div className="order-card-body">
                      <div className="order-thumbs" aria-label="Products in this order">
                        {order.items.slice(0, 4).map((item) => (
                          <Link
                            key={item.id}
                            to={item.product_id ? `/products/${item.product_id}` : `/orders/${order.id}`}
                            className="order-thumb"
                            title={item.product_name}
                          >
                            <img src={resolveImageUrl(item.product_image)} alt={item.product_name} />
                          </Link>
                        ))}
                        {order.items.length > 4 ? <span className="order-thumb-more">+{order.items.length - 4}</span> : null}
                      </div>
                      <div className="order-item-names">
                        {order.items.slice(0, 3).map((item) => (
                          <span key={item.id}>
                            {item.product_name} <em>× {item.quantity}</em>
                          </span>
                        ))}
                        {order.items.length > 3 ? <span>and {order.items.length - 3} more…</span> : null}
                      </div>
                    </div>

                    <div className="order-card-foot">
                      <span className="order-payment">
                        {order.payment_method === 'online' ? 'Paid online' : 'Cash on Delivery'} · {order.payment_status}
                      </span>
                      <div className="order-actions">
                        {canCancel ? (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm text-danger"
                            onClick={() => handleCancel(order)}
                            disabled={cancellingId === order.id}
                          >
                            {cancellingId === order.id ? 'Cancelling…' : 'Cancel order'}
                          </button>
                        ) : null}
                        <Link to={`/orders/${order.id}`} className="btn btn-primary btn-sm">
                          <Eye size={16} aria-hidden="true" /> View &amp; track <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            <Pagination page={meta.page} pages={meta.pages} onChange={setPage} />
          </>
        )}
      </div>
    </div>
  );
}
