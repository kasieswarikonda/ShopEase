import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck, ShoppingBag, Sparkles, Star, Truck, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../services/api';
import useDocumentTitle from '../hooks/useDocumentTitle';

const DEMO_ACCOUNTS = [
  { label: 'Customer demo', email: 'demo@shopease.com', password: 'Demo@123' },
  { label: 'Admin demo', email: 'admin@shopease.com', password: 'Admin@123' },
];

export default function LoginPage() {
  useDocumentTitle('Log in');
  const { user, initializing, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const from = location.state?.from;
  const stateMessage = location.state?.message;

  if (!initializing && user) {
    const target = from || (user.role === 'admin' ? '/admin' : '/');
    return <Navigate to={target} replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const loggedInUser = await login(email.trim(), password);
      toast.success(`Welcome back, ${loggedInUser.full_name.split(' ')[0]}!`);
      const target = from || (loggedInUser.role === 'admin' ? '/admin' : '/');
      navigate(target, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Invalid email or password.'));
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (account) => {
    setEmail(account.email);
    setPassword(account.password);
    setError('');
  };

  return (
    <div className="auth-page">
      <div className="container auth-grid">
        <section className="auth-visual" aria-hidden="true">
          <span className="eyebrow eyebrow-light">
            <Sparkles size={14} /> Welcome back
          </span>
          <h1>Your favourites, orders and offers are waiting.</h1>
          <p>Log in to pick up right where you left off.</p>
          <ul className="auth-perks">
            <li>
              <ShoppingBag size={18} /> Your cart is saved to your account
            </li>
            <li>
              <Truck size={18} /> Track every order from dispatch to delivery
            </li>
            <li>
              <Star size={18} /> Rate and review the products you own
            </li>
            <li>
              <ShieldCheck size={18} /> Secure sessions with strong password protection
            </li>
          </ul>
          <div className="auth-visual-card">
            <strong>10% off your next order</strong>
            <span>Use code WELCOME10 at checkout. Minimum spend $50.</span>
          </div>
        </section>

        <section className="auth-card">
          <span className="eyebrow">
            <User size={14} /> Customer or admin
          </span>
          <h2>Log in to ShopEase</h2>
          <p className="auth-subtitle">Enter the email and password linked to your account.</p>

          {stateMessage ? <div className="alert alert-info">{stateMessage}</div> : null}
          {error ? (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          ) : null}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <label className="form-field">
              <span>Email address</span>
              <div className="input-with-icon">
                <User size={17} aria-hidden="true" />
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                  maxLength={255}
                />
              </div>
            </label>

            <label className="form-field">
              <span>Password</span>
              <div className="input-with-icon">
                <Lock size={17} aria-hidden="true" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Your password"
                  autoComplete="current-password"
                  required
                  maxLength={72}
                />
                <button
                  type="button"
                  className="input-icon-btn"
                  onClick={() => setShowPassword((show) => !show)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>

            <div className="auth-form-row">
              <label className="filter-check">
                <input type="checkbox" defaultChecked /> <span>Remember me on this device</span>
              </label>
              <Link to="/forgot-password" className="text-link">
                Forgot password?
              </Link>
            </div>

            <button type="submit" className="btn btn-primary btn-lg full-width" disabled={submitting}>
              {submitting ? 'Logging in…' : 'Log in'} <ArrowRight size={18} aria-hidden="true" />
            </button>
          </form>

          <div className="demo-box">
            <span className="demo-box-title">Try a seeded demo account</span>
            <div className="demo-buttons">
              {DEMO_ACCOUNTS.map((account) => (
                <button key={account.email} type="button" className="btn btn-outline btn-sm" onClick={() => fillDemo(account)}>
                  {account.label}
                </button>
              ))}
            </div>
            <p>
              Customer: <code>demo@shopease.com</code> / <code>Demo@123</code>
              <br />
              Admin: <code>admin@shopease.com</code> / <code>Admin@123</code>
            </p>
            <small>Demo accounts exist only in the seeded local database. Change or remove them before production use.</small>
          </div>

          <p className="auth-switch">
            New to ShopEase?{' '}
            <Link to="/register" state={{ from }} className="text-link">
              Create an account
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
