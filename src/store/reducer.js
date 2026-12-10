// Single source of truth. All mutations go through here (pure, no side effects).
// Every important action also appends a structured EVENT and AUDIT entry and, when risk-relevant data changes,
// a RISK SNAPSHOT. Ids are minted from state.seq, so replaying an action on the same state gives the same result.
import { DAY, ATTENDANCE_WINDOW, EVENT, FEEDBACK, FOLLOWUP, VOICE } from '../config/constants.js';
import { buildEvent, buildAudit } from '../domain/events.js';
import { diffSnapshot } from '../domain/riskHistory.js';
import { defaultDue, findOpenDuplicate, isOpen } from '../domain/followup.js';
import { buildInitialState } from './initialState.js';
import { formatId } from './ids.js';
import { validateVoiceLog } from '../domain/voiceLog.js';
import { applyFeedbackPatch, buildFeedbackRecord, categoryFromTheme, categoryOf, feedbackFollowUpRules, isOpenConcern, isResolved, validateFeedback, withFeedbackRisk } from '../domain/feedback.js';
import { findDuplicateVisit, validateMobilizerAssignment } from '../domain/fieldCoverage.js';
import { syntheticActivityCoordinate } from '../data/fieldCoordinates.js';
import { generateRecommendations } from '../domain/recommendationEngine.js';
import { normalizeSession, validateSessionPayload, findSessionConflicts, validateSessionOutcome } from '../domain/sessionPlanner.js';
import { validateCommunicationDraft, transitionCommunicationDraft } from '../domain/communicationDrafts.js';

export const T = {
  SAVE_ATTENDANCE: 'SAVE_ATTENDANCE', SAVE_FIELD_INQUIRY: 'SAVE_FIELD_INQUIRY', TOGGLE_DROPPED: 'TOGGLE_DROPPED', ADD_NOTE: 'ADD_NOTE', ADD_BENEFICIARY: 'ADD_BENEFICIARY', ASSIGN_MOBILIZER: 'ASSIGN_MOBILIZER',
  ASSIGN_MOBILIZER_TO_COMMUNITY: 'ASSIGN_MOBILIZER_TO_COMMUNITY', REMOVE_MOBILIZER_ASSIGNMENT: 'REMOVE_MOBILIZER_ASSIGNMENT', RECORD_VISIT: 'RECORD_VISIT',
  CREATE_FOLLOWUP: 'CREATE_FOLLOWUP', COMPLETE_FOLLOWUP: 'COMPLETE_FOLLOWUP', RESCHEDULE_FOLLOWUP: 'RESCHEDULE_FOLLOWUP', REASSIGN_FOLLOWUP: 'REASSIGN_FOLLOWUP',
  SAVE_VOICE_LOG: 'SAVE_VOICE_LOG', CREATE_FEEDBACK: 'CREATE_FEEDBACK', UPDATE_FEEDBACK: 'UPDATE_FEEDBACK', RESOLVE_FEEDBACK: 'RESOLVE_FEEDBACK', DELETE_FEEDBACK: 'DELETE_FEEDBACK', RESET_DEMO: 'RESET_DEMO',
  GENERATE_RECOMMENDATIONS: 'GENERATE_RECOMMENDATIONS', MARK_RECOMMENDATION_REVIEWED: 'MARK_RECOMMENDATION_REVIEWED',
  ACCEPT_RECOMMENDATION: 'ACCEPT_RECOMMENDATION', DISMISS_RECOMMENDATION: 'DISMISS_RECOMMENDATION', COMPLETE_RECOMMENDATION: 'COMPLETE_RECOMMENDATION',
  CREATE_SESSION: 'CREATE_SESSION', UPDATE_SESSION: 'UPDATE_SESSION', CANCEL_SESSION: 'CANCEL_SESSION',
  COMPLETE_SESSION: 'COMPLETE_SESSION', CORRECT_SESSION_OUTCOME: 'CORRECT_SESSION_OUTCOME',
  CREATE_COMMUNICATION_DRAFT: 'CREATE_COMMUNICATION_DRAFT', UPDATE_COMMUNICATION_DRAFT: 'UPDATE_COMMUNICATION_DRAFT',
  REVIEW_COMMUNICATION_DRAFT: 'REVIEW_COMMUNICATION_DRAFT', APPROVE_COMMUNICATION_DRAFT: 'APPROVE_COMMUNICATION_DRAFT',
  ARCHIVE_COMMUNICATION_DRAFT: 'ARCHIVE_COMMUNICATION_DRAFT',
};
const dayKey = (t) => new Date(t).toISOString().slice(0, 10);
const patch = (state, id, fn) => ({ ...state, beneficiaries: state.beneficiaries.map((b) => (b.id === id ? fn(b) : b)) });
const patchFU = (state, id, fn) => ({ ...state, followups: state.followups.map((f) => (f.id === id ? fn(f) : f)) });
const guardianId = (id) => `G-${String(id + 1).padStart(4, '0')}`;
const RECOMMENDATION_STATUS = { NEW: 'New', REVIEWED: 'Reviewed', ACCEPTED: 'Accepted', DISMISSED: 'Dismissed', COMPLETED: 'Completed' };

function transitionRecommendation(state, payload, now, nextStatus, action, rec, by) {
  const recommendations = Array.isArray(state.recommendations) ? state.recommendations : [];
  const current = recommendations.find((item) => item?.id === payload?.id);
  if (!current) return state;
  const allowed = action === 'reviewed'
    ? current.status === RECOMMENDATION_STATUS.NEW
    : action === 'accepted'
    ? current.status === RECOMMENDATION_STATUS.REVIEWED
      : action === 'dismissed'
        ? [RECOMMENDATION_STATUS.NEW, RECOMMENDATION_STATUS.REVIEWED].includes(current.status)
        : current.status === RECOMMENDATION_STATUS.ACCEPTED;
  const reason = String(payload?.reason || '').trim();
  if (!allowed || (action === 'dismissed' && !reason)) return state;
  const history = {
    previousStatus: current.status,
    newStatus: nextStatus,
    action,
    ts: now,
    by,
    ...(action === 'dismissed' ? { reason } : {}),
  };
  const updated = { ...current, status: nextStatus, reviewHistory: [...(Array.isArray(current.reviewHistory) ? current.reviewHistory : []), history] };
  const next = { ...state, recommendations: recommendations.map((item) => item?.id === current.id ? updated : item) };
  rec.audit({ action: `recommendation.${action}`, entity: 'recommendation', entityId: current.id, prev: { status: current.status }, next: { status: nextStatus, ...(action === 'dismissed' ? { reason } : {}) } });
  const eventType = {
    reviewed: EVENT.RECOMMENDATION_REVIEWED,
    accepted: EVENT.RECOMMENDATION_ACCEPTED,
    dismissed: EVENT.RECOMMENDATION_DISMISSED,
    completed: EVENT.RECOMMENDATION_COMPLETED,
  }[action];
  rec.event(eventType, { entity: 'recommendation', entityId: current.id, bid: current.beneficiaryId ?? null, data: { category: current.category, status: nextStatus, ...(action === 'dismissed' ? { reason } : {}) } });
  return rec.commit(next);
}

