// 12 synthetic mobilizers (DEMO / SYNTHETIC), 3 per community. The first four keep their original indices.
/** [name, communityKey, pocket label] */
const ROWS = [
  ['Priya Verma', 'm', 'Lanes 1–6'], ['Rahul Pawar', 'b', 'Lanes 1–4'], ['Sunita Patil', 'l', 'Lanes 5–9'], ['Aarav Sheikh', 's', 'Main road side'],
  ['Neelam Rane', 'm', 'Lanes 7–12'], ['Imtiyaz Qazi', 'b', 'Lanes 5–8'], ['Prakash Jagtap', 'l', 'Lanes 1–4'], ['Mitali Surve', 's', 'Market lane'],
  ['Deepali Ghag', 'm', 'Temple side'], ['Faisal Lakdawala', 'b', 'Station road'], ['Ganesh Tambe', 'l', 'Lanes 10–14'], ['Rutika Parab', 's', 'School side'],
];
export const MOBILIZERS = ROWS.map((r, i) => ({ i, id: `M-${String(i + 1).padStart(3, '0')}`, n: r[0], c: r[1], pk: r[2] }));
