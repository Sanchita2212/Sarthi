import { describe, expect, it } from 'vitest';
import {
  buildReportData,
  calculateAttendanceReport,
  calculateBeneficiaryReport,
  calculateSessionReport,
  escapeCsvValue,
  reportRowsToCsv,
} from './reports.js';

const NOW = new Date('2026-11-15T12:00:00').getTime();
const state = {
  communities: {
    m: { n: 'Mandala' },
    b: { n: 'Baiganwadi' },
  },
  mobilizers: [
    { i: 0, n: 'Priya' },
    { i: 1, n: 'Rahul' },
  ],
  beneficiaries: [
    { id: 1, n: 'Active Youth', c: 'm', mob: 0, d: 0, en: NOW - 10 * 864e5, a: [1, 1, 1] },
    { id: 2, n: 'Risk Youth', c: 'b', mob: 1, d: 0, en: NOW - 20 * 864e5, a: [0, 0, 0] },
    { id: 3, n: 'Dropped Youth', c: 'm', mob: 0, d: 1, en: NOW - 30 * 864e5, a: [0] },
  ],
  attendanceSessions: [
    { id: 'AS-1', c: 'm', d: NOW - 864e5, by: 0 },
  ],
  attendanceRecords: [
    { rid: 'AR-1', sid: 'AS-1', bid: 1, present: 1 },
    { rid: 'AR-2', sid: 'AS-1', bid: 2, present: 9 },
  ],
  visits: [
    { vid: 'V-1', bid: 1, mob: 0, ts: NOW - 864e5, res: 'Met guardian' },
  ],
  sessions: [
    { sid: 'CS-1', c: 'm', mob: 0, f: 'Study circle', w: NOW - 864e5, start: '16:00', end: '17:00', exp: 20, act: 18, status: 'completed' },
    { sid: 'CS-2', c: 'b', mob: 1, f: 'Career talk', w: NOW + 864e5, start: '16:00', end: '17:00', exp: 25, act: null, status: 'scheduled' },
  ],
  sessionOutcomes: [
    { oid: 'SO-1', sid: 'CS-1', exp: 20, act: 18, o: 'High' },
  ],
  feedback: [
    { fid: 'FB-1', c: 'm', b: 1, mob: 0, cat: 'safety', o: 'Safety concern', ts: NOW - 864e5 },
  ],
  followups: [
    { id: 'FU-1', bid: 1, mob: 0, state: 'open', reason: 'safety', priority: 'High', due: NOW - 864e5, created: NOW - 5 * 864e5, hist: [] },
  ],
};

describe('Reports domain', () => {
  it('preserves the beneficiary enrolment invariant', () => {
    const report = calculateBeneficiaryReport(state, NOW);
    expect(report.total).toBe(3);
    expect(report.active + report.reEngaged + report.atRisk + report.dropped).toBe(report.total);
  });

  it('excludes invalid attendance values from the denominator', () => {
    const filtered = {
      ...state,
      attendanceSessions: state.attendanceSessions,
      attendanceRecords: state.attendanceRecords,
    };
    const attendance = calculateAttendanceReport(filtered);
    expect(attendance.denominator).toBe(1);
    expect(attendance.present).toBe(1);
    expect(attendance.rate).toBe(100);
  });

  it('summarizes sessions and expected versus actual attendance', () => {
    const report = calculateSessionReport(state);
    expect(report.total).toBe(2);
    expect(report.completed).toBe(1);
    expect(report.cancelled).toBe(0);
    expect(report.expected).toBe(20);
    expect(report.actual).toBe(18);
  });

  it('applies community and mobilizer filters consistently', () => {
    const report = buildReportData(state, { community: 'm', mobilizer: 0 }, NOW);
    expect(report.beneficiaries.total).toBe(2);
    expect(report.mobilizers).toHaveLength(1);
    expect(report.sessions.completed).toBe(1);
  });

  it('does not fabricate missing historical data', () => {
    const report = buildReportData({ ...state, attendanceSessions: [], attendanceRecords: [] }, {}, NOW);
    expect(report.attendance.denominator).toBe(0);
    expect(report.attendance.rate).toBeNull();
  });

  it('escapes CSV values and blocks formula injection', () => {
    expect(escapeCsvValue('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(escapeCsvValue('A,"B"')).toBe('"A,""B"""');
    expect(reportRowsToCsv(['Name', 'Value'], [['=SUM(A1:A2)', 3]])).toContain("'=SUM(A1:A2)");
  });
});