/** Collects events/audit/snapshots during ONE reducer call and merges them into the next state. */
function recorder(prev, now) {
  const seq = { ...prev.seq }, events = [], audit = [], snaps = [];
  const mint = (key) => formatId(key, (seq[key] = (seq[key] || 0) + 1));
  const latest = new Map(); (prev.riskSnapshots || []).forEach((s) => latest.set(s.bid, s));
  return {
    mint,
    event: (type, d) => events.push({ id: mint('ev'), ...buildEvent(type, d, now, prev.user) }),
    audit: (a) => audit.push({ id: mint('au'), ...buildAudit(a, now, prev.user) }),
    /** Record a snapshot (and a risk_changed event) for each beneficiary whose risk reading changed. */
    snapshot(next, ids, cause) {
      const byId = new Map(withFeedbackRisk(next, now).map((b) => [b.id, b])); // same reading as every screen: includes the capped feedback signal
      ids.forEach((id) => {
        const b = byId.get(id); if (!b) return;
        const snap = diffSnapshot(latest.get(id), b, now, cause); if (!snap) return;
        const rec = { id: mint('rs'), ...snap }; snaps.push(rec); latest.set(id, rec);
        if (rec.prev && rec.prev.level !== rec.level) events.push({ id: mint('ev'), ...buildEvent(EVENT.RISK_CHANGED, { entity: 'beneficiary', entityId: id, bid: id, data: { from: rec.prev.level, to: rec.level, score: rec.score } }, now, prev.user) });
      });
    },
    commit: (next) => ({ ...next, seq, events: [...(next.events || []), ...events], audit: [...(next.audit || []), ...audit], riskSnapshots: [...(next.riskSnapshots || []), ...snaps] }),
  };
}


/** Registers one beneficiary (+ guardian, audit, event, baseline snapshot). Shared by ADD_BENEFICIARY and SAVE_VOICE_LOG. */
function registerOne(state, p, now, rec) {
  const id = state.beneficiaries.reduce((m, b) => Math.max(m, b.id), -1) + 1, mob = state.mobilizers.find((m) => m.c === p.c);
  const b = { id, gid: guardianId(id), n: p.n, g: p.g || 'Guardian', c: p.c, p: p.p, a: [], last: 0, lcd: now, en: now, ph: p.ph || '', rf: p.rf || 'Walk-in', rfid: -1, hs: [], nl: [], note: '', lang: p.lang || 'hi', d: 0, mob: mob?.i, pk: mob?.pk || '' };
  const next = { ...state, beneficiaries: [...state.beneficiaries, b], guardians: [...(state.guardians || []), { id: b.gid, bid: id, n: b.g, rel: 'Guardian', ph: b.ph, lang: b.lang }] };
  rec.audit({ action: 'beneficiary.created', entity: 'beneficiary', entityId: id, prev: null, next: { n: b.n, c: b.c, p: b.p } });
  rec.event(EVENT.BENEFICIARY_REGISTERED, { entity: 'beneficiary', entityId: id, bid: id, data: { community: b.c, program: b.p } });
  rec.snapshot(next, [id], 'registration');
  return { next, id };
}
/** Creates one follow-up (+ audit, event). Returns null for an invalid request or when an open one already exists for beneficiary + reason. */
function createFollowUp(state, p, now, rec, by) {
  const b = state.beneficiaries.find((x) => x.id === p.bid);
  if (!b || !FOLLOWUP.REASONS.includes(p.reason) || findOpenDuplicate(state.followups || [], p.bid, p.reason)) return null; // one unresolved follow-up per beneficiary + reason
  const priority = FOLLOWUP.PRIORITIES.includes(p.priority) ? p.priority : 'Medium';
  const f = { id: rec.mint('fu'), bid: b.id, gid: b.gid, reason: p.reason, priority, mob: p.mob ?? b.mob ?? 0, due: p.due ?? defaultDue(now, priority), state: FOLLOWUP.STATE.OPEN, notes: p.notes || '', created: now, completed: null, hist: [{ ts: now, action: 'created', by }], ...(p.fbid ? { fbid: p.fbid } : {}) };
  rec.audit({ action: 'followup.created', entity: 'followup', entityId: f.id, prev: null, next: { bid: f.bid, reason: f.reason, priority, due: f.due, mob: f.mob } });
  rec.event(EVENT.FOLLOWUP_CREATED, { entity: 'followup', entityId: f.id, bid: f.bid, data: { reason: f.reason, priority } });
  return { next: { ...state, followups: [...(state.followups || []), f] }, f };
}

