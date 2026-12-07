import { describe, expect, it } from 'vitest';
import { communityAvgAttendance, communityProfile, coveragePct, healthIndex, lastMonths, objectionThemes } from '../domain/community.js';
import { summarize } from '../domain/dashboard.js';
import { buildInitialState } from './initialState.js';

const NOW = new Date(2026, 10, 14, 12).getTime();
const state = buildInitialState(NOW), keys = Object.keys(state.communities);
const prof = Object.fromEntries(keys.map((k) => [k, communityProfile(state, k, NOW)]));

describe('community calculations', () => {
  it('average attendance and coverage use only that community and stay within 0-100', () => {
    const B = [{ id: 1, c: 'm', a: [1, 1, 0, 0], d: 0 }, { id: 2, c: 'm', a: [1, 1, 1, 1], d: 0 }, { id: 3, c: 'b', a: [0, 0], d: 0 }];
    expect(communityAvgAttendance(B, 'm')).toBe(75); expect(communityAvgAttendance(B, 'x')).toBe(0);
    expect(coveragePct(B, [{ bid: 1, ts: NOW - 2 * 864e5 }, { bid: 2, ts: NOW - 30 * 864e5 }, { bid: 3, ts: NOW }], 'm', NOW)).toBe(50);
  });
  it('objection themes exclude Interested outcomes', () => {
    expect(objectionThemes([{ c: 'm', t: 'Safety', o: 'Refused' }, { c: 'm', t: 'Safety', o: 'Interested' }, { c: 'b', t: 'Timing', o: 'Refused' }], 'm')).toEqual({ Safety: 1 });
  });
  it('lastMonths returns consecutive months ending now, oldest first', () => { expect(lastMonths(NOW, 3)).toEqual(['2026-09', '2026-10', '2026-11']); expect(lastMonths(new Date(2026, 0, 15).getTime(), 2)).toEqual(['2025-12', '2026-01']); });
});

describe('community profiles derive from the same records as the dashboard', () => {
  it('community totals add up to the dashboard totals (enrolled, active, at risk, dropped)', () => {
    const s = summarize(state, NOW), P = Object.values(prof), sum = (f) => P.reduce((a, p) => a + p[f], 0);
    expect(sum('total')).toBe(s.total); expect(sum('active')).toBe(s.active); expect(sum('atRisk')).toBe(s.atRisk); expect(sum('dropped')).toBe(s.dropped);
  });
  it('Active + At risk + Dropped = Enrolled inside every community', () => { Object.values(prof).forEach((p) => { expect(p.consistent).toBe(true); expect(p.total).toBe(75); }); });
  it('enrolment trend, feedback distribution, mobilizers and pockets add up', () => {
    Object.entries(prof).forEach(([k, p]) => {
      expect(p.enrollmentTrend).toHaveLength(6); expect(p.enrollmentTrend.reduce((a, x) => a + x.count, 0)).toBeLessThanOrEqual(p.total);
      expect(Object.values(p.feedback.outcomes).reduce((a, x) => a + x, 0)).toBe(p.feedback.total); expect(p.feedback.total).toBe(state.feedback.filter((f) => f.c === k).length);
      expect(p.mobilizers).toHaveLength(3); expect(p.mobilizers.reduce((a, m) => a + m.youth, 0)).toBe(p.total); expect(p.pockets.reduce((a, x) => a + x.n, 0)).toBe(p.total);
    });
  });
  it('a newly registered youth shows up in the community and its trend (cross-screen consistency)', () => {
    const s2 = { ...state, beneficiaries: [...state.beneficiaries, { ...state.beneficiaries[16], id: 999, n: 'Extra', c: 's', en: NOW - 864e5 }] };
    const before = prof.s, after = communityProfile(s2, 's', NOW);
    expect(after.total).toBe(before.total + 1); expect(after.enrollmentTrend.at(-1).count).toBe(before.enrollmentTrend.at(-1).count + 1);
  });
});

describe('Community Health Index', () => {
  const full = { attendance: 100, retention: 100, lowRisk: 100, coverage: 100, receptiveness: 100 };
  it('is exactly 100 / 0 at the extremes and explains every factor', () => {
    expect(healthIndex(full).score).toBe(100); expect(healthIndex({ attendance: 0, retention: 0, lowRisk: 0, coverage: 0, receptiveness: 0 }).score).toBe(0);
    const h = healthIndex({ ...full, attendance: 50 }); expect(h.factors).toHaveLength(5); expect(h.score).toBe(85); expect(h.factors.find((f) => f.key === 'attendance').points).toBe(15);
  });
  it('weights sum to 1 and a worse factor never raises the score', () => {
    expect(healthIndex(full).factors.reduce((a, f) => a + f.weight, 0)).toBeCloseTo(1);
    expect(healthIndex({ ...full, coverage: 40 }).score).toBeLessThan(healthIndex(full).score);
  });
  it('seeded communities get bounded scores and bands from measured factors', () => {
    Object.values(prof).forEach((p) => { expect(p.health.score).toBeGreaterThanOrEqual(0); expect(p.health.score).toBeLessThanOrEqual(100); expect(['good', 'fair', 'poor']).toContain(p.health.band); });
  });
});
