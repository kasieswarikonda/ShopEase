import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  CheckCircle2,
  CircleX,
  Clock,
  DollarSign,
  FolderTree,
  Package,
  ShoppingBag,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { adminService } from '../../services/adminService';
import { getErrorMessage, resolveImageUrl } from '../../services/api';
import { formatDate, formatPrice } from '../../utils/format';
import Loader from '../../components/Loader';
import StatusBadge from '../../components/StatusBadge';
import EmptyState from '../../components/EmptyState';
import useDocumentTitle from '../../hooks/useDocumentTitle';

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <span>{formatDate(label)}</span>
      <strong>{formatPrice(payload[0].value)}</strong>
      <em>{payload[0].payload.orders} order{payload[0].payload.orders === 1 ? '' : 's'}</em>
    </div>
  );
}

export default function AdminDashboard() {
  useDocumentTitle('Admin dashboard');
  const [dashboard, setDashboard] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dashboardData, analyticsData] = await Promise.all([
        adminService.getDashboard(),
        adminService.getAnalytics().catch(() => null),
      ]);
      setDashboard(dashboardData);
      setAnalytics(analyticsData);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load dashboard statistics. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading && !dashboard) {
    return <Loader label="Loading dashboard…" />;
  }

  if (error && !dashboard) {
    return (
      <div className="alert alert-error">
        <span>{error}</span>
        <button type="button" className="btn btn-sm btn-outline" onClick={loadData}>
          Try again
        </button>
      </div>
    );
  }

  if (!dashboard) return null;

  const chartData = (analytics?.daily_sales || []).slice(-7);
  const stats = [
    {
      label: 'Total revenue',
      value: formatPrice(dashboard.total_revenue),
      hint: 'All non-cancelled orders',
      icon: DollarSign,
      tone: 'green',
    },
    {
      label: 'Total orders',
      value: dashboard.total_orders,
      hint: 'Since the store opened',
      icon: ShoppingBag,
      tone: 'blue',
    },
    {
      label: 'Registered customers',
      value: dashboard.total_customers,
      hint: 'Customer accounts',
      icon: Users,
      tone: 'purple',
    },
    {
      label: 'Total products',
      value: dashboard.total_products,
      hint: `${dashboard.total_categories} categories`,
      icon: Box,
      tone: 'amber',
    },
  ];

  const secondaryStats = [
    { label: 'Categories', value: dashboard.total_categories, icon: FolderTree, tone: 'blue' },
    { label: 'Pending orders', value: dashboard.pending_orders, icon: Clock, tone: 'amber' },
    { label: 'Completed orders', value: dashboard.completed_orders, icon: CheckCircle2, tone: 'green' },
    { label: 'Cancelled orders', value: dashboard.cancelled_orders, icon: CircleX, tone: 'red' },
  ];

  return (
    <div className="admin-dashboard">
      <div className="admin-page-intro">
        <div>
          <h2>Store overview</h2>
          <p>Live numbers from your ShopEase database. Updates as customers shop and orders move.</p>
        </div>
        <Link to="/admin/reports" className="btn btn-primary btn-sm">
          <TrendingUp size={16} aria-hidden="true" /> View full reports
        </Link>
      </div>

      {error ? (
        <div className="alert alert-error">
          <span>{error}</span>
          <button type="button" className="btn btn-sm btn-outline" onClick={loadData}>
            Try again
          </button>
        </div>
      ) : null}

      <div className="stat-grid">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <article key={stat.label} className={`stat-card stat-${stat.tone}`}>
              <span className="stat-icon">
                <Icon size={22} aria-hidden="true" />
              </span>
              <div>
                <span className="stat-label">{stat.label}</span>
                <strong className="stat-value">{stat.value}</strong>
                <span className="stat-hint">{stat.hint}</span>
              </div>
            </article>
          );
        })}
      </div>

      <div className="stat-grid stat-grid-small">
        {secondaryStats.map((stat) => {
          const Icon = stat.icon;
          return (
            <article key={stat.label} className={`mini-stat stat-${stat.tone}`}>
              <span className="stat-icon">
                <Icon size={19} aria-hidden="true" />
              </span>
              <div>
                <span className="stat-label">{stat.label}</span>
                <strong>{stat.value}</strong>
              </div>
            </article>
          );
        })}
      </div>

      <div className="admin-grid-2">
        <section className="admin-card chart-card">
          <div className="admin-card-head">
            <div>
              <h3>Sales · last 7 days</h3>
              <p>Non-cancelled order value by day</p>
            </div>
            <Link to="/admin/reports" className="text-link">
              Detailed reports <ArrowRight size={15} />
            </Link>
          </div>
          {chartData.length ? (
            <div className="chart-wrap">
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dashboardRevenue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2f7d62" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#2f7d62" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="var(--chart-grid)" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(value) => new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    tick={{ fontSize: 12, fill: 'var(--text-muted)' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis tick={{ fontSize: 12, fill: 'var(--text-muted)' }} tickLine={false} axisLine={false} width={54} />
                  <Tooltip content={<ChartTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#2f7d62"
                    strokeWidth={2.5}
                    fill="url(#dashboardRevenue)"
                    activeDot={{ r: 5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="muted">No daily sales data yet.</p>
          )}
        </section>

        <section className="admin-card">
          <div className="admin-card-head">
            <div>
              <h3>Stock alerts</h3>
              <p>
                {dashboard.low_stock_count} low stock · {dashboard.out_of_stock_count} out of stock
              </p>
            </div>
            <Link to="/admin/inventory" className="text-link">
              Manage <ArrowRight size={15} />
            </Link>
          </div>
          {dashboard.low_stock_products.length ? (
            <ul className="low-stock-list">
              {dashboard.low_stock_products.map((product) => (
                <li key={product.id}>
                  <img src={resolveImageUrl(product.image_url)} alt="" />
                  <div>
                    <strong>{product.name}</strong>
                    <span>{product.category?.name}</span>
                  </div>
                  <span className={`stock-pill ${product.stock === 0 ? 'stock-pill-out' : 'stock-pill-low'}`}>
                    {product.stock === 0 ? 'Out of stock' : `${product.stock} left`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">All products are above the low-stock threshold.</p>
          )}
        </section>
      </div>

      <section className="admin-card">
        <div className="admin-card-head">
          <div>
            <h3>Recent orders</h3>
            <p>The latest activity across your store</p>
          </div>
          <Link to="/admin/orders" className="text-link">
            All orders <ArrowRight size={15} />
          </Link>
        </div>

        {dashboard.recent_orders.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No orders yet"
            text="New orders will appear here as soon as customers check out."
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.recent_orders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <Link to={`/admin/orders?search=${encodeURIComponent(order.order_number)}`} className="table-link">
                        {order.order_number}
                      </Link>
                    </td>
                    <td>
                      <span className="cell-strong">{order.customer_name}</span>
                      <span className="cell-sub">{order.email}</span>
                    </td>
                    <td>{formatDate(order.created_at)}</td>
                    <td>{order.items.reduce((sum, item) => sum + item.quantity, 0)}</td>
                    <td className="cell-strong">{formatPrice(order.total)}</td>
                    <td>
                      <StatusBadge status={order.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {dashboard.low_stock_count > 0 ? (
        <div className="alert alert-warning">
          <AlertTriangle size={18} aria-hidden="true" />
          <span>
            {dashboard.low_stock_count} product{dashboard.low_stock_count === 1 ? '' : 's'} need restocking soon.
            <Link to="/admin/inventory?filter=low" className="text-link alert-link"> Review inventory</Link>
          </span>
        </div>
      ) : null}
    </div>
  );
}
