import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, Field, Modal, ScreenHeader } from '../../components/ui/Kit.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { useToast } from '../../hooks/ToastProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { T } from '../../store/reducer.js';
import {
  dateInputValue,
  filterPlannerSessions,
  findSessionConflicts,
  normalizeSession,
  plannerSummary,
  validateSessionPayload,
  validateSessionOutcome,
} from '../../domain/sessionPlanner.js';

const toDateInput = (timestamp) => dateInputValue(timestamp);

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

function buildCalendar(month) {
  const first = startOfMonth(month);
  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay());
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
}

function SessionForm({ state, session, onClose }) {
  const { t } = useT();
  const { dispatch } = useStore();
  const toast = useToast();
  const existing = session ? normalizeSession(session) : null;
  const [title, setTitle] = useState(existing?.title || '');
  const [community, setCommunity] = useState(existing?.c || Object.keys(state.communities)[0] || '');
  const [mobilizer, setMobilizer] = useState(existing?.mob ?? state.mobilizers[0]?.i ?? '');
  const [format, setFormat] = useState(existing?.f || state.formats?.[0]?.f || '');
  const [date, setDate] = useState(existing ? toDateInput(existing.w) : toDateInput(Date.now()));
  const [start, setStart] = useState(existing?.start || '16:00');
  const [end, setEnd] = useState(existing?.end || '17:00');
  const [venue, setVenue] = useState(existing?.venue || '');
  const [expected, setExpected] = useState(existing?.exp ?? 20);
  const [notes, setNotes] = useState(existing?.notes || '');
  const [errors, setErrors] = useState([]);
  const [confirmConflict, setConfirmConflict] = useState(false);

  const payload = { title, community, mobilizer, format, date, start, end, venue, expected, notes };
  const validation = validateSessionPayload(state, payload, Date.now(), existing?.sid);
  const conflictCandidate = validation.valid
    ? {
        c: community,
        mob: Number(mobilizer),
        w: validation.value.w,
        start,
        end,
        title,
      }
    : null;
  const conflicts = conflictCandidate ? findSessionConflicts(state, conflictCandidate, existing?.sid) : [];

  const save = () => {
    const checked = validateSessionPayload(state, payload, Date.now(), existing?.sid);
    setErrors(checked.errors);
    if (!checked.valid) return;
    if (conflicts.length && !confirmConflict) {
      setConfirmConflict(true);
      return;
    }
    const actionPayload = { ...payload, confirmConflict: conflicts.length ? true : false };
    dispatch(existing ? T.UPDATE_SESSION : T.CREATE_SESSION, actionPayload);
    toast(t(existing ? 'plSessionUpdated' : 'plSessionCreated'));
    onClose();
  };

  return (
    <Modal onClose={onClose} ariaLabel={t(existing ? 'plEditSession' : 'plCreateSession')}>
      <h2>{t(existing ? 'plEditSession' : 'plCreateSession')}</h2>
      {errors.length > 0 && (
        <div className="status-banner offline-banner" role="alert">{t('plFormErrors')}</div>
      )}
      {conflicts.length > 0 && (
        <div className="visit-duplicate" role="alert">
          <b>{t('plConflictTitle')}</b>
          <p>{conflicts.map((item) => t(item.type === 'mobilizer' ? 'plMobilizerConflict' : 'plCommunityConflict', { title: item.title })).join(' ')}</p>
          {!confirmConflict && <p>{t('plConflictConfirmHint')}</p>}
        </div>
      )}
      <Field label={t('plSessionTitle')}>
        <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} />
      </Field>
      <div className="row">
        <Field label={t('plCommunity')}>
          <select value={community} onChange={(event) => setCommunity(event.target.value)}>
            {Object.entries(state.communities).map(([id, item]) => <option key={id} value={id}>{item.n}</option>)}
          </select>
        </Field>
        <Field label={t('plMobilizer')}>
          <select value={mobilizer} onChange={(event) => setMobilizer(event.target.value)}>
            {state.mobilizers.map((item) => <option key={item.i} value={item.i}>{item.n}</option>)}
          </select>
        </Field>
      </div>
      <Field label={t('plFormat')}>
        <select value={format} onChange={(event) => setFormat(event.target.value)}>
          {(state.formats || []).map((item) => <option key={item.f} value={item.f}>{item.f}</option>)}
        </select>
      </Field>
      <div className="row">
        <Field label={t('plDate')}><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></Field>
        <Field label={t('plStart')}><input type="time" value={start} onChange={(event) => setStart(event.target.value)} /></Field>
        <Field label={t('plEnd')}><input type="time" value={end} onChange={(event) => setEnd(event.target.value)} /></Field>
      </div>
      <Field label={t('plVenue')}><input value={venue} onChange={(event) => setVenue(event.target.value)} maxLength={160} /></Field>
      <Field label={t('plExpectedAttendance')}>
        <input type="number" min="0" value={expected} onChange={(event) => setExpected(event.target.value)} />
      </Field>
      <Field label={t('plNotes')}>
        <textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={500} />
      </Field>
      <div className="demo-confirm-actions">
        <button type="button" className="g" onClick={onClose}>{t('cancel')}</button>
        <button type="button" onClick={save}>{confirmConflict ? t('plConfirmConflictSave') : t('plSaveSession')}</button>
      </div>
    </Modal>
  );
}

