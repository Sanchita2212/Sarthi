import { describe, expect, it } from 'vitest';
import { reducer, T } from './reducer.js';
import { buildInitialState } from './initialState.js';
import { buildVoicePlan, extractVoiceLog, planToPayload } from '../domain/voiceLog.js';
import { assessRisk } from '../domain/risk.js';
import { summarize } from '../domain/dashboard.js';
import { communityProfile } from '../domain/community.js';
import { categoryOf, feedbackAnalytics, filterFeedback, sourceOf, withFeedbackRisk } from '../domain/feedback.js';
import { DAY } from '../config/constants.js';

const NOW = new Date(2026, 10, 14, 12).getTime(), AT = NOW + 60000, S0 = buildInitialState(NOW);
const run = (s, type, payload, now = AT) => reducer(s, { type, payload, now });
const live = (s, id) => assessRisk(withFeedbackRisk(s, AT).find((b) => b.id === id), AT);
// a calm child: enrolled for a while, no feedback, no open follow-ups, risk score 0
const kid = S0.beneficiaries.find((b) => !b.d && b.en < NOW - 40 * DAY && !S0.feedback.some((f) => f.b === b.id) && !S0.followups.some((f) => f.bid === b.id && f.state === 'open') && assessRisk(b, AT).score === 0);
const P = (o = {}) => ({ b: kid.id, c: kid.c, cat: 'timing', o: 'Undecided', note: 'Evening batch clashes with tuition', src: 'phone', mob: kid.mob, ts: NOW, gn: '', ...o });
const openFU = (s, reason) => s.followups.filter((f) => f.bid === kid.id && f.state === 'open' && f.reason === reason);

describe('CREATE_FEEDBACK', () => {
  const s1 = run(S0, T.CREATE_FEEDBACK, P());
  it('adds one record at the top with the next id, category, legacy theme, guardian and source', () => {
    expect(s1.feedback).toHaveLength(S0.feedback.length + 1);
    expect(s1.feedback[0]).toMatchObject({ fid: `FB-${String(S0.feedback.length + 1).padStart(4, '0')}`, b: kid.id, gid: kid.gid, c: kid.c, cat: 'timing', t: 'Timing', o: 'Undecided', src: 'phone', mob: kid.mob });
    expect(s1.feedback.slice(1)).toEqual(S0.feedback); // nothing else changed
  });
  it('writes an audit entry and an event', () => {
    expect(s1.audit.some((a) => a.action === 'feedback.created' && a.entityId === s1.feedback[0].fid)).toBe(true);
    expect(s1.events.some((e) => e.type === 'feedback_recorded' && e.bid === kid.id)).toBe(true);
  });
  it('rejects invalid input by returning the same state object', () => {
    [{ cat: 'nope' }, { o: '' }, { b: 99999 }, { mob: 99 }, { ts: NOW + 5 * DAY }, { note: 'x'.repeat(400) }].forEach((o) => expect(run(S0, T.CREATE_FEEDBACK, P(o))).toBe(S0));
  });
  it('duplicate prevention: the same feedback twice is stored once; a different outcome is a different record', () => {
    expect(run(s1, T.CREATE_FEEDBACK, P())).toBe(s1);
    expect(run(s1, T.CREATE_FEEDBACK, P({ o: 'Refused' })).feedback).toHaveLength(s1.feedback.length + 1);
  });
  it('is deterministic', () => { expect(run(S0, T.CREATE_FEEDBACK, P())).toEqual(s1); });
  it('community-level feedback (no child) is allowed and carries the guardian name', () => {
    const s = run(S0, T.CREATE_FEEDBACK, P({ b: -1, c: 'l', gn: 'A parent', mob: S0.mobilizers.find((m) => m.c === 'l').i }));
    expect(s.feedback[0]).toMatchObject({ b: -1, gid: null, c: 'l', gn: 'A parent' });
  });
});

