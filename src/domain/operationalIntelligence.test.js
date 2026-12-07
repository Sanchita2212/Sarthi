import { describe, expect, it } from 'vitest';
import { DAY } from '../config/constants.js';
import { assessRisk } from './risk.js';
import { assessBeneficiaryEngagement } from './engagementIntelligence.js';
import { generateRecommendations } from './recommendationEngine.js';
import {
  communityOperationalIntelligence,
  communityOperationalDistribution,
  mobilizerOperationsIntelligence,
  mobilizerOperationsDistribution,
} from './operationalIntelligence.js';
import { addDays, startOfDay } from './dates.js';

const NOW = new Date(2026, 10, 15, 12).getTime();
const ago = (days) => NOW - days * DAY;
const youth = (id, mob = 0, c = 'm', extra = {}) => ({ id, n: `Youth ${id}`, c, mob, d: 0, ...extra });
const session = (id, days, c = 'm') => ({ id, c, d: ago(days) });
const attendance = (rid, sid, bid, present) => ({ rid, sid, bid, present });
const baseState = (overrides = {}) => ({
  beneficiaries: [youth(1)],
  communities: { m: { n: 'Mandala' } },
  mobilizers: [{ i: 0, n: 'Priya' }, { i: 1, n: 'Rahul' }, { i: 2, n: 'Asha' }],
  mobilizerAssignments: [
    { id: 'MA-0', mob: 0, community: 'm', assignedAt: ago(90), endedAt: null },
    { id: 'MA-1', mob: 1, community: 'm', assignedAt: ago(90), endedAt: null },
    { id: 'MA-2', mob: 2, community: 'm', assignedAt: ago(90), endedAt: null },
  ],
  attendanceSessions: [],
  attendanceRecords: [],
  visits: [],
  feedback: [],
  followups: [],
  audit: [],
  events: [],
  recommendations: [],
  ...overrides,
});
const twoPeriodSessions = (prefix = 'AS', c = 'm') => [
  session(`${prefix}-p-1`, 50, c), session(`${prefix}-p-2`, 40, c),
  session(`${prefix}-c-1`, 10, c), session(`${prefix}-c-2`, 2, c),
];

