import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Headphones,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Truck,
} from 'lucide-react';
import { catalogService } from '../services/catalogService';
import { getErrorMessage, resolveImageUrl } from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatPrice } from '../utils/format';
import ProductCard from '../components/ProductCard';
import SectionHeader from '../components/SectionHeader';
import Newsletter from '../components/Newsletter';
import useDocumentTitle from '../hooks/useDocumentTitle';

const BENEFITS = [
  {
    icon: Truck,
    title: 'Free delivery over $100',
    text: 'Fast, tracked shipping on every order. A flat $9.99 below $100.',
  },
  {
    icon: ShieldCheck,
    title: 'Safe, secure checkout',
    text: 'Encrypted payments and the option to pay cash when your order arrives.',
  },
  {
    icon: RotateCcw,
    title: '30-day returns',
    text: 'Changed your mind? Our support team makes returns simple and stress-free.',
  },
  {
    icon: Headphones,
    title: 'Real people, real help',
    text: 'Questions about a product or order? We are here Monday to Saturday.',
  },
];

function ProductSkeleton() {
  return (
    <div className="product-card skeleton-card" aria-hidden="true">
      <div className="skeleton skeleton-media" />
      <div className="product-card-body">
        <div className="skeleton skeleton-line short" />
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line medium" />
        <div className="skeleton skeleton-button" />
      </div>
    </div>
  );
}

