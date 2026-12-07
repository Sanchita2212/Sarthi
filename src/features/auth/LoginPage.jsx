import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';

export default function LoginPage() {
  const { t } = useT();
  const { configured, loading, session, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (loading) return null;
  if (session) return <Navigate to={location.state?.from || '/account'} replace />;

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!configured) {
      setFormError(t('authNotConfigured'));
      return;
    }
    if (!email.trim()) {
      setFormError(t('authEmailRequired'));
      return;
    }
    if (!password) {
      setFormError(t('authPasswordRequired'));
      return;
    }
    setSubmitting(true);
    const { error } = await signIn(email.trim(), password);
    setSubmitting(false);
    if (error) {
      setFormError(error.message || t('authLoginFailed'));
      return;
    }
    navigate(location.state?.from || '/account', { replace: true });
  };

  return (
    <main className="auth-page">
      <section className="card auth-card" aria-labelledby="login-title">
        <h1 id="login-title">{t('authLoginTitle')}</h1>
        <p className="mut">{t('authDemoSeparate')}</p>
        {!configured && <div className="status-banner offline-banner" role="alert">{t('authNotConfigured')}</div>}
        {formError && <div className="status-banner offline-banner" role="alert">{formError}</div>}
        <form onSubmit={submit}>
          <label htmlFor="login-email">{t('authEmail')}</label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={submitting}
            required
          />
          <label htmlFor="login-password">{t('authPassword')}</label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={submitting}
            required
          />
          <div className="demo-confirm-actions">
            <button type="button" className="g" onClick={() => navigate('/today')}>{t('authContinueDemo')}</button>
            <button type="submit" disabled={submitting || !configured}>
              {submitting ? t('authSigningIn') : t('authSignIn')}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
