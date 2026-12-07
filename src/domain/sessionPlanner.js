const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function dateInputValue(timestamp) {
  if (!Number.isFinite(timestamp)) return '';
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function sessionTimestamp(date, time) {
  if (!datePattern.test(date || '') || !timePattern.test(time || '')) return null;
  const value = new Date(`${date}T${time}:00`);
  if (!Number.isFinite(value.getTime())) return null;
  const [year, month, day] = date.split('-').map(Number);
  if (value.getFullYear() !== year || value.getMonth() + 1 !== month || value.getDate() !== day) return null;
  return value.getTime();
}

const minutes = (time) => {
  if (!timePattern.test(time || '')) return null;
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
};

export function normalizeSession(session) {
  const copy = { ...session };
  copy.title = copy.title || copy.f || 'Community session';
  copy.venue = copy.venue || copy.location || '';
  copy.notes = copy.notes || '';
  copy.start = copy.start || copy.time || '16:00';
  copy.end = copy.end || '17:00';
  copy.status = copy.status || copy.st || 'scheduled';
  copy.st = copy.status;
  copy.w = Number.isFinite(copy.w) ? copy.w : 0;
  copy.exp = Number.isInteger(copy.exp) && copy.exp >= 0 ? copy.exp : 0;
  copy.history = Array.isArray(copy.history) ? copy.history : [];
  return copy;
}

export function validateSessionPayload(state, payload, now = Date.now(), editingId = null) {
  const errors = [];
  const title = String(payload?.title || '').trim();
  const community = payload?.community ?? payload?.c;
  const mobilizer = Number(payload?.mobilizer ?? payload?.mob);
  const format = String(payload?.format || payload?.f || '').trim();
  const date = String(payload?.date || dateInputValue(payload?.w));
  const start = String(payload?.start || payload?.time || '');
  const end = String(payload?.end || '17:00');
  const expected = Number(payload?.expected ?? payload?.exp);

  if (title.length < 2 || title.length > 160) errors.push('title');
  if (!state.communities?.[community]) errors.push('community');
  if (!state.mobilizers?.some((item) => item.i === mobilizer)) errors.push('mobilizer');
  if (!format) errors.push('format');
  if (!datePattern.test(date)) errors.push('date');
  if (!timePattern.test(start) || !timePattern.test(end)) errors.push('time');
  if (timePattern.test(start) && timePattern.test(end) && minutes(end) <= minutes(start)) errors.push('timeRange');
  const startTimestamp = sessionTimestamp(date, start);
  if (startTimestamp === null) errors.push('date');
  if (startTimestamp != null && startTimestamp < now - 24 * 60 * 60 * 1000 && !editingId) errors.push('pastDate');
  if (!Number.isInteger(expected) || expected < 0) errors.push('attendance');
  if (String(payload?.venue || '').length > 160) errors.push('venue');
  if (String(payload?.notes || '').length > 500) errors.push('notes');

  return {
    valid: errors.length === 0,
    errors,
    value: {
      title,
      c: community,
      mob: mobilizer,
      f: format,
      cat: state.formats?.find((item) => item.f === format)?.cat || payload?.cat || '',
      w: startTimestamp,
      time: start,
      start,
      end,
      exp: expected,
      venue: String(payload?.venue || '').trim(),
      notes: String(payload?.notes || '').trim(),
      status: 'scheduled',
    },
  };
}

export function findSessionConflicts(state, candidate, editingId = null) {
  const conflicts = [];
  const start = sessionTimestamp(dateInputValue(candidate.w), candidate.start);
  const end = sessionTimestamp(dateInputValue(candidate.w), candidate.end);
  if (start == null || end == null) return conflicts;

  (state.sessions || []).forEach((raw) => {
    const session = normalizeSession(raw);
    if (editingId && session.sid === editingId) return;
    if (session.status === 'cancelled') return;
    const otherStart = sessionTimestamp(dateInputValue(session.w), session.start);
    const otherEnd = sessionTimestamp(dateInputValue(session.w), session.end);
    if (otherStart == null || otherEnd == null || end <= otherStart || start >= otherEnd) return;

    if (session.c === candidate.c) {
      conflicts.push({ type: 'community', sid: session.sid, title: session.title });
    }
    if (session.mob === candidate.mob) {
      conflicts.push({ type: 'mobilizer', sid: session.sid, title: session.title });
    }
  });
  return conflicts;
}

export function plannerSummary(sessions) {
  const list = (sessions || []).map(normalizeSession);
  const now = Date.now();
  const scheduled = list.filter((session) => session.status === 'scheduled');
  const completed = list.filter((session) => session.status === 'completed');
  const cancelled = list.filter((session) => session.status === 'cancelled');
  const upcoming = scheduled.filter((session) => session.w >= now);
  const expected = completed.reduce((sum, session) => sum + (Number.isFinite(session.exp) ? session.exp : 0), 0);
  const actual = completed.reduce((sum, session) => sum + (Number.isInteger(session.act) ? session.act : 0), 0);
  return {
    total: list.length,
    scheduled: scheduled.length,
    completed: completed.length,
    cancelled: cancelled.length,
    upcoming: upcoming.length,
    expected,
    actual,
  };
}

export function filterPlannerSessions(sessions, filters = {}) {
  return (sessions || [])
    .map(normalizeSession)
    .filter((session) => !filters.community || session.c === filters.community)
    .filter((session) => filters.mobilizer === '' || filters.mobilizer == null || session.mob === Number(filters.mobilizer))
    .filter((session) => !filters.format || session.f === filters.format)
    .filter((session) => !filters.status || session.status === filters.status)
    .sort((a, b) => b.w - a.w);
}

export function validateSessionOutcome(state, payload) {
  const errors = [];
  const session = (state.sessions || []).find((item) => item.sid === payload?.sid);
  if (!session) return { valid: false, errors: ['session'], value: null };
  if (session.status !== 'completed') errors.push('status');
  const expected = Number(payload?.expected ?? session.exp);
  const actual = Number(payload?.actual ?? payload?.act);
  if (!Number.isInteger(actual) || actual < 0) errors.push('actual');
  if (!Number.isInteger(expected) || expected < 0) errors.push('expected');
  if (Number.isInteger(actual) && Number.isInteger(expected) && actual > expected) errors.push('attendanceExceeded');
  if (!['High', 'Low'].includes(payload?.outcome)) errors.push('outcome');
  if (String(payload?.observations || '').length > 500) errors.push('observations');
  if (String(payload?.challenges || '').length > 500) errors.push('challenges');
  if (String(payload?.feedback || '').length > 500) errors.push('feedback');
  if ((state.sessionOutcomes || []).some((item) => item.sid === payload?.sid)) errors.push('duplicate');

  if (errors.length) return { valid: false, errors, value: null };
  return {
    valid: true,
    errors: [],
    value: {
      sid: session.sid,
      c: session.c,
      f: session.f,
      o: payload.outcome,
      exp: expected,
      act: actual,
      ts: payload.ts ?? Date.now(),
      observations: String(payload.observations || '').trim(),
      challenges: String(payload.challenges || '').trim(),
      feedback: String(payload.feedback || '').trim(),
      note: String(payload.observations || payload.note || '').trim(),
    },
  };
}
