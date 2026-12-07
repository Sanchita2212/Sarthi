import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon.jsx';
import { RiskBadge } from '../../components/ui/Badges.jsx';
import { EmptyState, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { assessRisk } from '../../domain/risk.js';
import { withFeedbackRisk } from '../../domain/feedback.js';
import { DAY } from '../../config/constants.js';

const ACTIONS = [['attendance', 'checkCircle', 'actAttendance'], ['field', 'mic', 'actVoice'], ['followups', 'alertTriangle', 'actFollowup'], ['messages', 'chat', 'actMessage']];

export default function TodayPage() {
  const { state } = useStore(); const { t, lang } = useT(); const now = Date.now();
  const { communities: C, sessions } = state, B = withFeedbackRisk(state, now);
  const upcoming = sessions.filter((s) => s.w >= now - DAY).sort((x, y) => x.w - y.w).slice(0, 3);
  const queue = B.filter((b) => !b.d && assessRisk(b, now).level !== 'Low').sort((x, y) => assessRisk(y, now).score - assessRisk(x, now).score).slice(0, 3);
  const dateStr = new Date().toLocaleDateString({ hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
  return (
    <>
      <ScreenHeader id="today" title={t('todayTitle')} />
      <p className="mut" style={{ marginBottom: 16 }}>{dateStr} · {t('todaySub')}</p>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 14, marginBottom: 20 }}>
        {ACTIONS.map(([path, icon, key]) => (
          <Link key={path} to={`/${path}`} className="action-card"><Icon name={icon} /><div><b>{t(key)}</b><span>{t(key + 'Sub')}</span></div></Link>
        ))}
      </div>
      <div className="card">
        <h2>{t('todaySessions')}</h2>
        {upcoming.length ? upcoming.map((s, i) => (
          <div className="q" key={i}><div><b>{s.f}</b><br /><span className="mut">{C[s.c]?.n}</span></div><span className="mut" style={{ fontWeight: 600 }}>{new Date(s.w).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span></div>
        )) : <EmptyState icon="calendar" title="No sessions scheduled for today">Check the session planner or schedule a new community workshop.</EmptyState>}
      </div>
      <div className="card">
        <h2>{t('topFollowups')}</h2>
        {queue.length ? queue.map((b) => { const r = assessRisk(b, now); return (
          <div key={b.id} className={`q ${r.level === 'High' ? 'high-risk-highlight' : ''}`} style={{ padding: 10, borderRadius: 10 }}>
            <div><b>{b.n}</b> <RiskBadge level={r.level} /><br /><span className="mut">{C[b.c]?.n} · {r.reasons[0] || 'Attendance flag'}</span></div>
            <Link className="btn g sm" to={`/messages?b=${b.id}`}><Icon name="chat" /> Message</Link>
          </div>); }) : <EmptyState icon="checkCircle" title="All clear today">No urgent follow-up visits needed.</EmptyState>}
      </div>
      <div className="card" style={{ background: 'var(--pri-l)', borderColor: 'var(--pri)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div><b style={{ color: 'var(--nv)' }}><Icon name="dashboard" /> {t('supervisorLink')}</b><p className="mut" style={{ margin: '2px 0 0' }}>{t('supervisorDesc')}</p></div>
          <Link to="/dashboard" className="btn sm">{t('supervisorLink')} <Icon name="arrowRight" /></Link>
        </div>
      </div>
    </>
  );
}
