import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CircleX,
  Package,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { notificationService, notifyNotificationChange } from '../services/notificationService';
import { getErrorMessage } from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatDateTime } from '../utils/format';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import useDocumentTitle from '../hooks/useDocumentTitle';

const TYPE_ICONS = {
  order: Package,
  cancellation: CircleX,
  account: UserPlus,
  warning: AlertTriangle,
  security: ShieldCheck,
};

export default function NotificationsPage() {
  useDocumentTitle('Notifications');
  const toast = useToast();
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await notificationService.list(50);
      setItems(data.items);
      setUnreadCount(data.unread_count);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load notifications. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const visibleItems = useMemo(
    () => (filter === 'unread' ? items.filter((item) => !item.is_read) : items),
    [items, filter],
  );

  const markRead = useCallback(
    async (notification) => {
      if (notification.is_read) return;
      setBusyId(notification.id);
      try {
        await notificationService.markRead(notification.id);
        setItems((current) => current.map((item) => (item.id === notification.id ? { ...item, is_read: true } : item)));
        setUnreadCount((count) => Math.max(0, count - 1));
        notifyNotificationChange();
      } catch (err) {
        toast.error(getErrorMessage(err, 'Could not mark this notification as read.'));
        throw err;
      } finally {
        setBusyId(null);
      }
    },
    [toast],
  );

  const handleOpen = async (notification) => {
    try {
      await markRead(notification);
    } catch {
      // Navigation can still continue even if marking read failed.
    }
    if (notification.link) navigate(notification.link);
  };

  const markAllRead = async () => {
    if (unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await notificationService.markAllRead();
      setItems((current) => current.map((item) => ({ ...item, is_read: true })));
      setUnreadCount(0);
      notifyNotificationChange();
      toast.success('All notifications marked as read.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update your notifications.'));
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="notifications-page">
      <div className="page-banner">
        <div className="container">
          <span className="eyebrow">Stay in the loop</span>
          <h1>Notifications</h1>
          <p>Order updates, account messages and stock alerts appear here.</p>
        </div>
      </div>

      <div className="container section section-tight-top">
        <div className="notifications-toolbar">
          <div className="orders-tabs" role="group" aria-label="Filter notifications">
            <button type="button" className={`chip-btn ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>
              All {items.length ? `(${items.length})` : ''}
            </button>
            <button
              type="button"
              className={`chip-btn ${filter === 'unread' ? 'active' : ''}`}
              onClick={() => setFilter('unread')}
            >
              Unread {unreadCount ? `(${unreadCount})` : ''}
            </button>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={markAllRead} disabled={unreadCount === 0 || markingAll}>
            <CheckCheck size={16} aria-hidden="true" /> {markingAll ? 'Updating…' : 'Mark all as read'}
          </button>
        </div>

        {error ? (
          <div className="alert alert-error">
            <span>{error}</span>
            <button type="button" className="btn btn-sm btn-outline" onClick={loadNotifications}>
              Try again
            </button>
          </div>
        ) : null}

        {loading && !items.length && !error ? (
          <Loader label="Loading notifications…" />
        ) : !loading && !error && visibleItems.length === 0 ? (
          <EmptyState
            icon={Bell}
            title={filter === 'unread' ? 'You are all caught up' : 'No notifications yet'}
            text={
              filter === 'unread'
                ? 'There are no unread notifications right now.'
                : 'Order confirmations, status updates and account messages will show up here.'
            }
            actionLabel={filter === 'unread' ? 'Show all notifications' : 'Start shopping'}
            onAction={filter === 'unread' ? () => setFilter('all') : undefined}
            actionTo={filter === 'unread' ? undefined : '/products'}
          />
        ) : (
          <div className="notifications-list">
            {visibleItems.map((notification) => {
              const Icon = TYPE_ICONS[notification.type] || Bell;
              const busy = busyId === notification.id;
              return (
                <article
                  key={notification.id}
                  className={`notification-card ${notification.is_read ? '' : 'unread'} notification-${notification.type}`}
                >
                  <span className="notification-icon" aria-hidden="true">
                    <Icon size={21} />
                  </span>
                  <div className="notification-body">
                    <div className="notification-title-row">
                      <h2>{notification.title}</h2>
                      {!notification.is_read ? <span className="unread-dot" aria-label="Unread" /> : null}
                    </div>
                    <p>{notification.message}</p>
                    <span className="notification-time">{formatDateTime(notification.created_at)}</span>
                  </div>
                  <div className="notification-actions">
                    {notification.link ? (
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => handleOpen(notification)} disabled={busy}>
                        Open
                      </button>
                    ) : null}
                    {!notification.is_read ? (
                      <button type="button" className="text-btn" onClick={() => markRead(notification).catch(() => {})} disabled={busy}>
                        {busy ? 'Marking…' : 'Mark as read'}
                      </button>
                    ) : (
                      <span className="read-label">Read</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <p className="notifications-foot">
          Need help with an order? <Link to="/orders" className="text-link">Go to my orders</Link>
        </p>
      </div>
    </div>
  );
}
