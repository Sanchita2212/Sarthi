// Feedback intelligence (Phase 7). PURE: no React, no store, no clock (`now` is injected). Every number the Feedback screen,
// the Communities screen and the risk engine show about feedback is calculated here, from the stored records only.
//
// Stored on a record: fid, c (community key), t (legacy theme), cat (category key), o (outcome), note, b (beneficiary id, -1 = community-level),
//   gid, mob (mobilizer index), ts, src (source key), vlid (Voice Log id), gn (guardian name for community-level feedback), r (referrer).
// DERIVED here, never stored: category of old records, sentiment, concern state (open / resolved), analytics, risk signals, follow-up rules.
import { DAY, FEEDBACK, FOLLOWUP } from '../config/constants.js';
import { addDays, lastMonthKeys, monthKey, startOfDay } from './dates.js';

const pctOf = (n, d) => (d ? Math.round((n / d) * 100) : 0);
const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
// (kept local so feedback.js never imports followup.js, which reads withFeedbackRisk from here) one open follow-up per child + reason.
const hasOpenFollowUp = (followups, bid, reason) => followups.some((f) => f.state === FOLLOWUP.STATE.OPEN && f.bid === bid && f.reason === reason);

// ---------- classification ----------
const FINANCE = /\b(cost|money|expens\w*|afford\w*|fees?|income|earn\w*)\b|पैसे|पैसा|खर्च|महंग|महाग/iu;
const TRANSPORT = /\b(fare|bus|travel|transport|far|distance|auto|ride)\b|किराया|प्रवास|भाडे|दूर|लांब/iu;

/** Maps a Phase 1-6 theme string (and its note, to split "Cost / transport") to a category key. */
export function categoryFromTheme(theme, note = '') {
  if (theme === 'Cost / transport') return FINANCE.test(note) && !TRANSPORT.test(note) ? 'financial' : 'transport';
  return FEEDBACK.THEME_TO_CAT[theme] ?? 'other';
}
export const categoryOf = (f) => (FEEDBACK.CATEGORIES.includes(f.cat) ? f.cat : categoryFromTheme(f.t, f.note));
export const sourceOf = (f) => (FEEDBACK.SOURCES.includes(f.src) ? f.src : f.vlid ? 'voice_log' : 'visit');
export const isSafetyRelated = (f) => categoryOf(f) === 'safety' || f.o === 'Safety concern';
/** Positive = a positive-feedback entry or an Interested outcome. Everything else is a concern/objection that was raised (even if it was later resolved). */
export const sentimentOf = (f) => (categoryOf(f) === 'positive' || f.o === 'Interested' ? 'positive' : 'negative');
export const isResolved = (f) => sentimentOf(f) === 'negative' && FEEDBACK.RESOLVING.includes(f.o);
export const isOpenConcern = (f) => sentimentOf(f) === 'negative' && !FEEDBACK.RESOLVING.includes(f.o);
/** 'positive' | 'resolved' | 'open' */
export const concernState = (f) => (sentimentOf(f) === 'positive' ? 'positive' : isResolved(f) ? 'resolved' : 'open');
export const sortFeedback = (list) => [...list].sort((a, b) => b.ts - a.ts || (a.fid < b.fid ? 1 : -1));

// ---------- filters ----------
/**
 * filters: {c, cat, o, mob, from, to, bid, q, src, state}. `from`/`to` are timestamps compared by calendar day, both inclusive.
 * ctx.beneficiaries is only needed for the free-text search `q` (matches child name, guardian name, note, id).
 */
