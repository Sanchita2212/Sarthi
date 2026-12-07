import { describe, expect, it } from 'vitest';
import { reducer, T } from './reducer.js';
import { buildInitialState } from './initialState.js';
import { migrateState } from './migrate.js';
import { summarize } from '../domain/dashboard.js';
import { assessRisk } from '../domain/risk.js';
import { statusOf } from '../domain/beneficiary.js';
import { followUpQueue, followUpStatus, findOpenDuplicate } from '../domain/followup.js';
import { latestSnapshot, riskTrend } from '../domain/riskHistory.js';
import { addDays } from '../domain/dates.js';

const NOW = new Date(2026, 10, 14, 12).getTime();
const seed = buildInitialState(NOW);
const run = (s, type, payload, now = NOW) => reducer(s, { type, payload, now });
const find = (s, n) => s.beneficiaries.find((b) => b.n === n);

// small hand-built state: one steady child so attendance dates cannot collide with seeded sessions
const mini = () => {
  const b = { id: 0, gid: 'G-0001', n: 'Test Child', g: 'Test Guardian', c: 'm', p: 'Life Skills', a: [1, 1, 1, 1, 1, 1, 1, 1], lcd: NOW, en: NOW - 90 * 864e5, d: 0, nl: [], note: '', mob: 0, pk: '',
    hs: [1, 1, 1, 1, 1, 1, 1, 1].map((v, k) => ({ d: NOW - (9 - k) * 7 * 864e5, v })) };
  const s0 = { beneficiaries: [b], guardians: [{ id: 'G-0001', bid: 0 }], communities: { m: { n: 'Mandala' } }, mobilizers: [{ i: 0, n: 'Priya Verma', c: 'm', pk: 'Lanes 1–6' }, { i: 1, n: 'Rahul Pawar', c: 'b', pk: 'Lanes 1–4' }],
    attendanceSessions: [], attendanceRecords: [], visits: [], feedback: [], followups: [], sessions: [], sessionOutcomes: [], knowledge: [], communications: [], events: [], audit: [], user: { id: 'u', name: 'Tester' }, seq: {} };
  return { ...s0, riskSnapshots: [{ id: 'RS-00001', bid: 0, ts: NOW, score: 0, level: 'Low', reasons: [], cause: 'baseline', prev: null }] };
};

describe('beneficiary registration updates the dashboard', () => {
  it('total +1, still consistent, guardian + event + audit + baseline snapshot recorded', () => {
    const before = summarize(seed, NOW);
    const s = run(seed, T.ADD_BENEFICIARY, { n: 'Test Newcomer', g: 'Parent Newcomer', c: 's', p: 'Life Skills', lang: 'mr' });
    const after = summarize(s, NOW), b = find(s, 'Test Newcomer');
    expect(after.total).toBe(before.total + 1); expect(after.active).toBe(before.active + 1); expect(after.consistent).toBe(true);
    expect(s.guardians.find((g) => g.bid === b.id).n).toBe('Parent Newcomer');
    expect(s.events.at(-1).type).toBe('beneficiary_registered'); expect(s.audit.at(-1)).toMatchObject({ action: 'beneficiary.created', entityId: b.id, user: 'Demo Supervisor' });
    expect(latestSnapshot(s.riskSnapshots, b.id).level).toBe('Low');
  });
});

