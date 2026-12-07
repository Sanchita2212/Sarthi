// Follow-up Management (pure). Stored: bid, reason, priority, mob, due, state, notes, created, completed, hist.
// DERIVED (never stored): status (Pending / Due today / Overdue / Rescheduled / Completed) and queue rank.
import { FOLLOWUP } from '../config/constants.js';
import { assessRisk } from './risk.js';
import { withFeedbackRisk } from './feedback.js';
import { addDays, daysBetween, startOfDay } from './dates.js';

const S = FOLLOWUP.STATUS;
export const isOpen = (f) => f.state === FOLLOWUP.STATE.OPEN;

export function followUpStatus(f, now) {
  if (!isOpen(f)) return S.COMPLETED;
  const d = daysBetween(now, f.due);
  if (d < 0) return S.OVERDUE;
  if (d === 0) return S.DUE_TODAY;
  return f.hist?.some((h) => h.action === 'rescheduled') ? S.RESCHEDULED : S.PENDING;
}

/** At most one unresolved follow-up per beneficiary + reason. Returns the existing record or undefined. */
export const findOpenDuplicate = (followups, bid, reason, exceptId = null) =>
  followups.find((f) => isOpen(f) && f.bid === bid && f.reason === reason && f.id !== exceptId);

/** Explainable rank used to sort the queue. Higher = act first. High-risk children with open follow-ups float up. */
export function followUpRank(f, b, now) {
  const parts = []; let score = 0;
  const add = (label, n) => { if (n) { score += n; parts.push({ label, n }); } };
  const st = followUpStatus(f, now);
  if (st === S.OVERDUE) { const late = Math.min(-daysBetween(now, f.due), FOLLOWUP.OVERDUE_CAP_DAYS); add('overdue', FOLLOWUP.OVERDUE_BASE + late * FOLLOWUP.OVERDUE_PER_DAY); }
  if (st === S.DUE_TODAY) add('dueToday', FOLLOWUP.DUE_TODAY_BONUS);
  add('priority', FOLLOWUP.PRIORITY_WEIGHT[f.priority] ?? 0);
  if (b && !b.d) { const r = assessRisk(b, now); add('risk', FOLLOWUP.RISK_WEIGHT[r.level] + r.score); }
  if (f.reason === 'safety') add('safety', FOLLOWUP.SAFETY_BONUS);
  return { score, parts };
}

/** filters: {mob, community, priority, status, from, to, includeCompleted, bid}. from/to are timestamps on the due date. */
export function followUpQueue(state, filters = {}, now) {
  const B = new Map(withFeedbackRisk(state, now).map((b) => [b.id, b]));
  const out = (state.followups || []).filter((f) => {
    const b = B.get(f.bid), st = followUpStatus(f, now);
    if (!filters.includeCompleted && st === S.COMPLETED) return false;
    if (filters.status && st !== filters.status) return false;
    if (filters.mob != null && filters.mob !== '' && f.mob !== +filters.mob) return false;
    if (filters.priority && f.priority !== filters.priority) return false;
    if (filters.bid != null && f.bid !== filters.bid) return false;
    if (filters.community && b?.c !== filters.community) return false;
    if (filters.from != null && startOfDay(f.due) < startOfDay(filters.from)) return false;
    if (filters.to != null && startOfDay(f.due) > startOfDay(filters.to)) return false;
    return true;
  }).map((f) => ({ f, b: B.get(f.bid), status: followUpStatus(f, now), rank: followUpRank(f, B.get(f.bid), now) }));
  return out.sort((x, y) => (x.status === S.COMPLETED) - (y.status === S.COMPLETED) || y.rank.score - x.rank.score || x.f.due - y.f.due || (x.f.id < y.f.id ? -1 : 1));
}

const REASON_FROM_RISK = [[/consecutive absences/, 'absences'], [/attendance \d+%/, 'lowAttendance'], [/no contact/, 'noContact'], [/safety/, 'safety'], [/exam/, 'exam'], [/work|job|shift/, 'work'], [/marriage/, 'guardianConcern']];
/** Medium/High-risk, enrolled beneficiaries that have NO open follow-up for their leading risk reason. */
export function suggestedFollowUps(state, now) {
  const out = [];
  for (const b of withFeedbackRisk(state, now)) {
    if (b.d) continue;
    const r = assessRisk(b, now); if (r.level === 'Low') continue;
    for (const z of r.reasons) {
      const hit = REASON_FROM_RISK.find(([re]) => re.test(z)); if (!hit) continue;
      if (findOpenDuplicate(state.followups || [], b.id, hit[1])) break; // already covered
      out.push({ bid: b.id, reason: hit[1], priority: r.level === 'High' ? 'High' : 'Medium', why: z, score: r.score }); break;
    }
  }
  return out.sort((x, y) => y.score - x.score);
}

export const defaultDue = (now, priority) => addDays(startOfDay(now) + 12 * 36e5, priority === 'High' ? 0 : priority === 'Medium' ? 2 : 5);

/** Summary counts for badges / dashboard. */
export function followUpCounts(followups, now) {
  const c = { open: 0, overdue: 0, dueToday: 0, completed: 0 };
  followups.forEach((f) => { const s = followUpStatus(f, now); if (s === S.COMPLETED) c.completed++; else { c.open++; if (s === S.OVERDUE) c.overdue++; if (s === S.DUE_TODAY) c.dueToday++; } });
  return c;
}
