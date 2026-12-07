import { describe, expect, it } from 'vitest';
import { DAY, SCHEMA_VERSION } from '../config/constants.js';
import { assessRisk } from '../domain/risk.js';
import { generateRecommendations } from '../domain/recommendationEngine.js';
import { migrateState } from './migrate.js';
import { reducer, T } from './reducer.js';

const NOW = new Date(2026, 10, 14, 12).getTime();
const baseState = () => ({
  beneficiaries: [{ id: 1, n: 'Youth 1', g: 'Guardian', c: 'm', mob: 0, en: NOW - 120 * DAY, d: 0, a: [] }],
  communities: { m: { n: 'Mandala' } },
  mobilizers: [{ i: 0, n: 'Priya' }],
  mobilizerAssignments: [],
  attendanceSessions: [],
  attendanceRecords: [],
  visits: [],
  feedback: [{ fid: 'FB-1', b: 1, c: 'm', cat: 'safety', o: 'Safety concern', ts: NOW - DAY }],
  followups: [{ id: 'FU-1', bid: 1, mob: 0, reason: 'safety', due: NOW - 20 * DAY, created: NOW - 40 * DAY, state: 'open' }],
  recommendations: [],
  events: [],
  audit: [],
  riskSnapshots: [],
  user: { id: 'u1', name: 'Supervisor' },
  seq: {},
});
const run = (state, type, payload = {}, now = NOW) => reducer(state, { type, payload, now });
const seededRecommendationState = () => {
  const state = baseState();
  return { ...state, recommendations: generateRecommendations(state, NOW) };
};

