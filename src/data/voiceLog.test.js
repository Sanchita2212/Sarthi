import { describe, expect, it } from 'vitest';
import { generateDataset } from './synthetic.js';
import { buildVoicePlan, extractVoiceLog, findCommunity, findDuplicates, planToPayload, redactForAi, resolveDate, validateVoiceLog } from '../domain/voiceLog.js';
import { startOfDay } from '../domain/dates.js';

const NOW = new Date(2026, 10, 14, 10).getTime(); // Saturday 14 Nov 2026 (the demo date)
const ds = generateDataset(NOW);
const state = { ...ds, voiceLogs: [] };
const SAMPLE = "Visited Deepak's home in Mandala. Mother worried about evening timing. Will follow up Saturday. Registered a new girl Meera Kale in Shivaji Nagar.";
const run = (t, c = ds, now = NOW) => extractVoiceLog(t, c, now);
const id = (n) => ds.beneficiaries.find((b) => b.n === n).id;

describe('mandatory sample', () => {
  const r = run(SAMPLE);
  it('matches Deepak Jadhav and Mandala', () => {
    expect(r.beneficiary).toMatchObject({ id: id('Deepak Jadhav'), name: 'Deepak Jadhav', match: 'first-name' });
    expect(r.community).toMatchObject({ key: 'm', name: 'Mandala', source: 'text' });
    expect(r.guardian.relation).toBe('Mother');
  });
  it('visit: guardian contacted, notes kept without the follow-up and registration sentences', () => {
    expect(r.visit).toMatchObject({ kind: 'completed', outcome: 'guardianContacted', type: 'home', bid: id('Deepak Jadhav'), notes: 'Mother worried about evening timing' });
  });
  it('feedback: timing concern, evening timing', () => { expect(r.feedback).toMatchObject({ category: 'Timing', phrase: 'Evening timing', outcome: 'Undecided' }); expect(r.concerns).toHaveLength(1); });
  it('follow-up: timing reason, pending, next Saturday relative to the demo date', () => {
    expect(r.followup).toMatchObject({ bid: id('Deepak Jadhav'), reason: 'timing', source: 'text' });
    const d = new Date(r.followup.due); expect(d.getDay()).toBe(6); expect(Math.round((startOfDay(d) - startOfDay(NOW)) / 864e5)).toBe(7); // today IS Saturday, so "Saturday" = the next one
  });
  it('registration: Meera Kale in Shivaji Nagar (not mistaken for the visited child)', () => { expect(r.registration).toMatchObject({ name: 'Meera Kale', community: 's', gender: 'F' }); expect(r.beneficiary.id).not.toBe(id('Meera Kale')); });
  it('every section carries a confidence value', () => { ['beneficiary', 'community', 'visit', 'feedback', 'followup', 'registration'].forEach((k) => expect(r.confidence[k]).toBeGreaterThan(0.5)); });
  it('does not mutate its input', () => {
    const frozen = JSON.parse(JSON.stringify(ds)); const deep = (o) => { Object.values(o).forEach((v) => v && typeof v === 'object' && deep(v)); return Object.freeze(o); };
    expect(() => run(SAMPLE, deep(frozen))).not.toThrow();
  });
});

describe('Meera duplicate handling', () => {
  const r = run(SAMPLE), meera = ds.beneficiaries.find((b) => b.n === 'Meera Kale');
  it('detects the existing record with guardian and enrolment date', () => {
    expect(r.warnings.map((w) => w.code)).toContain('registrationDuplicate');
    expect(r.registration.duplicates[0]).toMatchObject({ id: meera.id, kind: 'exact', c: 's', en: meera.en, guardian: { name: 'Sunita Kale', rel: 'Mother' } });
  });
  it('defaults to linking, and a link payload creates no registration', () => {
    const plan = buildVoicePlan(r, state, NOW); expect(plan.registration).toMatchObject({ include: true, decision: 'link', linkId: meera.id });
    expect(planToPayload(plan, 's1').registration).toEqual({ mode: 'link', id: meera.id });
  });
  it('a separate record needs explicit confirmation', () => {
    const plan = buildVoicePlan(r, state, NOW); plan.registration.decision = 'new';
    expect(validateVoiceLog(planToPayload(plan, 's1'), state)).toContain('duplicateUnconfirmed');
    plan.registration.confirmNew = true; expect(validateVoiceLog(planToPayload(plan, 's1'), state)).toEqual([]);
  });
  it('near-identical spellings are flagged; unrelated names are not', () => {
    expect(findDuplicates('Mera Kale', 's', ds.beneficiaries, ds.guardians)[0]?.id).toBe(meera.id);
    expect(findDuplicates('Zzzz Qqqq', 's', ds.beneficiaries, ds.guardians)).toEqual([]);
  });
});