describe('attendance updates history, risk, snapshots, events and audit', () => {
  const absent = (s, date) => run(s, T.SAVE_ATTENDANCE, { entries: [{ id: 0, present: false }], date, comm: 'm' });
  it('three absences in a row raise risk to Medium, snapshot prev -> current, risk_changed event', () => {
    let s = mini();
    expect(assessRisk(s.beneficiaries[0], NOW).level).toBe('Low');
    ['2026-11-16', '2026-11-23', '2026-11-30'].forEach((d) => { s = absent(s, d); });
    const b = s.beneficiaries[0], r = assessRisk(b, NOW);
    expect(b.a.slice(-3)).toEqual([0, 0, 0]); expect(r.score).toBe(3); expect(r.level).toBe('Medium');
    const snap = latestSnapshot(s.riskSnapshots, 0); expect(snap.level).toBe('Medium'); expect(snap.prev.level).toBe('Low'); expect(snap.cause).toBe('attendance');
    expect(riskTrend(s.riskSnapshots, 0)).toBe('Worsening');
    expect(s.events.filter((e) => e.type === 'attendance_recorded')).toHaveLength(3); expect(s.events.some((e) => e.type === 'risk_changed' && e.data.to === 'Medium')).toBe(true);
    expect(s.attendanceSessions).toHaveLength(3); expect(s.attendanceRecords).toHaveLength(3);
  });
  it('present moves last contact to the session date; absent leaves it unchanged (contact is never moved into the future)', () => {
    let s = mini(); s = { ...s, beneficiaries: [{ ...s.beneficiaries[0], lcd: NOW - 20 * 864e5 }] };
    const stale = s.beneficiaries[0].lcd;
    s = run(s, T.SAVE_ATTENDANCE, { entries: [{ id: 0, present: false }], date: '2026-11-12', comm: 'm' });
    expect(s.beneficiaries[0].lcd).toBe(stale);
    s = run(s, T.SAVE_ATTENDANCE, { entries: [{ id: 0, present: true }], date: '2026-11-10', comm: 'm' });
    expect(s.beneficiaries[0].lcd).toBe(new Date('2026-11-10T12:00:00').getTime());
    s = run(s, T.SAVE_ATTENDANCE, { entries: [{ id: 0, present: true }], date: '2026-12-25', comm: 'm' });
    expect(s.beneficiaries[0].lcd).toBe(NOW); // a future-dated session cannot set contact later than now
  });
  it('saving the same community + date again corrects (replaces) instead of duplicating, and audits the change', () => {
    let s = absent(mini(), '2026-11-16');
    s = run(s, T.SAVE_ATTENDANCE, { entries: [{ id: 0, present: true }], date: '2026-11-16', comm: 'm' });
    expect(s.attendanceSessions).toHaveLength(1); expect(s.attendanceRecords).toHaveLength(1); expect(s.attendanceRecords[0].present).toBe(1);
    expect(s.beneficiaries[0].hs.filter((h) => new Date(h.d).toISOString().slice(0, 10) === '2026-11-16')).toHaveLength(1);
    expect(s.audit.some((a) => a.action === 'attendance.changed' && a.prev.present === 0 && a.next.present === 1)).toBe(true);
  });
  it('on seeded data: community is inferred and records stay in step with beneficiary history', () => {
    const c = Object.keys(seed.communities)[0], list = seed.beneficiaries.filter((b) => b.c === c && !b.d).slice(0, 5);
    const s = run(seed, T.SAVE_ATTENDANCE, { entries: list.map((b) => ({ id: b.id, present: false })), date: '2026-12-01' });
    expect(s.attendanceSessions.at(-1).c).toBe(c); expect(s.attendanceRecords.length).toBe(seed.attendanceRecords.length + 5);
    list.forEach((b) => { const nb = s.beneficiaries.find((x) => x.id === b.id); expect(nb.a.at(-1)).toBe(0); expect(summarize(s, NOW).consistent).toBe(true); });
  });
});

describe('dropped-out and reinstated status updates totals', () => {
  it('Active - 1 / Dropped + 1 and back, invariant holds, events + audit written', () => {
    const b = seed.beneficiaries.find((x) => !x.d && statusOf(x, NOW) === 'Active'), t0 = summarize(seed, NOW);
    const s1 = run(seed, T.TOGGLE_DROPPED, { id: b.id }), t1 = summarize(s1, NOW);
    expect(t1.dropped).toBe(t0.dropped + 1); expect(t1.active).toBe(t0.active - 1); expect(t1.consistent).toBe(true); expect(t1.total).toBe(t0.total);
    expect(s1.events.at(-1).type).toBe('beneficiary_dropped_out'); expect(s1.audit.at(-1).prev).toEqual({ dropped: false });
    const s2 = run(s1, T.TOGGLE_DROPPED, { id: b.id }), t2 = summarize(s2, NOW);
    expect(t2).toMatchObject({ dropped: t0.dropped, active: t0.active, atRisk: t0.atRisk }); expect(s2.events.at(-1).type).toBe('beneficiary_reinstated');
  });
});

