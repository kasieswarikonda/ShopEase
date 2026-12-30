import { useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Eye, EyeOff, Lock, Mail, ShieldCheck, User, UserPlus, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../services/api';
import useDocumentTitle from '../hooks/useDocumentTitle';

function passwordRules(password) {
  return [
    { label: 'At least 8 characters', ok: password.length >= 8 },
    { label: 'One uppercase letter', ok: /[A-Z]/.test(password) },
    { label: 'One lowercase letter', ok: /[a-z]/.test(password) },
    { label: 'One number', ok: /\d/.test(password) },
    { label: 'One special character', ok: /[^A-Za-z0-9]/.test(password) },
  ];
}

const STRENGTH_LABELS = ['Too short', 'Weak', 'Fair', 'Good', 'Strong', 'Very strong'];

export default function RegisterPage() {
  useDocumentTitle('Create account');
  const { user, initializing, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [form, setForm] = useState({
    full_name: '',
    username: '',
    email: '',
    password: '',
    confirm_password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [agree, setAgree] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const rules = useMemo(() => passwordRules(form.password), [form.password]);
  const passed = rules.filter((rule) => rule.ok).length;
  const passwordsMatch = form.confirm_password.length > 0 && form.password === form.confirm_password;

  if (!initializing && user) {
    return <Navigate to={location.state?.from || '/'} replace />;
  }

  const updateField = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (form.full_name.trim().length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (!/^[A-Za-z0-9_]{3,30}$/.test(form.username.trim())) {
      setError('Username must be 3-30 characters using letters, numbers and underscores.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (passed < rules.length) {
      setError('Your password does not meet all the requirements yet.');
      return;
    }
    if (form.password !== form.confirm_password) {
      setError('Password and confirm password do not match.');
      return;
    }
    if (!agree) {
      setError('Please accept the ShopEase terms to create your account.');
      return;
    }

    setSubmitting(true);
    try {
      const newUser = await register({
        full_name: form.full_name.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
        confirm_password: form.confirm_password,
      });
      toast.success(`Welcome to ShopEase, ${newUser.full_name.split(' ')[0]}! Your account is ready.`);
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not create your account. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="container auth-grid">
        <section className="auth-visual" aria-hidden="true">
          <span className="eyebrow eyebrow-light">
            <UserPlus size={14} /> Join ShopEase
          </span>
          <h1>One account. A whole lot of good finds.</h1>
          <p>Create your free account in under a minute and start shopping smarter.</p>
          <ul className="auth-perks">
            <li>
              <Check size={18} /> Save your cart and wishlist across devices
            </li>
            <li>
              <Check size={18} /> Faster checkout with saved profile details
            </li>
            <li>
              <Check size={18} /> Order tracking and in-app updates
            </li>
            <li>
              <Check size={18} /> 10% welcome coupon for your first order
            </li>
          </ul>
          <div className="auth-visual-card">
            <strong>Your privacy matters</strong>
            <span>Passwords are hashed with bcrypt. We never store plain text passwords.</span>
          </div>
        </section>

        <section className="auth-card">
          <span className="eyebrow">
            <UserPlus size={14} /> Create account
          </span>
          <h2>Create your ShopEase account</h2>
          <p className="auth-subtitle">Already have an account? <Link to="/login" state={{ from: location.state?.from }} className="text-link">Log in</Link></p>

          {error ? (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          ) : null}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="form-grid">
              <label className="form-field">
                <span>Full name</span>
                <div className="input-with-icon">
                  <User size={17} aria-hidden="true" />
                  <input
                    type="text"
                    value={form.full_name}
                    onChange={updateField('full_name')}
                    placeholder="e.g. Priya Sharma"
                    autoComplete="name"
                    required
                    minLength={2}
                    maxLength={120}
                  />
                </div>
              </label>
              <label className="form-field">
                <span>Username</span>
                <div className="input-with-icon">
                  <User size={17} aria-hidden="true" />
                  <input
                    type="text"
                    value={form.username}
                    onChange={updateField('username')}
                    placeholder="priya_shops"
                    autoComplete="username"
                    required
                    minLength={3}
                    maxLength={30}
                    pattern="[A-Za-z0-9_]+"
                  />
                </div>
              </label>
            </div>

            <label className="form-field">
              <span>Email address</span>
              <div className="input-with-icon">
                <Mail size={17} aria-hidden="true" />
                <input
                  type="email"
                  value={form.email}
                  onChange={updateField('email')}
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
                  value={form.password}
                  onChange={updateField('password')}
                  placeholder="Create a strong password"
                  autoComplete="new-password"
                  required
                  minLength={8}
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

            {form.password ? (
              <div className="password-strength">
                <div className="strength-head">
                  <span>Password strength</span>
                  <strong data-score={passed}>{STRENGTH_LABELS[passed]}</strong>
                </div>
                <div className="strength-bars" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((index) => (
                    <span key={index} className={index < passed ? 'filled' : ''} data-score={passed} />
                  ))}
                </div>
                <ul className="rule-list">
                  {rules.map((rule) => (
                    <li key={rule.label} className={rule.ok ? 'ok' : ''}>
                      {rule.ok ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
                      {rule.label}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="form-hint">
                Use 8+ characters with uppercase, lowercase, a number and a special character.
              </p>
            )}

            <label className="form-field">
              <span>Confirm password</span>
              <div className="input-with-icon">
                <Lock size={17} aria-hidden="true" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={form.confirm_password}
                  onChange={updateField('confirm_password')}
                  placeholder="Type your password again"
                  autoComplete="new-password"
                  required
                  maxLength={72}
                />
              </div>
              {form.confirm_password ? (
                <small className={passwordsMatch ? 'field-ok' : 'field-error'}>
                  {passwordsMatch ? 'Passwords match.' : 'Passwords do not match yet.'}
                </small>
              ) : null}
            </label>

            <label className="filter-check auth-terms">
              <input type="checkbox" checked={agree} onChange={(event) => setAgree(event.target.checked)} />
              <span>
                I agree to the ShopEase terms of use and privacy policy, and to receive order updates in my account.
              </span>
            </label>

            <button type="submit" className="btn btn-primary btn-lg full-width" disabled={submitting}>
              {submitting ? 'Creating your account…' : 'Create account'} <ArrowRight size={18} aria-hidden="true" />
            </button>
          </form>

          <p className="auth-secure-note">
            <ShieldCheck size={16} aria-hidden="true" /> Your data is protected with secure password hashing and JWT
            sessions.
          </p>
        </section>
      </div>
    </div>
  );
}
