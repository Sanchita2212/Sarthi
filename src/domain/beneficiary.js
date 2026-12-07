// Pure beneficiary logic. No React, no DOM, no storage. `now` is always injected.
import { DAY, RISK, STATUS } from '../config/constants.js';
import { assessRisk } from './risk.js';

export const sum = (a) => a.reduce((x, y) => x + y, 0);
export const attendancePct = (b) => (b.a && b.a.length ? Math.round((sum(b.a) / b.a.length) * 100) : 100);
export const daysSinceContact = (b, now) => (b.lcd != null ? Math.max(0, Math.floor((now - b.lcd) / DAY)) : b.last);

export const attendanceTrend = (b) => {
  const h = b.a || [], k = h.length >> 1;
  if (h.length < 4) return 'Too early';
  const first = sum(h.slice(0, k)) / k, last = sum(h.slice(k)) / (h.length - k);
  return last - first > 0.15 ? 'Improving' : first - last > 0.15 ? 'Declining' : 'Steady';
};

/** Re-engaged: >=2 recent presents after a run of >=3 absences. */
export const isReEngaged = (b) => {
  const a = b.a || []; let k = 0;
  for (let i = a.length - 1; i >= 0 && a[i]; i--) k++;
  if (k < 2) return false;
  const rest = a.slice(0, a.length - k); let run = 0, max = 0;
  rest.forEach((v) => { run = v ? 0 : run + 1; max = Math.max(max, run); });
  return max >= 3 && rest.length > 0 && !rest[rest.length - 1];
};

/** Single source of truth for status. Active + At risk + Re-engaged + Dropped === enrolled. */
export const statusOf = (b, now) =>
  b.d ? STATUS.DROPPED : assessRisk(b, now).level !== 'Low' ? STATUS.AT_RISK : isReEngaged(b) ? STATUS.REENGAGED : STATUS.ACTIVE;

export const initials = (name) => {
  if (!name) return 'MB';
  const p = name.trim().split(/\s+/);
  return (p.length >= 2 ? p[0][0] + p[p.length - 1][0] : p[0].slice(0, 2)).toUpperCase();
};
export { RISK };