describe('follow-up workflow', () => {
  const deepak = find(seed, 'Deepak Jadhav'), meera = find(seed, 'Meera Kale');
  it('create: stores a record, links the guardian, writes event + audit', () => {
    const s = run(seed, T.CREATE_FOLLOWUP, { bid: meera.id, reason: 'guardian' + 'Concern', priority: 'Low' });
    const f = s.followups.at(-1); expect(f).toMatchObject({ bid: meera.id, gid: meera.gid, reason: 'guardianConcern', priority: 'Low', state: 'open', completed: null });
    expect(f.id).toBe('FU-0201'); expect(s.events.at(-1).type).toBe('followup_created'); expect(s.audit.at(-1).action).toBe('followup.created');
  });
  it('prevents a duplicate unresolved follow-up for the same beneficiary and reason, but allows another reason', () => {
    expect(findOpenDuplicate(seed.followups, deepak.id, 'safety')).toBeDefined();
    expect(run(seed, T.CREATE_FOLLOWUP, { bid: deepak.id, reason: 'safety', priority: 'High' })).toBe(seed);
    expect(run(seed, T.CREATE_FOLLOWUP, { bid: deepak.id, reason: 'exam' }).followups).toHaveLength(seed.followups.length + 1);
  });
  it('rejects unknown beneficiaries and unknown reasons', () => {
    expect(run(seed, T.CREATE_FOLLOWUP, { bid: 9999, reason: 'safety' })).toBe(seed); expect(run(seed, T.CREATE_FOLLOWUP, { bid: 1, reason: 'bogus' })).toBe(seed);
  });
  it('complete (visit): removes it from the queue, records contact + a visit, keeps history; completing twice is a no-op', () => {
    const open = seed.followups.find((f) => f.bid === deepak.id && f.state === 'open'), qBefore = followUpQueue(seed, {}, NOW).length;
    const s = run(seed, T.COMPLETE_FOLLOWUP, { id: open.id, notes: 'Met mother, agreed to daytime session', via: 'visit' });
    const done = s.followups.find((f) => f.id === open.id);
    expect(done.state).toBe('completed'); expect(done.completed).toBe(NOW); expect(done.notes).toMatch(/daytime/); expect(followUpStatus(done, NOW)).toBe('Completed'); expect(done.hist.map((h) => h.action)).toEqual(['created', 'completed']);
    expect(followUpQueue(s, {}, NOW)).toHaveLength(qBefore - 1);
    expect(find(s, 'Deepak Jadhav').lcd).toBe(NOW); expect(s.visits.at(-1)).toMatchObject({ bid: deepak.id, type: 'followup' });
    expect(s.events.map((e) => e.type)).toEqual(expect.arrayContaining(['visit_completed', 'followup_completed']));
    expect(assessRisk(find(s, 'Deepak Jadhav'), NOW).reasons.join()).not.toMatch(/no contact/); // contact reset lowers risk
    expect(run(s, T.COMPLETE_FOLLOWUP, { id: open.id, notes: 'again' })).toBe(s);
    expect(findOpenDuplicate(s.followups, deepak.id, 'safety')).toBeUndefined(); // can raise a new one after completion
  });
  it('reschedule: moves the due date, logs from/to; status becomes Rescheduled; reassign: changes mobilizer', () => {
    const open = seed.followups.find((f) => f.state === 'open' && f.due < NOW);
    const due = addDays(NOW, 4);
    let s = run(seed, T.RESCHEDULE_FOLLOWUP, { id: open.id, due, reason: 'Guardian travelling' });
    const f = s.followups.find((x) => x.id === open.id); expect(f.due).toBe(due); expect(followUpStatus(f, NOW)).toBe('Rescheduled'); expect(f.hist.at(-1)).toMatchObject({ action: 'rescheduled', from: open.due, to: due });
    const other = (open.mob + 1) % 12; s = run(s, T.REASSIGN_FOLLOWUP, { id: open.id, mob: other });
    expect(s.followups.find((x) => x.id === open.id).mob).toBe(other); expect(s.audit.at(-1).action).toBe('followup.reassigned');
    expect(run(s, T.REASSIGN_FOLLOWUP, { id: open.id, mob: other })).toBe(s); // no change => no-op
    expect(followUpQueue(s, { mob: other }, NOW).some((x) => x.f.id === open.id)).toBe(true);
  });
  it('queue: a High-risk child with an unresolved follow-up sits near the top of the seeded queue', () => {
    const q = followUpQueue(seed, {}, NOW), top = q.slice(0, 15).map((x) => x.b.n);
    expect(top).toContain('Deepak Jadhav'); expect(q[0].b && assessRisk(q[0].b, NOW).level).toBe('High');
  });
});

describe('persistence: migration and reset', () => {
  it('migrating a v1 save keeps every existing record and adds the new slices (nothing discarded)', () => {
    const v1 = { beneficiaries: [{ id: 0, n: 'Old Kid', g: 'Old Guardian', c: 'm', p: 'Life Skills', a: [1, 0], lcd: NOW, en: NOW, ph: '1', rf: 'Walk-in', hs: [], nl: [], note: 'kept', lang: 'hi', d: 0 }], communities: { m: { n: 'Mandala' } }, feedback: [{ c: 'm', t: 'Safety', o: 'Refused', note: 'x', r: '', b: -1, ts: NOW }], visits: [], sessions: [], outcomes: {}, mobilizers: [], knowledge: [{ t: 'Doc', x: 'text' }], formats: [] };
    const m = migrateState(v1, NOW);
    expect(m.beneficiaries[0]).toMatchObject({ n: 'Old Kid', note: 'kept', gid: 'G-0001' }); expect(m.feedback).toEqual(v1.feedback); expect(m.knowledge).toEqual(v1.knowledge);
    expect(m.guardians[0]).toMatchObject({ bid: 0, n: 'Old Guardian' }); expect(m.followups).toEqual([]); expect(m.riskSnapshots).toHaveLength(1); expect(m.schemaVersion).toBe(5);
    expect(migrateState(m, NOW)).toBe(m); // already current => untouched
    expect(migrateState(null, NOW)).toBeNull();
  });
  it('reset demo data restores the seeded dataset', () => {
    const edited = run(seed, T.ADD_BENEFICIARY, { n: 'Temp Kid', c: 'm', p: 'Life Skills' });
    const reset = run(edited, T.RESET_DEMO, {}, NOW);
    expect(reset.beneficiaries).toHaveLength(300); expect(reset.events).toHaveLength(0); expect(JSON.stringify(reset)).toBe(JSON.stringify(seed));
  });
  it('replaying an action on the same state is deterministic (safe under React StrictMode double-invoke)', () => {
    const a = run(seed, T.CREATE_FOLLOWUP, { bid: 16, reason: 'welcome' }), b = run(seed, T.CREATE_FOLLOWUP, { bid: 16, reason: 'welcome' });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
