/**
 * FRAME -> PIECES — the compiler that turns a designed room into kit geometry.
 *
 * WHY THIS EXISTS.
 *
 * Every room before this was written as a coordinate array and then measured
 * afterwards. That produced sparse, bottom-only rooms, because a coordinate
 * array cannot be *looked at* — and when it finally was looked at, in a 140px
 * atlas cell, it was too late.
 *
 * The instrument (`room-sketch.mjs`) fixed the looking: a room is a handful of
 * rectangles in 0..1 frame units, drawn and measured in one step. This module
 * closes the loop — it compiles the same rectangles into `makePiece` calls, so
 * the picture that was measured is the picture the game builds.
 *
 * THE COMPILER SATISFIES THE RULES BY CONSTRUCTION, NOT BY LUCK:
 *
 *   G1  minimum piece 48x48 — a rect thinner than that is fattened.
 *   G3  180px edge band — a rect that touches an edge is meant to be a wall or
 *       a floor, and floors and edge walls are LEGAL to the band only if they
 *       stop where the band starts, so edges are trimmed in by EDGE_MARGIN.
 *   G4  spawn court — anything intersecting the spawn well is dropped.
 *   G5  no two solids overlap — the frame is authored as a partition, and this
 *       asserts it rather than trusting the author.
 *
 * The spawn court is the reason a designed frame cannot be transcribed
 * literally: the player wakes at the arena centre, and the vocabulary puts
 * shelves across the middle. So the compiler CUTS the spawn well out of every
 * solid that crosses it, rather than dropping the whole piece — a shelf with a
 * hole in it over the spawn is legal and is exactly what a room wants.
 */
import { HOP, MIN_PIECE, MIN_GAP, EDGE_MARGIN, SPAWN_ZONE, CUBE_HALF, GRID, snap, makePiece } from './level-kit.js';

/** A floor is anything whose compiled top sits at or below this frame fraction. */
export const FLOOR_FRACTION = 0.86;

/** How thick a frame's floor slab is, in world px. It hangs below the surface. */
export const FLOOR_BODY = 96;

/** How thick a shelf is. Thin enough to leave the room above it open. */
export const SHELF_BODY = 64;

/**
 * Compile a frame of `{x,y,w,h,a?}` (0..1 units) into kit pieces over `lane`.
 *
 * `a` (a diagonal strut) compiles to a `ramp`, which is the only kit tag that
 * carries an angle. Struts are therefore authored in frames but limited to what
 * a `ramp` can express — a straight member, not a curve.
 */
