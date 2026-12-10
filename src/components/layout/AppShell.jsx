import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Icon } from '../ui/Icon.jsx';
import { Modal } from '../ui/Kit.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useOnlineStatus } from '../../hooks/useOnlineStatus.js';
import { useStore } from '../../store/StoreProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { LANGS, STORAGE } from '../../config/constants.js';
import { loadRaw, saveRaw } from '../../services/storage.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { defaultHomeForRole } from '../../auth/ProtectedRoute.jsx';

// Layout only. Navigation data is injected (props) so components/ never imports app/.
export default function AppShell({ groups, phoneNav }) {
  const { t, lang, setLang, localizeName } = useT(); const { pathname } = useLocation();
  const [menu, setMenu] = useState(false); const [col, setCol] = useState(false); const [confirmReset, setConfirmReset] = useState(false);
  const [mobileViewport, setMobileViewport] = useState(() => window.matchMedia?.('(max-width: 819px)').matches ?? false);
  const menuTriggerRef = useRef(null); const sidebarRef = useRef(null); const drawerWasOpen = useRef(false);
  const [theme, setTheme] = useState(() => {
    const saved = loadRaw(STORAGE.THEME);
    return saved === 'light' || saved === 'dark' ? saved : null;
  });
  const systemTheme = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  const activeTheme = theme || systemTheme;
  const net = useOnlineStatus(); const { resetDemo } = useStore(); const toast = useToast();
  const { configured, session, user, role, signOut } = useAuth();
  const homePath = defaultHomeForRole(role);
  const roleLabel = role === 'supervisor' ? t('authRoleSupervisor') : t('authRoleMobilizer');
  const reset = () => { resetDemo(); setConfirmReset(false); toast(t('resetDemoDone')); };
  const closeMenu = useCallback(() => { setMenu(false); menuTriggerRef.current?.focus(); }, []);
  useEffect(() => { setMenu(false); scrollTo(0, 0); }, [pathname]);
  useEffect(() => { document.body.classList.toggle('menu', menu); document.body.classList.toggle('col', col); }, [menu, col]);
  useEffect(() => {
    const query = window.matchMedia?.('(max-width: 819px)');
    if (!query) return undefined;
    const updateViewport = (event) => setMobileViewport(event.matches);
    query.addEventListener('change', updateViewport);
    return () => query.removeEventListener('change', updateViewport);
  }, []);
  useEffect(() => {
    if (!menu || !mobileViewport) {
      if (drawerWasOpen.current) {
        drawerWasOpen.current = false;
        if (mobileViewport) menuTriggerRef.current?.focus();
        else document.querySelector('#sb a[aria-current="page"]')?.focus();
      }
      return undefined;
    }

    drawerWasOpen.current = true;
    const sidebar = sidebarRef.current;
    const getFocusable = () => Array.from(sidebar?.querySelectorAll('a[href], button:not(:disabled)') || [])
      .filter((element) => element.getClientRects().length > 0);
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = getFocusable();
      if (!focusable.length) {
        event.preventDefault();
        sidebar?.focus();
        return;
      }
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !sidebar?.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !sidebar?.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    sidebar?.querySelector('.sidebar-close')?.focus();
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menu, mobileViewport, closeMenu]);
  useEffect(() => {
    if (theme) {
      document.documentElement.dataset.theme = theme;
      saveRaw(STORAGE.THEME, theme);
    } else {
      delete document.documentElement.dataset.theme;
    }
  }, [theme]);
  return (
    <>
      <header id="top">
        <button
          ref={menuTriggerRef}
          className="btn g sm"
          onClick={() => (menu ? closeMenu() : setMenu(true))}
          aria-label={t(menu ? 'closeNavigation' : 'openNavigation')}
          aria-expanded={menu}
          aria-controls="sb"
          id="menuBtn"
          type="button"
        ><Icon name={menu ? 'cross' : 'menu'} /></button>
        <Link className="top-brand" to={homePath} aria-label={`${t('brandHome')}: ${t('brandName')} — ${t('brandSubtitle')}`}>
          <span className="top-brand-mark"><Icon name="bus" /></span>
          <span className="top-brand-copy"><b>{t('brandName')}</b><span>{t('brandSubtitle')}</span></span>
        </Link>
        <div className="lang-switch" role="group" aria-label={t('languageSelection')} style={{ marginLeft: 'auto' }}>
          {LANGS.map((l) => <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>{{ en: 'EN', hi: 'हिन्दी', mr: 'मराठी' }[l]}</button>)}
        </div>
        {configured && session && (
          <>
            <Link className="btn g sm" to="/account" title={user?.email || ''}>
              <span>{user?.name ? `${localizeName(user.name)} (${roleLabel})` : roleLabel}</span>
            </Link>
            <button type="button" className="btn g sm" onClick={() => signOut()}>
              {t('authSignOut')}
            </button>
          </>
        )}
        {configured && !session && (
          <Link className="btn g sm" to="/login">
            {t('authSignIn')}
          </Link>
        )}
      </header>
      {menu && mobileViewport && <button className="menu-backdrop" type="button" aria-label={t('closeNavigation')} onClick={closeMenu} />}
      <aside id="sb" ref={sidebarRef} aria-label={t('mainNavigation')} aria-hidden={mobileViewport && !menu ? 'true' : undefined}>
        <div className="sidebar-head">
          <Link className="br" to={homePath} aria-label={`${t('brandHome')}: ${t('brandName')} — ${t('brandSubtitle')}`}>
            <div className="lg"><Icon name="bus" /></div><div><b>{t('brandName')}</b><span>{t('brandSubtitle')}</span></div>
          </Link>
          <button className="sidebar-close" type="button" aria-label={t('closeNavigation')} onClick={closeMenu}><Icon name="cross" /></button>
        </div>
        {groups.map((g) => (
          <div key={g.title}>
            <div className="sb-group">{t(g.title)}</div>
            {g.items.map((r) => <NavLink key={r.id} to={`/${r.path}`} className={({ isActive }) => (isActive ? 'on' : '')}><Icon name={r.icon} /><span className="l">{t(r.label)}</span></NavLink>)}
          </div>
        ))}
        <button className="collapse-btn" onClick={() => setCol(!col)} aria-label={t('collapseNavigation')}><Icon name="collapse" /> <span className="l">{t('collapseNavigation')}</span></button>
      </aside>
      <nav id="bn" aria-label={t('bottomNavigation')}>
        {phoneNav.map((r) => <NavLink key={r.id} to={`/${r.path}`} className={({ isActive }) => (isActive ? 'on' : '')}><Icon name={r.icon} /><span>{t(r.phone)}</span></NavLink>)}
      </nav>
      <div id="bannerBar" role="region" aria-label={t('systemNotifications')}>
        <div className="status-banner demo-banner" data-testid="demo-indicator">
          <div className="demo-copy"><b>{t('demoMode')}</b><span>{t('demoNotice')}</span></div>
          <button className="demo-reset" onClick={() => setConfirmReset(true)}>{t('resetDemo')}</button>
        </div>
        {!net.online && <div className="status-banner offline-banner"><span><b>{t('offlineLabel')}:</b> {net.queued ? t('offlineQueued', { count: net.queued }) : t('offlineReady')}</span></div>}
        {net.synced > 0 && <div className="status-banner sync-banner"><span><b>{t('syncCompleteLabel')}:</b> {t('syncCompleteCount', { count: net.synced })}</span></div>}
      </div>
      <main className="screen-fade" key={pathname}><Outlet /></main>
      <button
        className="theme-toggle"
        type="button"
        onClick={() => setTheme(activeTheme === 'dark' ? 'light' : 'dark')}
        aria-label={t(activeTheme === 'dark' ? 'themeSwitchLight' : 'themeSwitchDark')}
        title={t(activeTheme === 'dark' ? 'themeSwitchLight' : 'themeSwitchDark')}
        aria-pressed={activeTheme === 'dark'}
      >
        <Icon name={activeTheme === 'dark' ? 'sun' : 'moon'} /><span>{t(activeTheme === 'dark' ? 'themeLight' : 'themeDark')}</span>
      </button>
      {confirmReset && <Modal ariaLabel={t('resetDemo')} onClose={() => setConfirmReset(false)}>
        <h3>{t('resetDemo')}</h3>
        <p>{t('resetDemoConfirm')}</p>
        <div className="demo-confirm-actions">
          <button className="g" onClick={() => setConfirmReset(false)}>{t('cancel')}</button>
          <button className="demo-reset" onClick={reset}>{t('resetDemo')}</button>
        </div>
      </Modal>}
    </>
  );
}
