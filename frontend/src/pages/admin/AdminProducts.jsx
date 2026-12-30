import { useCallback, useEffect, useState } from 'react';
import { Box, Pencil, Plus, Search, Star, Trash2, Upload, X } from 'lucide-react';
import { adminService } from '../../services/adminService';
import { catalogService } from '../../services/catalogService';
import { getErrorMessage, resolveImageUrl } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { formatPrice } from '../../utils/format';
import Loader from '../../components/Loader';
import EmptyState from '../../components/EmptyState';
import Modal from '../../components/Modal';
import Pagination from '../../components/Pagination';
import useDocumentTitle from '../../hooks/useDocumentTitle';

const PAGE_SIZE = 8;

const EMPTY_FORM = {
  name: '',
  category_id: '',
  price: '',
  discount_price: '',
  stock: '0',
  is_featured: false,
  description: '',
  image_url: '',
};

function parseSpecifications(text) {
  const specs = {};
  text.split('\n').forEach((line) => {
    const index = line.indexOf(':');
    if (index > 0) {
      const key = line.slice(0, index).trim();
      const value = line.slice(index + 1).trim();
      if (key && value) specs[key] = value;
    }
  });
  return specs;
}

function specsToText(specifications) {
  return Object.entries(specifications || {})
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n');
}

