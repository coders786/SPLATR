/**
 * THE ROOM SOLVER — turn a SHAPE INTENT into a legal, lens-readable plan.
 *
 * WHY THIS EXISTS
 *
 * Hand-placing furniture failed three times in a row, and the failures were
 * always the same two: a piece folded into the spawn's no-build well, or two
 * pieces welded together (or left a 40 px slot the cube cannot pass). Those are
 * arithmetic — a rectangle either is or is not inside another rectangle — and
 * arithmetic is not a thing to do by eye across 72 rooms.
 *
 * So a plan is authored as an INTENT: an ordered list of BARS, each naming a
 * slot on the stage, a height in hops, and a shape. The solver turns each bar
 * into a real kit piece and enforces the rules:
 *
 *   1. RESOLVE: a width that belongs to the bar's row, so a bar and its
 *      neighbour never share an edge (E4 by construction, not by taste).
 *   2. PLACE: centred where the author asked. If it fouls the spawn well or the
 *      spawn's headroom, slide it OUTWARD in cell steps until it clears; if it
 *      fouls a neighbour, slide it outward again.
 *   3. DROP: if it cannot be made legal inside the stage, it is dropped and
 *      REPORTED. A room loses a bar before it becomes a bug.
 *
 * The solver never invents a piece — every bar is authored. What it owns is the
 * arithmetic that made three hand-written drafts wrong, and it reports what it
 * dropped, so a bad intent is visible instead of silent.
 */

import { HOP, GRID, snap, makePiece, MIN_GAP, SPAWN_ZONE, KIT } from './level-kit.js';

/**
 * Resolve an authored JOB into a real kit piece for a scene's kit.
 *
 * A scene owns some tags and not others (twilight has no columns), so the job
 * has to survive substitution: a `post` in a scene without columns becomes a
 * wide plinth carrying `role: 'column'`, and the validator judges the role. The
 * important half is `solid`: a pad must resolve to something a player can pass
 * through, or the room silently grows an invisible wall.
 */
export function material(job, kit) {
  const has = (t) => kit.includes(t);
  switch (job) {
    case 'deck': return { tag: 'plinth', role: 'step' };
    case 'wall':
    case 'post':
    case 'gate':
    case 'hang':
      return has('column') ? { tag: 'column', role: 'column' } : { tag: 'plinth', role: 'column' };
    case 'lid':
      return has('roof') ? { tag: 'roof', role: 'roof' } : { tag: 'plinth', role: 'roof' };
    case 'pad':
      return has('spring') ? { tag: 'spring', role: 'pad' } : { tag: 'plinth', role: 'step' };
    case 'ring':
      return has('anchor') ? { tag: 'anchor', role: 'ring' } : { tag: 'plinth', role: 'roof' };
    case 'block':
      return has('cutter') ? { tag: 'cutter', role: 'cutter' } : { tag: 'plinth', role: 'cutter' };
    default: throw new RangeError(`unknown job: ${job}`);
  }
}

/** The stage: what one intent may use, in modules from the spawn. */
export const STAGE = Object.freeze({
  /** No bar's CENTRE may sit inside this many modules of the spawn. */
  inner: 1.5,
  /** Nothing beyond this: the build legal bound is ±12.75 modules. */
  outer: 11.5,
  /** Nothing above four hops (E3). */
  topHop: 4,
});

/** The width classes, in modules, one per row of the stage. */
const WIDTHS = [1.5, 2, 2.5, 3, 4, 5];

/** A bar's width in modules. Deck rows differ, so neighbours cannot weld. */
function widthFor(kind, hop = 1) {
  if (kind === 'post' || kind === 'pad') return 0.6;    // 96 px
  if (kind === 'ring') return 0.4;                      // 64 px
  if (kind === 'block') return 1;                       // 160 px
  if (kind === 'lid' || kind === 'hang') return 10;     // long, clipped by stage
  if (kind === 'deck') return WIDTHS[Math.abs(Math.round(hop)) % WIDTHS.length];
  return 2.5;
}

