import { describe, expect, it } from 'vitest';
import { buildInitialState } from './initialState.js';
import { reducer, T } from './reducer.js';

const NOW = new Date('2026-11-15T12:00:00').getTime();

describe('communication draft reducer', () => {
  it('creates a draft and preserves lifecycle history without operational changes', () => {
    let state = buildInitialState(NOW);
    const beneficiaries = JSON.stringify(state.beneficiaries);
    const attendance = JSON.stringify(state.attendanceRecords);
    state = reducer(state, {
      type: T.CREATE_COMMUNICATION_DRAFT,
      payload: {
        category: 'attendance_reminder',
        language: 'en',
        channel: 'SMS',
        instructions: '',
        sources: ['beneficiary:1'],
        text: 'Hello, this is a reminder.',
        generation: 'template',
      },
      now: NOW,
    });
    expect(state.communications).toHaveLength(1);
    expect(state.communications[0].status).toBe('Draft');
    expect(JSON.stringify(state.beneficiaries)).toBe(beneficiaries);
    expect(JSON.stringify(state.attendanceRecords)).toBe(attendance);

    state = reducer(state, { type: T.REVIEW_COMMUNICATION_DRAFT, payload: { id: state.communications[0].id }, now: NOW });
    expect(state.communications[0].status).toBe('Reviewed');
    state = reducer(state, { type: T.APPROVE_COMMUNICATION_DRAFT, payload: { id: state.communications[0].id }, now: NOW });
    expect(state.communications[0].status).toBe('Approved');
  });

  it('rejects invalid lifecycle and edit transitions', () => {
    let state = buildInitialState(NOW);
    state = reducer(state, {
      type: T.CREATE_COMMUNICATION_DRAFT,
      payload: { category: 'custom', language: 'en', channel: 'SMS', instructions: '', sources: [], text: 'Draft', generation: 'template' },
      now: NOW,
    });
    const id = state.communications[0].id;
    state = reducer(state, { type: T.APPROVE_COMMUNICATION_DRAFT, payload: { id }, now: NOW });
    expect(state.communications[0].status).toBe('Draft');
    state = reducer(state, { type: T.REVIEW_COMMUNICATION_DRAFT, payload: { id }, now: NOW });
    state = reducer(state, { type: T.ARCHIVE_COMMUNICATION_DRAFT, payload: { id }, now: NOW });
    expect(state.communications[0].status).toBe('Archived');
  });
});
