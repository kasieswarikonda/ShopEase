import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Box,
  ClipboardList,
  ExternalLink,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Store,
  Sun,
  TicketPercent,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { notificationService } from '../services/notificationService';
import useLockBodyScroll from '../hooks/useLockBodyScroll';
import Logo from '../components/Logo';

const NAV_ITEMS = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/products', label: 'Products', icon: Box },
  { to: '/admin/categories', label: 'Categories', icon: FolderTree },
  { to: '/admin/orders', label: 'Orders', icon: ClipboardList },
  { to: '/admin/customers', label: 'Customers', icon: Users },
  { to: '/admin/inventory', label: 'Inventory', icon: Warehouse },
  { to: '/admin/coupons', label: 'Coupons', icon: TicketPercent },
  { to: '/admin/reports', label: 'Reports', icon: BarChart3 },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  useLockBodyScroll(sidebarOpen);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  const refreshUnread = useCallback(async () => {
    try {
      const data = await notificationService.list(1);
      setUnread(data.unread_count || 0);
    } catch {
      setUnread(0);
    }
  }, []);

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

  const current =
    NAV_ITEMS.find((item) =>
      item.end ? location.pathname === item.to : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`),
    ) || NAV_ITEMS[0];

  const handleLogout = async () => {
    await logout();
    toast.success('You have been logged out.');
    navigate('/');
  };

  return (
    <div className="admin-shell">
      {sidebarOpen ? (
        <div className="sidebar-overlay" role="presentation" onMouseDown={() => setSidebarOpen(false)} />
      ) : null}

      <aside className={`admin-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="admin-sidebar-head">
          <Logo to="/admin" />
          <button
            type="button"
            className="icon-btn admin-sidebar-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close admin menu"
          >
            <X size={20} />
          </button>
        </div>
        <p className="admin-sidebar-tag">Admin workspace</p>

        <nav className="admin-nav" aria-label="Admin navigation">
          <span className="admin-nav-label">Manage</span>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
              >
                <Icon size={19} aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}

          <span className="admin-nav-label">Store</span>
          <Link to="/" className="admin-nav-link">
            <Store size={19} aria-hidden="true" />
            <span>Storefront</span>
            <ExternalLink size={14} className="admin-nav-extra" aria-hidden="true" />
          </Link>
          <Link to="/notifications" className="admin-nav-link">
            <Bell size={19} aria-hidden="true" />
            <span>Notifications</span>
            {unread > 0 ? <span className="admin-nav-count">{unread}</span> : null}
          </Link>
        </nav>

        <div className="admin-sidebar-foot">
          <div className="admin-user">
            <span className="avatar">{user?.full_name?.slice(0, 1).toUpperCase()}</span>
            <div>
              <strong>{user?.full_name}</strong>
              <span>{user?.email}</span>
            </div>
          </div>
          <button type="button" className="btn btn-sidebar-logout full-width" onClick={handleLogout}>
            <LogOut size={17} /> Log out
          </button>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <button
              type="button"
              className="icon-btn admin-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open admin menu"
            >
              <Menu size={22} />
            </button>
            <div>
              <span className="admin-breadcrumb">ShopEase Admin</span>
              <h1>{current.label}</h1>
            </div>
          </div>
          <div className="admin-topbar-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <Link to="/" className="btn btn-outline btn-sm admin-view-store">
              <Store size={16} /> View store
            </Link>
            <Link to="/notifications" className="icon-btn header-icon" aria-label={`Notifications, ${unread} unread`}>
              <Bell size={20} />
              {unread > 0 ? <span className="count-badge">{unread > 99 ? '99+' : unread}</span> : null}
            </Link>
          </div>
        </header>

        <div className="admin-content">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
