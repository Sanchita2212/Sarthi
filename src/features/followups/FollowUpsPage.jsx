import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon.jsx';
import { RiskBadge } from '../../components/ui/Badges.jsx';
import { EmptyState, Field, Modal, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { T } from '../../store/reducer.js';
import { assessRisk } from '../../domain/risk.js';
import { recommendedActions } from '../../domain/riskHistory.js';
import { defaultDue, findOpenDuplicate, followUpCounts, followUpQueue, suggestedFollowUps } from '../../domain/followup.js';
import { fromDateInput, toDateInput } from '../../domain/dates.js';
import { FOLLOWUP } from '../../config/constants.js';

const ST_KEY = { Pending: 'fuStPending', 'Due today': 'fuStDueToday', Overdue: 'fuStOverdue', Completed: 'fuStCompleted', Rescheduled: 'fuStRescheduled' };
const ST_CLS = { Pending: 'Neutral', 'Due today': 'Medium', Overdue: 'High', Completed: 'Active', Rescheduled: 'ReEngaged' };
const PAGE = 25;

function useFmt() {
  const { lang } = useT(); const loc = { hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN';
  return (ts) => new Date(ts).toLocaleDateString(loc, { day: 'numeric', month: 'short' });
}

function CompleteModal({ item, onClose }) {
  const { dispatch } = useStore(); const { t } = useT(); const toast = useToast(); const [via, setVia] = useState('visit'); const [notes, setNotes] = useState('');
  const save = () => { dispatch(T.COMPLETE_FOLLOWUP, { id: item.f.id, via, notes }); toast(t('fuCompletedToast', { name: item.b?.n ?? '' })); onClose(); };
  return (
    <Modal onClose={onClose}>
      <h3>{t('fuCompleteTitle')}: {item.b?.n}</h3>
      <Field label={t('fuHow')}><select value={via} onChange={(e) => setVia(e.target.value)}><option value="visit">{t('fuViaVisit')}</option><option value="call">{t('fuViaCall')}</option></select></Field>
      <Field label={t('fuCompletionNotes')}><textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button className="g" onClick={onClose}>{t('cancel')}</button><button onClick={save}><Icon name="checkCircle" /> {t('fuComplete')}</button></div>
    </Modal>
  );
}

function RescheduleModal({ item, onClose }) {
  const { dispatch } = useStore(); const { t } = useT(); const toast = useToast(); const fmt = useFmt();
  const [date, setDate] = useState(toDateInput(Math.max(item.f.due, Date.now()))); const [why, setWhy] = useState('');
  const save = () => { const due = fromDateInput(date); if (due == null) return toast(t('fuInvalidDate')); dispatch(T.RESCHEDULE_FOLLOWUP, { id: item.f.id, due, reason: why.trim() }); toast(t('fuRescheduledToast', { date: fmt(due) })); onClose(); };
  return (
    <Modal onClose={onClose}>
      <h3>{t('fuRescheduleTitle')}: {item.b?.n}</h3>
      <Field label={t('fuNewDue')}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label={t('fuRescheduleReason')}><input value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button className="g" onClick={onClose}>{t('cancel')}</button><button onClick={save}><Icon name="calendar" /> {t('fuReschedule')}</button></div>
    </Modal>
  );
}

function NewForm({ initialBid }) {
  const { state, dispatch } = useStore(); const { t } = useT(); const toast = useToast();
  const { beneficiaries: B, mobilizers: M } = state;
  const [q, setQ] = useState(''); const [bid, setBid] = useState(initialBid ?? ''); const [reason, setReason] = useState('absences'); const [priority, setPriority] = useState('Medium');
  const [mob, setMob] = useState(''); const [due, setDue] = useState(toDateInput(defaultDue(Date.now(), 'Medium'))); const [notes, setNotes] = useState('');
  const matches = useMemo(() => B.filter((b) => !q || b.n.toLowerCase().includes(q.toLowerCase())).slice(0, 25), [B, q]);
  const child = B.find((b) => b.id === +bid);
  const dup = child && findOpenDuplicate(state.followups, child.id, reason);
  const submit = () => {
    if (!child) return toast(t('fuPickChild'));
    if (dup) return toast(t('fuDuplicate', { name: child.n }));
    const d = fromDateInput(due); if (d == null) return toast(t('fuInvalidDate'));
    dispatch(T.CREATE_FOLLOWUP, { bid: child.id, reason, priority, due: d, mob: mob === '' ? undefined : +mob, notes: notes.trim() });
    toast(t('fuCreated', { name: child.n })); setNotes('');
  };
  return (
    <details className="card" open={initialBid != null}><summary><b><Icon name="plus" /> {t('fuNew')}</b></summary>
      <Field label={t('fuSearchChild')}><input value={q} onChange={(e) => setQ(e.target.value)} /></Field>
      <Field label={t('fuChild')}>
        <select value={bid} onChange={(e) => setBid(e.target.value)}>
          <option value="">{matches.length ? '—' : t('fuNoChild')}</option>{matches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}
        </select>
      </Field>
      <div className="row">
        <Field label={t('fuReason')}><select value={reason} onChange={(e) => setReason(e.target.value)}>{FOLLOWUP.REASONS.map((r) => <option key={r} value={r}>{t('fuReason_' + r)}</option>)}</select></Field>
        <Field label={t('fuPriority')}><select value={priority} onChange={(e) => { setPriority(e.target.value); setDue(toDateInput(defaultDue(Date.now(), e.target.value))); }}>{FOLLOWUP.PRIORITIES.map((p) => <option key={p} value={p}>{t('fuPrio' + p)}</option>)}</select></Field>
      </div>
      <div className="row">
        <Field label={t('fuAssignee')}><select value={mob} onChange={(e) => setMob(e.target.value)}><option value="">{child ? (M[child.mob]?.n ?? t('fuUnassigned')) : '—'}</option>{M.map((m) => <option key={m.i} value={m.i}>{m.n}</option>)}</select></Field>
        <Field label={t('fuDue')}><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
      </div>
      <Field label={t('fuNotes')}><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      {dup && <p className="mut" role="alert" style={{ color: 'var(--hi)' }}>{t('fuDuplicate', { name: child.n })}</p>}
      <button onClick={submit} disabled={!!dup}><Icon name="checkCircle" /> {t('fuCreate')}</button>
    </details>
  );
}

function Card({ item, mobilizers, onComplete, onReschedule }) {
  const { dispatch } = useStore(); const { t } = useT(); const toast = useToast(); const fmt = useFmt();
  const { f, b, status, rank } = item, now = Date.now(), done = status === 'Completed';
  const risk = b ? assessRisk(b, now) : null, name = (i) => mobilizers[i]?.n ?? t('fuUnassigned');
  const actions = risk ? recommendedActions(risk.reasons) : [];
  const histText = (h) => h.action === 'created' ? t('fuHistCreated') : h.action === 'rescheduled' ? t('fuHistRescheduled', { from: fmt(h.from), to: fmt(h.to) })
    : h.action === 'reassigned' ? t('fuHistReassigned', { from: name(h.from), to: name(h.to) }) : t('fuHistCompleted', { via: t(h.via === 'call' ? 'fuViaCall' : 'fuViaVisit') });
  return (
    <div className={`profile-card ${!done && risk?.level === 'High' ? 'high-risk-highlight' : ''}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div><b>{b?.n ?? f.bid}</b> {risk && !b.d && <RiskBadge level={risk.level} />} <span className={`badge ${ST_CLS[status]}`}>{t(ST_KEY[status])}</span> <span className={`badge ${f.priority}`}>{t('fuPrio' + f.priority)}</span></div>
        <span className="mut" style={{ fontWeight: 600 }}>{t('fuDueOn', { date: fmt(f.due) })}</span>
      </div>
      <p className="mut" style={{ margin: '4px 0' }}>{t('fuReason_' + f.reason)} · {name(f.mob)}{f.notes && <> · {f.notes}</>}</p>
      {!done && (
        <div className="profile-quick-actions">
          <button className="sm" onClick={() => onComplete(item)}><Icon name="checkCircle" /> {t('fuComplete')}</button>
          <button className="sm g" onClick={() => onReschedule(item)}><Icon name="calendar" /> {t('fuReschedule')}</button>
          <select className="sm" aria-label={t('fuReassign')} value="" onChange={(e) => { if (e.target.value !== '') { dispatch(T.REASSIGN_FOLLOWUP, { id: f.id, mob: +e.target.value }); toast(t('fuReassignedToast', { name: name(+e.target.value) })); } }}>
            <option value="">{t('fuReassign')}…</option>{mobilizers.filter((m) => m.i !== f.mob).map((m) => <option key={m.i} value={m.i}>{m.n}</option>)}
          </select>
          {b && <Link className="btn sm g" to={`/messages?b=${b.id}`}><Icon name="chat" /> {t('btnMessage')}</Link>}
        </div>
      )}
      <details className="profile-tabs"><summary><Icon name="clock" /> {t('fuHistory')}</summary>
        <div style={{ fontSize: 13 }}>
          {[...f.hist].reverse().map((h, i) => <p key={i} className="mut" style={{ margin: '3px 0' }}><b>{fmt(h.ts)}:</b> {histText(h)}{h.note ? ` · ${h.note}` : ''}</p>)}
          {!done && rank.parts.length > 0 && <p style={{ margin: '8px 0 2px' }}><b>{t('fuWhyRank')}:</b> {rank.parts.map((p) => `${t('fuRank_' + p.label)} +${p.n}`).join(' · ')}</p>}
          {!done && actions.length > 0 && <p style={{ margin: '2px 0' }}><b>{t('fuRecommended')}:</b> {actions.map((a) => t(a)).join(' · ')}</p>}
        </div>
      </details>
    </div>
  );
}

export default function FollowUpsPage() {
  const { state, dispatch } = useStore(); const { t } = useT(); const toast = useToast(); const [params] = useSearchParams();
  const now = Date.now(), { communities: C, mobilizers: M } = state;
  const fromParam = params.get('b') != null ? +params.get('b') : null;
  const [fl, setFl] = useState({ mob: '', community: '', priority: '', status: '', from: '', to: '', includeCompleted: false });
  const [limit, setLimit] = useState(PAGE); const [completing, setCompleting] = useState(null); const [rescheduling, setRescheduling] = useState(null);
  const set = (k) => (e) => { setFl({ ...fl, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }); setLimit(PAGE); };
  const queue = useMemo(() => followUpQueue(state, { ...fl, from: fromDateInput(fl.from) ?? undefined, to: fromDateInput(fl.to) ?? undefined, bid: fromParam ?? undefined }, now), [state, fl, fromParam, now]);
  const counts = useMemo(() => followUpCounts(state.followups, now), [state.followups, now]);
  const suggestions = useMemo(() => suggestedFollowUps(state, now).slice(0, 5), [state, now]);
  const nameOf = (id) => state.beneficiaries.find((b) => b.id === id)?.n ?? '';
  const create = (s) => { dispatch(T.CREATE_FOLLOWUP, { bid: s.bid, reason: s.reason, priority: s.priority }); toast(t('fuCreated', { name: nameOf(s.bid) })); };
  return (
    <>
      <ScreenHeader id="followups" title={t('navFollowups')} />
      <div className="grid">
        {[[counts.open, 'fuOpen'], [counts.overdue, 'fuOverdue'], [counts.dueToday, 'fuDueToday'], [counts.completed, 'fuCompleted']].map(([n, k]) => <div className="card" key={k}><b>{n}</b><span className="mut">{t(k)}</span></div>)}
      </div>
      <NewForm initialBid={fromParam} />
      {suggestions.length > 0 && (
        <details className="card"><summary><b><Icon name="sparkles" /> {t('fuSuggested')} ({suggestions.length})</b></summary>
          <p className="mut">{t('fuSuggestedSub')}</p>
          {suggestions.map((s) => (
            <div className="q" key={`${s.bid}-${s.reason}`}><div><b>{nameOf(s.bid)}</b> <span className={`badge ${s.priority}`}>{t('fuPrio' + s.priority)}</span><br /><span className="mut">{t('fuReason_' + s.reason)} · {s.why}</span></div><button className="sm" onClick={() => create(s)}><Icon name="plus" /> {t('fuCreate')}</button></div>
          ))}
        </details>
      )}
      <div className="card">
        <b>{t('fuFilters')}</b>
        <div className="row">
          <select value={fl.mob} onChange={set('mob')} aria-label={t('fuAllMobilizers')}><option value="">{t('fuAllMobilizers')}</option>{M.map((m) => <option key={m.i} value={m.i}>{m.n}</option>)}</select>
          <select value={fl.community} onChange={set('community')} aria-label={t('fuAllCommunities')}><option value="">{t('fuAllCommunities')}</option>{Object.entries(C).map(([k, c]) => <option key={k} value={k}>{c.n}</option>)}</select>
          <select value={fl.priority} onChange={set('priority')} aria-label={t('fuAllPriorities')}><option value="">{t('fuAllPriorities')}</option>{FOLLOWUP.PRIORITIES.map((p) => <option key={p} value={p}>{t('fuPrio' + p)}</option>)}</select>
          <select value={fl.status} onChange={set('status')} aria-label={t('fuAllStatuses')}><option value="">{t('fuAllStatuses')}</option>{Object.values(FOLLOWUP.STATUS).map((s) => <option key={s} value={s}>{t(ST_KEY[s])}</option>)}</select>
        </div>
        <div className="row">
          <Field label={t('fuFrom')}><input type="date" value={fl.from} onChange={set('from')} /></Field>
          <Field label={t('fuTo')}><input type="date" value={fl.to} onChange={set('to')} /></Field>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={fl.includeCompleted} onChange={set('includeCompleted')} style={{ width: 'auto' }} /> {t('fuShowCompleted')}</label>
        </div>
        {fromParam != null && <p className="mut">{nameOf(fromParam)} · <Link to="/followups">{t('fuAllStatuses')}</Link></p>}
      </div>
      <p className="mut">{t('fuCountLine', { x: Math.min(limit, queue.length), total: queue.length })}</p>
      {!queue.length && <EmptyState icon="checkCircle" title={t('fuEmpty')}>{t('fuEmptySub')}</EmptyState>}
      {queue.slice(0, limit).map((it) => <Card key={it.f.id} item={it} mobilizers={M} onComplete={setCompleting} onReschedule={setRescheduling} />)}
      {queue.length > limit && <button className="g" style={{ width: '100%' }} onClick={() => setLimit(limit + PAGE)}>{t('fuShowMore')}</button>}
      {completing && <CompleteModal item={completing} onClose={() => setCompleting(null)} />}
      {rescheduling && <RescheduleModal item={rescheduling} onClose={() => setRescheduling(null)} />}
    </>
  );
}
