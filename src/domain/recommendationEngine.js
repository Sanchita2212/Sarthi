import { DAY } from '../config/constants.js';
import { followUpStatus } from './followup.js';
import { categoryOf, isOpenConcern, isSafetyRelated } from './feedback.js';
import { isValidAttendanceValue, uniqueAttendanceRecords, uniqueVisits } from './intelligenceRecords.js';

export const RECOMMENDATION_CATEGORIES = [
  'attendance',
  'guardian_contact',
  'feedback_resolution',
  'followup_intervention',
  'community_intervention',
  'mobilizer_workload',
];

const list = (value) => Array.isArray(value) ? value : [];
const attendanceByBeneficiary = (state, beneficiary, now) => {
  const sessions = new Map(list(state.attendanceSessions)
    .filter((session) => session.c === beneficiary.c && Number.isFinite(session.d) && session.d <= now)
    .map((session) => [session.id, session]));
  return uniqueAttendanceRecords(list(state.attendanceRecords)
    .filter((record) => record.bid === beneficiary.id && record.rid && sessions.has(record.sid)))
    .filter((record) => isValidAttendanceValue(record.present))
    .map((record) => ({
      type: 'attendance',
      id: record.rid,
      sessionId: record.sid,
      beneficiaryId: beneficiary.id,
      timestamp: sessions.get(record.sid).d,
      present: record.present === true || record.present === 1,
    }))
    .sort((a, b) => b.timestamp - a.timestamp || String(b.id).localeCompare(String(a.id)));
};
const feedbackEvidence = (record) => ({
  type: 'feedback',
  id: record.fid,
  beneficiaryId: record.b >= 0 ? record.b : null,
  communityId: record.c,
  timestamp: record.ts,
  category: categoryOf(record),
  outcome: record.o,
  status: 'open',
});
const visitEvidence = (record) => ({
  type: 'visit',
  id: record.vid,
  beneficiaryId: record.bid,
  timestamp: record.ts,
  outcome: record.res,
});
const followupEvidence = (record, now) => ({
  type: 'followup',
  id: record.id,
  beneficiaryId: record.bid,
  mobilizerId: record.mob,
  reason: record.reason,
  due: record.due,
  created: record.created,
  status: followUpStatus(record, now),
  daysOverdue: Math.max(0, Math.floor((now - record.due) / DAY)),
});

function hashFingerprint(value) {
  let first = 0x811c9dc5, second = 0x9e3779b9;
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  return `${(first >>> 0).toString(16).padStart(8, '0')}${(second >>> 0).toString(16).padStart(8, '0')}`;
}

function issueFingerprint(candidate) {
  const refs = [...candidate.evidence]
    .sort((a, b) => `${a.type}:${a.id}`.localeCompare(`${b.type}:${b.id}`));
  return JSON.stringify([
    candidate.category,
    candidate.entityType,
    candidate.entityId,
    candidate.issueKey,
    refs,
  ]);
}

function makeCandidate(candidate, existing, now) {
  if (!candidate.evidence.length || candidate.evidence.some((item) => item.id == null)) return null;
  const fingerprint = issueFingerprint(candidate);
  if (existing.some((item) => item.fingerprint === fingerprint)) return null;
  const predecessor = existing
    .filter((item) => item.category === candidate.category && item.entityType === candidate.entityType && item.entityId === candidate.entityId)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  return {
    id: `REC-${hashFingerprint(fingerprint)}`,
    fingerprint,
    category: candidate.category,
    entityType: candidate.entityType,
    entityId: candidate.entityId,
    ...(candidate.beneficiaryId != null ? { beneficiaryId: candidate.beneficiaryId } : {}),
    ...(candidate.communityId != null ? { communityId: candidate.communityId } : {}),
    ...(candidate.mobilizerId != null ? { mobilizerId: candidate.mobilizerId } : {}),
    title: candidate.title,
    explanation: candidate.explanation,
    titleKey: `recTitle_${candidate.category}`,
    explanationKey: candidate.explanationKey,
    messageParams: candidate.messageParams || {},
    suggestedAction: candidate.suggestedAction,
    suggestedActionKey: `recAction_${candidate.category}`,
    priority: candidate.priority,
    evidence: candidate.evidence,
    createdAt: now,
    status: 'New',
    reviewHistory: [],
    ...(predecessor ? { supersedes: predecessor.id } : {}),
  };
}