export function compileFrame(rects, lane, { kit = ['plinth'] } = {}) {
  const pieces = [];
  // ── THE WALK DATUM, WHICH THE FIRST COMPILER IGNORED ─────────────────────
  //
  // `validateSheet`'s G2 starts its climb at `lane.y + lane.h - EDGE_MARGIN`
  // (= -60) and lets a step be mounted if its TOP is within HOP of that.
  // A frame authored with a floor at y = 0.90 maps it to -204, which is 144px
  // BELOW the walk datum — so the floor is not a step anyone stands on, the
  // first shelf 496px above it is out of reach, and all twelve compiled rooms
  // failed G2 with "plinth at -208 is above one hop from any reachable step".
  //
  // A FRAME'S FLOOR IS THE THING YOU STAND ON, so the frame is anchored to the
  // walk datum rather than to the raw lane: `floorTopFrac` is where a form's
  // floor surface sits, and it is placed exactly on the datum. Everything above
  // it is then measured in hops and lands inside the climb the validator models.
  // ── THE FRAME IS ANCHORED TO THE WALK DATUM, AND ITS FLOOR HAS A BODY ───
  //
  // Three separate bugs lived in this arithmetic, each found by the validator
  // rather than by reading it:
  //
  //   1. The frame mapped y=0.90 to -204, which is 144px BELOW the walk datum
  //      (-60), so the floor was not a surface anyone stands on and the first
  //      shelf 496px above it was out of reach. All twelve forms failed G2.
  //   2. After anchoring, the floor's BODY fell entirely outside the legal band
  //      and was clamped to zero height and dropped -- leaving no floor at all,
  //      so again nothing seeded the climb.
  //   3. The frame's own bottom is `floorTop + FLOOR_BODY`, because the floor is
  //      a slab you stand ON whose body hangs beneath the walk surface. A frame
  //      whose bottom is the surface has nowhere to put it.
  //
  // So: the walk surface is the datum, the floor's body hangs below it inside
  // the lane, and the usable height runs from the top of the legal band down to
  // the floor's underside.
  // ── THE DATUM IS THE VALIDATOR'S, NOT THE LANE'S ─────────────────────────
  //
  // `laneFor()` returns the arena inset by EDGE_MARGIN on every side, so the
  // lane's bottom is `arena.y + arena.h - EDGE_MARGIN` and the VALIDATOR's walk
  // datum is the same number. The first compiler used
  // `lane.y + lane.h - EDGE_MARGIN`, which subtracts the margin a SECOND time
  // and lands 180px above where anyone actually walks. Every hop line was then
  // 180px too high and no ladder could ever start, which is exactly what the
  // validator kept saying.
  //
  // Both quantities are named here so the double-subtraction cannot come back.
  const walkDatum = lane.y + lane.h;                  // == arena bottom - margin
  const floorTop = walkDatum;                         // the surface you stand on
  const floorBody = Math.min(FLOOR_BODY, EDGE_MARGIN - GRID);  // its slab
  const frameBottom = floorTop + floorBody;           // the frame's own bottom
  const vTop = lane.y + EDGE_MARGIN;
  const innerW = lane.w - EDGE_MARGIN * 2;
  // The scale is set so the FLOOR FRACTION lands exactly on the walk datum:
  // everything above it is then measured in real hops from where you stand.
  const pxPerUnit = (floorTop - vTop) / FLOOR_FRACTION;
  /** Frame units -> world. `r.y` is measured DOWN from the frame's top. */
  const toWorld = (r) => ({
    x: lane.x + EDGE_MARGIN + r.x * innerW,
    y: vTop + r.y * pxPerUnit,
    w: r.w * innerW,
    h: r.h * pxPerUnit,
  });
  const seen = new Set();
  for (const r of rects) {
    // Two identical rects in a form would compile to two overlapping slabs.
    // The frame is a SET of shapes, so a repeat is a typo, not an intention.
    const key = `${r.a ?? 0}:${r.x.toFixed(3)}:${r.y.toFixed(3)}:${r.w.toFixed(3)}:${r.h.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const world = toWorld(r);
    if (r.a) {
      // A strut: one ramp, centred on the rect's centre, as long as its span.
      const length = Math.hypot(world.w, world.h) || world.w;
      const piece = makePiece('ramp', world.x + world.w / 2, world.y + world.h / 2, {
        w: Math.max(MIN_PIECE, length), h: Math.max(MIN_PIECE, Math.min(world.h, 96)), angle: r.a,
      });
      pieces.push(Object.freeze({ ...piece, role: 'step', job: 'strut', solid: true }));
      continue;
    }
    // Fatten a rect that G1 would reject, about its own centre.
    let { x, y, w, h } = world;
    if (w < MIN_PIECE) { x -= (MIN_PIECE - w) / 2; w = MIN_PIECE; }
    if (h < MIN_PIECE) { y -= (MIN_PIECE - h) / 2; h = MIN_PIECE; }

    // Keep everything inside the legal band: the outer EDGE_MARGIN is the
    // banking lane and G3 forbids furniture there.
    const lo = { x: lane.x + EDGE_MARGIN, y: lane.y + EDGE_MARGIN };
    const hi = { x: lane.x + lane.w - EDGE_MARGIN, y: lane.y + lane.h - EDGE_MARGIN };
    const x1 = Math.min(hi.x, x + w);
    const y1 = Math.min(hi.y, y + h);
    x = Math.max(lo.x, x);
    y = Math.max(lo.y, y);
    w = x1 - x;
    h = y1 - y;
    if (w < MIN_PIECE || h < MIN_PIECE) continue;   // fully outside the band

    // The spawn court: cut it out rather than dropping the piece. A shelf that
    // crosses the spawn is legal with a hole over the player; the hole is what
    // G4 asks for.
    const cuts = [];
    const zx0 = SPAWN_ZONE.x - 24, zx1 = SPAWN_ZONE.x + SPAWN_ZONE.w + 24;
    const zy0 = SPAWN_ZONE.y - 24, zy1 = SPAWN_ZONE.y + SPAWN_ZONE.h + 24;
    const overlaps = x < zx1 && x + w > zx0 && y < zy1 && y + h > zy0;
    if (overlaps) {
      // Split into up to four slabs around the court.
      if (y < zy0) cuts.push({ x, y, w, h: zy0 - y });
      if (y + h > zy1) cuts.push({ x, y: zy1, w, h: y + h - zy1 });
      const midY = Math.max(y, zy0), midH = Math.min(y + h, zy1) - midY;
      if (midH >= MIN_PIECE) {
        if (x < zx0) cuts.push({ x, y: midY, w: zx0 - x, h: midH });
        if (x + w > zx1) cuts.push({ x: zx1, y: midY, w: x + w - zx1, h: midH });
      }
    } else {
      cuts.push({ x, y, w, h });
    }

    for (const c of cuts) {
      if (c.w < MIN_PIECE || c.h < MIN_PIECE) continue;
      // ── A SHELF IS A SURFACE PLUS A BODY, AND THE SURFACE IS ON THE LATTICE ─
      //
      // G2 climbs whole hops from the walk datum. A frame authored freely puts
      // a shelf at -1664, which is 5.01 hops up -- so close to a hop line that
      // rounding looks right and still fails, because the CLIMB needs a rung at
      // EVERY hop between the floor and the shelf, not just at the shelf.
      //
      // Two things therefore happen here:
      //   1. the surface is snapped DOWN to the nearest hop line at or below
      //      where it was drawn, never up (a shelf may hang slightly low, never
      //      float slightly high), and
      //   2. the piece's body hangs a fixed SHELF_BODY below that surface.
      //
      // What the compiler does NOT do is invent intermediate rungs -- that is
      // `stairsTo()`, called deliberately, because a compiler that adds hidden
      // geometry to satisfy the validator is lying about what the author drew.
      //
      // ── AND THE MASS IS THE MASS THAT WAS DRAWN ─────────────────────────
      //
      // The first compiler emitted a fixed 64px slab for every rect and threw
      // the drawn height away. The forms are pictures of BUILDINGS -- walls two
      // hundred pixels deep, piers, bulkheads -- and flattening each to a line
      // produced twelve rooms of floating horizontal streaks that passed every
      // numeric gate and looked like nothing at all. The gates were measuring
      // the picture; the engine was given a different, thinner room.
      //
      // So the drawn height is carried through. Only the TOP is quantised, and
      // only downward, because the top is the surface that has to sit on the
      // hop lattice for the climb to reach it. Everything below the surface is
      // the body, exactly as deep as the author drew it.
      const surface = c.y;
      const rawHops = (floorTop - surface) / HOP;
      const hopsUp = Math.max(0, Math.floor(rawHops + 0.02));
      const snappedTop = floorTop - hopsUp * HOP;
      // The floor keeps its fixed slab (it is the ground you stand on, and its
      // body hangs in the bank lane). Everything else keeps its drawn depth,
      // floored at one shelf and never reaching past the floor surface.
      const drawnBottom = Math.min(c.y + c.h, floorTop);
      const drawnBody = Math.max(SHELF_BODY, drawnBottom - snappedTop);
      const body = hopsUp === 0 ? Math.min(FLOOR_BODY, EDGE_MARGIN - GRID) : Math.round(drawnBody / GRID) * GRID;
      const piece = makePiece('plinth', c.x + c.w / 2, snappedTop + body / 2, { w: c.w, h: body });
      pieces.push(Object.freeze({ ...piece, role: 'step', job: 'frame', solid: true, hops: hopsUp }));
    }
  }

  // G5: solids must not overlap. The frame is authored as a partition; this
  // asserts it rather than trusting the author, and drops the later piece.
  const kept = [];
  for (const p of pieces) {
    const clash = kept.some((q) => p.x < q.x + q.w && p.x + p.w > q.x && p.y < q.y + q.h && p.y + p.h > q.y);
    if (!clash) kept.push(p);
  }
  return kept;
}

/**
 * A frame is authored on a 16px grid, so a compiled room lands on the same
 * lattice the rest of the geometry kit uses and two rooms cannot differ by a
 * rounding artefact.
 */

/**
 * A ROOM IS A FRAME PLUS A CLIMB, AND THE TWO MUST BE RECONCILED.
 *
 * `compileFrame` turns a picture into shelves. `stairsTo` adds the ladder. Each
 * is locally correct and the pair still fails, for two reasons that only exist
 * between them:
 *
 *  G1 FACES. Two shelves at slightly different heights, side by side, leave a
 *  16px step between them -- too small to walk, too big to weld, rejected. The
 *  fix is not to move the shelf: it is to drop a filler into the gap so the two
 *  become one continuous surface. Fillers are cheap (one collider) and they are
 *  what makes a level feel built rather than assembled.
 *
 *  THE UNREACHABLE TOP. A form may shelve something at hop 7 while the ladder
 *  only climbs to hop 4. The validator is right to reject the hop-7 shelf, and
 *  the answer is not a taller ladder everywhere -- it is to state how high the
 *  climb goes and trim the frame to it, or to raise the climb. This function
 *  takes the second route on purpose: the room asked for its top shelf, so the
 *  climb is extended to reach it.
 */
/**
 * WHERE DOES THE LADDER GO? ASK THE ROOM.
 *
 * Two earlier attempts put this decision in the wrong place. The first placed
 * rungs at the wall and slid them inward until they cleared furniture -- which
 * fails at hop 1, where every form puts its edge mass, so the ladder could never
 * start. The second reserved a fixed strip and CARVED it out of the frame --
 * which cut holes in the architecture and dropped mass below the gate on five of
 * twelve forms. Subtracting from the picture to fit the ladder is backwards: the
 * picture was measured first and is the thing worth keeping.
 *
 * So the ladder is fitted to the room instead. Every column is scored by how
 * many hops it blocks, and the climb takes the clearest one. A form that leaves
 * a void up its middle gets a centre stair; a form with a corner void gets a
 * corner stair. That is also how real buildings work: the stair sits in the
 * space the plan could not use.
 */
export function liftColumn(pieces, lane, { w = 320, hops = 8 } = {}) {
  const half = w / 2;
  const lo = lane.x + EDGE_MARGIN + half;
  const hi = lane.x + lane.w - EDGE_MARGIN - half;
  const datum = lane.y + lane.h;
  let best = null;
  // Half-rung steps across the lane: fine enough to find a void, coarse enough
  // that the chosen column is stable as the form is edited.
  for (let cx = lo; cx <= hi; cx += half) {
    let blocked = 0;
    let firstBlocked = Infinity;
    for (let hop = 1; hop < hops; hop += 1) {
      const y = datum - hop * HOP;
      const r = { x: cx - half, y, w, h: SHELF_BODY };
      const clash = pieces.some((q) => q.solid !== false
        && r.x < q.x + q.w && r.x + r.w > q.x
        && r.y < q.y + q.h && r.y + r.h > q.y);
      if (clash) { blocked += 1; if (hop < firstBlocked) firstBlocked = hop; }
    }
    // A climb that breaks at hop 1 is no climb at all, whatever its total.
    const score = firstBlocked * 100 + blocked;
    if (!best || score < best.score) best = { cx, score, blocked, firstBlocked };
  }
  return best.cx;
}

function rungFits(rect, others) {
  for (const q of others) {
    if (q.solid === false) continue;
    const vOverlap = Math.min(rect.y + rect.h, q.y + q.h) - Math.max(rect.y, q.y);
    if (vOverlap <= 0) continue;
    const gap = rect.x < q.x ? q.x - (rect.x + rect.w) : rect.x - (q.x + q.w);
    if (gap < 0) return false;                    // overlapping
    if (gap > 0 && gap < MIN_GAP) return false;   // a slot, not a step
  }
  return true;
}

const SPAWN_RECT = Object.freeze({ x: -HOP, y: -HOP, w: HOP * 2, h: HOP * 2, solid: true, tag: 'spawn' });

/**
 * PLAN A CLIMB THAT A CUBE COULD ACTUALLY WALK.
 *
 * The first version emitted a rung at every hop in a fixed column and gave up
 * when one was blocked. That was wrong twice over. It treated a shelf as an
 * obstacle, when a shelf whose top sits on a hop line IS a landing -- the stair
 * and the architecture meet at that storey, exactly as in a real building. And
 * it ignored that a deep mass, anchored with its top on a hop line and its body
 * hanging below, blocks every rung underneath it in that column.
 *
 * So the climb is planned the way the validator reads it: start at the datum,
 * repeatedly find the highest thing you can step onto from where you are (a
 * shelf top within one hop that you can stand on), and invent a rung only when
 * nothing is there. If a rung cannot be placed, the column is blocked and the
 * plan fails -- which is the room telling you the stair belongs somewhere else.
 *
 * Returns { rungs, reach } or null when the column cannot be climbed.
 */
export function planClimb(pieces, lane, { cx, w = 320, topHop, avoid = [] } = {}) {
  const half = w / 2;
  const lo = lane.x + EDGE_MARGIN;
  const hi = lane.x + lane.w - EDGE_MARGIN;
  if (cx - half < lo || cx + half > hi) return null;
  const datum = lane.y + lane.h;
  const goal = datum - topHop * HOP;
  const rungs = [];
  let reach = datum;
  // A step may only rise one hop, so a climb to hop N needs at most N rungs;
  // the guard is there so a malformed plan fails instead of spinning.
  for (let guard = 0; guard <= topHop + 2; guard += 1) {
    // ── STOP AT THE GOAL, NOT PAST IT ───────────────────────────────────
    //
    // `makePiece` snaps a piece's CENTRE, so a shelf drawn on a hop line can
    // settle up to GRID/2 off it. Comparing `reach - goal <= 1` therefore never
    // becomes true when the top shelf snaps 8 px low, and the planner -- finding
    // nothing to stand on -- built one more rung 320 px ABOVE the room's roof.
    // That stray tread is the ladder poking out of the ceiling. The tolerance is
    // a grid step, and the goal is a hard ceiling: no rung may cross it.
    if (reach <= goal + GRID) return { rungs, reach };
    // A LANDING: anything solid whose top is at most one hop above the reach
    // and which the cube can stand on at this column. The highest wins.
    const landing = pieces
      .filter((q) => q.solid !== false && q.y <= reach - 1 && q.y >= reach - HOP - 1
        && q.x < cx + half && q.x + q.w > cx - half)
      .sort((a, b) => a.y - b.y)[0];
    if (landing) { reach = landing.y; continue; }
    // Otherwise build the next tread. Its top is one hop up from the reach.
    const top = reach - HOP;
    if (top < goal - 1) return reach <= goal + GRID ? { rungs, reach } : null;
    const r = { x: cx - half, y: top, w, h: SHELF_BODY };
    // A rung may not break the ceiling: the top of the legal band is the
    // building's roof slab, and a tread above it would poke out of the roof.
    if (r.y < lane.y + EDGE_MARGIN) return null;
    if (!rungFits(r, pieces.concat(rungs, avoid, [SPAWN_RECT]))) return null;
    rungs.push(r);
    reach = top;
  }
  return reach <= goal + GRID ? { rungs, reach } : null;
}

/** Turn a planned climb into pieces. */
export function climbPieces(plan, lane, { cx, w = 320 } = {}) {
  const datum = lane.y + lane.h;
  return plan.rungs.map((r) => {
    const piece = makePiece('plinth', r.x + r.w / 2, r.y + r.h / 2, { w: r.w, h: r.h });
    const hop = Math.round((datum - r.y) / HOP);
    return Object.freeze({ ...piece, role: 'step', job: 'stairs', solid: true, hops: hop });
  });
}

export function assemble(rects, lane, { lift, cap = 9, w = 320 } = {}) {
  const half = w / 2;
  const lo = lane.x + EDGE_MARGIN + half;
  const hi = lane.x + lane.w - EDGE_MARGIN - half;
  const all = compileFrame(rects, lane);
  const maxHop = Math.max(0, ...all.map((p) => p.hops || 0));
  const ceiling = Math.min(cap, maxHop);

  // ── THE HIGHEST CLIMB THE ROOM ACTUALLY AFFORDS ─────────────────────────
  //
  // A shelf is only legal if a climb reaches within one hop of it, so the room
  // is emitted at the height it can be climbed to -- not the height it was
  // drawn at. Try the authored height first and give ground only when the stair
  // cannot get there; a form that loses its top shelf still reads as itself,
  // because the mass that made it recognisable is at the bottom, not the top.
  let best = null;
  for (let top = ceiling; top >= 2 && !best; top -= 1) {
    const kept = all.filter((p) => (p.hops || 0) <= top);
    const columns = lift == null
      ? Array.from({ length: Math.floor((hi - lo) / half) + 1 }, (_, i) => lo + i * half)
      : [lift];
    let pick = null;
    for (const cx of columns) {
      const plan = planClimb(kept, lane, { cx, w, topHop: top });
      // A stair that rides the room's own landings is more architectural than
      // one bolted to a blank wall, so the plan needing fewest treads wins.
      if (plan && (!pick || plan.rungs.length < pick.plan.rungs.length)) pick = { cx, plan };
    }
    if (pick) best = { top, ...pick, kept };
  }
  if (!best) return all;
  const stairs = climbPieces(best.plan, lane, { cx: best.cx, w });
  return best.kept.concat(stairs);
}

export function snapFrame(rects) {
  return rects.map((r) => Object.freeze({
    ...r,
    x: Math.round(r.x * 1000) / 1000,
    y: Math.round(r.y * 1000) / 1000,
    w: Math.round(r.w * 1000) / 1000,
    h: Math.round(r.h * 1000) / 1000,
  }));
}

export { GRID, snap, CUBE_HALF };

/**
 * Fill the climb: emit one rung per hop between the floor and `toHops`.
 *
 * WHY THIS IS A SEPARATE, EXPLICIT CALL.
 *
 * A frame is a picture: it says "there is a shelf six hops up". A room also has
 * to say how you GET there, and the honest answer is a staircase — which is
 * geometry the author did not draw. Hiding that inside `compileFrame` would
 * mean the compiled room no longer matches the picture that was measured, and
 * the whole point of the instrument is that the picture and the room are the
 * same object.
 *
 * So the author asks for it: `stairsTo(4, {side:'left'})` adds rungs at hops
 * 1..N-1 in one column. The topmost shelf is the landing and is not duplicated.
 */
/**
 * CAN A RUNG STAND HERE?
 *
 * "Does it overlap anything" is not the question the validator asks. G1 says
 * two solids that share a vertical band must either TOUCH (gap 0, a weld) or
 * leave at least MIN_GAP between them; anything from 1 to 75 pixels is a slot
 * the cube cannot pass and cannot stand in, and it is rejected. So placement
 * needs the full three-way test, not a boolean overlap check. The spawn square
 * is included as if it were solid: a rung over it would bury the player.
 */
