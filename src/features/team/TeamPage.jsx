import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, Field, Modal, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { T } from '../../store/reducer.js';
import { communityCoverage, filterFieldVisits, filterMobilizers, findDuplicateVisit, followUpDistribution, mobilizerProfile } from '../../domain/fieldCoverage.js';
import { followUpStatus } from '../../domain/followup.js';
import { fromDateInput, toDateInput } from '../../domain/dates.js';
import { DAY, VOICE } from '../../config/constants.js';

const OUTCOME_KEY = { 'Met guardian': 'teamResultGuardian', 'Met child': 'teamResultChild', 'Phone answered': 'teamResultPhone', 'Not home': 'teamResultNotHome', 'No answer': 'teamResultNoAnswer' };
const STATUS_KEY = { Pending: 'fuStPending', 'Due today': 'fuStDueToday', Overdue: 'fuStOverdue', Completed: 'fuStCompleted', Rescheduled: 'fuStRescheduled' };
const localeFor = (lang) => ({ hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN');
const displayDate = (ts, lang) => new Date(ts).toLocaleDateString(localeFor(lang), { day: 'numeric', month: 'short', year: 'numeric' });

function AssignmentRemoval({ assignment, onClose }) {
  const { state, dispatch } = useStore(); const { t } = useT();
  const mob = state.mobilizers.find((m) => m.i === assignment.mob);
  const community = state.communities[assignment.community];
  return (
    <Modal onClose={onClose} ariaLabel={t('teamRemoveAssignmentTitle')}>
      <h2>{t('teamRemoveAssignmentTitle')}</h2>
      <p>{t('teamRemoveAssignmentConfirm', { mobilizer: mob?.n || '', community: community?.n || '' })}</p>
      <div className="demo-confirm-actions">
        <button className="g" onClick={onClose}>{t('cancel')}</button>
        <button className="danger-btn" onClick={() => { dispatch(T.REMOVE_MOBILIZER_ASSIGNMENT, { id: assignment.id }); onClose(); }}>{t('teamRemoveAssignment')}</button>
      </div>
    </Modal>
  );
}

function RecordVisitModal({ onClose }) {
  const { state, dispatch } = useStore(); const { t, lang } = useT(); const toast = useToast();
  const [bid, setBid] = useState(''), [mob, setMob] = useState(''), [type, setType] = useState('home'), [res, setRes] = useState('Met guardian');
  const [date, setDate] = useState(toDateInput(Date.now())), [note, setNote] = useState(''), [confirmed, setConfirmed] = useState(false);
  const ts = fromDateInput(date), candidate = bid !== '' && mob !== '' && ts != null ? { bid: Number(bid), mob: Number(mob), type, res, ts } : null;
  const duplicate = candidate ? findDuplicateVisit(state.visits, candidate) : null;
  const save = () => {
    if (!candidate) return toast(t('teamVisitRequired'));
    if (duplicate && !confirmed) return setConfirmed(true);
    dispatch(T.RECORD_VISIT, { ...candidate, note, confirmDuplicate: !!duplicate });
    toast(t('teamVisitSaved')); onClose();
  };
  return (
    <Modal onClose={onClose} ariaLabel={t('teamRecordVisit')}>
      <h2>{t('teamRecordVisit')}</h2>
      <Field label={t('teamBeneficiary')}><select value={bid} onChange={(e) => { setBid(e.target.value); setConfirmed(false); }}><option value="">—</option>{state.beneficiaries.map((b) => <option key={b.id} value={b.id}>{b.n} · {state.communities[b.c]?.n}</option>)}</select></Field>
      <Field label={t('teamMobilizer')}><select value={mob} onChange={(e) => { setMob(e.target.value); setConfirmed(false); }}><option value="">—</option>{state.mobilizers.map((m) => <option key={m.i} value={m.i}>{m.n}</option>)}</select></Field>
      <div className="row">
        <Field label={t('teamVisitType')}><select value={type} onChange={(e) => { setType(e.target.value); setConfirmed(false); }}>{VOICE.VISIT_TYPES.map((x) => <option key={x} value={x}>{t(`teamVisitType_${x}`)}</option>)}</select></Field>
        <Field label={t('teamVisitOutcome')}><select value={res} onChange={(e) => { setRes(e.target.value); setConfirmed(false); }}>{Object.values(VOICE.OUTCOMES).map((x) => x.res).filter((x, i, all) => all.indexOf(x) === i).map((x) => <option key={x} value={x}>{t(OUTCOME_KEY[x])}</option>)}</select></Field>
      </div>
      <Field label={t('teamVisitDate')}><input type="date" value={date} onChange={(e) => { setDate(e.target.value); setConfirmed(false); }} /></Field>
      <Field label={t('teamVisitNotes')}><textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
      {duplicate && <div className="visit-duplicate" role="alert">
        <b>{t('teamDuplicateVisitTitle')}</b>
        <p>{t('teamDuplicateVisitDetails', { name: state.beneficiaries.find((b) => b.id === duplicate.bid)?.n || '', mobilizer: state.mobilizers.find((m) => m.i === duplicate.mob)?.n || '', date: displayDate(duplicate.ts, lang), outcome: t(OUTCOME_KEY[duplicate.res] || 'teamResultOther') })}</p>
        <p>{t('teamDuplicateVisitProceed')}</p>
      </div>}
      <div className="demo-confirm-actions">
        <button className="g" onClick={onClose}>{t('cancel')}</button>
        <button onClick={save}>{duplicate && confirmed ? t('teamConfirmRepeatVisit') : t('teamSaveVisit')}</button>
      </div>
    </Modal>
  );
}

function MobilizerDetail({ state, mobId, now, onClose }) {
  const { t, lang } = useT(); const profile = mobilizerProfile(state, mobId, now);
  if (!profile) return null;
  const nameOf = (id) => state.mobilizers.find((m) => m.i === id)?.n || t('teamUnassigned');
  const statusText = (f) => t(STATUS_KEY[followUpStatus(f, now)] || 'fuStPending');
  return (
    <section className="card team-detail" aria-label={t('teamProfileDetails')}>
      <div className="field-detail-head"><h2>{profile.mobilizer.n}</h2><button className="g sm" onClick={onClose}>{t('close')}</button></div>
      <p className="mut">{t('teamMobilizerId')}: {profile.mobilizer.id || `M-${String(profile.mobilizer.i + 1).padStart(3, '0')}`}</p>
      {profile.mobilizer.ph && <p>{t('teamContact')}: {profile.mobilizer.ph}</p>}
      <div className="field-detail-stats">
        <span><b>{profile.assignedBeneficiaries}</b>{t('teamAssignedBeneficiaries')}</span>
        <span><b>{profile.totalVisits}</b>{t('teamTotalVisits')}</span>
        <span><b>{profile.completedFollowups.length}</b>{t('teamCompletedFollowups')}</span>
        <span><b>{profile.pendingFollowups}</b>{t('teamPendingFollowups')}</span>
        <span><b>{profile.overdueFollowups}</b>{t('teamOverdueFollowups')}</span>
        <span><b>{profile.workload}</b>{t('teamCurrentWorkload')}</span>
      </div>
      <h3>{t('teamAssignedCommunities')}</h3>
      <p>{profile.communities.map((x) => x.community?.n).join(', ') || t('mapNoneAssigned')}</p>
      <h3>{t('teamRecentVisitHistory')}</h3>
      {!profile.recentVisits.length ? <p className="mut">{t('teamNoVisits')}</p> : profile.recentVisits.map((v) =>       <p className="mut" key={v.vid}>{displayDate(v.ts, lang)} · {state.beneficiaries.find((b) => b.id === v.bid)?.n} · {t(OUTCOME_KEY[v.res] || 'teamResultOther')}{v.note ? ` · ${v.note}` : ''}</p>)}
      <h3>{t('teamFollowupHistory')}</h3>
      {!profile.activities.some((a) => a.type === 'followup') ? <p className="mut">{t('teamNoFollowups')}</p> : profile.activities.filter((a) => a.type === 'followup').slice(0, 10).map((a) => (
        <p className="mut" key={a.id}>{displayDate(a.ts, lang)} · {state.beneficiaries.find((b) => b.id === a.record.bid)?.n} · {t(`fuReason_${a.record.reason}`)} · {statusText(a.record)} · {a.entry.action === 'reassigned' ? t('fuReassignedToast', { name: nameOf(a.entry.to) }) : t(`teamTimeline_${a.entry.action}`)}</p>
      ))}
      <h3>{t('teamFeedbackSubmitted')}</h3>
      {!profile.feedback.length ? <p className="mut">{t('teamNoFeedback')}</p> : profile.feedback.slice(0, 8).map((f) => <p className="mut" key={f.fid}>{displayDate(f.ts, lang)} · {state.communities[f.c]?.n} · {f.note || f.t || t('teamFeedback')}</p>)}
      <h3>{t('teamActivityTimeline')}</h3>
      {profile.activities.slice(0, 15).map((a) => <p className="mut" key={`timeline-${a.id}`}>{displayDate(a.ts, lang)} · {t(`teamTimeline_${a.type}`)}{a.type === 'visit' ? ` · ${state.beneficiaries.find((b) => b.id === a.record.bid)?.n || ''}` : ''}</p>)}
    </section>
  );
}

export default function TeamPage() {
  const { state, dispatch } = useStore(); const { t, lang } = useT(); const toast = useToast(); const [params] = useSearchParams();
  const now = Date.now(), today = toDateInput(now);
  const [filters, setFilters] = useState({ query: '', community: '', activity: '', workload: '' });
  const [visitFilters, setVisitFilters] = useState({ query: '', community: '', mob: '', outcome: '', from: toDateInput(now - 29 * DAY), to: today });
  const [selectedId, setSelectedId] = useState(params.get('mob') == null ? null : Number(params.get('mob')));
  const [assignmentCommunity, setAssignmentCommunity] = useState(params.get('community') || Object.keys(state.communities)[0]);
  const [assignmentMob, setAssignmentMob] = useState('');
  const [removing, setRemoving] = useState(null), [recording, setRecording] = useState(false);
  const profiles = useMemo(() => filterMobilizers(state, filters, now), [state, filters, now]);
  const visits = useMemo(() => filterFieldVisits(state, { ...visitFilters, from: fromDateInput(visitFilters.from) ?? undefined, to: fromDateInput(visitFilters.to) ?? undefined }), [state, visitFilters]);
  const coverage = useMemo(() => communityCoverage(state, {}, now), [state, now]);
  const distribution = useMemo(() => followUpDistribution(state, now), [state, now]);
  const assignments = state.mobilizerAssignments || [];
  const activeAssignments = assignments.filter((a) => !a.endedAt);
  const shownAssignments = activeAssignments.filter((a) => a.community === assignmentCommunity);
  const openFollowups = state.followups.filter((f) => f.state === 'open').sort((a, b) => a.due - b.due).slice(0, 12);
  const addAssignment = () => {
    if (assignmentMob === '') return toast(t('teamPickMobilizer'));
    if (shownAssignments.some((a) => a.mob === Number(assignmentMob))) return toast(t('teamAssignmentExists'));
    dispatch(T.ASSIGN_MOBILIZER_TO_COMMUNITY, { mob: Number(assignmentMob), community: assignmentCommunity });
    setAssignmentMob('');
    toast(t('teamAssignmentAdded'));
  };
  const setVisitFilter = (key) => (e) => setVisitFilters((prev) => ({ ...prev, [key]: e.target.value }));
  return (
    <>
      <ScreenHeader id="team" title={t('navTeam')} />
      <div className="grid field-summary">
        <div className="card"><b>{coverage.totalMobilizers}</b><span>{t('teamTotalMobilizers')}</span></div>
        <div className="card"><b>{coverage.activeMobilizers}</b><span>{t('teamActiveMobilizers')}</span></div>
        <div className="card"><b>{distribution.unassigned.length}</b><span>{t('teamUnassignedFollowups')}</span></div>
        <div className="card"><b>{distribution.overdue.length}</b><span>{t('teamOverdueFollowups')}</span></div>
      </div>
      {selectedId != null && <MobilizerDetail state={state} mobId={selectedId} now={now} onClose={() => setSelectedId(null)} />}
      <section className="card">
        <h2>{t('teamProfiles')}</h2>
        <div className="row">
          <Field label={t('teamSearch')}><input value={filters.query} onChange={(e) => setFilters((p) => ({ ...p, query: e.target.value }))} /></Field>
          <Field label={t('fuAllCommunities')}><select value={filters.community} onChange={(e) => setFilters((p) => ({ ...p, community: e.target.value }))}><option value="">{t('fuAllCommunities')}</option>{Object.entries(state.communities).map(([id, c]) => <option key={id} value={id}>{c.n}</option>)}</select></Field>
          <Field label={t('teamActivityFilter')}><select value={filters.activity} onChange={(e) => setFilters((p) => ({ ...p, activity: e.target.value }))}><option value="">{t('teamAllActivity')}</option><option value="recent">{t('teamRecentActivity')}</option><option value="inactive">{t('teamNoRecentActivity')}</option><option value="visits">{t('teamHasVisits')}</option><option value="followups">{t('teamHasFollowups')}</option></select></Field>
          <Field label={t('teamWorkloadFilter')}><select value={filters.workload} onChange={(e) => setFilters((p) => ({ ...p, workload: e.target.value }))}><option value="">{t('teamAnyWorkload')}</option><option value="none">{t('teamNoWorkload')}</option><option value="low">{t('teamLowWorkload')}</option><option value="high">{t('teamHighWorkload')}</option></select></Field>
        </div>
        {!profiles.length && <EmptyState icon="users" title={t('teamNoMobilizers')}>{t('teamAdjustFilters')}</EmptyState>}
        <div className="team-profile-grid">
          {profiles.map((profile) => <article className="profile-card" key={profile.mobilizer.i}>
            <h3>{profile.mobilizer.n}</h3>
            <p className="mut">{t('teamMobilizerId')}: {profile.mobilizer.id || `M-${String(profile.mobilizer.i + 1).padStart(3, '0')}`}</p>
            <p>{t('teamAssignedCommunities')}: {profile.communities.map((x) => x.community?.n).join(', ') || t('mapNoneAssigned')}</p>
            <div className="team-quick-stats"><span>{t('teamAssignedBeneficiaries')}: <b>{profile.assignedBeneficiaries}</b></span><span>{t('teamTotalVisits')}: <b>{profile.totalVisits}</b></span><span>{t('teamPendingFollowups')}: <b>{profile.pendingFollowups}</b></span><span>{t('teamOverdueFollowups')}: <b>{profile.overdueFollowups}</b></span></div>
            <button className="g sm" onClick={() => setSelectedId(profile.mobilizer.i)}>{t('teamViewProfile')}</button>
          </article>)}
        </div>
      </section>

      <section className="card" id="team-assignments">
        <h2>{t('teamManageAssignments')}</h2>
        <div className="row">
          <Field label={t('fuAllCommunities')}><select value={assignmentCommunity} onChange={(e) => setAssignmentCommunity(e.target.value)}>{Object.entries(state.communities).map(([id, c]) => <option key={id} value={id}>{c.n}</option>)}</select></Field>
          <Field label={t('teamAddMobilizer')}><select value={assignmentMob} onChange={(e) => setAssignmentMob(e.target.value)}><option value="">—</option>{state.mobilizers.filter((m) => !shownAssignments.some((a) => a.mob === m.i)).map((m) => <option key={m.i} value={m.i}>{m.n}</option>)}</select></Field>
          <button onClick={addAssignment}>{t('teamAssign')}</button>
        </div>
        {!shownAssignments.length ? <p className="mut">{t('mapNoneAssigned')}</p> : shownAssignments.map((a) => {
          const mob = state.mobilizers.find((m) => m.i === a.mob);
          return <div className="assignment-row" key={a.id}><span><b>{mob?.n}</b><small>{displayDate(a.assignedAt, lang)}</small></span><button className="danger-btn sm" onClick={() => setRemoving(a)}>{t('teamRemoveAssignment')}</button></div>;
        })}
        <details className="assignment-history"><summary>{t('teamAssignmentHistory')} ({assignments.length})</summary>
          {assignments.map((a) => <p className="mut" key={`history-${a.id}`}>{state.mobilizers.find((m) => m.i === a.mob)?.n} · {state.communities[a.community]?.n} · {displayDate(a.assignedAt, lang)} {a.endedAt ? `– ${displayDate(a.endedAt, lang)}` : `· ${t('teamCurrentAssignment')}`}</p>)}
        </details>
      </section>

      <section className="card">
        <div className="field-detail-head"><h2>{t('teamVisitActivity')}</h2><button onClick={() => setRecording(true)}>{t('teamRecordVisit')}</button></div>
        <div className="row">
          <Field label={t('teamSearchVisits')}><input value={visitFilters.query} onChange={setVisitFilter('query')} /></Field>
          <Field label={t('fuAllCommunities')}><select value={visitFilters.community} onChange={setVisitFilter('community')}><option value="">{t('fuAllCommunities')}</option>{Object.entries(state.communities).map(([id, c]) => <option key={id} value={id}>{c.n}</option>)}</select></Field>
          <Field label={t('fuAllMobilizers')}><select value={visitFilters.mob} onChange={setVisitFilter('mob')}><option value="">{t('fuAllMobilizers')}</option>{state.mobilizers.map((m) => <option key={m.i} value={m.i}>{m.n}</option>)}</select></Field>
          <Field label={t('teamVisitOutcome')}><select value={visitFilters.outcome} onChange={setVisitFilter('outcome')}><option value="">{t('teamAllOutcomes')}</option>{Object.values(VOICE.OUTCOMES).map((x) => x.res).filter((x, i, all) => all.indexOf(x) === i).map((x) => <option key={x} value={x}>{t(OUTCOME_KEY[x])}</option>)}</select></Field>
        </div>
        <div className="row"><Field label={t('mapFrom')}><input type="date" value={visitFilters.from} onChange={setVisitFilter('from')} /></Field><Field label={t('mapTo')}><input type="date" value={visitFilters.to} onChange={setVisitFilter('to')} /></Field></div>
        {!visits.length ? <EmptyState icon="map" title={t('teamNoVisits')}>{t('teamNoVisitsFiltered')}</EmptyState> : <div className="visit-list">
          {visits.slice(0, 60).map(({ visit, beneficiary, mobilizer, community }) => <article className="visit-row" key={visit.vid}>
            <div><b>{beneficiary?.n || visit.bid}</b><span>{state.communities[community]?.n} · {mobilizer?.n || t('teamUnassigned')}</span><span>{displayDate(visit.ts, lang)} · {t(OUTCOME_KEY[visit.res] || 'teamResultOther')} · {t(`teamVisitType_${visit.type}`)}</span>{visit.note && <small>{visit.note}</small>}</div>
            <span className={`badge ${['Not home', 'No answer'].includes(visit.res) ? 'Medium' : 'Active'}`}>{t(OUTCOME_KEY[visit.res] || 'teamResultOther')}</span>
          </article>)}
        </div>}
      </section>

      <section className="card">
        <h2>{t('teamFollowupWorkload')}</h2>
        <div className="team-quick-stats"><span>{t('teamUnassignedFollowups')}: <b>{distribution.unassigned.length}</b></span><span>{t('teamOverdueFollowups')}: <b>{distribution.overdue.length}</b></span>{Object.entries(distribution.byPriority).map(([priority, count]) => <span key={priority}>{t(`fuPrio${priority}`)}: <b>{count}</b></span>)}</div>
        {!openFollowups.length ? <p className="mut">{t('teamNoFollowups')}</p> : openFollowups.map((f) => {
          const child = state.beneficiaries.find((b) => b.id === f.bid), mob = state.mobilizers.find((m) => m.i === f.mob);
          return <div className="followup-workload-row" key={f.id}>
            <span><b>{child?.n || f.bid}</b><small>{state.communities[child?.c]?.n} · {t(`fuReason_${f.reason}`)} · {t(`fuPrio${f.priority}`)} · {t(STATUS_KEY[followUpStatus(f, now)])}</small></span>
            <Field label={t('fuReassign')}><select aria-label={`${t('teamReassignFollowup')}: ${child?.n || f.id}`} value="" onChange={(e) => { if (e.target.value !== '') { const mobId = Number(e.target.value); dispatch(T.REASSIGN_FOLLOWUP, { id: f.id, mob: mobId }); toast(t('fuReassignedToast', { name: state.mobilizers.find((m) => m.i === mobId)?.n || '' })); } }}><option value="">{mob?.n || t('teamUnassigned')}</option>{state.mobilizers.filter((m) => m.i !== f.mob).map((m) => <option key={m.i} value={m.i}>{m.n}</option>)}</select></Field>
          </div>;
        })}
      </section>
      {removing && <AssignmentRemoval assignment={removing} onClose={() => setRemoving(null)} />}
      {recording && <RecordVisitModal onClose={() => setRecording(false)} />}
    </>
  );
}
