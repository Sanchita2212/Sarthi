import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { defaultHomeForRole } from '../../auth/ProtectedRoute.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { LANGS } from '../../config/constants.js';
import { Icon } from '../../components/ui/Icon.jsx';

export default function LoginPage() {
  const { t, lang, setLang } = useT();
  const { configured, loading, session, role: activeRole, register, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [selectedRole, setSelectedRole] = useState('mobilizer');
  const [mode, setMode] = useState('signin'); // 'signin' | 'register'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (loading) return null;
  if (session) return <Navigate to={defaultHomeForRole(activeRole)} replace />;

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setFormError('');
    setFormSuccess('');
    setPassword('');
  };

  const switchRole = (nextRole) => {
    setSelectedRole(nextRole);
    setFormError('');
    setFormSuccess('');
  };

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    setFormSuccess('');
    if (!configured) {
      setFormError(t('authNotConfigured'));
      return;
    }
    if (mode === 'register' && !name.trim()) {
      setFormError(t('authNameRequired'));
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
    if (mode === 'register' && password.length < 6) {
      setFormError(t('authPasswordMin'));
      return;
    }

    setSubmitting(true);
    if (mode === 'register') {
      const { error } = await register({
        name: name.trim(),
        email: email.trim(),
        password,
        role: selectedRole,
      });
      setSubmitting(false);
      if (error) {
        setFormError(error.message || t('authRegisterFailed'));
        return;
      }
      setMode('signin');
      setPassword('');
      setFormSuccess(t('authRegisterSuccess'));
      return;
    }

    const { error } = await signIn(email.trim(), password, selectedRole);
    setSubmitting(false);
    if (error) {
      setFormError(error.message || t('authLoginFailed'));
      return;
    }
    const destination = location.state?.from && location.state.from !== '/login'
      ? location.state.from
      : defaultHomeForRole(selectedRole);
    navigate(destination, { replace: true });
  };

  return (
    <main className="auth-page">
      <section className="card auth-card" aria-labelledby="login-title">
        <div className="auth-top-row">
          <div className="auth-brand">
            <span className="top-brand-mark"><Icon name="bus" /></span>
            <span>
              <b>{t('brandName')}</b>
              <span className="mut" style={{ display: 'block', fontSize: 12 }}>{t('brandSubtitle')}</span>
            </span>
          </div>
          <div className="lang-switch" role="group" aria-label={t('languageSelection')}>
            {LANGS.map((l) => (
              <button key={l} type="button" className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>
                {{ en: 'EN', hi: 'हिन्दी', mr: 'मराठी' }[l]}
              </button>
            ))}
          </div>
        </div>

        <h1 id="login-title">{t('authPortalTitle')}</h1>
        <p className="mut">{t('authPortalSubtitle')}</p>

        <div className="auth-role-tabs" role="tablist" aria-label={t('authSelectRole')}>
          <button
            type="button"
            role="tab"
            aria-selected={selectedRole === 'mobilizer'}
            className={`auth-role-tab ${selectedRole === 'mobilizer' ? 'on' : ''}`}
            onClick={() => switchRole('mobilizer')}
          >
            <Icon name="userCheck" />
            <span>{t('authRoleMobilizer')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={selectedRole === 'supervisor'}
            className={`auth-role-tab ${selectedRole === 'supervisor' ? 'on' : ''}`}
            onClick={() => switchRole('supervisor')}
          >
            <Icon name="dashboard" />
            <span>{t('authRoleSupervisor')}</span>
          </button>
        </div>

        <div className="auth-mode-tabs" role="tablist" aria-label={t('authModeLabel')}>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            className={`auth-mode-tab ${mode === 'signin' ? 'on' : ''}`}
            onClick={() => switchMode('signin')}
          >
            {t('authSignIn')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`auth-mode-tab ${mode === 'register' ? 'on' : ''}`}
            onClick={() => switchMode('register')}
          >
            {t('authRegister')}
          </button>
        </div>

        {formSuccess && <div className="status-banner sync-banner" role="status">{formSuccess}</div>}
        {formError && <div className="status-banner offline-banner" role="alert">{formError}</div>}

        <form onSubmit={submit} noValidate>
          {mode === 'register' && (
            <>
              <label htmlFor="auth-name">{t('authFullName')}</label>
              <input
                id="auth-name"
                name="name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t('authFullNamePlaceholder')}
                disabled={submitting}
                required
              />
            </>
          )}
          <label htmlFor="login-email">{t('authEmail')}</label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={t('authEmailPlaceholder')}
            disabled={submitting}
            required
          />
          <label htmlFor="login-password">{t('authPassword')}</label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={t('authPasswordPlaceholder')}
            disabled={submitting}
            required
          />
          <div className="demo-confirm-actions" style={{ marginTop: 12 }}>
            {mode === 'signin' ? (
              <button type="button" className="g" onClick={() => switchMode('register')}>
                {t('authNeedRegister')}
              </button>
            ) : (
              <button type="button" className="g" onClick={() => switchMode('signin')}>
                {t('authAlreadyRegistered')}
              </button>
            )}
            <button type="submit" disabled={submitting}>
              {submitting
                ? t(mode === 'register' ? 'authRegistering' : 'authSigningIn')
                : t(mode === 'register' ? 'authRegisterBtn' : 'authSignIn')}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
