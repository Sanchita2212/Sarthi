import { describe, expect, it } from 'vitest';
import { DAY } from '../config/constants.js';
import { generateRecommendations } from './recommendationEngine.js';

const NOW = new Date(2026, 10, 14, 12).getTime();
const ago = (days) => NOW - days * DAY;
const beneficiary = (id, extra = {}) => ({ id, n: `Youth ${id}`, g: `Guardian ${id}`, c: 'm', mob: 0, en: ago(120), d: 0, ...extra });
const baseState = (overrides = {}) => ({
  beneficiaries: [beneficiary(1)],
  communities: { m: { n: 'Mandala' } },
  mobilizers: [{ i: 0, n: 'Priya' }, { i: 1, n: 'Rahul' }, { i: 2, n: 'Asha' }],
  mobilizerAssignments: [{ id: 'MA-1', mob: 0, community: 'm', assignedAt: ago(100), endedAt: null }],
  attendanceSessions: [],
  attendanceRecords: [],
  visits: [],
  feedback: [],
  followups: [],
  recommendations: [],
  ...overrides,
});
const attendanceState = (absences = 3) => {
  const sessions = Array.from({ length: absences + 1 }, (_, index) => ({ id: `AS-${index}`, c: 'm', d: ago(index + 1) }));
  const records = sessions.map((session, index) => ({ rid: `AR-${index}`, sid: session.id, bid: 1, present: index >= absences }));
  return baseState({ attendanceSessions: sessions, attendanceRecords: records });
};