export default function AdminProducts() {
  useDocumentTitle('Manage products');
  const toast = useToast();

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, pages: 0 });
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [stockFilter, setStockFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [specsText, setSpecsText] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    catalogService
      .getCategories()
      .then((data) => setCategories(data))
      .catch(() => setCategories([]));
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, page_size: PAGE_SIZE, stock_filter: stockFilter };
      if (searchQuery) params.search = searchQuery;
      if (categoryFilter) params.category_id = categoryFilter;
      const data = await adminService.getInventory(params);
      setProducts(data.items);
      setMeta({ total: data.total, page: data.page, pages: data.pages });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load products. Please try again.'));
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, [page, searchQuery, categoryFilter, stockFilter]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const handleSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim());
  };

  const clearFilters = () => {
    setSearchInput('');
    setSearchQuery('');
    setCategoryFilter('');
    setStockFilter('all');
    setPage(1);
  };

  const openAdd = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, category_id: categories[0]?.id ? String(categories[0].id) : '' });
    setSpecsText('Brand: ShopEase Select\nWarranty: 1 year');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (product) => {
    setEditing(product);
    setForm({
      name: product.name,
      category_id: String(product.category_id),
      price: String(product.price),
      discount_price: product.discount_price !== null && product.discount_price !== undefined ? String(product.discount_price) : '',
      stock: String(product.stock),
      is_featured: Boolean(product.is_featured),
      description: product.description,
      image_url: product.image_url,
    });
    setSpecsText(specsToText(product.specifications));
    setFormError('');
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving || uploading) return;
    setModalOpen(false);
    setEditing(null);
    setFormError('');
  };

  const updateField = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const handleImageUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setFormError('Image is too large. Maximum size is 5 MB.');
      return;
    }
    setUploading(true);
    setFormError('');
    try {
      const data = await adminService.uploadImage(file);
      setForm((current) => ({ ...current, image_url: data.image_url }));
      toast.success('Product image uploaded.');
    } catch (err) {
      const message = getErrorMessage(err, 'Could not upload the image.');
      setFormError(message);
      toast.error(message);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');

    const price = Number(form.price);
    const discountPrice = form.discount_price === '' ? null : Number(form.discount_price);
    const stock = Number(form.stock);
    const categoryId = Number(form.category_id);

    if (form.name.trim().length < 2) {
      setFormError('Product name must be at least 2 characters.');
      return;
    }
    if (!categoryId) {
      setFormError('Choose a category for this product.');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setFormError('Enter a valid price greater than 0.');
      return;
    }
    if (discountPrice !== null && (!Number.isFinite(discountPrice) || discountPrice <= 0 || discountPrice >= price)) {
      setFormError('Discount price must be greater than 0 and lower than the original price.');
      return;
    }
    if (!Number.isInteger(stock) || stock < 0) {
      setFormError('Stock must be a whole number of 0 or more.');
      return;
    }
    if (form.description.trim().length < 10) {
      setFormError('Description must be at least 10 characters.');
      return;
    }
    if (!form.image_url.trim()) {
      setFormError('Upload an image or paste an image URL.');
      return;
    }

    const payload = {
      name: form.name.trim(),
      category_id: categoryId,
      price,
      discount_price: discountPrice,
      stock,
      is_featured: Boolean(form.is_featured),
      description: form.description.trim(),
      image_url: form.image_url.trim(),
      specifications: parseSpecifications(specsText),
    };

    setSaving(true);
    try {
      if (editing) {
        await adminService.updateProduct(editing.id, payload);
        toast.success(`“${payload.name}” updated.`);
      } else {
        await adminService.createProduct(payload);
        toast.success(`“${payload.name}” added to the catalogue.`);
      }
      setModalOpen(false);
      setEditing(null);
      await loadProducts();
    } catch (err) {
      const message = getErrorMessage(err, 'Could not save the product. Please try again.');
      setFormError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (product) => {
    if (!window.confirm(`Delete “${product.name}”? Existing orders keep their history, but the product will be removed from the store.`)) {
      return;
    }
    setDeletingId(product.id);
    try {
      await adminService.deleteProduct(product.id);
      toast.success(`“${product.name}” deleted.`);
      if (products.length === 1 && page > 1) setPage((current) => current - 1);
      else await loadProducts();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete this product.'));
    } finally {
      setDeletingId(null);
    }
  };

  const hasFilters = Boolean(searchQuery || categoryFilter || stockFilter !== 'all');

  return (
    <div className="admin-page">
      <div className="admin-page-intro">
        <div>
          <h2>Products</h2>
          <p>{meta.total} product{meta.total === 1 ? '' : 's'} in the catalogue. Add, edit, price, discount or remove items.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openAdd}>
          <Plus size={18} aria-hidden="true" /> Add product
        </button>
      </div>

      <div className="admin-card">
        <div className="table-toolbar">
          <form className="table-search" onSubmit={handleSearch} role="search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search products by name"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              aria-label="Search products"
              maxLength={100}
            />
            {searchInput ? (
              <button type="button" className="icon-btn icon-btn-sm" onClick={() => setSearchInput('')} aria-label="Clear search text">
                <X size={15} />
              </button>
            ) : null}
            <button type="submit" className="btn btn-outline btn-sm">
              Search
            </button>
          </form>

          <div className="table-filters">
            <select
              value={categoryFilter}
              onChange={(event) => {
                setCategoryFilter(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by category"
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <select
              value={stockFilter}
              onChange={(event) => {
                setStockFilter(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by stock status"
            >
              <option value="all">All stock levels</option>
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
            <button type="button" className="btn btn-sm btn-outline" onClick={loadProducts}>
              Try again
            </button>
          </div>
        ) : null}

        {loading && !products.length && !error ? (
          <Loader label="Loading products…" />
        ) : !loading && !error && products.length === 0 ? (
          <EmptyState
            icon={Box}
            title={hasFilters ? 'No products match these filters' : 'No products in the catalogue'}
            text={hasFilters ? 'Try another search or clear the filters.' : 'Add your first product to start selling.'}
            actionLabel={hasFilters ? 'Clear filters' : 'Add product'}
            onAction={hasFilters ? clearFilters : openAdd}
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
                    <th>Stock</th>
                    <th>Rating</th>
                    <th>Actions</th>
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
                            <span className="cell-sub">
                              #{product.id}
                              {product.is_featured ? (
                                <span className="badge badge-soft badge-inline">
                                  <Star size={11} fill="currentColor" /> Featured
                                </span>
                              ) : null}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>{product.category?.name}</td>
                      <td>
                        <span className="cell-strong">{formatPrice(product.final_price)}</span>
                        {Number(product.price) > Number(product.final_price) ? (
                          <span className="cell-sub">
                            <s>{formatPrice(product.price)}</s> · -{product.discount_percent}%
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <span
                          className={`stock-pill ${
                            product.stock === 0 ? 'stock-pill-out' : product.stock <= 5 ? 'stock-pill-low' : 'stock-pill-ok'
                          }`}
                        >
                          {product.stock === 0 ? 'Out of stock' : `${product.stock} in stock`}
                        </span>
                      </td>
                      <td>
                        {Number(product.rating).toFixed(1)} <span className="cell-sub">({product.review_count})</span>
                      </td>
                      <td>
                        <div className="row-actions">
                          <button type="button" className="icon-btn" onClick={() => openEdit(product)} aria-label={`Edit ${product.name}`} title="Edit">
                            <Pencil size={17} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn icon-btn-danger"
                            onClick={() => handleDelete(product)}
                            disabled={deletingId === product.id}
                            aria-label={`Delete ${product.name}`}
                            title="Delete"
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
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
        open={modalOpen}
        onClose={closeModal}
        title={editing ? 'Edit product' : 'Add product'}
        subtitle={editing ? `Update “${editing.name}”` : 'Add a new item to the ShopEase catalogue'}
        size="lg"
      >
        <form className="modal-form" onSubmit={handleSubmit}>
          {formError ? (
            <div className="alert alert-error" role="alert">
              {formError}
            </div>
          ) : null}

          <div className="form-grid">
            <label className="form-field form-field-full">
              <span>Product name</span>
              <input
                type="text"
                value={form.name}
                onChange={updateField('name')}
                placeholder="e.g. Wireless Noise-Cancelling Headphones"
                required
                minLength={2}
                maxLength={200}
              />
            </label>

            <label className="form-field">
              <span>Category</span>
              <select value={form.category_id} onChange={updateField('category_id')} required>
                <option value="" disabled>
                  Select a category
                </option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>Stock quantity</span>
              <input type="number" min="0" step="1" value={form.stock} onChange={updateField('stock')} required />
            </label>

            <label className="form-field">
              <span>Original price (USD)</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={form.price}
                onChange={updateField('price')}
                placeholder="49.99"
                required
              />
            </label>

            <label className="form-field">
              <span>Discount price (USD) <em>(optional)</em></span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={form.discount_price}
                onChange={updateField('discount_price')}
                placeholder="Leave blank for no discount"
              />
              <small className="form-hint">Must be lower than the original price. Leave blank to remove a discount.</small>
            </label>

            <label className="form-field form-field-full">
              <span>Description</span>
              <textarea
                rows={4}
                value={form.description}
                onChange={updateField('description')}
                placeholder="Describe the product, its materials, features and who it is for."
                required
                minLength={10}
                maxLength={5000}
              />
            </label>

            <div className="form-field form-field-full">
              <span>Product image</span>
              <div className="image-upload-row">
                <div className="image-preview">
                  {form.image_url ? <img src={resolveImageUrl(form.image_url)} alt="Product preview" /> : <span>No image selected</span>}
                </div>
                <div className="image-upload-controls">
                  <label className={`btn btn-outline btn-sm upload-btn ${uploading ? 'disabled' : ''}`}>
                    <Upload size={15} aria-hidden="true" /> {uploading ? 'Uploading…' : 'Upload image'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={handleImageUpload}
                      disabled={uploading}
                    />
                  </label>
                  <input
                    type="text"
                    value={form.image_url}
                    onChange={updateField('image_url')}
                    placeholder="or paste /static/... or https://... image URL"
                    maxLength={500}
                  />
                  <small className="form-hint">JPEG, PNG, WebP or GIF. Maximum 5 MB.</small>
                </div>
              </div>
            </div>

            <label className="form-field form-field-full">
              <span>Specifications <em>(optional)</em></span>
              <textarea
                rows={4}
                value={specsText}
                onChange={(event) => setSpecsText(event.target.value)}
                placeholder={'Brand: Example\nWarranty: 1 year\nWeight: 250 g'}
              />
              <small className="form-hint">One specification per line in the format <code>Name: Value</code>.</small>
            </label>

            <label className="filter-check form-field-full">
              <input
                type="checkbox"
                checked={form.is_featured}
                onChange={(event) => setForm((current) => ({ ...current, is_featured: event.target.checked }))}
              />
              <span>Show this product in the Featured products section on the home page</span>
            </label>
          </div>

          <div className="modal-form-actions">
            <button type="button" className="btn btn-outline" onClick={closeModal} disabled={saving || uploading}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || uploading}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Add product'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
