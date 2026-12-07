import { describe, expect, it } from 'vitest';
import { reducer, T } from './reducer.js';
import { buildInitialState } from './initialState.js';
import { buildVoicePlan, extractVoiceLog, planToPayload } from '../domain/voiceLog.js';
import { assessRisk } from '../domain/risk.js';
import { followUpStatus } from '../domain/followup.js';
import { summarize } from '../domain/dashboard.js';
import { withFeedbackRisk } from '../domain/feedback.js';

const NOW = new Date(2026, 10, 14, 10).getTime();
const S0 = buildInitialState(NOW);
const SAMPLE = "Visited Deepak's home in Mandala. Mother worried about evening timing. Will follow up Saturday. Registered a new girl Meera Kale in Shivaji Nagar.";
const id = (n) => S0.beneficiaries.find((b) => b.n === n).id;
const payloadFor = (text, tweak = (p) => p, sub = 'sub-1') => {
  const r = extractVoiceLog(text, S0, NOW), plan = buildVoicePlan(r, S0, NOW); tweak(plan); return planToPayload(plan, sub, text);
};
const save = (state, p, now = NOW + 60000) => reducer(state, { type: T.SAVE_VOICE_LOG, payload: p, now });
const deepak = id('Deepak Jadhav'), meera = id('Meera Kale');

describe('SAVE_VOICE_LOG: mandatory sample (link to existing Meera)', () => {
  const s1 = save(S0, payloadFor(SAMPLE));
  it('saves visit, note, feedback, follow-up and a link in ONE log; no duplicate Meera', () => {
    expect(s1.beneficiaries).toHaveLength(S0.beneficiaries.length);
    const v = s1.visits.at(-1); expect(v).toMatchObject({ bid: deepak, res: 'Met guardian', type: 'home', note: 'Mother worried about evening timing', src: 'voice' });
    const fb = s1.feedback[0]; expect(fb).toMatchObject({ b: deepak, t: 'Timing', c: 'm', o: 'Undecided' }); expect(fb.note).toMatch(/Evening timing/);
    const fu = s1.followups.at(-1); expect(fu).toMatchObject({ bid: deepak, reason: 'timing', state: 'open' }); expect(followUpStatus(fu, NOW + 60000)).toBe('Pending'); expect(new Date(fu.due).getDay()).toBe(6);
    const log = s1.voiceLogs.at(-1); expect(log.items.map((i) => i.k)).toEqual(['registration', 'visit', 'note', 'feedback', 'followup']); expect(log.items[0]).toMatchObject({ mode: 'link', ref: meera });
  });
  it('appends the note without overwriting the earlier safety flag on Deepak', () => {
    const b = s1.beneficiaries.find((x) => x.id === deepak); expect(b.note).toMatch(/safety concern/); expect(b.note).toMatch(/evening timing/); expect(b.nl.at(-1).x).toBe('Mother worried about evening timing');
  });
  it('records events and audit for each change', () => {
    const types = s1.events.map((e) => e.type); ['visit_completed', 'note_added', 'feedback_recorded', 'followup_created', 'voice_log_saved'].forEach((t) => expect(types).toContain(t));
    const actions = s1.audit.map((a) => a.action); ['visit.created', 'feedback.created', 'followup.created', 'voice_log.saved', 'voice_log.registration_linked', 'beneficiary.note_added'].forEach((a) => expect(actions).toContain(a));
    expect(s1.events.every((e) => e.ts === NOW + 60000)).toBe(true); expect(new Set(s1.events.map((e) => e.id)).size).toBe(s1.events.length);
  });
  it('is deterministic: replaying on the same state gives the same result', () => { expect(save(S0, payloadFor(SAMPLE))).toEqual(s1); });
  it('dashboard and follow-up data reflect the save', () => {
    expect(s1.visits).toHaveLength(S0.visits.length + 1); expect(s1.followups).toHaveLength(S0.followups.length + 1); expect(summarize(s1, NOW + 60000).consistent).toBe(true);
  });
});

describe('risk recalculation and snapshots', () => {
  it('a completed contact updates last contact, lowers risk, and records a snapshot', () => {
    // Phase 7: the live risk reading includes the capped feedback signal (Deepak has an unresolved safety concern), so both sides use withFeedbackRisk, exactly like the screens and the snapshot do.
    const read = (st) => assessRisk(withFeedbackRisk(st, NOW + 60000).find((b) => b.id === deepak), NOW + 60000);
    const before = read(S0), s1 = save(S0, payloadFor(SAMPLE)), after = read(s1);
    expect(before.reasons.join()).toMatch(/no contact/); expect(after.reasons.join()).not.toMatch(/no contact/); expect(after.score).toBeLessThan(before.score);
    const snap = s1.riskSnapshots.at(-1); expect(snap).toMatchObject({ bid: deepak, cause: 'voice', score: after.score }); expect(s1.riskSnapshots.length).toBeGreaterThan(S0.riskSnapshots.length);
  });
});

