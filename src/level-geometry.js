/**
 * THE GEOMETRY PHYSICS KIT — what survived the level system.
 *
 * This module used to be the chamber builder: a 622-line generator that turned
 * (seed, scene, level) into an enclosed room of plinths, walls and piers, plus a
 * `validateSheet` gate that proved the room was LEGAL. The gate worked — it
 * proved 432/432 rooms legal — and every one of them was unplayable, because
 * legality and playability are different questions and only the first has an
 * arithmetic answer.
 *
 * The course builder (`course.js`) replaced it: a course is a LINE from a start
 * pad to a goal with an element gating it, built from `SCENE_KIT` and validated
 * by `courseProblems` — its own instrument, on the thing it actually cares
 * about (are the hops makeable?). Measured: 5-10 pieces per course against the
 * chamber's 18, and a first sector a player can actually leave.
 *
 * What is left here is what the PHYSICS still reads, and nothing else:
 *
 *   - `sweepObb`, the swept-OBB test for a rotated piece. `sweepObb` is the one
 *     piece of the chamber code that was always about motion rather than layout.
 *   - the spring/anchor constants that `physics.js` tunes against.
 *   - `SCENE_KIT` (the course builder's vocabulary per scene), `GEOMETRY_ARENA`
 *     and `laneFor` (the box a course is authored in).
 *
 * Deleting the rest took `room-plans.js` (1 459 lines) and `room-solve.js`
 * (541) with it, because the builder was their only consumer.
 */

/** The arena a continuous run plays in. Mirrors `ARENA` in `levels.js`. */
export const GEOMETRY_ARENA = Object.freeze({ x: -2400, y: -3300, w: 4800, h: 3600 });

// The KIT atoms live in `level-kit.js`; they are re-exported so callers keep
// importing one module.
export { HOP, MIN_PIECE, MIN_GAP, EDGE_MARGIN, SPAWN_ZONE, KIT, KIT_TAGS, GRID, makePiece, snap, CUBE_HALF, BANDS, bandOf, bandTop } from './level-kit.js';
import { EDGE_MARGIN } from './level-kit.js';

/**
 * A spring rises 1 167 px, against the floor trampoline's 640 — 1.82x the HEIGHT.
 *
 * The multiplier applies to VELOCITY, and rise goes with velocity SQUARED:
 * `trampolineRise(22 * 1.35) = 1167`, not `640 * 1.35 = 864`. The plan quotes
 * both numbers ("1 167 px of rise", "`trampolineVy()·1.35`") and they are only
 * consistent if 1.35 is the velocity ratio. Writing 1.35 against the height put
 * the spring 300 px short of its own spec.
 */
export const SPRING_RISE_RATIO = 1.35;
export const SPRING_RISE = 1167;
/** The height ratio, which is what a player actually sees. Derived, not typed. */
export const SPRING_RISE_FACTOR = SPRING_RISE_RATIO ** 2;
/** Passing an anchor at this speed or more grants `ANCHOR_GAIN`. */
export const ANCHOR_MIN_SPEED = 24;
export const ANCHOR_GAIN = 6;
export const ANCHOR_COOLDOWN = 90;
/** The same-pad ignore after a spring fires, in ticks. */
export const SPRING_COOLDOWN = 20;

/**
 * THE VOCABULARY EACH SCENE CAN BUILD FROM.
 *
 * A course is assembled out of these tags, so this is the course builder's
 * palette. `plinth` is in every scene because every archetype needs one as a
 * step or a bank target — a scene without it could not build a first hop at all
 * (measured: synth failed to build three of its own archetypes without it).
 */
