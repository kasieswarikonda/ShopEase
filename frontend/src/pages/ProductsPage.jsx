import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PackageSearch, SlidersHorizontal, Star, X } from 'lucide-react';
import { catalogService } from '../services/catalogService';
import { getErrorMessage } from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatPrice } from '../utils/format';
import ProductCard from '../components/ProductCard';
import Pagination from '../components/Pagination';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import useDocumentTitle from '../hooks/useDocumentTitle';
import useLockBodyScroll from '../hooks/useLockBodyScroll';

const SORT_LABELS = {
  relevance: 'Recommended',
  popular: 'Most popular',
  best_seller: 'Best sellers',
  newest: 'Newest first',
  price_asc: 'Price: low to high',
  price_desc: 'Price: high to low',
  rating: 'Top rated',
};

const RATING_OPTIONS = [
  { value: '4', label: '4 stars & up' },
  { value: '3', label: '3 stars & up' },
  { value: '2', label: '2 stars & up' },
];

const PAGE_SIZE = 12;

export default function ProductsPage() {
  useDocumentTitle('Products');
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const queryString = searchParams.toString();

  const [products, setProducts] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, pages: 0 });
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const activeCategory = searchParams.get('category') || '';
  const activeSort = searchParams.get('sort') || 'relevance';
  const activeRating = searchParams.get('min_rating') || '';
  const minPriceParam = searchParams.get('min_price') || '';
  const maxPriceParam = searchParams.get('max_price') || '';
  const searchTerm = searchParams.get('search') || '';
  const featuredOnly = searchParams.get('featured') === 'true';
  const inStockOnly = searchParams.get('in_stock') === 'true';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);

  const [minPrice, setMinPrice] = useState(minPriceParam);
  const [maxPrice, setMaxPrice] = useState(maxPriceParam);

  useLockBodyScroll(filtersOpen);

  useEffect(() => {
    setMinPrice(minPriceParam);
    setMaxPrice(maxPriceParam);
  }, [minPriceParam, maxPriceParam]);

  useEffect(() => {
    let cancelled = false;
    catalogService
      .getCategories()
      .then((data) => {
        if (!cancelled) setCategories(data);
      })
      .catch(() => {
        if (!cancelled) setCategories([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const updateParams = useCallback(
    (updates, { resetPage = true } = {}) => {
      const next = new URLSearchParams(searchParams);
      Object.entries(updates).forEach(([key, value]) => {
        if (value === null || value === undefined || value === '') next.delete(key);
        else next.set(key, String(value));
      });
      if (resetPage) next.delete('page');
      setSearchParams(next);
    },
    [searchParams, setSearchParams],
  );

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, page_size: PAGE_SIZE };
      const allowed = ['search', 'category', 'min_price', 'max_price', 'min_rating', 'sort', 'featured', 'in_stock'];
      allowed.forEach((key) => {
        const value = searchParams.get(key);
        if (value !== null && value !== '') params[key] = value;
      });
      const data = await catalogService.getProducts(params);
      setProducts(data.items);
      setMeta({ total: data.total, page: data.page, pages: data.pages });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load products. Please try again.'));
      setProducts([]);
    } finally {
      setLoading(false);
    }
    // searchParams is represented by queryString so the effect reruns on any URL change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryString, page]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const activeCategoryObj = categories.find((category) => category.slug === activeCategory);

  const activeChips = useMemo(() => {
    const chips = [];
    if (searchTerm) chips.push({ key: 'search', label: `Search: “${searchTerm}”` });
    if (activeCategory) chips.push({ key: 'category', label: activeCategoryObj?.name || activeCategory });
    if (minPriceParam || maxPriceParam) {
      chips.push({
        key: 'price',
        label: `Price: ${minPriceParam ? formatPrice(minPriceParam) : '$0'} – ${maxPriceParam ? formatPrice(maxPriceParam) : 'Any'}`,
      });
    }
    if (activeRating) chips.push({ key: 'min_rating', label: `${activeRating}★ & up` });
    if (featuredOnly) chips.push({ key: 'featured', label: 'Featured only' });
    if (inStockOnly) chips.push({ key: 'in_stock', label: 'In stock only' });
    return chips;
  }, [searchTerm, activeCategory, activeCategoryObj, minPriceParam, maxPriceParam, activeRating, featuredOnly, inStockOnly]);

  const removeChip = (key) => {
    if (key === 'price') updateParams({ min_price: '', max_price: '' });
    else updateParams({ [key]: '' });
  };

  const clearFilters = () => {
    setSearchParams({});
    setMinPrice('');
    setMaxPrice('');
    setFiltersOpen(false);
  };

  const applyPrice = (event) => {
    event.preventDefault();
    const min = minPrice === '' ? null : Number(minPrice);
    const max = maxPrice === '' ? null : Number(maxPrice);
    if (min !== null && (Number.isNaN(min) || min < 0)) {
      toast.error('Enter a valid minimum price.');
      return;
    }
    if (max !== null && (Number.isNaN(max) || max < 0)) {
      toast.error('Enter a valid maximum price.');
      return;
    }
    if (min !== null && max !== null && min > max) {
      toast.error('Minimum price cannot be greater than maximum price.');
      return;
    }
    updateParams({ min_price: min === null ? '' : min, max_price: max === null ? '' : max });
  };

  const handlePageChange = (nextPage) => {
    updateParams({ page: nextPage > 1 ? nextPage : '' }, { resetPage: false });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const headingTitle = searchTerm ? `Results for “${searchTerm}”` : activeCategoryObj ? activeCategoryObj.name : 'All products';
  const headingText = activeCategoryObj?.description
    ? activeCategoryObj.description
    : searchTerm
      ? 'Showing products that match your search.'
      : 'Browse the full ShopEase catalogue. Use the filters to narrow things down.';

  const filterPanel = (
    <div className="filters-inner">
      <div className="filters-head">
        <h2>Filters</h2>
        <div className="filters-head-actions">
          {activeChips.length > 0 ? (
            <button type="button" className="text-btn" onClick={clearFilters}>
              Clear all
            </button>
          ) : null}
          <button
            type="button"
            className="icon-btn mobile-only"
            onClick={() => setFiltersOpen(false)}
            aria-label="Close filters"
          >
            <X size={20} />
          </button>
        </div>
      </div>

      <div className="filter-group">
        <h3>Category</h3>
        <div className="filter-options">
          <label className="filter-radio">
            <input
              type="radio"
              name="category"
              checked={!activeCategory}
              onChange={() => updateParams({ category: '' })}
            />
            <span>All categories</span>
          </label>
          {categories.map((category) => (
            <label key={category.id} className="filter-radio">
              <input
                type="radio"
                name="category"
                checked={activeCategory === category.slug}
                onChange={() => updateParams({ category: category.slug })}
              />
              <span>{category.name}</span>
              <em>{category.product_count}</em>
            </label>
          ))}
        </div>
      </div>

      <div className="filter-group">
        <h3>Price range</h3>
        <form className="price-form" onSubmit={applyPrice}>
          <div className="price-inputs">
            <label>
              <span>Min ($)</span>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="0"
                value={minPrice}
                onChange={(event) => setMinPrice(event.target.value)}
              />
            </label>
            <span className="price-dash">–</span>
            <label>
              <span>Max ($)</span>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="Any"
                value={maxPrice}
                onChange={(event) => setMaxPrice(event.target.value)}
              />
            </label>
          </div>
          <button type="submit" className="btn btn-outline btn-sm full-width">
            Apply price
          </button>
        </form>
      </div>

      <div className="filter-group">
        <h3>Customer rating</h3>
        <div className="filter-options">
          <label className="filter-radio">
            <input
              type="radio"
              name="rating"
              checked={!activeRating}
              onChange={() => updateParams({ min_rating: '' })}
            />
            <span>Any rating</span>
          </label>
          {RATING_OPTIONS.map((option) => (
            <label key={option.value} className="filter-radio">
              <input
                type="radio"
                name="rating"
                checked={activeRating === option.value}
                onChange={() => updateParams({ min_rating: option.value })}
              />
              <span className="rating-option">
                {Array.from({ length: Number(option.value) }, (_, index) => (
                  <Star key={index} size={13} fill="currentColor" aria-hidden="true" />
                ))}
                &amp; up
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="filter-group">
        <h3>More filters</h3>
        <label className="filter-check">
          <input
            type="checkbox"
            checked={featuredOnly}
            onChange={(event) => updateParams({ featured: event.target.checked ? 'true' : '' })}
          />
          <span>Featured products only</span>
        </label>
        <label className="filter-check">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(event) => updateParams({ in_stock: event.target.checked ? 'true' : '' })}
          />
          <span>In stock only</span>
        </label>
      </div>
    </div>
  );

  return (
    <div className="products-page">
      <div className="page-banner">
        <div className="container">
          <span className="eyebrow">Catalogue</span>
          <h1>{headingTitle}</h1>
          <p>{headingText}</p>
        </div>
      </div>

      <div className="container products-layout">
        <aside className={`filters-panel ${filtersOpen ? 'open' : ''}`} aria-label="Product filters">
          {filterPanel}
        </aside>
        {filtersOpen ? (
          <div className="filters-backdrop" role="presentation" onMouseDown={() => setFiltersOpen(false)} />
        ) : null}

        <section className="products-main" aria-label="Product results">
          <div className="products-toolbar">
            <div className="toolbar-left">
              <button
                type="button"
                className="btn btn-outline btn-sm mobile-only"
                onClick={() => setFiltersOpen(true)}
              >
                <SlidersHorizontal size={16} /> Filters
                {activeChips.length > 0 ? <span className="menu-count">{activeChips.length}</span> : null}
              </button>
              <span className="result-count">
                {loading && !products.length ? 'Loading products…' : `${meta.total} product${meta.total === 1 ? '' : 's'} found`}
              </span>
            </div>
            <label className="sort-control">
              <span>Sort by</span>
              <select
                value={activeSort}
                onChange={(event) => updateParams({ sort: event.target.value === 'relevance' ? '' : event.target.value })}
                aria-label="Sort products"
              >
                {Object.entries(SORT_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {activeChips.length > 0 ? (
            <div className="active-filters">
              {activeChips.map((chip) => (
                <button key={chip.key} type="button" className="filter-chip" onClick={() => removeChip(chip.key)}>
                  {chip.label} <X size={13} aria-hidden="true" />
                </button>
              ))}
              <button type="button" className="text-btn" onClick={clearFilters}>
                Clear all
              </button>
            </div>
          ) : null}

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
              icon={PackageSearch}
              title="No products match these filters"
              text="Try a different search, remove a filter or browse the full catalogue."
              actionLabel="Clear all filters"
              onAction={clearFilters}
            />
          ) : (
            <>
              <div className={`product-grid grid-3 ${loading ? 'is-refreshing' : ''}`}>
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
              <Pagination page={meta.page} pages={meta.pages} onChange={handlePageChange} />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