describe('evidence-backed recommendations', () => {
  it('recommends an attendance intervention only from linked repeated absence records', () => {
    const result = generateRecommendations(attendanceState(), NOW);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ category: 'attendance', beneficiaryId: 1, priority: 'High', status: 'New' });
    expect(result[0].evidence.map((item) => item.id)).toEqual(['AR-0', 'AR-1', 'AR-2', 'AR-3']);
  });

  it('recommends a supported long attendance gap from dated linked records', () => {
    const state = baseState({
      attendanceSessions: [
        { id: 'AS-1', c: 'm', d: ago(1) },
        { id: 'AS-2', c: 'm', d: ago(2) },
        { id: 'AS-3', c: 'm', d: ago(70) },
      ],
      attendanceRecords: [
        { rid: 'AR-1', sid: 'AS-1', bid: 1, present: 0 },
        { rid: 'AR-2', sid: 'AS-2', bid: 1, present: 0 },
        { rid: 'AR-3', sid: 'AS-3', bid: 1, present: 1 },
      ],
    });
    const recommendation = generateRecommendations(state, NOW).find((item) => item.category === 'attendance');
    expect(recommendation).toMatchObject({ priority: 'High', explanationKey: 'recExplain_attendanceGap' });
    expect(recommendation.evidence.map((item) => item.id)).toEqual(['AR-1', 'AR-2', 'AR-3']);
  });

  it('recommends renewed guardian contact after repeated unsuccessful attempts, never calling them successful', () => {
    const state = baseState({ visits: [
      { vid: 'V-1', bid: 1, ts: ago(2), res: 'No answer' },
      { vid: 'V-2', bid: 1, ts: ago(1), res: 'Not home' },
    ] });
    const recommendation = generateRecommendations(state, NOW)[0];
    expect(recommendation).toMatchObject({ category: 'guardian_contact', priority: 'Medium' });
    expect(recommendation.evidence.map((item) => item.outcome)).toEqual(['Not home', 'No answer']);
    expect(recommendation.evidence.every((item) => !['Met guardian', 'Phone answered'].includes(item.outcome))).toBe(true);
  });

  it('does not recommend renewed contact when a later successful contact is recorded', () => {
    const state = baseState({ visits: [
      { vid: 'V-fail-1', bid: 1, ts: ago(3), res: 'No answer' },
      { vid: 'V-fail-2', bid: 1, ts: ago(2), res: 'Not home' },
      { vid: 'V-success', bid: 1, ts: ago(1), res: 'Met guardian' },
    ] });
    expect(generateRecommendations(state, NOW).some((item) => item.category === 'guardian_contact')).toBe(false);
  });

  it('does not treat duplicate attendance pairs or visit IDs as repeated issues', () => {
    const sessions = [
      { id: 'AS-1', c: 'm', d: ago(1) },
      { id: 'AS-2', c: 'm', d: ago(2) },
    ];
    const state = baseState({
      attendanceSessions: sessions,
      attendanceRecords: [
        { rid: 'AR-1', sid: 'AS-1', bid: 1, present: 0 },
        { rid: 'AR-1-copy', sid: 'AS-1', bid: 1, present: 0 },
        { rid: 'AR-2', sid: 'AS-2', bid: 1, present: 0 },
      ],
      visits: [
        { vid: 'V-1', bid: 1, ts: ago(2), res: 'No answer' },
        { vid: 'V-1', bid: 1, ts: ago(2), res: 'No answer' },
      ],
    });
    expect(generateRecommendations(state, NOW)).toEqual([]);
  });

  it('does not generate absence recommendations from invalid attendance values', () => {
    const state = attendanceState();
    state.attendanceRecords = state.attendanceRecords.map((record) => ({ ...record, present: 'unknown' }));
    expect(generateRecommendations(state, NOW)).toEqual([]);
  });

  it('creates a critical feedback recommendation for an unresolved safety concern', () => {
    const state = baseState({ feedback: [{ fid: 'FB-1', b: 1, c: 'm', cat: 'safety', o: 'Undecided', ts: ago(2) }] });
    expect(generateRecommendations(state, NOW)[0]).toMatchObject({
      category: 'feedback_resolution',
      priority: 'Critical',
      evidence: [{ type: 'feedback', id: 'FB-1', category: 'safety', status: 'open' }],
    });
  });

  it('recommends review of significantly overdue follow-ups with exact due-date evidence', () => {
    const state = baseState({ followups: [{ id: 'FU-1', bid: 1, mob: 0, reason: 'safety', due: ago(20), created: ago(40), state: 'open' }] });
    const recommendation = generateRecommendations(state, NOW).find((item) => item.category === 'followup_intervention');
    expect(recommendation).toMatchObject({ priority: 'High', evidence: [expect.objectContaining({ type: 'followup', id: 'FU-1', due: ago(20), status: 'Overdue' })] });
  });

  it('creates a community intervention only when several beneficiaries have concerns across categories', () => {
    const beneficiaries = [beneficiary(1), beneficiary(2), beneficiary(3)];
    const sessions = [1, 2].flatMap((bid) => [0, 1, 2, 3].map((index) => ({ id: `AS-${bid}-${index}`, c: 'm', d: ago(index + 1) })));
    const attendanceRecords = [1, 2].flatMap((bid) => [0, 1, 2, 3].map((index) => ({
      rid: `AR-${bid}-${index}`, sid: `AS-${bid}-${index}`, bid, present: index === 3,
    })));
    const state = baseState({
      beneficiaries,
      attendanceSessions: sessions,
      attendanceRecords,
      feedback: [{ fid: 'FB-3', b: 3, c: 'm', cat: 'safety', o: 'Safety concern', ts: ago(1) }],
    });
    const recommendation = generateRecommendations(state, NOW).find((item) => item.category === 'community_intervention');
    expect(recommendation).toMatchObject({ communityId: 'm', priority: 'Critical' });
    expect(new Set(recommendation.evidence.map((item) => item.beneficiaryId)).size).toBe(3);
    expect(recommendation.evidence.map((item) => item.id)).toContain('FB-3');
  });

  it('surfaces unresolved community-level safety feedback with its own record reference', () => {
    const state = baseState({ feedback: [{ fid: 'FB-COMMUNITY', b: -1, c: 'm', cat: 'safety', o: 'Safety concern', ts: ago(1) }] });
    expect(generateRecommendations(state, NOW)[0]).toMatchObject({
      category: 'feedback_resolution',
      entityType: 'community',
      communityId: 'm',
      priority: 'Critical',
      evidence: [{ type: 'feedback', id: 'FB-COMMUNITY', beneficiaryId: null }],
    });
  });

  it('flags workload imbalance only against assigned peers and includes assignment and follow-up records', () => {
    const beneficiaries = [beneficiary(1, { mob: 0 }), beneficiary(2, { mob: 1 }), beneficiary(3, { mob: 2 })];
    const assignments = [0, 1, 2].map((mob) => ({ id: `MA-${mob}`, mob, community: 'm', assignedAt: ago(100), endedAt: null }));
    const followups = Array.from({ length: 5 }, (_, index) => ({
      id: `FU-${index}`, bid: 1, mob: 0, reason: 'welcome', due: ago(2 + index), state: 'open',
    }));
    const state = baseState({ beneficiaries, mobilizerAssignments: assignments, followups });
    const recommendation = generateRecommendations(state, NOW).find((item) => item.category === 'mobilizer_workload');
    expect(recommendation).toMatchObject({ mobilizerId: 0, priority: 'High' });
    expect(recommendation.evidence.map((item) => item.id)).toEqual(expect.arrayContaining(['MA-0', 'FU-0', 'FU-4']));
  });

  it('does not infer recommendations where source record IDs are missing', () => {
    const state = baseState({
      visits: [{ bid: 1, ts: ago(1), res: 'No answer' }, { bid: 1, ts: ago(2), res: 'Not home' }],
      feedback: [{ b: 1, c: 'm', cat: 'safety', o: 'Safety concern', ts: ago(1) }],
      followups: [{ bid: 1, due: ago(20), created: ago(40), state: 'open' }],
    });
    expect(generateRecommendations(state, NOW)).toEqual([]);
  });

  it('uses stable fingerprints to prevent duplicates and suppress dismissed recommendations', () => {
    const state = attendanceState();
    const first = generateRecommendations(state, NOW);
    const dismissed = { ...first[0], status: 'Dismissed' };
    expect(generateRecommendations({ ...state, recommendations: [dismissed] }, NOW)).toEqual([]);
    expect(generateRecommendations(state, NOW)[0].id).toBe(first[0].id);
  });

  it('creates a new linked recommendation when evidence materially changes', () => {
    const state = attendanceState();
    const previous = { ...generateRecommendations(state, NOW)[0], status: 'Dismissed' };
    const changed = {
      ...state,
      attendanceRecords: [...state.attendanceRecords, { rid: 'AR-new', sid: 'AS-new', bid: 1, present: 0 }],
      attendanceSessions: [...state.attendanceSessions, { id: 'AS-new', c: 'm', d: NOW }],
      recommendations: [previous],
    };
    const next = generateRecommendations(changed, NOW);
    expect(next[0].id).not.toBe(previous.id);
    expect(next[0].supersedes).toBe(previous.id);
  });
});
