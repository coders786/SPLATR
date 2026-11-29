/**
 * THE SILHOUETTE GATE — is this room a different room?
 *
 * WHY.
 *
 * After the value contract landed, all seventy-two rooms became LEGIBLE. The
 * twelve-up contact sheet then showed the problem the legibility had been
 * hiding: twilight's rooms 1 through 12 are the same photograph. A wide slab at
 * the top, a fan on the right, a lintel across the middle, a small deck at the
 * bottom. Ten of the twelve share that arrangement to within a few cells.
 *
 * You cannot see that from a test that counts pieces. You can see it instantly
 * from a silhouette: paint every solid black on white, scale it to 64 x 36, and
 * compare. Two rooms that read the same to a person read the same here.
 *
 * This module is that instrument. It is deliberately dumb and deterministic:
 *
 *   1. Rasterise the solids inside the lens window into a 64 x 36 grid,
 *      weighted by area (a big slab counts more than a thin rail).
 *   2. Normalise to 0..1 so brightness differences never mask a shape.
 *   3. Similarity = 1 - mean absolute difference. 1.0 is identical.
 *
 * The gate then asserts that no two SLOTS are above `SLOT_SIMILARITY_MAX`. A
 * slot is a design; an act is a variation on it, so acts are allowed to be
 * closer to each other than slots are — but a slot must announce itself.
 *
 * This is a development gate, not a runtime concern. It exists so "these rooms
 * are different" is a measurement rather than an opinion.
 */

export const SIL_W = 64;
export const SIL_H = 36;
/** Slots may not be more alike than this. Calibrated below, from the data. */
export const SLOT_SIMILARITY_MAX = 0.80;
/** Acts of the same slot may be closer — they are variations by design. */
export const ACT_SIMILARITY_MAX = 0.94;
/**
 * THE OCCUPANCY TARGET — and the real diagnosis.
 *
 * Comparing rooms to each other turned out to be the second question. The first
 * one is whether there is anything IN the frame at all. Measured against the
 * spawn camera, the twelve slots fill between 0% and 6% of the window with
 * solid geometry; the average is under 2%. The player is given a floor, a lot
 * of backdrop, and a room they cannot see.
 *
 * Every slot should put at least this share of the frame into solids. It is a
 * floor on "the room announces itself", not a target for clutter: 8% of a
 * 1386 x 780 window is about three large banks, which is all a readable room
 * needs.
 */
export const SPAWN_OCCUPANCY_MIN = 0.08;

/**
 * Rasterise a piece list into the silhouette grid.
 *
 * The window is the lens (the part of the room a player actually sees), which
 * is what the composition has to read in. World x spans ±`halfWidth` around
 * the room centre; world y spans `floorY - height` .. `floorY`.
 */
export function silhouette(pieces, {
  halfWidth = 1400, height = 1700, floorY = 0, w = SIL_W, h = SIL_H,
} = {}) {
  const grid = new Float32Array(w * h);
  const left = -halfWidth, top = floorY - height;
  for (const p of pieces) {
    if (!p || p.solid === false) continue;
    if (p.role === 'roof' && !p.solid) continue;
    const x0 = Math.max(0, Math.floor(((p.x - left) / (halfWidth * 2)) * w));
    const x1 = Math.min(w, Math.ceil(((p.x + p.w - left) / (halfWidth * 2)) * w));
    const y0 = Math.max(0, Math.floor(((p.y - top) / height) * h));
    const y1 = Math.min(h, Math.ceil(((p.y + p.h - top) / height) * h));
    if (x1 <= x0 || y1 <= y0) continue;
    // Area-weighted: the ink a piece puts on the page, not a flat vote.
    const ink = Math.max(1, (p.w * p.h) / 900);
    for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) grid[y * w + x] += ink;
  }
  // Normalise so a room full of thin rails cannot look like a room with one slab.
  let max = 0;
  for (let i = 0; i < grid.length; i += 1) if (grid[i] > max) max = grid[i];
  if (max > 0) for (let i = 0; i < grid.length; i += 1) grid[i] /= max;
  return grid;
}

/**
 * Similarity in 0..1: 1 is identical silhouettes, 0 is nothing in common.
 *
 * SOFT DICE, not mean absolute difference.
 *
 * The first version was `1 - mean(|a - b|)`, and the instrument's own test
 * caught the flaw: 78% of the grid is empty sky, so two rooms whose SHAPES have
 * nothing in common still score 0.99 because they agree about the emptiness.
 * The measure was diluted exactly where the question is being asked.
 *
 * Dice ignores the agreement about nothing:
 *
 *     similarity = 2 * Σ min(a,b) / (Σa + Σb)
 *
 * Two disjoint shapes score 0 however much empty sky they share; identical
 * shapes score 1. That is the comparison a player makes when they glance at two
 * rooms and say "I have seen this one".
 */
export function similarity(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let same = 0, total = 0;
  for (let i = 0; i < a.length; i += 1) {
    same += a[i] < b[i] ? a[i] : b[i];
    total += a[i] + b[i];
  }
  if (total <= 0) return 1;          // two empty rooms are the same room
  return (2 * same) / total;
}

/** The pair of slots that read most like each other, with the score. */
export function closestPair(sheets) {
  let worst = { a: null, b: null, score: 0 };
  for (let i = 0; i < sheets.length; i += 1) {
    for (let j = i + 1; j < sheets.length; j += 1) {
      const s = similarity(sheets[i].grid, sheets[j].grid);
      if (s > worst.score) worst = { a: sheets[i].slot, b: sheets[j].slot, score: s };
    }
  }
  return worst;
}

/**
 * The whole matrix, for the report. `sheets` is `[{slot, act, grid}]`.
 * Returns every same-slot pair (acts) and the worst cross-slot pair.
 */
export function similarityReport(sheets) {
  const cross = [];
  const within = [];
  for (let i = 0; i < sheets.length; i += 1) {
    for (let j = i + 1; j < sheets.length; j += 1) {
      const A = sheets[i], B = sheets[j];
      const score = similarity(A.grid, B.grid);
      if (A.slot === B.slot) within.push({ slot: A.slot, a: A.act, b: B.act, score });
      else cross.push({ a: `${A.slot}/${A.act}`, b: `${B.slot}/${B.act}`, score });
    }
  }
  cross.sort((u, v) => v.score - u.score);
  within.sort((u, v) => v.score - u.score);
  return { cross, within };
}

/** A compact text picture, for a terminal or a doc. `#` is solid. */
export function renderAscii(grid, w = SIL_W, h = SIL_H) {
  const rows = [];
  for (let y = 0; y < h; y += 1) {
    let row = '';
    for (let x = 0; x < w; x += 1) {
      const v = grid[y * w + x];
      row += v > 0.66 ? '#' : v > 0.33 ? '+' : v > 0.08 ? '.' : ' ';
    }
    rows.push(row);
  }
  return rows.join('\n');
}