function OutcomeForm({ state, session, onClose }) {
  const { t } = useT();
  const { dispatch } = useStore();
  const toast = useToast();
  const existing = (state.sessionOutcomes || []).find((outcome) => outcome.sid === session.sid);
  const [actual, setActual] = useState(existing?.act ?? session.act ?? '');
  const [outcome, setOutcome] = useState(existing?.o || 'High');
  const [observations, setObservations] = useState(existing?.observations || existing?.note || '');
  const [challenges, setChallenges] = useState(existing?.challenges || '');
  const [feedback, setFeedback] = useState(existing?.feedback || '');
  const [errors, setErrors] = useState([]);

  const save = () => {
    const checked = validateSessionOutcome({
      ...state,
      sessions: state.sessions.map((item) => item.sid === session.sid ? normalizeSession({ ...item, status: 'completed' }) : item),
      sessionOutcomes: existing ? [] : state.sessionOutcomes,
    }, {
      sid: session.sid,
      expected: session.exp,
      actual,
      outcome,
      observations,
      challenges,
      feedback,
    });
    if (!checked.valid) {
      setErrors(checked.errors);
      return;
    }
    dispatch(existing ? T.CORRECT_SESSION_OUTCOME : T.COMPLETE_SESSION, {
      sid: session.sid,
      expected: session.exp,
      actual,
      outcome,
      observations,
      challenges,
      feedback,
    });
    toast(t(existing ? 'plOutcomeCorrected' : 'plOutcomeRecorded'));
    onClose();
  };

  return (
    <Modal onClose={onClose} ariaLabel={t(existing ? 'plCorrectOutcome' : 'plRecordOutcome')}>
      <h2>{t(existing ? 'plCorrectOutcome' : 'plRecordOutcome')}</h2>
      {errors.length > 0 && <div className="status-banner offline-banner" role="alert">{t('plOutcomeErrors')}</div>}
      <Field label={t('plExpectedAttendance')}><input type="number" min="0" value={session.exp || 0} disabled /></Field>
      <Field label={t('plActualAttendance')}><input type="number" min="0" value={actual} onChange={(event) => setActual(event.target.value)} /></Field>
      <Field label={t('plOutcome')}>
        <select value={outcome} onChange={(event) => setOutcome(event.target.value)}>
          <option value="High">{t('plOutcomeHigh')}</option>
          <option value="Low">{t('plOutcomeLow')}</option>
        </select>
      </Field>
      <Field label={t('plObservations')}><textarea value={observations} onChange={(event) => setObservations(event.target.value)} maxLength={500} /></Field>
      <Field label={t('plChallenges')}><textarea value={challenges} onChange={(event) => setChallenges(event.target.value)} maxLength={500} /></Field>
      <Field label={t('plCommunityFeedback')}><textarea value={feedback} onChange={(event) => setFeedback(event.target.value)} maxLength={500} /></Field>
      <div className="demo-confirm-actions">
        <button type="button" className="g" onClick={onClose}>{t('cancel')}</button>
        <button type="button" onClick={save}>{t(existing ? 'plCorrectOutcomeSave' : 'plSaveOutcome')}</button>
      </div>
    </Modal>
  );
}

