import { describe, expect, it } from 'vitest';
import { defaultDue, findOpenDuplicate, followUpCounts, followUpQueue, followUpRank, followUpStatus, suggestedFollowUps } from './followup.js';
import { addDays } from './dates.js';

const NOW = new Date(2026, 10, 14, 12).getTime();
const day = (n) => addDays(NOW, n);
const fu = (o) => ({ id: 'FU-1', bid: 1, reason: 'absences', priority: 'Medium', mob: 0, due: day(0), state: 'open', hist: [{ action: 'created' }], ...o });
const ben = (id, a, lastDays = 0, extra = {}) => ({ id, n: 'B' + id, c: 'm', d: 0, a, lcd: NOW - lastDays * 864e5, note: '', ...extra });

describe('follow-up status (derived, never stored)', () => {
  it('Pending / Due today / Overdue / Completed', () => {
    expect(followUpStatus(fu({ due: day(2) }), NOW)).toBe('Pending');
    expect(followUpStatus(fu({ due: day(0) }), NOW)).toBe('Due today');
    expect(followUpStatus(fu({ due: day(-1) }), NOW)).toBe('Overdue');
    expect(followUpStatus(fu({ state: 'completed', due: day(-5) }), NOW)).toBe('Completed');
  });
  it('Rescheduled when moved to a future date; overdue still wins if the new date has passed', () => {
    const hist = [{ action: 'created' }, { action: 'rescheduled' }];
    expect(followUpStatus(fu({ due: day(3), hist }), NOW)).toBe('Rescheduled');
    expect(followUpStatus(fu({ due: day(-1), hist }), NOW)).toBe('Overdue');
  });
  it('the same record changes status as time moves (not stored)', () => {
    const f = fu({ due: day(1) });
    expect(followUpStatus(f, NOW)).toBe('Pending'); expect(followUpStatus(f, day(1))).toBe('Due today'); expect(followUpStatus(f, day(2))).toBe('Overdue');
  });
});

describe('duplicate prevention and priority', () => {
  it('finds an unresolved follow-up for the same beneficiary + reason only', () => {
    const list = [fu({ id: 'A' }), fu({ id: 'B', bid: 2 }), fu({ id: 'C', reason: 'safety', state: 'completed' })];
    expect(findOpenDuplicate(list, 1, 'absences')?.id).toBe('A');
    expect(findOpenDuplicate(list, 1, 'safety')).toBeUndefined(); // completed does not block a new one
    expect(findOpenDuplicate(list, 1, 'absences', 'A')).toBeUndefined();
  });
  it('rank: high-risk child outranks low-risk child at equal priority and due date', () => {
    const high = ben(1, [1, 1, 1, 1, 1, 0, 0, 0], 12), low = ben(2, [1, 1, 1, 1, 1, 1, 1, 1], 0);
    expect(followUpRank(fu({ bid: 1 }), high, NOW).score).toBeGreaterThan(followUpRank(fu({ bid: 2 }), low, NOW).score);
  });
  it('rank: overdue beats due today beats pending; safety adds weight; explainable parts', () => {
    const b = ben(1, [1, 1, 1, 1]);
    const o = followUpRank(fu({ due: day(-3) }), b, NOW), t = followUpRank(fu({ due: day(0) }), b, NOW), p = followUpRank(fu({ due: day(4) }), b, NOW);
    expect(o.score).toBeGreaterThan(t.score); expect(t.score).toBeGreaterThan(p.score);
    expect(followUpRank(fu({ reason: 'safety', due: day(4) }), b, NOW).score).toBeGreaterThan(p.score);
    expect(o.parts.map((x) => x.label)).toContain('overdue');
  });
  it('rank: overdue bonus is capped', () => { const b = ben(1, [1, 1]); expect(followUpRank(fu({ due: day(-14) }), b, NOW).score).toBe(followUpRank(fu({ due: day(-90) }), b, NOW).score); });
});

describe('queue', () => {
  const state = { beneficiaries: [ben(1, [1, 1, 1, 1, 1, 0, 0, 0], 12), ben(2, [1, 1, 1, 1, 1, 1, 1, 1]), ben(3, [1, 1, 1, 1], 0, { c: 'b' })], followups: [
    fu({ id: 'FU-1', bid: 2, priority: 'Low', due: day(-1) }), fu({ id: 'FU-2', bid: 1, priority: 'Medium', due: day(0), mob: 1 }),
    fu({ id: 'FU-3', bid: 3, priority: 'High', due: day(5) }), fu({ id: 'FU-4', bid: 3, reason: 'other', state: 'completed', due: day(-2) })] };
  it('sorts by rank; high-risk child with an open follow-up is first even though another is overdue', () => {
    expect(followUpQueue(state, {}, NOW).map((x) => x.f.id)[0]).toBe('FU-2');
  });
  it('hides completed unless asked, and puts them last', () => {
    expect(followUpQueue(state, {}, NOW).some((x) => x.f.id === 'FU-4')).toBe(false);
    const all = followUpQueue(state, { includeCompleted: true }, NOW); expect(all[all.length - 1].f.id).toBe('FU-4');
  });
  it('filters by mobilizer, community, status, priority and due-date range', () => {
    expect(followUpQueue(state, { mob: 1 }, NOW).map((x) => x.f.id)).toEqual(['FU-2']);
    expect(followUpQueue(state, { community: 'b' }, NOW).map((x) => x.f.id)).toEqual(['FU-3']);
    expect(followUpQueue(state, { status: 'Overdue' }, NOW).map((x) => x.f.id)).toEqual(['FU-1']);
    expect(followUpQueue(state, { priority: 'High' }, NOW).map((x) => x.f.id)).toEqual(['FU-3']);
    expect(followUpQueue(state, { from: day(0), to: day(1) }, NOW).map((x) => x.f.id)).toEqual(['FU-2']);
  });
  it('counts', () => { expect(followUpCounts(state.followups, NOW)).toEqual({ open: 3, overdue: 1, dueToday: 1, completed: 1 }); });
});

describe('suggestions and defaults', () => {
  it('suggests a follow-up for Medium/High risk children not already covered, skipping dropped-out ones', () => {
    const state = { beneficiaries: [ben(1, [1, 1, 1, 1, 1, 0, 0, 0], 12), ben(2, [1, 1, 1, 1]), ben(3, [1, 1, 0, 0, 0, 0, 0, 0], 12, { d: 1 }), ben(4, [1, 1, 1, 1, 1, 0, 0, 0], 0)], followups: [fu({ bid: 4, reason: 'absences' })] };
    const s = suggestedFollowUps(state, NOW);
    expect(s.map((x) => x.bid)).toEqual([1]); expect(s[0].priority).toBe('High'); expect(s[0].reason).toBe('absences');
  });
  it('default due date: High = today, Medium = +2 days, Low = +5 days (local noon)', () => {
    expect(defaultDue(NOW, 'High')).toBe(day(0)); expect(defaultDue(NOW, 'Medium')).toBe(day(2)); expect(defaultDue(NOW, 'Low')).toBe(day(5));
  });
});