export function filterFeedback(list, filters = {}, ctx = {}) {
  const names = filters.q ? new Map((ctx.beneficiaries || []).map((b) => [b.id, `${b.n} ${b.g || ''}`.toLowerCase()])) : null;
  const q = (filters.q || '').trim().toLowerCase();
  return list.filter((f) => {
    if (filters.c && f.c !== filters.c) return false;
    if (filters.cat && categoryOf(f) !== filters.cat) return false;
    if (filters.o && f.o !== filters.o) return false;
    if (filters.mob != null && filters.mob !== '' && f.mob !== +filters.mob) return false;
    if (filters.bid != null && filters.bid !== '' && f.b !== +filters.bid) return false;
    if (filters.src && sourceOf(f) !== filters.src) return false;
    if (filters.state && concernState(f) !== filters.state) return false;
    if (filters.from != null && startOfDay(f.ts) < startOfDay(filters.from)) return false;
    if (filters.to != null && startOfDay(f.ts) > startOfDay(filters.to)) return false;
    if (q && !`${f.fid} ${f.note || ''} ${f.gn || ''} ${names.get(f.b) || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

// ---------- analytics ----------
const topOf = (counts) => Object.entries(counts).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || FEEDBACK.CATEGORIES.indexOf(a[0]) - FEEDBACK.CATEGORIES.indexOf(b[0])).map(([cat, n]) => ({ cat, n }));

/**
 * Everything the overview dashboard shows, for the list it is given (so it always matches the filtered listing).
 * ctx: {communities, mobilizers}. Months always cover the last FEEDBACK.TREND_MONTHS calendar months ending at `now`.
 */
export function feedbackAnalytics(list, ctx, now) {
  const { communities = {}, mobilizers = [] } = ctx;
  const total = list.length, neg = list.filter((f) => sentimentOf(f) === 'negative'), pos = total - neg.length;
  const open = neg.filter(isOpenConcern), resolved = neg.length - open.length;

  const byCat = {}, objections = {}, byOutcome = Object.fromEntries(FEEDBACK.OUTCOMES.map((o) => [o, 0]));
  list.forEach((f) => { inc(byCat, categoryOf(f)); if (f.o in byOutcome) byOutcome[f.o]++; });
  neg.forEach((f) => inc(objections, categoryOf(f)));
  const categories = FEEDBACK.CATEGORIES.map((cat) => ({ cat, n: byCat[cat] || 0, open: open.filter((f) => categoryOf(f) === cat).length, resolved: neg.filter((f) => isResolved(f) && categoryOf(f) === cat).length }))
    .sort((a, b) => b.n - a.n || FEEDBACK.CATEGORIES.indexOf(a.cat) - FEEDBACK.CATEGORIES.indexOf(b.cat));

  const commKeys = [...new Set([...Object.keys(communities), ...list.map((f) => f.c)])];
  const byCommunity = commKeys.map((c) => {
    const mine = list.filter((f) => f.c === c), n = mine.filter((f) => sentimentOf(f) === 'negative'), cats = {};
    n.forEach((f) => inc(cats, categoryOf(f)));
    return { c, total: mine.length, positive: mine.length - n.length, negative: n.length, open: n.filter(isOpenConcern).length, resolved: n.filter(isResolved).length, top: topOf(cats) };
  });

  const months = lastMonthKeys(now, FEEDBACK.TREND_MONTHS), idx = Object.fromEntries(months.map((m, i) => [m, i]));
  const monthly = months.map((month) => ({ month, total: 0, positive: 0, negative: 0 }));
  list.forEach((f) => { const i = idx[monthKey(f.ts)]; if (i != null) { monthly[i].total++; monthly[i][sentimentOf(f) === 'positive' ? 'positive' : 'negative']++; } });

  const threads = new Map();
  neg.filter((f) => f.b >= 0).forEach((f) => { const k = `${f.b}|${categoryOf(f)}`; threads.set(k, [...(threads.get(k) || []), f]); });
  const repeated = [...threads.values()].filter((x) => x.length >= FEEDBACK.REPEAT_MIN)
    .map((x) => ({ bid: x[0].b, cat: categoryOf(x[0]), n: x.length, open: x.filter(isOpenConcern).length, last: Math.max(...x.map((f) => f.ts)) }))
    .sort((a, b) => b.n - a.n || b.open - a.open || b.last - a.last || a.bid - b.bid);

  const kids = new Map();
  open.filter((f) => f.b >= 0).forEach((f) => { const k = kids.get(f.b) || { bid: f.b, open: 0, safety: 0, cats: new Set(), last: 0 }; k.open++; if (isSafetyRelated(f)) k.safety++; k.cats.add(categoryOf(f)); k.last = Math.max(k.last, f.ts); kids.set(f.b, k); });
  const unresolvedBeneficiaries = [...kids.values()].map((k) => ({ ...k, cats: [...k.cats] })).sort((a, b) => (b.safety > 0) - (a.safety > 0) || b.open - a.open || b.last - a.last || a.bid - b.bid);

  const mobKeys = [...new Set([...mobilizers.map((m) => m.i), ...list.map((f) => f.mob)])].filter((i) => i != null);
  const byMobilizer = mobKeys.map((mob) => {
    const mine = list.filter((f) => f.mob === mob), n = mine.filter((f) => sentimentOf(f) === 'negative'), o = n.filter(isOpenConcern).length;
    return { mob, total: mine.length, positive: mine.length - n.length, negative: n.length, open: o, resolved: n.length - o, rate: pctOf(n.length - o, n.length) };
  }).filter((m) => m.total > 0).sort((a, b) => b.total - a.total || a.mob - b.mob);

  return {
    total, positive: pos, negative: neg.length, positivePct: pctOf(pos, total), negativePct: pctOf(neg.length, total),
    resolution: { resolved, open: open.length, concerns: neg.length, rate: pctOf(resolved, neg.length) },
    categories, topObjections: topOf(objections), byOutcome, byCommunity, monthly, repeated, unresolvedBeneficiaries, byMobilizer,
    linked: list.filter((f) => f.b >= 0).length, communityLevel: list.filter((f) => f.b < 0).length,
  };
}

/** Per-community figures for the Communities screen + the Health Index "receptiveness" factor (documented in docs/MIGRATION.md). */
export function communityFeedbackInsights(list, key, now) {
  const mine = list.filter((f) => f.c === key), neg = mine.filter((f) => sentimentOf(f) === 'negative'), open = neg.filter(isOpenConcern);
  const cats = {}; neg.forEach((f) => inc(cats, categoryOf(f)));
  const months = lastMonthKeys(now, FEEDBACK.TREND_MONTHS), trend = months.map((month) => ({ month, total: 0, negative: 0 }));
  mine.forEach((f) => { const i = months.indexOf(monthKey(f.ts)); if (i >= 0) { trend[i].total++; if (sentimentOf(f) === 'negative') trend[i].negative++; } });

  // Receptiveness: share of the last HEALTH_DAYS of feedback that is positive or resolved. An unresolved safety concern counts SAFETY_WEIGHT times in the denominator.
  const recent = mine.filter((f) => f.ts >= now - FEEDBACK.HEALTH_DAYS * DAY);
  let good = 0, weight = 0, openSafety = 0, openOther = 0;
  recent.forEach((f) => {
    const st = concernState(f), w = st === 'open' && isSafetyRelated(f) ? FEEDBACK.SAFETY_WEIGHT : 1;
    weight += w; if (st !== 'open') good++; else if (w > 1) openSafety++; else openOther++;
  });
  return {
    total: mine.length, top: topOf(cats), resolved: neg.length - open.length, unresolved: open.length, safetyOpen: open.filter(isSafetyRelated).length, trend,
    receptiveness: pctOf(good, weight), detail: { windowDays: FEEDBACK.HEALTH_DAYS, recent: recent.length, good, openSafety, openOther, weight },
  };
}

/** Positive feedback in the last HEALTH_DAYS for one child: the engagement indicator (informational, adds no risk points). */
export const engagementOf = (list, bid, now) => list.filter((f) => f.b === bid && sentimentOf(f) === 'positive' && f.ts >= now - FEEDBACK.HEALTH_DAYS * DAY).length;

// ---------- risk integration ----------
/**
 * Risk signals per beneficiary id from UNRESOLVED concerns inside the look-back window.
 *  +RISK_SAFETY_POINTS for an unresolved safety concern; +RISK_MANY_POINTS for RISK_MANY_OPEN or more unresolved concerns; total capped at RISK_CAP.
 * The cap is below the Medium threshold, so feedback alone can never make a child Medium or High: it only adds to attendance/contact evidence.
 */
export function feedbackRiskSignals(list, now) {
  const from = now - FEEDBACK.RISK_WINDOW_DAYS * DAY, mine = new Map();
  list.filter((f) => f.b >= 0 && f.ts >= from && f.ts <= now + DAY && isOpenConcern(f)).forEach((f) => mine.set(f.b, [...(mine.get(f.b) || []), f]));
  const out = new Map();
  mine.forEach((x, bid) => {
    let points = 0; const reasons = [];
    if (x.some(isSafetyRelated)) { points += FEEDBACK.RISK_SAFETY_POINTS; reasons.push('unresolved safety concern in feedback'); }
    if (x.length >= FEEDBACK.RISK_MANY_OPEN) { points += FEEDBACK.RISK_MANY_POINTS; reasons.push(`${x.length} unresolved feedback concerns in ${FEEDBACK.RISK_WINDOW_DAYS} days`); }
    points = Math.min(points, FEEDBACK.RISK_CAP);
    if (points) out.set(bid, { points, reasons });
  });
  return out;
}

/**
 * Beneficiaries with the transient `feedbackRisk` signal attached, so assessRisk() can include it. The signal is DERIVED and must never be
 * dispatched or persisted: use this only to READ risk (status, level, queues). Returns the original array when nothing changes.
 */
export function withFeedbackRisk(state, now) {
  const B = state.beneficiaries || [];
  if (!state.feedback?.length) return B;
  const sig = feedbackRiskSignals(state.feedback, now);
  return sig.size ? B.map((b) => (sig.has(b.id) ? { ...b, feedbackRisk: sig.get(b.id) } : b)) : B;
}

// ---------- follow-up rules ----------
/**
 * Explainable feedback -> follow-up rules for ONE beneficiary (open concerns only; community-level entries never create child follow-ups).
 *  safety (any age)                          -> High   'safety'
 *  transport (last RULE_WINDOW_DAYS)         -> Medium 'transport'
 *  timing raised REPEAT_MIN+ times (window)  -> Medium 'timing'
 * One rule per reason; callers skip it when an open follow-up for the same child + reason already exists.
 */
export function feedbackFollowUpRules(list, bid, now) {
  if (bid == null || bid < 0) return [];
  const from = now - FEEDBACK.RULE_WINDOW_DAYS * DAY, mine = list.filter((f) => f.b === bid && isOpenConcern(f));
  const recent = mine.filter((f) => f.ts >= from), latest = (x) => sortFeedback(x)[0];
  const out = [], safety = mine.filter(isSafetyRelated), transport = recent.filter((f) => categoryOf(f) === 'transport'), timing = recent.filter((f) => categoryOf(f) === 'timing');
  if (safety.length) out.push({ reason: 'safety', priority: 'High', why: 'unresolvedSafety', fid: latest(safety).fid, n: safety.length });
  if (transport.length) out.push({ reason: 'transport', priority: 'Medium', why: 'unresolvedTransport', fid: latest(transport).fid, n: transport.length });
  if (timing.length >= FEEDBACK.REPEAT_MIN) out.push({ reason: 'timing', priority: 'Medium', why: 'repeatedTiming', fid: latest(timing).fid, n: timing.length });
  return out;
}

/** Rule hits across all enrolled children that have NO open follow-up for that reason yet (what the screen offers as "suggested follow-ups"). */
export function feedbackFollowUpSuggestions(state, now) {
  const list = state.feedback || [], B = new Map(state.beneficiaries.map((b) => [b.id, b])), out = [];
  [...new Set(list.filter((f) => f.b >= 0 && isOpenConcern(f)).map((f) => f.b))].forEach((bid) => {
    const b = B.get(bid); if (!b || b.d) return;
    feedbackFollowUpRules(list, bid, now).forEach((r) => { if (!hasOpenFollowUp(state.followups || [], bid, r.reason)) out.push({ ...r, bid }); });
  });
  const w = { High: 0, Medium: 1, Low: 2 };
  return out.sort((a, b) => w[a.priority] - w[b.priority] || b.n - a.n || a.bid - b.bid);
}

/** Scheduling recommendations from repeated timing concerns: per community (recent cluster) and per child (repeat). */
export function schedulingRecommendations(state, now) {
  const list = state.feedback || [], out = [];
  const timingOpen = list.filter((f) => categoryOf(f) === 'timing' && isOpenConcern(f));
  Object.keys(state.communities || {}).forEach((c) => {
    const n = timingOpen.filter((f) => f.c === c && f.ts >= addDays(now, -FEEDBACK.TIMING_COMMUNITY_DAYS)).length;
    if (n >= FEEDBACK.TIMING_COMMUNITY_MIN) out.push({ scope: 'community', c, n });
  });
  const kids = new Map(); timingOpen.filter((f) => f.b >= 0 && f.ts >= now - FEEDBACK.RULE_WINDOW_DAYS * DAY).forEach((f) => kids.set(f.b, (kids.get(f.b) || 0) + 1));
  [...kids].filter(([, n]) => n >= FEEDBACK.REPEAT_MIN).sort((a, b) => b[1] - a[1] || a[0] - b[0]).forEach(([bid, n]) => out.push({ scope: 'beneficiary', bid, n }));
  return out;
}

// ---------- records: build, patch, validate ----------
const EDITABLE = ['b', 'c', 'cat', 'o', 'note', 'src', 'mob', 'ts', 'gn'];
const dayKey = (ts) => startOfDay(ts);
const normNote = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Same child (or community, for community-level feedback), category, calendar day, outcome and note = the same feedback. */
export const findDuplicateFeedback = (list, p, exceptFid = null) => {
  const key = (x) => [x.b, x.b < 0 ? x.c : '', categoryOf(x), dayKey(x.ts), x.o, normNote(x.note)].join('|'), k = key(p);
  return list.find((x) => x.fid !== exceptFid && key(x) === k);
};

/** Pure record builder; the reducer supplies the minted fid. The legacy theme `t` is written too so older readers (Communities objection themes) keep working. */
export function buildFeedbackRecord(p, state, now, fid) {
  const b = p.b >= 0 ? state.beneficiaries.find((x) => x.id === p.b) : null;
  const rec = { fid, c: b ? b.c : p.c, t: FEEDBACK.CAT_TO_THEME[p.cat], cat: p.cat, o: p.o, note: String(p.note || '').trim(), r: '', b: b ? b.id : -1, gid: b ? b.gid : null, mob: p.mob, ts: p.ts ?? now, src: p.src || 'visit' };
  if (!b && p.gn && String(p.gn).trim()) rec.gn = String(p.gn).trim();
  return rec;
}

/** Applies an edit to a stored record. Returns {record, changes:[{k, from, to}]}; `changes` is empty when nothing really changed. Voice Log records keep their source. */
export function applyFeedbackPatch(f0, patch, state) {
  const base = { ...f0, cat: categoryOf(f0), src: sourceOf(f0) }, next = { ...base };
  EDITABLE.forEach((k) => { if (k in patch && !(k === 'src' && f0.vlid)) next[k] = k === 'note' || k === 'gn' ? String(patch[k] ?? '').trim() : patch[k]; });
  const b = next.b >= 0 ? state.beneficiaries.find((x) => x.id === next.b) : null;
  if (b) { next.c = b.c; next.gid = b.gid; delete next.gn; } else { next.b = -1; next.gid = null; if (!next.gn) delete next.gn; }
  next.t = FEEDBACK.CAT_TO_THEME[next.cat] ?? f0.t;
  const changes = EDITABLE.filter((k) => (next[k] ?? '') !== (base[k] ?? '')).map((k) => ({ k, from: base[k] ?? null, to: next[k] ?? null }));
  return { record: next, changes };
}

/** Validation shared by the form and the reducer. Returns error codes (locale keys fbErr_<code>); an empty array means valid. */
export function validateFeedback(p, state, { now = Date.now(), exceptFid = null } = {}) {
  if (!p || typeof p !== 'object') return ['invalid'];
  const err = [], b = p.b >= 0 ? state.beneficiaries.find((x) => x.id === p.b) : null;
  if (!FEEDBACK.CATEGORIES.includes(p.cat)) err.push('category');
  if (!FEEDBACK.OUTCOMES.includes(p.o)) err.push('outcome');
  if (!FEEDBACK.SOURCES.includes(p.src)) err.push('source');
  if (p.b !== -1 && !b) err.push('beneficiary');
  if (!state.communities?.[b ? b.c : p.c]) err.push('community'); else if (b && p.c && p.c !== b.c) err.push('communityMismatch');
  if (!Number.isInteger(p.mob) || !state.mobilizers?.[p.mob]) err.push('mobilizer');
  if (!Number.isFinite(p.ts) || startOfDay(p.ts) > startOfDay(now)) err.push('date');
  else if (b && startOfDay(p.ts) < startOfDay(b.en)) err.push('beforeEnrolment');
  if (String(p.note || '').length > FEEDBACK.NOTE_MAX) err.push('noteLong');
  if (String(p.gn || '').length > FEEDBACK.GUARDIAN_NAME_MAX) err.push('guardianLong');
  if (p.cat === 'positive' && (p.o === 'Refused' || p.o === 'Safety concern')) err.push('outcomeMismatch');
  if (!err.length && findDuplicateFeedback(state.feedback || [], p, exceptFid)) err.push('duplicate');
  return err;
}
