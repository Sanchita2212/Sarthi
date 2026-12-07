import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './components/layout/AppShell.jsx';
import { ROUTES, NAV_GROUPS, PHONE_NAV } from './app/routes.jsx';
import LoginPage from './features/auth/LoginPage.jsx';
import AccountPage from './features/auth/AccountPage.jsx';
import ProtectedRoute from './auth/ProtectedRoute.jsx';

// HashRouter keeps the prototype's #route URLs working (no server config needed).
export default function App() {
  return (
    <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/account" element={<ProtectedRoute><AccountPage /></ProtectedRoute>} />
        <Route element={<AppShell groups={NAV_GROUPS} phoneNav={PHONE_NAV} />}>
          <Route index element={<Navigate to="/today" replace />} />
          {ROUTES.map(({ id, path, Component }) => <Route key={id} path={path} element={<Component />} />)}
          <Route path="*" element={<Navigate to="/today" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
