// Deterministic, interconnected synthetic dataset (DEMO / SYNTHETIC). Pure: `now` and `seed` are injected.
// One pass builds every entity so relationships are valid by construction:
//   attendance sessions -> attendance records -> beneficiary history (a/hs, a derived cache of the records)
//   beneficiaries -> guardians, visits, feedback, follow-ups;  community sessions -> session outcomes.
// Risk and status are NOT generated: they emerge from these records via domain/risk.js.
import { DAY, FIELD_MAP, SEED, TARGETS, PROGRAMS } from '../config/constants.js';
import { makeRng } from './rng.js';
import { FIRST_F, FIRST_M, SURNAMES, GUARDIAN_FIRST_F, GUARDIAN_FIRST_M } from './names.js';
import { PERSONAS, PERSONA_REFS } from './beneficiaries.js';
import { COMMUNITIES, FB_SEED, COMMUNITY_THEMES, FEEDBACK_NOTES } from './communities.js';
import { MOBILIZERS } from './mobilizers.js';
import { SESSION_FORMATS } from './sessions.js';
import { buildKnowledge } from './knowledge.js';
import { syntheticActivityCoordinate } from './fieldCoordinates.js';

const pad = (n, w = 4) => String(n).padStart(w, '0');
const noon = (now, off) => { const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + off); return d.getTime(); }; // local noon, off days from today
const LANG_BY_COMM = { m: [['mr', 60], ['hi', 30], ['en', 10]], b: [['hi', 70], ['mr', 20], ['en', 10]], l: [['hi', 55], ['mr', 35], ['en', 10]], s: [['mr', 55], ['hi', 35], ['en', 10]] };
const ARCH = [['steady', 50], ['irregular', 22], ['declining', 10], ['dropout', 8], ['recovering', 5], ['newcomer', 5]];
const VISIT_W = { steady: 1, irregular: 2, declining: 3, dropout: 3, recovering: 3, newcomer: 2, persona: 0 };
const CONCERNS = ['Preparing for school exams', 'Started helping at a family shop', 'Mother worried about evening timing', 'Interested in the cricket sessions', 'Family travelling for a festival', 'Asked about career options', 'Doing well, wants a bigger role'];
const VISIT_NOTES = { home: ['Met guardian, discussed session timing', 'Child at home, promised to attend', 'Guardian asked about the next session'], phone: ['Spoke to guardian by phone', 'Guardian will send the child on Saturday', 'Reminder given for the weekend session'], school: ['Met child at school gate', 'Spoke with class teacher', 'Shared session flyer at school'], centre: ['Child dropped in at the centre', 'Joined a short orientation', 'Collected enrolment form'] };
const COMPLETION_NOTES = ['Spoke to guardian; child will attend this week', 'Home visit done; family agreed to try a daytime session', 'Phone call answered; reminder given', 'Met child at school; confirmed next session', 'Guardian asked for a call back after exams'];
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export function generateDataset(now = Date.now(), seed = SEED) {
  const rnd = makeRng(seed);
  const commKeys = Object.keys(COMMUNITIES), ci = Object.fromEntries(commKeys.map((k, i) => [k, i]));
  const N = TARGETS.attendanceSessionsPerCommunity;
  const mobsOf = Object.fromEntries(commKeys.map((k) => [k, MOBILIZERS.filter((m) => m.c === k)]));
  const sessionTs = (c, k) => now - ((k - 1) * 7 + ci[c] + 1) * DAY; // k = 1 is each community's most recent weekly session (1-4 days ago)

  // ---- attendance sessions (80), ids assigned in chronological order
  const attendanceSessions = commKeys.flatMap((c) => Array.from({ length: N }, (_, j) => ({ c, d: sessionTs(c, N - j), k: N - j, by: mobsOf[c][0].i })))
    .sort((a, b) => a.d - b.d || (a.c < b.c ? -1 : 1)).map((s, i) => ({ id: `AS-${pad(i + 1)}`, ...s }));
  const sessionsByComm = Object.fromEntries(commKeys.map((c) => [c, attendanceSessions.filter((s) => s.c === c)]));

  // ---- people: personas first (stable ids 0..16), then generated
  const used = new Set(PERSONAS.map((r) => r[0]));
  const counts = Object.fromEntries(commKeys.map((c) => [c, 0]));
  const people = PERSONAS.map((r, i) => { counts[r[2]]++; return { id: i, persona: true, arch: 'persona', row: r }; });
  const uniqueName = () => { for (;;) { const girl = rnd.chance(0.5), n = `${rnd.pick(girl ? FIRST_F : FIRST_M)} ${rnd.pick(SURNAMES)}`; if (!used.has(n)) { used.add(n); return { n, girl }; } } };
  while (people.length < TARGETS.beneficiaries) {
    const c = commKeys.reduce((m, k) => (counts[k] < counts[m] ? k : m), commKeys[0]); counts[c]++;
    const arch = rnd.weighted(ARCH), { n, girl } = uniqueName();
    const days = arch === 'newcomer' ? rnd.range(3, 28) : arch === 'dropout' || arch === 'declining' || arch === 'recovering' ? rnd.range(70, 135) : 10 + Math.floor(Math.pow(rnd(), 0.4) * 125);
    people.push({ id: people.length, arch, c, n, girl, days, p: rnd.pick(PROGRAMS), lang: rnd.weighted(LANG_BY_COMM[c]),
      cutD: rnd.range(3, 6), cutP: rnd.range(4, 12), gapEnd: rnd.range(5, 7), dropped: arch === 'dropout' && rnd.chance(0.7) });
  }

  // ---- champions (referrers): the two persona champions + 8 steady generated youth
  const champs = new Set([5, 13]); people.filter((p) => p.arch === 'steady').slice(0, 8).forEach((p) => champs.add(p.id));

  // ---- beneficiaries, guardians, attendance records
  const beneficiaries = [], guardians = [], attendanceRecords = [], mobIdx = Object.fromEntries(commKeys.map((c) => [c, 0]));
  const lastPresent = {}, maxVisit = {};
  for (const p of people) {
    const row = p.row, persona = !!row;
    const c = persona ? row[2] : p.c, n = persona ? row[0] : p.n;
    const days = persona ? (row[9] ?? Math.min(134, 62 + p.id * 5)) : p.days;
    const en = now - days * DAY;
    const mob = persona ? mobsOf[c][0].i : mobsOf[c][mobIdx[c]++ % mobsOf[c].length].i;
    const win = persona ? row[4] : null;
    const prefix = persona ? clamp(win.length ? win.reduce((s, v) => s + v, 0) / win.length : 0.9, 0.35, 0.95) : 0;
    const prefixP = { 'Sana Shaikh': 0.95, 'Kavya Nair': 1, 'Anjali Mishra': 1 }[n] ?? prefix;
    const hs = [];
    for (const s of sessionsByComm[c]) {
      if (s.d <= en) continue;
      const k = s.k; // sessions-from-end: 1 = latest .. N = oldest
      let v;
      if (persona && win.length && k <= win.length) v = win[win.length - k];
      else if (persona) v = rnd() < prefixP ? 1 : 0;
      else {
        const pr = p.arch === 'steady' ? 0.92 : p.arch === 'irregular' ? 0.6 : p.arch === 'declining' ? (k > p.cutD ? 0.9 : 0.1)
          : p.arch === 'dropout' ? (k > p.cutP ? 0.88 : 0.03) : p.arch === 'recovering' ? (k <= 2 ? 1 : k <= p.gapEnd ? 0.05 : 0.9) : 0.9;
        v = rnd() < pr ? 1 : 0;
      }
      hs.push({ d: s.d, v });
      attendanceRecords.push({ sid: s.id, bid: p.id, present: v });
    }
    const presents = hs.filter((h) => h.v);
    lastPresent[p.id] = presents.length ? presents[presents.length - 1].d : null;
    const guardianFirst = persona ? null : rnd.pick(rnd.chance(0.65) ? GUARDIAN_FIRST_F : GUARDIAN_FIRST_M);
    const g = persona ? row[1] : `${guardianFirst} ${n.split(' ').slice(1).join(' ')}`;
    const ph = '98200' + String(10000 + p.id * 137).slice(-5); // synthetic phone numbers (DEMO / SYNTHETIC)
    const lang = persona ? row[7] : p.lang;
    const dropped = persona ? (row[8] || 0) : p.dropped ? 1 : 0;
    let rf, rfid = -1;
    if (persona) { rf = PERSONA_REFS[p.id % 5]; if (rf === 'Kavya Nair') rfid = 5; if (rf === 'Anjali Mishra') rfid = 13; }
    else {
      const kind = rnd.weighted([['Walk-in', 25], ['School visit', 20], ['Mobilizer visit', 25], ['champ', 22], ['Community leader', 8]]);
      const earlier = [...champs].filter((id) => id !== p.id && id < people.length && beneficiaries[id] && beneficiaries[id].en < en);
      if (kind === 'champ' && earlier.length) { rfid = rnd.pick(earlier); rf = beneficiaries[rfid].n; } else rf = kind === 'champ' ? 'Walk-in' : kind;
    }
    guardians.push({ id: `G-${pad(p.id + 1)}`, bid: p.id, n: g, rel: rnd.chance(0.7) ? 'Mother' : rnd.chance(0.6) ? 'Father' : 'Guardian', ph, lang });
    maxVisit[p.id] = persona ? now - (row[5]) * DAY : now - 6 * 36e5;
    beneficiaries.push({ id: p.id, gid: `G-${pad(p.id + 1)}`, n, g, c, p: persona ? row[3] : p.p, a: hs.slice(-8).map((h) => h.v), last: 0, lcd: en, en, ph, rf, rfid, lang, d: dropped,
      hs: hs.slice(-24), nl: [], note: '', mob, pk: MOBILIZERS[mob].pk, arch: undefined });
  }

  // ---- visits (500): grounding visits for personas first, then weighted random visits for generated youth
  const visits = []; const addVisit = (bid, ts, mobi, type, note = '') => visits.push({ bid, ts, mob: mobi, type, res: note ? 'Met guardian' : rnd.pick(['Met guardian', 'Met child', 'Phone answered', 'Not home', 'No answer']), note: note || rnd.pick(VISIT_NOTES[type]) });
  PERSONAS.forEach((r, i) => {
    const b = beneficiaries[i], declared = now - r[5] * DAY;
    if (r[0] === 'Meera Kale') { addVisit(i, b.en, b.mob, 'school', 'Registered after a school visit'); return; }
    if (r[0] === 'Deepak Jadhav') { addVisit(i, now - 14 * DAY, 0, 'home'); addVisit(i, declared, 1, 'home', r[6]); return; } // Priya Verma (0) and Rahul Pawar (1): the duplicate-visit test case
    if (!lastPresent[i] || declared > lastPresent[i]) addVisit(i, declared, b.mob, rnd.pick(['phone', 'home']), r[6] || undefined);
  });
  const pool = people.filter((p) => !p.persona), weights = pool.map((p) => VISIT_W[p.arch]);
  const wTot = weights.reduce((s, w) => s + w, 0);
  const pickWeighted = () => { let x = rnd() * wTot; for (let i = 0; i < pool.length; i++) { x -= weights[i]; if (x < 0) return pool[i]; } return pool[pool.length - 1]; };
  while (visits.length < TARGETS.visits) {
    const p = pickWeighted(), b = beneficiaries[p.id];
    const lo = b.en + 6 * 36e5, ts = Math.round(lo + rnd() * (maxVisit[p.id] - lo));
    const same = rnd.chance(0.85), m = same ? b.mob : rnd.pick(mobsOf[b.c]).i;
    addVisit(p.id, ts, m, rnd.weighted([['home', 50], ['phone', 25], ['school', 15], ['centre', 10]]));
  }
  visits.sort((a, b) => a.ts - b.ts).forEach((v, i) => {
    v.vid = `V-${pad(i + 1)}`;
    v.location = syntheticActivityCoordinate(COMMUNITIES, beneficiaries[v.bid].c, v.vid);
  });

  // ---- notes + last contact (lcd) from records: latest of last attended session and latest visit
  const latestVisit = {}; visits.forEach((v) => { latestVisit[v.bid] = v; });
  beneficiaries.forEach((b) => {
    const row = PERSONAS[b.id], lv = latestVisit[b.id];
    if (row) { if (row[6]) { b.note = row[6]; b.nl = [{ t: now - row[5] * DAY, x: row[6] }]; } }
    else if (lv && rnd.chance(0.15)) { b.note = rnd.pick(CONCERNS); b.nl = [{ t: lv.ts, x: b.note }]; lv.note = b.note; }
    const lcd = Math.min(now, Math.max(lastPresent[b.id] ?? 0, lv ? lv.ts : 0, row ? now - row[5] * DAY : 0, b.en));
    b.lcd = lcd; b.last = Math.floor((now - lcd) / DAY);
  });

  // ---- feedback (250): original 12, Deepak's guardian concern, then generated; linked rows reference enrolled youth
  const byComm = Object.fromEntries(commKeys.map((c) => [c, beneficiaries.filter((b) => b.c === c)]));
  const guardianOf = (bid) => `G-${pad(bid + 1)}`;
  const feedback = FB_SEED.map((r, i) => ({ c: r[0], t: r[1], o: r[2], note: r[3], r: r[4] || '', b: -1, gid: null, mob: mobsOf[r[0]][0].i, ts: now - (i * 6 + 2) * DAY }));
  feedback.push({ c: 'm', t: 'Safety', o: 'Undecided', note: 'Mother worried about evening timing', r: '', b: 8, gid: guardianOf(8), mob: 1, ts: beneficiaries[8].lcd });
  while (feedback.length < TARGETS.feedback) {
    const c = rnd.pick(commKeys), t = rnd.weighted(COMMUNITY_THEMES[c]);
    const o = t === 'Other' ? rnd.weighted([['Interested', 50], ['Undecided', 30], ['Refused', 20]]) : rnd.weighted([['Interested', 22], ['Undecided', 36], ['Refused', 42]]);
    let b = -1, ts = now - rnd.range(1, 135) * DAY;
    if (rnd.chance(0.55)) { const cand = byComm[c].filter((x) => x.en < now - 3 * DAY); const x = rnd.pick(cand); b = x.id; ts = Math.round(x.en + rnd() * (now - 2 * DAY - x.en)); }
    feedback.push({ c, t, o, note: rnd.pick(FEEDBACK_NOTES[t]), r: o === 'Interested' && rnd.chance(0.3) ? beneficiaries[rnd.pick([...champs])].n : '', b, gid: b >= 0 ? guardianOf(b) : null, mob: rnd.pick(mobsOf[c]).i, ts });
  }
  feedback.forEach((f, i) => { f.fid = `FB-${pad(i + 1)}`; });

  // ---- follow-ups (200): open ones follow the archetype; the rest are completed history
  const followups = []; const openKeys = new Set();
  const addFU = (bid, reason, priority, dueOff, state, extra = {}) => {
    const key = `${bid}|${reason}`; if (state === 'open' && openKeys.has(key)) return;
    if (state === 'open') openKeys.add(key);
    const b = beneficiaries[bid], due = noon(now, dueOff), created = extra.created ?? due - rnd.range(1, 6) * DAY;
    const hist = [{ ts: created, action: 'created', by: 'system' }];
    if (extra.resched) hist.push({ ts: created + DAY, action: 'rescheduled', from: due - 3 * DAY, to: due, by: 'system' });
    if (state === 'completed') hist.push({ ts: extra.completed, action: 'completed', by: 'system' });
    followups.push({ bid, gid: b.gid, reason, priority, mob: b.mob, due, state, notes: extra.notes || '', created: Math.min(created, now), completed: extra.completed || null, hist });
  };
  const prioOf = { declining: 'High', dropout: 'High', recovering: 'Medium', irregular: 'Medium' };
  const reasonOf = { declining: 'absences', dropout: 'noContact', recovering: 'reengage', irregular: 'lowAttendance' };
  const dueOff = () => rnd.weighted([[-rnd.range(1, 12), 35], [0, 15], [rnd.range(1, 9), 50]]);
  addFU(8, 'safety', 'High', 0, 'open'); addFU(1, 'noContact', 'High', -3, 'open'); addFU(4, 'absences', 'Medium', 2, 'open'); addFU(5, 'absences', 'High', 0, 'open'); addFU(16, 'welcome', 'Low', 3, 'open');
  for (const p of people) { if (followups.length >= 85) break; if (p.persona || p.dropped || !reasonOf[p.arch] || !rnd.chance(0.55)) continue; const off = dueOff(); addFU(p.id, reasonOf[p.arch], prioOf[p.arch], off, 'open', { resched: off > 0 && rnd.chance(0.25) }); }
  const nonPersona = people.filter((p) => !p.persona);
  while (followups.length < TARGETS.followups) {
    const p = rnd.pick(nonPersona), done = noon(now, -rnd.range(1, 120)), reason = rnd.pick(['absences', 'lowAttendance', 'noContact', 'guardianConcern', 'exam', 'work', 'reengage']);
    if (done < beneficiaries[p.id].en) continue;
    addFU(p.id, reason, rnd.pick(['High', 'Medium', 'Low']), Math.round((done - noon(now, 0)) / DAY), 'completed', { completed: done, created: done - rnd.range(1, 6) * DAY, notes: rnd.pick(COMPLETION_NOTES) });
  }
  followups.sort((a, b) => a.created - b.created).forEach((f, i) => { f.id = `FU-${pad(i + 1)}`; });

  // ---- community sessions (80 = 60 past with outcomes + 20 scheduled) and outcomes (60)
  const themeOf = (c) => COMMUNITY_THEMES[c].slice(0, 2).map((x) => x[0]);
  const fits = (fmt, c) => fmt.tg.some((t) => COMMUNITIES[c].int.includes(t)) || fmt.ad.some((a) => themeOf(c).includes(a));
  const pickFormat = (c) => { const ok = SESSION_FORMATS.filter((f) => fits(f, c)); return rnd.chance(0.5) && ok.length ? rnd.pick(ok) : rnd.pick(SESSION_FORMATS); };
  const sessions = [], sessionOutcomes = [];
  const at16 = (off) => { const d = new Date(noon(now, off)); d.setHours(16, 0, 0, 0); return d.getTime(); };
  const nPast = TARGETS.outcomes, nFuture = TARGETS.sessions - nPast;
  for (let i = 0; i < nPast + nFuture; i++) {
    const past = i < nPast, c = commKeys[i % 4], fmt = pickFormat(c);
    const w = past ? at16(-(3 + Math.floor(i * 2.2) + rnd.int(2))) : at16(i === nPast ? 0 : 1 + Math.floor((i - nPast) * 2.8));
    const exp = rnd.range(18, 31);
    const ratio = fmt.f === 'Classroom talk' ? 0.2 + rnd() * 0.25 : fits(fmt, c) ? 0.55 + rnd() * 0.4 : 0.3 + rnd() * 0.35;
    const act = past ? Math.round(exp * ratio) : null;
    sessions.push({ c, f: fmt.f, cat: fmt.cat, w, time: '16:00', aud: COMMUNITIES[c].age, exp, act, st: past ? 'completed' : 'scheduled', mob: mobsOf[c][0].i });
  }
  sessions.sort((a, b) => a.w - b.w).forEach((s, i) => { s.sid = `CS-${pad(i + 1, 3)}`; });
  sessions.filter((s) => s.st === 'completed').forEach((s, i) => {
    const o = s.act / s.exp >= 0.6 ? 'High' : 'Low';
    sessionOutcomes.push({ oid: `SO-${pad(i + 1, 3)}`, sid: s.sid, c: s.c, f: s.f, o, exp: s.exp, act: s.act, ts: s.w + 3 * 36e5, note: o === 'High' ? 'Good turnout; several guardians stayed to ask questions' : 'Turnout below expectation; check timing and venue before repeating' });
  });

  const mobilizerAssignments = MOBILIZERS.map((m, i) => ({ id: `MA-${pad(i + 1)}`, mob: m.i, community: m.c, assignedAt: now - FIELD_MAP.ASSIGNMENT_AGE_DAYS * DAY, endedAt: null, by: 'synthetic seed' }));
  return { beneficiaries, guardians, communities: COMMUNITIES, mobilizers: MOBILIZERS, mobilizerAssignments, attendanceSessions: attendanceSessions.map(({ k: _k, ...x }) => x), attendanceRecords: attendanceRecords.map((r, i) => ({ rid: `AR-${pad(i + 1, 5)}`, ...r })),
    visits, feedback, followups, sessions, sessionOutcomes, knowledge: buildKnowledge(now), formats: SESSION_FORMATS };
}
