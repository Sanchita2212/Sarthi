import { describe, expect, it } from 'vitest';
import { generateDataset } from './synthetic.js';
import { generateFeedbackHistory, HISTORY } from './feedbackHistory.js';
import { FEEDBACK } from '../config/constants.js';
import { categoryOf, isOpenConcern, isResolved } from '../domain/feedback.js';

const NOW = new Date(2026, 10, 14, 12).getTime(), ds = generateDataset(NOW), h = generateFeedbackHistory(ds, NOW);
const B = new Map(ds.beneficiaries.map((b) => [b.id, b]));
describe('synthetic feedback history', () => {
  it('is deterministic, does not touch the original 250 records or the 300 beneficiaries, and continues the id sequence', () => {
    expect(JSON.stringify(generateFeedbackHistory(ds, NOW))).toBe(JSON.stringify(h)); expect(JSON.stringify(generateFeedbackHistory(ds, NOW, 1))).not.toBe(JSON.stringify(h));
    expect(ds.feedback).toHaveLength(250); expect(ds.beneficiaries).toHaveLength(300); expect(h.length).toBeGreaterThanOrEqual(HISTORY.RANDOM); expect(h[0].fid).toBe('FB-0251');
    expect(new Set([...ds.feedback, ...h].map((f) => f.fid)).size).toBe(250 + h.length);
  });
  it('every record references a real beneficiary, community and mobilizer; dated after enrolment and not in the future', () => {
    h.forEach((f) => {
      expect(ds.communities[f.c]).toBeDefined(); expect(ds.mobilizers[f.mob]).toBeDefined(); expect(f.ts).toBeLessThanOrEqual(NOW);
      if (f.b >= 0) { expect(B.get(f.b).c).toBe(f.c); expect(f.gid).toBe(B.get(f.b).gid); expect(f.ts).toBeGreaterThanOrEqual(B.get(f.b).en); } else expect(f.gid).toBeNull();
    });
  });
  it('covers every category, every outcome and every manual source; stores cat and the legacy theme together', () => {
    const all = [...ds.feedback, ...h];
    expect(new Set(all.map(categoryOf))).toEqual(new Set(FEEDBACK.CATEGORIES)); expect(new Set(all.map((f) => f.o))).toEqual(new Set(FEEDBACK.OUTCOMES));
    expect(new Set(h.map((f) => f.src))).toEqual(new Set(FEEDBACK.MANUAL_SOURCES)); h.forEach((f) => { expect(FEEDBACK.CATEGORIES).toContain(f.cat); expect(f.t).toBe(FEEDBACK.CAT_TO_THEME[f.cat]); });
  });
  it('has both resolved and unresolved concerns, and children with repeated concerns', () => {
    expect(h.filter(isResolved).length).toBeGreaterThan(10); expect(h.filter(isOpenConcern).length).toBeGreaterThan(30);
    const k = {}; h.filter((f) => f.b >= 0).forEach((f) => { const key = `${f.b}|${f.cat}`; k[key] = (k[key] || 0) + 1; }); expect(Object.values(k).filter((n) => n >= 2).length).toBeGreaterThanOrEqual(10);
  });
});
