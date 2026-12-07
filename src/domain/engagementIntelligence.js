// Explainable engagement indicators derived from existing Sarthi records.
import { DAY } from '../config/constants.js';
import { followUpStatus } from './followup.js';
import { isOpenConcern, isSafetyRelated, withFeedbackRisk } from './feedback.js';
import { assessRisk } from './risk.js';
import { isValidAttendanceValue, uniqueAttendanceRecords, uniqueVisits } from './intelligenceRecords.js';

const RECENT_SESSIONS = 4;
const RECENT_DAYS = 30;
const ATTENDANCE_GAP_DAYS = 30;
const LONG_ATTENDANCE_GAP_DAYS = 60;
const SUCCESSFUL_CONTACTS = new Set(['Met guardian', 'Phone answered']);
const COMPLETED_VISITS = new Set(['Met guardian', 'Met child', 'Phone answered']);

const list = (value) => Array.isArray(value) ? value : [];
const byNewest = (a, b) => b.ts - a.ts || String(a.id || '').localeCompare(String(b.id || ''));
const evidence = (type, id, extra = {}) => id == null ? null : { type, id, ...extra };

function attendanceFor(state, beneficiary) {
  const sessions = list(state.attendanceSessions)
    .filter((session) => session.c === beneficiary.c && Number.isFinite(session.d))
    .sort((a, b) => b.d - a.d || String(b.id).localeCompare(String(a.id)));
  const sessionById = new Map(sessions.map((session) => [session.id, session]));
  const linkedRecords = list(state.attendanceRecords)
    .filter((record) => record.bid === beneficiary.id && sessionById.has(record.sid));
  const records = uniqueAttendanceRecords(linkedRecords)
    .filter((record) => isValidAttendanceValue(record.present))
    .map((record) => {
      const session = sessionById.get(record.sid);
      return { id: record.rid, sid: record.sid, ts: session.d, present: record.present === true || record.present === 1 };
    })
    .sort((a, b) => b.ts - a.ts);
  if (records.length) return records;
  if (linkedRecords.length) return [];

  const history = list(beneficiary.hs)
    .filter((entry) => Number.isFinite(entry.d) && (entry.v === 0 || entry.v === 1 || typeof entry.v === 'boolean'))
    .map((entry) => ({ id: null, sid: null, ts: entry.d, present: entry.v === 1 || entry.v === true }))
    .sort((a, b) => b.ts - a.ts);
  if (history.length) return history;
  return list(beneficiary.a).map((value, index, values) => ({
    id: null,
    sid: null,
    ts: null,
    present: value === 1 || value === true,
    sequence: values.length - index,
  })).reverse();
}

const attendanceRefs = (entries) => entries.map((entry) => evidence('attendance', entry.id, {
  ...(entry.sid ? { sessionId: entry.sid } : {}),
  ...(Number.isFinite(entry.ts) ? { timestamp: entry.ts } : {}),
})).filter(Boolean);

function recordRefs(records, type, idKey) {
  return records.map((record) => evidence(type, record[idKey])).filter(Boolean);
}

/**
 * Assess one beneficiary without mutating state or the beneficiary's risk score.
 * The signal rules use the latest four recorded sessions, 30/60-day attendance gaps,
 * open follow-ups/concerns and recent contacts. Contact and visit evidence can offset
 * at most two caution points; safety, high-risk, long-gap and overdue-safety signals
 * remain Critical regardless of that offset.
 */