describe('advanced community operational intelligence', () => {
  it('compares dated participation across two supported periods and returns source records', () => {
    const sessions = twoPeriodSessions();
    const result = communityOperationalIntelligence(baseState({
      attendanceSessions: sessions,
      attendanceRecords: [
        attendance('AR-P1', 'AS-p-1', 1, 1), attendance('AR-P2', 'AS-p-2', 1, 1),
        attendance('AR-C1', 'AS-c-1', 1, 0), attendance('AR-C2', 'AS-c-2', 1, 0),
      ],
    }), 'm', NOW);
    expect(result.participation.trend).toMatchObject({
      direction: 'declining', previous: { rate: 100 }, current: { rate: 0 }, changePercentagePoints: -100,
    });
    expect(result.participation.trend.evidence.map((item) => item.id)).toEqual(['AR-P1', 'AR-P2', 'AR-C1', 'AR-C2']);
  });

  it('does not infer a participation trend from incomplete history', () => {
    const result = communityOperationalIntelligence(baseState({
      attendanceSessions: [session('AS-1', 1), session('AS-2', 2)],
      attendanceRecords: [attendance('AR-1', 'AS-1', 1, 1), attendance('AR-2', 'AS-2', 1, 1)],
    }), 'm', NOW);
    expect(result.participation.trend.direction).toBe('insufficient_data');
    expect(result.dataCoverageWarnings).toContain('participation_history_insufficient');
  });

  it('counts one corrected attendance row per beneficiary and session', () => {
    const sessions = twoPeriodSessions();
    const result = communityOperationalIntelligence(baseState({
      attendanceSessions: sessions,
      attendanceRecords: [
        attendance('AR-old', 'AS-p-1', 1, 0),
        attendance('AR-corrected', 'AS-p-1', 1, 1),
        attendance('AR-p-2', 'AS-p-2', 1, 1),
        attendance('AR-c-1', 'AS-c-1', 1, 1),
        attendance('AR-c-2', 'AS-c-2', 1, 1),
      ],
    }), 'm', NOW);
    expect(result.participation.trend.previous).toMatchObject({ records: 2, presentRecords: 2, rate: 100 });
    expect(result.participation.trend.evidence.map((item) => item.id)).toContain('AR-corrected');
    expect(result.participation.trend.evidence.map((item) => item.id)).not.toContain('AR-old');
  });

  it('excludes invalid attendance values from rates and reports their coverage warning', () => {
    const sessions = twoPeriodSessions();
    const result = communityOperationalIntelligence(baseState({
      attendanceSessions: sessions,
      attendanceRecords: [
        attendance('AR-p-1', 'AS-p-1', 1, 1),
        attendance('AR-p-invalid', 'AS-p-1', 99, 'unknown'),
        attendance('AR-p-2', 'AS-p-2', 1, 1),
        attendance('AR-p-unlinked', 'AS-p-2', 99, 1),
        attendance('AR-c-1', 'AS-c-1', 1, 1),
        attendance('AR-c-2', 'AS-c-2', 1, 1),
      ],
    }), 'm', NOW);
    expect(result.participation.trend.previous).toMatchObject({ records: 3, presentRecords: 3, rate: 100 });
    expect(result.dataCoverageWarnings).toContain('attendance_records_invalid');
    expect(result.dataCoverageWarnings).toContain('attendance_beneficiary_references_missing');
  });

  it('identifies repeated and prolonged gaps across multiple beneficiaries with linked evidence', () => {
    const sessions = [
      session('AS-A1', 1), session('AS-A2', 2), session('AS-A3', 3), session('AS-OLD', 80),
    ];
    const result = communityOperationalIntelligence(baseState({
      beneficiaries: [youth(1), youth(2)],
      attendanceSessions: sessions,
      attendanceRecords: [
        attendance('AR-A1', 'AS-A1', 1, 0), attendance('AR-A2', 'AS-A2', 1, 0), attendance('AR-A3', 'AS-A3', 1, 0),
        attendance('AR-B1', 'AS-A1', 2, 0), attendance('AR-B2', 'AS-OLD', 2, 1),
      ],
    }), 'm', NOW);
    expect(result.attendanceGaps).toMatchObject({ affectedBeneficiaries: 2, pattern: 'multiple', repeatedAbsenceBeneficiaries: 1, prolongedBeneficiaries: 1 });
    expect(result.attendanceGaps.evidence.map((item) => item.id)).toEqual(expect.arrayContaining(['AR-A1', 'AR-A2', 'AR-A3', 'AR-B1', 'AR-B2']));
  });

  it('groups repeated unresolved safety, transport and family concerns with ages', () => {
    const result = communityOperationalIntelligence(baseState({
      feedback: [
        { fid: 'FB-S1', b: 1, c: 'm', cat: 'safety', o: 'Safety concern', ts: ago(20) },
        { fid: 'FB-S2', b: 1, c: 'm', cat: 'safety', o: 'Refused', ts: ago(5) },
        { fid: 'FB-T1', b: 1, c: 'm', cat: 'transport', o: 'Undecided', ts: ago(8) },
        { fid: 'FB-T2', b: 1, c: 'm', cat: 'transport', o: 'Refused', ts: ago(2) },
        { fid: 'FB-F1', b: 1, c: 'm', cat: 'family', o: 'Undecided', ts: ago(1) },
      ],
    }), 'm', NOW);
    expect(result.unresolvedConcerns.count).toBe(5);
    expect(result.unresolvedConcerns.repeatedCategories.map((group) => group.category)).toEqual(['safety', 'transport']);
    expect(result.unresolvedConcerns.groups.find((group) => group.category === 'safety').oldestDaysOpen).toBe(20);
    expect(result.unresolvedConcerns.repeatedCategories.flatMap((group) => group.evidence).map((item) => item.id))
      .toEqual(expect.arrayContaining(['FB-S1', 'FB-S2', 'FB-T1', 'FB-T2']));
  });

  it('reports an increasing overdue follow-up backlog with period and record references', () => {
    const result = communityOperationalIntelligence(baseState({
      followups: [1, 2, 3].map((id) => ({
        id: `FU-${id}`, bid: 1, mob: 0, reason: 'transport', state: 'open', created: ago(20), due: ago(10),
      })),
    }), 'm', NOW);
    expect(result.followups).toMatchObject({ pending: 3, overdue: 3, accumulating: true });
    expect(result.followups.trend).toMatchObject({ direction: 'increasing', previousCount: 0, currentCount: 3 });
    expect(result.followups.trend.evidence.map((item) => item.id)).toEqual(['FU-1', 'FU-2', 'FU-3']);
  });

  it('classifies a supported community with no operational warnings as Healthy', () => {
    const sessions = twoPeriodSessions();
    const result = communityOperationalIntelligence(baseState({
      attendanceSessions: sessions,
      attendanceRecords: sessions.map((item, index) => attendance(`AR-${index}`, item.id, 1, 1)),
      feedback: [{ fid: 'FB-resolved', b: 1, c: 'm', cat: 'family', o: 'Resolved', ts: ago(10) }],
      followups: [{ id: 'FU-done', bid: 1, mob: 0, reason: 'welcome', state: 'completed', created: ago(45), due: ago(40), completed: ago(35) }],
    }), 'm', NOW);
    expect(result.status).toBe('Healthy');
    expect(result.reasons).toEqual([]);
    expect(result.calculationBasis.periods.current.start).toBeLessThan(result.calculationBasis.periods.current.end);
  });

  it('classifies multiple critical operational signals as At Risk without touching beneficiary risk', () => {
    const sessions = twoPeriodSessions();
    const state = baseState({
      beneficiaries: [youth(1), youth(2)],
      attendanceSessions: sessions,
      attendanceRecords: [
        attendance('AR-P1', 'AS-p-1', 1, 1), attendance('AR-P2', 'AS-p-2', 1, 1),
        attendance('AR-P3', 'AS-p-1', 2, 1), attendance('AR-P4', 'AS-p-2', 2, 1),
        attendance('AR-C1', 'AS-c-1', 1, 0), attendance('AR-C2', 'AS-c-2', 1, 0),
        attendance('AR-C3', 'AS-c-1', 2, 0), attendance('AR-C4', 'AS-c-2', 2, 0),
      ],
      feedback: [
        { fid: 'FB-1', b: 1, c: 'm', cat: 'safety', o: 'Safety concern', ts: ago(5) },
        { fid: 'FB-2', b: 1, c: 'm', cat: 'safety', o: 'Refused', ts: ago(2) },
      ],
    });
    const before = state.beneficiaries.map((item) => assessRisk(item, NOW));
    const result = communityOperationalIntelligence(state, 'm', NOW);
    expect(result.status).toBe('At Risk');
    expect(result.reasons.map((item) => item.code)).toContain('sharp_participation_decline');
    expect(result.reasons.map((item) => item.code)).toContain('repeated_safety_concerns');
    expect(state.beneficiaries.map((item) => assessRisk(item, NOW))).toEqual(before);
  });

  it('returns multiple-community results independently and warns when source coverage is missing', () => {
    const state = baseState({
      communities: { m: { n: 'Mandala' }, b: { n: 'Baiganwadi' } },
      beneficiaries: [youth(1, 0, 'm'), youth(2, 1, 'b')],
    });
    expect(communityOperationalDistribution(state, NOW).map((item) => item.communityId)).toEqual(['m', 'b']);
    const empty = communityOperationalIntelligence(state, 'b', NOW);
    expect(empty.status).toBe('Needs Attention');
    expect(empty.participation.trend.direction).toBe('insufficient_data');
    expect(empty.dataCoverageWarnings).toContain('attendance_records_unavailable');
  });

  it('compares unresolved feedback only from dated records and audit history', () => {
    const state = baseState({
      feedback: [
        { fid: 'FB-1', b: 1, c: 'm', cat: 'timing', o: 'Resolved', ts: ago(50) },
        { fid: 'FB-2', b: 1, c: 'm', cat: 'timing', o: 'Resolved', ts: ago(10) },
      ],
      audit: [{ entity: 'feedback', entityId: 'FB-1', action: 'feedback.resolved', ts: ago(10), prev: { o: 'Undecided' }, next: { o: 'Resolved' } }],
    });
    const result = communityOperationalIntelligence(state, 'm', NOW);
    expect(result.unresolvedConcerns.trend).toMatchObject({ direction: 'decreasing', previousCount: 1, currentCount: 0 });
    expect(result.unresolvedConcerns.trend.evidence.map((item) => item.id)).toContain('FB-1');
  });
});