// ── ONE VOCABULARY PER SCENE, AND EACH ONE CAN ASK ≥ 3 QUESTIONS ───────────
//
// §10 VV2 requires ≥ 3 interactable families and ≥ 1 combination in EVERY
// course. The first version of these kits gave each scene exactly one new
// family, so a course could only ever show one verb — the same failure as the
// staircase, wearing a different costume. Every scene now carries at least three
// of the implemented families, and the LATER scenes carry more.
//
// The scene still has an identity: twilight is switches and logic, foundry is
// cuttable mass, tokyo is belts, synth is air, manga is time, void is charge.
export const SCENE_KIT = Object.freeze({
  // Logic and gates. The teaching scene: two questions, both visible from spawn.
  twilight: Object.freeze(['plinth', 'spring', 'switch', 'gate', 'node', 'cutter']),
  // Belts and rings: the scene about carrying speed between landings.
  tokyo: Object.freeze(['plinth', 'column', 'roof', 'anchor', 'conveyor', 'node', 'switch']),
  // Cuttable mass: brittle walls, cutters, phases.
  foundry: Object.freeze(['plinth', 'spring', 'cutter', 'roof', 'brittle_wall', 'conveyor', 'switch']),
  // Time: plates that come and go, and the blades to work them.
  manga: Object.freeze(['plinth', 'roof', 'cutter', 'phase_plate', 'brittle_wall', 'node']),
  // Air: vents, and the rings that reward falling through them.
  synth: Object.freeze(['plinth', 'column', 'anchor', 'roof', 'vent', 'switch', 'node']),
  // Everything at once, because the last scene recombines.
  void: Object.freeze(['plinth', 'spring', 'roof', 'column', 'node', 'vent', 'phase_plate', 'brittle_wall']),
});


/** The fight lane for a course: the arena minus the edge band. */
export const laneFor = (arena = GEOMETRY_ARENA) => Object.freeze({
  x: arena.x + EDGE_MARGIN,
  y: arena.y + EDGE_MARGIN,
  w: arena.w - EDGE_MARGIN * 2,
  h: arena.h - EDGE_MARGIN * 2,
});

/**
 * The OBB test `catchCrossing` needs so a `ramp` is solid at its angle.
 *
 * `sweptHit` above is an AABB sweep. This is the same idea for a rotated
 * rectangle: express the motion in the ramp's local frame, sweep the AABB
 * there, and rotate the normal back. A 0° ramp reduces exactly to the AABB
 * case, which is what the equivalence test pins.
 */
export function sweepObb(x, y, dx, dy, piece, inset = 0) {
  const angle = Number(piece.angle) || 0;
  // At angle 0 `catchCrossing` uses `sweptHit` directly, so this function is
  // never consulted — returning null keeps that fact explicit instead of
  // duplicating the maths and letting the two drift apart.
  if (!angle) return null;

  // Work in the piece's own frame: rotate the start and the motion by -angle
  // about the piece's centre. There the piece is an axis-aligned rectangle, so
  // the ordinary slab test applies.
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const cx = piece.x + piece.w / 2, cy = piece.y + piece.h / 2;
  const relX = x - cx, relY = y - cy;
  // Local = R(-angle) * relative.
  const sx = relX * cos + relY * sin;
  const sy = -relX * sin + relY * cos;
  const sdx = dx * cos + dy * sin;
  const sdy = -dx * sin + dy * cos;

  const hx = piece.w / 2 + inset, hy = piece.h / 2 + inset;
  let entry = -Infinity, exit = Infinity;
  let nx = 0, ny = 0;

  // X slab.
  if (sdx === 0) {
    if (sx < -hx || sx > hx) return null;
  } else {
    let t1 = (-hx - sx) / sdx, t2 = (hx - sx) / sdx;
    // The face the ray ENTERS by is the one whose normal opposes the motion.
    let n = -1;
    if (t1 > t2) { [t1, t2] = [t2, t1]; n = 1; }
    if (t1 > entry) { entry = t1; nx = n; ny = 0; }
    exit = Math.min(exit, t2);
  }
  // Y slab.
  if (sdy === 0) {
    if (sy < -hy || sy > hy) return null;
  } else {
    let t1 = (-hy - sy) / sdy, t2 = (hy - sy) / sdy;
    let n = -1;
    if (t1 > t2) { [t1, t2] = [t2, t1]; n = 1; }
    if (t1 > entry) { entry = t1; nx = 0; ny = n; }
    exit = Math.min(exit, t2);
  }
  if (entry > exit || entry < 0 || entry > 1) return null;

  // Rotate the local normal back by +angle.
  return Object.freeze({
    t: entry,
    nx: nx * cos - ny * sin,
    ny: nx * sin + ny * cos,
  });
}
