import { STATUS } from '../config/constants.js';
import { statusOf } from './beneficiary.js';
import { followUpStatus } from './followup.js';
import { isValidAttendanceValue, uniqueAttendanceRecords } from './intelligenceRecords.js';
import { isOpenConcern, isSafetyRelated, withFeedbackRisk } from './feedback.js';
import { normalizeSession } from './sessionPlanner.js';

const list = (value) => Array.isArray(value) ? value : [];

export function startOfReportRange(value) {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const timestamp = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function endOfReportRange(value) {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const timestamp = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function normalizeReportFilters(filters = {}) {
  return {
    from: startOfReportRange(filters.from),
    to: endOfReportRange(filters.to),
    community: filters.community || '',
    mobilizer: filters.mobilizer === '' || filters.mobilizer == null ? '' : Number(filters.mobilizer),
  };
}

function timestampInRange(timestamp, filters) {
  if (!Number.isFinite(timestamp)) return true;
  if (filters.from != null && timestamp < filters.from) return false;
  if (filters.to != null && timestamp > filters.to) return false;
  return true;
}

export function filterReportState(state, filters = {}, _now = Date.now()) {
  const normalized = normalizeReportFilters(filters);
  const communities = normalized.community
    ? (state.communities?.[normalized.community]
      ? { [normalized.community]: state.communities[normalized.community] }
      : {})
    : (state.communities || {});

  const beneficiaries = list(state.beneficiaries).filter((beneficiary) => {
    if (normalized.community && beneficiary.c !== normalized.community) return false;
    if (normalized.mobilizer !== '' && beneficiary.mob !== normalized.mobilizer) return false;
    if (normalized.from != null || normalized.to != null) {
      if (!Number.isFinite(beneficiary.en)) return false;
      if (!timestampInRange(beneficiary.en, normalized)) return false;
    }
    return true;
  });

  const beneficiaryIds = new Set(beneficiaries.map((beneficiary) => beneficiary.id));
  const attendanceSessionIds = new Set();
  const attendanceSessions = list(state.attendanceSessions).filter((session) => {
    if (normalized.community && session.c !== normalized.community) return false;
    if (normalized.mobilizer !== '' && session.recordedByMobilizerId !== normalized.mobilizer
      && session.mob !== normalized.mobilizer
      && session.by !== normalized.mobilizer) return false;
    if (!timestampInRange(session.d, normalized)) return false;
    attendanceSessionIds.add(session.id);
    return true;
  });

  const attendanceRecords = uniqueAttendanceRecords(list(state.attendanceRecords))
    .filter((record) => isValidAttendanceValue(record.present))
    .filter((record) => beneficiaryIds.has(record.bid))
    .filter((record) => attendanceSessionIds.has(record.sid));

  const visits = list(state.visits).filter((visit) =>
    beneficiaryIds.has(visit.bid)
    && (normalized.mobilizer === '' || visit.mob === normalized.mobilizer)
    && timestampInRange(visit.ts, normalized));

  const sessions = list(state.sessions).map(normalizeSession).filter((session) =>
    (normalized.community === '' || session.c === normalized.community)
    && (normalized.mobilizer === '' || session.mob === normalized.mobilizer)
    && timestampInRange(session.w, normalized));
  const sessionIds = new Set(sessions.map((session) => session.sid));
  const sessionOutcomes = list(state.sessionOutcomes).filter((outcome) =>
    sessionIds.has(outcome.sid));

  const feedback = list(state.feedback).filter((record) =>
    (normalized.community === '' || record.c === normalized.community)
    && (normalized.mobilizer === '' || record.mob === normalized.mobilizer)
    && timestampInRange(record.ts, normalized));

  const followups = list(state.followups).filter((followup) =>
    beneficiaryIds.has(followup.bid)
    && (normalized.mobilizer === '' || followup.mob === normalized.mobilizer)
    && timestampInRange(followup.due, normalized));

  const mobilizers = list(state.mobilizers).filter((mobilizer) =>
    normalized.mobilizer === '' || mobilizer.i === normalized.mobilizer);

  return {
    ...state,
    communities,
    beneficiaries,
    attendanceSessions,
    attendanceRecords,
    visits,
    sessions,
    sessionOutcomes,
    feedback,
    followups,
    mobilizers,
  };
}

export function calculateAttendanceReport(filteredState) {
  const records = list(filteredState.attendanceRecords).filter((record) =>
    isValidAttendanceValue(record.present));
  const valid = records.length;
  const present = records.filter((record) => record.present === 1 || record.present === true).length;
  return {
    denominator: valid,
    present,
    absent: valid - present,
    rate: valid ? Math.round((present / valid) * 100) : null,
    unavailableReason: valid ? null : 'No valid attendance records match these filters.',
  };
}

export function calculateBeneficiaryReport(filteredState, now = Date.now()) {
  const beneficiaries = withFeedbackRisk(filteredState, now);
  const active = beneficiaries.filter((beneficiary) => !beneficiary.d && statusOf(beneficiary, now) === STATUS.ACTIVE).length;
  const reEngaged = beneficiaries.filter((beneficiary) => !beneficiary.d && statusOf(beneficiary, now) === STATUS.REENGAGED).length;
  const atRisk = beneficiaries.filter((beneficiary) => statusOf(beneficiary, now) === STATUS.AT_RISK).length;
  const dropped = beneficiaries.filter((beneficiary) => statusOf(beneficiary, now) === STATUS.DROPPED).length;
  const total = beneficiaries.length;
  const communityRows = Object.keys(filteredState.communities || {}).map((communityId) => {
    const communityBeneficiaries = beneficiaries.filter((beneficiary) => beneficiary.c === communityId);
    return {
      id: communityId,
      name: filteredState.communities[communityId]?.n || communityId,
      total: communityBeneficiaries.length,
      active: communityBeneficiaries.filter((beneficiary) => statusOf(beneficiary, now) === STATUS.ACTIVE).length,
      atRisk: communityBeneficiaries.filter((beneficiary) => statusOf(beneficiary, now) === STATUS.AT_RISK).length,
      dropped: communityBeneficiaries.filter((beneficiary) => statusOf(beneficiary, now) === STATUS.DROPPED).length,
    };
  });
  return {
    total,
    active,
    reEngaged,
    atRisk,
    dropped,
    invariant: (active + reEngaged + atRisk + dropped) === total,
    communityRows,
  };
}

export function calculateSessionReport(filteredState) {
  const sessions = list(filteredState.sessions).map(normalizeSession);
  const scheduled = sessions.filter((session) => session.status === 'scheduled');
  const completed = sessions.filter((session) => session.status === 'completed');
  const cancelled = sessions.filter((session) => session.status === 'cancelled');
  const outcomes = list(filteredState.sessionOutcomes);
  const expected = outcomes.reduce((sum, outcome) => sum + (Number.isInteger(outcome.exp) ? outcome.exp : 0), 0);
  const actual = outcomes.reduce((sum, outcome) => sum + (Number.isInteger(outcome.act) ? outcome.act : 0), 0);
  const formatRows = [...new Set(sessions.map((session) => session.f).filter(Boolean))].map((format) => ({
    label: format,
    total: sessions.filter((session) => session.f === format).length,
  }));
  const communityRows = Object.keys(filteredState.communities || {}).map((communityId) => ({
    id: communityId,
    name: filteredState.communities[communityId]?.n || communityId,
    total: sessions.filter((session) => session.c === communityId).length,
    completed: sessions.filter((session) => session.c === communityId && session.status === 'completed').length,
  }));
  const mobilizerRows = list(filteredState.mobilizers).map((mobilizer) => ({
    id: mobilizer.i,
    name: mobilizer.n,
    total: sessions.filter((session) => session.mob === mobilizer.i).length,
    completed: sessions.filter((session) => session.mob === mobilizer.i && session.status === 'completed').length,
  }));
  return {
    total: sessions.length,
    scheduled: scheduled.length,
    completed: completed.length,
    cancelled: cancelled.length,
    expected,
    actual,
    formatRows,
    communityRows,
    mobilizerRows,
  };
}

export function calculateMobilizerReport(filteredState, now = Date.now()) {
  return list(filteredState.mobilizers).map((mobilizer) => {
    const beneficiaries = list(filteredState.beneficiaries).filter((beneficiary) => beneficiary.mob === mobilizer.i);
    const visits = list(filteredState.visits).filter((visit) => visit.mob === mobilizer.i);
    const successfulVisits = visits.filter((visit) => ['Met guardian', 'Met child', 'Phone answered'].includes(visit.res));
    const sessions = list(filteredState.sessions).map(normalizeSession).filter((session) => session.mob === mobilizer.i);
    const followups = list(filteredState.followups).filter((followup) => followup.mob === mobilizer.i);
    const openFollowups = followups.filter((followup) => followUpStatus(followup, now) !== 'Completed').length;
    const overdueFollowups = followups.filter((followup) => followUpStatus(followup, now) === 'Overdue').length;
    return {
      id: mobilizer.i,
      name: mobilizer.n,
      beneficiaries: beneficiaries.length,
      visits: visits.length,
      successfulVisits: successfulVisits.length,
      sessions: sessions.length,
      completedSessions: sessions.filter((session) => session.status === 'completed').length,
      openFollowups,
      overdueFollowups,
    };
  });
}

export function calculateCommunityReport(filteredState, now = Date.now()) {
  return Object.keys(filteredState.communities || {}).map((communityId) => {
    const beneficiaries = list(filteredState.beneficiaries).filter((beneficiary) => beneficiary.c === communityId);
    const followups = list(filteredState.followups).filter((followup) =>
      beneficiaries.some((beneficiary) => beneficiary.id === followup.bid));
    const feedback = list(filteredState.feedback).filter((record) => record.c === communityId);
    const sessions = list(filteredState.sessions).map(normalizeSession).filter((session) => session.c === communityId);
    return {
      id: communityId,
      name: filteredState.communities[communityId]?.n || communityId,
      beneficiaries: beneficiaries.length,
      openFollowups: followups.filter((followup) => followUpStatus(followup, now) !== 'Completed').length,
      overdueFollowups: followups.filter((followup) => followUpStatus(followup, now) === 'Overdue').length,
      feedback: feedback.length,
      openSafetyConcerns: feedback.filter((record) => isOpenConcern(record) && isSafetyRelated(record)).length,
      sessions: sessions.length,
      completedSessions: sessions.filter((session) => session.status === 'completed').length,
    };
  });
}

export function calculateRiskFollowupReport(filteredState, now = Date.now()) {
  const beneficiaries = withFeedbackRisk(filteredState, now);
  const risk = { Active: 0, 'At risk': 0, Dropped: 0, 'Re-engaged': 0 };
  beneficiaries.forEach((beneficiary) => {
    const status = statusOf(beneficiary, now);
    if (status in risk) risk[status]++;
  });
  const followups = list(filteredState.followups);
  const open = followups.filter((followup) => followUpStatus(followup, now) !== 'Completed');
  const categories = {};
  open.forEach((followup) => {
    categories[followup.reason || 'other'] = (categories[followup.reason || 'other'] || 0) + 1;
  });
  const feedback = list(filteredState.feedback);
  return {
    riskRows: [
      { label: STATUS.ACTIVE, value: risk.Active },
      { label: STATUS.AT_RISK, value: risk['At risk'] },
      { label: STATUS.REENGAGED, value: risk['Re-engaged'] },
      { label: STATUS.DROPPED, value: risk.Dropped },
    ],
    open: open.length,
    overdue: open.filter((followup) => followUpStatus(followup, now) === 'Overdue').length,
    categories,
    safetyConcerns: feedback.filter((record) => isOpenConcern(record) && isSafetyRelated(record)).length,
  };
}

export function attendanceTrendRows(filteredState) {
  const sessionById = new Map(list(filteredState.attendanceSessions).map((session) => [session.id, session]));
  const months = new Map();
  uniqueAttendanceRecords(list(filteredState.attendanceRecords)).forEach((record) => {
    if (!isValidAttendanceValue(record.present)) return;
    const session = sessionById.get(record.sid);
    if (!session || !Number.isFinite(session.d)) return;
    const date = new Date(session.d);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const row = months.get(key) || { label: key, present: 0, total: 0 };
    row.total++;
    if (record.present === 1 || record.present === true) row.present++;
    months.set(key, row);
  });
  return [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, row]) => ({
    label: row.label,
    value: row.total ? Math.round((row.present / row.total) * 100) : null,
    present: row.present,
    total: row.total,
  }));
}

export function buildReportData(state, filters = {}, now = Date.now()) {
  const normalizedFilters = normalizeReportFilters(filters);
  const filtered = filterReportState(state, normalizedFilters, now);
  return {
    filters: normalizedFilters,
    beneficiaries: calculateBeneficiaryReport(filtered, now),
    attendance: calculateAttendanceReport(filtered),
    sessions: calculateSessionReport(filtered),
    communities: calculateCommunityReport(filtered, now),
    mobilizers: calculateMobilizerReport(filtered, now),
    riskFollowups: calculateRiskFollowupReport(filtered, now),
    attendanceTrend: attendanceTrendRows(filtered),
  };
}

export function escapeCsvValue(value) {
  let text = value == null ? '' : String(value);
  if (/^[=+\-@]/.test(text) || /^[\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function reportRowsToCsv(headers, rows) {
  const headerLine = headers.map((header) => escapeCsvValue(header)).join(',');
  const lines = rows.map((row) => row.map((value) => escapeCsvValue(value)).join(','));
  return [headerLine, ...lines].join('\r\n');
}