describe('UPDATE_FEEDBACK / RESOLVE_FEEDBACK / DELETE_FEEDBACK', () => {
  const s1 = run(S0, T.CREATE_FEEDBACK, P()), fid = s1.feedback[0].fid;
  it('edits fields, audits only what changed, and ignores no-op or invalid edits', () => {
    const s2 = run(s1, T.UPDATE_FEEDBACK, { fid, patch: { note: 'Moved to weekend batch', o: 'Interested' } });
    expect(s2.feedback[0]).toMatchObject({ note: 'Moved to weekend batch', o: 'Interested', cat: 'timing' });
    const au = s2.audit.find((a) => a.action === 'feedback.updated' && a.entityId === fid); expect(Object.keys(au.next).sort()).toEqual(['note', 'o']); expect(au.prev.o).toBe('Undecided');
    expect(run(s1, T.UPDATE_FEEDBACK, { fid, patch: { note: s1.feedback[0].note } })).toBe(s1); expect(run(s1, T.UPDATE_FEEDBACK, { fid, patch: { ts: NOW + 9 * DAY } })).toBe(s1); expect(run(s1, T.UPDATE_FEEDBACK, { fid: 'FB-9999', patch: { o: 'Refused' } })).toBe(s1);
  });
  it('editing into a duplicate of another record is blocked', () => {
    const s2 = run(s1, T.CREATE_FEEDBACK, P({ o: 'Refused' })), other = s2.feedback[0].fid;
    expect(run(s2, T.UPDATE_FEEDBACK, { fid: other, patch: { o: 'Undecided' } })).toBe(s2);
  });
  it('re-linking to another child re-derives community and guardian', () => {
    const other = S0.beneficiaries.find((b) => b.c !== kid.c && !b.d && b.en < NOW - 40 * DAY), s2 = run(s1, T.UPDATE_FEEDBACK, { fid, patch: { b: other.id, mob: other.mob } });
    expect(s2.feedback[0]).toMatchObject({ b: other.id, c: other.c, gid: other.gid });
  });
  it('resolve marks the concern Resolved, appends the note and moves the resolution rate', () => {
    const before = feedbackAnalytics(s1.feedback, s1, AT).resolution, s2 = run(s1, T.RESOLVE_FEEDBACK, { fid, note: 'Weekend batch agreed' }), r = s2.feedback[0];
    expect(r.o).toBe('Resolved'); expect(r.note).toMatch(/Resolved: Weekend batch agreed/); expect(s2.audit.some((a) => a.action === 'feedback.resolved' && a.entityId === fid)).toBe(true);
    const after = feedbackAnalytics(s2.feedback, s2, AT).resolution; expect(after.resolved).toBe(before.resolved + 1); expect(after.open).toBe(before.open - 1);
    expect(run(s2, T.RESOLVE_FEEDBACK, { fid })).toBe(s2); // already resolved
  });
  it('a new Resolved entry closes EARLIER open concerns of the same child and category only', () => {
    let s = run(S0, T.CREATE_FEEDBACK, P({ ts: NOW - 5 * DAY })); s = run(s, T.CREATE_FEEDBACK, P({ cat: 'transport', note: 'fare', ts: NOW - 5 * DAY }));
    const s2 = run(s, T.CREATE_FEEDBACK, P({ o: 'Resolved', note: 'Moved the slot', ts: NOW - DAY })), by = (c) => s2.feedback.filter((f) => f.b === kid.id && categoryOf(f) === c);
    expect(by('timing').every((f) => f.o === 'Resolved')).toBe(true); expect(by('transport')[0].o).toBe('Undecided');
  });
  it('delete removes a manual record with an audit entry; Voice Log records cannot be deleted', () => {
    const s2 = run(s1, T.DELETE_FEEDBACK, { fid }); expect(s2.feedback.find((f) => f.fid === fid)).toBeUndefined(); expect(s2.audit.some((a) => a.action === 'feedback.deleted' && a.entityId === fid)).toBe(true);
    const vl = { ...s1, feedback: [{ ...s1.feedback[0], vlid: 'VL-0001' }, ...s1.feedback.slice(1)] }; expect(run(vl, T.DELETE_FEEDBACK, { fid })).toBe(vl);
  });
});

