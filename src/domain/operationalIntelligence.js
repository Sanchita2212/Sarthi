import { FIELD_MAP } from '../config/constants.js';
import { addDays, daysBetween, startOfDay } from './dates.js';
import { followUpStatus } from './followup.js';
import { categoryOf, isOpenConcern, isSafetyRelated } from './feedback.js';
import { mobilizerWorkloadIntelligence } from './engagementIntelligence.js';
import { isValidAttendanceValue, uniqueAttendanceRecords, uniqueVisits } from './intelligenceRecords.js';

const PERIOD_DAYS = 30;
const MIN_SESSIONS_PER_PERIOD = 2;
const LONG_ATTENDANCE_GAP_DAYS = 60;
const REPEATED_ABSENCE_COUNT = 3;
const OVERDUE_ACCUMULATION_COUNT = 3;
const MIN_REPEATED_CONCERNS = 2;
const SUCCESSFUL_VISITS = new Set(['Met guardian', 'Met child', 'Phone answered']);
const SUCCESSFUL_CONTACTS = new Set(['Met guardian', 'Phone answered']);
const UNSUCCESSFUL_VISITS = new Set(['Not home', 'No answer']);

const list = (value) => Array.isArray(value) ? value : [];
const finite = (value) => Number.isFinite(value);
const asPresent = (value) => value === 1 || value === true;
const sortNewest = (a, b) => b.timestamp - a.timestamp || String(b.id).localeCompare(String(a.id));
const within = (timestamp, period) => finite(timestamp) && timestamp >= period.start && timestamp < period.end;
const percentage = (numerator, denominator) => denominator ? Math.round((numerator / denominator) * 100) : null;

function periodsFor(now) {
  if (!finite(now)) return null;
  const end = addDays(startOfDay(now), 1);
  const currentStart = addDays(end, -PERIOD_DAYS);
  return {
    previous: { key: 'previous', start: addDays(currentStart, -PERIOD_DAYS), end: currentStart },
    current: { key: 'current', start: currentStart, end },
  };
}

function datePeriods(periods) {
  return periods ? {
    previous: { start: periods.previous.start, end: periods.previous.end },
    current: { start: periods.current.start, end: periods.current.end },
  } : null;
}

function ref(type, id, details = {}) {
  return id == null ? null : { type, id, ...details };
}

function attendanceRef(record, periodKey = null) {
  return ref('attendance', record.id, {
    sessionId: record.sessionId,
    timestamp: record.timestamp,
    beneficiaryId: record.beneficiaryId,
    communityId: record.communityId,
    present: record.present,
    supportCode: record.present ? 'present_attendance' : 'absence_attendance',
    ...(periodKey ? { periodKey } : {}),
  });
}

function sessionAttendance(state, communityId, now) {
  const sessions = list(state?.attendanceSessions)
    .filter((session) => session.c === communityId && finite(session.d) && session.d < addDays(startOfDay(now), 1));
  const sessionById = new Map(sessions.map((session) => [session.id, session]));
  const beneficiaries = new Map(list(state?.beneficiaries).map((beneficiary) => [beneficiary.id, beneficiary]));
  const records = [];
  let missingRecordIds = 0;
  let missingBeneficiaryReferences = 0;
  let invalidRecords = 0;
  uniqueAttendanceRecords(list(state?.attendanceRecords)).forEach((record) => {
    const session = sessionById.get(record.sid);
    if (!session) return;
    if (!isValidAttendanceValue(record.present)) {
      invalidRecords++;
      return;
    }
    if (record.rid == null) missingRecordIds++;
    if (record.bid == null || !beneficiaries.has(record.bid)) missingBeneficiaryReferences++;
    records.push({
      id: record.rid,
      sessionId: record.sid,
      timestamp: session.d,
      beneficiaryId: record.bid,
      beneficiaryName: beneficiaries.get(record.bid)?.n || null,
      communityId,
      present: asPresent(record.present),
    });
  });
  return { sessions, records, beneficiaries, missingRecordIds, missingBeneficiaryReferences, invalidRecords };
}

function participationPeriod(records, sessions, period) {
  const periodSessions = sessions.filter((session) => within(session.d, period));
  const sessionIds = new Set(periodSessions.map((session) => session.id));
  const periodRecords = records.filter((record) => sessionIds.has(record.sessionId));
  const presentRecords = periodRecords.filter((record) => record.present);
  const presentBeneficiaries = new Set(presentRecords.map((record) => record.beneficiaryId).filter((id) => id != null));
  return {
    start: period.start,
    end: period.end,
    sessions: periodSessions.length,
    records: periodRecords.length,
    presentRecords: presentRecords.length,
    participatingBeneficiaries: presentBeneficiaries.size,
    rate: percentage(presentRecords.length, periodRecords.length),
    evidence: periodRecords.map((record) => attendanceRef(record, period.key)).filter(Boolean),
  };
}