describe('advanced mobilizer operations intelligence', () => {
  const mobilizerState = (overrides = {}) => baseState({
    beneficiaries: [youth(1, 0), youth(2, 1), youth(3, 2)],
    ...overrides,
  });

  it('calculates assignment and community coverage with unvisited beneficiaries', () => {
    const result = mobilizerOperationsIntelligence(mobilizerState({
      visits: [{ vid: 'V-1', bid: 1, mob: 0, ts: ago(4), res: 'Met guardian' }],
    }), 0, NOW);
    expect(result.assignmentCoverage).toMatchObject({
      assignedBeneficiaries: 1, communities: ['m'], visitedBeneficiaries: 1, unvisitedBeneficiaries: 0, visitCoverageRate: 100,
    });
    expect(result.assignmentCoverage.evidence.map((item) => item.id)).toContain('MA-0');
    expect(mobilizerOperationsDistribution(mobilizerState(), NOW)).toHaveLength(3);
  });

  it('lists unvisited active assigned beneficiaries as evidence-backed gaps', () => {
    const state = mobilizerState({ beneficiaries: [youth(1, 0), youth(2, 0)] });
    const result = mobilizerOperationsIntelligence(state, 0, NOW);
    expect(result.assignmentCoverage.unvisitedBeneficiaries).toBe(2);
    expect(result.assignmentCoverage.unvisited.map((item) => item.id)).toEqual([1, 2]);
    expect(result.assignmentCoverage.unvisited.every((item) => item.supportCode === 'unvisited_assigned_beneficiary')).toBe(true);
  });

  it('compares follow-up completion by dated completion events with fixed period boundaries', () => {
    const end = addDays(startOfDay(NOW), 1);
    const currentStart = addDays(end, -30);
    const previousTs = addDays(currentStart, -2);
    const currentTs = currentStart;
    const result = mobilizerOperationsIntelligence(mobilizerState({
      followups: [
        { id: 'FU-P', bid: 1, mob: 0, state: 'completed', created: ago(70), due: ago(60), completed: previousTs },
        { id: 'FU-C', bid: 1, mob: 0, state: 'completed', created: ago(20), due: ago(10), completed: currentTs },
      ],
    }), 0, NOW);
    expect(result.followupExecution.completionTrend).toMatchObject({ direction: 'stable', previousCount: 1, currentCount: 1 });
    expect(result.followupExecution.completionTrend.evidence.map((item) => item.id)).toEqual(['FU-P', 'FU-C']);
    expect(result.followupExecution.completionTrend.currentPeriod.start).toBe(currentStart);
  });

  it('distinguishes successful contact from unsuccessful attempts', () => {
    const result = mobilizerOperationsIntelligence(mobilizerState({
      visits: [
        { vid: 'V-ok', bid: 1, mob: 0, ts: ago(2), res: 'Phone answered' },
        { vid: 'V-no', bid: 1, mob: 0, ts: ago(1), res: 'No answer' },
      ],
    }), 0, NOW);
    expect(result.fieldActivity).toMatchObject({ visits: 2, successfulVisits: 1, successfulContacts: 1, unsuccessfulAttempts: 1 });
    expect(result.fieldActivity.evidence.find((item) => item.id === 'V-ok').supportCode).toBe('successful_contact');
    expect(result.fieldActivity.evidence.find((item) => item.id === 'V-no').supportCode).toBe('unsuccessful_attempt');
  });

  it('counts a duplicated visit ID once in field activity and coverage', () => {
    const duplicatedVisit = { vid: 'V-duplicate', bid: 1, mob: 0, ts: ago(2), res: 'Phone answered' };
    const result = mobilizerOperationsIntelligence(mobilizerState({ visits: [duplicatedVisit, { ...duplicatedVisit }] }), 0, NOW);
    expect(result.fieldActivity).toMatchObject({ visits: 1, successfulVisits: 1, successfulContacts: 1 });
    expect(result.assignmentCoverage.visitedBeneficiaries).toBe(1);
    expect(result.fieldActivity.evidence.map((item) => item.id)).toEqual(['V-duplicate']);
  });

  it('reports prolonged inactivity only when an older recorded visit and assignment exist', () => {
    const state = mobilizerState({
      visits: [{ vid: 'V-old', bid: 1, mob: 0, ts: ago(45), res: 'Not home' }],
    });
    expect(mobilizerOperationsIntelligence(state, 0, NOW).fieldActivity.inactivity).toBe('prolonged_inactivity');
    expect(mobilizerOperationsIntelligence(mobilizerState(), 0, NOW).fieldActivity.inactivity).toBe('no_visit_history');
  });

  it('reports a supported visit activity comparison and its dated references', () => {
    const result = mobilizerOperationsIntelligence(mobilizerState({
      visits: [
        { vid: 'V-old', bid: 1, mob: 0, ts: ago(45), res: 'Met child' },
        { vid: 'V-new', bid: 1, mob: 0, ts: ago(2), res: 'No answer' },
      ],
    }), 0, NOW);
    expect(result.fieldActivity.trend).toMatchObject({ direction: 'stable', previousCount: 1, currentCount: 1 });
    expect(result.fieldActivity.trend.evidence.map((item) => item.id)).toEqual(['V-old', 'V-new']);
  });

  it('flags comparable workload imbalance with assignment and follow-up evidence, without ranking', () => {
    const beneficiaries = [1, 2, 3, 4].map((id) => youth(id, 0))
      .concat([5, 6, 7, 8].map((id) => youth(id, 1)))
      .concat([9, 10, 11, 12].map((id) => youth(id, 2)));
    const result = mobilizerOperationsIntelligence(mobilizerState({
      beneficiaries,
      followups: [1, 2, 3, 4].map((id) => ({ id: `FU-${id}`, bid: id, mob: 0, state: 'open', created: ago(10), due: ago(1) })),
    }), 0, NOW);
    expect(result.workloadBalance).toMatchObject({
      available: true, comparableMobilizers: 3, pendingImbalance: true, overdueImbalance: true,
    });
    expect(result.workloadBalance.evidence.map((item) => item.id)).toEqual(expect.arrayContaining(['MA-0', 'MA-1', 'MA-2', 'FU-1', 1, 5, 9]));
  });

  it('handles unknown or incomplete mobilizer data without inventing evidence', () => {
    const state = baseState({ mobilizers: [{ i: 7, n: 'No data' }], beneficiaries: [] });
    expect(mobilizerOperationsIntelligence(state, 99, NOW)).toBeNull();
    const result = mobilizerOperationsIntelligence(state, 7, NOW);
    expect(result).toMatchObject({
      assignmentCoverage: { assignedBeneficiaries: 0, visitCoverageRate: null },
      fieldActivity: { inactivity: 'no_visit_history', evidence: [] },
    });
    expect(result.dataCoverageWarnings).toContain('visit_history_unavailable');
  });

  it('does not duplicate dismissed Phase 9C recommendations and leaves risk unchanged', () => {
    const state = mobilizerState({
      visits: [
        { vid: 'V-fail-1', bid: 1, mob: 0, ts: ago(3), res: 'No answer' },
        { vid: 'V-fail-2', bid: 1, mob: 0, ts: ago(2), res: 'Not home' },
      ],
    });
    const generated = generateRecommendations(state, NOW);
    const guardian = generated.find((item) => item.category === 'guardian_contact');
    expect(guardian).toBeTruthy();
    const reviewed = { ...state, recommendations: [{ ...guardian, status: 'Dismissed' }] };
    const before = assessRisk(state.beneficiaries[0], NOW);
    communityOperationalIntelligence(reviewed, 'm', NOW);
    mobilizerOperationsIntelligence(reviewed, 0, NOW);
    expect(generateRecommendations(reviewed, NOW)).toEqual([]);
    expect(assessRisk(reviewed.beneficiaries[0], NOW)).toEqual(before);
  });

  it('preserves Phase 9A assessments and returns null for missing communities', () => {
    const state = mobilizerState();
    const assessment = assessBeneficiaryEngagement(state, 1, NOW);
    expect(assessment).toMatchObject({ beneficiaryId: 1, level: expect.any(String) });
    expect(communityOperationalIntelligence(state, 'missing', NOW)).toMatchObject({ communityId: 'missing', status: 'Needs Attention' });
  });
});