function CancelSessionModal({ session, onClose }) {
  const { t } = useT();
  const { dispatch } = useStore();
  const toast = useToast();
  const [reason, setReason] = useState('');
  return (
    <Modal onClose={onClose} ariaLabel={t('plCancelSession')}>
      <h2>{t('plCancelSession')}</h2>
      <p>{session.title}</p>
      <Field label={t('plCancelReason')}>
        <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} />
      </Field>
      <div className="demo-confirm-actions">
        <button type="button" className="g" onClick={onClose}>{t('cancel')}</button>
        <button type="button" className="danger-btn" disabled={!reason.trim()} onClick={() => {
          dispatch(T.CANCEL_SESSION, { sid: session.sid, reason: reason.trim() });
          toast(t('plSessionCancelled'));
          onClose();
        }}>{t('plConfirmCancel')}</button>
      </div>
    </Modal>
  );
}

export default function PlannerPage() {
  const { state } = useStore();
  const { t, lang, localizeName, localizeCommunity, localizeText } = useT();
  const { role } = useAuth();
  const isSupervisor = role === 'supervisor';
  const [searchParams] = useSearchParams();
  const [view, setView] = useState('calendar');
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [filters, setFilters] = useState(() => ({
    community: '',
    mobilizer: searchParams.get('mob') || '',
    format: '',
    status: '',
  }));
  const [selected, setSelected] = useState(null);
  const [formSession, setFormSession] = useState(null);
  const [outcomeSession, setOutcomeSession] = useState(null);
  const [cancelSession, setCancelSession] = useState(null);
  const [formOpen, setFormOpen] = useState(false);

  const normalizedSessions = useMemo(() => (state.sessions || []).map(normalizeSession), [state.sessions]);
  const filtered = useMemo(() => filterPlannerSessions(normalizedSessions, filters), [normalizedSessions, filters]);
  const summary = useMemo(() => plannerSummary(isSupervisor && filters.mobilizer !== '' ? filtered : normalizedSessions), [normalizedSessions, filtered, isSupervisor, filters.mobilizer]);
  const formatList = useMemo(() => [...new Set(normalizedSessions.map((session) => session.f).filter(Boolean))].sort(), [normalizedSessions]);

  const calendarDays = buildCalendar(month);
  const monthSessions = filtered.filter((session) => {
    const date = new Date(session.w);
    return date.getFullYear() === month.getFullYear() && date.getMonth() === month.getMonth();
  });
  const upcoming = filtered.filter((session) => session.status === 'scheduled' && session.w >= Date.now()).sort((a, b) => a.w - b.w);
  const completed = filtered.filter((session) => session.status === 'completed').sort((a, b) => b.w - a.w);

  const monthLabel = month.toLocaleDateString(lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : 'en-IN', { month: 'long', year: 'numeric' });
  const openCreate = () => { setFormSession(null); setFormOpen(true); };
  const openEdit = (session) => { setSelected(null); setFormSession(session); setFormOpen(true); };
  const sessionStatusLabel = (session) => t(session.status === 'completed' ? 'plStatusCompleted' : session.status === 'cancelled' ? 'plStatusCancelled' : 'plStatusScheduled');
  const mobNameOf = (mobId) => localizeName(state.mobilizers.find((item) => item.i === mobId)?.n || '');

  return (
    <>
      <ScreenHeader
        id="planner"
        title={t(isSupervisor ? 'navMobilizerCalendar' : 'navMobilizerPlan')}
        sub={t(isSupervisor ? 'supCalSub' : 'mobPlanSub')}
      />
      <div className="status-banner demo-banner" data-testid="planner-demo-indicator">
        <div className="demo-copy"><b>{t('plSyntheticLabel')}</b><span>{t('plSyntheticNotice')}</span></div>
      </div>
      <div className="grid planner-summary">
        <div className="card"><b>{summary.total}</b><span>{t('plTotalSessions')}</span></div>
        <div className="card"><b>{summary.scheduled}</b><span>{t('plScheduledSessions')}</span></div>
        <div className="card"><b>{summary.completed}</b><span>{t('plCompletedSessions')}</span></div>
        <div className="card"><b>{summary.cancelled}</b><span>{t('plCancelledSessions')}</span></div>
        <div className="card"><b>{summary.upcoming}</b><span>{t('plUpcomingSessions')}</span></div>
        <div className="card"><b>{summary.actual}/{summary.expected}</b><span>{t('plActualExpected')}</span></div>
      </div>

      <section className="card planner-toolbar">
        <div className="planner-toolbar-head">
          <div className="planner-view-toggle" role="group" aria-label={t('plView')}>
            <button type="button" className={view === 'calendar' ? 'on' : 'g'} onClick={() => setView('calendar')}>{t('plCalendarView')}</button>
            <button type="button" className={view === 'upcoming' ? 'on' : 'g'} onClick={() => setView('upcoming')}>{t('plUpcomingView')}</button>
            <button type="button" className={view === 'completed' ? 'on' : 'g'} onClick={() => setView('completed')}>{t('plCompletedView')}</button>
          </div>
          {!isSupervisor && <button type="button" onClick={openCreate}>{t('plCreatePlan')}</button>}
        </div>
        <div className="row planner-filters">
          <Field label={t('plMobilizer')}>
            <select value={filters.mobilizer} onChange={(event) => setFilters((previous) => ({ ...previous, mobilizer: event.target.value }))}>
              <option value="">{t('plAllMobilizers')}</option>
              {state.mobilizers.map((item) => <option key={item.i} value={item.i}>{localizeName(item.n)}</option>)}
            </select>
          </Field>
          <Field label={t('plCommunity')}>
            <select value={filters.community} onChange={(event) => setFilters((previous) => ({ ...previous, community: event.target.value }))}>
              <option value="">{t('plAllCommunities')}</option>
              {Object.entries(state.communities).map(([id, item]) => <option key={id} value={id}>{localizeCommunity(item.n)}</option>)}
            </select>
          </Field>
          <Field label={t('plFormat')}>
            <select value={filters.format} onChange={(event) => setFilters((previous) => ({ ...previous, format: event.target.value }))}>
              <option value="">{t('plAllFormats')}</option>
              {formatList.map((item) => <option key={item} value={item}>{localizeText(item)}</option>)}
            </select>
          </Field>
          <Field label={t('plStatus')}>
            <select value={filters.status} onChange={(event) => setFilters((previous) => ({ ...previous, status: event.target.value }))}>
              <option value="">{t('plAllStatuses')}</option>
              <option value="scheduled">{t('plStatusScheduled')}</option>
              <option value="completed">{t('plStatusCompleted')}</option>
              <option value="cancelled">{t('plStatusCancelled')}</option>
            </select>
          </Field>
        </div>
      </section>

      {view === 'calendar' && (
        <section className="card planner-calendar-section" aria-label={t('plCalendarView')}>
          <div className="planner-month-head">
            <button type="button" className="g sm" aria-label={t('plPreviousMonth')} onClick={() => setMonth((previous) => new Date(previous.getFullYear(), previous.getMonth() - 1, 1))}>←</button>
            <h2>{monthLabel}</h2>
            <button type="button" className="g sm" aria-label={t('plNextMonth')} onClick={() => setMonth((previous) => new Date(previous.getFullYear(), previous.getMonth() + 1, 1))}>→</button>
          </div>
          <div className="planner-weekdays" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5, 6].map((day) => (
              <span key={day}>{new Date(2024, 0, 7 + day).toLocaleDateString(lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : 'en-IN', { weekday: 'short' })}</span>
            ))}
          </div>
          <div className="planner-calendar">
            {calendarDays.map((date) => {
              const daySessions = monthSessions.filter((session) => sameDay(new Date(session.w), date));
              return (
                <div className={`planner-calendar-day ${date.getMonth() !== month.getMonth() ? 'outside' : ''}`} key={date.toISOString()}>
                  <b>{date.getDate()}</b>
                  {daySessions.slice(0, 3).map((session) => (
                    <button type="button" key={session.sid} className={`planner-calendar-session ${session.status}`} onClick={() => setSelected(session)}>
                      {session.start} · {isSupervisor ? `${mobNameOf(session.mob)} · ` : ''}{localizeText(session.title)}
                    </button>
                  ))}
                  {daySessions.length > 3 && <small>+{daySessions.length - 3}</small>}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {view !== 'calendar' && (
        <section className="card planner-list">
          <h2>{t(view === 'upcoming' ? 'plUpcomingSessions' : 'plCompletedSessions')}</h2>
          {(view === 'upcoming' ? upcoming : completed).length === 0 ? (
            <EmptyState icon="calendar" title={t('plNoSessions')}>{t('plNoSessionsHint')}</EmptyState>
          ) : (view === 'upcoming' ? upcoming : completed).map((session) => (
            <article className="planner-session-row" key={session.sid}>
              <button type="button" onClick={() => setSelected(session)}>
                <b>{localizeText(session.title)}</b>
                <span>{new Date(session.w).toLocaleDateString(lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : 'en-IN')} · {session.start}-{session.end}</span>
                <small>{localizeCommunity(state.communities[session.c]?.n)} · {mobNameOf(session.mob)}</small>
              </button>
              <span className={`badge ${session.status === 'completed' ? 'Low' : session.status === 'cancelled' ? 'Medium' : 'Active'}`}>{sessionStatusLabel(session)}</span>
            </article>
          ))}
        </section>
      )}

      {selected && (
        <Modal onClose={() => setSelected(null)} ariaLabel={t('plSessionDetails')}>
          <div className="planner-detail-head">
            <h2>{localizeText(selected.title)}</h2>
            <button type="button" className="g sm" onClick={() => setSelected(null)}>{t('close')}</button>
          </div>
          <p><b>{t('plCommunity')}:</b> {localizeCommunity(state.communities[selected.c]?.n)}</p>
          <p><b>{t('plMobilizer')}:</b> {mobNameOf(selected.mob)}</p>
          <p><b>{t('plFormat')}:</b> {localizeText(selected.f)}</p>
          <p><b>{t('plDate')}:</b> {new Date(selected.w).toLocaleString(lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : 'en-IN')}</p>
          <p><b>{t('plVenue')}:</b> {selected.venue || t('plNotSpecified')}</p>
          <p><b>{t('plExpectedAttendance')}:</b> {selected.exp ?? 0}</p>
          {selected.status === 'completed' && <p><b>{t('plActualAttendance')}:</b> {(state.sessionOutcomes || []).find((item) => item.sid === selected.sid)?.act ?? selected.act ?? 0}</p>}
          {selected.notes && <p><b>{t('plNotes')}:</b> {selected.notes}</p>}
          {selected.cancelReason && <p><b>{t('plCancelReason')}:</b> {selected.cancelReason}</p>}
          {!isSupervisor && (
            <div className="demo-confirm-actions">
              {selected.status === 'scheduled' && (
                <>
                  <button type="button" className="g" onClick={() => openEdit(selected)}>{t('plEditSession')}</button>
                  <button type="button" className="danger-btn" onClick={() => { setCancelSession(selected); setSelected(null); }}>{t('plCancelSession')}</button>
                  <button type="button" onClick={() => { setOutcomeSession(selected); setSelected(null); }}>{t('plRecordOutcome')}</button>
                </>
              )}
              {selected.status === 'completed' && (
                <button type="button" onClick={() => { setOutcomeSession(selected); setSelected(null); }}>{t('plCorrectOutcome')}</button>
              )}
            </div>
          )}
        </Modal>
      )}
      {formOpen && <SessionForm state={state} session={formSession} onClose={() => setFormOpen(false)} />}
      {outcomeSession && <OutcomeForm state={state} session={outcomeSession} onClose={() => setOutcomeSession(null)} />}
      {cancelSession && <CancelSessionModal session={cancelSession} onClose={() => setCancelSession(null)} />}
    </>
  );
}
