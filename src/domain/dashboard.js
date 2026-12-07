// Dashboard rollups. Rule: dashboard numbers come ONLY from here, from the same store as Reports.
import { statusOf } from './beneficiary.js';
import { assessRisk } from './risk.js';
import { communityAvgAttendance } from './community.js';
import { withFeedbackRisk } from './feedback.js';
import { STATUS } from '../config/constants.js';

export function summarize(state, now) {
  const { communities: C } = state, B = withFeedbackRisk(state, now); // risk includes the capped feedback signal, same as every other screen
  const count = (s) => B.filter((b) => statusOf(b, now) === s).length;
  const active = count(STATUS.ACTIVE) + count(STATUS.REENGAGED), atRisk = count(STATUS.AT_RISK), dropped = count(STATUS.DROPPED);
  const queue = B.filter((b) => !b.d && assessRisk(b, now).level !== 'Low').sort((x, y) => assessRisk(y, now).score - assessRisk(x, now).score);
  const keys = Object.keys(C).sort((x, y) => communityAvgAttendance(B, x) - communityAvgAttendance(B, y));
  const lowest = keys.length ? `${C[keys[0]].n} (${communityAvgAttendance(B, keys[0])}%)` : 'None';
  const text = `${B.length} beneficiaries across ${keys.length} communities: ${active} active, ${atRisk} at risk, ${dropped} dropped out. Top follow-ups: ${queue.slice(0, 3).map((b) => b.n).join(', ') || 'None'}. Lowest participation: ${lowest}.`;
  return { total: B.length, active, atRisk, dropped, queue, text, consistent: active + atRisk + dropped === B.length };
}