export function assessBeneficiaryEngagement(state, beneficiaryId, now) {
  const beneficiary = list(state?.beneficiaries).find((b) => b.id === beneficiaryId);
  if (!beneficiary) return null;

  const attendance = attendanceFor(state || {}, beneficiary);
  const recentAttendance = attendance.slice(0, RECENT_SESSIONS);
  const consecutiveAbsences = attendance.slice(0, RECENT_SESSIONS).findIndex((entry) => entry.present);
  const absenceStreak = consecutiveAbsences === -1 ? recentAttendance.length : consecutiveAbsences;
  const recordedCount = recentAttendance.length;
  const attendanceRate = recordedCount
    ? Math.round((recentAttendance.filter((entry) => entry.present).length / recordedCount) * 100)
    : null;
  const lastPresent = attendance.find((entry) => entry.present && Number.isFinite(entry.ts));
  const attendanceGapDays = lastPresent ? Math.max(0, Math.floor((now - lastPresent.ts) / DAY)) : null;

  const visits = uniqueVisits(list(state?.visits)).filter((visit) => visit.bid === beneficiaryId && Number.isFinite(visit.ts) && visit.ts <= now);
  const recentVisits = visits.filter((visit) => visit.ts >= now - RECENT_DAYS * DAY).sort(byNewest);
  const successfulContacts = recentVisits.filter((visit) => SUCCESSFUL_CONTACTS.has(visit.res));
  const overdueFollowups = list(state?.followups).filter((followup) =>
    followup.bid === beneficiaryId && followUpStatus(followup, now) === 'Overdue');
  const overdueSafetyFollowups = overdueFollowups.filter((followup) => followup.reason === 'safety');
  const concerns = list(state?.feedback).filter((feedback) => feedback.b === beneficiaryId && isOpenConcern(feedback));
  const safetyConcerns = concerns.filter(isSafetyRelated);

  const riskBeneficiary = withFeedbackRisk({ ...(state || {}), beneficiaries: [beneficiary] }, now)[0];
  const risk = assessRisk(riskBeneficiary, now);
  const caution = [];
  const positive = [];
  const addCaution = (code, points, explanation, refs = []) => caution.push({ code, points, explanation, evidence: refs });
  const addPositive = (code, explanation, refs = []) => positive.push({ code, points: -1, explanation, evidence: refs });

  if (recordedCount >= 3 && attendanceRate < 50) {
    addCaution('low_recent_attendance', 2, `Attendance was ${attendanceRate}% across the latest ${recordedCount} recorded sessions.`, attendanceRefs(recentAttendance));
  } else if (recordedCount) {
    positive.push({
      code: 'recent_attendance',
      points: 0,
      explanation: `Attendance was ${attendanceRate}% across the latest ${recordedCount} recorded sessions.`,
      evidence: attendanceRefs(recentAttendance),
    });
  }
  if (absenceStreak >= 3) {
    addCaution('repeated_absences', 2, `${absenceStreak} consecutive absences appear in the latest recorded sessions.`, attendanceRefs(attendance.slice(0, absenceStreak)));
  } else if (absenceStreak === 2) {
    addCaution('consecutive_absences', 1, 'The latest two recorded sessions were missed.', attendanceRefs(attendance.slice(0, 2)));
  }
  if (attendanceGapDays != null && attendanceGapDays >= LONG_ATTENDANCE_GAP_DAYS) {
    addCaution('long_attendance_gap', 3, `No recorded attendance for ${attendanceGapDays} days.`, attendanceRefs([lastPresent]));
  } else if (attendanceGapDays != null && attendanceGapDays >= ATTENDANCE_GAP_DAYS) {
    addCaution('attendance_gap', 2, `No recorded attendance for ${attendanceGapDays} days.`, attendanceRefs([lastPresent]));
  }
  if (safetyConcerns.length) {
    addCaution('unresolved_safety_concern', 3, `${safetyConcerns.length} unresolved safety-related concern${safetyConcerns.length === 1 ? '' : 's'} remain.`, recordRefs(safetyConcerns, 'feedback', 'fid'));
  } else if (concerns.length >= 2) {
    addCaution('repeated_unresolved_concerns', 1, `${concerns.length} unresolved feedback concerns remain.`, recordRefs(concerns, 'feedback', 'fid'));
  } else if (concerns.length === 1) {
    addCaution('unresolved_concern', 1, 'One unresolved feedback concern remains.', recordRefs(concerns, 'feedback', 'fid'));
  }
  if (overdueFollowups.length) {
    const points = overdueFollowups.length >= 2 ? 2 : 1;
    addCaution('overdue_followups', points, `${overdueFollowups.length} follow-up${overdueFollowups.length === 1 ? '' : 's'} are overdue.`, recordRefs(overdueFollowups, 'followup', 'id'));
  }
  if (risk.level === 'High') {
    addCaution('high_existing_risk', 2, `The existing risk engine reports High risk (score ${risk.score}); this is contextual evidence, not a changed risk value.`);
  } else if (risk.level === 'Medium') {
    addCaution('medium_existing_risk', 1, `The existing risk engine reports Medium risk (score ${risk.score}); this is contextual evidence, not a changed risk value.`);
  } else {
    positive.push({ code: 'low_existing_risk', points: 0, explanation: `The existing risk engine reports Low risk (score ${risk.score}); engagement remains a separate assessment.`, evidence: [] });
  }
  if (recentVisits.length) {
    addPositive('recent_field_visit', `${recentVisits.length} field visit${recentVisits.length === 1 ? '' : 's'} recorded in the last ${RECENT_DAYS} days.`, recordRefs(recentVisits, 'visit', 'vid'));
  }
  if (successfulContacts.length) {
    addPositive('successful_guardian_contact', `${successfulContacts.length} successful guardian contact${successfulContacts.length === 1 ? '' : 's'} recorded in the last ${RECENT_DAYS} days.`, recordRefs(successfulContacts, 'visit', 'vid'));
  }

  const positiveOffset = Math.min(2, positive.filter((item) => item.points < 0).length);
  const score = Math.max(0, caution.reduce((sum, item) => sum + item.points, 0) - positiveOffset);
  const critical = safetyConcerns.length > 0
    || overdueSafetyFollowups.length > 0
    || attendanceGapDays >= LONG_ATTENDANCE_GAP_DAYS
    || risk.level === 'High';
  const hasActivityEvidence = attendance.length > 0 || visits.length > 0 || concerns.length > 0 || overdueFollowups.length > 0;
  const level = critical ? 'Critical' : score >= 3 ? 'Declining' : score > 0 || !hasActivityEvidence ? 'Watch' : 'Stable';
  const reasons = [...caution, ...positive];
  if (!attendance.length) {
    reasons.push({ code: 'attendance_data_unavailable', points: 0, explanation: 'No linked attendance history is available; attendance-based conclusions are limited.', evidence: [] });
  }
  if (!reasons.length) {
    reasons.push({ code: 'no_concerning_signals', points: 0, explanation: 'No attendance, contact, follow-up, or unresolved-feedback warning signals were found in the available records.', evidence: [] });
  }
  if (overdueSafetyFollowups.length) {
    reasons.push({ code: 'overdue_safety_followup', points: 0, explanation: 'At least one overdue follow-up is specifically about safety.', evidence: recordRefs(overdueSafetyFollowups, 'followup', 'id') });
  }

  return {
    beneficiaryId,
    level,
    score,
    assessedAt: now,
    signals: {
      attendance: { observedSessions: attendance.length, recentSessions: recordedCount, attendanceRate, absenceStreak, attendanceGapDays },
      recentVisits: recentVisits.length,
      successfulGuardianContacts: successfulContacts.length,
      overdueFollowups: overdueFollowups.length,
      unresolvedConcerns: concerns.length,
      unresolvedSafetyConcerns: safetyConcerns.length,
      existingRisk: { score: risk.score, level: risk.level },
    },
    reasons,
  };
}

