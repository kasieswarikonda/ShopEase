import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  Heart,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Search,
  ShoppingBag,
  Sun,
  User,
  UserCircle,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { notificationService } from '../services/notificationService';
import useLockBodyScroll from '../hooks/useLockBodyScroll';
import Logo from './Logo';

function badgeText(count) {
  return count > 99 ? '99+' : String(count);
}

function initials(name = '') {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export default function Navbar() {
  const { user, logout } = useAuth();
  const { count: cartCount } = useCart();
  const { count: wishlistCount } = useWishlist();
  const { theme, toggleTheme } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [search, setSearch] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const userMenuRef = useRef(null);

  useLockBodyScroll(mobileOpen);

  // Keep the search box in sync with the products page URL.
  useEffect(() => {
    if (location.pathname === '/products') {
      const params = new URLSearchParams(location.search);
      setSearch(params.get('search') || '');
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    setMobileOpen(false);
    setUserMenuOpen(false);
  }, [location.pathname, location.search, user?.id]);

  const refreshUnread = useCallback(async () => {
    if (!user) {
      setUnread(0);
      return;
    }
    try {
      const data = await notificationService.list(1);
      setUnread(data.unread_count || 0);
    } catch {
      setUnread(0);
    }
  }, [user]);

  useEffect(() => {
    refreshUnread();
    const onChange = () => refreshUnread();
    window.addEventListener('shopease:notifications-updated', onChange);
    const interval = setInterval(refreshUnread, 60000);
    return () => {
      window.removeEventListener('shopease:notifications-updated', onChange);
      clearInterval(interval);
    };
  }, [refreshUnread, location.pathname]);

  useEffect(() => {
    if (!userMenuOpen) return undefined;
    const onPointerDown = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [userMenuOpen]);

  const submitSearch = (event) => {
    event.preventDefault();
    const query = search.trim();
    navigate(query ? `/products?search=${encodeURIComponent(query)}` : '/products');
    setMobileOpen(false);
  };

  const handleLogout = async () => {
    await logout();
    setUserMenuOpen(false);
    setMobileOpen(false);
    toast.success('You have been logged out.');
    navigate('/');
  };

  const navClass = ({ isActive }) => `nav-link ${isActive ? 'active' : ''}`;

  return (
    <>
      <div className="announcement-bar">
        <div className="container announcement-inner">
          <span>Free delivery on orders over $100</span>
          <span className="announcement-dot" aria-hidden="true">
            •
          </span>
          <span>
            New here? Use code <strong>WELCOME10</strong> for 10% off
          </span>
        </div>
      </div>

      <header className="site-header">
        <div className="container header-inner">
          <button
            type="button"
            className="icon-btn mobile-only"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
          >
            <Menu size={23} />
          </button>

          <Logo />

          <nav className="desktop-nav" aria-label="Main navigation">
            <NavLink to="/" end className={navClass}>
              Home
            </NavLink>
            <NavLink to="/products" className={navClass}>
              Products
            </NavLink>
            <NavLink to="/categories" className={navClass}>
              Categories
            </NavLink>
          </nav>

          <form className="header-search" role="search" onSubmit={submitSearch}>
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search products…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search products"
            />
            <button type="submit" aria-label="Submit search">
              Search
            </button>
          </form>

          <div className="header-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            >
              {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
            </button>

            <Link to="/wishlist" className="icon-btn header-icon" aria-label={`Wishlist, ${wishlistCount} items`}>
              <Heart size={21} />
              {wishlistCount > 0 ? <span className="count-badge">{badgeText(wishlistCount)}</span> : null}
            </Link>

            <Link to="/cart" className="icon-btn header-icon" aria-label={`Shopping cart, ${cartCount} items`}>
              <ShoppingBag size={21} />
              {cartCount > 0 ? <span className="count-badge">{badgeText(cartCount)}</span> : null}
            </Link>

            {user ? (
              <>
                <Link
                  to="/notifications"
                  className="icon-btn header-icon"
                  aria-label={`Notifications, ${unread} unread`}
                >
                  <Bell size={21} />
                  {unread > 0 ? <span className="count-badge">{badgeText(unread)}</span> : null}
                </Link>

                <div className="user-menu" ref={userMenuRef}>
                  <button
                    type="button"
                    className="user-menu-trigger"
                    onClick={() => setUserMenuOpen((open) => !open)}
                    aria-haspopup="menu"
                    aria-expanded={userMenuOpen}
                  >
                    <span className="avatar">{initials(user.full_name)}</span>
                    <span className="user-menu-name">{user.full_name.split(' ')[0]}</span>
                    <ChevronDown size={15} aria-hidden="true" />
                  </button>

                  {userMenuOpen ? (
                    <div className="user-dropdown" role="menu">
                      <div className="user-dropdown-head">
                        <strong>{user.full_name}</strong>
                        <span>{user.email}</span>
                        <span className="role-chip">{user.role === 'admin' ? 'Administrator' : 'Customer'}</span>
                      </div>
                      <Link to="/profile" role="menuitem">
                        <UserCircle size={17} /> My profile
                      </Link>
                      <Link to="/orders" role="menuitem">
                        <Package size={17} /> My orders
                      </Link>
                      <Link to="/wishlist" role="menuitem">
                        <Heart size={17} /> Wishlist
                      </Link>
                      <Link to="/notifications" role="menuitem">
                        <Bell size={17} /> Notifications
                        {unread > 0 ? <span className="menu-count">{unread}</span> : null}
                      </Link>
                      {user.role === 'admin' ? (
                        <Link to="/admin" role="menuitem" className="dropdown-admin-link">
                          <LayoutDashboard size={17} /> Admin dashboard
                        </Link>
                      ) : null}
                      <button type="button" role="menuitem" onClick={handleLogout} className="dropdown-logout">
                        <LogOut size={17} /> Log out
                      </button>
                    </div>
                  ) : null}
                </div>
              </>
            ) : (
              <div className="auth-actions">
                <Link to="/login" className="btn btn-ghost btn-sm">
                  Log in
                </Link>
                <Link to="/register" className="btn btn-primary btn-sm">
                  Sign up
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {mobileOpen ? (
        <div className="mobile-drawer-backdrop" role="presentation" onMouseDown={() => setMobileOpen(false)}>
          <aside
            className="mobile-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="mobile-drawer-head">
              <Logo onClick={() => setMobileOpen(false)} />
              <button type="button" className="icon-btn" onClick={() => setMobileOpen(false)} aria-label="Close menu">
                <X size={22} />
              </button>
            </div>

            <form className="mobile-search" role="search" onSubmit={submitSearch}>
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                placeholder="Search products…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label="Search products"
              />
              <button type="submit">Go</button>
            </form>

            <nav className="mobile-nav" aria-label="Mobile main navigation">
              <NavLink to="/" end className={navClass} onClick={() => setMobileOpen(false)}>
                Home
              </NavLink>
              <NavLink to="/products" className={navClass} onClick={() => setMobileOpen(false)}>
                All products
              </NavLink>
              <NavLink to="/categories" className={navClass} onClick={() => setMobileOpen(false)}>
                Categories
              </NavLink>
              <NavLink to="/cart" className={navClass} onClick={() => setMobileOpen(false)}>
                Shopping cart {cartCount > 0 ? <span className="menu-count">{cartCount}</span> : null}
              </NavLink>
              <NavLink to="/wishlist" className={navClass} onClick={() => setMobileOpen(false)}>
                Wishlist {wishlistCount > 0 ? <span className="menu-count">{wishlistCount}</span> : null}
              </NavLink>
            </nav>

            {user ? (
              <div className="mobile-account">
                <div className="mobile-user">
                  <span className="avatar">{initials(user.full_name)}</span>
                  <div>
                    <strong>{user.full_name}</strong>
                    <span>{user.email}</span>
                  </div>
                </div>
                <NavLink to="/profile" className={navClass} onClick={() => setMobileOpen(false)}>
                  <UserCircle size={18} /> My profile
                </NavLink>
                <NavLink to="/orders" className={navClass} onClick={() => setMobileOpen(false)}>
                  <Package size={18} /> My orders
                </NavLink>
                <NavLink to="/notifications" className={navClass} onClick={() => setMobileOpen(false)}>
                  <Bell size={18} /> Notifications {unread > 0 ? <span className="menu-count">{unread}</span> : null}
                </NavLink>
                {user.role === 'admin' ? (
                  <NavLink to="/admin" className={navClass} onClick={() => setMobileOpen(false)}>
                    <LayoutDashboard size={18} /> Admin dashboard
                  </NavLink>
                ) : null}
                <button type="button" className="btn btn-outline full-width" onClick={handleLogout}>
                  <LogOut size={17} /> Log out
                </button>
              </div>
            ) : (
              <div className="mobile-auth">
                <Link to="/login" className="btn btn-outline full-width" onClick={() => setMobileOpen(false)}>
                  <User size={17} /> Log in
                </Link>
                <Link to="/register" className="btn btn-primary full-width" onClick={() => setMobileOpen(false)}>
                  Create account
                </Link>
              </div>
            )}
          </aside>
        </div>
      ) : null}
    </>
  );
}
