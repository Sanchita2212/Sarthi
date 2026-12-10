import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon.jsx';
import { RiskBadge, StatusBadge } from '../../components/ui/Badges.jsx';
import { Avatar, AttendanceDots, EmptyState, Modal, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { T } from '../../store/reducer.js';
import { assessRisk } from '../../domain/risk.js';
import { withFeedbackRisk } from '../../domain/feedback.js';
import { attendancePct, attendanceTrend, daysSinceContact, statusOf } from '../../domain/beneficiary.js';
import { PROGRAMS, STATUS } from '../../config/constants.js';

const dt = (t, lang) => new Date(t).toLocaleDateString({ hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN', { day: 'numeric', month: 'short', year: '2-digit' });

function NoteModal({ b, onClose }) {
  const { dispatch } = useStore(); const { t, localizeName } = useT(); const toast = useToast(); const [text, setText] = useState(b.note || '');
  const displayName = localizeName(b.n);
  const save = () => { dispatch(T.ADD_NOTE, { id: b.id, text: text.trim() }); toast(`${t('noteSaved')} (${displayName})`); onClose(); };
  return (
    <Modal onClose={onClose}>
      <h3><Icon name="feedback" /> {t('benAddNoteFor', { name: displayName })}</h3>
      <label>{t('benNoteLabel')}</label>
      <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('benNotePlaceholder')} />
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button className="g" onClick={onClose}>{t('cancel')}</button><button onClick={save}><Icon name="check" /> {t('benSaveNote')}</button></div>
    </Modal>
  );
}

function AddForm({ communities }) {
  const { dispatch } = useStore(); const toast = useToast(); const { t, localizeCommunity, localizeText } = useT();
  const [f, setF] = useState({ n: '', g: '', c: Object.keys(communities)[0], p: PROGRAMS[0], ph: '', rf: '', lang: 'hi' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = () => { if (!f.n.trim()) return toast(t('benEnterChildName')); dispatch(T.ADD_BENEFICIARY, { ...f, n: f.n.trim() }); toast(t('benAddedLocally')); setF({ ...f, n: '', g: '', ph: '', rf: '' }); };
  return (
    <details className="card"><summary><b><Icon name="plus" /> {t('benAddNew')}</b></summary>
      <label>{t('benChildFullName')}</label><input value={f.n} onChange={set('n')} />
      <div className="row">
        <div><label>{t('benCommunityReq')}</label><select value={f.c} onChange={set('c')}>{Object.entries(communities).map(([k, c]) => <option key={k} value={k}>{localizeCommunity(c.n)}</option>)}</select></div>
        <div><label>{t('benProgramReq')}</label><select value={f.p} onChange={set('p')}>{PROGRAMS.map((p) => <option key={p} value={p}>{localizeText(p)}</option>)}</select></div>
      </div>
      <label>{t('benGuardianName')}</label><input value={f.g} onChange={set('g')} />
      <div className="row"><div><label>{t('benGuardianPhone')}</label><input inputMode="tel" value={f.ph} onChange={set('ph')} /></div><div><label>{t('benReferralSource')}</label><input value={f.rf} onChange={set('rf')} /></div></div>
      <label>{t('benPreferredLang')}</label>
      <select value={f.lang} onChange={set('lang')}><option value="hi">हिन्दी</option><option value="mr">मराठी</option><option value="en">English</option></select>
      <button onClick={submit}><Icon name="checkCircle" /> {t('confirmAndSave')}</button>
    </details>
  );
}

export default function BeneficiariesPage() {
  const { state, dispatch } = useStore(); const { t, lang, localizeName, localizeCommunity, localizeText } = useT(); const toast = useToast();
  const [q, setQ] = useState(''); const [fc, setFc] = useState(''); const [fs, setFs] = useState(''); const [noteFor, setNoteFor] = useState(null); const [limit, setLimit] = useState(30);
  const now = Date.now(); const { communities: C } = state, B = withFeedbackRisk(state, now);
  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    return B.filter((b) => (!query || b.n.toLowerCase().includes(query) || localizeName(b.n).toLowerCase().includes(query)) && (!fc || b.c === fc) && (!fs || statusOf(b, now) === fs))
      .sort((x, y) => assessRisk(y, now).score - assessRisk(x, now).score);
  }, [B, q, fc, fs, now, localizeName]);
  const toggleDrop = (b) => { dispatch(T.TOGGLE_DROPPED, { id: b.id }); toast(t(b.d ? 'benReinstated' : 'benMarkedDropped')); };
  const statusLabel = (s) => ({ [STATUS.ACTIVE]: t('active'), [STATUS.AT_RISK]: t('atRisk'), [STATUS.REENGAGED]: t('reEngaged'), [STATUS.DROPPED]: t('droppedOut') }[s] || s);
  return (
    <>
      <ScreenHeader id="people" title={t('navPeople')} />
      <div className="card">
        <input placeholder={t('benSearchPlaceholder')} value={q} onChange={(e) => { setQ(e.target.value); setLimit(30); }} aria-label={t('riskSearchLabel')} />
        <div className="row">
          <select value={fc} onChange={(e) => setFc(e.target.value)} aria-label={t('riskCommunityFilter')}><option value="">{t('riskAllCommunities')}</option>{Object.entries(C).map(([k, c]) => <option key={k} value={k}>{localizeCommunity(c.n)}</option>)}</select>
          <select value={fs} onChange={(e) => setFs(e.target.value)} aria-label={t('benFilterStatus')}><option value="">{t('benAllStatuses')}</option>{Object.values(STATUS).map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</select>
        </div>
      </div>
      <AddForm communities={C} />
      {!rows.length && <EmptyState icon="users" title={t('benNoneFound')}>{t('benNoneFoundSub')}</EmptyState>}
      {rows.slice(0, limit).map((b) => {
        const r = assessRisk(b, now); const pct = attendancePct(b);
        const displayName = localizeName(b.n);
        return (
          <div key={b.id} className={`profile-card ${!b.d && r.level === 'High' ? 'high-risk-highlight' : ''}`}>
            <div className="profile-top"><Avatar name={displayName} />
              <div className="profile-info">
                <div><b>{displayName}</b> <StatusBadge status={statusOf(b, now)} /> <RiskBadge level={r.level} /></div>
                <div className="mut" style={{ fontSize: 13, margin: '3px 0' }}>{localizeCommunity(C[b.c]?.n ?? b.c)} · <b>{localizeText(b.p)}</b> · {b.lang.toUpperCase()}</div>
                <div className="mut" style={{ fontSize: 12 }}><Icon name="clock" /> {t('contactDaysAgo', { days: daysSinceContact(b, now) })}{b.ph && <> · <Icon name="phone" /> {b.ph}</>}{b.rf && <> · {t('benRef')}: {localizeName(b.rf)}</>}</div>
              </div>
            </div>
            <div style={{ margin: '12px 0 6px', padding: '8px 10px', background: 'var(--bg)', borderRadius: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="mut" style={{ fontSize: 11, fontWeight: 600 }}>{t('benLast8Sessions')}</span><span className="mut" style={{ fontSize: 11 }}>{t('benTrend')}: {attendanceTrend(b)}</span></div>
              <AttendanceDots a={b.a} pct={pct} />
            </div>
            <div className="profile-quick-actions">
              <a className="btn sm g" href={b.ph ? `tel:${b.ph}` : undefined} onClick={(e) => { if (!b.ph) { e.preventDefault(); toast(t('benNoPhone')); } }}><Icon name="phone" /> {t('btnCall')}</a>
              <Link className="btn sm g" to={`/messages?b=${b.id}`}><Icon name="chat" /> {t('btnMessage')}</Link>
              <button className="sm g" onClick={() => setNoteFor(b)}><Icon name="plus" /> {t('btnAddNote')}</button>
              <button className="sm g" onClick={() => toggleDrop(b)}>{b.d ? <><Icon name="refresh" /> {t('benReinstate')}</> : <><Icon name="userMinus" /> {t('benMarkDropped')}</>}</button>
            </div>
            <details className="profile-tabs"><summary><Icon name="calendar" /> {t('historyTimeline')}</summary>
              <div style={{ fontSize: 13 }}>
                {(b.hs || []).slice(-12).reverse().map((h, i) => <p key={i} className="mut" style={{ margin: '3px 0' }}><span style={{ color: h.v ? 'var(--lo)' : 'var(--hi)' }}><Icon name={h.v ? 'check' : 'cross'} /></span> {dt(h.d, lang)} · {t(h.v ? 'present' : 'absent')}</p>)}
                {(b.nl || []).slice(-5).reverse().map((n, i) => <p key={i} className="mut" style={{ margin: '3px 0' }}><b>{dt(n.t, lang)}:</b> {n.x}</p>)}
                <p style={{ margin: '10px 0 4px' }}><b>{t('benFlagReasons')}:</b> {r.reasons.map((x) => localizeText(x)).join('; ') || t('riskNoIndicators')}</p>
              </div>
            </details>
          </div>);
      })}
      {rows.length > limit && <button className="g" style={{ width: '100%' }} onClick={() => setLimit(limit + 30)}>{t('fuShowMore')} ({limit} / {rows.length})</button>}
      {noteFor && <NoteModal b={noteFor} onClose={() => setNoteFor(null)} />}
    </>
  );
}
