import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  Heart,
  KeyRound,
  LayoutDashboard,
  Mail,
  Package,
  Phone,
  Save,
  ShieldCheck,
  UserCircle,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../services/api';
import { formatDate } from '../utils/format';
import useDocumentTitle from '../hooks/useDocumentTitle';

function initials(name = '') {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export default function ProfilePage() {
  useDocumentTitle('My profile');
  const { user, updateProfile, changePassword } = useAuth();
  const toast = useToast();

  const [profile, setProfile] = useState({
    full_name: user?.full_name || '',
    username: user?.username || '',
    email: user?.email || '',
    phone: user?.phone || '',
  });
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState('');

  const [passwords, setPasswords] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    if (user) {
      setProfile({
        full_name: user.full_name || '',
        username: user.username || '',
        email: user.email || '',
        phone: user.phone || '',
      });
    }
  }, [user]);

  const updateProfileField = (field) => (event) => setProfile((current) => ({ ...current, [field]: event.target.value }));
  const updatePasswordField = (field) => (event) => setPasswords((current) => ({ ...current, [field]: event.target.value }));

  const handleProfileSubmit = async (event) => {
    event.preventDefault();
    setProfileError('');
    setProfileBusy(true);
    try {
      await updateProfile({
        full_name: profile.full_name.trim(),
        username: profile.username.trim(),
        email: profile.email.trim(),
        phone: profile.phone.trim() || null,
      });
      toast.success('Your profile has been updated.');
    } catch (err) {
      const message = getErrorMessage(err, 'Could not update your profile. Please try again.');
      setProfileError(message);
      toast.error(message);
    } finally {
      setProfileBusy(false);
    }
  };

  const handlePasswordSubmit = async (event) => {
    event.preventDefault();
    setPasswordError('');
    if (passwords.new_password !== passwords.confirm_password) {
      setPasswordError('New password and confirm password do not match.');
      return;
    }
    if (passwords.new_password.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    setPasswordBusy(true);
    try {
      await changePassword(passwords);
      setPasswords({ current_password: '', new_password: '', confirm_password: '' });
      toast.success('Password changed. Other devices have been signed out.');
    } catch (err) {
      const message = getErrorMessage(err, 'Could not change your password. Please try again.');
      setPasswordError(message);
      toast.error(message);
    } finally {
      setPasswordBusy(false);
    }
  };

  if (!user) return null;

  return (
    <div className="profile-page">
      <div className="page-banner">
        <div className="container">
          <span className="eyebrow">Your account</span>
          <h1>My profile</h1>
          <p>Manage your personal details and keep your account secure.</p>
        </div>
      </div>

      <div className="container section section-tight-top">
        <div className="profile-layout">
          <div className="profile-main">
            <section className="panel-card">
              <div className="panel-head">
                <div>
                  <h2>
                    <UserCircle size={20} aria-hidden="true" /> Personal information
                  </h2>
                  <p>This name, email and phone number are used to prefill your checkout.</p>
                </div>
              </div>

              {profileError ? (
                <div className="alert alert-error" role="alert">
                  {profileError}
                </div>
              ) : null}

              <form className="form-grid" onSubmit={handleProfileSubmit}>
                <label className="form-field">
                  <span>Full name</span>
                  <div className="input-with-icon">
                    <UserRound size={17} aria-hidden="true" />
                    <input
                      type="text"
                      value={profile.full_name}
                      onChange={updateProfileField('full_name')}
                      required
                      minLength={2}
                      maxLength={120}
                      autoComplete="name"
                    />
                  </div>
                </label>
                <label className="form-field">
                  <span>Username</span>
                  <div className="input-with-icon">
                    <UserCircle size={17} aria-hidden="true" />
                    <input
                      type="text"
                      value={profile.username}
                      onChange={updateProfileField('username')}
                      required
                      minLength={3}
                      maxLength={30}
                      pattern="[A-Za-z0-9_]+"
                      autoComplete="username"
                    />
                  </div>
                </label>
                <label className="form-field">
                  <span>Email address</span>
                  <div className="input-with-icon">
                    <Mail size={17} aria-hidden="true" />
                    <input
                      type="email"
                      value={profile.email}
                      onChange={updateProfileField('email')}
                      required
                      maxLength={255}
                      autoComplete="email"
                    />
                  </div>
                </label>
                <label className="form-field">
                  <span>Phone number <em>(optional)</em></span>
                  <div className="input-with-icon">
                    <Phone size={17} aria-hidden="true" />
                    <input
                      type="tel"
                      value={profile.phone}
                      onChange={updateProfileField('phone')}
                      maxLength={30}
                      autoComplete="tel"
                      placeholder="+1 555 010 1234"
                    />
                  </div>
                </label>
                <div className="form-actions form-field-full">
                  <button type="submit" className="btn btn-primary" disabled={profileBusy}>
                    <Save size={17} aria-hidden="true" /> {profileBusy ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              </form>
            </section>

            <section className="panel-card">
              <div className="panel-head">
                <div>
                  <h2>
                    <KeyRound size={20} aria-hidden="true" /> Change password
                  </h2>
                  <p>Use a strong password with uppercase, lowercase, a number and a special character.</p>
                </div>
              </div>

              {passwordError ? (
                <div className="alert alert-error" role="alert">
                  {passwordError}
                </div>
              ) : null}

              <form className="form-grid" onSubmit={handlePasswordSubmit}>
                <label className="form-field form-field-full">
                  <span>Current password</span>
                  <input
                    type="password"
                    value={passwords.current_password}
                    onChange={updatePasswordField('current_password')}
                    required
                    maxLength={72}
                    autoComplete="current-password"
                    placeholder="Enter your current password"
                  />
                </label>
                <label className="form-field">
                  <span>New password</span>
                  <input
                    type="password"
                    value={passwords.new_password}
                    onChange={updatePasswordField('new_password')}
                    required
                    minLength={8}
                    maxLength={72}
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                  />
                </label>
                <label className="form-field">
                  <span>Confirm new password</span>
                  <input
                    type="password"
                    value={passwords.confirm_password}
                    onChange={updatePasswordField('confirm_password')}
                    required
                    minLength={8}
                    maxLength={72}
                    autoComplete="new-password"
                    placeholder="Repeat the new password"
                  />
                </label>
                <div className="form-actions form-field-full">
                  <button type="submit" className="btn btn-primary" disabled={passwordBusy}>
                    <ShieldCheck size={17} aria-hidden="true" /> {passwordBusy ? 'Updating…' : 'Update password'}
                  </button>
                </div>
              </form>
            </section>
          </div>

          <aside className="profile-side">
            <section className="panel-card account-card">
              <span className="avatar avatar-large">{initials(user.full_name)}</span>
              <h2>{user.full_name}</h2>
              <span className="account-email">{user.email}</span>
              <span className={`role-chip ${user.role === 'admin' ? 'role-admin' : ''}`}>
                {user.role === 'admin' ? 'Administrator' : 'Customer'}
              </span>
              <dl className="detail-list">
                <div>
                  <dt>Username</dt>
                  <dd>@{user.username}</dd>
                </div>
                <div>
                  <dt>Member since</dt>
                  <dd>{formatDate(user.created_at)}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{user.phone || 'Not added'}</dd>
                </div>
                <div>
                  <dt>Account status</dt>
                  <dd>{user.is_active ? 'Active' : 'Inactive'}</dd>
                </div>
              </dl>
            </section>

            <section className="panel-card quick-links-card">
              <h2>Quick links</h2>
              <Link to="/orders">
                <Package size={18} aria-hidden="true" /> My orders
              </Link>
              <Link to="/wishlist">
                <Heart size={18} aria-hidden="true" /> My wishlist
              </Link>
              <Link to="/notifications">
                <Bell size={18} aria-hidden="true" /> Notifications
              </Link>
              {user.role === 'admin' ? (
                <Link to="/admin">
                  <LayoutDashboard size={18} aria-hidden="true" /> Admin dashboard
                </Link>
              ) : null}
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