function participationTrend(data, periods) {
  if (!periods) return { direction: 'insufficient_data', changePercentagePoints: null, previous: null, current: null, evidence: [] };
  const previous = participationPeriod(data.records, data.sessions, periods.previous);
  const current = participationPeriod(data.records, data.sessions, periods.current);
  if (previous.sessions < MIN_SESSIONS_PER_PERIOD || current.sessions < MIN_SESSIONS_PER_PERIOD
    || previous.rate == null || current.rate == null) {
    return {
      direction: 'insufficient_data',
      changePercentagePoints: null,
      previous,
      current,
      evidence: [...previous.evidence, ...current.evidence],
    };
  }
  const changePercentagePoints = current.rate - previous.rate;
  return {
    direction: changePercentagePoints > 0 ? 'improving' : changePercentagePoints < 0 ? 'declining' : 'stable',
    changePercentagePoints,
    previous,
    current,
    evidence: [...previous.evidence, ...current.evidence],
  };
}

function attendanceGaps(data, now) {
  const byBeneficiary = new Map();
  data.records.forEach((record) => {
    if (record.beneficiaryId == null || !data.beneficiaries.has(record.beneficiaryId)) return;
    byBeneficiary.set(record.beneficiaryId, [...(byBeneficiary.get(record.beneficiaryId) || []), record]);
  });
  const affected = [];
  byBeneficiary.forEach((records, beneficiaryId) => {
    const ordered = [...records].sort(sortNewest);
    const firstPresent = ordered.findIndex((record) => record.present);
    const absenceCount = firstPresent < 0 ? ordered.length : firstPresent;
    const lastPresent = firstPresent < 0 ? null : ordered[firstPresent];
    const gapDays = lastPresent ? Math.max(0, daysBetween(lastPresent.timestamp, now)) : null;
    const repeated = absenceCount >= REPEATED_ABSENCE_COUNT;
    const prolonged = gapDays >= LONG_ATTENDANCE_GAP_DAYS && absenceCount > 0;
    if (!repeated && !prolonged) return;
    const beneficiary = data.beneficiaries.get(beneficiaryId);
    const evidence = ordered.slice(0, absenceCount).map((record) => attendanceRef(record)).filter(Boolean);
    if (prolonged && lastPresent) {
      evidence.push({ ...attendanceRef(lastPresent), supportCode: 'last_present_before_gap' });
    }
    affected.push({
      beneficiaryId,
      beneficiaryName: beneficiary?.n || null,
      repeatedAbsences: repeated ? absenceCount : 0,
      gapDays,
      prolonged,
      evidence,
    });
  });
  affected.sort((a, b) => Number(b.prolonged) - Number(a.prolonged) || b.repeatedAbsences - a.repeatedAbsences || String(a.beneficiaryName).localeCompare(String(b.beneficiaryName)));
  return {
    affectedBeneficiaries: affected.length,
    pattern: affected.length > 1 ? 'multiple' : affected.length === 1 ? 'isolated' : 'none',
    prolongedBeneficiaries: affected.filter((item) => item.prolonged).length,
    repeatedAbsenceBeneficiaries: affected.filter((item) => item.repeatedAbsences > 0).length,
    records: affected,
    evidence: affected.flatMap((item) => item.evidence),
  };
}

function feedbackForCommunity(state, communityId, beneficiaries, now) {
  return list(state?.feedback).filter((record) => {
    const linkedCommunity = record.b >= 0 ? beneficiaries.get(record.b)?.c : null;
    return (record.c === communityId || linkedCommunity === communityId)
      && isOpenConcern(record)
      && (!finite(record.ts) || record.ts <= now);
  });
}

function unresolvedConcernGroups(feedback, beneficiaries, now) {
  const groups = new Map();
  feedback.forEach((record) => {
    const category = categoryOf(record);
    const group = groups.get(category) || { category, count: 0, beneficiaryIds: new Set(), oldestDaysOpen: null, evidence: [], safety: false };
    group.count++;
    if (record.b >= 0) group.beneficiaryIds.add(record.b);
    const daysOpen = finite(record.ts) ? Math.max(0, daysBetween(record.ts, now)) : null;
    if (daysOpen != null) group.oldestDaysOpen = Math.max(group.oldestDaysOpen || 0, daysOpen);
    const linkedCommunity = record.b >= 0 ? beneficiaries.get(record.b)?.c : null;
    const item = ref('feedback', record.fid, {
      timestamp: record.ts,
      beneficiaryId: record.b >= 0 ? record.b : null,
      beneficiaryName: record.b >= 0 ? beneficiaries.get(record.b)?.n || null : null,
      communityId: record.c || linkedCommunity,
      category,
      outcome: record.o,
      daysOpen,
      supportCode: 'unresolved_feedback',
    });
    if (item) group.evidence.push(item);
    group.safety = group.safety || isSafetyRelated(record);
    groups.set(category, group);
  });
  return [...groups.values()].map(({ beneficiaryIds, ...group }) => ({
    ...group,
    affectedBeneficiaries: beneficiaryIds.size,
    repeated: group.count >= MIN_REPEATED_CONCERNS,
    evidence: group.evidence.sort(sortNewest),
  })).sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
}

