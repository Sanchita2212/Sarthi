import { describe, expect, it } from 'vitest';
import { generateDataset } from './synthetic.js';
import { assessRisk } from '../domain/risk.js';
import { statusOf } from '../domain/beneficiary.js';
import { summarize } from '../domain/dashboard.js';
import { DUP_VISIT_DAYS, TARGETS } from '../config/constants.js';

const NOW = new Date(2026, 10, 14, 12).getTime();
const ds = generateDataset(NOW);
const byName = (n) => ds.beneficiaries.find((b) => b.n === n);
const uniq = (arr) => new Set(arr).size === arr.length;

describe('synthetic dataset: size and determinism', () => {
  it('meets the development targets', () => {
    expect(ds.beneficiaries).toHaveLength(TARGETS.beneficiaries); expect(ds.guardians).toHaveLength(300); expect(Object.keys(ds.communities)).toHaveLength(4);
    expect(ds.mobilizers).toHaveLength(12); expect(ds.attendanceSessions).toHaveLength(80); expect(ds.visits).toHaveLength(500);
    expect(ds.feedback).toHaveLength(250); expect(ds.followups).toHaveLength(200); expect(ds.sessions).toHaveLength(80);
    expect(ds.sessionOutcomes).toHaveLength(60); expect(ds.knowledge).toHaveLength(15);
    expect(ds.attendanceRecords.length).toBeGreaterThanOrEqual(4000); expect(ds.attendanceRecords.length).toBeLessThanOrEqual(6000);
  });
  it('is deterministic for a fixed seed and changes with another seed', () => {
    expect(JSON.stringify(generateDataset(NOW))).toBe(JSON.stringify(ds));
    expect(JSON.stringify(generateDataset(NOW, 1))).not.toBe(JSON.stringify(ds));
  });
  it('uses stable unique ids and unique names', () => {
    for (const [list, f] of [[ds.attendanceSessions, 'id'], [ds.attendanceRecords, 'rid'], [ds.visits, 'vid'], [ds.feedback, 'fid'], [ds.followups, 'id'], [ds.sessions, 'sid'], [ds.sessionOutcomes, 'oid'], [ds.guardians, 'id'], [ds.knowledge, 'id']]) expect(uniq(list.map((x) => x[f]))).toBe(true);
    expect(uniq(ds.beneficiaries.map((b) => b.id))).toBe(true); expect(uniq(ds.beneficiaries.map((b) => b.n))).toBe(true);
  });
  it('covers all three languages, both programmes, every community and mobilizer', () => {
    expect(new Set(ds.beneficiaries.map((b) => b.lang))).toEqual(new Set(['en', 'hi', 'mr']));
    expect(new Set(ds.beneficiaries.map((b) => b.p)).size).toBe(2);
    expect(new Set(ds.beneficiaries.map((b) => b.c)).size).toBe(4);
    expect(new Set(ds.beneficiaries.map((b) => b.mob)).size).toBe(12);
  });
});

describe('synthetic dataset: valid relationships', () => {
  const B = new Map(ds.beneficiaries.map((b) => [b.id, b])), S = new Map(ds.attendanceSessions.map((s) => [s.id, s]));
  it('every beneficiary has exactly one guardian, linked both ways, with the same language', () => {
    ds.beneficiaries.forEach((b) => { const g = ds.guardians.find((x) => x.id === b.gid); expect(g.bid).toBe(b.id); expect(g.lang).toBe(b.lang); });
  });
  it('attendance records point at real sessions and beneficiaries, never before enrolment, one per session+beneficiary', () => {
    ds.attendanceRecords.forEach((r) => { expect(S.has(r.sid)).toBe(true); expect(B.has(r.bid)).toBe(true); expect(S.get(r.sid).d).toBeGreaterThan(B.get(r.bid).en); expect(B.get(r.bid).c).toBe(S.get(r.sid).c); });
    expect(uniq(ds.attendanceRecords.map((r) => `${r.sid}|${r.bid}`))).toBe(true);
  });
  it('beneficiary attendance history (a / hs) is exactly derived from the attendance records', () => {
    ds.beneficiaries.forEach((b) => {
      const recs = ds.attendanceRecords.filter((r) => r.bid === b.id).sort((x, y) => S.get(x.sid).d - S.get(y.sid).d).map((r) => r.present);
      expect(b.a).toEqual(recs.slice(-8)); expect(b.hs.map((h) => h.v)).toEqual(recs.slice(-24));
    });
  });
  it('last contact is backed by a record: last attended session or a visit', () => {
    ds.beneficiaries.forEach((b) => {
      const sessions = b.hs.filter((h) => h.v).map((h) => h.d), visits = ds.visits.filter((v) => v.bid === b.id).map((v) => v.ts);
      expect([...sessions, ...visits, b.en]).toContain(b.lcd);
    });
  });
  it('visits, feedback, follow-ups and outcomes reference real records', () => {
    ds.visits.forEach((v) => { expect(B.has(v.bid)).toBe(true); expect(v.ts).toBeGreaterThanOrEqual(B.get(v.bid).en); expect(ds.mobilizers[v.mob]).toBeDefined(); });
    ds.feedback.filter((f) => f.b >= 0).forEach((f) => { expect(B.get(f.b).c).toBe(f.c); expect(f.ts).toBeGreaterThanOrEqual(B.get(f.b).en); expect(f.gid).toBe(B.get(f.b).gid); });
    ds.followups.forEach((f) => { expect(B.get(f.bid).gid).toBe(f.gid); expect(['open', 'completed']).toContain(f.state); });
    const sessionIds = new Set(ds.sessions.map((s) => s.sid)); ds.sessionOutcomes.forEach((o) => expect(sessionIds.has(o.sid)).toBe(true));
  });
  it('referrers are enrolled beneficiaries who joined earlier', () => {
    ds.beneficiaries.filter((b) => b.rfid >= 0).forEach((b) => { expect(B.get(b.rfid).n).toBe(b.rf); expect(B.get(b.rfid).en).toBeLessThan(b.en); });
    expect(ds.beneficiaries.filter((b) => b.rfid >= 0).length).toBeGreaterThan(20);
  });
  it('no beneficiary has two unresolved follow-ups for the same reason', () => {
    const open = ds.followups.filter((f) => f.state === 'open'); expect(uniq(open.map((f) => `${f.bid}|${f.reason}`))).toBe(true);
  });
  it('community sessions: 60 completed with outcomes, 20 scheduled; mixed turnout', () => {
    expect(ds.sessions.filter((s) => s.st === 'completed')).toHaveLength(60); expect(ds.sessions.filter((s) => s.st === 'scheduled')).toHaveLength(20);
    const high = ds.sessionOutcomes.filter((o) => o.o === 'High').length; expect(high).toBeGreaterThan(10); expect(high).toBeLessThan(55);
  });
  it('covers several months of enrolment and has realistic spread of risk', () => {
    const months = new Set(ds.beneficiaries.map((b) => new Date(b.en).toISOString().slice(0, 7))); expect(months.size).toBeGreaterThanOrEqual(4);
    const lv = { High: 0, Medium: 0, Low: 0 }; ds.beneficiaries.filter((b) => !b.d).forEach((b) => { lv[assessRisk(b, NOW).level]++; });
    expect(lv.High).toBeGreaterThan(10); expect(lv.High).toBeLessThan(60); expect(lv.Low).toBeGreaterThan(150);
  });
  it('dashboard invariant holds: Active + At risk + Dropped = Enrolled', () => {
    const s = summarize({ beneficiaries: ds.beneficiaries, communities: ds.communities }, NOW); expect(s.consistent).toBe(true); expect(s.total).toBe(300);
  });
});

