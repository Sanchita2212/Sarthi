// Explainable rule-based risk engine (spec Module 3). Every result carries reasons.
import { RISK } from '../config/constants.js';
import { DAY } from '../config/constants.js';

const pct = (b) => (b.a && b.a.length ? Math.round((b.a.reduce((x, y) => x + y, 0) / b.a.length) * 100) : 100);
const days = (b, now) => (b.lcd != null ? Math.max(0, Math.floor((now - b.lcd) / DAY)) : b.last);

/** @returns {{score:number, reasons:string[], level:'High'|'Medium'|'Low'}} */
export function assessRisk(b, now = Date.now()) {
  const a = b.a || []; let s = 0, streak = 0; const reasons = [];
  for (let i = a.length - 1; i >= 0 && !a[i]; i--) streak++;
  if (streak >= 3) { s += 3; reasons.push(`${streak} consecutive absences`); }
  else if (streak === 2) { s += 2; reasons.push('2 consecutive absences'); }
  if (pct(b) < RISK.LOW_ATTENDANCE_PCT) { s += 2; reasons.push(`attendance ${pct(b)}% over last ${a.length} sessions`); }
  const d = days(b, now);
  if (d >= RISK.STALE_CONTACT_DAYS) { s += 2; reasons.push(`no contact in ${d} days`); }
  const m = (b.note || '').match(RISK.NOTE_REGEX);
  if (m) { s += 1; reasons.push(`notes mention “${m[0].toLowerCase()}”`); }
  // Transient, derived signal attached by domain/feedback.js withFeedbackRisk(); capped there so feedback alone never reaches Medium.
  const fr = b.feedbackRisk; if (fr?.points) { s += fr.points; reasons.push(...fr.reasons); }
  return { score: s, reasons, level: s >= RISK.HIGH_MIN ? 'High' : s >= RISK.MEDIUM_MIN ? 'Medium' : 'Low' };
}