describe('contact outcomes', () => {
  const attempt = payloadFor("Went to Deepak's home in Mandala but nobody was home.", (p) => { p.registration.include = false; });
  it('an attempted visit creates NO visit, does not touch last contact, does not change the risk score', () => {
    const s1 = save(S0, attempt), b0 = S0.beneficiaries[deepak], b1 = s1.beneficiaries.find((b) => b.id === deepak);
    expect(s1.visits).toHaveLength(S0.visits.length); expect(b1.lcd).toBe(b0.lcd); expect(b1.note).toBe(b0.note);
    expect(assessRisk(b1, NOW + 60000).score).toBe(assessRisk(b0, NOW + 60000).score);
    expect(b1.nl.at(-1).x).toMatch(/^\[Attempted: Not home\]/); expect(s1.events.map((e) => e.type)).toContain('visit_attempted'); expect(s1.events.map((e) => e.type)).not.toContain('visit_completed');
  });
  it('a plain note via voice does not count as contact either', () => {
    const p = { submissionId: 'n1', mob: 0, note: { bid: deepak, text: 'Teacher says he is busy' } }; const s1 = save(S0, p);
    expect(s1.beneficiaries.find((b) => b.id === deepak).lcd).toBe(S0.beneficiaries[deepak].lcd); expect(s1.visits).toHaveLength(S0.visits.length);
  });
});

describe('registration', () => {
  it('a separate Meera is blocked until explicitly confirmed, then created with guardian, event and snapshot', () => {
    const tweak = (c) => (p) => { p.registration.decision = 'new'; p.registration.confirmNew = c; p.registration.g = 'Anita Kale'; };
    expect(save(S0, payloadFor(SAMPLE, tweak(false)))).toBe(S0); // rejected: same object, nothing changed
    const s1 = save(S0, payloadFor(SAMPLE, tweak(true))); const nb = s1.beneficiaries.at(-1);
    expect(s1.beneficiaries).toHaveLength(S0.beneficiaries.length + 1); expect(nb).toMatchObject({ n: 'Meera Kale', c: 's', g: 'Anita Kale', rf: 'Mobilizer visit', en: NOW + 60000 });
    expect(s1.guardians.at(-1)).toMatchObject({ bid: nb.id, n: 'Anita Kale' }); expect(s1.events.map((e) => e.type)).toContain('beneficiary_registered'); expect(s1.audit.map((a) => a.action)).toContain('beneficiary.created');
    expect(s1.riskSnapshots.some((r) => r.bid === nb.id && r.cause === 'registration')).toBe(true); expect(summarize(s1, NOW + 60000).consistent).toBe(true);
  });
  it('a brand-new child registers directly and can be the subject of the follow-up in the same transaction', () => {
    const p = { submissionId: 'r1', mob: 3, registration: { mode: 'new', name: 'Tara Gupta', c: 's', p: 'Life Skills', g: '', ph: '', lang: 'mr', confirmNew: false }, followup: { bid: 'new', reason: 'welcome', priority: 'Medium', due: NOW + 864e5 } };
    const s1 = save(S0, p), nb = s1.beneficiaries.at(-1); expect(nb.n).toBe('Tara Gupta'); expect(s1.followups.at(-1)).toMatchObject({ bid: nb.id, reason: 'welcome' });
  });
});

describe('atomicity and duplicates', () => {
  it('any invalid part means nothing at all is saved (original state object returned)', () => {
    const bad = [
      (p) => { p.followup.reason = 'nonsense'; }, (p) => { p.mob = 99; }, (p) => { p.feedback.t = 'Nope'; }, (p) => { p.registration = { mode: 'link', id: 99999 }; }, (p) => { p.followup.due = NaN; },
    ];
    bad.forEach((t) => { const p = payloadFor(SAMPLE); t(p); const s1 = save(S0, p); expect(s1).toBe(S0); expect(s1.events).toHaveLength(S0.events.length); expect(s1.audit).toHaveLength(S0.audit.length); });
  });
  it('the same submission cannot be saved twice', () => {
    const p = payloadFor(SAMPLE), s1 = save(S0, p), s2 = save(s1, p);
    expect(s2).toBe(s1); expect(s2.visits).toHaveLength(S0.visits.length + 1); expect(s2.voiceLogs).toHaveLength(1);
  });
  it('a different submission id is a new save', () => { const s1 = save(S0, payloadFor(SAMPLE, (p) => p, 'a')), s2 = save(s1, payloadFor(SAMPLE, (p) => p, 'b')); expect(s2.voiceLogs).toHaveLength(2); });
  it('an already-open follow-up for the same child + reason is not duplicated; everything else still saves', () => {
    const fu = (r) => ({ submissionId: 'f1', mob: 0, visit: { bid: deepak, type: 'home', outcome: 'guardianContacted', note: 'x' }, followup: { bid: deepak, reason: r, priority: 'High', due: NOW + 864e5 } });
    const open = S0.followups.find((f) => f.bid === deepak && f.state === 'open'); expect(open).toBeTruthy();
    const s1 = save(S0, fu(open.reason)); expect(s1.followups).toHaveLength(S0.followups.length); expect(s1.visits).toHaveLength(S0.visits.length + 1); expect(s1.voiceLogs.at(-1).items.find((i) => i.k === 'followup')).toMatchObject({ ref: null, skipped: 'openDuplicate' });
  });
  it('existing actions still work after the refactor (ADD_BENEFICIARY, CREATE_FOLLOWUP)', () => {
    const s1 = reducer(S0, { type: T.ADD_BENEFICIARY, payload: { n: 'Test Child', c: 'm', p: 'Life Skills' }, now: NOW }); expect(s1.beneficiaries.at(-1).n).toBe('Test Child');
    const s2 = reducer(s1, { type: T.CREATE_FOLLOWUP, payload: { bid: s1.beneficiaries.at(-1).id, reason: 'welcome' }, now: NOW }); expect(s2.followups.at(-1).reason).toBe('welcome');
    expect(reducer(s2, { type: T.CREATE_FOLLOWUP, payload: { bid: s1.beneficiaries.at(-1).id, reason: 'welcome' }, now: NOW })).toBe(s2);
  });
});
