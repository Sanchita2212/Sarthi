import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './components/layout/AppShell.jsx';
import { ROUTES, navGroupsForRole, phoneNavForRole } from './app/routes.jsx';
import LoginPage from './features/auth/LoginPage.jsx';
import AccountPage from './features/auth/AccountPage.jsx';
import ProtectedRoute, { defaultHomeForRole } from './auth/ProtectedRoute.jsx';
import { useAuth } from './auth/AuthProvider.jsx';

function RoleHomeRedirect() {
  const { role } = useAuth();
  return <Navigate to={defaultHomeForRole(role)} replace />;
}

// HashRouter keeps the prototype's #route URLs working (no server config needed).
export default function App() {
  const { role } = useAuth();
  const groups = navGroupsForRole(role);
  const phoneNav = phoneNavForRole(role);

  return (
    <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/account" element={<ProtectedRoute><AccountPage /></ProtectedRoute>} />
        <Route element={<ProtectedRoute><AppShell groups={groups} phoneNav={phoneNav} /></ProtectedRoute>}>
          <Route index element={<RoleHomeRedirect />} />
          {ROUTES.map(({ id, path, roles, Component }) => (
            <Route
              key={id}
              path={path}
              element={
                roles
                  ? <ProtectedRoute allowedRoles={roles}><Component /></ProtectedRoute>
                  : <Component />
              }
            />
          ))}
          <Route path="*" element={<RoleHomeRedirect />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
