import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/app.css';
import App from './App.jsx';
import { I18nProvider } from './i18n/I18nProvider.jsx';
import { StoreProvider } from './store/StoreProvider.jsx';
import { ToastProvider } from './hooks/ToastProvider.jsx';
import { AuthProvider } from './auth/AuthProvider.jsx';

// Provider order matters: i18n -> store -> toast (toast may use nothing above it; screens use all three).
createRoot(document.getElementById('root')).render(
  <StrictMode><I18nProvider><StoreProvider><ToastProvider><AuthProvider><App /></AuthProvider></ToastProvider></StoreProvider></I18nProvider></StrictMode>
);
