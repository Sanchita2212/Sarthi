import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon.jsx';
import { ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { summarize } from '../../domain/dashboard.js';
import { DAY, VISIT_PERIOD_DAYS, VISIT_TARGETS } from '../../config/constants.js';

export default function DashboardPage() {
  const { state } = useStore();
  const { t, lang, localizeName, localizeCommunity, localizeText } = useT();
  const toast = useToast();
  const { role } = useAuth();
  const isMobilizer = role === 'mobilizer';
  const [tp, setTp] = useState('w');
  const now = Date.now();
  const s = summarize(state, now);
  const visits = state.visits.filter((v) => v.ts > now - VISIT_PERIOD_DAYS[tp] * DAY).length;
  const newcomers = state.beneficiaries.filter((b) => b.en > now - 30 * DAY).length;
  const recentVisits = [...state.visits].sort((a, b) => b.ts - a.ts).slice(0, 5);
  const locale = { hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN';
  const formatDate = (ts) => new Date(ts).toLocaleDateString(locale, { day: 'numeric', month: 'short' });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(s.text);
      toast(t('dashCopied'));
    } catch {
      toast(t('dashCopyManual'));
    }
  };

  return (
    <>
      <ScreenHeader id="dashboard" title={t(isMobilizer ? 'navDashboard' : 'navSupervisor')} />
      <div className="grid">
        {[[s.total, 'users', 'enrolled'], [s.active, 'userCheck', 'active'], [s.atRisk, 'alertTriangle', 'atRisk'], [s.dropped, 'userMinus', 'droppedOut']].map(([n, icon, key]) => (
          <div className="card" key={key}><b>{n}</b><span className="mut"><Icon name={icon} /> {t(key)}</span></div>
        ))}
      </div>
      {!s.consistent && <div className="status-banner offline-banner">{t('dashConsistencyError')}</div>}
      <div className="card">
        <h2>{t('dashFieldVisits')}</h2>
        <select value={tp} onChange={(e) => setTp(e.target.value)} aria-label={t('dashVisitPeriod')}>
          <option value="d">{t('dashPeriodToday')}</option>
          <option value="w">{t('dashPeriodWeek')}</option>
          <option value="m">{t('dashPeriodMonth')}</option>
        </select>
        <div className="bar"><i style={{ width: `${Math.min(100, (visits / VISIT_TARGETS[tp]) * 100)}%` }} /></div>
        <span className="mut">{t('dashVisitProgress', { count: visits, target: VISIT_TARGETS[tp] })}</span>
      </div>
      <div className="card">
        <h2>{t('dashRegistrations')}</h2>
        <p>{t('dashRegistrationsCount', { count: newcomers })}</p>
      </div>
      {!isMobilizer && (
        <div className="card">
          <h2>{t('supRecentMobilizerActivity')}</h2>
          <p className="mut" style={{ marginBottom: 8 }}>{t('supRecentMobilizerActivitySub')}</p>
          {recentVisits.map((v, idx) => {
            const ben = state.beneficiaries.find((b) => b.id === v.bid);
            const mob = state.mobilizers.find((m) => m.i === v.mob);
            const comm = ben ? state.communities[ben.c] : null;
            return (
              <div className="q" key={v.id || idx}>
                <div>
                  <b>{localizeName(mob?.n || t('teamUnassigned'))}</b> → <span>{localizeName(ben?.n || '')}</span>
                  <div className="mut">
                    {comm ? `${localizeCommunity(comm.n)} · ` : ''}
                    {localizeText(v.res || '')}
                  </div>
                </div>
                <span className="mut">{formatDate(v.ts)}</span>
              </div>
            );
          })}
          <div style={{ marginTop: 10 }}>
            <Link to="/mobilizers" className="btn g sm">
              <Icon name="userCheck" /> {t('navMobilizers')} <Icon name="arrowRight" />
            </Link>
          </div>
        </div>
      )}
      <div className="card">
        <h2>{t('dashExecSummary')}</h2>
        <p>{t('dashExecSummaryText', { total: s.total, active: s.active, atRisk: s.atRisk, dropped: s.dropped })}</p>
        <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="g" onClick={copy}><Icon name="copy" /> {t('dashCopySummary')}</button>
          <Link to="/reports" className="btn g"><Icon name="reports" /> {t('dashOpenReports')} <Icon name="arrowRight" /></Link>
        </div>
      </div>
    </>
  );
}
