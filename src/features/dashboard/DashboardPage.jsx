import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon.jsx';
import { ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { summarize } from '../../domain/dashboard.js';
import { DAY, VISIT_PERIOD_DAYS, VISIT_TARGETS } from '../../config/constants.js';

export default function DashboardPage() {
  const { state } = useStore(); const { t } = useT(); const toast = useToast(); const [tp, setTp] = useState('w');
  const now = Date.now(); const s = summarize(state, now);
  const visits = state.visits.filter((v) => v.ts > now - VISIT_PERIOD_DAYS[tp] * DAY).length;
  const newcomers = state.beneficiaries.filter((b) => b.en > now - 30 * DAY).length;
  const copy = async () => { try { await navigator.clipboard.writeText(s.text); toast('Copied to clipboard'); } catch { toast('Please select text and copy manually'); } };
  return (
    <>
      <ScreenHeader id="dashboard" title={t('navSupervisor')} />
      <div className="grid">
        {[[s.total, 'users', 'enrolled'], [s.active, 'userCheck', 'active'], [s.atRisk, 'alertTriangle', 'atRisk'], [s.dropped, 'userMinus', 'droppedOut']].map(([n, icon, key]) => (
          <div className="card" key={key}><b>{n}</b><span className="mut"><Icon name={icon} /> {t(key)}</span></div>
        ))}
      </div>
      {!s.consistent && <div className="status-banner offline-banner">Data consistency check failed: Active + At risk + Dropped ≠ Enrolled.</div>}
      <div className="card">
        <h2>Field visits</h2>
        <select value={tp} onChange={(e) => setTp(e.target.value)} aria-label="Visit target period"><option value="d">Today</option><option value="w">This week</option><option value="m">This month</option></select>
        <div className="bar"><i style={{ width: `${Math.min(100, (visits / VISIT_TARGETS[tp]) * 100)}%` }} /></div>
        <span className="mut">{visits} of {VISIT_TARGETS[tp]} visits target (placeholder targets)</span>
      </div>
      <div className="card"><h2>Registrations</h2><p>{newcomers} youth enrolled in the last 30 days</p></div>
      <div className="card">
        <h2>Executive summary</h2><p>{s.text}</p>
        <div style={{ marginTop: 10 }}><button className="g" onClick={copy}><Icon name="copy" /> Copy summary</button><Link to="/reports" className="btn g"><Icon name="reports" /> Open full reports <Icon name="arrowRight" /></Link></div>
      </div>
    </>
  );
}
