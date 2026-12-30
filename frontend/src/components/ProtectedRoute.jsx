import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Loader from './Loader';

export default function ProtectedRoute({ children, adminOnly = false }) {
  const { user, initializing } = useAuth();
  const location = useLocation();

  if (initializing) {
    return (
      <div className="page-loading">
        <Loader label="Checking your session…" />
      </div>
    );
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: `${location.pathname}${location.search}`,
          message: adminOnly ? 'Please log in with an administrator account to continue.' : 'Please log in to continue.',
        }}
      />
    );
  }

  if (adminOnly && user.role !== 'admin') {
    return <Navigate to="/" replace state={{ flash: 'Administrator access is required for that page.' }} />;
  }

  return children;
}
