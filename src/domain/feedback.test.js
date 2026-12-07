import { describe, expect, it } from 'vitest';
import { applyFeedbackPatch, categoryFromTheme, categoryOf, communityFeedbackInsights, concernState, feedbackAnalytics, feedbackFollowUpRules, feedbackFollowUpSuggestions, feedbackRiskSignals, filterFeedback, schedulingRecommendations, sentimentOf, validateFeedback, withFeedbackRisk } from './feedback.js';
import { assessRisk } from './risk.js';
import { healthIndex } from './community.js';
import { DAY } from '../config/constants.js';

const NOW = new Date(2026, 10, 14, 12).getTime(), ago = (n) => NOW - n * DAY;
let n = 0;
const F = (o = {}) => ({ fid: `FB-${++n}`, c: 'm', t: 'Safety', cat: 'safety', o: 'Undecided', note: `n${n}`, r: '', b: -1, gid: null, mob: 0, ts: ago(3), src: 'visit', ...o });
const STATE = { beneficiaries: [{ id: 0, n: 'Asha', c: 'm', gid: 'G-0001', en: ago(100), mob: 0, a: [1, 1, 1, 1], lcd: NOW }, { id: 1, n: 'Bilal', c: 'b', gid: 'G-0002', en: ago(100), mob: 1, a: [1, 1, 1, 1], lcd: NOW }],
  communities: { m: { n: 'Mandala' }, b: { n: 'Baiganwadi' } }, mobilizers: [{ i: 0, c: 'm', n: 'Mob0' }, { i: 1, c: 'b', n: 'Mob1' }], feedback: [], followups: [] };

describe('classification', () => {
  it('maps Phase 1-6 themes to categories, splitting cost from transport by the note', () => {
    expect(categoryOf({ t: 'Distrust' })).toBe('family'); expect(categoryOf({ t: 'Exam / school' })).toBe('education'); expect(categoryOf({ t: 'Mystery' })).toBe('other');
    expect(categoryFromTheme('Cost / transport', 'No bus fare for the session')).toBe('transport'); expect(categoryFromTheme('Cost / transport', 'Cannot afford the fees')).toBe('financial');
    expect(categoryOf({ t: 'Safety', cat: 'accessibility' })).toBe('accessibility'); // an explicit category wins
  });
  it('sentiment and concern state are derived from category + outcome', () => {
    expect(sentimentOf(F({ cat: 'positive', o: 'Interested' }))).toBe('positive'); expect(sentimentOf(F({ cat: 'timing', o: 'Interested' }))).toBe('positive');
    expect(concernState(F({ cat: 'timing', o: 'Refused' }))).toBe('open'); expect(concernState(F({ cat: 'timing', o: 'Resolved' }))).toBe('resolved'); expect(concernState(F({ cat: 'timing', o: 'Re-engaged' }))).toBe('resolved');
  });
});

describe('filters', () => {
  const L = [F({ ts: ago(1), c: 'm', cat: 'safety', mob: 0 }), F({ ts: ago(10), c: 'b', cat: 'timing', o: 'Refused', mob: 1 }), F({ ts: ago(30), c: 'm', cat: 'positive', o: 'Interested', mob: 1 })];
  it('filters by community, category, outcome and mobilizer', () => {
    expect(filterFeedback(L, { c: 'm' })).toHaveLength(2); expect(filterFeedback(L, { cat: 'timing' })).toHaveLength(1); expect(filterFeedback(L, { o: 'Interested' })).toHaveLength(1); expect(filterFeedback(L, { mob: '1' })).toHaveLength(2);
  });
  it('date range is inclusive of both end days, whatever the time of day', () => {
    expect(filterFeedback(L, { from: ago(10), to: ago(1) })).toHaveLength(2);
    expect(filterFeedback(L, { from: ago(10) + 3 * 36e5, to: ago(10) - 3 * 36e5 })).toHaveLength(1); // same calendar day
    expect(filterFeedback(L, { from: ago(9), to: ago(2) })).toHaveLength(0); expect(filterFeedback(L, { to: ago(11) })).toHaveLength(1);
  });
  it('combines filters and searches child names and notes', () => {
    expect(filterFeedback(L, { c: 'm', cat: 'positive' })).toHaveLength(1);
    const withKid = [F({ b: 0, note: 'late bus' }), F({ b: 1 })];
    expect(filterFeedback(withKid, { q: 'asha' }, { beneficiaries: STATE.beneficiaries })).toHaveLength(1); expect(filterFeedback(withKid, { q: 'late bus' })).toHaveLength(1);
  });
});