export default function HomePage() {
  useDocumentTitle(null);
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();

  const [featured, setFeatured] = useState([]);
  const [popular, setPopular] = useState([]);
  const [newArrivals, setNewArrivals] = useState([]);
  const [bestSellers, setBestSellers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHome = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [featuredRes, popularRes, newRes, bestRes, categoryRes] = await Promise.all([
        catalogService.getProducts({ featured: true, page_size: 8, sort: 'popular' }),
        catalogService.getProducts({ page_size: 4, sort: 'popular' }),
        catalogService.getProducts({ page_size: 4, sort: 'newest' }),
        catalogService.getProducts({ page_size: 4, sort: 'best_seller' }),
        catalogService.getCategories(),
      ]);
      setFeatured(featuredRes.items);
      setPopular(popularRes.items);
      setNewArrivals(newRes.items);
      setBestSellers(bestRes.items);
      setCategories(categoryRes);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load the store right now. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  // Show a one-time message after a redirect from a protected page.
  useEffect(() => {
    if (location.state?.flash) {
      toast.info(location.state.flash);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate, toast]);

  const heroMain = featured[0];
  const heroSide = featured.slice(1, 3);
  const categoryBySlug = Object.fromEntries(categories.map((category) => [category.slug, category]));
  const homeCategory = categoryBySlug['home-kitchen'];
  const fashionCategory = categoryBySlug['fashion'];
  const productCount = categories.reduce((sum, category) => sum + (category.product_count || 0), 0);

  return (
    <div className="home-page">
      {/* ---------------------------------------------------------------- Hero */}
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="eyebrow">
              <Sparkles size={14} aria-hidden="true" /> New season · Curated for everyday
            </span>
            <h1>
              Shop smarter.
              <br />
              <em>Live better.</em>
            </h1>
            <p className="hero-lead">
              From smart tech to standout style, discover {productCount > 0 ? `${productCount}+` : '100+'} quality
              products across six categories, delivered to your door with prices that feel fair.
            </p>
            <div className="hero-actions">
              <Link to="/products" className="btn btn-primary btn-lg">
                <ShoppingBag size={19} aria-hidden="true" /> Shop Now
              </Link>
              <Link to="/categories" className="btn btn-outline btn-lg">
                Explore categories <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
            <div className="hero-stats">
              <div>
                <strong>{productCount > 0 ? `${productCount}+` : '100+'}</strong>
                <span>Quality products</span>
              </div>
              <div>
                <strong>6</strong>
                <span>Curated categories</span>
              </div>
              <div>
                <strong>4.3★</strong>
                <span>Average rating</span>
              </div>
            </div>
          </div>

          <div className="hero-visual" aria-label="Featured ShopEase products">
            <div className="hero-main-card">
              {heroMain ? (
                <>
                  <Link to={`/products/${heroMain.id}`} aria-label={`View ${heroMain.name}`}>
                    <img src={resolveImageUrl(heroMain.image_url)} alt={heroMain.name} />
                  </Link>
                  <div className="hero-main-info">
                    <span className="badge badge-light">{heroMain.category?.name}</span>
                    <strong>{heroMain.name}</strong>
                    <span>{formatPrice(heroMain.final_price)}</span>
                  </div>
                </>
              ) : (
                <div className="skeleton hero-skeleton" />
              )}
            </div>
            <div className="hero-side-cards">
              {heroSide.length
                ? heroSide.map((product) => (
                    <Link key={product.id} to={`/products/${product.id}`} className="hero-side-card">
                      <img src={resolveImageUrl(product.image_url)} alt={product.name} />
                      <span>{product.name}</span>
                    </Link>
                  ))
                : [1, 2].map((item) => <div key={item} className="skeleton hero-side-skeleton" />)}
            </div>
            <div className="hero-floating hero-floating-top">
              <span className="floating-icon">
                <BadgeCheck size={19} aria-hidden="true" />
              </span>
              <div>
                <strong>Free delivery</strong>
                <span>on orders over $100</span>
              </div>
            </div>
            <div className="hero-floating hero-floating-bottom">
              <span className="floating-icon floating-icon-accent">
                <Star size={18} fill="currentColor" aria-hidden="true" />
              </span>
              <div>
                <strong>Loved by shoppers</strong>
                <span>Real reviews from customers</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------- Trust ribbon */}
      <section className="trust-ribbon" aria-label="ShopEase benefits">
        <div className="container trust-grid">
          {BENEFITS.map((benefit) => {
            const Icon = benefit.icon;
            return (
              <div key={benefit.title} className="trust-item">
                <span className="trust-icon">
                  <Icon size={20} aria-hidden="true" />
                </span>
                <div>
                  <strong>{benefit.title}</strong>
                  <span>{benefit.text}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {error ? (
        <div className="container">
          <div className="alert alert-error">
            <span>{error}</span>
            <button type="button" className="btn btn-sm btn-outline" onClick={loadHome}>
              Try again
            </button>
          </div>
        </div>
      ) : null}

      {/* ------------------------------------------------------------ Categories */}
      <section className="section">
        <div className="container">
          <SectionHeader
            eyebrow="Find your next favourite"
            title="Shop by category"
            text="Six carefully edited collections, so you can go straight to what you love."
            linkTo="/categories"
            linkLabel="All categories"
          />
          <div className="category-grid home-category-grid">
            {loading && !categories.length
              ? [1, 2, 3, 4, 5, 6].map((item) => <div key={item} className="skeleton category-skeleton" />)
              : categories.map((category) => (
                  <Link
                    key={category.id}
                    to={`/products?category=${category.slug}`}
                    className="category-card"
                    style={{ backgroundImage: `url(${resolveImageUrl(category.image_url)})` }}
                  >
                    <span className="category-overlay" aria-hidden="true" />
                    <span className="category-card-content">
                      <strong>{category.name}</strong>
                      <span>{category.product_count} products</span>
                      <em>
                        Shop now <ArrowRight size={14} aria-hidden="true" />
                      </em>
                    </span>
                  </Link>
                ))}
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------------- Featured */}
      <section className="section section-tight-top">
        <div className="container">
          <SectionHeader
            eyebrow="Handpicked for you"
            title="Featured products"
            text="Customer favourites and fresh finds our team cannot stop talking about."
            linkTo="/products?featured=true"
          />
          <div className="product-grid grid-4">
            {loading && !featured.length
              ? [1, 2, 3, 4].map((item) => <ProductSkeleton key={item} />)
              : featured.map((product) => <ProductCard key={product.id} product={product} />)}
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------------- Promo banners */}
      <section className="section section-tight-top">
        <div className="container promo-grid">
          <article
            className="promo-card promo-card-large"
            style={homeCategory ? { backgroundImage: `url(${resolveImageUrl(homeCategory.image_url)})` } : undefined}
          >
            <div className="promo-overlay" aria-hidden="true" />
            <div className="promo-content">
              <span className="eyebrow eyebrow-light">Home &amp; Kitchen edit</span>
              <h2>Up to 30% off pieces that make a house feel like home.</h2>
              <p>Cookware, decor and furniture designed for everyday living.</p>
              <Link to="/products?category=home-kitchen" className="btn btn-light">
                Shop home &amp; kitchen <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </article>

          <div className="promo-side">
            <article
              className="promo-card promo-card-small"
              style={fashionCategory ? { backgroundImage: `url(${resolveImageUrl(fashionCategory.image_url)})` } : undefined}
            >
              <div className="promo-overlay" aria-hidden="true" />
              <div className="promo-content">
                <span className="eyebrow eyebrow-light">Style refresh</span>
                <h3>New wardrobe energy, minus the big price tag.</h3>
                <Link to="/products?category=fashion" className="btn btn-light btn-sm">
                  Shop fashion <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </article>

            <article className="promo-card promo-card-coupon">
              <span className="promo-coupon-kicker">First order treat</span>
              <h3>
                10% off with code <span>WELCOME10</span>
              </h3>
              <p>Minimum spend $50. Maximum discount $20. Apply it at checkout.</p>
              <Link to="/products" className="btn btn-accent btn-sm">
                Start shopping <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </article>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------------- Popular */}
      <section className="section">
        <div className="container">
          <SectionHeader
            eyebrow="What everyone is buying"
            title="Popular right now"
            text="The products flying off our virtual shelves this week."
            linkTo="/products?sort=popular"
          />
          <div className="product-grid grid-4">
            {popular.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------- New arrivals */}
      <section className="section section-tinted">
        <div className="container">
          <SectionHeader
            eyebrow="Just landed"
            title="New arrivals"
            text="Fresh additions to the ShopEase catalogue. Be the first to try them."
            linkTo="/products?sort=newest"
          />
          <div className="product-grid grid-4">
            {newArrivals.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------- Best sellers */}
      <section className="section">
        <div className="container">
          <SectionHeader
            eyebrow="Tried, tested, loved"
            title="Best sellers"
            text="The consistent crowd-pleasers our customers keep coming back for."
            linkTo="/products?sort=best_seller"
          />
          <div className="product-grid grid-4">
            {bestSellers.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------------- Benefits */}
      <section className="section section-tinted">
        <div className="container">
          <SectionHeader
            eyebrow="Why ShopEase"
            title="A better way to shop online"
            text="We focus on the details that turn a good purchase into a great experience."
          />
          <div className="benefits-grid">
            {BENEFITS.map((benefit, index) => {
              const Icon = benefit.icon;
              return (
                <article key={benefit.title} className="benefit-card">
                  <span className="benefit-number">0{index + 1}</span>
                  <span className="benefit-icon">
                    <Icon size={24} aria-hidden="true" />
                  </span>
                  <h3>{benefit.title}</h3>
                  <p>{benefit.text}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <Newsletter />
    </div>
  );
}
