import { useState } from 'react';
import { Icon } from '../../components/ui/Icon.jsx';
import { BarList, Columns } from '../../components/ui/Charts.jsx';
import { EmptyState, Field, Modal, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { T } from '../../store/reducer.js';
import { communityProfile } from '../../domain/community.js';
import { dateInputValue, validateSessionPayload } from '../../domain/sessionPlanner.js';
import { PROGRAMS } from '../../config/constants.js';

const BAND_CLS = { good: 'Low', fair: 'Medium', poor: 'High' };
const OUT_COLOR = { Interested: 'var(--lo)', Undecided: 'var(--me)', Refused: 'var(--hi)', 'Re-engaged': 'var(--lo)', 'Safety concern': 'var(--hi)', Resolved: 'var(--lo)' };

function AddCommunitySessionModal({ state, defaultCommunity, onClose }) {
  const { dispatch } = useStore();
  const { t, localizeName, localizeCommunity, localizeText } = useT();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [community, setCommunity] = useState(defaultCommunity || Object.keys(state.communities)[0] || '');
  const [mobilizer, setMobilizer] = useState(state.mobilizers[0]?.i ?? '');
  const [format, setFormat] = useState(state.formats?.[0]?.f || '');
  const [date, setDate] = useState(dateInputValue(Date.now()));
  const [start, setStart] = useState('16:00');
  const [end, setEnd] = useState('17:00');
  const [venue, setVenue] = useState('');
  const [expected, setExpected] = useState(20);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const submit = () => {
    const payload = { title, community, mobilizer, format, date, start, end, venue, expected, notes };
    const checked = validateSessionPayload(state, payload, Date.now());
    if (!checked.valid) {
      setError(t('plFormErrors'));
      return;
    }
    dispatch(T.CREATE_SESSION, { ...payload, confirmConflict: true });
    toast(t('plSessionCreated'));
    onClose();
  };

  return (
    <Modal onClose={onClose} ariaLabel={t('cmAddSession')}>
      <h2>{t('cmAddSession')}</h2>
      {error && <div className="status-banner offline-banner" role="alert">{error}</div>}
      <Field label={t('plSessionTitle')}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} />
      </Field>
      <div className="row">
        <Field label={t('plCommunity')}>
          <select value={community} onChange={(e) => setCommunity(e.target.value)}>
            {Object.entries(state.communities).map(([id, item]) => (
              <option key={id} value={id}>{localizeCommunity(item.n)}</option>
            ))}
          </select>
        </Field>
        <Field label={t('plMobilizer')}>
          <select value={mobilizer} onChange={(e) => setMobilizer(e.target.value)}>
            {state.mobilizers.map((item) => (
              <option key={item.i} value={item.i}>{localizeName(item.n)}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label={t('plFormat')}>
        <select value={format} onChange={(e) => setFormat(e.target.value)}>
          {(state.formats || []).map((item) => (
            <option key={item.f} value={item.f}>{localizeText(item.f)}</option>
          ))}
        </select>
      </Field>
      <div className="row">
        <Field label={t('plDate')}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={t('plStart')}><input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label={t('plEnd')}><input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
      </div>
      <Field label={t('plVenue')}><input value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={160} /></Field>
      <Field label={t('plExpectedAttendance')}>
        <input type="number" min="0" value={expected} onChange={(e) => setExpected(e.target.value)} />
      </Field>
      <Field label={t('plNotes')}>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
      </Field>
      <div className="demo-confirm-actions">
        <button type="button" className="g" onClick={onClose}>{t('cancel')}</button>
        <button type="button" onClick={submit}>{t('plSaveSession')}</button>
      </div>
    </Modal>
  );
}

function AddCommunityChildModal({ communities, defaultCommunity, onClose }) {
  const { dispatch } = useStore();
  const { t, localizeCommunity, localizeText } = useT();
  const toast = useToast();
  const [f, setF] = useState({
    n: '',
    g: '',
    c: defaultCommunity || Object.keys(communities)[0] || '',
    p: PROGRAMS[0],
    ph: '',
    rf: '',
    lang: 'hi',
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = () => {
    if (!f.n.trim()) {
      toast(t('benEnterChildName'));
      return;
    }
    dispatch(T.ADD_BENEFICIARY, { ...f, n: f.n.trim() });
    toast(t('benAddedLocally'));
    onClose();
  };

  return (
    <Modal onClose={onClose} ariaLabel={t('cmAddChild')}>
      <h2>{t('cmAddChild')}</h2>
      <Field label={t('benChildFullName')}>
        <input value={f.n} onChange={set('n')} />
      </Field>
      <div className="row">
        <Field label={t('benCommunityReq')}>
          <select value={f.c} onChange={set('c')}>
            {Object.entries(communities).map(([k, c]) => (
              <option key={k} value={k}>{localizeCommunity(c.n)}</option>
            ))}
          </select>
        </Field>
        <Field label={t('benProgramReq')}>
          <select value={f.p} onChange={set('p')}>
            {PROGRAMS.map((p) => (
              <option key={p} value={p}>{localizeText(p)}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label={t('benGuardianName')}><input value={f.g} onChange={set('g')} /></Field>
      <div className="row">
        <Field label={t('benGuardianPhone')}><input inputMode="tel" value={f.ph} onChange={set('ph')} /></Field>
        <Field label={t('benReferralSource')}><input value={f.rf} onChange={set('rf')} /></Field>
      </div>
      <Field label={t('benPreferredLang')}>
        <select value={f.lang} onChange={set('lang')}>
          <option value="hi">हिन्दी</option>
          <option value="mr">मराठी</option>
          <option value="en">English</option>
        </select>
      </Field>
      <div className="demo-confirm-actions">
        <button type="button" className="g" onClick={onClose}>{t('cancel')}</button>
        <button type="button" onClick={submit}>{t('confirmAndSave')}</button>
      </div>
    </Modal>
  );
}

function Profile({ p }) {
  const { t, lang, localizeName, localizeCommunity, localizeText } = useT();
  const loc = { hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN';
  const month = (m) => new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString(loc, { month: 'short' });
  const fi = p.feedback.insights;
  return (
    <>
      <div className="card">
        <h2>{localizeCommunity(p.info.n)} · {t('cmProfile')}</h2>
        <p className="mut" style={{ margin: 0 }}>{t('cmAge')}: <b>{p.info.age}</b> · {t('cmInterests')}: <b>{p.info.int.map((x) => localizeText(x)).join(', ')}</b></p>
        <p className="mut" style={{ margin: '4px 0 0' }}>{t('cmIssues')}: {localizeText(p.info.iss)}</p>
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
          {p.mobilizers.map((m) => <div className="q" key={m.i}><div><b>{localizeName(m.n)}</b><br /><span className="mut">{localizeText(m.pk)}</span></div><span className="mut" style={{ textAlign: 'right' }}>{t('cmYouth', { n: m.youth })}<br />{t('cmVisits30', { n: m.visits30 })}</span></div>)}
        </div>
        <div className="card"><h2>{t('cmPockets')}</h2><BarList ariaLabel={t('cmPockets')} data={p.pockets.map((x) => ({ label: localizeText(x.name), value: x.n }))} /><p className="mut" style={{ fontSize: 12, marginTop: 10 }}>{t('cmNote')}</p></div>
      </div>
    </>
  );
}

export default function CommunitiesPage() {
  const { state } = useStore();
  const { t, localizeCommunity, localizeText } = useT();
  const { role } = useAuth();
  const canAdd = role !== 'supervisor';
  const now = Date.now();
  const [sel, setSel] = useState(null);
  const [sessionModalComm, setSessionModalComm] = useState(null);
  const [childModalComm, setChildModalComm] = useState(null);
  const keys = Object.keys(state.communities);
  if (!keys.length) return <><ScreenHeader id="communities" title={t('navComm')} /><EmptyState icon="community" title={t('navComm')}>{t('cmNoFeedback')}</EmptyState></>;
  const profiles = keys.map((k) => communityProfile(state, k, now));
  const cur = profiles.find((p) => p.key === sel);

  return (
    <>
      <ScreenHeader id="communities" title={t('navComm')} />
      {canAdd && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <button type="button" onClick={() => setSessionModalComm(cur?.key || keys[0])}>
            <Icon name="plus" /> {t('cmAddSession')}
          </button>
          <button type="button" className="g" onClick={() => setChildModalComm(cur?.key || keys[0])}>
            <Icon name="plus" /> {t('cmAddChild')}
          </button>
        </div>
      )}
      {cur ? (
        <>
          <button type="button" className="g sm" onClick={() => setSel(null)}>&larr; {t('cmBack')}</button>
          <Profile p={cur} />
        </>
      ) : (
        <div className="cols">
          {profiles.map((p) => (
            <div className="card" key={p.key}>
              <h2>{localizeCommunity(p.info.n)} <span className={`badge ${BAND_CLS[p.health.band]}`}>{p.health.score} · {t('cmBand_' + p.health.band)}</span></h2>
              <p className="mut" style={{ margin: '0 0 8px' }}>{p.info.age} · {localizeText(p.info.iss)}</p>
              <p style={{ margin: '0 0 4px' }}><b>{p.total}</b> {t('enrolled')} · <b>{p.active}</b> {t('active')} · <b>{p.atRisk}</b> {t('atRisk')} · <b>{p.dropped}</b> {t('droppedOut')}</p>
              <p className="mut" style={{ margin: '0 0 10px' }}>{t('cmAttendance')} {p.attendance}% · {t('cmCoverage')} {p.coverage}%</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => setSel(p.key)}><Icon name="community" /> {t('cmView')}</button>
                {canAdd && (
                  <>
                    <button type="button" className="g sm" onClick={() => setSessionModalComm(p.key)}><Icon name="plus" /> {t('cmAddSession')}</button>
                    <button type="button" className="g sm" onClick={() => setChildModalComm(p.key)}><Icon name="plus" /> {t('cmAddChild')}</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {sessionModalComm != null && (
        <AddCommunitySessionModal
          state={state}
          defaultCommunity={sessionModalComm}
          onClose={() => setSessionModalComm(null)}
        />
      )}
      {childModalComm != null && (
        <AddCommunityChildModal
          communities={state.communities}
          defaultCommunity={childModalComm}
          onClose={() => setChildModalComm(null)}
        />
      )}
    </>
  );
}
