import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, KeyRound, Mail, MailCheck } from 'lucide-react';
import { authService } from '../services/authService';
import { getErrorMessage } from '../services/api';
import { useToast } from '../context/ToastContext';
import useDocumentTitle from '../hooks/useDocumentTitle';

export default function ForgotPasswordPage() {
  useDocumentTitle('Forgot password');
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      const data = await authService.forgotPassword({ email: email.trim() });
      setResult(data);
      toast.success('Password reset request received.');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not process your request. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page auth-page-single">
      <div className="container">
        <section className="auth-card auth-card-narrow">
          <span className="eyebrow">
            <KeyRound size={14} /> Account recovery
          </span>
          <h2>Forgot your password?</h2>
          <p className="auth-subtitle">
            Enter the email linked to your ShopEase account. We will create a secure reset link that expires in 30
            minutes.
          </p>

          {!result ? (
            <>
              {error ? (
                <div className="alert alert-error" role="alert">
                  {error}
                </div>
              ) : null}
              <form className="auth-form" onSubmit={handleSubmit} noValidate>
                <label className="form-field">
                  <span>Email address</span>
                  <div className="input-with-icon">
                    <Mail size={17} aria-hidden="true" />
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
                <button type="submit" className="btn btn-primary btn-lg full-width" disabled={submitting}>
                  {submitting ? 'Creating reset link…' : 'Send reset link'} <ArrowRight size={18} aria-hidden="true" />
                </button>
              </form>
            </>
          ) : (
            <div className="reset-result">
              <span className="reset-result-icon">
                <MailCheck size={28} aria-hidden="true" />
              </span>
              <h3>Check your inbox</h3>
              <p>{result.message}</p>

              {result.reset_token ? (
                <div className="dev-reset-box">
                  <strong>Local development reset link</strong>
                  <p>
                    This link is shown because email delivery is not configured and <code>EXPOSE_RESET_TOKEN</code> is
                    on for local use. In production, turn it off and configure SMTP.
                  </p>
                  <Link
                    to={`/reset-password?token=${encodeURIComponent(result.reset_token)}`}
                    className="btn btn-primary full-width"
                  >
                    Open reset password page <ArrowRight size={17} aria-hidden="true" />
                  </Link>
                </div>
              ) : null}
            </div>
          )}

          <p className="auth-switch">
            <Link to="/login" className="text-link">
              <ArrowLeft size={15} aria-hidden="true" /> Back to log in
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
