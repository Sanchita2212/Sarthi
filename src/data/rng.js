// Deterministic PRNG (mulberry32). Same seed => same sequence, so the demo dataset is reproducible.
export const makeRng = (seed) => {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.int = (n) => Math.floor(f() * n);
  f.range = (lo, hi) => lo + f.int(hi - lo + 1); // inclusive
  f.pick = (arr) => arr[f.int(arr.length)];
  f.chance = (p) => f() < p;
  f.weighted = (pairs) => { const tot = pairs.reduce((s, p) => s + p[1], 0); let x = f() * tot; for (const [v, w] of pairs) { x -= w; if (x < 0) return v; } return pairs[pairs.length - 1][0]; };
  return f;
};
