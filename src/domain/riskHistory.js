// Risk snapshots and trend. Snapshots are EVENTS (a point-in-time reading), not a label stored on the beneficiary.
// The live risk always comes from assessRisk(); snapshots exist to show change over time.
import { assessRisk } from './risk.js';

export const snapshotOf = (b, now, cause = 'baseline') => { const r = assessRisk(b, now); return { bid: b.id, ts: now, score: r.score, level: r.level, reasons: r.reasons, cause }; };

/** Returns a snapshot (with prev) when risk differs from the latest one for this beneficiary, otherwise null. */
export function diffSnapshot(prev, b, now, cause) {
  const cur = snapshotOf(b, now, cause);
  if (prev && prev.score === cur.score && prev.level === cur.level && prev.reasons.join('|') === cur.reasons.join('|')) return null;
  return { ...cur, prev: prev ? { score: prev.score, level: prev.level, ts: prev.ts } : null };
}

export const latestSnapshot = (snaps, bid) => { for (let i = snaps.length - 1; i >= 0; i--) if (snaps[i].bid === bid) return snaps[i]; return null; };
export const snapshotsFor = (snaps, bid) => snaps.filter((s) => s.bid === bid);

/** 'Worsening' | 'Improving' | 'Stable' | 'New' from the last two snapshots. */
export function riskTrend(snaps, bid) {
  const h = snapshotsFor(snaps, bid); if (h.length < 2) return 'New';
  const d = h[h.length - 1].score - h[h.length - 2].score;
  return d > 0 ? 'Worsening' : d < 0 ? 'Improving' : 'Stable';
}

const ACTIONS = [[/consecutive absences/, 'actCall'], [/attendance \d+%/, 'actHomeVisit'], [/no contact/, 'actCall'], [/safety/, 'actDaytime'], [/exam/, 'actStudyCircle'], [/work|job|shift/, 'actLivelihood']];
/** Recommended action keys (locale keys act_*) derived from the risk reasons. */
export function recommendedActions(reasons) {
  const keys = []; reasons.forEach((z) => ACTIONS.forEach(([re, k]) => { if (re.test(z) && !keys.includes(k)) keys.push(k); }));
  return keys;
}
