// Voice Log: rule-based extraction + plan/validation. PURE: never mutates state, never reads the clock (`now` is injected).
// extractVoiceLog() -> structured result with confidence + warnings (parsing only).
// buildVoicePlan() -> editable form model; planToPayload() -> SAVE_VOICE_LOG payload; validateVoiceLog() -> error codes (shared with the reducer).
import { FOLLOWUP, VOICE } from '../config/constants.js';
import { PROGRAMS } from '../config/constants.js';
import { addDays, startOfDay } from './dates.js';
import { defaultDue } from './followup.js';

const L = '\\p{L}\\p{M}\\p{N}';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const norm = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/[’']s\b/g, '').replace(/[’']/g, '');
const tokens = (s) => norm(s).split(new RegExp(`[^${L}]+`, 'u')).filter(Boolean);
// Latin keywords match whole words; Devanagari keywords match as substrings because Hindi/Marathi inflect with suffixes (काळजी -> काळजीत).
const word = (text, w) => (/\P{ASCII}/u.test(w) ? text.includes(w) : new RegExp(`(^|[^${L}])${esc(w)}(?=$|[^${L}])`, 'iu').test(text));
const anyWord = (text, list) => list.some((w) => word(text, w));
const cap = (s) => s.replace(/(^|\s)(\S)/gu, (m, a, b) => a + b.toUpperCase());
const band = (n) => (n >= 0.8 ? 'high' : n >= 0.5 ? 'medium' : 'low');
export const confidenceBand = band;

