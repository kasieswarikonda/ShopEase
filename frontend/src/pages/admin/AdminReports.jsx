import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Area,
  AreaChart,
} from 'recharts';
import { BarChart3, DollarSign, Repeat, ShoppingBag, TrendingUp, UserPlus, Users } from 'lucide-react';
import { adminService } from '../../services/adminService';
import { getErrorMessage, resolveImageUrl } from '../../services/api';
import { formatDate, formatDateTime, formatPrice } from '../../utils/format';
import Loader from '../../components/Loader';
import EmptyState from '../../components/EmptyState';
import useDocumentTitle from '../../hooks/useDocumentTitle';

const PIE_COLORS = ['#2f7d62', '#d98b2b', '#3b82c4', '#8b5fbf', '#d05663', '#5b8c5a', '#8a6d3b'];

function formatMonthLabel(value) {
  const [year, month] = String(value).split('-');
  if (!year || !month) return value;
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });
}

function compactCurrency(value) {
  const numeric = Number(value) || 0;
  if (Math.abs(numeric) >= 1000) return `$${(numeric / 1000).toFixed(1)}k`;
  return `$${Math.round(numeric)}`;
}

export default function AdminReports() {
  useDocumentTitle('Reports & analytics');
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminService.getAnalytics();
      setAnalytics(data);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load reports. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (loading && !analytics) {
    return <Loader label="Building your reports…" />;
  }

  if (error && !analytics) {
    return (
      <div className="alert alert-error">
        <span>{error}</span>
        <button type="button" className="btn btn-sm btn-outline" onClick={loadAnalytics}>
          Try again
        </button>
      </div>
    );
  }

  if (!analytics) return null;

  const { daily_sales: dailySales, monthly_sales: monthlySales, best_sellers: bestSellers, category_sales: categorySales, customer_stats: customerStats } = analytics;
  const totalCategoryRevenue = categorySales.reduce((sum, item) => sum + Number(item.revenue), 0);
  const pieData = categorySales.filter((item) => Number(item.revenue) > 0).map((item) => ({ name: item.category, value: Number(item.revenue) }));

  const kpis = [
    { label: 'Total revenue', value: formatPrice(customerStats.total_revenue), hint: 'Non-cancelled orders', icon: DollarSign, tone: 'green' },
    { label: 'Total orders', value: customerStats.total_orders, hint: 'Excludes cancelled orders', icon: ShoppingBag, tone: 'blue' },
    { label: 'Average order value', value: formatPrice(customerStats.average_order_value), hint: 'Revenue ÷ orders', icon: TrendingUp, tone: 'amber' },
    { label: 'Total customers', value: customerStats.total_customers, hint: `${customerStats.new_this_month} joined this month`, icon: Users, tone: 'purple' },
    { label: 'Repeat customers', value: customerStats.repeat_customers, hint: `${customerStats.customers_with_orders} ordered at least once`, icon: Repeat, tone: 'green' },
  ];

  return (
    <div className="admin-page reports-page">
      <div className="admin-page-intro">
        <div>
          <h2>Reports &amp; analytics</h2>
          <p>
            Sales, customers and product performance from real database records. Last generated{' '}
            {formatDateTime(analytics.generated_at)}.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={loadAnalytics} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh data'}
        </button>
      </div>

      {error ? (
        <div className="alert alert-error">
          <span>{error}</span>
          <button type="button" className="btn btn-sm btn-outline" onClick={loadAnalytics}>
            Try again
          </button>
        </div>
      ) : null}

      <div className="stat-grid stat-grid-reports">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <article key={kpi.label} className={`stat-card stat-${kpi.tone}`}>
              <span className="stat-icon">
                <Icon size={21} aria-hidden="true" />
              </span>
              <div>
                <span className="stat-label">{kpi.label}</span>
                <strong className="stat-value">{kpi.value}</strong>
                <span className="stat-hint">{kpi.hint}</span>
              </div>
            </article>
          );
        })}
        <article className="stat-card stat-blue">
          <span className="stat-icon">
            <UserPlus size={21} aria-hidden="true" />
          </span>
          <div>
            <span className="stat-label">New this month</span>
            <strong className="stat-value">{customerStats.new_this_month}</strong>
            <span className="stat-hint">New customer registrations</span>
          </div>
        </article>
      </div>

      <div className="admin-grid-2">
        <section className="admin-card chart-card">
          <div className="admin-card-head">
            <div>
              <h3>Daily sales · last 14 days</h3>
              <p>Non-cancelled order value by order date (USD)</p>
            </div>
          </div>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={dailySales} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="reportDaily" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2f7d62" stopOpacity={0.38} />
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
                <YAxis
                  tickFormatter={compactCurrency}
                  tick={{ fontSize: 12, fill: 'var(--text-muted)' }}
                  tickLine={false}
                  axisLine={false}
                  width={56}
                />
                <Tooltip
                  formatter={(value) => [formatPrice(value), 'Revenue']}
                  labelFormatter={(label) => formatDate(label)}
                  contentStyle={{ borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}
                />
                <Area type="monotone" dataKey="revenue" stroke="#2f7d62" strokeWidth={2.5} fill="url(#reportDaily)" activeDot={{ r: 5 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="admin-card chart-card">
          <div className="admin-card-head">
            <div>
              <h3>Monthly sales · last 12 months</h3>
              <p>Revenue and order count by month (USD)</p>
            </div>
          </div>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={monthlySales} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="var(--chart-grid)" />
                <XAxis
                  dataKey="month"
                  tickFormatter={(value) => formatMonthLabel(value).split(' ')[0]}
                  tick={{ fontSize: 12, fill: 'var(--text-muted)' }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tickFormatter={compactCurrency}
                  tick={{ fontSize: 12, fill: 'var(--text-muted)' }}
                  tickLine={false}
                  axisLine={false}
                  width={56}
                />
                <Tooltip
                  formatter={(value) => [formatPrice(value), 'Revenue']}
                  labelFormatter={(label) => formatMonthLabel(label)}
                  cursor={{ fill: 'var(--surface-2)' }}
                  contentStyle={{ borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}
                />
                <Bar dataKey="revenue" fill="#d98b2b" radius={[7, 7, 0, 0]} maxBarSize={34} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="admin-grid-2">
        <section className="admin-card chart-card">
          <div className="admin-card-head">
            <div>
              <h3>Category-wise sales</h3>
              <p>Revenue share by product category</p>
            </div>
          </div>
          {pieData.length ? (
            <div className="category-report-grid">
              <div className="chart-wrap">
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={62} outerRadius={98} paddingAngle={3}>
                      {pieData.map((entry, index) => (
                        <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => formatPrice(value)}
                      contentStyle={{ borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}
                    />
                    <Legend
                      verticalAlign="bottom"
                      iconType="circle"
                      wrapperStyle={{ fontSize: 12, color: 'var(--text-muted)' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="table-wrap">
                <table className="data-table data-table-compact">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Units</th>
                      <th>Revenue</th>
                      <th>Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categorySales.map((item) => (
                      <tr key={item.category}>
                        <td className="cell-strong">{item.category}</td>
                        <td>{item.units_sold}</td>
                        <td>{formatPrice(item.revenue)}</td>
                        <td>{totalCategoryRevenue > 0 ? `${Math.round((Number(item.revenue) / totalCategoryRevenue) * 100)}%` : '0%'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <p className="muted">No category sales yet. Place an order to see this report.</p>
          )}
        </section>

        <section className="admin-card">
          <div className="admin-card-head">
            <div>
              <h3>Customer statistics</h3>
              <p>Who is shopping and how often they return</p>
            </div>
          </div>
          <dl className="report-stat-list">
            <div>
              <dt>Total registered customers</dt>
              <dd>{customerStats.total_customers}</dd>
            </div>
            <div>
              <dt>New customers this month</dt>
              <dd>{customerStats.new_this_month}</dd>
            </div>
            <div>
              <dt>Customers with at least one order</dt>
              <dd>{customerStats.customers_with_orders}</dd>
            </div>
            <div>
              <dt>Repeat customers (2+ orders)</dt>
              <dd>{customerStats.repeat_customers}</dd>
            </div>
            <div>
              <dt>Average order value</dt>
              <dd>{formatPrice(customerStats.average_order_value)}</dd>
            </div>
            <div>
              <dt>Non-cancelled orders</dt>
              <dd>{customerStats.total_orders}</dd>
            </div>
            <div className="report-stat-total">
              <dt>Total revenue</dt>
              <dd>{formatPrice(customerStats.total_revenue)}</dd>
            </div>
          </dl>
          <p className="summary-note">
            Cancelled orders are left out of revenue and order counts. New-customer numbers use registration dates.
          </p>
        </section>
      </div>

      <section className="admin-card">
        <div className="admin-card-head">
          <div>
            <h3>Best-selling products</h3>
            <p>Ranked by units sold in non-cancelled orders</p>
          </div>
        </div>
        {bestSellers.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            title="No sales data yet"
            text="Best sellers will appear here after customers place orders."
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Product</th>
                  <th>Units sold</th>
                  <th>Revenue</th>
                </tr>
              </thead>
              <tbody>
                {bestSellers.map((item, index) => (
                  <tr key={`${item.product_id}-${item.name}`}>
                    <td>
                      <span className={`rank-pill rank-${index + 1}`}>{index + 1}</span>
                    </td>
                    <td>
                      <div className="product-cell">
                        <img src={resolveImageUrl(item.image_url)} alt="" />
                        <span className="cell-strong">{item.name}</span>
                      </div>
                    </td>
                    <td className="cell-strong">{item.units_sold}</td>
                    <td className="cell-strong">{formatPrice(item.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
