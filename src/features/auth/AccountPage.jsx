import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { defaultHomeForRole } from '../../auth/ProtectedRoute.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';

export default function AccountPage() {
  const { t, localizeName } = useT();
  const navigate = useNavigate();
  const { user, role, signOut } = useAuth();
  const logout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };
  const roleLabel = role === 'supervisor' ? t('authRoleSupervisor') : t('authRoleMobilizer');
  return (
    <main className="auth-page">
      <section className="card auth-card" aria-labelledby="account-title">
        <h1 id="account-title">{t('authAccount')}</h1>
        {user?.name && <p>{t('authFullName')}: <b>{localizeName(user.name)}</b></p>}
        <p>{t('authSignedInAs')}: <b>{user?.email || user?.id}</b></p>
        <p>{t('authRoleLabel')}: <b>{roleLabel}</b></p>
        <div className="demo-confirm-actions">
          <button className="g" type="button" onClick={() => navigate(defaultHomeForRole(role))}>
            {t('authBackToPortal')}
          </button>
          <button type="button" onClick={logout}>{t('authSignOut')}</button>
        </div>
      </section>
    </main>
  );
}
