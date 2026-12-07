import { describe, expect, it } from 'vitest';
import { buildInitialState } from './initialState.js';
import { reducer, T } from './reducer.js';

const NOW = new Date('2026-11-15T12:00:00').getTime();

describe('Session Planner reducer', () => {
  it('creates, edits and cancels a scheduled session', () => {
    let state = buildInitialState(NOW);
    state = reducer(state, {
      type: T.CREATE_SESSION,
      payload: {
        title: 'Test session',
        community: 'm',
        mobilizer: 0,
        format: 'Study circle',
        date: '2026-11-20',
        start: '15:00',
        end: '16:00',
        expected: 25,
        venue: 'Community hall',
        notes: 'Test',
      },
      now: NOW,
    });
    const created = state.sessions.find((session) => session.title === 'Test session');
    expect(created).toBeTruthy();
    expect(created.status).toBe('scheduled');

    state = reducer(state, {
      type: T.UPDATE_SESSION,
      payload: {
        sid: created.sid,
        title: 'Updated test session',
        community: 'm',
        mobilizer: 0,
        format: 'Study circle',
        date: '2026-11-20',
        start: '15:30',
        end: '16:30',
        expected: 24,
        venue: 'Community hall',
        notes: 'Updated',
      },
      now: NOW,
    });
    expect(state.sessions.find((session) => session.sid === created.sid).title).toBe('Updated test session');

    state = reducer(state, {
      type: T.CANCEL_SESSION,
      payload: { sid: created.sid, reason: 'Venue unavailable' },
      now: NOW,
    });
    const cancelled = state.sessions.find((session) => session.sid === created.sid);
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancelReason).toBe('Venue unavailable');
  });

  it('records one outcome and rejects a duplicate', () => {
    let state = buildInitialState(NOW);
    state = reducer(state, {
      type: T.CREATE_SESSION,
      payload: {
        title: 'Outcome session',
        community: 'm',
        mobilizer: 0,
        format: 'Study circle',
        date: '2026-11-14',
        start: '15:00',
        end: '16:00',
        expected: 20,
        venue: 'Hall',
        notes: '',
      },
      now: NOW,
    });
    const session = state.sessions.find((item) => item.title === 'Outcome session');
    state = reducer(state, {
      type: T.COMPLETE_SESSION,
      payload: { sid: session.sid, actual: 18, outcome: 'High', observations: 'Good turnout', challenges: '', feedback: '' },
      now: NOW,
    });
    expect(state.sessionOutcomes.filter((item) => item.sid === session.sid)).toHaveLength(1);

    state = reducer(state, {
      type: T.COMPLETE_SESSION,
      payload: { sid: session.sid, actual: 17, outcome: 'Low' },
      now: NOW,
    });
    expect(state.sessionOutcomes.filter((item) => item.sid === session.sid)).toHaveLength(1);
  });
});
