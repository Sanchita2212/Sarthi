import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, fromDateInput, isSameDay, monthKey, startOfDay, toDateInput } from './dates.js';

const noon = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
describe('date calculations', () => {
  it('daysBetween counts calendar days regardless of time of day', () => {
    expect(daysBetween(new Date(2026, 10, 14, 23, 59).getTime(), new Date(2026, 10, 15, 0, 1).getTime())).toBe(1);
    expect(daysBetween(noon(2026, 11, 14), noon(2026, 11, 14))).toBe(0);
    expect(daysBetween(noon(2026, 11, 14), noon(2026, 11, 10))).toBe(-4);
  });
  it('is DST-safe across a month boundary', () => {
    expect(daysBetween(noon(2026, 3, 1), noon(2026, 4, 1))).toBe(31);
    expect(daysBetween(noon(2026, 10, 25), noon(2026, 11, 2))).toBe(8);
  });
  it('addDays moves whole calendar days', () => { expect(toDateInput(addDays(noon(2026, 12, 30), 3))).toBe('2027-01-02'); });
  it('round-trips date input strings at local noon', () => {
    expect(toDateInput(fromDateInput('2026-11-14'))).toBe('2026-11-14');
    expect(new Date(fromDateInput('2026-11-14')).getHours()).toBe(12);
    expect(fromDateInput('not-a-date')).toBeNull(); expect(fromDateInput('')).toBeNull();
  });
  it('isSameDay / startOfDay / monthKey', () => {
    expect(isSameDay(noon(2026, 11, 14), new Date(2026, 10, 14, 1).getTime())).toBe(true);
    expect(new Date(startOfDay(noon(2026, 11, 14))).getHours()).toBe(0);
    expect(monthKey(noon(2026, 2, 9))).toBe('2026-02');
  });
});