function feedbackAt(state, cutoff, beneficiaries) {
  const records = new Map(list(state?.feedback).filter((item) => item.fid).map((item) => [item.fid, { ...item }]));
  const audit = list(state?.audit)
    .filter((entry) => entry.entity === 'feedback' && finite(entry.ts) && entry.ts >= cutoff)
    .sort((a, b) => b.ts - a.ts);
  let missingDeletedDates = false;
  audit.forEach((entry) => {
    if (entry.action === 'feedback.deleted') {
      if (!records.has(entry.entityId)) {
        const created = list(state?.audit).find((item) => item.entity === 'feedback' && item.entityId === entry.entityId && item.action === 'feedback.created');
        if (!finite(created?.ts)) {
          missingDeletedDates = true;
          return;
        }
        records.set(entry.entityId, { ...entry.prev, fid: entry.entityId, ts: created.ts });
      }
      return;
    }
    if (entry.action === 'feedback.created') {
      records.delete(entry.entityId);
      return;
    }
    const record = records.get(entry.entityId);
    if (record && entry.prev) Object.assign(record, entry.prev);
  });
  const snapshot = [];
  let missingDates = false;
  records.forEach((record) => {
    if (!finite(record.ts)) {
      missingDates = true;
      return;
    }
    if (record.ts >= cutoff) return;
    const community = record.b >= 0 ? beneficiaries.get(record.b)?.c : null;
    if (record.c == null && !community) return;
    snapshot.push({ ...record, c: record.c || community });
  });
  return { records: snapshot, incomplete: missingDeletedDates || missingDates };
}

function feedbackTrend(state, communityId, beneficiaries, periods, currentOpen) {
  if (!periods) return { direction: 'insufficient_data', previousCount: null, currentCount: currentOpen.length, evidence: [] };
  const previousSnapshot = feedbackAt(state, periods.previous.end, beneficiaries);
  const currentSnapshot = feedbackAt(state, periods.current.end, beneficiaries);
  const previous = previousSnapshot.records.filter((record) => record.c === communityId && isOpenConcern(record));
  const current = currentSnapshot.records.filter((record) => record.c === communityId && isOpenConcern(record));
  const allHistorical = previousSnapshot.records.some((record) => record.c === communityId)
    || currentSnapshot.records.some((record) => record.c === communityId);
  if (!allHistorical || previousSnapshot.incomplete || currentSnapshot.incomplete) {
    return {
      direction: 'insufficient_data',
      previousCount: previous.length,
      currentCount: currentOpen.length,
      evidence: [...previous, ...current].map((record) => ref('feedback', record.fid, {
        timestamp: record.ts,
        beneficiaryId: record.b >= 0 ? record.b : null,
        communityId,
        category: categoryOf(record),
        outcome: record.o,
        supportCode: 'unresolved_feedback',
      })).filter(Boolean),
    };
  }
  const change = current.length - previous.length;
  const records = [
    ...previous.map((record) => ({ record, periodKey: 'previous' })),
    ...current.map((record) => ({ record, periodKey: 'current' })),
  ];
  return {
    direction: change > 0 ? 'increasing' : change < 0 ? 'decreasing' : 'stable',
    previousCount: previous.length,
    currentCount: current.length,
    change,
    previousPeriod: { start: periods.previous.start, end: periods.previous.end },
    currentPeriod: { start: periods.current.start, end: periods.current.end },
    evidence: records.map(({ record, periodKey }) => ref('feedback', record.fid, {
      timestamp: record.ts,
      beneficiaryId: record.b >= 0 ? record.b : null,
      communityId,
      category: categoryOf(record),
      outcome: record.o,
      periodKey,
      supportCode: periodKey === 'previous' ? 'open_at_previous_period' : 'open_at_current_period',
    })).filter(Boolean),
  };
}

function completionTimestamp(followup) {
  if (finite(followup.completed)) return followup.completed;
  return list(followup.hist)
    .filter((entry) => entry.action === 'completed' && finite(entry.ts))
    .sort((a, b) => b.ts - a.ts)[0]?.ts ?? null;
}

function followupRef(followup, beneficiaries, now, periodKey = null, status = null) {
  return ref('followup', followup.id, {
    timestamp: followup.created,
    due: followup.due,
    completed: completionTimestamp(followup),
    beneficiaryId: followup.bid,
    beneficiaryName: beneficiaries.get(followup.bid)?.n || null,
    communityId: beneficiaries.get(followup.bid)?.c || null,
    mobilizerId: followup.mob,
    reason: followup.reason,
    status: status || (finite(followup.due) ? followUpStatus(followup, now) : 'Pending'),
    daysOverdue: finite(followup.due) ? Math.max(0, daysBetween(followup.due, now)) : null,
    supportCode: periodKey === 'previous' ? 'followup_previous_period' : periodKey === 'current' ? 'followup_current_period' : 'followup_status',
    ...(periodKey ? { periodKey } : {}),
  });
}