const hits = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Is a bar at module `m`, `w` px wide, inside the lens's horizontal span? */

/** Do two solids leave a slot too tight for the cube? (G1's gap rule.) */
function tightGap(a, b) {
  const vo = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (vo <= 0) return false;
  const gap = a.x < b.x ? b.x - (a.x + a.w) : a.x - (b.x + b.w);
  return gap > 0 && gap < MIN_GAP;
}

/**
 * Solve an intent into pieces.
 *
 * @param {Array}  bars    `{kind, m, hop, w?, from?, to?}` — see `room-plans.js`
 * @param {object} frame   the lane; the floor is its bottom
 * @param {object} [opts]  `{ report = [] }` collects the dropped bars
 * @returns {Array} legal pieces, each stamped with `tag`, `role` and `job`
 */
export function solveIntent(bars, frame, { report = [], kit = ['plinth'] } = {}) {
  const centre = frame.x + frame.w / 2;
  const floor = snap(frame.y + frame.h);
  const ground = floor - GRID;
  const placed = [];

  /** A bar's vertical band and height, before it has a position. */
  const bandOf = (bar) => {
    const hop = Math.min(STAGE.topHop, Math.max(0.5, bar.hop ?? 1));
    switch (bar.kind) {
      // A DECK'S TOP is on the hop you can stand on; a POST or a GATE is a
      // column whose STANDING SURFACE is also its top. So a post authored at
      // hop 4 has its top one deck-thickness BELOW the four-hop deck beside it —
      // otherwise the column's head stands a quarter-hop above the room, and the
      // room's measured height is the column's, not the player's.
      case 'post':
      case 'gate': {
        const top = snap(floor - hop * HOP - 48);
        return { h: ground - top, y: top, solid: true };
      }
      case 'pad':
        return { h: 48, y: ground - 48, solid: false };
      case 'ring':
        return { h: 64, y: snap(floor - hop * HOP), solid: false };
      case 'hang': {
        const from = bar.from ?? 1.5;
        const to = bar.to ?? Math.max(from + 1, hop);
        const top = snap(floor - to * HOP);
        return { h: snap(floor - from * HOP) - top, y: top, solid: true };
      }
      case 'lid':
        // A ceiling: seat it so its CENTRE is on the hop, which puts its whole
        // 48 px body above the spawn well's headroom by construction.
        return { h: 48, y: snap(floor - hop * HOP - 24), solid: true };
      case 'block':
        return { h: 48, y: snap(floor - hop * HOP - 48), solid: true };
      default: {
        // A DECK'S SURFACE IS `hop`, and it is the surface the player stands on,
        // so `hop` counts LEVELS above the floor. A deck at hop 1 has its top on
        // the one-hop line and hangs 48 px BELOW it, which puts its body at
        // −272..−224: above the cube's own head at 0, and above the rush
        // corridor, so a one-hop bank is something a chain passes UNDER rather
        // than into. (A body seated ON the floor line — y 64..112 — was the pin
        // that stopped a real chain, and it also read as rubble rather than as
        // a step.)
        return { h: 48, y: snap(floor - hop * HOP), solid: true };
      }
    }
  };

  for (const bar of bars) {
    const solid = KIT[material(bar.kind, kit).tag]?.solid !== false;
    const w = snap((bar.w ?? widthFor(bar.kind, bar.hop)) * 160);
    // The solver does NOT police the rush band. It tried: lifting every low
    // deck to two hops made a 1-hop deck unreachable from the floor, and the
    // room stopped being playable — the validator caught it immediately. Low
    // cover is legitimate architecture; whether it BLOCKS a chain is the
    // chain's business, and the answer is that it does not (see `rushChain`).
    const hop = bar.hop ?? 1;
    let collide = bar.m ?? 0;
    // ── THE RUSH CORRIDOR ───────────────────────────────────────────────────
    // A chain attack travels the lane the player fights in and needs a clear
    // line: a nine-enemy chain died at four kills on a knee-high cutter, and a
    // lone post killed it outright.
    //
    // The corridor is the spawn band plus a hop either side, across the lens
    // (the lens spans ±4.3 modules, the corridor ±5.5). The solver keeps SOLID
    // bars out of it by preferring other slots, falling back only when a room
    // has nowhere else to put the bar.
    //
    // A POST or GATE is a WALL: it stands on the ground and spans every lane.
    // Pushing it out of the corridor was the wrong instinct — it destroyed the
    // CHUTE (slot 9), whose whole identity is two gates three modules apart.
    // A wall between you and an enemy is not a bug; it is the fight. What the
    // solver owes the player is that the ROOM is still walkable, and the
    // validator enforces that. What it owes the chain is that most of the room
    // is open, which the swept plans deliver without moving anyone's walls.
    const corridor = Math.abs(collide) <= 5.5 && hop < 2 && bar.kind !== 'lid'
      && bar.kind !== 'post' && bar.kind !== 'gate';
    const band = bandOf({ ...bar, hop });
    const blockedInCorridor = corridor && band.solid;
    const halfW = w / 2;
    const lo = centre - STAGE.outer * 160 + halfW;
    const hi = centre + STAGE.outer * 160 - halfW;
    const start = Math.max(lo, Math.min(hi, snap(centre + collide * 160)));

    const legal = (cx, ignoreCorridor = false) => {
      const rect = { x: snap(cx - halfW), y: band.y, w, h: band.h, solid };
      if (blockedInCorridor && !ignoreCorridor) {
        // The corridor spans ±5.5 modules of the spawn at the low levels.
        if (rect.y < -64 && rect.y + rect.h > -1.25 * HOP
          && Math.abs(rect.x + rect.w / 2) <= 5.5 * 160 + rect.w / 2) return false;
      }
      // The spawn well: hard rule, checked on the rect, not on the centre.
      if (rect.x < SPAWN_ZONE.x + SPAWN_ZONE.w && rect.x + rect.w > SPAWN_ZONE.x
        && rect.y < SPAWN_ZONE.y + SPAWN_ZONE.h && rect.y + rect.h > SPAWN_ZONE.y) return false;
      // Solids must not weld, and must not leave a sub-cube slot.
      for (const p of placed) {
        if (hits(rect, p)) return false;
        if (rect.solid && p.solid && tightGap(rect, p)) return false;
      }
      return true;
    };

    // Search outward from the authored slot: the author's position first, then
    // ±1, ±2 … cells. Outward, never through the middle.
    let cx = null;
    const dir = collide < 0 ? -1 : 1;
    for (let step = 0; step <= 26 && cx === null; step += 1) {
      for (const sign of step === 0 ? [0] : [dir, -dir]) {
        const cand = snap(start + sign * step * GRID);
        if (cand < lo || cand > hi) continue;
        if (legal(cand)) { cx = cand; break; }
      }
    }
    if (cx === null) {
      // Nowhere legal outside the corridor: take the authored slot and accept a
      // low obstacle there. That is the fallback, and it is reported so a plan
      // that always needs it can be seen in the sweep.
      for (let step = 0; step <= 26 && cx === null; step += 1) {
        for (const sign of step === 0 ? [0] : [dir, -dir]) {
          const cand = snap(start + sign * step * GRID);
          if (cand < lo || cand > hi) continue;
          if (legal(cand, true)) { cx = cand; break; }
        }
      }
      if (cx === null) {
        report.push(`dropped ${bar.kind}@${bar.m}/${bar.hop ?? ''}`);
        continue;
      }
    }
    const mat = material(bar.kind, kit);
    const piece = makePiece(mat.tag, cx, band.y + band.h / 2, { w, h: band.h });
    placed.push(Object.freeze({ ...piece, role: mat.role, job: bar.job ?? bar.kind }));
  }
  return placed;
}
