// Community-level aggregates. Pure functions over store slices.
import { sum, attendancePct, statusOf } from './beneficiary.js';
import { assessRisk } from './risk.js';
import { communityFeedbackInsights, withFeedbackRisk } from './feedback.js';
import { lastMonthKeys, monthKey } from './dates.js';
import { DAY, FEEDBACK, HEALTH, STATUS } from '../config/constants.js';

export const communityAvgAttendance = (list, key) => {
  const x = list.filter((b) => b.c === key);
  return x.length ? Math.round(sum(x.map(attendancePct)) / x.length) : 0;
};

/** Objection counts by theme (Interested outcomes excluded). */
export const objectionThemes = (feedback, key) => {
  const o = {};
  feedback.filter((f) => f.c === key && f.o !== 'Interested').forEach((f) => { o[f.t] = (o[f.t] || 0) + 1; });
  return o;
};

/** % of active beneficiaries visited in the last 14 days. */
export const coveragePct = (list, visits, key, now) => {
  const m = list.filter((b) => b.c === key && !b.d);
  const seen = new Set(visits.filter((x) => (x.bid ?? x.id) >= 0 && x.ts > now - 14 * DAY).map((x) => x.bid ?? x.id));
  return m.length ? Math.round((m.filter((b) => seen.has(b.id)).length / m.length) * 100) : 0;
};

const pctOf = (n, d) => (d ? Math.round((n / d) * 100) : 0);

/** Last `n` calendar months ending at `now`, oldest first, as 'YYYY-MM' keys. */
export const lastMonths = (now, n = HEALTH.TREND_MONTHS) => lastMonthKeys(now, n);

/** Community Health Index (0-100) from measured factors only; returns every factor so the UI can explain the sum. */
export function healthIndex(f) {
  const factors = Object.keys(HEALTH.WEIGHTS).map((k) => ({ key: k, value: f[k], weight: HEALTH.WEIGHTS[k], points: Math.round(f[k] * HEALTH.WEIGHTS[k] * 10) / 10 }));
  const score = Math.round(factors.reduce((a, x) => a + x.value * x.weight, 0));
  return { score, band: score >= HEALTH.GOOD_MIN ? 'good' : score >= HEALTH.FAIR_MIN ? 'fair' : 'poor', factors };
}

/** Everything the Communities screen shows for one community, derived from shared records only. */
export function communityProfile(state, key, now) {
  const { feedback = [], visits = [], mobilizers = [], followups = [], communities } = state, B = withFeedbackRisk(state, now);
  const mine = B.filter((b) => b.c === key);
  const count = (st) => mine.filter((b) => statusOf(b, now) === st).length;
  const active = count(STATUS.ACTIVE) + count(STATUS.REENGAGED), atRisk = count(STATUS.AT_RISK), dropped = count(STATUS.DROPPED), total = mine.length;
  const enrolled = mine.filter((b) => !b.d);
  const fb = feedback.filter((f) => f.c === key);
  const outcomes = Object.fromEntries(FEEDBACK.OUTCOMES.map((o) => [o, 0])); fb.forEach((f) => { if (f.o in outcomes) outcomes[f.o]++; });
  const months = lastMonths(now), byMonth = Object.fromEntries(months.map((m) => [m, 0])); mine.forEach((b) => { const m = monthKey(b.en); if (m in byMonth) byMonth[m]++; });
  const avgAtt = communityAvgAttendance(B, key), cov = coveragePct(B, visits, key, now), insights = communityFeedbackInsights(feedback, key, now);
  const factors = { attendance: avgAtt, retention: pctOf(total - dropped, total), lowRisk: enrolled.length ? pctOf(enrolled.filter((b) => assessRisk(b, now).level === 'Low').length, enrolled.length) : 0, coverage: cov, receptiveness: insights.receptiveness }; // feedback positive or resolved in the last HEALTH_DAYS; an unresolved safety concern counts double (see communityFeedbackInsights)
  const pockets = {}; mine.forEach((b) => { const k = b.pk || '—'; pockets[k] = (pockets[k] || 0) + 1; });
  return {
    key, info: communities[key], total, active, atRisk, dropped, consistent: active + atRisk + dropped === total,
    attendance: avgAtt, coverage: cov, enrollmentTrend: months.map((m) => ({ month: m, count: byMonth[m] })),
    feedback: { total: fb.length, outcomes, themes: objectionThemes(feedback, key), insights },
    mobilizers: mobilizers.filter((m) => state.mobilizerAssignments
      ? state.mobilizerAssignments.some((a) => !a.endedAt && a.community === key && a.mob === m.i)
      : m.c === key).map((m) => ({ ...m, youth: mine.filter((b) => b.mob === m.i).length, visits30: visits.filter((v) => v.mob === m.i && v.ts > now - 30 * DAY).length })),
    pockets: Object.entries(pockets).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
    openFollowups: followups.filter((f) => f.state === 'open' && mine.some((b) => b.id === f.bid)).length,
    health: healthIndex(factors),
  };
}