/** Explainable feedback -> follow-up rules (domain/feedback.js) for one child, applied inside the SAME transaction. Duplicates (same child + reason, still open) are skipped by createFollowUp. */
function applyFeedbackRules(state, bid, now, rec, by) {
  if (bid == null || bid < 0) return state;
  let next = state;
  feedbackFollowUpRules(next.feedback || [], bid, now).forEach((r) => {
    const b = next.beneficiaries.find((x) => x.id === bid); if (!b || b.d) return;
    const made = createFollowUp(next, { bid, reason: r.reason, priority: r.priority, mob: b.mob, notes: `Feedback ${r.fid}`, fbid: r.fid }, now, rec, by);
    if (made) next = made.next;
  });
  return next;
}
/** A feedback entry that resolves a concern also closes EARLIER open concerns of the same child + category (audited, one by one). Returns the next state and the touched fids. */
function closeEarlier(state, f, now, rec) {
  if (f.b < 0 || !isResolved(f)) return state;
  const cat = categoryOf(f); let next = state;
  (state.feedback || []).filter((x) => x.fid !== f.fid && x.b === f.b && categoryOf(x) === cat && x.ts <= f.ts && isOpenConcern(x)).forEach((x) => {
    next = { ...next, feedback: next.feedback.map((y) => (y.fid === x.fid ? { ...y, o: 'Resolved' } : y)) };
    rec.audit({ action: 'feedback.resolved', entity: 'feedback', entityId: x.fid, prev: { o: x.o }, next: { o: 'Resolved', by: f.fid } });
    rec.event(EVENT.FEEDBACK_RESOLVED, { entity: 'feedback', entityId: x.fid, bid: x.b, data: { by: f.fid } });
  });
  return next;
}
/** Edit one feedback record. Returns {next, touched} or null (unknown id, nothing changed, or invalid). */
function updateFeedback(state, fid, patch, now, rec, by) {
  const f0 = (state.feedback || []).find((x) => x.fid === fid); if (!f0 || !patch) return null;
  const { record, changes } = applyFeedbackPatch(f0, patch, state);
  if (!changes.length || validateFeedback(record, state, { now, exceptFid: fid }).length) return null;
  let next = { ...state, feedback: state.feedback.map((x) => (x.fid === fid ? record : x)) };
  const prev = Object.fromEntries(changes.map((c) => [c.k, c.from])), cur = Object.fromEntries(changes.map((c) => [c.k, c.to]));
  rec.audit({ action: 'feedback.updated', entity: 'feedback', entityId: fid, prev, next: cur });
  rec.event(EVENT.FEEDBACK_UPDATED, { entity: 'feedback', entityId: fid, bid: record.b >= 0 ? record.b : null, data: { fields: changes.map((c) => c.k) } });
  if (!isResolved(f0) && isResolved(record)) {
    rec.audit({ action: 'feedback.resolved', entity: 'feedback', entityId: fid, prev: { o: f0.o }, next: { o: record.o } });
    rec.event(EVENT.FEEDBACK_RESOLVED, { entity: 'feedback', entityId: fid, bid: record.b >= 0 ? record.b : null, data: { by: 'edit' } });
  }
  next = closeEarlier(next, record, now, rec);
  next = applyFeedbackRules(next, record.b, now, rec, by);
  return { next, touched: [f0.b, record.b].filter((b) => b >= 0) };
}

