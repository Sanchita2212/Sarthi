import { describe, expect, it } from 'vitest';
import { diffSnapshot, recommendedActions, riskTrend, snapshotOf } from './riskHistory.js';

const NOW = 1_800_000_000_000;
const b = (a, note = '') => ({ id: 7, a, lcd: NOW, note });
describe('risk snapshots', () => {
  it('captures score, level and reasons at a point in time', () => { const s = snapshotOf(b([1, 1, 1, 1, 1, 0, 0, 0]), NOW, 'attendance'); expect(s).toMatchObject({ bid: 7, score: 3, level: 'Medium', cause: 'attendance' }); expect(s.reasons[0]).toMatch(/3 consecutive/); });
  it('diffSnapshot returns null when nothing changed, else previous vs current', () => {
    const base = snapshotOf(b([1, 1, 1, 1]), NOW);
    expect(diffSnapshot(base, b([1, 1, 1, 1]), NOW + 1, 'x')).toBeNull();
    const d = diffSnapshot(base, b([1, 1, 1, 1, 0, 0, 0]), NOW + 1, 'attendance');
    expect(d.prev).toMatchObject({ score: 0, level: 'Low' }); expect(d.score).toBe(3);
  });
  it('trend from the last two snapshots', () => {
    const s = (score, bid = 7) => ({ bid, score });
    expect(riskTrend([s(0)], 7)).toBe('New'); expect(riskTrend([s(0), s(3)], 7)).toBe('Worsening');
    expect(riskTrend([s(5), s(2)], 7)).toBe('Improving'); expect(riskTrend([s(2), s(2)], 7)).toBe('Stable');
  });
  it('maps reasons to recommended actions without duplicates', () => {
    expect(recommendedActions(['3 consecutive absences', 'no contact in 12 days', 'notes mention “safety”'])).toEqual(['actCall', 'actDaytime']);
  });
});