function openAt(followup, cutoff) {
  if (!finite(followup.created)) return null;
  if (followup.created >= cutoff) return false;
  const completed = completionTimestamp(followup);
  if (followup.state === 'completed' && !finite(completed)) return null;
  return !finite(completed) || completed >= cutoff;
}

function overdueAt(followup, cutoff) {
  return openAt(followup, cutoff) === true && finite(followup.due) && followUpStatus(followup, cutoff) === 'Overdue';
}

function followupPeriodActivity(followups, period) {
  return followups.some((followup) => [followup.created, followup.due, completionTimestamp(followup)].some((date) => within(date, period)));
}

function followupHealth(state, communityId, beneficiaries, now, periods) {
  const records = list(state?.followups).filter((followup) => beneficiaries.has(followup.bid) && beneficiaries.get(followup.bid)?.c === communityId);
  const pending = records.filter((followup) => followup.state !== 'completed');
  const overdue = pending.filter((followup) => finite(followup.due) && followUpStatus(followup, now) === 'Overdue');
  const completed = records.filter((followup) => followup.state === 'completed');
  const currentRefs = [
    ...pending.map((followup) => followupRef(followup, beneficiaries, now)),
  ].filter(Boolean);
  const missingCreatedDates = records.filter((followup) => !finite(followup.created)).length;
  let trend = { direction: 'insufficient_data', previousCount: null, currentCount: overdue.length, change: null, evidence: [] };
  if (periods && records.length && !missingCreatedDates) {
    const previousEnd = periods.previous.end;
    const currentEnd = periods.current.end;
    const previousOverdue = records.filter((followup) => overdueAt(followup, previousEnd));
    const currentOverdue = records.filter((followup) => overdueAt(followup, currentEnd));
    if (followupPeriodActivity(records, periods.previous) || followupPeriodActivity(records, periods.current)) {
      const change = currentOverdue.length - previousOverdue.length;
      trend = {
        direction: change > 0 ? 'increasing' : change < 0 ? 'decreasing' : 'stable',
        previousCount: previousOverdue.length,
        currentCount: currentOverdue.length,
        change,
        previousPeriod: { start: periods.previous.start, end: periods.previous.end },
        currentPeriod: { start: periods.current.start, end: periods.current.end },
        evidence: [
          ...previousOverdue.map((followup) => followupRef(followup, beneficiaries, previousEnd, 'previous', 'Overdue')),
          ...currentOverdue.map((followup) => followupRef(followup, beneficiaries, currentEnd, 'current', 'Overdue')),
        ].filter(Boolean),
      };
    }
  }
  return {
    pending: pending.length,
    overdue: overdue.length,
    completed: completed.length,
    accumulating: overdue.length >= OVERDUE_ACCUMULATION_COUNT || trend.direction === 'increasing',
    trend,
    evidence: {
      current: currentRefs,
      overdue: overdue.map((followup) => followupRef(followup, beneficiaries, now, null, 'Overdue')).filter(Boolean),
      completed: completed.map((followup) => followupRef(followup, beneficiaries, now, null, 'Completed')).filter(Boolean),
      trend: trend.evidence,
    },
    missingCreatedDates,
  };
}

function statusReasons(attendanceTrend, gaps, concernGroups, followups, coverageWarnings) {
  const signals = [];
  if (attendanceTrend.direction === 'declining') {
    signals.push({ code: attendanceTrend.changePercentagePoints <= -15 ? 'sharp_participation_decline' : 'participation_decline', params: { change: attendanceTrend.changePercentagePoints }, evidence: attendanceTrend.evidence });
  }
  if (gaps.affectedBeneficiaries) {
    signals.push({ code: gaps.pattern === 'multiple' ? 'multiple_attendance_gaps' : 'isolated_attendance_gap', params: { count: gaps.affectedBeneficiaries }, evidence: gaps.evidence });
  }
  concernGroups.filter((group) => group.repeated).forEach((group) => {
    signals.push({
      code: group.safety ? 'repeated_safety_concerns' : 'repeated_concerns',
      params: { category: group.category, count: group.count, days: group.oldestDaysOpen ?? 0 },
      evidence: group.evidence,
    });
  });
  if (followups.overdue) {
    signals.push({
      code: followups.accumulating ? 'overdue_followups_accumulating' : 'overdue_followups',
      params: { count: followups.overdue, change: followups.trend.change ?? 0 },
      evidence: followups.evidence.overdue,
    });
  }
  if (followups.trend.direction === 'increasing' && !followups.overdue) {
    signals.push({ code: 'overdue_backlog_increasing', params: { change: followups.trend.change }, evidence: followups.trend.evidence });
  }
  if (coverageWarnings.length) {
    signals.push({ code: 'limited_data_coverage', params: { count: coverageWarnings.length }, evidence: [] });
  }
  return signals;
}

