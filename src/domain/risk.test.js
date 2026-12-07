import { describe, expect, it } from 'vitest';
import { assessRisk } from './risk.js';
import { attendancePct, isReEngaged } from './beneficiary.js';

const NOW = 1_800_000_000_000;
const R = (a, daysAgo = 0, note = '') => assessRisk({ a, lcd: NOW - daysAgo * 864e5, note }, NOW);
describe('risk engine (spec §9.3)', () => {
  it('3 trailing absences alone => 3 points => Medium', () => {
    const r = assessRisk({ a: [1, 1, 1, 1, 1, 0, 0, 0], lcd: NOW, note: '' }, NOW);
    expect(r.score).toBe(3); expect(r.level).toBe('Medium'); expect(r.reasons[0]).toMatch(/3 consecutive/);
  });
  it('absences + stale contact => High', () => {
    expect(assessRisk({ a: [1, 1, 0, 0, 0, 0, 0, 0], lcd: NOW - 12 * 864e5 }, NOW).level).toBe('High');
  });
  it('exactly 2 consecutive absences => +2 (Low on its own)', () => { const r = R([1, 1, 1, 1, 1, 1, 0, 0]); expect(r.score).toBe(2); expect(r.level).toBe('Low'); });
  it('attendance below 50% => +2; exactly 50% does not count', () => {
    expect(R([1, 0, 1, 0, 0, 1, 0, 0]).reasons.join()).toMatch(/attendance 38%/);
    expect(R([1, 0, 1, 0, 1, 0, 1, 0]).score).toBe(0);
  });
  it('no contact: 9 days no, 10 days +2', () => { expect(R([1, 1, 1, 1], 9).score).toBe(0); expect(R([1, 1, 1, 1], 10).score).toBe(2); });
  it('engagement notes add 1 only for the listed topics', () => {
    expect(R([1, 1, 1, 1], 0, 'Mother raised a safety concern').score).toBe(1);
    expect(R([1, 1, 1, 1], 0, 'Loves cricket').score).toBe(0);
  });
  it('thresholds: 5 => High, 4 => Medium, 3 => Medium, 2 => Low', () => {
    expect(R([1, 1, 1, 1, 1, 0, 0, 0], 10).score).toBe(5); expect(R([1, 1, 1, 1, 1, 0, 0, 0], 10).level).toBe('High');
    expect(R([1, 1, 0, 0, 0, 1, 0, 0]).score).toBe(4); expect(R([1, 1, 0, 0, 0, 1, 0, 0]).level).toBe('Medium'); // 2 trailing absences (+2) and 38% attendance (+2)
    expect(R([1, 1, 1, 1, 1, 1, 0, 0]).level).toBe('Low'); // 2 points only
  });
  it('a new beneficiary with no sessions is not flagged for attendance', () => { const r = R([], 1); expect(r.score).toBe(0); expect(attendancePct({ a: [] })).toBe(100); });
  it('always explains itself', () => { const r = R([0, 0, 0, 0], 11, 'exam'); expect(r.reasons.length).toBe(4); });
});
describe('attendance helpers', () => {
  it('attendancePct rounds', () => { expect(attendancePct({ a: [1, 0, 1] })).toBe(67); });
  it('re-engaged = recent run of presents after a run of >=3 absences', () => {
    expect(isReEngaged({ a: [1, 0, 0, 0, 1, 1] })).toBe(true);
    expect(isReEngaged({ a: [1, 1, 1, 1, 1, 1] })).toBe(false);
  });
});
