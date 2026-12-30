import { useState } from 'react';
import { Mail, Send } from 'lucide-react';
import { catalogService } from '../services/catalogService';
import { getErrorMessage } from '../services/api';
import { useToast } from '../context/ToastContext';

export default function Newsletter() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const toast = useToast();

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!email.trim()) {
      toast.error('Enter your email address to subscribe.');
      return;
    }
    setSubmitting(true);
    try {
      const data = await catalogService.subscribeNewsletter(email.trim());
      toast.success(data.message);
      setEmail('');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not subscribe right now. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="newsletter-section" aria-labelledby="newsletter-title">
      <div className="newsletter-inner">
        <div className="newsletter-copy">
          <span className="eyebrow eyebrow-light">
            <Mail size={14} aria-hidden="true" /> Newsletter
          </span>
          <h2 id="newsletter-title">Get early access to new drops and private offers.</h2>
          <p>Join the ShopEase list. One helpful email a week, no spam, unsubscribe any time.</p>
        </div>
        <form className="newsletter-form" onSubmit={handleSubmit}>
          <label className="sr-only" htmlFor="newsletter-email">
            Email address
          </label>
          <input
            id="newsletter-email"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            autoComplete="email"
          />
          <button type="submit" className="btn btn-accent" disabled={submitting}>
            {submitting ? 'Subscribing…' : 'Subscribe'} <Send size={16} aria-hidden="true" />
          </button>
        </form>
      </div>
    </section>
  );
}