function emptyCommunityResult(communityId) {
  return {
    communityId,
    status: 'Needs Attention',
    reasons: [{ code: 'as_of_date_unavailable', params: {}, evidence: [] }],
    dataCoverageWarnings: ['as_of_date_unavailable'],
    calculationBasis: { periodDays: PERIOD_DAYS, minimumSessionsPerPeriod: MIN_SESSIONS_PER_PERIOD },
    participation: { trend: { direction: 'insufficient_data', previous: null, current: null, evidence: [] } },
    attendanceGaps: { affectedBeneficiaries: 0, pattern: 'none', records: [], evidence: [] },
    unresolvedConcerns: { count: 0, groups: [], repeatedCategories: [], trend: { direction: 'insufficient_data', evidence: [] } },
    followups: { pending: 0, overdue: 0, completed: 0, accumulating: false, trend: { direction: 'insufficient_data', evidence: [] }, evidence: { current: [], overdue: [], completed: [], trend: [] } },
    evidence: [],
    periods: null,
  };
}

/** Dated community health analysis. Existing beneficiary risk and engagement values are never modified. */
export function communityOperationalIntelligence(state, communityId, now) {
  const periods = periodsFor(now);
  if (!periods) return emptyCommunityResult(communityId);
  const data = sessionAttendance(state, communityId, now);
  const beneficiaries = new Map(list(state?.beneficiaries)
    .filter((beneficiary) => beneficiary.c === communityId)
    .map((beneficiary) => [beneficiary.id, beneficiary]));
  const participation = participationTrend(data, periods);
  const gaps = attendanceGaps({ ...data, beneficiaries }, now);
  const concerns = feedbackForCommunity(state, communityId, beneficiaries, now);
  const concernGroups = unresolvedConcernGroups(concerns, beneficiaries, now);
  const concernTrend = feedbackTrend(state, communityId, beneficiaries, periods, concerns);
  const followups = followupHealth(state, communityId, beneficiaries, now, periods);
  const warnings = [];
  if (participation.direction === 'insufficient_data') warnings.push('participation_history_insufficient');
  if (!data.records.length) warnings.push('attendance_records_unavailable');
  if (data.missingRecordIds) warnings.push('attendance_record_ids_missing');
  if (data.missingBeneficiaryReferences) warnings.push('attendance_beneficiary_references_missing');
  if (data.invalidRecords) warnings.push('attendance_records_invalid');
  if (concerns.some((record) => !record.fid)) warnings.push('feedback_record_ids_missing');
  if (concernTrend.direction === 'insufficient_data') warnings.push('feedback_history_insufficient');
  if (followups.missingCreatedDates) warnings.push('followup_dates_missing');
  if (followups.trend.direction === 'insufficient_data') warnings.push('followup_history_insufficient');

  const reasons = statusReasons(participation, gaps, concernGroups, followups, warnings);
  const critical = reasons.filter((reason) => [
    'sharp_participation_decline',
    'multiple_attendance_gaps',
    'repeated_safety_concerns',
    'overdue_followups_accumulating',
    'overdue_backlog_increasing',
  ].includes(reason.code));
  const hasOperationalIssue = reasons.some((reason) => reason.code !== 'limited_data_coverage');
  const status = critical.length >= 2 ? 'At Risk'
    : hasOperationalIssue || warnings.length ? 'Needs Attention'
      : 'Healthy';

  return {
    communityId,
    status,
    reasons,
    dataCoverageWarnings: warnings,
    calculationBasis: {
      periodDays: PERIOD_DAYS,
      minimumSessionsPerPeriod: MIN_SESSIONS_PER_PERIOD,
      longAttendanceGapDays: LONG_ATTENDANCE_GAP_DAYS,
      repeatedAbsenceCount: REPEATED_ABSENCE_COUNT,
      repeatedConcernCount: MIN_REPEATED_CONCERNS,
      overdueAccumulationCount: OVERDUE_ACCUMULATION_COUNT,
      participationRate: 'present attendance records / valid attendance records',
      periods: datePeriods(periods),
    },
    participation: { trend: participation },
    attendanceGaps: gaps,
    unresolvedConcerns: {
      count: concerns.length,
      groups: concernGroups,
      repeatedCategories: concernGroups.filter((group) => group.repeated),
      trend: concernTrend,
    },
    followups,
    evidence: [
      ...participation.evidence,
      ...gaps.evidence,
      ...concernGroups.flatMap((group) => group.evidence),
      ...followups.evidence.current,
    ],
    periods: datePeriods(periods),
  };
}

export function communityOperationalDistribution(state, now) {
  return Object.keys(state?.communities || {}).map((communityId) => communityOperationalIntelligence(state, communityId, now));
}

function visitRef(visit, beneficiaries, supportCode) {
  const beneficiary = beneficiaries.get(visit.bid);
  return ref('visit', visit.vid, {
    timestamp: visit.ts,
    beneficiaryId: visit.bid,
    beneficiaryName: beneficiary?.n || null,
    communityId: beneficiary?.c || null,
    mobilizerId: visit.mob,
    outcome: visit.res,
    supportCode,
  });
}