function communityAttendanceTrend(state, communityId) {
  const sessions = list(state.attendanceSessions)
    .filter((session) => session.c === communityId && Number.isFinite(session.d))
    .sort((a, b) => b.d - a.d || String(b.id).localeCompare(String(a.id)))
    .slice(0, RECENT_SESSIONS * 2);
  if (sessions.length < RECENT_SESSIONS * 2) {
    return { direction: 'insufficient_data', recentRate: null, previousRate: null, changePercentagePoints: null, evidence: { recentSessionIds: [], previousSessionIds: [], attendanceRecordIds: [] } };
  }
  const recentSessions = sessions.slice(0, RECENT_SESSIONS);
  const previousSessions = sessions.slice(RECENT_SESSIONS);
  const ratesFor = (period) => {
    const ids = new Set(period.map((session) => session.id));
    const records = uniqueAttendanceRecords(list(state.attendanceRecords))
      .filter((record) => ids.has(record.sid) && isValidAttendanceValue(record.present));
    return { records, rate: records.length ? (records.filter((record) => record.present === true || record.present === 1).length / records.length) * 100 : null };
  };
  const recent = ratesFor(recentSessions), previous = ratesFor(previousSessions);
  if (!recent.records.length || !previous.records.length) {
    return { direction: 'insufficient_data', recentRate: null, previousRate: null, changePercentagePoints: null, evidence: { recentSessionIds: recentSessions.map((s) => s.id), previousSessionIds: previousSessions.map((s) => s.id), attendanceRecordIds: [...recent.records, ...previous.records].map((r) => r.rid).filter(Boolean) } };
  }
  const recentRate = Math.round(recent.rate), previousRate = Math.round(previous.rate);
  const changePercentagePoints = recentRate - previousRate;
  return {
    direction: changePercentagePoints < 0 ? 'declining' : changePercentagePoints > 0 ? 'improving' : 'stable',
    recentRate,
    previousRate,
    changePercentagePoints,
    evidence: {
      recentSessionIds: recentSessions.map((session) => session.id),
      previousSessionIds: previousSessions.map((session) => session.id),
      attendanceRecordIds: [...recent.records, ...previous.records].map((record) => record.rid).filter(Boolean),
    },
  };
}

