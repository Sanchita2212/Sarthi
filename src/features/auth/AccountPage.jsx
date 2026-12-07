import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';

export default function AccountPage() {
  const { t } = useT();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const logout = async () => {
    await signOut();
    navigate('/today', { replace: true });
  };
  return (
    <main className="auth-page">
      <section className="card auth-card" aria-labelledby="account-title">
        <h1 id="account-title">{t('authAccount')}</h1>
        <p>{t('authSignedInAs')}: <b>{user?.email || user?.id}</b></p>
        <p className="mut">{t('authBackendModeNotice')}</p>
        <div className="demo-confirm-actions">
          <button className="g" type="button" onClick={() => navigate('/today')}>{t('authContinueDemo')}</button>
          <button type="button" onClick={logout}>{t('authSignOut')}</button>
        </div>
      </section>
    </main>
  );
}