function assignmentRef(assignment, supportCode = 'active_assignment') {
  return ref('assignment', assignment.id, {
    timestamp: assignment.assignedAt,
    communityId: assignment.community,
    mobilizerId: assignment.mob,
    supportCode,
  });
}

function beneficiaryRef(beneficiary, mobilizerId, supportCode) {
  return ref('beneficiary', beneficiary.id, {
    beneficiaryId: beneficiary.id,
    beneficiaryName: beneficiary.n || null,
    communityId: beneficiary.c,
    mobilizerId,
    supportCode,
  });
}

function followupExecution(state, mobilizerId, now, periods, beneficiaries) {
  const records = list(state?.followups).filter((followup) => followup.mob === mobilizerId);
  const pending = records.filter((followup) => followup.state !== 'completed');
  const overdue = pending.filter((followup) => finite(followup.due) && followUpStatus(followup, now) === 'Overdue');
  const completed = records.filter((followup) => followup.state === 'completed');
  const completions = completed.map((followup) => ({ followup, ts: completionTimestamp(followup) })).filter((item) => finite(item.ts));
  const trend = { direction: 'insufficient_data', previousCount: null, currentCount: null, change: null, evidence: [] };
  if (periods && records.some((followup) => finite(followup.created) || finite(followup.due) || finite(completionTimestamp(followup)))) {
    const previousCount = completions.filter((item) => within(item.ts, periods.previous)).length;
    const currentCount = completions.filter((item) => within(item.ts, periods.current)).length;
    const hasPeriodData = records.some((followup) => (
      [followup.created, followup.due, completionTimestamp(followup)].some((date) => within(date, periods.previous))
      || [followup.created, followup.due, completionTimestamp(followup)].some((date) => within(date, periods.current))
    ));
    if (hasPeriodData) {
      const change = currentCount - previousCount;
      trend.direction = change > 0 ? 'increasing' : change < 0 ? 'decreasing' : 'stable';
      trend.previousCount = previousCount;
      trend.currentCount = currentCount;
      trend.change = change;
      trend.previousPeriod = { start: periods.previous.start, end: periods.previous.end };
      trend.currentPeriod = { start: periods.current.start, end: periods.current.end };
      trend.evidence = completions.map(({ followup, ts }) => followupRef(followup, beneficiaries, now, within(ts, periods.previous) ? 'previous' : 'current', 'Completed')).filter((item) => item && (within(item.completed, periods.previous) || within(item.completed, periods.current)));
    }
  }
  return {
    pending: pending.length,
    overdue: overdue.length,
    completed: completed.length,
    pendingIds: pending.map((followup) => followup.id).filter(Boolean),
    overdueIds: overdue.map((followup) => followup.id).filter(Boolean),
    completedIds: completed.map((followup) => followup.id).filter(Boolean),
    completionTrend: trend,
    evidence: {
      pending: pending.map((followup) => followupRef(followup, beneficiaries, now)).filter(Boolean),
      overdue: overdue.map((followup) => followupRef(followup, beneficiaries, now, null, 'Overdue')).filter(Boolean),
      completed: completed.map((followup) => followupRef(followup, beneficiaries, now, null, 'Completed')).filter(Boolean),
      trend: trend.evidence,
    },
  };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function mobilizerWorkloadBalance(state, mobilizerId, now, beneficiaries) {
  const mobilizers = list(state?.mobilizers);
  const assignments = list(state?.mobilizerAssignments).filter((assignment) => !assignment.endedAt);
  const loads = mobilizers.map((mobilizer) => {
    const assignedBeneficiaries = [...beneficiaries.values()].filter((beneficiary) => beneficiary.mob === mobilizer.i && !beneficiary.d);
    const followups = list(state?.followups).filter((followup) => followup.mob === mobilizer.i && followup.state !== 'completed');
    const overdue = followups.filter((followup) => finite(followup.due) && followUpStatus(followup, now) === 'Overdue');
    const activeAssignments = assignments.filter((assignment) => assignment.mob === mobilizer.i);
    return {
      mobilizerId: mobilizer.i,
      assigned: assignedBeneficiaries.length,
      pending: followups.length,
      overdue: overdue.length,
      assignments: activeAssignments,
      assignedBeneficiaries,
      followups,
      pendingPerBeneficiary: assignedBeneficiaries.length ? followups.length / assignedBeneficiaries.length : null,
      overduePerBeneficiary: assignedBeneficiaries.length ? overdue.length / assignedBeneficiaries.length : null,
    };
  }).filter((load) => load.assignments.length && load.assigned > 0);
  const target = loads.find((load) => load.mobilizerId === mobilizerId);
  if (!target || loads.length < 3) {
    return {
      available: false,
      comparableMobilizers: loads.length,
      reason: target ? 'too_few_comparable_mobilizers' : 'no_comparable_assignment',
      evidence: [],
    };
  }
  const pendingMedian = median(loads.map((load) => load.pendingPerBeneficiary));
  const overdueMedian = median(loads.map((load) => load.overduePerBeneficiary));
  const pendingDifference = target.pendingPerBeneficiary - pendingMedian;
  const overdueDifference = target.overduePerBeneficiary - overdueMedian;
  const pendingImbalance = target.pending >= 3 && pendingDifference >= Math.max(0.25, pendingMedian) && target.pendingPerBeneficiary >= Math.max(0.25, pendingMedian * 2);
  const overdueImbalance = target.overdue >= 2 && overdueDifference >= Math.max(0.1, overdueMedian) && target.overduePerBeneficiary >= Math.max(0.1, overdueMedian * 2);
  const evidence = loads.flatMap((load) => [
    ...load.assignments.map((assignment) => assignmentRef(assignment, load.mobilizerId === mobilizerId ? 'target_assignment' : 'peer_assignment')),
    ...load.assignedBeneficiaries.map((beneficiary) => beneficiaryRef(beneficiary, load.mobilizerId, load.mobilizerId === mobilizerId ? 'target_assignment' : 'peer_assignment')),
    ...load.followups.map((followup) => followupRef(followup, beneficiaries, now, null, followUpStatus(followup, now))),
  ]).filter(Boolean);
  return {
    available: true,
    comparableMobilizers: loads.length,
    pendingPerBeneficiary: target.pendingPerBeneficiary,
    pendingPeerMedian: pendingMedian,
    pendingDifference,
    overduePerBeneficiary: target.overduePerBeneficiary,
    overduePeerMedian: overdueMedian,
    overdueDifference,
    pendingImbalance,
    overdueImbalance,
    evidence,
  };
}

function emptyMobilizerResult(mobilizerId) {
  return {
    mobilizerId,
    baselineWorkload: null,
    assignmentCoverage: { assignedBeneficiaries: 0, communities: [], visitedBeneficiaries: 0, unvisitedBeneficiaries: 0, visitCoverageRate: null, evidence: [] },
    fieldActivity: { visits: 0, successfulVisits: 0, successfulContacts: 0, unsuccessfulAttempts: 0, lastVisitAt: null, daysSinceVisit: null, inactivity: 'unknown', trend: { direction: 'insufficient_data', evidence: [] }, evidence: [] },
    followupExecution: { pending: 0, overdue: 0, completed: 0, completionTrend: { direction: 'insufficient_data', evidence: [] }, evidence: { pending: [], overdue: [], completed: [], trend: [] } },
    workloadBalance: { available: false, comparableMobilizers: 0, reason: 'as_of_date_unavailable', evidence: [] },
    dataCoverageWarnings: ['as_of_date_unavailable'],
    periods: null,
  };
}

/** Record-derived field operations for one mobilizer; does not score or rank staff. */
export function mobilizerOperationsIntelligence(state, mobilizerId, now) {
  const id = Number(mobilizerId);
  const mobilizer = list(state?.mobilizers).find((item) => item.i === id);
  if (!mobilizer) return null;
  const periods = periodsFor(now);
  if (!periods) return emptyMobilizerResult(id);

  const baselineWorkload = mobilizerWorkloadIntelligence(state, id, now);
  const beneficiaries = new Map(list(state?.beneficiaries).map((item) => [item.id, item]));
  const assignedBeneficiaries = [...beneficiaries.values()].filter((item) => item.mob === id && !item.d);
  const assignments = list(state?.mobilizerAssignments).filter((item) => item.mob === id && !item.endedAt);
  const communityIds = [...new Set(assignments.map((item) => item.community).filter(Boolean))];
  const visits = uniqueVisits(list(state?.visits))
    .filter((visit) => visit.mob === id && visit.vid && finite(visit.ts) && visit.ts <= now)
    .sort((a, b) => b.ts - a.ts || String(b.vid).localeCompare(String(a.vid)));
  const recentVisits = visits.filter((visit) => within(visit.ts, periods.current));
  const visitedIds = new Set(recentVisits.map((visit) => visit.bid).filter((bid) => assignedBeneficiaries.some((beneficiary) => beneficiary.id === bid)));
  const unvisited = assignedBeneficiaries.filter((beneficiary) => !visitedIds.has(beneficiary.id));
  const successfulVisits = recentVisits.filter((visit) => SUCCESSFUL_VISITS.has(visit.res));
  const successfulContacts = recentVisits.filter((visit) => SUCCESSFUL_CONTACTS.has(visit.res));
  const unsuccessfulAttempts = recentVisits.filter((visit) => UNSUCCESSFUL_VISITS.has(visit.res));
  const visitTrend = visitTrendForMobilizer(state, visits, assignments, periods, now);
  const followups = followupExecution(state, id, now, periods, beneficiaries);
  const lastVisitAt = visits[0]?.ts ?? null;
  const daysSinceVisit = lastVisitAt == null ? null : Math.max(0, daysBetween(lastVisitAt, now));
  const hasAssignmentHistory = assignments.some((assignment) => finite(assignment.assignedAt) && assignment.assignedAt <= now);
  const inactivity = !visits.length ? 'no_visit_history'
    : !hasAssignmentHistory ? 'assignment_history_unavailable'
      : daysSinceVisit >= FIELD_MAP.RECENT_VISIT_DAYS ? 'prolonged_inactivity' : 'active';
  const assignmentEvidence = [
    ...assignments.map((assignment) => assignmentRef(assignment)),
    ...unvisited.map((beneficiary) => beneficiaryRef(beneficiary, id, 'unvisited_assigned_beneficiary')),
    ...recentVisits.map((visit) => visitRef(visit, beneficiaries, visitedIds.has(visit.bid) ? 'assigned_beneficiary_visited' : 'field_visit')),
  ].filter(Boolean);
  const activityEvidence = recentVisits.map((visit) => visitRef(
    visit,
    beneficiaries,
    SUCCESSFUL_CONTACTS.has(visit.res) ? 'successful_contact' : UNSUCCESSFUL_VISITS.has(visit.res) ? 'unsuccessful_attempt' : SUCCESSFUL_VISITS.has(visit.res) ? 'successful_visit' : 'field_visit',
  )).filter(Boolean);
  const warnings = [];
  if (!assignments.length) warnings.push('active_assignments_unavailable');
  if (!assignedBeneficiaries.length) warnings.push('assigned_beneficiaries_unavailable');
  if (!visits.length) warnings.push('visit_history_unavailable');
  if (followups.completionTrend.direction === 'insufficient_data') warnings.push('followup_history_insufficient');
  if (visitTrend.direction === 'insufficient_data') warnings.push('visit_comparison_insufficient');
  return {
    mobilizerId: id,
    baselineWorkload,
    assignmentCoverage: {
      assignedBeneficiaries: assignedBeneficiaries.length,
      communities: communityIds,
      visitedBeneficiaries: visitedIds.size,
      unvisitedBeneficiaries: unvisited.length,
      visitCoverageRate: percentage(visitedIds.size, assignedBeneficiaries.length),
      periodDays: PERIOD_DAYS,
      evidence: assignmentEvidence,
      unvisited: unvisited.map((beneficiary) => beneficiaryRef(beneficiary, id, 'unvisited_assigned_beneficiary')).filter(Boolean),
    },
    fieldActivity: {
      visits: recentVisits.length,
      successfulVisits: successfulVisits.length,
      successfulContacts: successfulContacts.length,
      unsuccessfulAttempts: unsuccessfulAttempts.length,
      lastVisitAt,
      daysSinceVisit,
      inactivity,
      trend: visitTrend,
      evidence: activityEvidence,
    },
    followupExecution: followups,
    workloadBalance: mobilizerWorkloadBalance(state, id, now, beneficiaries),
    dataCoverageWarnings: warnings,
    calculationBasis: {
      periodDays: PERIOD_DAYS,
      prolongedInactivityDays: FIELD_MAP.RECENT_VISIT_DAYS,
      inactivityIncludes: 'all recorded visits; successful contact and unsuccessful attempts are shown separately',
      workloadMeasures: ['pending follow-ups per assigned active beneficiary', 'overdue follow-ups per assigned active beneficiary'],
      workloadMinimumComparableMobilizers: 3,
      periods: datePeriods(periods),
    },
    periods: datePeriods(periods),
  };
}

function visitTrendForMobilizer(state, visits, assignments, periods, now) {
  const assignmentHistory = list(state?.mobilizerAssignments).filter((assignment) => assignments.some((current) => current.mob === assignment.mob));
  const assignedInPeriod = (period) => assignmentHistory.some((assignment) =>
    finite(assignment.assignedAt) && assignment.assignedAt < period.end
    && (!finite(assignment.endedAt) || assignment.endedAt >= period.start));
  const previous = visits.filter((visit) => within(visit.ts, periods.previous));
  const current = visits.filter((visit) => within(visit.ts, periods.current));
  if (!assignedInPeriod(periods.previous) || !assignedInPeriod(periods.current) || (!previous.length && !current.length)) {
    return { direction: 'insufficient_data', previousCount: previous.length, currentCount: current.length, change: null, evidence: [] };
  }
  const change = current.length - previous.length;
  const related = new Map(list(state?.beneficiaries).map((beneficiary) => [beneficiary.id, beneficiary]));
  return {
    direction: change > 0 ? 'improving' : change < 0 ? 'declining' : 'stable',
    previousCount: previous.length,
    currentCount: current.length,
    change,
    previousPeriod: { start: periods.previous.start, end: periods.previous.end },
    currentPeriod: { start: periods.current.start, end: periods.current.end },
    evidence: [
      ...previous.map((visit) => visitRef(visit, related, 'visit_in_previous_period')),
      ...current.map((visit) => visitRef(visit, related, 'visit_in_current_period')),
    ].filter(Boolean),
    noRecordedVisitsInCurrentPeriod: current.length === 0,
    activityWindowDays: Math.max(0, daysBetween(periods.current.start, now)),
  };
}

export function mobilizerOperationsDistribution(state, now) {
  return list(state?.mobilizers).map((mobilizer) => mobilizerOperationsIntelligence(state, mobilizer.i, now)).filter(Boolean);
}
