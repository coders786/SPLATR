/**
 * THE KIT ATOMS — the seven pieces a level is built from, and the geometry
 * primitives every layout works in.
 *
 * WHY THIS FILE EXISTS
 *
 * These constants used to live in `level-geometry.js`, beside the archetypes and
 * the validator. The room planner (`room-plans.js`) needs them too, and the
 * planner is imported BY the geometry module — so keeping them there closed an
 * import cycle and threw `Cannot access 'HOP' before initialization` on the first
 * import. Splitting the atoms out is the smallest change that keeps the data in
 * one place and the dependency graph a straight line:
 *
 *     level-kit.js  →  room-plans.js  →  level-geometry.js
 *
 * `level-geometry.js` re-exports every name here, so no caller changes.
 *
 * Plan Part 3.2. Every piece is authored data, never a runtime invention: a
 * level's furniture is computed once from the seed + the level number and then
 * handed to `physics.js`, which turns it into static bodies.
 */

/** One hop: the rise a plinth is mounted from the floor at walking speed. */
export const HOP = 320;

/** G1's two thresholds, in px. */
export const MIN_PIECE = 48;
export const MIN_GAP = 76;

/** G3's dead band from every arena edge. */
export const EDGE_MARGIN = 180;

/**
 * The spawn's no-build zone: two hops square, centred on the lane's origin.
 * Nothing solid may intersect it, because the player wakes up in the middle of
 * it and a body there ejects the cube on frame one. It lives with the kit atoms
 * so the room SOLVER can enforce it without importing the geometry module.
 */
export const SPAWN_ZONE = Object.freeze({ x: -HOP, y: -HOP, w: HOP * 2, h: HOP * 2 });

/**
 * THE CUBE'S OWN FOOTPRINT — one constant, shared, never copied.
 *
 * The spawn WELL (±320) keeps walls out of the player's first breath. The CUBE
 * (46 px each side) keeps anything at all out of the player's body. They are
 * different rules with different exemptions, and an earlier version of this
 * work had a private copy in three modules; they drifted and the cube spawned
 * inside its own floor.
 */
export const CUBE_HALF = 46;

/** The kit. `solid` pieces stop the cube; `pad`/`ring` are read by hand. */
export const KIT = Object.freeze({
  plinth: Object.freeze({ solid: true, w: [120, 320], h: [48, 48] }),
  column: Object.freeze({ solid: true, w: [48, 96], h: [320, 900] }),
  roof: Object.freeze({ solid: true, w: [480, 900], h: [48, 48] }),
  ramp: Object.freeze({ solid: true, w: [220, 220], h: [48, 48] }),
  cutter: Object.freeze({ solid: true, w: [160, 160], h: [48, 48], destructible: true }),
  spring: Object.freeze({ solid: false, w: [96, 96], h: [24, 24] }),
  anchor: Object.freeze({ solid: false, w: [64, 64], h: [64, 64] }),
});

export const KIT_TAGS = Object.freeze(Object.keys(KIT));

/**
 * Snap a value to the 16 px grid.
 *
 * The grid has to divide the kit's own minimums, or snapping shrinks a legal
 * piece into an illegal one: a 48 px plinth rounded to a 20 px grid becomes 40
 * and fails G1. 16 divides 48, 24 and 320, so snapping is always a no-op for
 * sizes the kit allows and only ever moves a position.
 */
export const GRID = 16;
export const snap = (v) => Math.round(v / GRID) * GRID;

/**
 * Build one piece at a position, snapped to the grid.
 *
 * Pieces are described by their CENTRE, because that is what reads naturally in
 * a layout, and returned with `x`/`y` as the top-left corner, because that is
 * what `physics.js` and `sweptHit` expect.
 */
export function makePiece(tag, cx, cy, { w, h, angle = 0 } = {}) {
  const spec = KIT[tag];
  if (!spec) throw new RangeError(`unknown kit tag: ${tag}`);
  const width = snap(w ?? (spec.w[0] + spec.w[1]) / 2);
  const height = snap(h ?? spec.h[0]);
  const x = snap(cx - width / 2);
  const y = snap(cy - height / 2);
  return Object.freeze({
    tag,
    x,
    y,
    w: width,
    h: height,
    angle,
    solid: spec.solid,
    destructible: !!spec.destructible,
    // The point the cube must be able to reach to use the piece. For a solid
    // that is its top surface; for a ring or pad, its centre.
    ...(tag === 'anchor'
      ? { cx: x + width / 2, cy: y + height / 2, r: width / 2 }
      : { top: y }),
  });
}