describe('risk integration', () => {
  it('an unresolved safety concern adds exactly 1 point with a reason and a snapshot; the child is not made High', () => {
    const before = live(S0, kid.id), s1 = run(S0, T.CREATE_FEEDBACK, P({ cat: 'safety', o: 'Safety concern', note: 'Walk home feels unsafe' })), after = live(s1, kid.id);
    expect(after.score).toBe(before.score + 1); expect(after.level).toBe('Low'); expect(after.reasons).toContain('unresolved safety concern in feedback');
    const snap = s1.riskSnapshots.at(-1); expect(snap).toMatchObject({ bid: kid.id, cause: 'feedback', score: after.score });
  });
  it('resolving it removes the point and records another snapshot', () => {
    const s1 = run(S0, T.CREATE_FEEDBACK, P({ cat: 'safety', o: 'Undecided' })), s2 = run(s1, T.RESOLVE_FEEDBACK, { fid: s1.feedback[0].fid, note: 'ok' });
    expect(live(s2, kid.id).score).toBe(0); expect(s2.riskSnapshots.at(-1)).toMatchObject({ bid: kid.id, score: 0, cause: 'feedback' });
  });
  it('several negative entries without safety stay Low (no automatic high risk)', () => {
    let s = S0; ['timing', 'family', 'education', 'financial'].forEach((c, i) => { s = run(s, T.CREATE_FEEDBACK, P({ cat: c, o: 'Refused', note: `n${i}`, ts: NOW - i * DAY })); });
    expect(live(s, kid.id).level).toBe('Low'); expect(live(s, kid.id).score).toBeLessThanOrEqual(2);
  });
  it('positive feedback adds no risk', () => { const s = run(S0, T.CREATE_FEEDBACK, P({ cat: 'positive', o: 'Interested', note: 'Happy' })); expect(live(s, kid.id).score).toBe(0); });
  it('dashboard totals stay consistent and equal the community totals after feedback changes risk', () => {
    const s = run(S0, T.CREATE_FEEDBACK, P({ cat: 'safety', o: 'Undecided' })), d = summarize(s, AT), P4 = Object.keys(s.communities).map((k) => communityProfile(s, k, AT));
    expect(d.consistent).toBe(true); expect(P4.reduce((a, p) => a + p.atRisk, 0)).toBe(d.atRisk); expect(P4.every((p) => p.consistent)).toBe(true);
  });
});

describe('follow-up creation from feedback', () => {
  it('unresolved safety creates ONE High safety follow-up that points at the feedback; a second safety entry does not duplicate it', () => {
    const s1 = run(S0, T.CREATE_FEEDBACK, P({ cat: 'safety', o: 'Safety concern' })), fu = openFU(s1, 'safety');
    expect(fu).toHaveLength(1); expect(fu[0]).toMatchObject({ priority: 'High', fbid: s1.feedback[0].fid, mob: kid.mob }); expect(s1.events.some((e) => e.type === 'followup_created' && e.entityId === fu[0].id)).toBe(true);
    const s2 = run(s1, T.CREATE_FEEDBACK, P({ cat: 'safety', o: 'Undecided', note: 'again', ts: NOW - DAY })); expect(openFU(s2, 'safety')).toHaveLength(1);
  });
  it('transport barrier creates a Medium transport follow-up; positive and single timing feedback create none', () => {
    expect(openFU(run(S0, T.CREATE_FEEDBACK, P({ cat: 'transport', o: 'Refused' })), 'transport')[0]).toMatchObject({ priority: 'Medium' });
    expect(run(S0, T.CREATE_FEEDBACK, P({ cat: 'positive', o: 'Interested' })).followups).toHaveLength(S0.followups.length);
    expect(run(S0, T.CREATE_FEEDBACK, P()).followups).toHaveLength(S0.followups.length);
  });
  it('repeated timing concern creates a timing follow-up on the second entry', () => {
    const s1 = run(S0, T.CREATE_FEEDBACK, P({ ts: NOW - 3 * DAY })), s2 = run(s1, T.CREATE_FEEDBACK, P({ note: 'still clashes', ts: NOW - DAY }));
    expect(openFU(s1, 'timing')).toHaveLength(0); expect(openFU(s2, 'timing')).toHaveLength(1);
  });
  it('a resolved concern creates no follow-up, and an existing open follow-up for the reason is reused', () => {
    expect(run(S0, T.CREATE_FEEDBACK, P({ cat: 'safety', o: 'Resolved' })).followups).toHaveLength(S0.followups.length);
    const withFU = run(S0, T.CREATE_FOLLOWUP, { bid: kid.id, reason: 'transport', priority: 'Low' }), s = run(withFU, T.CREATE_FEEDBACK, P({ cat: 'transport', o: 'Refused' }));
    expect(openFU(s, 'transport')).toHaveLength(1); expect(openFU(s, 'transport')[0].fbid).toBeUndefined();
  });
});

