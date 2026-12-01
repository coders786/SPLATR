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
 * THE VERTICAL BANDS — the four floors a room is allowed to live on.
 *
 * THE NUMBER THAT MADE THIS NECESSARY. Every one of the 72 rooms used to place
 * furniture between 45% and 88% of nothing: measured, 100% of pieces sat in the
 * bottom 40% of the lane, and UPPER and CROWN were EMPTY in 72 rooms of 72. The
 * room was not "bottom-heavy", it was bottom-ONLY, and no amount of authoring
 * new floor plans fixed it because the plans themselves never named a height
 * above four hops.
 *
 * So the bands are a MEASURED FRACTION OF THE LANE, not px, so the same rule
 * survives the arena being resized. Each band is `[low, high)` measured upward
 * from the lane's bottom edge, as a fraction of its height.
 *
 * WHY THE TOP BAND STOPS AT 88 AND NOT 100. The lane is the arena minus the
 * 180px edge band on every side, and G3 forbids furniture from crossing that
 * band. A piece whose TOP sits in the top 12% would have its own body inside
 * the banking lane. 88% is the highest a piece's top may go and still leave a
 * whole piece-height of legality.
 *
 * WHY THE BANDS ARE REACHABLE AT ALL. CROWN starts at 75% of a 3,240px lane,
 * which is 2,430px above the floor — 7.6 hops, and no walk gets there. The
 * `spring` does: it rises 1,167px (3.65 hops) against the floor trampoline's
 * 640, and it is a real kit piece in four of the six scenes. A band system that
 * ignored the spring would be describing furniture nobody could ever mount.
 * `validateSheet`'s G2 models the spring explicitly for this reason — see the
 * `SPRING_RISE` note there.
 */
export const BANDS = Object.freeze([
  Object.freeze({ name: 'FLOOR', low: 0.00, high: 0.15 }),
  Object.freeze({ name: 'MID', low: 0.15, high: 0.45 }),
  Object.freeze({ name: 'UPPER', low: 0.45, high: 0.75 }),
  Object.freeze({ name: 'CROWN', low: 0.75, high: 0.88 }),
]);

/** The band a piece's TOP sits in, by fraction of the lane's height. */
export function bandOf(topY, lane) {
  const frac = (lane.y + lane.h - topY) / lane.h;
  for (const b of BANDS) if (frac >= b.low && frac < b.high) return b.name;
  return frac >= BANDS[BANDS.length - 1].high ? 'ABOVE' : 'BELOW';
}

/**
 * The highest a piece's TOP may be placed: the CROWN ceiling, in world px.
 * A room that wants to reach the top of the frame aims here.
 */
export function bandTop(lane, name = 'CROWN') {
  const b = BANDS.find((x) => x.name === name);
  if (!b) throw new RangeError(`unknown band: ${name}`);
  return lane.y + lane.h - b.high * lane.h;
}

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
  // ── THE INTERACTABLE FAMILIES (P4 d, §10) ────────────────────────────────
  //
  // These are REAL verbs, implemented in `interactables.js` and driven by
  // physics. They are declared here so the course builder can place them and
  // `SCENE_KIT` can say which palette owns which.
  //
  // A tag that the physics does not understand is still safe — it is a solid
  // plate — but a tag here is one the game actually reads.
  switch: Object.freeze({ solid: false, w: [64, 64], h: [64, 64] }),
  gate: Object.freeze({ solid: true, w: [48, 48], h: [320, 320] }),
  conveyor: Object.freeze({ solid: true, w: [320, 320], h: [48, 48] }),
  vent: Object.freeze({ solid: false, w: [160, 160], h: [320, 640] }),
  node: Object.freeze({ solid: false, w: [64, 64], h: [64, 64] }),
  phase_plate: Object.freeze({ solid: true, w: [160, 160], h: [48, 48] }),
  brittle_wall: Object.freeze({ solid: true, w: [48, 48], h: [320, 320], destructible: true }),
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
