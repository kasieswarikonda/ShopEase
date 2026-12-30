import { useCallback, useEffect, useState } from 'react';
import { Eye, Search, UserCheck, Users, UserX, X } from 'lucide-react';
import { adminService } from '../../services/adminService';
import { getErrorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { formatDate, formatDateTime, formatPrice } from '../../utils/format';
import Loader from '../../components/Loader';
import EmptyState from '../../components/EmptyState';
import Modal from '../../components/Modal';
import StatusBadge from '../../components/StatusBadge';
import Pagination from '../../components/Pagination';
import useDocumentTitle from '../../hooks/useDocumentTitle';

const PAGE_SIZE = 8;

function initials(name = '') {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export default function AdminCustomers() {
  useDocumentTitle('Customers');
  const toast = useToast();

  const [customers, setCustomers] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, pages: 0 });
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState(null);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, page_size: PAGE_SIZE };
      if (searchQuery) params.search = searchQuery;
      const data = await adminService.getCustomers(params);
      setCustomers(data.items);
      setMeta({ total: data.total, page: data.page, pages: data.pages });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load customers. Please try again.'));
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  }, [page, searchQuery]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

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

  const openCustomer = async (customer) => {
    setSelected(customer);
    setDetailLoading(true);
    try {
      const detail = await adminService.getCustomer(customer.id);
      setSelected(detail);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load the customer details.'));
    } finally {
      setDetailLoading(false);
    }
  };

  const closeModal = () => {
    if (statusBusyId) return;
    setSelected(null);
  };

  const toggleStatus = async (customer) => {
    const activating = !customer.is_active;
    const ok = window.confirm(
      activating
        ? `Reactivate ${customer.full_name}'s account? They will be able to log in and shop again.`
        : `Deactivate ${customer.full_name}'s account? They will be signed out and cannot log in or place new orders.`,
    );
    if (!ok) return;
    setStatusBusyId(customer.id);
    try {
      const updated = await adminService.setCustomerStatus(customer.id, activating);
      setCustomers((current) => current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)));
      setSelected((current) => (current && current.id === updated.id ? { ...current, ...updated } : current));
      toast.success(activating ? `${updated.full_name}'s account is active again.` : `${updated.full_name}'s account has been deactivated.`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update this customer account.'));
    } finally {
      setStatusBusyId(null);
    }
  };

  return (
    <div className="admin-page">
      <div className="admin-page-intro">
        <div>
          <h2>Customers</h2>
          <p>{meta.total} registered customer{meta.total === 1 ? '' : 's'}. View profiles, order history and account status.</p>
        </div>
      </div>

      <div className="admin-card">
        <div className="table-toolbar">
          <form className="table-search" onSubmit={handleSearch} role="search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search name, username or email"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              aria-label="Search customers"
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
          {searchQuery ? (
            <div className="table-filters">
              <span className="result-count">Showing matches for “{searchQuery}”</span>
              <button type="button" className="text-btn" onClick={clearSearch}>
                Clear search
              </button>
            </div>
          ) : null}
        </div>

        {error ? (
          <div className="alert alert-error">
            <span>{error}</span>
            <button type="button" className="btn btn-sm btn-outline" onClick={loadCustomers}>
              Try again
            </button>
          </div>
        ) : null}

        {loading && !customers.length && !error ? (
          <Loader label="Loading customers…" />
        ) : !loading && !error && customers.length === 0 ? (
          <EmptyState
            icon={Users}
            title={searchQuery ? 'No customers match that search' : 'No customers yet'}
            text={searchQuery ? 'Try a different name, username or email.' : 'New registrations will appear here.'}
            actionLabel={searchQuery ? 'Clear search' : undefined}
            onAction={searchQuery ? clearSearch : undefined}
          />
        ) : (
          <>
            <div className={`table-wrap ${loading ? 'is-refreshing' : ''}`}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Contact</th>
                    <th>Joined</th>
                    <th>Orders</th>
                    <th>Total spent</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr key={customer.id}>
                      <td>
                        <div className="person-cell">
                          <span className="avatar avatar-sm">{initials(customer.full_name)}</span>
                          <div>
                            <span className="cell-strong">{customer.full_name}</span>
                            <span className="cell-sub">@{customer.username}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="cell-strong">{customer.email}</span>
                        <span className="cell-sub">{customer.phone || 'No phone added'}</span>
                      </td>
                      <td>{formatDate(customer.created_at)}</td>
                      <td>{customer.order_count}</td>
                      <td className="cell-strong">{formatPrice(customer.total_spent)}</td>
                      <td>
                        <span className={`stock-pill ${customer.is_active ? 'stock-pill-ok' : 'stock-pill-out'}`}>
                          {customer.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => openCustomer(customer)}>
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
        open={Boolean(selected)}
        onClose={closeModal}
        title={selected ? selected.full_name : 'Customer'}
        subtitle={selected ? `@${selected.username} · joined ${formatDate(selected.created_at)}` : ''}
        size="lg"
        footer={
          selected ? (
            <>
              <button type="button" className="btn btn-outline" onClick={closeModal} disabled={Boolean(statusBusyId)}>
                Close
              </button>
              <button
                type="button"
                className={`btn ${selected.is_active ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => toggleStatus(selected)}
                disabled={statusBusyId === selected.id}
              >
                {selected.is_active ? <UserX size={17} aria-hidden="true" /> : <UserCheck size={17} aria-hidden="true" />}
                {statusBusyId === selected.id
                  ? 'Updating…'
                  : selected.is_active
                    ? 'Deactivate account'
                    : 'Reactivate account'}
              </button>
            </>
          ) : null
        }
      >
        {selected ? (
          <div className="customer-modal">
            {!selected.is_active ? (
              <div className="alert alert-warning">
                This account is deactivated. The customer cannot log in or place new orders.
              </div>
            ) : null}

            <div className="customer-modal-stats">
              <div>
                <span>Orders placed</span>
                <strong>{selected.order_count}</strong>
              </div>
              <div>
                <span>Total spent</span>
                <strong>{formatPrice(selected.total_spent)}</strong>
              </div>
              <div>
                <span>Last order</span>
                <strong>{selected.last_order_at ? formatDate(selected.last_order_at) : 'No orders yet'}</strong>
              </div>
              <div>
                <span>Account status</span>
                <strong>{selected.is_active ? 'Active' : 'Inactive'}</strong>
              </div>
            </div>

            <section>
              <h4>Contact details</h4>
              <dl className="detail-list">
                <div>
                  <dt>Email</dt>
                  <dd>{selected.email}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{selected.phone || 'Not provided'}</dd>
                </div>
                <div>
                  <dt>Username</dt>
                  <dd>@{selected.username}</dd>
                </div>
                <div>
                  <dt>Member since</dt>
                  <dd>{formatDateTime(selected.created_at)}</dd>
                </div>
              </dl>
            </section>

            <section>
              <h4>Order history</h4>
              {detailLoading && !selected.orders ? (
                <Loader label="Loading order history…" />
              ) : selected.orders && selected.orders.length > 0 ? (
                <div className="table-wrap">
                  <table className="data-table data-table-compact">
                    <thead>
                      <tr>
                        <th>Order</th>
                        <th>Date</th>
                        <th>Items</th>
                        <th>Total</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.orders.map((order) => (
                        <tr key={order.id}>
                          <td className="cell-strong">{order.order_number}</td>
                          <td>{formatDate(order.created_at)}</td>
                          <td>{order.items.reduce((sum, item) => sum + item.quantity, 0)}</td>
                          <td>{formatPrice(order.total)}</td>
                          <td>
                            <StatusBadge status={order.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">This customer has not placed any orders yet.</p>
              )}
            </section>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