/** Community indicators are derived from linked records; trend direction requires two recorded four-session periods. */
export function communityEngagementIndicators(state, communityId, now) {
  const beneficiaries = list(state?.beneficiaries).filter((beneficiary) => beneficiary.c === communityId);
  const assessments = beneficiaries.map((beneficiary) => assessBeneficiaryEngagement(state, beneficiary.id, now)).filter(Boolean);
  const activeIds = new Set();
  const activeAttendanceRefs = [];
  assessments.forEach((assessment) => {
    if (assessment.signals.attendance.attendanceRate == null) return;
    const beneficiary = beneficiaries.find((item) => item.id === assessment.beneficiaryId);
    const recent = attendanceFor(state || {}, beneficiary).slice(0, RECENT_SESSIONS);
    if (recent.some((entry) => entry.present)) {
      activeIds.add(beneficiary.id);
      activeAttendanceRefs.push(...attendanceRefs(recent.filter((entry) => entry.present)));
    }
  });

  const repeats = beneficiaries.map((beneficiary) => {
    const records = attendanceFor(state || {}, beneficiary).slice(0, RECENT_SESSIONS);
    const streak = records.findIndex((entry) => entry.present);
    const count = streak === -1 ? records.length : streak;
    return count >= 3 ? { beneficiaryId: beneficiary.id, consecutiveAbsences: count, evidence: attendanceRefs(records.slice(0, count)) } : null;
  }).filter(Boolean);
  const concerns = list(state?.feedback).filter((feedback) => feedback.c === communityId && isOpenConcern(feedback));
  const overdue = list(state?.followups).filter((followup) => {
    const beneficiary = beneficiaries.find((item) => item.id === followup.bid);
    return beneficiary && followUpStatus(followup, now) === 'Overdue';
  });
  const levels = { Stable: 0, Watch: 0, Declining: 0, Critical: 0 };
  assessments.forEach((assessment) => { levels[assessment.level]++; });

  return {
    communityId,
    totalEnrolled: beneficiaries.length,
    activeParticipation: {
      beneficiaries: activeIds.size,
      rate: beneficiaries.length ? Math.round((activeIds.size / beneficiaries.length) * 100) : 0,
      evidence: activeAttendanceRefs,
    },
    attendanceDecline: communityAttendanceTrend(state || {}, communityId),
    repeatedAbsences: { beneficiaries: repeats.length, records: repeats },
    unresolvedConcerns: { count: concerns.length, evidence: recordRefs(concerns, 'feedback', 'fid') },
    overdueFollowups: { count: overdue.length, evidence: recordRefs(overdue, 'followup', 'id') },
    engagementLevels: levels,
  };
}