describe('analytics', () => {
  const L = [
    F({ cat: 'safety', o: 'Safety concern', c: 'm', b: 0, mob: 0, ts: ago(1) }), F({ cat: 'safety', o: 'Resolved', c: 'm', b: 0, mob: 0, ts: ago(20) }),
    F({ cat: 'timing', o: 'Refused', c: 'b', b: 1, mob: 1, ts: ago(2) }), F({ cat: 'timing', o: 'Undecided', c: 'b', b: 1, mob: 1, ts: ago(25) }),
    F({ cat: 'positive', o: 'Interested', c: 'm', mob: 0, ts: ago(50) }), F({ cat: 'transport', o: 'Interested', c: 'b', mob: 1, ts: ago(50) }),
  ];
  const a = feedbackAnalytics(L, STATE, NOW);
  it('counts add up: categories, communities, mobilizers and sentiment all sum to the total', () => {
    expect(a.total).toBe(6); expect(a.categories.reduce((s, x) => s + x.n, 0)).toBe(6); expect(a.byCommunity.reduce((s, x) => s + x.total, 0)).toBe(6);
    expect(a.byMobilizer.reduce((s, x) => s + x.total, 0)).toBe(6); expect(a.positive + a.negative).toBe(6); expect(Object.values(a.byOutcome).reduce((s, x) => s + x, 0)).toBe(6);
  });
  it('most frequent objections count concerns only (positive and Interested excluded), sorted', () => {
    expect(a.topObjections).toEqual([{ cat: 'safety', n: 2 }, { cat: 'timing', n: 2 }]);
  });
  it('community-wise objections', () => {
    const b = a.byCommunity.find((c) => c.c === 'b'); expect(b).toMatchObject({ total: 3, negative: 2, open: 2 }); expect(b.top).toEqual([{ cat: 'timing', n: 2 }]);
  });
  it('resolution rate = resolved / concerns; unresolved children; repeated concerns; mobilizers', () => {
    expect(a.resolution).toEqual({ resolved: 1, open: 3, concerns: 4, rate: 25 });
    expect(a.unresolvedBeneficiaries.map((k) => [k.bid, k.open, k.safety])).toEqual([[0, 1, 1], [1, 2, 0]]);
    expect(a.repeated.map((r) => [r.bid, r.cat, r.n, r.open])).toEqual([[1, 'timing', 2, 2], [0, 'safety', 2, 1]]); // equal counts: the thread with more unresolved entries first
    expect(a.byMobilizer.find((m) => m.mob === 1)).toMatchObject({ total: 3, negative: 2, open: 2, rate: 0 });
  });
  it('monthly trend covers 6 calendar months and buckets by record date', () => {
    expect(a.monthly.map((m) => m.month)).toEqual(['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
    expect(a.monthly.reduce((s, m) => s + m.total, 0)).toBe(6); expect(a.monthly.at(-1)).toMatchObject({ total: 2, negative: 2 }); // 1 and 2 days ago
  });
  it('an empty list gives zeros, not NaN', () => { const e = feedbackAnalytics([], STATE, NOW); expect(e.total).toBe(0); expect(e.resolution.rate).toBe(0); expect(e.positivePct).toBe(0); });
});

describe('risk signals (explainable, capped)', () => {
  it('an unresolved safety concern adds 1; three unresolved concerns add 1 more; capped at 2', () => {
    expect(feedbackRiskSignals([F({ b: 0 })], NOW).get(0)).toEqual({ points: 1, reasons: ['unresolved safety concern in feedback'] });
    const three = [F({ b: 0, cat: 'timing' }), F({ b: 0, cat: 'transport' }), F({ b: 0, cat: 'family' })]; expect(feedbackRiskSignals(three, NOW).get(0).points).toBe(1);
    const all = [...three, F({ b: 0 })]; expect(feedbackRiskSignals(all, NOW).get(0).points).toBe(2); expect(feedbackRiskSignals([...all, F({ b: 0 }), F({ b: 0 })], NOW).get(0).points).toBe(2);
  });
  it('resolved, positive, old, community-level and single non-safety concerns add nothing', () => {
    const L = [F({ b: 0, o: 'Resolved' }), F({ b: 0, cat: 'positive', o: 'Interested' }), F({ b: 0, ts: ago(60) }), F({ b: -1 }), F({ b: 1, cat: 'timing' })];
    expect(feedbackRiskSignals(L, NOW).size).toBe(0);
  });
  it('negative feedback alone never makes a child Medium or High', () => {
    const state = { ...STATE, feedback: Array.from({ length: 6 }, () => F({ b: 0 })) }, b = withFeedbackRisk(state, NOW).find((x) => x.id === 0), r = assessRisk(b, NOW);
    expect(r.score).toBe(2); expect(r.level).toBe('Low'); expect(r.reasons).toHaveLength(2);
  });
  it('it adds to other evidence: 2 absences (+2) plus an unresolved safety concern (+1) = Medium, with the reason listed', () => {
    const state = { ...STATE, beneficiaries: [{ ...STATE.beneficiaries[0], a: [1, 1, 1, 1, 1, 1, 0, 0] }], feedback: [F({ b: 0 })] };
    const plain = assessRisk(state.beneficiaries[0], NOW), r = assessRisk(withFeedbackRisk(state, NOW)[0], NOW);
    expect(plain.level).toBe('Low'); expect(r.level).toBe('Medium'); expect(r.reasons.join()).toMatch(/unresolved safety concern in feedback/);
  });
  it('returns the same array when there is nothing to attach', () => { expect(withFeedbackRisk(STATE, NOW)).toBe(STATE.beneficiaries); });
});

describe('follow-up rules and recommendations', () => {
  it('unresolved safety => High safety follow-up; transport => Medium; timing only when repeated', () => {
    expect(feedbackFollowUpRules([F({ b: 0 })], 0, NOW)).toMatchObject([{ reason: 'safety', priority: 'High' }]);
    expect(feedbackFollowUpRules([F({ b: 0, cat: 'transport' })], 0, NOW)).toMatchObject([{ reason: 'transport', priority: 'Medium' }]);
    expect(feedbackFollowUpRules([F({ b: 0, cat: 'timing' })], 0, NOW)).toEqual([]);
    expect(feedbackFollowUpRules([F({ b: 0, cat: 'timing' }), F({ b: 0, cat: 'timing', ts: ago(9) })], 0, NOW)).toMatchObject([{ reason: 'timing', n: 2 }]);
  });
  it('no rule for resolved, positive, family or community-level feedback', () => {
    expect(feedbackFollowUpRules([F({ b: 0, o: 'Resolved' }), F({ b: 0, cat: 'positive', o: 'Interested' }), F({ b: 0, cat: 'family' })], 0, NOW)).toEqual([]);
    expect(feedbackFollowUpRules([F({ b: -1 })], -1, NOW)).toEqual([]);
  });
  it('suggestions skip children that already have an open follow-up for that reason', () => {
    const fu = { id: 'FU-1', bid: 0, reason: 'safety', state: 'open' }, base = { ...STATE, feedback: [F({ b: 0 }), F({ b: 1, cat: 'transport', c: 'b' })] };
    expect(feedbackFollowUpSuggestions(base, NOW).map((s) => [s.bid, s.reason])).toEqual([[0, 'safety'], [1, 'transport']]);
    expect(feedbackFollowUpSuggestions({ ...base, followups: [fu] }, NOW).map((s) => s.reason)).toEqual(['transport']);
    expect(feedbackFollowUpSuggestions({ ...base, followups: [{ ...fu, state: 'completed' }] }, NOW)).toHaveLength(2); // a completed one does not count
  });
  it('repeated timing concerns give scheduling recommendations (community cluster and child repeat)', () => {
    const L = [F({ cat: 'timing', c: 'b', ts: ago(2) }), F({ cat: 'timing', c: 'b', ts: ago(5) }), F({ cat: 'timing', c: 'b', ts: ago(9) }), F({ cat: 'timing', c: 'm', b: 0, ts: ago(4) }), F({ cat: 'timing', c: 'm', b: 0, ts: ago(8) })];
    expect(schedulingRecommendations({ ...STATE, feedback: L }, NOW)).toEqual([{ scope: 'community', c: 'b', n: 3 }, { scope: 'beneficiary', bid: 0, n: 2 }]);
  });
});

describe('community insights and Health Index', () => {
  const mk = (extra) => communityFeedbackInsights([F({ cat: 'positive', o: 'Interested' }), F({ cat: 'timing', o: 'Resolved' }), F({ cat: 'timing', o: 'Refused' }), ...extra], 'm', NOW);
  it('counts resolved / unresolved concerns, top objections and safety', () => {
    const i = mk([F({ cat: 'safety', o: 'Safety concern' })]); expect(i).toMatchObject({ total: 4, resolved: 1, unresolved: 2, safetyOpen: 1 }); expect(i.top[0]).toEqual({ cat: 'timing', n: 2 });
  });
  it('receptiveness is positive-or-resolved share; an unresolved safety concern counts double and lowers it', () => {
    expect(mk([]).receptiveness).toBe(67); // 2 good of 3
    const withSafety = mk([F({ cat: 'safety', o: 'Undecided' })]); expect(withSafety.receptiveness).toBe(40); // 2 good of (3 entries + 1 extra for the safety weight) = 2/5
    expect(withSafety.detail).toMatchObject({ openSafety: 1, weight: 5 });
    const h = (v) => healthIndex({ attendance: 80, retention: 90, lowRisk: 80, coverage: 60, receptiveness: v }).score; expect(h(40)).toBeLessThan(h(67));
  });
  it('old feedback outside the window does not count against receptiveness', () => { expect(communityFeedbackInsights([F({ ts: ago(200) })], 'm', NOW).receptiveness).toBe(0); expect(communityFeedbackInsights([F({ ts: ago(200) })], 'm', NOW).detail.recent).toBe(0); });
});

describe('validation and patching', () => {
  const ok = { b: 0, c: 'm', cat: 'timing', o: 'Undecided', note: 'x', src: 'visit', mob: 0, ts: ago(1), gn: '' };
  it('accepts a valid record and returns codes for each problem', () => {
    expect(validateFeedback(ok, STATE, { now: NOW })).toEqual([]);
    expect(validateFeedback({ ...ok, cat: 'x', o: 'y', src: 'z' }, STATE, { now: NOW })).toEqual(expect.arrayContaining(['category', 'outcome', 'source']));
    expect(validateFeedback({ ...ok, b: 99 }, STATE, { now: NOW })).toContain('beneficiary'); expect(validateFeedback({ ...ok, c: 'b' }, STATE, { now: NOW })).toContain('communityMismatch');
    expect(validateFeedback({ ...ok, mob: 9 }, STATE, { now: NOW })).toContain('mobilizer'); expect(validateFeedback({ ...ok, ts: NOW + 3 * DAY }, STATE, { now: NOW })).toContain('date');
    expect(validateFeedback({ ...ok, ts: ago(200) }, STATE, { now: NOW })).toContain('beforeEnrolment'); expect(validateFeedback({ ...ok, note: 'x'.repeat(301) }, STATE, { now: NOW })).toContain('noteLong');
    expect(validateFeedback({ ...ok, cat: 'positive', o: 'Refused' }, STATE, { now: NOW })).toContain('outcomeMismatch'); expect(validateFeedback(null, STATE)).toEqual(['invalid']);
  });
  it('flags a duplicate (same child, category, day, outcome, note) but not the record being edited', () => {
    const s = { ...STATE, feedback: [F({ ...ok, fid: 'FB-X', t: 'Timing' })] };
    expect(validateFeedback({ ...ok, ts: ago(1) + 2 * 36e5, note: ' X ' }, s, { now: NOW })).toContain('duplicate'); expect(validateFeedback(ok, s, { now: NOW, exceptFid: 'FB-X' })).toEqual([]);
    expect(validateFeedback({ ...ok, o: 'Refused' }, s, { now: NOW })).toEqual([]);
  });
  it('applyFeedbackPatch reports real changes only, re-derives community from the child and keeps Voice Log source', () => {
    const f0 = F({ b: 0, c: 'm', cat: 'timing', t: 'Timing', note: 'a', vlid: 'VL-0001', src: 'voice_log' });
    expect(applyFeedbackPatch(f0, { note: 'a' }, STATE).changes).toEqual([]);
    const r = applyFeedbackPatch(f0, { o: 'Resolved', src: 'phone', b: 1 }, STATE); expect(r.changes.map((c) => c.k).sort()).toEqual(['b', 'c', 'o']);
    expect(r.record).toMatchObject({ b: 1, c: 'b', gid: 'G-0002', src: 'voice_log', t: 'Timing' });
  });
});
