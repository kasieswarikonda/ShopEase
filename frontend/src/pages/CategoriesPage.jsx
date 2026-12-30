import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { catalogService } from '../services/catalogService';
import { getErrorMessage, resolveImageUrl } from '../services/api';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import Newsletter from '../components/Newsletter';
import useDocumentTitle from '../hooks/useDocumentTitle';

export default function CategoriesPage() {
  useDocumentTitle('Categories');
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await catalogService.getCategories();
      setCategories(data);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load categories. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  return (
    <div className="categories-page">
      <div className="page-banner page-banner-rich">
        <div className="container">
          <span className="eyebrow">
            <Sparkles size={14} aria-hidden="true" /> Collections
          </span>
          <h1>Shop by category</h1>
          <p>Six thoughtfully edited departments. Find exactly what you need, faster.</p>
        </div>
      </div>

      <section className="section">
        <div className="container">
          {loading ? (
            <Loader label="Loading categories…" />
          ) : error ? (
            <div className="alert alert-error">
              <span>{error}</span>
              <button type="button" className="btn btn-sm btn-outline" onClick={loadCategories}>
                Try again
              </button>
            </div>
          ) : categories.length === 0 ? (
            <EmptyState
              icon={Sparkles}
              title="No categories yet"
              text="The store team has not added any categories."
              actionLabel="Browse all products"
              actionTo="/products"
            />
          ) : (
            <div className="categories-grid">
              {categories.map((category, index) => (
                <article key={category.id} className={`category-tile ${index === 0 || index === 5 ? 'category-tile-wide' : ''}`}>
                  <Link to={`/products?category=${category.slug}`} className="category-tile-media" aria-label={`Shop ${category.name}`}>
                    <img src={resolveImageUrl(category.image_url)} alt={category.name} loading="lazy" />
                    <span className="category-tile-count">{category.product_count} products</span>
                  </Link>
                  <div className="category-tile-body">
                    <h2>
                      <Link to={`/products?category=${category.slug}`}>{category.name}</Link>
                    </h2>
                    <p>{category.description || 'Explore this collection on ShopEase.'}</p>
                    <Link to={`/products?category=${category.slug}`} className="text-link">
                      Explore {category.name} <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <Newsletter />
    </div>
  );
}
