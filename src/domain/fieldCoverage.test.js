import { describe, expect, it } from 'vitest';
import { communityCoverage, filterFieldVisits, filterMobilizers, findDuplicateVisit, followUpDistribution, mobilizerProfile, validateMobilizerAssignment } from './fieldCoverage.js';

const NOW = new Date(2026, 10, 14, 12).getTime();

describe('field coverage and team domain', () => {
  const state = {
    communities: { m: { n: 'Mandala' }, b: { n: 'Baiganwadi' } },
    mobilizers: [{ i: 0, n: 'Priya Verma', c: 'm' }, { i: 1, n: 'Rahul Pawar', c: 'b' }],
    mobilizerAssignments: [
      { id: 'MA-0001', mob: 0, community: 'm', endedAt: null },
      { id: 'MA-0002', mob: 1, community: 'b', endedAt: null },
    ],
    beneficiaries: [
      { id: 0, n: 'Asha', c: 'm', mob: 0, lcd: NOW - 864e5 },
      { id: 1, n: 'Nina', c: 'b', mob: 1, lcd: NOW - 40 * 864e5 },
    ],
    visits: [
      { vid: 'V-1', bid: 0, mob: 0, ts: NOW - 864e5, type: 'home', res: 'Met guardian', note: 'Visit' },
      { vid: 'V-2', bid: 1, mob: 1, ts: NOW - 40 * 864e5, type: 'phone', res: 'Phone answered', note: 'Call' },
    ],
    followups: [
      { id: 'FU-1', bid: 0, mob: 0, priority: 'High', due: NOW - 864e5, state: 'open', hist: [] },
      { id: 'FU-2', bid: 1, mob: 1, priority: 'Low', due: NOW - 2 * 864e5, state: 'completed', completed: NOW - 864e5, hist: [] },
    ],
    feedback: [],
  };

  it('keeps assigned and visit coverage distinct and derives visits from the selected date range', () => {
    const range = { from: NOW - 3 * 864e5, to: NOW, community: 'm' };
    const result = communityCoverage(state, range, NOW);
    expect(result.totalCommunities).toBe(1);
    expect(result.assignedCoverage).toBe(100);
    expect(result.visitCoverage).toBeGreaterThanOrEqual(0);
    expect(result.totalVisits).toBe(filterFieldVisits(state, range).length);
  });

  it('filters mobilizers by assignment and workload and summarizes their linked records', () => {
    const profile = mobilizerProfile(state, 0, NOW);
    expect(profile.communityIds).toContain('m');
    expect(profile.totalVisits).toBe(state.visits.filter((v) => v.mob === 0).length);
    expect(profile.assignedBeneficiaries).toBe(state.beneficiaries.filter((b) => b.mob === 0).length);
    expect(filterMobilizers(state, { community: 'm' }, NOW).length).toBeGreaterThan(0);
  });

  it('validates assignment references and detects same-type repeats and cross-mobilizer visits within seven days', () => {
    expect(validateMobilizerAssignment(state, 0, 'm')).toBeNull();
    expect(validateMobilizerAssignment(state, 999, 'm')).toBe('invalid_mobilizer');
    const existing = { vid: 'V-1', bid: 1, mob: 0, ts: NOW, type: 'home' };
    expect(findDuplicateVisit([existing], { bid: 1, mob: 0, ts: NOW + 60_000, type: 'home' })).toBe(existing);
    expect(findDuplicateVisit([existing], { bid: 1, mob: 0, ts: NOW + 60_000, type: 'phone' })).toBeNull();
    expect(findDuplicateVisit([existing], { bid: 1, mob: 0, ts: NOW + 864e5, type: 'home' })).toBeNull();
    expect(findDuplicateVisit([existing], { bid: 1, mob: 1, ts: NOW + 6 * 864e5, type: 'phone' })).toBe(existing);
    expect(findDuplicateVisit([existing], { bid: 1, mob: 1, ts: NOW + 8 * 864e5, type: 'phone' })).toBeNull();
  });

  it('returns follow-up workload distribution from existing follow-up records', () => {
    const distribution = followUpDistribution(state, NOW);
    expect(Object.values(distribution.byPriority).reduce((a, b) => a + b, 0)).toBe(state.followups.filter((f) => f.state === 'open').length);
    expect(distribution.overdue.every((f) => f.state === 'open')).toBe(true);
  });
});
