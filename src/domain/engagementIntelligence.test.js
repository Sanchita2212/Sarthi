import { describe, expect, it } from 'vitest';
import { assessBeneficiaryEngagement, communityEngagementIndicators, mobilizerWorkloadDistribution, mobilizerWorkloadIntelligence } from './engagementIntelligence.js';
import { assessRisk } from './risk.js';
import { DAY } from '../config/constants.js';

const NOW = new Date(2026, 10, 14, 12).getTime();
const ago = (days) => NOW - days * DAY;
const beneficiary = (id = 1, extra = {}) => ({
  id, n: `Youth ${id}`, c: 'm', mob: 0, d: 0, a: [1, 1, 1, 1, 1, 1, 1, 1],
  hs: [30, 20, 10, 2].map((days, index) => ({ d: ago(days), v: index < 3 ? 1 : 0 })),
  en: ago(90), lcd: ago(2), ...extra,
});
const attendance = (bid, values) => values.map((present, index) => ({
  rid: `AR-${bid}-${index}`, sid: `AS-${index}`, bid, present,
}));
const baseState = (overrides = {}) => ({
  beneficiaries: [beneficiary()],
  communities: { m: { n: 'Mandala' } },
  mobilizers: [{ i: 0, n: 'Priya' }],
  mobilizerAssignments: [{ id: 'MA-1', mob: 0, community: 'm', endedAt: null }],
  attendanceSessions: [0, 1, 2, 3].map((index) => ({ id: `AS-${index}`, c: 'm', d: ago(index + 2) })),
  attendanceRecords: attendance(1, [1, 1, 1, 0]),
  visits: [],
  feedback: [],
  followups: [],
  ...overrides,
});