describe('mandatory test beneficiaries: behaviour emerges from records + risk engine', () => {
  const risk = (n) => assessRisk(byName(n), NOW);
  it('Sana Shaikh: prolonged attendance gap (long run of absences after earlier attendance), High', () => {
    const b = byName('Sana Shaikh'); expect(b.a.every((v) => v === 0)).toBe(true); expect(b.hs.some((h) => h.v === 1)).toBe(true);
    expect(risk('Sana Shaikh').level).toBe('High'); expect(risk('Sana Shaikh').reasons.join()).toMatch(/8 consecutive absences/);
  });
  it('Imran Ansari: repeated absences (low attendance and a trailing run), At risk', () => {
    const r = risk('Imran Ansari'); expect(r.reasons.join()).toMatch(/2 consecutive absences/); expect(r.reasons.join()).toMatch(/attendance 38%/); expect(statusOf(byName('Imran Ansari'), NOW)).toBe('At risk');
  });
  it('Deepak Jadhav: safety-related guardian concern recorded as a note AND feedback; High', () => {
    const b = byName('Deepak Jadhav'); expect(risk('Deepak Jadhav').reasons.join()).toMatch(/safety/); expect(risk('Deepak Jadhav').level).toBe('High');
    const f = ds.feedback.find((x) => x.b === b.id); expect(f.t).toBe('Safety'); expect(f.gid).toBe(b.gid);
  });
  it('Kavya Nair: three consecutive absences after previously consistent attendance', () => {
    const b = byName('Kavya Nair'); expect(b.a.slice(-3)).toEqual([0, 0, 0]); expect(b.hs.slice(0, -3).every((h) => h.v === 1)).toBe(true);
    expect(risk('Kavya Nair').reasons[0]).toMatch(/3 consecutive absences/);
  });
  it('Meera Kale: new enrolment in Shivaji Nagar, no attendance yet, Low risk and Active', () => {
    const b = byName('Meera Kale'); expect(b.c).toBe('s'); expect(b.hs).toHaveLength(0); expect((NOW - b.en) / 864e5).toBeLessThanOrEqual(3);
    expect(risk('Meera Kale').level).toBe('Low'); expect(statusOf(b, NOW)).toBe('Active');
  });
  it('Deepak was visited by Priya Verma and Rahul Pawar within the duplicate-visit window', () => {
    const b = byName('Deepak Jadhav'), v = ds.visits.filter((x) => x.bid === b.id);
    expect(v.map((x) => ds.mobilizers[x.mob].n).sort()).toEqual(['Priya Verma', 'Rahul Pawar']);
    expect(Math.abs(v[0].ts - v[1].ts) / 864e5).toBeLessThanOrEqual(DUP_VISIT_DAYS);
  });
  it('their follow-up histories are seeded: safety (High, due today) for Deepak, overdue for Sana', () => {
    const d = ds.followups.find((f) => f.bid === byName('Deepak Jadhav').id && f.state === 'open'); expect(d.reason).toBe('safety'); expect(d.priority).toBe('High');
    expect(ds.followups.some((f) => f.bid === byName('Sana Shaikh').id && f.state === 'open' && f.due < NOW)).toBe(true);
  });
});
