import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, CheckCircle2, Eye, EyeOff, KeyRound, Lock, X } from 'lucide-react';
import { authService } from '../services/authService';
import { getErrorMessage } from '../services/api';
import { useToast } from '../context/ToastContext';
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

export default function ResetPasswordPage() {
  useDocumentTitle('Reset password');
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const toast = useToast();

  const [form, setForm] = useState({ new_password: '', confirm_password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const rules = useMemo(() => passwordRules(form.new_password), [form.new_password]);
  const passed = rules.filter((rule) => rule.ok).length;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (passed < rules.length) {
      setError('Your new password does not meet all the requirements yet.');
      return;
    }
    if (form.new_password !== form.confirm_password) {
      setError('New password and confirm password do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const data = await authService.resetPassword({
        token,
        new_password: form.new_password,
        confirm_password: form.confirm_password,
      });
      setDone(true);
      toast.success('Password reset successfully. You can log in now.');
      setForm({ new_password: '', confirm_password: '' });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not reset your password. The link may have expired.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page auth-page-single">
      <div className="container">
        <section className="auth-card auth-card-narrow">
          <span className="eyebrow">
            <KeyRound size={14} /> Choose a new password
          </span>
          <h2>Reset your password</h2>

          {!token ? (
            <>
              <div className="alert alert-error">This reset link is missing its secure token.</div>
              <p className="auth-subtitle">Request a fresh password reset link to continue.</p>
              <Link to="/forgot-password" className="btn btn-primary btn-lg full-width">
                Request a new link
              </Link>
            </>
          ) : done ? (
            <div className="reset-result">
              <span className="reset-result-icon">
                <CheckCircle2 size={30} aria-hidden="true" />
              </span>
              <h3>Password updated</h3>
              <p>Your password has been changed and all other sessions were signed out. Log in with your new password.</p>
              <Link to="/login" className="btn btn-primary btn-lg full-width">
                Log in now <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <>
              <p className="auth-subtitle">Create a strong password you have not used before.</p>
              {error ? (
                <div className="alert alert-error" role="alert">
                  {error}
                </div>
              ) : null}

              <form className="auth-form" onSubmit={handleSubmit} noValidate>
                <label className="form-field">
                  <span>New password</span>
                  <div className="input-with-icon">
                    <Lock size={17} aria-hidden="true" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={form.new_password}
                      onChange={(event) => setForm((current) => ({ ...current, new_password: event.target.value }))}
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

                {form.new_password ? (
                  <ul className="rule-list">
                    {rules.map((rule) => (
                      <li key={rule.label} className={rule.ok ? 'ok' : ''}>
                        {rule.ok ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
                        {rule.label}
                      </li>
                    ))}
                  </ul>
                ) : null}

                <label className="form-field">
                  <span>Confirm new password</span>
                  <div className="input-with-icon">
                    <Lock size={17} aria-hidden="true" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={form.confirm_password}
                      onChange={(event) => setForm((current) => ({ ...current, confirm_password: event.target.value }))}
                      placeholder="Type your new password again"
                      autoComplete="new-password"
                      required
                      maxLength={72}
                    />
                  </div>
                </label>

                <button type="submit" className="btn btn-primary btn-lg full-width" disabled={submitting}>
                  {submitting ? 'Updating password…' : 'Reset password'} <ArrowRight size={18} aria-hidden="true" />
                </button>
              </form>
            </>
          )}

          {!done ? (
            <p className="auth-switch">
              <Link to="/login" className="text-link">
                Back to log in
              </Link>
            </p>
          ) : null}
        </section>
      </div>
    </div>
  );
}
