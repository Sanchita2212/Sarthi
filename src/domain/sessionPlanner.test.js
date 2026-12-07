import { describe, expect, it } from 'vitest';
import {
  findSessionConflicts,
  normalizeSession,
  validateSessionOutcome,
  validateSessionPayload,
} from './sessionPlanner.js';

const NOW = new Date('2026-11-15T12:00:00').getTime();
const state = {
  communities: { m: { n: 'Mandala' } },
  mobilizers: [{ i: 0, n: 'Priya' }, { i: 1, n: 'Rahul' }],
  formats: [{ f: 'Study circle', cat: 'Academic' }],
  sessions: [
    normalizeSession({ sid: 'CS-001', c: 'm', mob: 0, f: 'Study circle', title: 'Existing', w: new Date('2026-11-16T16:00:00').getTime(), start: '16:00', end: '17:00', status: 'scheduled', exp: 20 }),
  ],
  sessionOutcomes: [],
};

describe('session planner domain', () => {
  it('validates required session fields and time range', () => {
    const result = validateSessionPayload(state, {
      title: '',
      community: 'm',
      mobilizer: 0,
      format: 'Study circle',
      date: '2026-11-16',
      start: '17:30',
      end: '16:30',
      expected: 20,
    }, NOW);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('title');
    expect(result.errors).toContain('timeRange');
  });

  it('detects mobilizer and community conflicts', () => {
    const conflicts = findSessionConflicts(state, {
      c: 'm',
      mob: 0,
      w: new Date('2026-11-16T16:30:00').getTime(),
      start: '16:30',
      end: '17:30',
      title: 'Conflict',
    });
    expect(conflicts.some((item) => item.type === 'mobilizer')).toBe(true);
    expect(conflicts.some((item) => item.type === 'community')).toBe(true);
  });

  it('rejects duplicate outcomes and actual attendance above expected', () => {
    const scheduled = {
      ...state,
      sessions: [{ ...state.sessions[0], status: 'completed' }],
      sessionOutcomes: [{ sid: 'CS-001', oid: 'SO-001' }],
    };
    expect(validateSessionOutcome(scheduled, { sid: 'CS-001', actual: 10, expected: 20, outcome: 'High' }).errors).toContain('duplicate');

    expect(validateSessionOutcome({
      ...state,
      sessions: [{ ...state.sessions[0], status: 'completed' }],
    }, { sid: 'CS-001', actual: 21, expected: 20, outcome: 'High' }).errors).toContain('attendanceExceeded');
  });
});
