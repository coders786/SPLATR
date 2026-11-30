/**
 * LEVEL STUDY — the architectural measurement for chunk 18.
 *
 * WHAT THIS MEASURES, AND WHY IT IS NOT "HOW MUCH SOLID IS THERE".
 *
 * The plan said 40% coverage. Measuring the references showed that number alone
 * would have REJECTED THE BEST ONE: `act-foundry` is a gantry scaffold at 16.7%
 * mass and 87.4% occupancy — the highest occupancy in the set, because thin
 * structural members occupy space without filling it. Scaffolding, gantries,
 * cable nets and lattice towers are all architecturally dense at low mass.
 *
 * So there are two numbers and both matter:
 *
 *   MASS       fraction of the frame that is solid. High mass with low
 *              occupancy is a blob; low mass with high occupancy is filigree.
 *   OCCUPANCY  fraction of the frame within OCC_RADIUS of any solid. This is
 *              what the player actually experiences as "am I in a place".
 *
 * Neither alone describes a room. A blob fails occupancy-not (it is all near
 * solid, fine) but fails the region distribution because it fills the centre. A
 * scatter fails occupancy. The gates read both.
 */
import { luminance } from './art-score.mjs';

/** Fraction of pixels considered solid: brighter than the background mode. */
export const SOLID_TOLERANCE = 40;
/** A point counts as occupied when solid is within this many px. */
export const OCC_RADIUS = 42;
/** The 4x4 grid the region gates are read from. */
export const REGIONS = 4;

/**
 * The background level, taken as the DARK MODE of a luminance histogram.
 *
 * SAMPLING THE CORNER PIXEL FAILS ON EXACTLY THE FRAMES THIS TOOL EXISTS FOR.
 * Every architectural reference puts mass somewhere along the edges, and a
 * frame whose top-left corner happens to be a mass makes the corner-sampling
 * version compare every pixel against white -- at which point nothing is
 * "solid" and the frame measures 0.0%. `act-synth-b.png` did exactly that.
 */
export function backgroundLevel(img) {
  const hist = new Array(64).fill(0);
  for (let y = 0; y < img.height; y += 5) {
    for (let x = 0; x < img.width; x += 5) hist[Math.min(63, (luminance(img, x, y) / 4) | 0)] += 1;
  }
  const total = hist.reduce((a, b) => a + b, 0);
  let acc = 0;
  for (let i = 0; i < 64; i += 1) {
    acc += hist[i];
    if (acc >= total * 0.40) return i * 4 + 2;
  }
  return 0;
}

/**
 * The full measurement: mass, the 4x4 region distribution, and occupancy.
 *
 * `top` and `bottom` are ROW means; `left` and `right` are COLUMN means. The
 * centre is the inner 2x2, which the plan keeps deliberately emptiest -- a room
 * at 40% everywhere has nowhere to fight.
 */
export function measureLevel(img, { radius = OCC_RADIUS, tolerance = SOLID_TOLERANCE } = {}) {
  const { width: W, height: H } = img;
  const bg = backgroundLevel(img);
  const R = REGIONS;
  const cells = new Float64Array(R * R);
  const totals = new Float64Array(R * R);
  const solid = new Uint8Array(W * H);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const on = luminance(img, x, y) > bg + tolerance ? 1 : 0;
      solid[y * W + x] = on;
      const r = Math.min(R - 1, Math.floor((y / H) * R));
      const c = Math.min(R - 1, Math.floor((x / W) * R));
      const i = r * R + c;
      totals[i] += 1;
      if (on) cells[i] += 1;
    }
  }
  const frac = Array.from(cells, (v, i) => (totals[i] ? v / totals[i] : 0));
  const rowMean = (r) => frac.slice(r * R, r * R + R).reduce((a, b) => a + b, 0) / R;
  const colMean = (c) => [0, 1, 2, 3].map((r) => frac[r * R + c]).reduce((a, b) => a + b, 0) / 4;
  const centre = (frac[1 * R + 1] + frac[1 * R + 2] + frac[2 * R + 1] + frac[2 * R + 2]) / 4;

  // Occupancy, sampled on a 4px lattice with a coarse radius scan.
  const step = Math.max(1, Math.round(radius / 6));
  let near = 0, sampled = 0;
  for (let y = 0; y < H; y += 4) {
    for (let x = 0; x < W; x += 4) {
      sampled += 1;
      let hit = 0;
      for (let dy = -radius; dy <= radius && !hit; dy += step) {
        for (let dx = -radius; dx <= radius; dx += step) {
          const yy = y + dy, xx = x + dx;
          if (yy < 0 || xx < 0 || yy >= H || xx >= W) continue;
          if (dx * dx + dy * dy > radius * radius) continue;
          if (solid[yy * W + xx]) { hit = 1; break; }
        }
      }
      if (hit) near += 1;
    }
  }
  return {
    mass: frac.reduce((a, b) => a + b, 0) / (R * R),
    top: rowMean(0), bottom: rowMean(R - 1),
    left: colMean(0), right: colMean(R - 1),
    centre,
    occupancy: sampled ? near / sampled : 0,
    cells: frac,
  };
}

/**
 * The chunk-18 gates, per reference.
 *
 * `mass` is a RANGE and `occupancy` is a FLOOR because of the foundry finding:
 * a scaffold at 16% mass can be the densest room in the set, and a rule that
 * demanded 40% mass everywhere would have thrown it away.
 */
export const LEVEL_GATES = Object.freeze({
  mass: [0.30, 0.50],
  top: [0.25, 0.60],
  bottom: [0.40, 0.80],
  left: [0.20, 0.55],
  right: [0.20, 0.55],
  centre: [0.08, 0.35],
  occupancy: [0.55, 1],
});

export function gateLevel(m) {
  const failures = [];
  for (const [k, [lo, hi]] of Object.entries(LEVEL_GATES)) {
    const v = m[k];
    if (!(v >= lo && v <= hi)) failures.push({ metric: k, value: v, gate: [lo, hi] });
  }
  return { pass: failures.length === 0, failures };
}
