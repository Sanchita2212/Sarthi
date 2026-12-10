import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthProvider.jsx';

export function defaultHomeForRole(role) {
  return role === 'supervisor' ? '/dashboard' : '/today';
}

export default function ProtectedRoute({ children, allowedRoles }) {
  const { loading, session, role, isOutsideProvider } = useAuth();
  const location = useLocation();
  if (isOutsideProvider) return children;
  if (loading) return null;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (allowedRoles && role && !allowedRoles.includes(role)) {
    return <Navigate to={defaultHomeForRole(role)} replace />;
  }
  return children;
}