describe('recommendation review reducer actions', () => {
  it('generates stable recommendation IDs and audits each new record once', () => {
    const state = baseState();
    const created = run(state, T.GENERATE_RECOMMENDATIONS);
    expect(created.recommendations.length).toBeGreaterThan(0);
    expect(created.audit.filter((item) => item.action === 'recommendation.created')).toHaveLength(created.recommendations.length);
    expect(created.events.filter((item) => item.type === 'recommendation_created')).toHaveLength(created.recommendations.length);
    expect(run(created, T.GENERATE_RECOMMENDATIONS)).toBe(created);
  });

  it('marks a new recommendation reviewed and preserves the status transition history', () => {
    const state = seededRecommendationState();
    const item = state.recommendations[0];
    const next = run(state, T.MARK_RECOMMENDATION_REVIEWED, { id: item.id }, NOW + 1000);
    expect(next.recommendations[0]).toMatchObject({
      status: 'Reviewed',
      reviewHistory: [{ previousStatus: 'New', newStatus: 'Reviewed', action: 'reviewed', ts: NOW + 1000, by: 'Supervisor' }],
    });
    expect(next.audit.at(-1)).toMatchObject({ action: 'recommendation.reviewed', entityId: item.id });
  });

  it('accepts a recommendation without executing its suggested operational action', () => {
    const state = seededRecommendationState();
    const reviewed = run(state, T.MARK_RECOMMENDATION_REVIEWED, { id: state.recommendations[0].id });
    const before = {
      risk: assessRisk(reviewed.beneficiaries[0], NOW),
      beneficiary: JSON.stringify(reviewed.beneficiaries),
      attendance: JSON.stringify(reviewed.attendanceRecords),
      followups: JSON.stringify(reviewed.followups),
    };
    const next = run(reviewed, T.ACCEPT_RECOMMENDATION, { id: state.recommendations[0].id });
    expect(next.recommendations[0].status).toBe('Accepted');
    expect(JSON.stringify(next.beneficiaries)).toBe(before.beneficiary);
    expect(JSON.stringify(next.attendanceRecords)).toBe(before.attendance);
    expect(JSON.stringify(next.followups)).toBe(before.followups);
    expect(assessRisk(next.beneficiaries[0], NOW)).toEqual(before.risk);
  });

  it('requires a dismissal reason and stores it in review history and audit', () => {
    const state = seededRecommendationState();
    const item = state.recommendations[0];
    expect(run(state, T.DISMISS_RECOMMENDATION, { id: item.id })).toBe(state);
    const next = run(state, T.DISMISS_RECOMMENDATION, { id: item.id, reason: 'Already addressed by the team' });
    expect(next.recommendations[0]).toMatchObject({
      status: 'Dismissed',
      reviewHistory: [{ previousStatus: 'New', newStatus: 'Dismissed', action: 'dismissed', reason: 'Already addressed by the team' }],
    });
    expect(next.audit.at(-1).next.reason).toBe('Already addressed by the team');
  });

  it('allows completion only after acceptance', () => {
    const state = seededRecommendationState();
    const id = state.recommendations[0].id;
    expect(run(state, T.COMPLETE_RECOMMENDATION, { id })).toBe(state);
    expect(run(state, T.ACCEPT_RECOMMENDATION, { id })).toBe(state);
    const reviewed = run(state, T.MARK_RECOMMENDATION_REVIEWED, { id });
    const accepted = run(reviewed, T.ACCEPT_RECOMMENDATION, { id });
    const completed = run(accepted, T.COMPLETE_RECOMMENDATION, { id }, NOW + 2000);
    expect(completed.recommendations[0]).toMatchObject({
      status: 'Completed',
      reviewHistory: [
        { previousStatus: 'New', newStatus: 'Reviewed', action: 'reviewed' },
        { previousStatus: 'Reviewed', newStatus: 'Accepted', action: 'accepted' },
        { previousStatus: 'Accepted', newStatus: 'Completed', action: 'completed', ts: NOW + 2000 },
      ],
    });
  });

  it('does not allow dismissing an accepted recommendation', () => {
    const state = seededRecommendationState();
    const reviewed = run(state, T.MARK_RECOMMENDATION_REVIEWED, { id: state.recommendations[0].id });
    const accepted = run(reviewed, T.ACCEPT_RECOMMENDATION, { id: state.recommendations[0].id });
    expect(run(accepted, T.DISMISS_RECOMMENDATION, { id: state.recommendations[0].id, reason: 'No longer needed' })).toBe(accepted);
    expect(accepted.recommendations[0].reviewHistory).toHaveLength(2);
    expect(accepted.recommendations[0].reviewHistory.at(-1).action).toBe('accepted');
  });

  it('rejects invalid status transitions without changing state', () => {
    const state = seededRecommendationState();
    expect(run(state, T.ACCEPT_RECOMMENDATION, { id: state.recommendations[0].id })).toBe(state);
    const reviewed = run(state, T.MARK_RECOMMENDATION_REVIEWED, { id: state.recommendations[0].id });
    expect(run(reviewed, T.MARK_RECOMMENDATION_REVIEWED, { id: state.recommendations[0].id })).toBe(reviewed);
    const dismissed = run(reviewed, T.DISMISS_RECOMMENDATION, { id: state.recommendations[0].id, reason: 'Not applicable' });
    expect(run(dismissed, T.ACCEPT_RECOMMENDATION, { id: state.recommendations[0].id })).toBe(dismissed);
  });

  it('adds a default recommendation collection when migrating saved state', () => {
    const persisted = { schemaVersion: SCHEMA_VERSION, beneficiaries: [{ id: 1 }] };
    expect(migrateState(persisted, NOW).recommendations).toEqual([]);
    expect(persisted.recommendations).toBeUndefined();
  });

  it('preserves reviewed recommendations during older-state migration and normalizes malformed collections', () => {
    const recommendation = {
      id: 'REC-existing',
      status: 'Reviewed',
      reviewHistory: [{ previousStatus: 'New', newStatus: 'Reviewed', action: 'reviewed', ts: NOW, by: 'Supervisor' }],
      evidence: [{ type: 'feedback', id: 'FB-existing' }],
    };
    const legacy = { beneficiaries: [{ id: 1, n: 'Saved beneficiary' }], recommendations: [recommendation] };
    expect(migrateState(legacy, NOW).recommendations).toEqual([recommendation]);
    expect(migrateState({ beneficiaries: [{ id: 1 }], recommendations: { invalid: true } }, NOW).recommendations).toEqual([]);
  });
});