describe('community and date rules', () => {
  it('matches names, spacing variants and Hindi/Marathi aliases', () => {
    expect(findCommunity('met them in Mandala', ds.communities)).toBe('m'); expect(findCommunity('Shivajinagar lane 3', ds.communities)).toBe('s');
    expect(findCommunity('मंडाला में', ds.communities)).toBe('m'); expect(findCommunity('शिवाजी नगर येथे', ds.communities)).toBe('s'); expect(findCommunity('nowhere', ds.communities)).toBeNull();
  });
  it('weekday = next occurrence (never today); relative words and Hindi/Marathi weekdays', () => {
    const wed = new Date(2026, 10, 11, 9).getTime(), day = (ts) => new Date(ts).getDay();
    expect(day(resolveDate('follow up Saturday', wed).due)).toBe(6); expect(Math.round((startOfDay(resolveDate('on Saturday', wed).due) - startOfDay(wed)) / 864e5)).toBe(3);
    expect(Math.round((startOfDay(resolveDate('tomorrow', NOW).due) - startOfDay(NOW)) / 864e5)).toBe(1);
    expect(day(resolveDate('शनिवारी भेटू', NOW).due)).toBe(6); expect(day(resolveDate('रविवार को', NOW).due)).toBe(0); expect(resolveDate('sometime', NOW)).toBeNull();
  });
  it('no date heard => default due date plus a warning, low confidence', () => {
    const r = run("Visited Deepak's home in Mandala. Mother worried about evening timing. Will follow up."); expect(r.warnings.map((w) => w.code)).toContain('noFollowupDate'); expect(r.followup.source).toBe('default'); expect(r.confidence.followup).toBeLessThan(0.5);
  });
});

describe('Marathi input', () => {
  it('extracts child, community, guardian concern and date', () => {
    const r = run('Deepak च्या घरी मंडाला येथे भेट दिली. आई संध्याकाळच्या वेळेबद्दल काळजीत आहे. शनिवारी फॉलो-अप करेन.');
    expect(r.beneficiary.id).toBe(id('Deepak Jadhav')); expect(r.community.key).toBe('m'); expect(r.guardian.relation).toBe('Mother');
    expect(r.feedback.category).toBe('Timing'); expect(new Date(r.followup.due).getDay()).toBe(6); expect(r.visit.outcome).toBe('guardianContacted');
  });
});

describe('contact outcomes', () => {
  it('an attempted visit is an attempt, not a visit', () => {
    const r = run("Went to Deepak's home in Mandala but nobody was home."); expect(r.visit).toMatchObject({ kind: 'attempted', outcome: 'notHome' });
    const p = planToPayload(buildVoicePlan(r, state, NOW), 's2'); expect(p.attempt).toBeTruthy(); expect(p.visit).toBeUndefined(); expect(validateVoiceLog(p, state)).toEqual([]);
  });
  it('an unanswered call is noAnswer', () => { expect(run('Called Deepak but no answer').visit.outcome).toBe('noAnswer'); });
  it('unclear contact is flagged and blocks saving until an outcome is chosen', () => {
    const r = run('Visit Deepak in Mandala'); expect(r.warnings.map((w) => w.code)).toContain('noContactEvidence');
    expect(validateVoiceLog(planToPayload(buildVoicePlan(r, state, NOW), 's3'), state)).toContain('outcome');
  });
  it('a contact outcome cannot be saved as an attempt, and vice versa', () => {
    const base = { submissionId: 'x', mob: 0 };
    expect(validateVoiceLog({ ...base, attempt: { bid: 8, outcome: 'guardianContacted' } }, state)).toContain('outcome');
    expect(validateVoiceLog({ ...base, visit: { bid: 8, type: 'home', outcome: 'notHome' } }, state)).toContain('outcome');
  });
});

describe('missing or invalid input', () => {
  it('no child recognised: warning, nothing pre-selected, cannot save', () => {
    const r = run('Mother worried about evening timing. Will follow up Saturday.'); expect(r.beneficiary.id).toBeNull(); expect(r.warnings.map((w) => w.code)).toContain('noBeneficiary');
    const plan = buildVoicePlan(r, state, NOW); expect(plan.visit.include || plan.feedback.include || plan.followup.include).toBe(false);
    expect(validateVoiceLog(planToPayload(plan, 's4'), state)).toEqual(['empty']);
  });
  it('empty and meaningless text never throw', () => {
    expect(run('').warnings[0].code).toBe('emptyText'); expect(run('   ').warnings[0].code).toBe('emptyText');
    const r = run('asdf qwerty zxcv'); expect(r.warnings.map((w) => w.code)).toContain('nothingFound'); expect(validateVoiceLog(planToPayload(buildVoicePlan(r, state, NOW), 's5'), state)).toEqual(['empty']);
  });
  it('two equally good matches are reported as ambiguous, not guessed', () => {
    const c = { ...ds, beneficiaries: [{ id: 1, n: 'Ravi Patil', c: 'm', en: 1 }, { id: 2, n: 'Ravi Shinde', c: 'b', en: 1 }], guardians: [] };
    const r = run('Visited Ravi at home. Mother was there.', c); expect(r.beneficiary.match).toBe('ambiguous'); expect(r.beneficiary.id).toBeNull(); expect(r.beneficiary.candidates).toHaveLength(2);
  });
  it('validation rejects malformed payloads', () => {
    expect(validateVoiceLog(null, state)).toEqual(['invalid']);
    expect(validateVoiceLog({ submissionId: 'a', mob: 99, feedback: { bid: -1, c: 'zz', t: 'Nope', o: 'Undecided' } }, state)).toEqual(expect.arrayContaining(['mobilizer', 'category', 'community']));
  });
});

describe('AI redaction', () => {
  it('masks child names, guardian names and phone numbers before anything leaves the browser', () => {
    const out = redactForAi("Met Deepak Jadhav and Sachin on 9820011096. Deepak is fine.", ds.beneficiaries, ds.guardians);
    expect(out).not.toMatch(/Deepak|Sachin|9820011096/); expect(out).toMatch(/\[NAME\]/); expect(out).toMatch(/\[PHONE\]/);
  });
});
