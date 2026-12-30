import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Box, PackageCheck, Search, Warehouse, X } from 'lucide-react';
import { adminService } from '../../services/adminService';
import { getErrorMessage, resolveImageUrl } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { formatPrice } from '../../utils/format';
import Loader from '../../components/Loader';
import EmptyState from '../../components/EmptyState';
import Modal from '../../components/Modal';
import Pagination from '../../components/Pagination';
import useDocumentTitle from '../../hooks/useDocumentTitle';

const PAGE_SIZE = 8;
const FILTERS = ['all', 'in', 'low', 'out'];

export default function AdminInventory() {
  useDocumentTitle('Inventory');
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const initialFilter = FILTERS.includes(searchParams.get('filter')) ? searchParams.get('filter') : 'all';

  const [products, setProducts] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, pages: 0 });
  const [counts, setCounts] = useState({ low_stock_count: 0, out_of_stock_count: 0, total_products: 0, threshold: 5 });
  const [page, setPage] = useState(1);
  const [stockFilter, setStockFilter] = useState(initialFilter);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editing, setEditing] = useState(null);
  const [stockValue, setStockValue] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, page_size: PAGE_SIZE, stock_filter: stockFilter };
      if (searchQuery) params.search = searchQuery;
      const data = await adminService.getInventory(params);
      setProducts(data.items);
      setMeta({ total: data.total, page: data.page, pages: data.pages });
      setCounts({
        low_stock_count: data.low_stock_count,
        out_of_stock_count: data.out_of_stock_count,
        total_products: data.total_products,
        threshold: data.low_stock_threshold,
      });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load inventory. Please try again.'));
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, [page, stockFilter, searchQuery]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  const handleSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim());
  };

  const clearFilters = () => {
    setSearchInput('');
    setSearchQuery('');
    setStockFilter('all');
    setPage(1);
  };

  const openStockModal = (product) => {
    setEditing(product);
    setStockValue(String(product.stock));
    setFormError('');
  };

  const closeStockModal = () => {
    if (saving) return;
    setEditing(null);
    setFormError('');
  };

  const saveStock = async (event) => {
    event.preventDefault();
    setFormError('');
    const stock = Number(stockValue);
    if (stockValue === '' || !Number.isInteger(stock) || stock < 0) {
      setFormError('Stock must be a whole number of 0 or more.');
      return;
    }
    setSaving(true);
    try {
      const updated = await adminService.updateStock(editing.id, stock);
      toast.success(`Stock for “${updated.name}” updated to ${updated.stock}.`);
      setEditing(null);
      await loadInventory();
    } catch (err) {
      const message = getErrorMessage(err, 'Could not update stock. Please try again.');
      setFormError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const hasFilters = Boolean(searchQuery || stockFilter !== 'all');

  return (
    <div className="admin-page">
      <div className="admin-page-intro">
        <div>
          <h2>Inventory</h2>
          <p>Stock levels update automatically when orders are placed or cancelled. Restock products here.</p>
        </div>
      </div>

      <div className="stat-grid stat-grid-small">
        <article className="mini-stat stat-blue">
          <span className="stat-icon">
            <Box size={19} aria-hidden="true" />
          </span>
          <div>
            <span className="stat-label">Total products</span>
            <strong>{counts.total_products}</strong>
          </div>
        </article>
        <article className="mini-stat stat-amber">
          <span className="stat-icon">
            <AlertTriangle size={19} aria-hidden="true" />
          </span>
          <div>
            <span className="stat-label">Low stock (1–{counts.threshold})</span>
            <strong>{counts.low_stock_count}</strong>
          </div>
        </article>
        <article className="mini-stat stat-red">
          <span className="stat-icon">
            <X size={19} aria-hidden="true" />
          </span>
          <div>
            <span className="stat-label">Out of stock</span>
            <strong>{counts.out_of_stock_count}</strong>
          </div>
        </article>
        <article className="mini-stat stat-green">
          <span className="stat-icon">
            <PackageCheck size={19} aria-hidden="true" />
          </span>
          <div>
            <span className="stat-label">Healthy stock</span>
            <strong>{Math.max(0, counts.total_products - counts.low_stock_count - counts.out_of_stock_count)}</strong>
          </div>
        </article>
      </div>

      <div className="alert alert-info">
        <Warehouse size={18} aria-hidden="true" />
        <span>
          Overselling is prevented: cart quantities are checked against stock, and checkout validates and decrements
          stock on the server before an order is created.
        </span>
      </div>

      <div className="admin-card">
        <div className="table-toolbar">
          <form className="table-search" onSubmit={handleSearch} role="search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search inventory by product name"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              aria-label="Search inventory"
              maxLength={100}
            />
            {searchInput ? (
              <button
                type="button"
                className="icon-btn icon-btn-sm"
                onClick={() => {
                  setSearchInput('');
                  setSearchQuery('');
                  setPage(1);
                }}
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            ) : null}
            <button type="submit" className="btn btn-outline btn-sm">
              Search
            </button>
          </form>

          <div className="table-filters">
            <select
              value={stockFilter}
              onChange={(event) => {
                setStockFilter(event.target.value);
                setPage(1);
              }}
              aria-label="Filter inventory by stock status"
            >
              <option value="all">All products</option>
              <option value="in">In stock</option>
              <option value="low">Low stock</option>
              <option value="out">Out of stock</option>
            </select>
            {hasFilters ? (
              <button type="button" className="text-btn" onClick={clearFilters}>
                Clear filters
              </button>
            ) : null}
          </div>
        </div>

        {error ? (
          <div className="alert alert-error">
            <span>{error}</span>
            <button type="button" className="btn btn-sm btn-outline" onClick={loadInventory}>
              Try again
            </button>
          </div>
        ) : null}

        {loading && !products.length && !error ? (
          <Loader label="Loading inventory…" />
        ) : !loading && !error && products.length === 0 ? (
          <EmptyState
            icon={Warehouse}
            title="No products match these filters"
            text="Try another search or stock filter."
            actionLabel="Clear filters"
            onAction={clearFilters}
          />
        ) : (
          <>
            <div className={`table-wrap ${loading ? 'is-refreshing' : ''}`}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Category</th>
                    <th>Price</th>
                    <th>Stock quantity</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product) => (
                    <tr key={product.id}>
                      <td>
                        <div className="product-cell">
                          <img src={resolveImageUrl(product.image_url)} alt="" />
                          <div>
                            <span className="cell-strong">{product.name}</span>
                            <span className="cell-sub">Product #{product.id}</span>
                          </div>
                        </div>
                      </td>
                      <td>{product.category?.name}</td>
                      <td>{formatPrice(product.final_price)}</td>
                      <td className="cell-strong">{product.stock}</td>
                      <td>
                        <span
                          className={`stock-pill ${
                            product.stock === 0 ? 'stock-pill-out' : product.stock <= counts.threshold ? 'stock-pill-low' : 'stock-pill-ok'
                          }`}
                        >
                          {product.stock === 0
                            ? 'Out of stock'
                            : product.stock <= counts.threshold
                              ? 'Low stock'
                              : 'In stock'}
                        </span>
                      </td>
                      <td>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => openStockModal(product)}>
                          Update stock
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
        open={Boolean(editing)}
        onClose={closeStockModal}
        title="Update stock"
        subtitle={editing ? editing.name : ''}
      >
        {editing ? (
          <form className="modal-form" onSubmit={saveStock}>
            {formError ? (
              <div className="alert alert-error" role="alert">
                {formError}
              </div>
            ) : null}

            <div className="stock-modal-product">
              <img src={resolveImageUrl(editing.image_url)} alt="" />
              <div>
                <strong>{editing.name}</strong>
                <span>{editing.category?.name} · {formatPrice(editing.final_price)}</span>
                <span>Current stock: {editing.stock}</span>
              </div>
            </div>

            <label className="form-field">
              <span>New stock quantity</span>
              <input
                type="number"
                min="0"
                step="1"
                value={stockValue}
                onChange={(event) => setStockValue(event.target.value)}
                required
                autoFocus
              />
              <small className="form-hint">
                Enter the total number of units available. Setting this to {counts.threshold} or less triggers a
                low-stock alert for administrators; 0 marks the product as out of stock.
              </small>
            </label>

            <div className="stock-modal-actions">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setStockValue('0')}
                disabled={saving}
              >
                Set to 0 (out of stock)
              </button>
            </div>

            <div className="modal-form-actions">
              <button type="button" className="btn btn-outline" onClick={closeStockModal} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save stock'}
              </button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