/**
 * Generate only evidence-backed recommendation candidates not already represented in state.
 * Matching fingerprints are suppressed for every review status, including Dismissed and Completed.
 */
export function generateRecommendations(state, now) {
  const beneficiaries = list(state?.beneficiaries);
  const records = {
    attendanceSessions: list(state?.attendanceSessions),
    attendanceRecords: list(state?.attendanceRecords),
    visits: uniqueVisits(list(state?.visits)),
    feedback: list(state?.feedback),
    followups: list(state?.followups),
    assignments: list(state?.mobilizerAssignments),
  };
  const existing = list(state?.recommendations);
  const candidates = [];
  const byBeneficiary = new Map(beneficiaries.map((beneficiary) => [beneficiary.id, beneficiary]));

  for (const beneficiary of beneficiaries) {
    const attendance = attendanceByBeneficiary(state || {}, beneficiary, now);
    const absenceStreak = attendance.findIndex((record) => record.present);
    const consecutiveAbsences = absenceStreak === -1 ? attendance.length : absenceStreak;
    const latestPresent = attendance.find((record) => record.present);
    const gapDays = latestPresent ? Math.floor((now - latestPresent.timestamp) / DAY) : null;
    if (consecutiveAbsences >= 3 || (gapDays >= 60 && consecutiveAbsences >= 2)) {
      const evidence = [...attendance.slice(0, consecutiveAbsences), ...(latestPresent ? [latestPresent] : [])];
      const issueKey = gapDays >= 90 ? 'gap_90_plus' : gapDays >= 60 ? 'gap_60_plus' : `absence_${consecutiveAbsences >= 5 ? '5_plus' : '3_4'}`;
      candidates.push({
        category: 'attendance',
        entityType: 'beneficiary',
        entityId: beneficiary.id,
        beneficiaryId: beneficiary.id,
        communityId: beneficiary.c,
        issueKey,
        title: 'Attendance intervention',
        explanation: gapDays >= 60
          ? `${beneficiary.n} has no recorded attendance for ${gapDays} days, with recent recorded absences.`
          : `${beneficiary.n} has ${consecutiveAbsences} consecutive recorded absences.`,
        explanationKey: gapDays >= 60 ? 'recExplain_attendanceGap' : 'recExplain_attendanceAbsence',
        messageParams: { beneficiary: beneficiary.n, days: gapDays || 0, count: consecutiveAbsences },
        suggestedAction: 'Review the attendance evidence and agree a support plan with the family.',
        priority: gapDays >= 90 || consecutiveAbsences >= 5 ? 'Critical' : 'High',
        evidence,
      });
    }

    const visits = records.visits
      .filter((visit) => visit.bid === beneficiary.id && visit.vid && Number.isFinite(visit.ts) && visit.ts <= now)
      .sort((a, b) => b.ts - a.ts);
    const failed = visits.filter((visit) => ['No answer', 'Not home'].includes(visit.res) && visit.ts >= now - 30 * DAY);
    const lastFailure = failed[0];
    const lastSuccess = visits.find((visit) => ['Met guardian', 'Phone answered'].includes(visit.res));
    if (failed.length >= 2 && (!lastSuccess || lastSuccess.ts < lastFailure.ts)) {
      const evidence = failed.slice(0, 4).map(visitEvidence);
      candidates.push({
        category: 'guardian_contact',
        entityType: 'beneficiary',
        entityId: beneficiary.id,
        beneficiaryId: beneficiary.id,
        communityId: beneficiary.c,
        issueKey: `unsuccessful_attempts_${evidence.map((item) => item.id).sort().join(',')}`,
        title: 'Guardian contact review',
        explanation: `${failed.length} recent contact attempts for ${beneficiary.n} were unsuccessful; no later successful contact is recorded.`,
        explanationKey: 'recExplain_guardianContact',
        messageParams: { beneficiary: beneficiary.n, count: failed.length },
        suggestedAction: 'Review the unsuccessful attempts and agree a suitable time or channel for renewed contact.',
        priority: failed.length >= 4 ? 'High' : 'Medium',
        evidence,
      });
    }

    const concerns = records.feedback.filter((record) => record.b === beneficiary.id && record.fid && isOpenConcern(record));
    const safety = concerns.filter(isSafetyRelated);
    if (safety.length) {
      const evidence = safety.map(feedbackEvidence);
      candidates.push({
        category: 'feedback_resolution',
        entityType: 'beneficiary',
        entityId: beneficiary.id,
        beneficiaryId: beneficiary.id,
        communityId: beneficiary.c,
        issueKey: `open_safety_${evidence.map((item) => item.id).sort().join(',')}`,
        title: 'Resolve open safety feedback',
        explanation: `${safety.length} unresolved safety concern${safety.length === 1 ? '' : 's'} for ${beneficiary.n} require review.`,
        explanationKey: 'recExplain_safetyFeedback',
        messageParams: { beneficiary: beneficiary.n, count: safety.length },
        suggestedAction: 'Review the safety report promptly and record the resolution through the existing feedback workflow.',
        priority: 'Critical',
        evidence,
      });
    }
    const byCategory = new Map();
    concerns.filter((record) => !isSafetyRelated(record)).forEach((record) => {
      const category = categoryOf(record);
      byCategory.set(category, [...(byCategory.get(category) || []), record]);
    });
    byCategory.forEach((items, category) => {
      if (items.length < 2) return;
      const evidence = items.map(feedbackEvidence);
      candidates.push({
        category: 'feedback_resolution',
        entityType: 'beneficiary',
        entityId: beneficiary.id,
        beneficiaryId: beneficiary.id,
        communityId: beneficiary.c,
        issueKey: `open_${category}_${evidence.map((item) => item.id).sort().join(',')}`,
        title: 'Resolve repeated feedback concerns',
        explanation: `${items.length} unresolved ${category} feedback concerns for ${beneficiary.n} remain open.`,
        explanationKey: 'recExplain_repeatedFeedback',
        messageParams: { beneficiary: beneficiary.n, count: items.length, category },
        suggestedAction: 'Review the feedback records and document an appropriate resolution.',
        priority: items.length >= 3 ? 'High' : 'Medium',
        evidence,
      });
    });

    const significantFollowups = records.followups.filter((followup) => {
      if (followup.bid !== beneficiary.id || !followup.id || !Number.isFinite(followup.due)) return false;
      const status = followUpStatus(followup, now);
      if (status === 'Completed') return false;
      const age = Number.isFinite(followup.created) ? Math.floor((now - followup.created) / DAY) : 0;
      return (status === 'Overdue' && now - followup.due >= 14 * DAY) || age >= 30;
    });
    if (significantFollowups.length) {
      const evidence = significantFollowups.map((followup) => followupEvidence(followup, now));
      const overdue = evidence.filter((item) => item.status === 'Overdue');
      const maxDaysOverdue = Math.max(0, ...overdue.map((item) => item.daysOverdue));
      const hasSafety = significantFollowups.some((followup) => followup.reason === 'safety');
      const maxOpenDays = Math.max(0, ...significantFollowups.map((followup) => Number.isFinite(followup.created) ? Math.floor((now - followup.created) / DAY) : 0));
      candidates.push({
        category: 'followup_intervention',
        entityType: 'beneficiary',
        entityId: beneficiary.id,
        beneficiaryId: beneficiary.id,
        communityId: beneficiary.c,
        issueKey: `${hasSafety ? 'safety_' : ''}${overdue.length ? `overdue_${maxDaysOverdue >= 30 ? '30_plus' : '14_29'}` : `open_${maxOpenDays >= 60 ? '60_plus' : '30_59'}`}_${evidence.map((item) => item.id).sort().join(',')}`,
        title: 'Review long-pending follow-ups',
        explanation: `${significantFollowups.length} follow-up${significantFollowups.length === 1 ? '' : 's'} for ${beneficiary.n} are overdue by at least 14 days or have remained open for 30 days.`,
        explanationKey: 'recExplain_followup',
        messageParams: { beneficiary: beneficiary.n, count: significantFollowups.length, days: maxDaysOverdue },
        suggestedAction: 'Review the follow-up record and decide whether to complete, reschedule, or reassign it.',
        priority: hasSafety && (maxDaysOverdue >= 30 || maxOpenDays >= 60) ? 'Critical' : hasSafety || maxDaysOverdue >= 14 ? 'High' : 'Medium',
        evidence,
      });
    }
  }

  const communityFeedback = new Map();
  records.feedback.filter((record) => record.b < 0 && record.fid && isOpenConcern(record)).forEach((record) => {
    communityFeedback.set(record.c, [...(communityFeedback.get(record.c) || []), record]);
  });
  communityFeedback.forEach((items, communityId) => {
    const safety = items.filter(isSafetyRelated);
    if (safety.length) {
      const evidence = safety.map(feedbackEvidence);
      candidates.push({
        category: 'feedback_resolution',
        entityType: 'community',
        entityId: communityId,
        communityId,
        issueKey: `community_safety_${evidence.map((item) => item.id).sort().join(',')}`,
        title: 'Resolve community safety feedback',
        explanation: `${safety.length} unresolved safety concern${safety.length === 1 ? '' : 's'} reported for this community require review.`,
        explanationKey: 'recExplain_communitySafetyFeedback',
        messageParams: { count: safety.length },
        suggestedAction: 'Review the community safety reports and document an appropriate response.',
        priority: 'Critical',
        evidence,
      });
    }
    const byCategory = new Map();
    items.filter((record) => !isSafetyRelated(record)).forEach((record) => {
      const category = categoryOf(record);
      byCategory.set(category, [...(byCategory.get(category) || []), record]);
    });
    byCategory.forEach((recordsForCategory, category) => {
      if (recordsForCategory.length < 2) return;
      const evidence = recordsForCategory.map(feedbackEvidence);
      candidates.push({
        category: 'feedback_resolution',
        entityType: 'community',
        entityId: communityId,
        communityId,
        issueKey: `community_${category}_${evidence.map((item) => item.id).sort().join(',')}`,
        title: 'Resolve repeated community feedback',
        explanation: `${recordsForCategory.length} unresolved ${category} feedback concerns were recorded for this community.`,
        explanationKey: 'recExplain_communityFeedback',
        messageParams: { count: recordsForCategory.length, category },
        suggestedAction: 'Review the community feedback records and agree a documented response.',
        priority: recordsForCategory.length >= 3 ? 'High' : 'Medium',
        evidence,
      });
    });
  });

  const issueByCommunity = new Map();
  candidates.filter((candidate) => candidate.entityType === 'beneficiary').forEach((candidate) => {
    const beneficiary = byBeneficiary.get(candidate.beneficiaryId);
    if (!beneficiary) return;
    const communityId = beneficiary.c;
    const community = issueByCommunity.get(communityId) || new Map();
    community.set(candidate.beneficiaryId, [...(community.get(candidate.beneficiaryId) || []), candidate]);
    issueByCommunity.set(communityId, community);
  });
  candidates.filter((candidate) => candidate.entityType === 'community' && candidate.category === 'feedback_resolution')
    .forEach((candidate) => {
      if (!issueByCommunity.has(candidate.communityId)) issueByCommunity.set(candidate.communityId, new Map());
    });
  issueByCommunity.forEach((byId, communityId) => {
    const people = [...byId.entries()];
    const standaloneFeedback = candidates.filter((candidate) => candidate.entityType === 'community'
      && candidate.communityId === communityId && candidate.category === 'feedback_resolution');
    const categories = new Set([
      ...people.flatMap(([, items]) => items.map((item) => item.category)),
      ...standaloneFeedback.map((item) => item.messageParams.category || 'feedback_resolution'),
    ]);
    const feedbackRefs = standaloneFeedback.flatMap((item) => item.evidence);
    const feedbackCount = new Set(feedbackRefs.map((item) => item.id)).size;
    if (people.length < 3 && !(people.length >= 2 && (categories.size >= 2 || feedbackCount > 0)) && feedbackCount < 3) return;
    const evidence = [...people.flatMap(([, items]) => items.flatMap((item) => item.evidence)), ...feedbackRefs];
    const uniqueEvidence = [...new Map(evidence.map((item) => [`${item.type}:${item.id}`, item])).values()];
    const safety = uniqueEvidence.some((item) => item.type === 'feedback' && item.category === 'safety');
    const issueCount = people.length + feedbackCount;
    candidates.push({
      category: 'community_intervention',
      entityType: 'community',
      entityId: communityId,
      communityId,
      issueKey: `multi_issue_${people.map(([id]) => id).sort((a, b) => a - b).join(',')}_${uniqueEvidence.map((item) => item.id).sort().join(',')}`,
      title: 'Review community engagement pattern',
      explanation: `${issueCount} evidence-backed engagement issues in this community span ${categories.size} recommendation categories.`,
      explanationKey: 'recExplain_community',
      messageParams: { count: issueCount, categories: categories.size },
      suggestedAction: 'Review the linked records with the community team and agree a coordinated response.',
      priority: safety || people.length >= 5 ? 'Critical' : 'High',
      evidence: uniqueEvidence,
    });
  });

  const assignedMobilizers = list(state?.mobilizers).map((mobilizer) => {
    const assignments = records.assignments.filter((assignment) => assignment.mob === mobilizer.i && !assignment.endedAt && assignment.id);
    const assignedBeneficiaries = beneficiaries.filter((beneficiary) => beneficiary.mob === mobilizer.i);
    const pending = records.followups.filter((followup) => followup.mob === mobilizer.i && followup.state !== 'completed' && followup.id);
    const overdue = pending.filter((followup) => followUpStatus(followup, now) === 'Overdue');
    return { mobilizer, assignments, assignedBeneficiaries, pending, overdue };
  }).filter((item) => item.assignments.length && item.assignedBeneficiaries.length);
  if (assignedMobilizers.length >= 3) {
    const median = (values) => {
      const ordered = [...values].sort((a, b) => a - b);
      return ordered[Math.floor((ordered.length - 1) / 2)];
    };
    const pendingMedian = median(assignedMobilizers.map((item) => item.pending.length));
    const overdueMedian = median(assignedMobilizers.map((item) => item.overdue.length));
    assignedMobilizers.forEach(({ mobilizer, assignedBeneficiaries, pending, overdue }) => {
      const pendingImbalance = pending.length >= 5 && pending.length >= pendingMedian + 3 && pending.length >= Math.max(5, pendingMedian * 2);
      const overdueImbalance = overdue.length >= 3 && overdue.length >= overdueMedian + 2 && overdue.length >= Math.max(3, overdueMedian * 2);
      if (!pendingImbalance && !overdueImbalance) return;
      const significant = overdueImbalance ? overdue : pending;
      const peerEvidence = assignedMobilizers.flatMap((peer) => [
        ...peer.assignments.map((assignment) => ({
          type: 'assignment',
          id: assignment.id,
          mobilizerId: peer.mobilizer.i,
          communityId: assignment.community,
          timestamp: assignment.assignedAt,
        })),
        ...peer.assignedBeneficiaries.map((beneficiary) => ({ type: 'beneficiary', id: beneficiary.id, mobilizerId: peer.mobilizer.i })),
        ...peer.pending.map((followup) => followupEvidence(followup, now)),
      ]);
      candidates.push({
        category: 'mobilizer_workload',
        entityType: 'mobilizer',
        entityId: mobilizer.i,
        mobilizerId: mobilizer.i,
        issueKey: `workload_${pendingImbalance ? 'pending' : ''}_${overdueImbalance ? 'overdue' : ''}_medians_${pendingMedian}_${overdueMedian}_${significant.map((item) => item.id).sort().join(',')}`,
        title: 'Review mobilizer workload',
        explanation: `${mobilizer.n} has ${pending.length} pending follow-ups (peer median ${pendingMedian}), including ${overdue.length} overdue (peer median ${overdueMedian}), across ${assignedBeneficiaries.length} assigned beneficiaries.`,
        explanationKey: 'recExplain_workload',
        messageParams: { mobilizer: mobilizer.n, pending: pending.length, overdue: overdue.length, assigned: assignedBeneficiaries.length, pendingMedian, overdueMedian },
        suggestedAction: 'Review assignments and follow-up coverage with the mobilizer before deciding on any changes.',
        priority: overdueImbalance ? 'High' : 'Medium',
        evidence: peerEvidence,
      });
    });
  }

  const generated = [];
  candidates.forEach((candidate) => {
    const recommendation = makeCandidate(candidate, [...existing, ...generated], now);
    if (recommendation) generated.push(recommendation);
  });
  return generated;
}