describe('engagement intelligence', () => {
  it('assesses a stable beneficiary from recent attendance and reports its evidence', () => {
    const state = baseState({
      attendanceRecords: attendance(1, [1, 1, 1, 1]),
      beneficiaries: [beneficiary(1, { hs: [3, 2, 1, 0].map((days) => ({ d: ago(days), v: 1 })) })],
    });
    const result = assessBeneficiaryEngagement(state, 1, NOW);
    expect(result.level).toBe('Stable');
    expect(result.reasons.some((reason) => reason.code === 'low_existing_risk')).toBe(true);
    expect(result.reasons.flatMap((reason) => reason.evidence).map((item) => item.id)).toContain('AR-1-0');
  });

  it('identifies repeated absences and a long attendance gap', () => {
    const repeated = baseState({
      attendanceRecords: attendance(1, [0, 0, 0, 1]),
      beneficiaries: [beneficiary(1, { hs: [3, 2, 1, 0].map((days, index) => ({ d: ago(days), v: index === 3 ? 1 : 0 })) })],
    });
    expect(assessBeneficiaryEngagement(repeated, 1, NOW).reasons.map((reason) => reason.code)).toContain('repeated_absences');

    const gap = baseState({
      attendanceSessions: [{ id: 'AS-old', c: 'm', d: ago(70) }],
      attendanceRecords: [{ rid: 'AR-old', sid: 'AS-old', bid: 1, present: 1 }],
      beneficiaries: [beneficiary(1, { hs: [{ d: ago(70), v: 1 }] })],
    });
    const result = assessBeneficiaryEngagement(gap, 1, NOW);
    expect(result.level).toBe('Critical');
    expect(result.reasons.find((reason) => reason.code === 'long_attendance_gap').evidence).toContainEqual(expect.objectContaining({ id: 'AR-old', sessionId: 'AS-old' }));
  });

  it('uses the last saved attendance row for duplicate beneficiary-session records', () => {
    const state = baseState({
      attendanceRecords: [
        { rid: 'AR-old', sid: 'AS-0', bid: 1, present: 0 },
        { rid: 'AR-corrected', sid: 'AS-0', bid: 1, present: 1 },
      ],
      beneficiaries: [beneficiary(1, { hs: [] })],
    });
    const result = assessBeneficiaryEngagement(state, 1, NOW);
    expect(result.signals.attendance).toMatchObject({ observedSessions: 1, attendanceRate: 100, absenceStreak: 0 });
    expect(result.reasons.flatMap((reason) => reason.evidence).map((item) => item.id)).toContain('AR-corrected');
    expect(result.reasons.flatMap((reason) => reason.evidence).map((item) => item.id)).not.toContain('AR-old');
  });

  it('does not interpret invalid normalized attendance as an absence or fall back to stale cached data', () => {
    const state = baseState({
      attendanceRecords: [{ rid: 'AR-invalid', sid: 'AS-0', bid: 1, present: 'unknown' }],
      beneficiaries: [beneficiary(1, { hs: [{ d: ago(1), v: 0 }], a: [0] })],
    });
    const result = assessBeneficiaryEngagement(state, 1, NOW);
    expect(result.signals.attendance).toMatchObject({ observedSessions: 0, attendanceRate: null, absenceStreak: 0 });
    expect(result.reasons.map((reason) => reason.code)).toContain('attendance_data_unavailable');
  });

  it('includes overdue follow-ups and unresolved safety feedback as record-backed reasons', () => {
    const state = baseState({
      followups: [{ id: 'FU-late', bid: 1, reason: 'safety', due: ago(2), state: 'open' }],
      feedback: [{ fid: 'FB-open', b: 1, cat: 'safety', o: 'Undecided', ts: ago(1) }],
    });
    const result = assessBeneficiaryEngagement(state, 1, NOW);
    expect(result.level).toBe('Critical');
    expect(result.reasons.find((reason) => reason.code === 'overdue_followups').evidence).toEqual([{ type: 'followup', id: 'FU-late' }]);
    expect(result.reasons.find((reason) => reason.code === 'unresolved_safety_concern').evidence).toEqual([{ type: 'feedback', id: 'FB-open' }]);
  });

  it('uses recent successful guardian contact and visits as positive evidence', () => {
    const state = baseState({ visits: [
      { vid: 'V-home', bid: 1, mob: 0, ts: ago(3), res: 'Met guardian' },
      { vid: 'V-attempt', bid: 1, mob: 0, ts: ago(2), res: 'Not home' },
    ] });
    const result = assessBeneficiaryEngagement(state, 1, NOW);
    expect(result.signals.recentVisits).toBe(2);
    expect(result.signals.successfulGuardianContacts).toBe(1);
    expect(result.reasons.find((reason) => reason.code === 'successful_guardian_contact').evidence).toEqual([{ type: 'visit', id: 'V-home' }]);
  });

  it('does not count the same visit ID more than once in engagement or workload', () => {
    const state = baseState({
      visits: [
        { vid: 'V-duplicate', bid: 1, mob: 0, ts: ago(2), res: 'No answer' },
        { vid: 'V-duplicate', bid: 1, mob: 0, ts: ago(2), res: 'No answer' },
      ],
    });
    expect(assessBeneficiaryEngagement(state, 1, NOW).signals.recentVisits).toBe(1);
    expect(mobilizerWorkloadIntelligence(state, 0, NOW).completedVisits).toBe(0);
  });

  it('handles incomplete data conservatively and does not change existing risk', () => {
    const state = baseState({ beneficiaries: [{ id: 1, c: 'm' }], attendanceSessions: [], attendanceRecords: [] });
    const before = assessRisk(state.beneficiaries[0], NOW);
    const result = assessBeneficiaryEngagement(state, 1, NOW);
    expect(result.level).toBe('Watch');
    expect(result.reasons.map((reason) => reason.code)).toContain('attendance_data_unavailable');
    expect(assessRisk(state.beneficiaries[0], NOW)).toEqual(before);
    expect(assessBeneficiaryEngagement(state, 999, NOW)).toBeNull();
  });

  it('summarizes empty communities without inventing a trend', () => {
    const result = communityEngagementIndicators(baseState({ beneficiaries: [] }), 'm', NOW);
    expect(result.totalEnrolled).toBe(0);
    expect(result.activeParticipation).toMatchObject({ beneficiaries: 0, rate: 0 });
    expect(result.attendanceDecline.direction).toBe('insufficient_data');
    expect(result.engagementLevels).toEqual({ Stable: 0, Watch: 0, Declining: 0, Critical: 0 });
  });

  it('calculates indicators separately for multiple communities from source records', () => {
    const state = baseState({
      beneficiaries: [beneficiary(1), beneficiary(2, { c: 'b', mob: 1 })],
      communities: { m: { n: 'Mandala' }, b: { n: 'Baiganwadi' } },
      attendanceSessions: [
        ...[0, 1, 2, 3].map((index) => ({ id: `AS-m-${index}`, c: 'm', d: ago(index + 1) })),
        ...[0, 1, 2, 3].map((index) => ({ id: `AS-b-${index}`, c: 'b', d: ago(index + 1) })),
      ],
      attendanceRecords: [
        ...attendance(1, [1, 1, 1, 1]).map((record) => ({ ...record, sid: record.sid.replace('AS-', 'AS-m-') })),
        ...attendance(2, [0, 0, 0, 0]).map((record) => ({ ...record, sid: record.sid.replace('AS-', 'AS-b-') })),
      ],
      feedback: [{ fid: 'FB-b', b: 2, c: 'b', cat: 'timing', o: 'Undecided' }],
    });
    expect(communityEngagementIndicators(state, 'm', NOW).totalEnrolled).toBe(1);
    expect(communityEngagementIndicators(state, 'm', NOW).activeParticipation.beneficiaries).toBe(1);
    expect(communityEngagementIndicators(state, 'b', NOW).unresolvedConcerns.evidence).toEqual([{ type: 'feedback', id: 'FB-b' }]);
  });

  it('reports supported attendance decline only when both historical periods have records', () => {
    const sessions = Array.from({ length: 8 }, (_, index) => ({ id: `AS-${index}`, c: 'm', d: ago(index + 1) }));
    const records = sessions.flatMap((session, index) => [
      { rid: `AR-${index}-1`, sid: session.id, bid: 1, present: index >= 4 ? 1 : 0 },
      { rid: `AR-${index}-2`, sid: session.id, bid: 2, present: index >= 4 ? 1 : 0 },
    ]);
    const result = communityEngagementIndicators(baseState({ attendanceSessions: sessions, attendanceRecords: records }), 'm', NOW);
    expect(result.attendanceDecline).toMatchObject({ direction: 'declining', recentRate: 0, previousRate: 100, changePercentagePoints: -100 });
    expect(result.attendanceDecline.evidence.attendanceRecordIds).toHaveLength(16);
  });

  it('returns a mobilizer with no assignments and keeps workload counts tied to records', () => {
    const state = baseState({ mobilizers: [{ i: 0, n: 'Priya' }, { i: 1, n: 'Rahul' }] });
    const workload = mobilizerWorkloadIntelligence(state, 1, NOW);
    expect(workload).toMatchObject({ assignedBeneficiaries: 0, completedVisits: 0, pendingFollowups: 0, overdueFollowups: 0, communityCoverage: [] });
    expect(mobilizerWorkloadIntelligence(state, 999, NOW)).toBeNull();
  });

  it('reports overdue mobilizer follow-ups and communities covered by active assignments', () => {
    const state = baseState({
      followups: [{ id: 'FU-overdue', bid: 1, mob: 0, due: ago(2), state: 'open' }],
      visits: [{ vid: 'V-complete', bid: 1, mob: 0, ts: ago(1), res: 'Phone answered' }],
    });
    const result = mobilizerWorkloadIntelligence(state, 0, NOW);
    expect(result).toMatchObject({ assignedBeneficiaries: 1, completedVisits: 1, pendingFollowups: 1, overdueFollowups: 1 });
    expect(result.overdueFollowupIds).toEqual(['FU-overdue']);
    expect(result.communityCoverage).toEqual([{ communityId: 'm', assigned: true, completedVisits: 1 }]);
    expect(mobilizerWorkloadDistribution(state, NOW).totals.overdueFollowups).toBe(1);
  });
});
