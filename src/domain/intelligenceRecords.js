const list = (records) => Array.isArray(records) ? records : [];

export const isValidAttendanceValue = (value) => value === 0 || value === 1 || typeof value === 'boolean';

function uniqueLast(records, keyFor) {
  const result = [];
  const positions = new Map();
  list(records).forEach((record) => {
    if (!record || typeof record !== 'object') return;
    const key = keyFor(record);
    if (key == null) {
      result.push(record);
      return;
    }
    if (positions.has(key)) result[positions.get(key)] = record;
    else {
      positions.set(key, result.length);
      result.push(record);
    }
  });
  return result;
}

// Attendance is unique per beneficiary and session; use the last saved row as the correction.
export function uniqueAttendanceRecords(records) {
  return uniqueLast(records, (record) => (
    record.sid != null && record.bid != null
      ? JSON.stringify([record.sid, record.bid])
      : record.rid != null ? JSON.stringify(['record', record.rid]) : null
  ));
}

// A visit with the same stable ID is a duplicate persisted row, not another field activity.
export function uniqueVisits(records) {
  return uniqueLast(records, (record) => record.vid == null ? null : JSON.stringify([record.vid]));
}
