// Calendar-day helpers (local time, DST-safe). Pure: every function takes timestamps as arguments.
export const startOfDay = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const addDays = (ts, n) => { const d = new Date(ts); d.setDate(d.getDate() + n); return d.getTime(); };
/** Whole calendar days from a to b (b later => positive). Independent of time of day and DST shifts. */
export const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / 864e5);
export const isSameDay = (a, b) => startOfDay(a) === startOfDay(b);
const pad = (n) => String(n).padStart(2, '0');
/** 'YYYY-MM-DD' in local time, for <input type="date">. */
export const toDateInput = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** Local-noon timestamp for a 'YYYY-MM-DD' string (noon avoids day flips from DST/timezone). null if invalid. */
export const fromDateInput = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); if (!m) return null; const t = new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0).getTime(); return Number.isNaN(t) ? null : t; };
export const monthKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
/** Last `n` calendar months ending at `now`, oldest first, as 'YYYY-MM' keys. */
export const lastMonthKeys = (now, n) => {
  const d = new Date(now); d.setDate(1); const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(monthKey(new Date(d.getFullYear(), d.getMonth() - i, 1).getTime()));
  return out;
};
