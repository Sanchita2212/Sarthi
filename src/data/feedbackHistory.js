// Historical feedback for the Phase 7 screen. DEMO / SYNTHETIC. Appended AFTER the original 250 records (which are untouched);
// uses its OWN seeded random stream, so generateDataset() output (300 beneficiaries, 250 feedback, ...) is identical to Phase 6.
// Every record references a real beneficiary / community / mobilizer, is dated after enrolment, and is never in the future.
import { DAY, FEEDBACK, SEED } from '../config/constants.js';
import { COMMUNITY_THEMES } from './communities.js';
import { makeRng } from './rng.js';

export const HISTORY = { RANDOM: 150, REPEAT_CHILDREN: 14 };
const pad = (n) => String(n).padStart(4, '0');

const NOTES = {
  safety: ['Mother does not want the child out after dark', 'Walk home from the venue feels unsafe', 'Guardian asked who supervises the session', 'Older girls were teased on the lane near the venue'],
  timing: ['Session clashes with tuition', 'Child helps at the family stall in the evening', 'Prefers weekend mornings', 'Madrasa timing overlaps with the session'],
  transport: ['No bus fare for the session', 'The venue is too far on foot', 'Cannot spare the fare every week', 'Asked about travel support'],
  family: ['Elders unsure about mixed groups', 'Father wants the child to earn first', 'Family travelling for a festival', 'Mother wants a relative to accompany the child'],
  education: ['Board exam preparation', 'School asked the child to focus on studies', 'Unit tests next week', 'Tuition clashes with sessions'],
  financial: ['Cannot afford to miss a day of work', 'Asked whether the programme has any fee', 'Child needed for a part-time job', 'Family spending on school fees this term'],
  accessibility: ['Venue has steps; a family member uses a wheelchair', 'Asked for materials in a larger print', 'Child needs a quieter room', 'No toilet access near the venue'],
  positive: ['Child talks about the session at home', 'Guardian happy with the mentor', 'Brother wants to join too', 'Asked for the next session date'],
  other: ['Asked for the next session date', 'Heard from a neighbour', 'Wants to know about the livelihood track', 'Interested in the sports activities'],
};
const RESOLVED = {
  safety: ['Mentor walked the group home; guardian reassured', 'Moved the session to daylight hours'],
  timing: ['Moved the child to the weekend batch', 'Agreed a later start time'],
  transport: ['Arranged a shared auto for the group', 'Venue changed to the community hall nearby'],
  family: ['Elder visited the session and was reassured', 'Guardian now attends the first session with the child'],
  education: ['Agreed a lighter schedule during exams', 'Study circle added after the session'],
  financial: ['Explained there is no fee; guardian agreed', 'Shifted to the livelihood track with a stipend'],
  accessibility: ['Moved to the ground-floor room', 'Large-print material provided'],
  positive: [''], other: ['Answered the guardian’s questions'],
};

/** Category weights per community, derived from the existing objection-theme weights (so the mix follows each community's known issues). */
function weightsFor(c) {
  const w = {};
  COMMUNITY_THEMES[c].forEach(([theme, n]) => {
    if (theme === 'Cost / transport') { w.transport = (w.transport || 0) + n * 0.5; w.financial = (w.financial || 0) + n * 0.5; return; }
    const cat = FEEDBACK.THEME_TO_CAT[theme]; w[cat] = (w[cat] || 0) + n;
  });
  w.accessibility = 8; w.positive = 26;
  return Object.entries(w);
}
const outcomeWeights = (cat) => (cat === 'positive' ? [['Interested', 50], ['Re-engaged', 35], ['Resolved', 15]]
  : cat === 'safety' ? [['Safety concern', 35], ['Undecided', 20], ['Refused', 15], ['Resolved', 30]]
    : [['Undecided', 30], ['Refused', 25], ['Resolved', 30], ['Re-engaged', 15]]);

export function generateFeedbackHistory(ds, now, seed = SEED) {
  const rnd = makeRng((seed ^ 0x7f3a9c15) >>> 0), comms = Object.keys(ds.communities);
  const mobsOf = Object.fromEntries(comms.map((c) => [c, ds.mobilizers.filter((m) => m.c === c)]));
  const eligible = Object.fromEntries(comms.map((c) => [c, ds.beneficiaries.filter((b) => b.c === c && b.en < now - 6 * DAY)]));
  const out = [];
  const make = (c, cat, o, b, ts, extra = {}) => {
    const resolved = o === 'Resolved' || (o === 'Re-engaged' && cat !== 'positive');
    const note = resolved && RESOLVED[cat].filter(Boolean).length && rnd.chance(0.7) ? `${rnd.pick(NOTES[cat])}; ${rnd.pick(RESOLVED[cat])}` : rnd.pick(NOTES[cat]);
    out.push({ c, t: FEEDBACK.CAT_TO_THEME[cat], cat, o, note, r: '', b: b ? b.id : -1, gid: b ? b.gid : null,
      mob: b && rnd.chance(0.85) ? b.mob : rnd.pick(mobsOf[c]).i, ts: Math.round(ts), src: rnd.weighted([['visit', 45], ['phone', 20], ['meeting', b ? 8 : 20], ['walkin', 12], ['survey', 8], ['other', 3]]), ...extra });
  };
  const when = (b) => { const recent = rnd.chance(0.4), d = recent ? rnd.range(1, 30) : rnd.range(1, 150); return b ? Math.max(b.en + 6 * 36e5, now - d * DAY) : now - d * DAY; };

  for (let i = 0; i < HISTORY.RANDOM; i++) {
    const c = rnd.pick(comms), cat = rnd.weighted(weightsFor(c)), o = rnd.weighted(outcomeWeights(cat));
    const b = rnd.chance(0.65) ? rnd.pick(eligible[c]) : null;
    make(c, cat, o, b, when(b), b ? {} : rnd.chance(0.5) ? { gn: rnd.pick(['A parent', 'Neighbour', 'Community elder', 'Local teacher']) } : {});
  }
  // children who raised the same concern more than once (repeated concerns): mostly still unresolved
  const pool = comms.flatMap((c) => eligible[c]), picked = new Set();
  while (picked.size < HISTORY.REPEAT_CHILDREN) picked.add(rnd.pick(pool).id);
  [...picked].sort((a, b) => a - b).forEach((id) => {
    const b = ds.beneficiaries[id], cat = rnd.pick(['timing', 'timing', 'transport', 'family', 'safety']), n = rnd.range(2, 3), first = now - rnd.range(40, 120) * DAY;
    for (let k = 0; k < n; k++) make(b.c, cat, k === n - 1 && rnd.chance(0.25) ? 'Resolved' : rnd.pick(cat === 'safety' ? ['Safety concern', 'Undecided'] : ['Undecided', 'Refused']), b, Math.min(now - DAY, Math.max(b.en + 6 * 36e5, first + k * rnd.range(9, 21) * DAY)));
  });

  out.sort((a, b) => a.ts - b.ts || (a.note < b.note ? -1 : 1)).forEach((f, i) => { f.fid = `FB-${pad(ds.feedback.length + i + 1)}`; });
  return out;
}
