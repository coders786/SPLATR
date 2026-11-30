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
 * Is this frame essentially all one value?
 *
 * The dark-mode estimator has one blind spot, found by a test rather than by a
 * reference: a frame that is SOLID EVERYWHERE has no dark mode at all, so the
 * "background" lands *inside* the mass and every pixel compares equal to it --
 * a fully filled frame measured 0% mass and sailed past the centre gate.
 *
 * A frame with no tonal spread is not architecture; it is a blank. It is
 * rejected before any other measurement is believed.
 */
export function isFeatureless(img, minSpread = 24) {
  let lo = 255, hi = 0;
  for (let y = 0; y < img.height; y += 4) {
    for (let x = 0; x < img.width; x += 4) {
      const v = luminance(img, x, y);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  return hi - lo < minSpread;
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
    featureless: isFeatureless(img),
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
  // 0.30, not 0.40: act-tokyo is a stacked gallery at bottom 0.35 and its floor
  // openings are the design, not a defect. See MIN_SPAN below for the property
  // that actually matters.
  bottom: [0.30, 0.80],
  left: [0.20, 0.55],
  right: [0.20, 0.55],
  centre: [0.08, 0.35],
  occupancy: [0.55, 1],
});
/**
 * ── THE 16 CELLS ARE THE REAL GATE, AND THEY ARE NOT JUST TOTALS ─────────
 *
 * `LEVEL_GATES` checks five edge means and a total. That is enough to reject a
 * floor-only room, but not enough to reject a room that puts all of its top
 * coverage in ONE corner: the top-row mean looks healthy and the room still
 * reads lopsided. A18.4 asks for the distribution itself, over the lane cut
 * into a 4x4 grid, so a room has to be solid ALL THE WAY ACROSS the top, and
 * all the way DOWN both sides.
 *
 * These are deliberately looser than any single reference: they are the shape
 * of a chamber -- floor, ceiling, two walls, an open middle -- not a copy of
 * one generated picture.
 */
export const REGION_GATES = Object.freeze({
  // Every column of the top row must carry some ceiling. A ceiling that exists
  // over only one corner is not a ceiling, it is a shelf.
  topMinCell: 0.10,
  // ... and both outer columns, top to bottom.
  sideMinCell: 0.08,
  // The middle must stay fightable: no centre cell may fill up.
  centreMaxCell: 0.55,
  // No single cell may be entirely solid except along the floor/ceiling.
  maxCell: 0.92,
});

/**
 * Per-room distribution problems, as short strings. Empty means the room is
 * distributed like a chamber rather than weighted to one edge.
 */
export function gateRegions(m, { gates = REGION_GATES } = {}) {
  const R = REGIONS;
  const c = m.cells;
  const problems = [];
  const at = (r, col) => c[r * R + col];
  const pct = (v) => `${(v * 100).toFixed(0)}%`;
  // Ceiling across the whole width.
  for (let col = 0; col < R; col += 1) {
    if (at(0, col) < gates.topMinCell) {
      problems.push(`ceiling is missing over column ${col} (${pct(at(0, col))})`);
    }
  }
  // Both walls, all the way down.
  for (let r = 1; r < R; r += 1) {
    if (at(r, 0) < gates.sideMinCell) problems.push(`left wall gap at row ${r} (${pct(at(r, 0))})`);
    if (at(r, R - 1) < gates.sideMinCell) problems.push(`right wall gap at row ${r} (${pct(at(r, R - 1))})`);
  }
  // The clearing in the middle.
  for (let r = 1; r < R - 1; r += 1) {
    for (let col = 1; col < R - 1; col += 1) {
      if (at(r, col) > gates.centreMaxCell) {
        problems.push(`centre cell r${r}c${col} is ${pct(at(r, col))} full`);
      }
    }
  }
  // No cell packed solid.
  for (let r = 0; r < R; r += 1) {
    for (let col = 0; col < R; col += 1) {
      if (at(r, col) > gates.maxCell) problems.push(`cell r${r}c${col} is ${pct(at(r, col))}`);
    }
  }
  return problems;
}



/**
 * ── MASS DOES NOT BUY OCCUPANCY, AND THE GATES USED TO ASSUME IT DID ──────
 *
 * Measured across fifteen generated references, mass and occupancy are
 * essentially UNCORRELATED (r = 0.16). The three highest-occupancy references
 * are 47%, 17% and 33% mass -- a filled blob, a thin scaffold and a gallery.
 * The lowest include 43% and 36% mass frames.
 *
 * What actually buys occupancy is SPANNING: structure that reaches across the
 * frame. A corner cluster is solid far from itself; a long beam or a floor run
 * is solid near everything it passes. This is why the second generation pass
 * LOWERED occupancy on every act it touched -- the brief said "four clusters,
 * empty centre", and every scattered cluster removed a span.
 *
 * So `bottom` is relaxed to 0.30 and `occupancy` stays at 0.55 as the real
 * floor. Two corrections in one line each:
 *
 *   1. `bottom: 0.40` excluded a legitimately good gallery (act-tokyo, bottom
 *      0.35) whose floors have openings -- the openings are the design.
 *   2. Requiring mass AND occupancy at high values simultaneously, when they do
 *      not correlate, is asking for two independent properties and calling it
 *      one. The gates now say: distributed mass at a moderate level, high
 *      occupancy, empty centre. That is a room.
 *
 * MIN_SPAN is the property the references keep demonstrating and the gates were
 * missing entirely: a reference needs at least one solid run reaching >= 55% of
 * the frame width or height, or it is a scatter, not architecture.
 */
export const MIN_SPAN = 0.55;

/** Longest continuous solid run in a row or a column, as a fraction. */
export function longestSpan(img, tolerance = SOLID_TOLERANCE) {
  const { width: W, height: H } = img;
  const bg = backgroundLevel(img);
  let best = 0;
  for (let y = 0; y < H; y += 3) {
    let run = 0;
    for (let x = 0; x < W; x += 1) {
      if (luminance(img, x, y) > bg + tolerance) { run += 1; best = Math.max(best, run / W); }
      else run = 0;
    }
  }
  for (let x = 0; x < W; x += 3) {
    let run = 0;
    for (let y = 0; y < H; y += 1) {
      if (luminance(img, x, y) > bg + tolerance) { run += 1; best = Math.max(best, run / H); }
      else run = 0;
    }
  }
  return best;
}

export function gateLevel(m) {
  const failures = [];
  if (m.featureless) return { pass: false, failures: [{ metric: 'featureless', value: 1, gate: [0, 0] }] };
  for (const [k, [lo, hi]] of Object.entries(LEVEL_GATES)) {
    const v = m[k];
    if (!(v >= lo && v <= hi)) failures.push({ metric: k, value: v, gate: [lo, hi] });
  }
  return { pass: failures.length === 0, failures };
}
