import { useState } from 'react';
import { Icon } from '../../components/ui/Icon.jsx';
import { BarList, Columns } from '../../components/ui/Charts.jsx';
import { EmptyState, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { communityProfile } from '../../domain/community.js';

const BAND_CLS = { good: 'Low', fair: 'Medium', poor: 'High' };
const OUT_COLOR = { Interested: 'var(--lo)', Undecided: 'var(--me)', Refused: 'var(--hi)', 'Re-engaged': 'var(--lo)', 'Safety concern': 'var(--hi)', Resolved: 'var(--lo)' };

function Profile({ p }) {
  const { t, lang } = useT(); const loc = { hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN';
  const month = (m) => new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString(loc, { month: 'short' });
  const fi = p.feedback.insights;
  return (
    <>
      <div className="card">
        <h2>{p.info.n} · {t('cmProfile')}</h2>
        <p className="mut" style={{ margin: 0 }}>{t('cmAge')}: <b>{p.info.age}</b> · {t('cmInterests')}: <b>{p.info.int.join(', ')}</b></p>
        <p className="mut" style={{ margin: '4px 0 0' }}>{t('cmIssues')}: {p.info.iss}</p>
      </div>
      <div className="grid">
        {[[p.total, 'users', 'enrolled'], [p.active, 'userCheck', 'active'], [p.atRisk, 'alertTriangle', 'atRisk'], [p.dropped, 'userMinus', 'droppedOut']].map(([n, icon, k]) => <div className="card" key={k}><b>{n}</b><span className="mut"><Icon name={icon} /> {t(k)}</span></div>)}
        <div className="card"><b>{p.attendance}%</b><span className="mut">{t('cmAttendance')}</span></div>
        <div className="card"><b>{p.coverage}%</b><span className="mut">{t('cmCoverage')}</span></div>
        <div className="card"><b>{p.openFollowups}</b><span className="mut">{t('cmOpenFU')}</span></div>
      </div>
      <div className="card">
        <h2>{t('cmHealth')}: {p.health.score}/100 <span className={`badge ${BAND_CLS[p.health.band]}`}>{t('cmBand_' + p.health.band)}</span></h2>
        <details><summary><b>{t('cmHow')}</b></summary>
          <p className="mut">{t('cmFormula')}</p>
          <BarList ariaLabel={t('cmHealth')} max={100} unit="%" data={p.health.factors.map((f) => ({ label: t('cmFactor_' + f.key), value: f.value }))} />
          <div style={{ marginTop: 8 }}>{p.health.factors.map((f) => <p key={f.key} className="mut" style={{ margin: '2px 0', fontSize: 13 }}>{t('cmFactor_' + f.key)}: {f.value}% × {t('cmWeight', { w: Math.round(f.weight * 100) })} = {t('cmPoints', { p: f.points })}</p>)}</div>
        </details>
      </div>
      <div className="cols">
        <div className="card"><h2>{t('cmEnrolTrend')}</h2><Columns ariaLabel={t('cmEnrolTrend')} data={p.enrollmentTrend.map((x) => ({ label: month(x.month), value: x.count }))} /></div>
        <div className="card"><h2>{t('cmFeedbackDist')} ({p.feedback.total})</h2>
          {p.feedback.total ? <BarList ariaLabel={t('cmFeedbackDist')} data={Object.entries(p.feedback.outcomes).map(([k, v]) => ({ label: t('fbOut_' + k), value: v, color: OUT_COLOR[k] }))} /> : <p className="mut">{t('cmNoFeedback')}</p>}
          <h3 style={{ margin: '14px 0 6px' }}>{t('cmObjections')}</h3>
          {fi.top.length ? <BarList ariaLabel={t('cmObjections')} color="var(--me)" data={fi.top.map((x) => ({ label: t('fbCat_' + x.cat), value: x.n }))} /> : <p className="mut">{t('cmNoFeedback')}</p>}
        </div>
      </div>
      <div className="card" data-testid="cm-feedback-insights"><h2>{t('cmFbInsights')}</h2>
        <div className="grid">{[[fi.total, 'cmFbTotal'], [fi.resolved, 'cmFbResolved'], [fi.unresolved, 'cmFbUnresolved'], [fi.safetyOpen, 'cmFbSafety']].map(([n, k]) => <div className="card" key={k}><b>{n}</b><span className="mut">{t(k)}</span></div>)}</div>
        <h3 style={{ margin: '6px 0' }}>{t('cmFbTrend')}</h3><Columns ariaLabel={t('cmFbTrend')} data={fi.trend.map((x) => ({ label: month(x.month), value: x.total }))} />
        <p className="mut" style={{ fontSize: 12, marginTop: 10 }}>{t('cmFbHow')}</p>
      </div>
      <div className="cols">
        <div className="card"><h2>{t('cmMobilizers')}</h2>
          {p.mobilizers.map((m) => <div className="q" key={m.i}><div><b>{m.n}</b><br /><span className="mut">{m.pk}</span></div><span className="mut" style={{ textAlign: 'right' }}>{t('cmYouth', { n: m.youth })}<br />{t('cmVisits30', { n: m.visits30 })}</span></div>)}
        </div>
        <div className="card"><h2>{t('cmPockets')}</h2><BarList ariaLabel={t('cmPockets')} data={p.pockets.map((x) => ({ label: x.name, value: x.n }))} /><p className="mut" style={{ fontSize: 12, marginTop: 10 }}>{t('cmNote')}</p></div>
      </div>
    </>
  );
}

export default function CommunitiesPage() {
  const { state } = useStore(); const { t } = useT(); const now = Date.now(); const [sel, setSel] = useState(null);
  const keys = Object.keys(state.communities);
  if (!keys.length) return <><ScreenHeader id="communities" title={t('navComm')} /><EmptyState icon="community" title={t('navComm')}>{t('cmNoFeedback')}</EmptyState></>;
  const profiles = keys.map((k) => communityProfile(state, k, now)), cur = profiles.find((p) => p.key === sel);
  return (
    <>
      <ScreenHeader id="communities" title={t('navComm')} />
      {cur ? <><button className="g sm" onClick={() => setSel(null)}>&larr; {t('cmBack')}</button><Profile p={cur} /></> : (
        <div className="cols">
          {profiles.map((p) => (
            <div className="card" key={p.key}>
              <h2>{p.info.n} <span className={`badge ${BAND_CLS[p.health.band]}`}>{p.health.score} · {t('cmBand_' + p.health.band)}</span></h2>
              <p className="mut" style={{ margin: '0 0 8px' }}>{p.info.age} · {p.info.iss}</p>
              <p style={{ margin: '0 0 4px' }}><b>{p.total}</b> {t('enrolled')} · <b>{p.active}</b> {t('active')} · <b>{p.atRisk}</b> {t('atRisk')} · <b>{p.dropped}</b> {t('droppedOut')}</p>
              <p className="mut" style={{ margin: '0 0 10px' }}>{t('cmAttendance')} {p.attendance}% · {t('cmCoverage')} {p.coverage}%</p>
              <button onClick={() => setSel(p.key)}><Icon name="community" /> {t('cmView')}</button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
