// Stable, human-readable ids. state.seq holds the last number used per key; the reducer mints from it deterministically.
export const ID_FORMAT = { as: ['AS', 4], ar: ['AR', 5], v: ['V', 4], fb: ['FB', 4], fu: ['FU', 4], ss: ['CS', 3], so: ['SO', 3], rs: ['RS', 5], ev: ['EV', 5], au: ['AU', 5], cm: ['CM', 4], vl: ['VL', 4], ma: ['MA', 4] };
export const formatId = (key, n) => `${ID_FORMAT[key][0]}-${String(n).padStart(ID_FORMAT[key][1], '0')}`;
const LISTS = { as: 'attendanceSessions', ar: 'attendanceRecords', v: 'visits', fb: 'feedback', fu: 'followups', ss: 'sessions', so: 'sessionOutcomes', rs: 'riskSnapshots', ev: 'events', au: 'audit', cm: 'communications', vl: 'voiceLogs', ma: 'mobilizerAssignments' };
const maxNum = (list = [], field) => list.reduce((m, x) => { const n = parseInt(String(x[field] ?? '').split('-').pop(), 10); return Number.isFinite(n) ? Math.max(m, n) : m; }, 0);
const FIELD = { as: 'id', ar: 'rid', v: 'vid', fb: 'fid', fu: 'id', ss: 'sid', so: 'oid', rs: 'id', ev: 'id', au: 'id', cm: 'id', vl: 'id', ma: 'id' };
/** Highest id number present in each list (safe for migrated or hand-edited state). */
export const seqFrom = (state) => Object.fromEntries(Object.keys(LISTS).map((k) => [k, maxNum(state[LISTS[k]], FIELD[k])]));