function mobilizerWorkload(state, mobilizer, now) {
  const beneficiaries = list(state.beneficiaries);
  const assignments = list(state.mobilizerAssignments).filter((assignment) => assignment.mob === mobilizer.i && !assignment.endedAt);
  const assignedBeneficiaries = beneficiaries.filter((beneficiary) => beneficiary.mob === mobilizer.i);
  const visits = uniqueVisits(list(state.visits)).filter((visit) => visit.mob === mobilizer.i);
  const completedVisits = visits.filter((visit) => COMPLETED_VISITS.has(visit.res));
  const followups = list(state.followups).filter((followup) => followup.mob === mobilizer.i);
  const pendingFollowups = followups.filter((followup) => followup.state !== 'completed');
  const overdueFollowups = pendingFollowups.filter((followup) => followUpStatus(followup, now) === 'Overdue');
  const communityIds = [...new Set(assignments.map((assignment) => assignment.community))];
  const communityCoverage = communityIds.map((communityId) => ({
    communityId,
    assigned: true,
    completedVisits: completedVisits.filter((visit) => beneficiaries.find((beneficiary) => beneficiary.id === visit.bid)?.c === communityId).length,
  }));
  return {
    mobilizerId: mobilizer.i,
    assignedBeneficiaries: assignedBeneficiaries.length,
    assignedBeneficiaryIds: assignedBeneficiaries.map((beneficiary) => beneficiary.id),
    completedVisits: completedVisits.length,
    completedVisitIds: completedVisits.map((visit) => visit.vid).filter(Boolean),
    pendingFollowups: pendingFollowups.length,
    pendingFollowupIds: pendingFollowups.map((followup) => followup.id).filter(Boolean),
    overdueFollowups: overdueFollowups.length,
    overdueFollowupIds: overdueFollowups.map((followup) => followup.id).filter(Boolean),
    workload: { pendingFollowups: pendingFollowups.length, overdueFollowups: overdueFollowups.length, assignedBeneficiaries: assignedBeneficiaries.length },
    communityCoverage,
  };
}

/** Return one mobilizer's record-derived workload, or null for an unknown mobilizer. */
export function mobilizerWorkloadIntelligence(state, mobilizerId, now) {
  const mobilizer = list(state?.mobilizers).find((item) => item.i === Number(mobilizerId));
  return mobilizer ? mobilizerWorkload(state || {}, mobilizer, now) : null;
}

/** Comparable workload counts for every mobilizer; deliberately does not rank or score them. */
export function mobilizerWorkloadDistribution(state, now) {
  const mobilizers = list(state?.mobilizers).map((mobilizer) => mobilizerWorkload(state || {}, mobilizer, now));
  return {
    mobilizers,
    totals: mobilizers.reduce((totals, item) => ({
      assignedBeneficiaries: totals.assignedBeneficiaries + item.assignedBeneficiaries,
      completedVisits: totals.completedVisits + item.completedVisits,
      pendingFollowups: totals.pendingFollowups + item.pendingFollowups,
      overdueFollowups: totals.overdueFollowups + item.overdueFollowups,
    }), { assignedBeneficiaries: 0, completedVisits: 0, pendingFollowups: 0, overdueFollowups: 0 }),
  };
}