// ---------- vocabularies (English, Hindi, Marathi) ----------
const REG = /\b(regist\w*|enrol\w*|admitted|sign(?:ed)? up)\b|दर्ज|पंजीकरण|नामांकन|नोंदणी|नाव नोंदवले|दाखल/iu;
const REG_EN = /(?:regist\w*|enrol\w*|admitted|sign(?:ed)? up)\s+(?:a\s+|an\s+|the\s+)?(?:new\s+)?(?:(?:girl|boy|child|student|youth|beneficiary|kid)\s+)?([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+){0,2})/iu;
const REG_DESC = /(?:girl|boy|child|student|youth|लड़की|लड़का|बच्ची|बच्चा|बच्चे|मुलगी|मुलगा|मुलाची|मुलीची)\s+([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+){0,2})/iu;
const STOP = ['in', 'at', 'from', 'of', 'to', 'for', 'with', 'who', 'today', 'yesterday', 'now', 'and', 'near', 'on', 'मध्ये', 'में', 'से', 'को', 'आज', 'काल', 'ला', 'ची', 'चे', 'का', 'की'];
const GIRL = ['girl', 'लड़की', 'बच्ची', 'मुलगी'], BOY = ['boy', 'लड़का', 'बच्चा', 'मुलगा'];
const VISIT_KW = ['visit', 'visited', 'met', 'went', 'called', 'spoke', 'talked', 'revisited', 'मिले', 'मिली', 'गया', 'गयी', 'गई', 'गए', 'मुलाकात', 'भेट', 'भेटलो', 'भेटले', 'गेलो', 'गेले', 'बात', 'फोन', 'बोललो', 'बोलले', 'संपर्क'];
const ATTEMPT_RE = /\b(not home|nobody (?:was )?home|no one (?:was )?home|locked|did ?n[o']?t (?:meet|find|answer|pick)|could ?n[o']?t (?:meet|find|reach)|unable to (?:meet|reach)|not reachable|no answer|didn't pick|not available)\b|नहीं मिले|नहीं मिला|नहीं मिली|घर बंद|फोन नहीं उठाया|नहीं उठाया|भेट झाली नाही|घर बंद|फोन उचलला नाही|भेटले नाहीत|नव्हते/iu;
const NOANSWER_RE = /no answer|did ?n[o']?t (?:answer|pick)|not reachable|फोन नहीं उठाया|नहीं उठाया|फोन उचलला नाही/iu;
const GUARDIAN_REL = [['Mother', ['mother', 'mom', 'mum', 'माँ', 'मां', 'माता', 'आई', 'आईने']], ['Father', ['father', 'dad', 'पिता', 'पापा', 'वडील', 'बाबा']], ['Guardian', ['parent', 'parents', 'guardian', 'family', 'अभिभावक', 'पालक', 'परिवार', 'कुटुंब']], ['Grandparent', ['grandmother', 'grandfather', 'दादी', 'दादा', 'आजी', 'आजोबा']]];
const CONCERN_TRIGGER = ['worried', 'worry', 'concern', 'concerned', 'afraid', 'problem', 'issue', 'unhappy', 'scared', 'refused', 'objection', 'not allow', 'not allowed', "can't", 'cannot', 'चिंता', 'चिंतित', 'परेशान', 'समस्या', 'डर', 'काळजी', 'अडचण', 'भीती', 'चिंताग्रस्त', 'नको', 'मना'];
const CATS = [
  ['Safety', ['safe', 'safety', 'unsafe', 'dark', 'danger', 'dangerous', 'सुरक्षा', 'सुरक्षित', 'असुरक्षित', 'अंधेरा', 'धोका', 'सुरक्षितता']],
  ['Exam / school', ['exam', 'exams', 'test', 'tests', 'परीक्षा', 'पेपर', 'अभ्यास']],
  ['Cost / transport', ['fare', 'bus', 'travel', 'transport', 'cost', 'money', 'expensive', 'किराया', 'खर्च', 'प्रवास', 'भाडे', 'पैसे']],
  ['Distrust', ['trust', 'distrust', 'unsure', 'suspicious', 'विश्वास', 'भरोसा']],
  ['Timing', ['timing', 'timings', 'time', 'evening', 'morning', 'night', 'afternoon', 'clash', 'schedule', 'madrasa', 'slot', 'समय', 'शाम', 'सुबह', 'रात', 'वेळ', 'संध्याकाळ', 'सकाळ', 'वक्त']],
];
const FU_RE = /follow[\s-]?up|call back|come back|revisit|will (?:call|visit|meet|go|come)|visit again|फॉलो|फिर से|दोबारा|पुन्हा|परत|फिर मिलेंग|फिर आऊंग/iu;
const WEEKDAYS = [['sunday', 'sun', 'रविवार', 'रविवारी'], ['monday', 'mon', 'सोमवार', 'सोमवारी'], ['tuesday', 'tue', 'tues', 'मंगलवार', 'मंगळवार', 'मंगळवारी'], ['wednesday', 'wed', 'बुधवार', 'बुधवारी'], ['thursday', 'thu', 'thur', 'thurs', 'गुरुवार', 'बृहस्पतिवार', 'गुरुवारी'], ['friday', 'fri', 'शुक्रवार', 'शुक्रवारी'], ['saturday', 'sat', 'शनिवार', 'शनिवारी']];
const TYPE_KW = [['phone', ['call', 'called', 'phone', 'फोन', 'कॉल']], ['school', ['school', 'teacher', 'स्कूल', 'शाळा', 'शाळेत']], ['centre', ['centre', 'center', 'केंद्र']], ['home', ['home', 'house', 'घर', 'घरी']]];
const ALIASES = { m: ['मंडाला', 'मांडला', 'मंडला'], b: ['बैगनवाड़ी', 'बैगनवाडी', 'बैंगनवाडी', 'बैगनवाडी', 'baiganwadi'], l: ['लल्लूभाई', 'lallubhai', 'लालूभाई'], s: ['शिवाजी नगर', 'शिवाजीनगर', 'shivajinagar'] };

// ---------- small helpers ----------
function lev(a, b) { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let prev = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[n]; }
const splitSentences = (t) => String(t || '').split(/[.!?।\n]+/).map((s) => s.trim()).filter(Boolean);
const stripName = (raw) => { const parts = []; for (const w of raw.trim().split(/\s+/)) { if (STOP.includes(w.toLowerCase())) break; parts.push(w); } return parts.slice(0, 3).join(' '); };

/** Which community (key) a sentence mentions. Handles English names, spacing variants and Hindi/Marathi aliases. */
export function findCommunity(sentence, communities) {
  const n = norm(sentence), flat = n.replace(/\s+/g, '');
  for (const [k, c] of Object.entries(communities)) {
    const name = norm(c.n);
    if (n.includes(name) || flat.includes(name.replace(/\s+/g, '')) || (name.split(' ')[0].length > 5 && word(n, name.split(' ')[0]))) return k;
    if ((ALIASES[k] || []).some((a) => n.includes(norm(a)) || flat.includes(norm(a).replace(/\s+/g, '')))) return k;
  }
  return null;
}

/** Beneficiary candidates mentioned in a sentence: full-name (0.95) beats first-name (0.7, +0.15 when community agrees). */
export function matchBeneficiaries(sentence, beneficiaries, communityKey = null) {
  const n = norm(sentence), tk = new Set(tokens(sentence)), out = [];
  for (const b of beneficiaries) {
    const full = norm(b.n), parts = full.split(' ');
    let score = 0;
    if (n.includes(full) && word(n, full)) score = 0.95;
    else if (tk.has(parts[0]) && parts[0].length > 2) score = 0.7 + (communityKey && b.c === communityKey ? 0.15 : 0);
    if (score) out.push({ id: b.id, name: b.n, c: b.c, score });
  }
  return out.sort((a, b) => b.score - a.score || a.id - b.id);
}

/** Existing beneficiaries that might be the same child as `name` (exact or near-identical spelling). */
export function findDuplicates(name, communityKey, beneficiaries, guardians = []) {
  const target = norm(name).trim(); if (target.length < 2) return [];
  const [f0, ...rest] = target.split(/\s+/), sur0 = rest.join(' ');
  const out = [];
  for (const b of beneficiaries) {
    const full = norm(b.n), [f1, ...r1] = full.split(/\s+/), sur1 = r1.join(' ');
    const kind = full === target ? 'exact' : (lev(full, target) <= 2 && full.length > 4) || (f0 === f1 && sur0 && sur1 && lev(sur0, sur1) <= 1) ? 'similar' : null;
    if (!kind) continue;
    const g = guardians.find((x) => x.bid === b.id);
    out.push({ id: b.id, name: b.n, c: b.c, en: b.en, kind, sameCommunity: b.c === communityKey, guardian: g ? { name: g.n, rel: g.rel, ph: g.ph } : (b.g ? { name: b.g, rel: 'Guardian', ph: b.ph || '' } : null) });
  }
  return out.sort((a, b) => (a.kind === 'exact' ? 0 : 1) - (b.kind === 'exact' ? 0 : 1) || (b.sameCommunity - a.sameCommunity) || a.id - b.id).slice(0, 3);
}

/** 'Saturday' means the NEXT Saturday after today (never today), at local noon. */
export function resolveDate(sentence, now) {
  const n = norm(sentence), today = startOfDay(now), at = (d) => addDays(today, d) + 12 * 36e5;
  const wd = WEEKDAYS.findIndex((names) => anyWord(n, names));
  if (wd >= 0) { const delta = ((wd - new Date(now).getDay() + 7) % 7) || 7; return { due: at(delta), label: WEEKDAYS[wd][0], kind: 'weekday', confidence: 0.9 }; }
  const m = /(?:in\s+)?(\d{1,2})\s*(?:days?|दिन|दिवसांनी|दिवस)/u.exec(n);
  if (m) return { due: at(+m[1]), label: `${m[1]}d`, kind: 'relative', confidence: 0.85 };
  if (/day after tomorrow|परसों|परवा/u.test(n)) return { due: at(2), label: 'dayAfterTomorrow', kind: 'relative', confidence: 0.85 };
  if (anyWord(n, ['tomorrow', 'कल', 'उद्या', 'उद्याला'])) return { due: at(1), label: 'tomorrow', kind: 'relative', confidence: 0.85 };
  if (anyWord(n, ['today', 'आज', 'आज'])) return { due: at(0), label: 'today', kind: 'relative', confidence: 0.8 };
  if (/next week|अगले हफ्ते|अगले सप्ताह|पुढच्या आठवड्यात|पुढील आठवड्यात/u.test(n)) return { due: at(7), label: 'nextWeek', kind: 'relative', confidence: 0.7 };
  return null;
}

const concernOf = (sentence) => {
  const n = norm(sentence);
  const trig = anyWord(n, CONCERN_TRIGGER);
  const hit = CATS.find(([, kws]) => anyWord(n, kws));
  if (!trig && !(hit && hit[0] === 'Safety')) return null;
  const category = hit ? hit[0] : 'Other';
  const ph = /(evening|morning|afternoon|night|weekend|late)\s+(timings?|time|slots?|sessions?)/iu.exec(sentence);
  const phrase = ph ? `${ph[1]} ${ph[2].replace(/s$/i, '')}`.toLowerCase() : (/(?:about|regarding|over|of)\s+([\p{L}\p{M} ]{3,30})$/iu.exec(sentence)?.[1] || '').trim().toLowerCase();
  return { category, phrase: phrase ? phrase[0].toUpperCase() + phrase.slice(1) : '', text: sentence, confidence: hit && trig ? 0.85 : 0.6 };
};

// ---------- the extractor ----------
/** ctx = { beneficiaries, guardians, communities, mobilizers }. Returns the structured result; nothing is saved. */
export function extractVoiceLog(text, ctx, now, lang = 'en-IN') {
  const { beneficiaries = [], guardians = [], communities = {}, mobilizers = [] } = ctx;
  const res = { text, lang, visit: null, beneficiary: { id: null, name: '', match: 'none', candidates: [] }, guardian: null, community: { key: null, name: '', source: 'none' }, mobilizer: { id: null, name: '' },
    feedback: null, followup: null, registration: null, concerns: [], confidence: {}, warnings: [] };
  const warn = (code, data = {}) => res.warnings.push({ code, ...data });
  const sentences = splitSentences(text);
  if (!sentences.length) { warn('emptyText'); return res; }

  const regS = sentences.filter((s) => REG.test(s)), rest = sentences.filter((s) => !REG.test(s));
  const info = rest.map((s) => ({ s, n: norm(s), comm: findCommunity(s, communities) }));
  const mentioned = info.find((x) => x.comm)?.comm ?? null;

  // beneficiary (non-registration sentences only, so the newly registered child is never mistaken for the visited one)
  const pool = new Map();
  info.forEach((x) => matchBeneficiaries(x.s, beneficiaries, mentioned).forEach((c) => { const p = pool.get(c.id); if (!p || c.score > p.score) pool.set(c.id, c); }));
  const cands = [...pool.values()].sort((a, b) => b.score - a.score || a.id - b.id);
  // a named guardian also identifies the child
  if (!cands.length) info.forEach((x) => guardians.forEach((g) => { const gn = norm(g.n); if (word(x.n, gn) && !cands.some((c) => c.id === g.bid)) { const b = beneficiaries.find((q) => q.id === g.bid); if (b) cands.push({ id: b.id, name: b.n, c: b.c, score: 0.75, viaGuardian: g.id }); } }));
  res.beneficiary.candidates = cands.slice(0, 5);
  if (cands.length) {
    const top = cands[0], tie = cands.filter((c) => c.score >= top.score - 0.05);
    if (tie.length > 1) { res.beneficiary = { ...res.beneficiary, match: 'ambiguous' }; warn('ambiguousBeneficiary'); res.confidence.beneficiary = 0.5; }
    else { res.beneficiary = { ...res.beneficiary, id: top.id, name: top.name, match: top.viaGuardian ? 'guardian' : top.score >= 0.95 ? 'exact' : 'first-name' }; res.confidence.beneficiary = Math.min(0.97, top.score); }
  } else if (rest.some((s) => VISIT_KW.some((k) => word(norm(s), k)) || FU_RE.test(s) || concernOf(s))) { warn('noBeneficiary'); res.confidence.beneficiary = 0; }
  const bene = res.beneficiary.id != null ? beneficiaries.find((b) => b.id === res.beneficiary.id) : null;

  // community (visit side)
  if (mentioned) { res.community = { key: mentioned, name: communities[mentioned].n, source: 'text' }; res.confidence.community = 0.9; if (bene && bene.c !== mentioned) warn('communityMismatch', { expected: bene.c, found: mentioned }); }
  else if (bene) { res.community = { key: bene.c, name: communities[bene.c]?.n ?? '', source: 'beneficiary' }; res.confidence.community = 0.7; }
  else if (rest.length) warn('noCommunity');

  // guardian (named, else the child's guardian with the relation heard)
  const all = norm(rest.join('. '));
  const named = guardians.find((g) => (!bene || g.bid === bene.id) && word(all, norm(g.n)));
  const relHit = GUARDIAN_REL.find(([, kws]) => anyWord(all, kws));
  const rec = named || (bene ? guardians.find((g) => g.bid === bene.id) : null);
  if (rec || relHit) res.guardian = { id: rec?.id ?? null, name: rec?.n ?? '', relation: relHit?.[0] ?? rec?.rel ?? 'Guardian', source: named ? 'named' : relHit ? 'relation' : 'record' };

  // mobilizer mentioned by name
  const mob = mobilizers.find((m) => word(all, norm(m.n)) || word(all, norm(m.n.split(' ')[0])));
  if (mob) res.mobilizer = { id: mob.i, name: mob.n };

  // concerns, visit, follow-up
  const concernS = info.map((x) => ({ x, c: concernOf(x.s) })).filter((q) => q.c);
  res.concerns = concernS.map((q) => ({ category: q.c.category, phrase: q.c.phrase, text: q.c.text, confidence: q.c.confidence }));
  if (res.concerns.length) { const c = res.concerns[0]; res.feedback = { category: c.category, phrase: c.phrase, text: c.text, outcome: 'Undecided' }; res.confidence.feedback = c.confidence; }

  const fuS = info.find((x) => FU_RE.test(x.s));
  const visitS = info.find((x) => !FU_RE.test(x.s) && (VISIT_KW.some((k) => word(x.n, k)) || ATTEMPT_RE.test(x.s)) );
  if (visitS || (bene && info.some((x) => ATTEMPT_RE.test(x.s)))) {
    const vs = visitS ?? info.find((x) => ATTEMPT_RE.test(x.s));
    const attempted = info.some((x) => ATTEMPT_RE.test(x.s));
    const typeHit = TYPE_KW.find(([, kws]) => anyWord(vs.n, kws));
    const reached = !!relHit || concernS.length > 0 || /spoke|talked|met|मिले|मिली|बात|भेटलो|भेटले|बोललो/iu.test(vs.s);
    const phone = typeHit?.[0] === 'phone';
    let outcome = null, conf = 0.5;
    if (attempted) { outcome = info.some((x) => NOANSWER_RE.test(x.s)) ? 'noAnswer' : 'notHome'; conf = 0.85; }
    else if (relHit || named) { outcome = phone ? 'phoneAnswered' : 'guardianContacted'; conf = 0.88; }
    else if (reached) { outcome = phone ? 'phoneAnswered' : 'childMet'; conf = 0.65; }
    else warn('noContactEvidence');
    const noteS = info.filter((x) => x !== vs && x !== fuS && (concernS.some((q) => q.x === x) || (!VISIT_KW.some((k) => word(x.n, k)) && x.s.length > 12)));
    const notes = (noteS.length ? noteS.map((x) => x.s) : [vs.s]).join('. ');
    res.visit = { kind: attempted ? 'attempted' : 'completed', outcome, type: typeHit?.[0] ?? 'home', notes, bid: res.beneficiary.id, community: res.community.key };
    res.confidence.visit = bene ? conf : Math.min(conf, 0.4);
  }

  if (fuS) {
    const d = resolveDate(fuS.s, now) ?? resolveDate(rest.join('. '), now);
    const reason = res.feedback ? VOICE.CONCERN_TO_REASON[res.feedback.category] : 'other';
    const priority = reason === 'safety' ? 'High' : 'Medium';
    if (!d) warn('noFollowupDate');
    res.followup = { bid: res.beneficiary.id, reason, priority, due: d?.due ?? defaultDue(now, priority), dueLabel: d?.label ?? 'default', source: d ? 'text' : 'default', notes: '' };
    res.confidence.followup = d ? d.confidence * (bene ? 1 : 0.5) : 0.4;
  }

  // registration
  if (regS.length) {
    const s = regS[0], lower = norm(s), comm = findCommunity(s, communities);
    let name = '', conf = 0.55;
    const m1 = REG_EN.exec(s) || null;
    if (m1) { name = stripName(m1[1]); conf = /^\p{Lu}/u.test(name) ? 0.92 : 0.7; }
    if (!name) { const m2 = REG_DESC.exec(s); if (m2) { name = stripName(m2[1]); conf = 0.7; } }
    name = name.split(/\s+/).filter((w) => !GIRL.concat(BOY, ['new', 'a', 'an']).includes(w.toLowerCase())).join(' ');
    if (name && name === name.toLowerCase()) name = cap(name);
    if (name && Object.values(communities).some((c) => norm(c.n) === norm(name))) name = '';
    const gender = anyWord(lower, GIRL) ? 'F' : anyWord(lower, BOY) ? 'M' : null;
    if (!name) warn('regNameMissing');
    const dups = name ? findDuplicates(name, comm, beneficiaries, guardians) : [];
    if (dups.length) warn('registrationDuplicate', { id: dups[0].id });
    if (!comm) warn('noCommunity');
    res.registration = { name, community: comm, gender, duplicates: dups, program: PROGRAMS[0], sentence: s };
    res.confidence.registration = name ? Math.min(conf, comm ? 1 : 0.6) : 0.2;
  }

  if (!res.visit && !res.feedback && !res.followup && !res.registration && !res.warnings.length) warn('nothingFound');
  else if (!res.visit && !res.feedback && !res.followup && !res.registration) warn('nothingFound');
  return res;
}

// ---------- plan (editable form model) ----------
const outcomeContact = (o) => !!VOICE.OUTCOMES[o]?.contact;
export const isContactOutcome = outcomeContact;

export function buildVoicePlan(r, state, now) {
  const bene = r.beneficiary.id != null ? state.beneficiaries.find((b) => b.id === r.beneficiary.id) : null;
  const reg = r.registration;
  const dupDefault = reg?.duplicates?.[0] ?? null;
  return {
    mob: r.mobilizer.id ?? bene?.mob ?? state.mobilizers.find((m) => m.c === (reg?.community ?? r.community.key))?.i ?? 0,
    beneficiaryId: r.beneficiary.id, community: r.community.key ?? bene?.c ?? Object.keys(state.communities)[0],
    visit: { include: !!r.visit && r.beneficiary.id != null, type: r.visit?.type ?? 'home', outcome: r.visit?.outcome ?? '', notes: r.visit?.notes ?? '' },
    feedback: { include: !!r.feedback && r.beneficiary.id != null, category: r.feedback?.category ?? 'Other', phrase: r.feedback?.phrase ?? '', outcome: r.feedback?.outcome ?? 'Undecided', note: r.feedback?.text ?? '' },
    followup: { include: !!r.followup && r.beneficiary.id != null, reason: r.followup?.reason ?? 'other', priority: r.followup?.priority ?? 'Medium', due: r.followup?.due ?? defaultDue(now, 'Medium'), notes: '' },
    registration: { include: !!reg && !!reg.name, decision: dupDefault ? 'link' : 'new', linkId: dupDefault?.id ?? null, confirmNew: false, name: reg?.name ?? '', c: reg?.community ?? r.community.key ?? Object.keys(state.communities)[0], p: reg?.program ?? PROGRAMS[0], g: '', ph: '', lang: 'hi', duplicates: reg?.duplicates ?? [] },
  };
}

/** Plan -> reducer payload. Only included sections are sent; an unsuccessful contact becomes an `attempt`, never a visit. */
export function planToPayload(plan, submissionId, text = '', lang = 'en-IN') {
  const bid = plan.beneficiaryId, p = { submissionId, text, lang, mob: plan.mob, community: plan.community };
  const v = plan.visit;
  if (v.include && v.outcome) {
    const note = (v.notes || '').trim();
    if (outcomeContact(v.outcome)) { p.visit = { bid, type: v.type, outcome: v.outcome, note }; if (note) p.note = { bid, text: note }; }
    else p.attempt = { bid, type: v.type, outcome: v.outcome, note };
  } else if (v.include) p.visit = { bid, type: v.type, outcome: '', note: (v.notes || '').trim() }; // invalid on purpose: validation asks for an outcome
  if (plan.feedback.include) p.feedback = { bid: bid ?? -1, c: plan.community, t: plan.feedback.category, o: plan.feedback.outcome, note: [plan.feedback.phrase, plan.feedback.note].filter(Boolean).join(': ') };
  if (plan.followup.include) p.followup = { bid, reason: plan.followup.reason, priority: plan.followup.priority, due: plan.followup.due, notes: plan.followup.notes || '' };
  const r = plan.registration;
  if (r.include) p.registration = r.decision === 'link' ? { mode: 'link', id: r.linkId } : { mode: 'new', name: r.name.trim(), c: r.c, p: r.p, g: r.g.trim(), ph: r.ph.trim(), lang: r.lang, confirmNew: !!r.confirmNew };
  return p;
}

/** Shared by UI and reducer. Returns error codes ([] = valid). The reducer saves NOTHING when this is non-empty. */
export function validateVoiceLog(p, state) {
  const err = [], B = state.beneficiaries, has = (id) => B.some((b) => b.id === id);
  if (!p || typeof p !== 'object' || !p.submissionId) return ['invalid'];
  if ((state.voiceLogs || []).some((l) => l.submissionId === p.submissionId)) return ['duplicateSubmission'];
  if (!p.visit && !p.attempt && !p.note && !p.feedback && !p.followup && !p.registration) return ['empty'];
  if (!state.mobilizers[p.mob]) err.push('mobilizer');
  const newReg = p.registration?.mode === 'new';
  const okBid = (bid) => (bid === 'new' ? newReg : Number.isInteger(bid) && has(bid));
  if (p.visit) { if (!okBid(p.visit.bid)) err.push('beneficiary'); if (!VOICE.OUTCOMES[p.visit.outcome]?.contact) err.push('outcome'); }
  if (p.attempt) { if (!okBid(p.attempt.bid)) err.push('beneficiary'); if (VOICE.OUTCOMES[p.attempt.outcome]?.contact !== false) err.push('outcome'); }
  if (p.note && !okBid(p.note.bid)) err.push('beneficiary');
  if (p.feedback) { if (!VOICE.CATEGORIES.includes(p.feedback.t)) err.push('category'); if (!state.communities[p.feedback.c]) err.push('community'); if (p.feedback.bid !== -1 && !okBid(p.feedback.bid)) err.push('beneficiary'); }
  if (p.followup) { if (!okBid(p.followup.bid)) err.push('beneficiary'); if (!FOLLOWUP.REASONS.includes(p.followup.reason)) err.push('reason'); if (!Number.isFinite(p.followup.due)) err.push('due'); }
  const r = p.registration;
  if (r?.mode === 'link' && !has(r.id)) err.push('linkTarget');
  if (newReg) {
    if (!r.name || r.name.trim().length < 2) err.push('regName');
    if (!state.communities[r.c]) err.push('regCommunity');
    if (!PROGRAMS.includes(r.p)) err.push('regProgram');
    if (findDuplicates(r.name || '', r.c, B, state.guardians || []).length && !r.confirmNew) err.push('duplicateUnconfirmed');
  }
  return [...new Set(err)];
}

/** Masks names and phone numbers before any optional AI call (the user must still trigger it explicitly). */
export function redactForAi(text, beneficiaries, guardians = []) {
  let out = String(text || '').replace(/\+?\d[\d\s-]{7,}\d/g, '[PHONE]');
  const names = new Set(); beneficiaries.forEach((b) => { names.add(b.n); names.add(b.n.split(' ')[0]); }); guardians.forEach((g) => { names.add(g.n); names.add(g.n.split(' ')[0]); });
  [...names].filter((n) => n.length > 2).sort((a, b) => b.length - a.length).forEach((n) => { out = out.replace(new RegExp(`(^|[^${L}])${esc(n)}(?=$|[^${L}])`, 'giu'), '$1[NAME]'); });
  return out;
}