export function reducer(state, { type, payload, now = Date.now() }) {
  if (type === T.RESET_DEMO) return buildInitialState(now);
  const rec = recorder(state, now), by = state.user?.name || 'system';
  switch (type) {
    case T.SAVE_ATTENDANCE: {
      const { entries, date } = payload; // entries: [{id, present:boolean}]
      if (!entries?.length) return state;
      const sd = date ? new Date(date + 'T12:00:00').getTime() : now;
      const byId = new Map(entries.map((e) => [e.id, e.present ? 1 : 0]));
      const comm = payload.comm ?? state.beneficiaries.find((b) => b.id === entries[0].id)?.c;
      // one attendance session per community + date; saving again corrects it (never duplicates)
      let session = (state.attendanceSessions || []).find((s) => s.c === comm && dayKey(s.d) === dayKey(sd));
      let sessions = state.attendanceSessions || [];
      if (!session) { session = { id: rec.mint('as'), c: comm, d: sd, by: state.mobilizers.find((m) => m.c === comm)?.i ?? 0 }; sessions = [...sessions, session]; }
      const old = new Map((state.attendanceRecords || []).filter((r) => r.sid === session.id).map((r) => [r.bid, r]));
      const kept = (state.attendanceRecords || []).filter((r) => !(r.sid === session.id && byId.has(r.bid)));
      const added = [];
      byId.forEach((v, bid) => {
        const prevRec = old.get(bid);
        added.push({ rid: prevRec?.rid ?? rec.mint('ar'), sid: session.id, bid, present: v });
        if (prevRec && prevRec.present !== v) rec.audit({ action: 'attendance.changed', entity: 'attendance_record', entityId: prevRec.rid, prev: { bid, present: prevRec.present }, next: { bid, present: v } });
      });
      const next = { ...state, attendanceSessions: sessions, attendanceRecords: [...kept, ...added], beneficiaries: state.beneficiaries.map((b) => {
        if (!byId.has(b.id)) return b;
        const v = byId.get(b.id);
        // duplicate session-date prevention: same date REPLACES (a correction), never appends
        const hs = (b.hs || []).filter((h) => dayKey(h.d) !== dayKey(sd)).concat({ d: sd, v }).sort((p, q) => p.d - q.d).slice(-24);
        return { ...b, hs, a: hs.slice(-ATTENDANCE_WINDOW).map((h) => h.v), lcd: v ? Math.max(b.lcd || 0, Math.min(sd, now)) : b.lcd };
      }) };
      const present = [...byId.values()].filter(Boolean).length;
      rec.audit({ action: old.size ? 'attendance.session_corrected' : 'attendance.session_recorded', entity: 'attendance_session', entityId: session.id, prev: old.size ? { records: old.size } : null, next: { community: comm, date: dayKey(sd), present, absent: byId.size - present } });
      rec.event(EVENT.ATTENDANCE_RECORDED, { entity: 'attendance_session', entityId: session.id, data: { community: comm, date: dayKey(sd), present, absent: byId.size - present } });
      rec.snapshot(next, [...byId.keys()], 'attendance');
      return rec.commit(next);
    }
    case T.TOGGLE_DROPPED: {
      const b0 = state.beneficiaries.find((b) => b.id === payload.id); if (!b0) return state;
      const next = patch(state, payload.id, (b) => ({ ...b, d: b.d ? 0 : 1 }));
      rec.audit({ action: 'beneficiary.status_changed', entity: 'beneficiary', entityId: payload.id, prev: { dropped: !!b0.d }, next: { dropped: !b0.d } });
      rec.event(b0.d ? EVENT.BENEFICIARY_REINSTATED : EVENT.BENEFICIARY_DROPPED, { entity: 'beneficiary', entityId: payload.id, bid: payload.id });
      return rec.commit(next);
    }
    case T.ADD_NOTE: {
      const b0 = state.beneficiaries.find((b) => b.id === payload.id); if (!b0) return state;
      const next = patch(state, payload.id, (b) => ({ ...b, note: payload.text, lcd: now, nl: [...(b.nl || []), { t: now, x: payload.text }].slice(-30) }));
      rec.audit({ action: 'beneficiary.note_added', entity: 'beneficiary', entityId: payload.id, prev: { note: b0.note || '' }, next: { note: payload.text } });
      rec.event(EVENT.NOTE_ADDED, { entity: 'beneficiary', entityId: payload.id, bid: payload.id });
      rec.snapshot(next, [payload.id], 'note');
      return rec.commit(next);
    }
    case T.SAVE_FIELD_INQUIRY: {
      const b0 = state.beneficiaries.find((b) => b.id === payload.id);
      if (!b0) return state;
      const status = payload.moveToEnrollment ? 'Enrolling' : (payload.status || b0.inqStatus || 'Not Met');
      const topics = Array.isArray(payload.topics) ? payload.topics : (b0.inqTopics || []);
      const barrier = payload.barrier ?? b0.inqBarrier ?? 'None';
      const noteText = String(payload.note || '').trim();
      const next = patch(state, payload.id, (b) => ({
        ...b,
        inqStatus: status,
        inqTopics: topics,
        inqBarrier: barrier,
        inqDate: payload.date || dayKey(now),
        ...(status !== 'Not Met' ? { lcd: now } : {}),
        ...(payload.moveToEnrollment ? { p: 'Livelihood', d: 0 } : {}),
        ...(noteText ? { note: noteText, nl: [...(b.nl || []), { t: now, x: noteText }].slice(-30) } : {}),
      }));
      rec.audit({
        action: 'beneficiary.field_inquiry_saved',
        entity: 'beneficiary',
        entityId: payload.id,
        prev: { inqStatus: b0.inqStatus || 'Not Met' },
        next: { inqStatus: status, barrier, topicsCount: topics.length },
      });
      rec.event(EVENT.VISIT_COMPLETED, {
        entity: 'beneficiary',
        entityId: payload.id,
        bid: payload.id,
        data: { status, barrier, topics },
      });
      rec.snapshot(next, [payload.id], 'field_inquiry');
      return rec.commit(next);
    }
    case T.ASSIGN_MOBILIZER: {
      const b0 = state.beneficiaries.find((b) => b.id === payload.id), mob = state.mobilizers.find((m) => m.i === payload.mobilizer); if (!b0 || !mob || b0.mob === mob.i) return state;
      const next = patch(state, payload.id, (b) => ({ ...b, mob: mob.i, pk: mob.pk ?? b.pk }));
      rec.audit({ action: 'beneficiary.mobilizer_assigned', entity: 'beneficiary', entityId: payload.id, prev: { mob: b0.mob ?? null }, next: { mob: payload.mobilizer } });
      rec.event(EVENT.MOBILIZER_ASSIGNED, { entity: 'beneficiary', entityId: payload.id, bid: payload.id, data: { mob: payload.mobilizer } });
      return rec.commit(next);
    }
    case T.ASSIGN_MOBILIZER_TO_COMMUNITY: {
      const { mob, community } = payload;
      if (validateMobilizerAssignment(state, mob, community)) return state;
      if ((state.mobilizerAssignments || []).some((a) => !a.endedAt && a.mob === mob && a.community === community)) return state;
      const assignment = { id: rec.mint('ma'), mob, community, assignedAt: now, endedAt: null, by };
      const next = { ...state, mobilizerAssignments: [...(state.mobilizerAssignments || []), assignment] };
      rec.audit({ action: 'mobilizer.assignment_created', entity: 'mobilizer_assignment', entityId: assignment.id, prev: null, next: { mob, community } });
      rec.event(EVENT.MOBILIZER_ASSIGNED, { entity: 'mobilizer_assignment', entityId: assignment.id, data: { mob, community } });
      return rec.commit(next);
    }
    case T.REMOVE_MOBILIZER_ASSIGNMENT: {
      const assignment = (state.mobilizerAssignments || []).find((a) => a.id === payload.id && !a.endedAt);
      if (!assignment) return state;
      const next = { ...state, mobilizerAssignments: state.mobilizerAssignments.map((a) => (a.id === assignment.id ? { ...a, endedAt: now, removedBy: by } : a)) };
      rec.audit({ action: 'mobilizer.assignment_removed', entity: 'mobilizer_assignment', entityId: assignment.id, prev: { mob: assignment.mob, community: assignment.community }, next: { endedAt: now } });
      rec.event(EVENT.MOBILIZER_UNASSIGNED, { entity: 'mobilizer_assignment', entityId: assignment.id, data: { mob: assignment.mob, community: assignment.community } });
      return rec.commit(next);
    }
    case T.RECORD_VISIT: {
      const b = state.beneficiaries.find((x) => x.id === payload.bid), mob = state.mobilizers.find((x) => x.i === payload.mob);
      const types = [...VOICE.VISIT_TYPES, 'followup'], outcomes = Object.values(VOICE.OUTCOMES).map((x) => x.res);
      if (!b || !mob || !types.includes(payload.type) || !outcomes.includes(payload.res)) return state;
      const ts = Number.isFinite(payload.ts) ? payload.ts : now;
      const candidate = { bid: b.id, mob: mob.i, type: payload.type, res: payload.res, ts };
      const duplicate = findDuplicateVisit(state.visits, candidate);
      if (duplicate && payload.confirmDuplicate !== true) return state;
      const vid = rec.mint('v');
      const visit = { vid, ...candidate, note: String(payload.note || '').trim(), location: syntheticActivityCoordinate(state.communities, b.c, vid) };
      const contacted = Object.values(VOICE.OUTCOMES).find((x) => x.res === visit.res)?.contact === true;
      const next = {
        ...state,
        ...(contacted && ts <= now ? { beneficiaries: state.beneficiaries.map((x) => (x.id === b.id ? { ...x, lcd: Math.max(x.lcd || 0, ts) } : x)) } : {}),
        visits: [...(state.visits || []), visit],
      };
      rec.audit({ action: 'visit.created', entity: 'visit', entityId: visit.vid, prev: null, next: { bid: b.id, mob: mob.i, type: visit.type, res: visit.res } });
      rec.event(contacted ? EVENT.VISIT_COMPLETED : EVENT.VISIT_ATTEMPTED, { entity: 'visit', entityId: visit.vid, bid: b.id, data: { mob: mob.i, type: visit.type, res: visit.res } });
      if (contacted && ts <= now) rec.snapshot(next, [b.id], 'visit');
      return rec.commit(next);
    }
    case T.ADD_BENEFICIARY: { const r = registerOne(state, payload, now, rec); return rec.commit(r.next); }
    case T.CREATE_FOLLOWUP: { const r = createFollowUp(state, payload, now, rec, by); return r ? rec.commit(r.next) : state; }
    case T.COMPLETE_FOLLOWUP: {
      const f0 = (state.followups || []).find((f) => f.id === payload.id); if (!f0 || !isOpen(f0)) return state;
      const via = payload.via === 'call' ? 'call' : 'visit', notes = (payload.notes || '').trim();
      let next = patchFU(state, f0.id, (f) => ({ ...f, state: FOLLOWUP.STATE.DONE, completed: now, notes, hist: [...f.hist, { ts: now, action: 'completed', via, by }] }));
      // completing = the child/guardian was reached: contact is recorded, a visit is logged when it was a visit
      next = patch(next, f0.bid, (b) => ({ ...b, lcd: now, nl: notes ? [...(b.nl || []), { t: now, x: notes }].slice(-30) : b.nl }));
      if (via === 'visit') {
        const vid = rec.mint('v'), child = state.beneficiaries.find((b) => b.id === f0.bid);
        const v = { vid, bid: f0.bid, ts: now, mob: f0.mob, type: 'followup', res: 'Met guardian', note: notes || 'Follow-up visit', location: syntheticActivityCoordinate(state.communities, child?.c, vid) };
        next = { ...next, visits: [...(next.visits || []), v] };
        rec.event(EVENT.VISIT_COMPLETED, { entity: 'visit', entityId: v.vid, bid: f0.bid, data: { followup: f0.id } });
      }
      rec.audit({ action: 'followup.completed', entity: 'followup', entityId: f0.id, prev: { state: f0.state }, next: { state: FOLLOWUP.STATE.DONE, via, notes } });
      rec.event(EVENT.FOLLOWUP_COMPLETED, { entity: 'followup', entityId: f0.id, bid: f0.bid, data: { reason: f0.reason, via } });
      rec.snapshot(next, [f0.bid], 'followup');
      return rec.commit(next);
    }
    case T.RESCHEDULE_FOLLOWUP: {
      const f0 = (state.followups || []).find((f) => f.id === payload.id); if (!f0 || !isOpen(f0) || !Number.isFinite(payload.due)) return state;
      const next = patchFU(state, f0.id, (f) => ({ ...f, due: payload.due, hist: [...f.hist, { ts: now, action: 'rescheduled', from: f.due, to: payload.due, note: payload.reason || '', by }] }));
      rec.audit({ action: 'followup.rescheduled', entity: 'followup', entityId: f0.id, prev: { due: f0.due }, next: { due: payload.due } });
      rec.event(EVENT.FOLLOWUP_RESCHEDULED, { entity: 'followup', entityId: f0.id, bid: f0.bid });
      return rec.commit(next);
    }
    case T.REASSIGN_FOLLOWUP: {
      const f0 = (state.followups || []).find((f) => f.id === payload.id); if (!f0 || !isOpen(f0) || !state.mobilizers.some((m) => m.i === payload.mob) || f0.mob === payload.mob) return state;
      const next = patchFU(state, f0.id, (f) => ({ ...f, mob: payload.mob, hist: [...f.hist, { ts: now, action: 'reassigned', from: f.mob, to: payload.mob, by }] }));
      rec.audit({ action: 'followup.reassigned', entity: 'followup', entityId: f0.id, prev: { mob: f0.mob }, next: { mob: payload.mob } });
      rec.event(EVENT.FOLLOWUP_REASSIGNED, { entity: 'followup', entityId: f0.id, bid: f0.bid, data: { to: payload.mob } });
      return rec.commit(next);
    }
    case T.CREATE_FEEDBACK: {
      const p = payload; if (validateFeedback(p, state, { now }).length) return state;
      const f = buildFeedbackRecord(p, state, now, rec.mint('fb'));
      let next = { ...state, feedback: [f, ...(state.feedback || [])] }; // newest first, like Voice Log
      rec.audit({ action: 'feedback.created', entity: 'feedback', entityId: f.fid, prev: null, next: { c: f.c, cat: f.cat, o: f.o, b: f.b, src: f.src } });
      rec.event(EVENT.FEEDBACK_RECORDED, { entity: 'feedback', entityId: f.fid, bid: f.b >= 0 ? f.b : null, data: { category: f.cat, community: f.c, source: f.src } });
      next = closeEarlier(next, f, now, rec);
      next = applyFeedbackRules(next, f.b, now, rec, by);
      if (f.b >= 0) rec.snapshot(next, [f.b], 'feedback');
      return rec.commit(next);
    }
    case T.UPDATE_FEEDBACK: {
      const r = updateFeedback(state, payload.fid, payload.patch, now, rec, by); if (!r) return state;
      rec.snapshot(r.next, r.touched, 'feedback'); return rec.commit(r.next);
    }
    case T.RESOLVE_FEEDBACK: {
      const f0 = (state.feedback || []).find((x) => x.fid === payload.fid); if (!f0 || !isOpenConcern(f0)) return state;
      const extra = String(payload.note || '').trim(), note = extra ? `${f0.note ? `${f0.note}; ` : ''}Resolved: ${extra}`.slice(-FEEDBACK.NOTE_MAX) : f0.note;
      const r = updateFeedback(state, f0.fid, { o: 'Resolved', note }, now, rec, by); if (!r) return state;
      rec.snapshot(r.next, r.touched, 'feedback'); return rec.commit(r.next);
    }
    case T.DELETE_FEEDBACK: {
      const f0 = (state.feedback || []).find((x) => x.fid === payload.fid); if (!f0 || f0.vlid) return state; // Voice Log records stay: the Voice Log entry is their source, edit them instead
      const next = { ...state, feedback: state.feedback.filter((x) => x.fid !== f0.fid) };
      rec.audit({ action: 'feedback.deleted', entity: 'feedback', entityId: f0.fid, prev: { c: f0.c, cat: categoryOf(f0), o: f0.o, b: f0.b, note: f0.note }, next: null });
      rec.event(EVENT.FEEDBACK_DELETED, { entity: 'feedback', entityId: f0.fid, bid: f0.b >= 0 ? f0.b : null });
      if (f0.b >= 0) rec.snapshot(next, [f0.b], 'feedback');
      return rec.commit(next);
    }
    case T.GENERATE_RECOMMENDATIONS: {
      const generated = generateRecommendations(state, now);
      if (!generated.length) return state;
      generated.forEach((recommendation) => {
        rec.audit({ action: 'recommendation.created', entity: 'recommendation', entityId: recommendation.id, prev: null, next: { category: recommendation.category, priority: recommendation.priority, status: recommendation.status, fingerprint: recommendation.fingerprint } });
        rec.event(EVENT.RECOMMENDATION_CREATED, { entity: 'recommendation', entityId: recommendation.id, bid: recommendation.beneficiaryId ?? null, data: { category: recommendation.category, priority: recommendation.priority } });
      });
      return rec.commit({ ...state, recommendations: [...(state.recommendations || []), ...generated] });
    }
    case T.MARK_RECOMMENDATION_REVIEWED:
      return transitionRecommendation(state, payload, now, RECOMMENDATION_STATUS.REVIEWED, 'reviewed', rec, by);
    case T.ACCEPT_RECOMMENDATION:
      return transitionRecommendation(state, payload, now, RECOMMENDATION_STATUS.ACCEPTED, 'accepted', rec, by);
    case T.DISMISS_RECOMMENDATION:
      return transitionRecommendation(state, payload, now, RECOMMENDATION_STATUS.DISMISSED, 'dismissed', rec, by);
    case T.COMPLETE_RECOMMENDATION:
      return transitionRecommendation(state, payload, now, RECOMMENDATION_STATUS.COMPLETED, 'completed', rec, by);
    case T.CREATE_SESSION: {
      const validation = validateSessionPayload(state, payload, now);
      if (!validation.valid) return state;
      const conflicts = findSessionConflicts(state, validation.value);
      if (conflicts.length && payload.confirmConflict !== true) return state;
      const sid = rec.mint('ss');
      const session = normalizeSession({
        ...validation.value,
        sid,
        act: null,
        aud: payload?.audience || '',
        history: [{ ts: now, action: 'created', by }],
      });
      const next = { ...state, sessions: [...(state.sessions || []), session] };
      rec.audit({ action: 'session.created', entity: 'session', entityId: sid, prev: null, next: { community: session.c, mobilizer: session.mob, date: session.w, status: session.status } });
      rec.event(EVENT.SESSION_SCHEDULED, { entity: 'session', entityId: sid, data: { community: session.c, mobilizer: session.mob, date: session.w } });
      return rec.commit(next);
    }
    case T.UPDATE_SESSION: {
      const current = (state.sessions || []).find((session) => session.sid === payload?.sid);
      if (!current) return state;
      const currentSession = normalizeSession(current);
      if (currentSession.status !== 'scheduled') return state;
      const validation = validateSessionPayload(state, payload, now, currentSession.sid);
      if (!validation.valid) return state;
      const conflicts = findSessionConflicts(state, validation.value, currentSession.sid);
      if (conflicts.length && payload.confirmConflict !== true) return state;
      const updated = normalizeSession({
        ...currentSession,
        ...validation.value,
        sid: currentSession.sid,
        status: 'scheduled',
        history: [...(currentSession.history || []), { ts: now, action: 'edited', by }],
      });
      const next = { ...state, sessions: state.sessions.map((session) => session.sid === currentSession.sid ? updated : session) };
      rec.audit({ action: 'session.updated', entity: 'session', entityId: currentSession.sid, prev: currentSession, next: updated });
      rec.event(EVENT.SESSION_SCHEDULED, { entity: 'session', entityId: currentSession.sid, data: { action: 'edited', date: updated.w } });
      return rec.commit(next);
    }
    case T.CANCEL_SESSION: {
      const current = (state.sessions || []).find((session) => session.sid === payload?.sid);
      if (!current) return state;
      const currentSession = normalizeSession(current);
      if (currentSession.status !== 'scheduled') return state;
      const reason = String(payload?.reason || '').trim();
      if (!reason) return state;
      const updated = normalizeSession({
        ...currentSession,
        status: 'cancelled',
        st: 'cancelled',
        cancelReason: reason,
        history: [...(currentSession.history || []), { ts: now, action: 'cancelled', reason, by }],
      });
      const next = { ...state, sessions: state.sessions.map((session) => session.sid === currentSession.sid ? updated : session) };
      rec.audit({ action: 'session.cancelled', entity: 'session', entityId: currentSession.sid, prev: { status: currentSession.status }, next: { status: 'cancelled', reason } });
      rec.event(EVENT.SESSION_SCHEDULED, { entity: 'session', entityId: currentSession.sid, data: { action: 'cancelled', reason } });
      return rec.commit(next);
    }
    case T.COMPLETE_SESSION: {
      const current = (state.sessions || []).find((session) => session.sid === payload?.sid);
      if (!current) return state;
      const currentSession = normalizeSession(current);
      if (currentSession.status !== 'scheduled' && currentSession.status !== 'completed') return state;
      if ((state.sessionOutcomes || []).some((outcome) => outcome.sid === currentSession.sid)) return state;
      const completedState = {
        ...state,
        sessions: state.sessions.map((session) => session.sid === currentSession.sid
          ? normalizeSession({ ...currentSession, status: 'completed', st: 'completed', act: Number(payload?.actual ?? payload?.act) })
          : session),
      };
      const validation = validateSessionOutcome(completedState, {
        sid: currentSession.sid,
        expected: payload?.expected ?? currentSession.exp,
        actual: payload?.actual ?? payload?.act,
        outcome: payload?.outcome,
        observations: payload?.observations,
        challenges: payload?.challenges,
        feedback: payload?.feedback,
        ts: now,
      });
      if (!validation.valid) return state;
      const oid = rec.mint('so');
      const outcome = { oid, ...validation.value, exp: validation.value.exp, act: validation.value.act };
      const completedSession = normalizeSession({
        ...currentSession,
        status: 'completed',
        st: 'completed',
        exp: outcome.exp,
        act: outcome.act,
        history: [...(currentSession.history || []), { ts: now, action: 'completed', by }],
      });
      const next = {
        ...state,
        sessions: state.sessions.map((session) => session.sid === currentSession.sid ? completedSession : session),
        sessionOutcomes: [...(state.sessionOutcomes || []), outcome],
      };
      rec.audit({ action: 'session.completed', entity: 'session', entityId: currentSession.sid, prev: { status: currentSession.status }, next: { status: 'completed', actual: outcome.act } });
      rec.event(EVENT.SESSION_OUTCOME_RECORDED, { entity: 'session', entityId: currentSession.sid, data: { outcome: outcome.o, actual: outcome.act } });
      return rec.commit(next);
    }
    case T.CORRECT_SESSION_OUTCOME: {
      const outcome = (state.sessionOutcomes || []).find((item) => item.sid === payload?.sid);
      if (!outcome) return state;
      const session = (state.sessions || []).find((item) => item.sid === payload?.sid);
      if (!session) return state;
      const actual = Number(payload?.actual ?? payload?.act);
      const expected = Number(payload?.expected ?? outcome.exp ?? session.exp);
      if (!Number.isInteger(actual) || actual < 0 || !Number.isInteger(expected) || expected < 0 || actual > expected) return state;
      if (!['High', 'Low'].includes(payload?.outcome)) return state;
      const corrected = {
        ...outcome,
        exp: expected,
        act: actual,
        o: payload.outcome,
        observations: String(payload.observations ?? outcome.observations ?? '').trim(),
        challenges: String(payload.challenges ?? outcome.challenges ?? '').trim(),
        feedback: String(payload.feedback ?? outcome.feedback ?? '').trim(),
        note: String(payload.observations ?? payload.note ?? outcome.note ?? '').trim(),
        correctedAt: now,
        correctedBy: by,
      };
      const next = {
        ...state,
        sessionOutcomes: state.sessionOutcomes.map((item) => item.sid === outcome.sid ? corrected : item),
        sessions: state.sessions.map((item) => item.sid === session.sid
          ? normalizeSession({ ...session, exp: expected, act: actual, history: [...(normalizeSession(session).history || []), { ts: now, action: 'outcome_corrected', by }] })
          : item),
      };
      rec.audit({ action: 'session.outcome_corrected', entity: 'session', entityId: outcome.sid, prev: outcome, next: corrected });
      rec.event(EVENT.SESSION_OUTCOME_RECORDED, { entity: 'session', entityId: outcome.sid, data: { action: 'corrected', actual } });
      return rec.commit(next);
    }
    case T.CREATE_COMMUNICATION_DRAFT: {
      const validation = validateCommunicationDraft(payload);
      if (validation.length) return state;
      const text = String(payload.text || '').trim();
      if (!text) return state;
      const id = rec.mint('cm');
      const draft = {
        id,
        category: payload.category,
        language: payload.language,
        channel: payload.channel,
        instructions: String(payload.instructions || '').trim(),
        text,
        generation: payload.generation === 'ai' ? 'ai' : 'template',
        sources: Array.isArray(payload.sources) ? payload.sources : [],
        status: 'Draft',
        createdAt: now,
        updatedAt: now,
        history: [{ action: 'created', ts: now, by }],
      };
      const next = { ...state, communications: [...(state.communications || []), draft] };
      rec.audit({ action: 'communication_draft.created', entity: 'communication_draft', entityId: id, prev: null, next: { category: draft.category, status: draft.status, generation: draft.generation } });
      rec.event(EVENT.COMMUNICATION_DRAFT_CREATED, { entity: 'communication_draft', entityId: id, data: { category: draft.category, generation: draft.generation } });
      return rec.commit(next);
    }
    case T.UPDATE_COMMUNICATION_DRAFT: {
      const draft = (state.communications || []).find((item) => item.id === payload?.id);
      if (!draft) return state;
      if (draft.status === 'Approved' || draft.status === 'Archived') return state;
      const nextText = String(payload.text ?? draft.text).trim();
      if (!nextText) return state;
      const updated = {
        ...draft,
        text: nextText,
        instructions: String(payload.instructions ?? draft.instructions ?? '').trim(),
        language: payload.language || draft.language,
        channel: payload.channel || draft.channel,
        category: payload.category || draft.category,
        sources: Array.isArray(payload.sources) ? payload.sources : draft.sources,
        updatedAt: now,
        history: [...(draft.history || []), { action: 'edited', ts: now, by }],
      };
      if (validateCommunicationDraft(updated).length) return state;
      const next = { ...state, communications: state.communications.map((item) => item.id === draft.id ? updated : item) };
      rec.audit({ action: 'communication_draft.updated', entity: 'communication_draft', entityId: draft.id, prev: { text: draft.text }, next: { text: updated.text } });
      rec.event(EVENT.COMMUNICATION_DRAFT_UPDATED, { entity: 'communication_draft', entityId: draft.id });
      return rec.commit(next);
    }
    case T.REVIEW_COMMUNICATION_DRAFT:
    case T.APPROVE_COMMUNICATION_DRAFT:
    case T.ARCHIVE_COMMUNICATION_DRAFT: {
      const draft = (state.communications || []).find((item) => item.id === payload?.id);
      if (!draft) return state;
      const action = type === T.REVIEW_COMMUNICATION_DRAFT
        ? 'reviewed'
        : type === T.APPROVE_COMMUNICATION_DRAFT
          ? 'approved'
          : 'archived';
      const updated = transitionCommunicationDraft(draft, action, now);
      if (!updated) return state;
      const withActor = {
        ...updated,
        history: updated.history.map((entry, index) => index === updated.history.length - 1 ? { ...entry, by } : entry),
      };
      const next = { ...state, communications: state.communications.map((item) => item.id === draft.id ? withActor : item) };
      const eventType = action === 'reviewed'
        ? EVENT.COMMUNICATION_DRAFT_REVIEWED
        : action === 'approved'
          ? EVENT.COMMUNICATION_DRAFT_APPROVED
          : EVENT.COMMUNICATION_DRAFT_ARCHIVED;
      rec.audit({ action: `communication_draft.${action}`, entity: 'communication_draft', entityId: draft.id, prev: { status: draft.status }, next: { status: withActor.status } });
      rec.event(eventType, { entity: 'communication_draft', entityId: draft.id, data: { status: withActor.status } });
      return rec.commit(next);
    }
    case T.SAVE_VOICE_LOG: {
      // ONE transaction: validate everything first, then build the next state from local copies. Any error => the original state is returned untouched.
      const p = payload; if (validateVoiceLog(p, state).length) return state;
      let next = state; const items = [], touched = new Set(); let primary = null;
      let newId = null; const vlId = rec.mint('vl'); // minted first so the feedback record can point back at this Voice Log entry (separate counter: other ids are unchanged)
      if (p.registration?.mode === 'new') { const r = registerOne(next, { ...p.registration, n: p.registration.name, rf: 'Mobilizer visit' }, now, rec); next = r.next; newId = r.id; items.push({ k: 'registration', mode: 'new', ref: newId }); touched.add(newId); }
      else if (p.registration?.mode === 'link') {
        const b0 = next.beneficiaries.find((b) => b.id === p.registration.id);
        // linking creates no new record; the report is attached to the existing child's timeline (not counted as contact)
        next = patch(next, b0.id, (b) => ({ ...b, nl: [...(b.nl || []), { t: now, x: '[Voice Log] Registration reported; linked to this existing record' }].slice(-30) }));
        rec.audit({ action: 'voice_log.registration_linked', entity: 'beneficiary', entityId: b0.id, prev: null, next: { linked: true } });
        items.push({ k: 'registration', mode: 'link', ref: b0.id });
      }
      const bidOf = (x) => (x === 'new' ? newId : x);
      const addNote = (bid, text, tag = '') => {
        const b0 = next.beneficiaries.find((b) => b.id === bid);
        const note = tag ? b0.note : (b0.note ? `${b0.note}; ${text}` : text).slice(-VOICE.NOTE_MAX); // existing flags (e.g. a safety note) are kept, never overwritten
        next = patch(next, bid, (b) => ({ ...b, note, nl: [...(b.nl || []), { t: now, x: tag + text }].slice(-30) }));
        rec.audit({ action: tag ? 'beneficiary.attempt_noted' : 'beneficiary.note_added', entity: 'beneficiary', entityId: bid, prev: { note: b0.note || '' }, next: { note } });
        if (!tag) rec.event(EVENT.NOTE_ADDED, { entity: 'beneficiary', entityId: bid, bid, data: { source: 'voice_log' } });
        touched.add(bid);
      };
      if (p.visit) {
        const bid = bidOf(p.visit.bid), o = VOICE.OUTCOMES[p.visit.outcome];
        const vid = rec.mint('v'), child = next.beneficiaries.find((b) => b.id === bid);
        const v = { vid, bid, ts: now, mob: p.mob, type: p.visit.type, res: o.res, note: p.visit.note || '', src: 'voice', location: syntheticActivityCoordinate(next.communities, child?.c, vid) };
        // only a completed visit with someone actually reached updates last contact
        next = { ...patch(next, bid, (b) => ({ ...b, lcd: now })), visits: [...(next.visits || []), v] };
        rec.audit({ action: 'visit.created', entity: 'visit', entityId: v.vid, prev: null, next: { bid, type: v.type, res: v.res } });
        rec.event(EVENT.VISIT_COMPLETED, { entity: 'visit', entityId: v.vid, bid, data: { source: 'voice_log', outcome: p.visit.outcome } });
        items.push({ k: 'visit', ref: v.vid }); touched.add(bid); primary = primary ?? bid;
      }
      if (p.attempt) {
        const bid = bidOf(p.attempt.bid);
        addNote(bid, `${p.attempt.note || VOICE.OUTCOMES[p.attempt.outcome].res}`, `[Attempted: ${VOICE.OUTCOMES[p.attempt.outcome].res}] `);
        rec.event(EVENT.VISIT_ATTEMPTED, { entity: 'beneficiary', entityId: bid, bid, data: { outcome: p.attempt.outcome } }); // no visit record, no last-contact change
        items.push({ k: 'attempt', ref: bid }); primary = primary ?? bid;
      }
      if (p.note) { const bid = bidOf(p.note.bid); addNote(bid, p.note.text); items.push({ k: 'note', ref: bid }); }
      if (p.feedback) {
        const bid = p.feedback.bid === -1 ? -1 : bidOf(p.feedback.bid), b = bid >= 0 ? next.beneficiaries.find((x) => x.id === bid) : null;
        const f = { fid: rec.mint('fb'), c: p.feedback.c, t: p.feedback.t, cat: categoryFromTheme(p.feedback.t, p.feedback.note), o: p.feedback.o || 'Undecided', note: p.feedback.note || '', r: '', b: bid, gid: b?.gid ?? null, mob: p.mob, ts: now, src: 'voice_log', vlid: vlId };
        next = { ...next, feedback: [f, ...(next.feedback || [])] }; // newest first, like the existing feedback list
        rec.audit({ action: 'feedback.created', entity: 'feedback', entityId: f.fid, prev: null, next: { c: f.c, t: f.t, o: f.o } });
        rec.event(EVENT.FEEDBACK_RECORDED, { entity: 'feedback', entityId: f.fid, bid: bid >= 0 ? bid : null, data: { theme: f.t, community: f.c } });
        items.push({ k: 'feedback', ref: f.fid }); if (bid >= 0) { touched.add(bid); primary = primary ?? bid; }
      }
      if (p.followup) {
        const bid = bidOf(p.followup.bid), r = createFollowUp(next, { ...p.followup, bid, mob: p.mob }, now, rec, by);
        if (r) { next = r.next; items.push({ k: 'followup', ref: r.f.id }); } else items.push({ k: 'followup', ref: null, skipped: 'openDuplicate' }); // an open one for this child + reason already exists
        primary = primary ?? bid;
      }
      if (p.feedback) next = applyFeedbackRules(next, bidOf(p.feedback.bid), now, rec, by); // after the explicit follow-up, so the mobilizer's own choice wins and duplicates are skipped
      const log = { id: vlId, submissionId: p.submissionId, ts: now, by, lang: p.lang || '', text: p.text || '', mob: p.mob, bid: primary ?? newId ?? (items.find((i) => i.k === 'registration')?.ref ?? null), items };
      next = { ...next, voiceLogs: [...(next.voiceLogs || []), log] };
      rec.audit({ action: 'voice_log.saved', entity: 'voice_log', entityId: log.id, prev: null, next: { items: items.map((i) => i.k), submissionId: p.submissionId } });
      rec.event(EVENT.VOICE_LOG_SAVED, { entity: 'voice_log', entityId: log.id, bid: log.bid, data: { items: items.map((i) => i.k) } });
      rec.snapshot(next, [...touched], 'voice');
      return rec.commit(next);
    }
    default: return state;
  }
}
export { DAY };