describe('Voice Log integration', () => {
  const text = `Visited ${kid.n}'s home in ${S0.communities[kid.c].n}. Mother worried about safety at night. Will follow up Saturday.`;
  const pay = (sub) => { const r = extractVoiceLog(text, S0, NOW), plan = buildVoicePlan(r, S0, NOW); plan.beneficiaryId = kid.id; plan.mob = kid.mob; return planToPayload(plan, sub, text); };
  const p = pay('sub-fb-1'), s1 = run(S0, T.SAVE_VOICE_LOG, p);
  it('feedback saved from Voice Log carries its source reference and category, and shows up in the feedback analytics', () => {
    const f = s1.feedback[0], log = s1.voiceLogs.at(-1);
    expect(p.feedback).toBeTruthy(); expect(f).toMatchObject({ b: kid.id, src: 'voice_log', vlid: log.id, cat: 'safety' }); expect(sourceOf(f)).toBe('voice_log'); expect(log.items.some((i) => i.k === 'feedback' && i.ref === f.fid)).toBe(true);
    expect(filterFeedback(s1.feedback, { src: 'voice_log' })).toHaveLength(1); expect(feedbackAnalytics(s1.feedback, s1, AT).total).toBe(feedbackAnalytics(S0.feedback, S0, AT).total + 1);
  });
  it('repeating the same transaction (same submission id) creates no second feedback record', () => {
    const s2 = run(s1, T.SAVE_VOICE_LOG, pay('sub-fb-1')); expect(s2).toBe(s1); expect(s2.feedback.filter((x) => x.vlid)).toHaveLength(1);
  });
  it('the safety concern raised by voice also drives the risk reading and exactly one open safety follow-up', () => {
    expect(live(s1, kid.id).reasons).toContain('unresolved safety concern in feedback'); expect(openFU(s1, 'safety')).toHaveLength(1);
  });
  it('a Voice Log record can be edited (but its source stays) and resolved', () => {
    const fid = s1.feedback[0].fid, s2 = run(s1, T.UPDATE_FEEDBACK, { fid, patch: { src: 'phone', note: 'Edited' } });
    expect(s2.feedback[0]).toMatchObject({ note: 'Edited', src: 'voice_log', vlid: s1.feedback[0].vlid }); expect(run(s2, T.RESOLVE_FEEDBACK, { fid }).feedback[0].o).toBe('Resolved');
  });
});

describe('community insights and dashboard consistency', () => {
  it('a new unresolved safety concern shows in the community profile, and lowers receptiveness and the health index', () => {
    const before = communityProfile(S0, kid.c, AT), s1 = run(S0, T.CREATE_FEEDBACK, P({ cat: 'safety', o: 'Safety concern' })), after = communityProfile(s1, kid.c, AT);
    expect(after.feedback.total).toBe(before.feedback.total + 1); expect(after.feedback.insights.unresolved).toBe(before.feedback.insights.unresolved + 1); expect(after.feedback.insights.safetyOpen).toBe(before.feedback.insights.safetyOpen + 1);
    expect(after.feedback.insights.receptiveness).toBeLessThan(before.feedback.insights.receptiveness); expect(after.health.score).toBeLessThanOrEqual(before.health.score);
    expect(Object.values(after.feedback.outcomes).reduce((a, x) => a + x, 0)).toBe(after.feedback.total);
  });
  it('overview totals equal the listing and the sum of the community totals (seeded data)', () => {
    const a = feedbackAnalytics(S0.feedback, S0, AT), rows = filterFeedback(S0.feedback, {});
    expect(a.total).toBe(rows.length); expect(a.byCommunity.reduce((s, c) => s + c.total, 0)).toBe(a.total);
    Object.keys(S0.communities).forEach((k) => expect(communityProfile(S0, k, AT).feedback.insights.total).toBe(a.byCommunity.find((c) => c.c === k).total));
    expect(a.resolution.resolved + a.resolution.open).toBe(a.negative);
  });
  it('filters change the overview consistently with the listing', () => {
    const rows = filterFeedback(S0.feedback, { c: 'm', cat: 'safety' }), a = feedbackAnalytics(rows, S0, AT); expect(a.total).toBe(rows.length); expect(a.byCommunity.find((c) => c.c === 'm').total).toBe(rows.length);
  });
});
