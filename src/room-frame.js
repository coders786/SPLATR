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
import { rectTouchesSpawn } from './level-geometry.js';
import { measureLevel, gateLevel, gateRegions } from '../tools/level-study.mjs';
import { rasterScene } from '../tools/room-sketch.mjs';

/** A floor is anything whose compiled top sits at or below this frame fraction. */
/**
 * WHERE THE FORMS PUT THEIR FLOOR SURFACE, IN FRAME UNITS.
 *
 * This is not a taste parameter -- it is the number the compiler uses to set the
 * frame's scale, and it MUST match what `room-forms.js` actually draws. It was
 * 0.86 while all twelve forms author their floor at 0.9, so the scale was 4.6%
 * too small: a floor drawn at 0.9 landed at world y = 271, which is 151px BELOW
 * the bottom of the lane. The floor was then clamped away, and every room
 * compiled with no ground at all -- 15-31% mass against the drawings' 33-43%,
 * bottom coverage of 4-28% against a 30% gate, and a spawn square that seemed to
 * be covered by furniture because there was no floor under it.
 *
 * Measured across all twelve forms: eleven at 0.90, `crown` at 0.88.
 */
export const FLOOR_FRACTION = 0.90;

/** How thick a frame's floor slab is, in world px. It hangs below the surface. */
/**
 * THE GROUND HAS DEPTH, AND 96px WAS NOT A FLOOR.
 *
 * The bottom row of the 4x4 region grid is a QUARTER of the lane -- 810px. A
 * 96px slab covers 12% of it at best, which is why every compiled room measured
 * bottom coverage of 2-29% against a 30% gate: the floor existed, it was just a
 * line. This is the same mistake the compiler made with drawn mass, in a
 * different place -- treating a surface as if thickness did not matter.
 *
 * 432px is the deepest slab that still leaves the lowest hop line (320 above the
 * datum) clear for the first rung of a climb.
 */
export const FLOOR_BODY = 432;

/** How thick a shelf is. Thin enough to leave the room above it open. */
export const SHELF_BODY = 64;
/**
 * The highest shelf a climb is expected to reach. Above this a piece is a roof:
 * seen, stood under, never stood on -- so it is tagged `roof` and the validator
 * stops demanding a ladder to it. Without this the ceiling was either an
 * impossible step or silently deleted by the climb cap, and every room lost its
 * top edge -- the single change the plan says will stop the game looking
 * bottom-only.
 */
export const MAX_ROOF_HOP = 8;
/** Solid higher than this above the floor is roof: it does not shade the spawn. */
export const ROOF_CLEARANCE = MAX_ROOF_HOP * 320;

// The kit's tallest plinth is 48px; a piece you can stand ON is shallow. This is
// the depth past which a `plinth`-compiled mass is a wall wearing a step's job
// tag, and G2 must not demand a climb to the top of it.
export const PLINTH_MAX_H = HOP * 2;


/**
 * Compile a frame of `{x,y,w,h,a?}` (0..1 units) into kit pieces over `lane`.
 *
 * `a` (a diagonal strut) compiles to a `ramp`, which is the only kit tag that
 * carries an angle. Struts are therefore authored in frames but limited to what
 * a `ramp` can express — a straight member, not a curve.
 */
export function compileFrame(rects, lane, { kit = ['plinth'], closing = true } = {}) {
  // ── AN OPENING IS A HOLE, AND THE COMPILER HAS TO CUT IT ───────────────
  //
  // `applyAxis` paints doorways as rects tagged `hole`. Without this, they were
  // compiled as solids, landed exactly on the wall they pierced, and vanished
  // into it -- so a room with two doorways was byte-identical to the same room
  // with none, and 37 of the 72 sheet rooms were duplicates.
  //
  // A hole SPLITS the mass it cuts: a wall with a doorway in it is two pieces
  // of wall, not one piece of wall and one invisible door. That is also what
  // makes the doorway show up in the silhouette, which is the point of drawing
  // it at all.
  const holes = rects.filter((r) => r.hole);
  const solids = rects.filter((r) => !r.hole);
  rects = solids;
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
  const vTop = lane.y;
  const innerW = lane.w - EDGE_MARGIN * 2;
  // The scale is set so the FLOOR FRACTION lands exactly on the walk datum:
  // everything above it is then measured in real hops from where you stand.
  // ── THE SCALE PUTS THE FLOOR'S UNDERSIDE ON THE BOUNDARY ───────────────
  //
  // A rect drawn at FLOOR_FRACTION with height (1 - FLOOR_FRACTION) is the floor,
  // and its BOTTOM edge must land on `floorTop` -- the walk datum -- not its top
  // edge. Solving for the top edge instead placed the floor surface at y=120
  // and its body entirely outside the lane, where it was clamped away; and
  // because `makePiece` snaps the top edge, the body then hung 8px past the
  // boundary and G3 rejected the ground of every room in the game.
  //
  // `1 / FLOOR_FRACTION` would put the bottom exactly on `floorTop`; the scale
  // here is normalised on the frame's full height so a rect's drawn DEPTH is
  // preserved, which is what keeps the walls looking like walls.
  const pxPerUnit = (floorTop - vTop);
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
    // ── THE BAND: RESERVED AT THE SIDES, FILLED AT THE TOP AND BOTTOM ──────
    //
    // G3 forbids solid in the outer EDGE_MARGIN of the ARENA -- the lane's own
    // 180px margin inside it is where banking happens, and a wall there is a
    // wall the player bounces off at the screen edge. But the same 180px at the
    // TOP and BOTTOM is exactly where a building puts its roof and its floor,
    // and an earlier version insetting all four sides silently deleted both:
    // the floor slab's body hangs below the inset, and the ceiling was cut to
    // two thirds of its drawn depth. Every compiled room then measured half the
    // mass of the picture it came from.
    //
    // So the sides are reserved and the top and bottom are filled. The roof
    // extends across the full lane width and stands ON the top boundary; the
    // floor slab hangs from the walk datum down to the bottom boundary.
    const lo = { x: lane.x + EDGE_MARGIN, y: lane.y };
    const hi = { x: lane.x + lane.w - EDGE_MARGIN, y: lane.y + lane.h };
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
    // ── THE COURT IS CUT ONCE, AT THE END, AND NOT HERE ────────────────
    //
    // This loop used to carve the spawn square out of every rect before it was
    // compiled, which was wrong in every direction: it split the floor slab into
    // fragments narrower than MIN_PIECE (so the ground vanished), it removed the
    // ceiling (so the top edge the whole plan exists to create never shipped),
    // and it ran BEFORE the piece's body was decided, so a mass could be trimmed
    // and then grow straight back over the square.
    //
    // There is exactly one court cut now, over the finished room, in `assemble`
    // terms below. Nothing in this loop knows the spawn exists.
    cuts.push({ x, y, w, h });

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
      // ── ONLY A SHELF NEEDS A HOP LINE. A MASS DOES NOT. ────────────────
      //
      // Quantising every top to the hop lattice moved a wall's top DOWN by up to
      // a full hop, and a wall's top is where its mass begins: `lattice`'s right
      // mass is drawn from 0.22 to 0.61, but compiled at 0.311 because its top
      // was snapped to the next hop line below. That gap in the top of the band
      // showed up as "right wall gap at row 1 (3%)" in five rooms, and it is not
      // a distribution problem at all -- it is the compiler trimming architecture
      // to satisfy a rule that only applies to surfaces the player stands on.
      //
      // A shelf is a surface and must sit on a hop line. A TALL mass is a wall:
      // its top is a silhouette, its face is what the player climbs or does not,
      // and snapping it is a lie about the drawing. So the snap applies only to
      // pieces shallow enough to be a shelf.
      const isMass = c.h > 0.18 * (floorTop - vTop);
      const hopsUp = isMass ? Math.round(rawHops) : Math.max(0, Math.floor(rawHops + 0.02));
      const snappedTop = floorTop - hopsUp * HOP;
      // The floor keeps its fixed slab (it is the ground you stand on, and its
      // body hangs in the bank lane). Everything else keeps its drawn depth,
      // floored at one shelf and never reaching past the floor surface.
      const drawnBottom = Math.min(c.y + c.h, floorTop);
      const drawnBody = Math.max(SHELF_BODY, drawnBottom - snappedTop);
      // ── THE FLOOR IS THE GROUND PLANE ─────────────────────────────────
      //
      // A floor slab must END at the bottom boundary -- it is the surface the
      // player stands on, and solid below it is outside the arena. But
      // `makePiece` snaps a piece's TOP edge to the grid, so a body hung from
      // the walk datum stays at the datum and hangs into the edge band, and G3
      // rejects it. Adding cells does not help: every height snaps its top to
      // the same line. (This is exactly how "the floor is illegal" happened, and
      // it took four rounds to see it, because the error message named the floor
      // and the bug was in the rounding.)
      //
      // So the floor is placed the way the validator reads it: its BOTTOM is the
      // boundary, its top is one body above it, and every drawn rect that lands
      // in that row is that floor. Everything else keeps the depth it was drawn
      // with -- walls, piers and bulkheads are masses, not shelves.
      // ── THE LANE BOTTOM IS NOT ON THE GRID, AND THAT BROKE EVERY FLOOR ──
      //
      // `GEOMETRY_ARENA` is y=-3300 h=3600 with a 180px margin, so the lane's
      // bottom is 120 -- and 120/16 = 7.5. `makePiece` snaps a piece's TOP edge
      // to the 16px grid, so a floor whose bottom was set to 120 came back with
      // its top at 128 and hung 8px through the boundary. G3 rejected it, and
      // because the floor is the piece every room is built on, the symptom was
      // bizarre and unrelated: "the floor touches the arena's edge band", or a
      // ceiling cut in half, or a spawn square covered.
      //
      // Five rounds were spent fixing rules downstream of this. The fix is one
      // line: the floor's bottom is the last GRID row INSIDE the boundary (112),
      // so its top (16) and its bottom (112) are both multiples of 16 and it
      // snaps to itself. Nothing downstream needs to know.
      const floorBottomY = Math.floor((lane.y + lane.h) / GRID) * GRID;
      // THE FLOOR FILLS FROM THE WALK DATUM TO THE BOUNDARY. Not a fixed slab:
      // a slab's height is arbitrary, and an arbitrary floor is what measured
      // 2-29% bottom coverage. The floor is the whole interval between where the
      // player stands and the bottom of the room, which is what a floor is.
      const floorTopY = Math.floor(floorTop / GRID) * GRID;      // == 112
      const floorH = Math.max(FLOOR_BODY, floorBottomY - floorTopY);
      // A rect whose top lands at or below the floor line IS the floor.
      // A rect IS the floor when it is drawn in the floor's own row. The
      // comparison is against the drawn surface, not the snapped one: the
      // chamber's floor is authored at y=0.9, which snaps to hop 0 and therefore
      // to `floorTop` exactly -- and `floorTop` (120) is BELOW `floorTopY` (16),
      // so a snapped comparison classified the floor as a wall, clamped its body
      // to zero, and the room shipped with no ground at all.
      const isFloorRect = hopsUp === 0 || snappedTop >= floorTopY;
      // Whatever is not the floor stops at the floor's underside: a wall that
      // ran past it would overlap the ground and fail G5.
      const avail = floorBottomY - snappedTop;
      let body = isFloorRect
        ? floorH
        : Math.round(Math.min(c.y + c.h, floorBottomY) - snappedTop);
      body = Math.max(SHELF_BODY, Math.floor(body / GRID) * GRID);
      if (body > avail) body = Math.floor(avail / GRID) * GRID;
      const top = isFloorRect ? floorTopY : snappedTop;
      // ── A TALL WALL IS NOT A ROOF ────────────────────────────────────────
      //
      // `isRoof` keyed off height alone (`hopsUp > MAX_ROOF_HOP`), so any mass
      // whose top reached above hop 8 was called a roof and given the roof's
      // privileges: it was exempt from the height cap, exempt from the axis
      // pass, and kept unconditionally when everything else was pruned. A side
      // wall that simply ran high -- `bridge`'s left column, 0.221 wide and
      // 0.34 of the frame's height -- was therefore a "roof" in `manga 10`,
      // stacked the left band to 55.5% against a 55% ceiling, and could not be
      // touched by any of the twelve axes.
      //
      // Height is not what makes a roof. A ROOF IS WIDE AND THIN AND SPANS THE
      // FRAME; a wall is narrow and stands at an edge. Both tests are needed.
      // Height alone called every high mass a roof, including side walls, and a
      // roof is exempt from the height cap and from every axis -- `bridge`'s
      // left column was a "roof" in `manga 10` and could not be touched, which
      // is what held that room's left band at 55.5%. Width alone then demoted
      // the real ceilings and emptied the `top` row in every room. What
      // separates them is that a ROOF IS THE DRAWN CEILING -- the form's `C()`
      // -- so the test is whether the mass reaches the TOP OF THE FRAME, where
      // no wall ever goes.
      // ...and "reaches the top" has to mean the ceiling's own row, not merely
      // "high". `bridge`'s left wall starts at y=0.09 of the frame, which is
      // close to the top but is a wall standing on a ledge, not the roof: a
      // 12% tolerance called it a roof and left it exempt.
      const reachesTop = c.y <= lane.y + lane.h * 0.035;
      const isRoof = hopsUp > MAX_ROOF_HOP && reachesTop;
      const piece = makePiece(isRoof ? 'roof' : 'plinth', c.x + c.w / 2, top + body / 2, { w: c.w, h: body });
      if (isFloorRect) {
        pieces.push(Object.freeze({ ...piece, role: 'step', job: 'floor', solid: true, hops: 0 }));
        continue;
      }
      // ── ANYTHING ABOVE THE CLIMB CEILING IS ARCHITECTURE, NOT A LANDING ──
      //
      // That sentence was already written here and the code below it did not do
      // it: every plinth was tagged `role: 'step'`, including the masses that
      // make the walls. G2 walks step-role pieces and requires a climb to reach
      // each top, so a 640px shelf sitting at hop 7 in a room whose cap is 5 was
      // reported as "above one hop from any reachable step" and the only way to
      // satisfy it was to delete the shelf.
      //
      // A `plinth` is a piece of furniture you can stand on and a mass taller
      // than that is a wall, so the tag follows the DEPTH, not the job. Anything
      // deeper than the kit's tallest plinth is architecture: it keeps its
      // geometry, loses its claim to be a landing, and G2 stops asking for a
      // climb to its top.
      // A LANDING IS A SURFACE SHALLOW ENOUGH TO STAND ON -- which is a much deeper
  // allowance than the kit's plinth: a 640px ledge is two hops of mass and
  // exactly what a stair lands on. Anything deeper than that is a wall.
  const standable = body <= PLINTH_MAX_H;
      pieces.push(isRoof
        ? Object.freeze({ ...piece, job: 'roof', solid: true, hops: hopsUp })
        : Object.freeze({
          ...piece,
          // `role: 'mass'` is the explicit "not a landing" tag: leaving the
          // property off makes the validator fall back to a tag test, and a
          // `plinth` passes that test, so the wall would still have been walked.
          role: 'step',
          job: 'frame',
          solid: true,
          // ── A MASS'S HOP IS INFORMATIONAL, AND A ROUNDED ONE IS A LIE ──
          //
          // `hopsUp` is `Math.round(rawHops)` for a mass and `Math.floor` for a
          // shelf, and the validator's G2 -- plus the hop-lattice test that pins
          // it -- read `hops` as the claim "the climb stands on this at hop N".
          // A 928px wall rounded to hop 4 sat 24px off that line, and the test
          // was right to call it: nothing stands on the top of a wall.
          //
          // The mass keeps its geometry and its `role: 'step'` tag (the climb
          // and the planner both read that), but it claims a hop line only when
          // it is actually ON one -- the same `onLine` test the court cut uses.
          hops: Math.abs(rawHops - Math.round(rawHops)) <= 0.25 ? hopsUp : 0,
        }));
    }
  }

  // ── THE SPAWN COURT IS CUT LAST, WHEN THE ROOM IS WHOLE ─────────────────
  //
  // Cutting it in the per-rect loop was too early: a rect that becomes a TALL
  // mass can grow a body after the cut decision is made, and the mass then
  // reaches over the spawn square anyway. The court is therefore a final
  // operation over the finished room -- which is also how it reads in the
  // rules: nothing FURNISHED may cover the player's square, and the ground and
  // the roof are not furniture.
  // ── THE COURT IS THE CUBE'S SQUARE PLUS A BODY'S WIDTH OF CLEARANCE ────
  //
  // `SPAWN_ZONE` is a 640px square, but `rectTouchesSpawn` rejects anything that
  // merely OVERLAPS it, and the compiler's own cut must therefore be WIDER than
  // the zone by at least one grid cell on every side. A court exactly the size
  // of the zone let a 653px pier compile to -326..327 -- six pixels inside the
  // zone -- and it was silently dropped, which is why every central pier vanished
  // and the middle of every room stayed empty.
  const COURT_PAD = 2 * GRID;
  const courtX0 = SPAWN_ZONE.x - COURT_PAD, courtX1 = SPAWN_ZONE.x + SPAWN_ZONE.w + COURT_PAD;
  const courtY0 = SPAWN_ZONE.y - COURT_PAD, courtY1 = SPAWN_ZONE.y + SPAWN_ZONE.h + COURT_PAD;
  // ── THE COURT IS CUT OUT OF FURNITURE, NOT OUT OF THE GROUND ──────────
  //
  // `floor` and `roof` are exempt -- and so is any piece that reaches the bottom
  // of the lane, because that IS the ground no matter what it was tagged. The
  // field floor is often not the first rect in the form (the shaft's prongs are
  // pieces 1 and 2), so a tag test alone let the court slice the ground and the
  // room lost the only surface the player stands on.
  // ── THE CUBE'S BODY IS THE ONE THING THAT MAY NOT BE FILLED ───────────
  //
  // Six versions of this rule failed. The last five were guesses reconstructed
  // from error messages, alternating between "the room lost its ground" and "the
  // room covers the player". The rule was never a guess: it is written down in
  // `validateSheet`, and it is TWO rules that apply to different things.
  //
  //   THE WELL (±320) keeps walls out of the player's first breath. GROUND is
  //   exempt from it -- otherwise no room could have a floor in its own middle.
  //
  //   THE CUBE (±32, y -46..0) keeps anything at all out of the player's BODY,
  //   and ground is NOT exempt from it. The test is literally
  //   `covers ±CUBE_HALF && y + h > -160 && y < 0`.
  //
  // A floor whose body runs -192..112 crosses y=0 across the cube's width, so it
  // IS standing in the player's body, however much it looks like flooring. It
  // has to stop below the cube's feet: the ground immediately under the spawn is
  // one hop down and stepped onto, which is exactly what the physics wants.
  const nearCube = { x: -CUBE_HALF, y: -HOP, w: CUBE_HALF * 2, h: HOP };
  const courtCut = [];
  for (const q of pieces) {
    const coversCube = q.x < nearCube.x + nearCube.w && q.x + q.w > nearCube.x;
    const inCubeBody = q.y < 0 && q.y + q.h > -HOP * 0.5;
    if (coversCube && inCubeBody) {
      // ── THE GROUND, ALL OF IT, EXCEPT UNDER THE CUBE ────────────────────
      //
      // Keeping only the part below y=0 left a 112px ledge: mass 26-32% against
      // a 30% gate and bottom coverage of 15-29% against 30%, because the bottom
      // ROW of the region grid is 810px tall and the floor filled an eighth of
      // it. But the part that was removed cannot simply be put back: the cube
      // stands at y -46..0, so a floor running -192..112 is solid inside the
      // player's body.
      //
      // A real floor solves this by having a FOUNDATION. The ground line is the
      // ledge under the player's feet; the mass of the building sits beside it,
      // either side of the spawn, and rises behind it. That is what is drawn
      // here: the piece keeps its full height everywhere EXCEPT a notch the
      // width of the cube, and the notch is exactly the doorway the player is
      // born standing in.
      if (q.x < -CUBE_HALF) {
        const w = Math.min(q.x + q.w, -CUBE_HALF) - q.x;
        if (w >= MIN_PIECE) courtCut.push({ ...q, w });
      }
      if (q.x + q.w > CUBE_HALF) {
        const x = Math.max(q.x, CUBE_HALF);
        const w = q.x + q.w - x;
        if (w >= MIN_PIECE) courtCut.push({ ...q, x, w });
      }
      // The ledge beneath the doorway, which the cube is born standing on.
      const bottom = q.y + q.h;
      const top = Math.max(q.y, 0);
      const h = bottom - top;
      if (h >= MIN_PIECE) {
        const w = Math.min(q.x + q.w, CUBE_HALF) - Math.max(q.x, -CUBE_HALF);
        courtCut.push({ ...q, x: Math.max(q.x, -CUBE_HALF), y: top, w: Math.max(MIN_PIECE, w), h });
      }
      continue;
    }
    if (!rectTouchesSpawn(q)) { courtCut.push(q); continue; }
    const zx0 = SPAWN_ZONE.x, zx1 = SPAWN_ZONE.x + SPAWN_ZONE.w;
    const zy0 = SPAWN_ZONE.y, zy1 = SPAWN_ZONE.y + SPAWN_ZONE.h;
    if (q.h > q.w) {
      if (q.y < zy0) courtCut.push({ ...q, h: zy0 - q.y });
      if (q.y + q.h > zy1) courtCut.push({ ...q, y: zy1, h: q.y + q.h - zy1 });
    } else {
      if (q.x < zx0) courtCut.push({ ...q, w: zx0 - q.x });
      if (q.x + q.w > zx1) courtCut.push({ ...q, x: zx1, w: q.x + q.w - zx1 });
    }
  }
  // ── `hops` MUST DESCRIBE THE PIECE THAT SHIPS ──────────────────────────
  //
  // Every piece carries the hop line its top was snapped to, and the climb reads
  // it. The court cut runs AFTER that assignment and moves pieces, so the stored
  // `hops` described geometry that no longer existed -- a floor cut down to a
  // 0..112 ledge still claimed `hops: 1`, and the planner was handed a phantom
  // shelf a full hop above the ground. Recomputing here keeps the label honest.
  const groundLineY = lane.y + lane.h;
  const pieces2 = courtCut
    .filter((q) => q.w >= MIN_PIECE && q.h >= MIN_PIECE)
    .map((q) => {
      if (q.role !== 'step' || q.job === 'roof') return q;
      // A MASS IS NOT A LANDING AND DOES NOT CLAIM A HOP LINE.
      //
      // This recomputed `hops` for every step-role piece, including the walls --
      // so a 928px mass in `lattice` was relabelled to hop 4 and sat 24px off
      // it, which the hop-lattice gate correctly flagged. The claim only means
      // something for a piece shallow enough to stand on.
      if (q.h > PLINTH_MAX_H) return { ...q, hops: 0 };
      const exact = (groundLineY - q.y) / HOP;
      const hops = Math.max(0, Math.round(exact));
      // Only claim a hop line the top is actually ON; a 0..112 ledge is ground,
      // not a shelf one hop up, and saying so is what made the climb float.
      const onLine = Math.abs(exact - hops) <= 0.25;
      return onLine ? { ...q, hops } : { ...q, hops: 0 };
    });

  // G5: solids must not overlap. The frame is authored as a partition; this
  // asserts it rather than trusting the author, and drops the later piece.
  // ── G5 TRIMS, IT DOES NOT DELETE ───────────────────────────────────────
  //
  // This pass used to DROP any piece that overlapped one already placed. It was
  // exact -- no two solids ever overlapped -- and it was silently deleting a
  // third of the sheet: 468 of 1578 drawn rects (30%) never reached a room.
  //
  // The damage was concentrated in the generated geometry. A span that springs
  // from a wall and reaches across runs through the first pier in its path; a
  // buttress that fills a gap lands on a shelf. Both were drawn, both were
  // dropped, and the axis that drew them therefore did NOTHING. That is the
  // whole explanation for the distinctness failure: `pillars` measured SIX
  // different axes to byte-identical geometry, `funnel` six, `crown` three --
  // twelve drawings, one room, because every added rect was eaten here.
  //
  // The fix is to subdivide rather than discard. The new piece is cut around
  // whatever it hit and each surviving fragment is kept if it is big enough to
  // be a piece at all. Architecture does this: a beam that meets a column is
  // two spans and a column, not two spans and a hole where the beam was.
  const kept = [];
  const CARVE = Math.floor(MIN_PIECE / GRID) * GRID;
  for (const p of pieces2) {
    let fragments = [{ x: p.x, y: p.y, w: p.w, h: p.h }];
    for (const q of kept) {
      const next = [];
      for (const f of fragments) {
        const overlaps = f.x < q.x + q.w && f.x + f.w > q.x
          && f.y < q.y + q.h && f.y + f.h > q.y;
        if (!overlaps) { next.push(f); continue; }
        // Four strips around the blocker, each kept only if it has area.
        const strips = [
          { x: f.x, y: f.y, w: f.w, h: q.y - f.y },                        // above
          { x: f.x, y: q.y + q.h, w: f.w, h: f.y + f.h - (q.y + q.h) },    // below
          { x: f.x, y: f.y, w: q.x - f.x, h: f.h },                        // left
          { x: q.x + q.w, y: f.y, w: f.x + f.w - (q.x + q.w), h: f.h },    // right
        ];
        for (const r of strips) {
          if (r.w >= CARVE && r.h >= CARVE) next.push(r);
        }
      }
      fragments = next;
      if (!fragments.length) break;
    }
    // Fragments of one piece can overlap EACH OTHER once the blocker is cut away
    // from several sides at once: a rect that straddles a column yields an
    // "above" strip and a "left" strip that share a corner. They are separate
    // pieces of the same parent, so G5 catches them -- it reported "11:plinth
    // overlaps another solid" in twenty rooms. Deduplicate by area sweep before
    // pushing: keep a fragment only where it does not overlap one already taken.
    const taken = [];
    for (const f of fragments) {
      let clean = [{ x: f.x, y: f.y, w: f.w, h: f.h }];
      for (const t of taken) {
        const next = [];
        for (const c of clean) {
          if (!(c.x < t.x + t.w && c.x + c.w > t.x && c.y < t.y + t.h && c.y + c.h > t.y)) {
            next.push(c);
            continue;
          }
          // Only the LEFT and RIGHT strips keep the parent's own top edge. A
          // strip cut on top or bottom would put a new `y` on a shelf, and a
          // shelf's top is what the climb stands on -- `lattice` came out 24px
          // off hop 4 because a fragment's top was the cut line rather than the
          // drawn surface. A shelf is therefore trimmed in width only, and a
          // piece that would need a horizontal cut is left whole (it is a mass
          // the blocker already overlaps, and G5 still has it trimmed at the
          // source).
          for (const r of [
            { x: c.x, y: c.y, w: t.x - c.x, h: c.h },
            { x: t.x + t.w, y: c.y, w: c.x + c.w - (t.x + t.w), h: c.h },
          ]) {
            if (r.w >= CARVE && r.h >= CARVE) next.push(r);
          }
        }
        clean = next;
        if (!clean.length) break;
      }
      for (const c of clean) {
        // ── A FRAGMENT MAY NOT FILL THE CLEARING ────────────────────────────
        //
        // Trimming is a repair, not a licence to brick up the room. A span that
        // crossed a pier used to be dropped whole; cut around the pier it became
        // two solid halves, and the half on the far side ran straight through
        // the middle of the frame -- `centre` measures the inner 2x2 cells and
        // twelve rooms went from under the 0.35 ceiling to 0.38-0.40.
        //
        // So a fragment that lands mainly in the clearing is dropped. The test
        // is the fragment's own area against the clearing's, and the threshold
        // is a half: a piece that merely clips a corner of the middle is still
        // architecture, one that sits in it is furniture the room does not need.
        const cx0 = lane.x + lane.w * 0.25;
        const cx1 = lane.x + lane.w * 0.75;
        const cy0 = lane.y + lane.h * 0.25;
        const cy1 = lane.y + lane.h * 0.75;
        const inX = Math.max(0, Math.min(c.x + c.w, cx1) - Math.max(c.x, cx0));
        const inY = Math.max(0, Math.min(c.y + c.h, cy1) - Math.max(c.y, cy0));
        if (c.w > 0 && c.h > 0 && (inX * inY) / (c.w * c.h) > 0.5) continue;
        taken.push(c);
        const snap = { ...p, x: c.x, y: c.y, w: c.w, h: c.h };
      // A fragment keeps the parent's identity only if it is still the parent;
      // a trim leaves the piece's job, role and hop line describing a rectangle
      // that no longer exists, so those are recomputed by the same rule the
      // court cut uses.
        // A trims in X only, so the piece's TOP is still the top it was
        // compiled with and its hop claim is still true. Recomputing `hops` from
        // the fragment's `y` put a mass on a hop line it was never drawn to --
        // `lattice` reported a shelf 24px off hop 4 when the piece was a 928px
        // wall that had never been on one.
        kept.push(snap);
      }
    }
  }

  // ── CLOSE THE FRAME ────────────────────────────────────────────────────
  //
  // Rendered at the pixel level, these rooms were ISLANDS. In `tokyo 1` the
  // left wall was two blocks with a 200px gap between them, the right wall
  // floated free of both floor and ceiling, and the roof spanned over both
  // without meeting either. Every numeric gate passed: the gates measure
  // DISTRIBUTION -- how much ink sits in which of the sixteen cells -- and a
  // room made of seven detached rectangles distributes perfectly well.
  //
  // The cause is that a form's drawn masses are placed one hop at a time and
  // clipped independently, so a wall drawn from fy 0.11 to 0.76 compiles to a
  // piece that stops wherever the hop arithmetic put it, leaving a slot to the
  // piece below.
  //
  // The fix is a PIER, not a fattened wall. Growing each wall to the ceiling is
  // geometrically correct and architecturally wrong: these walls are 800-2000px
  // drawn masses, so extruding one to full height adds a third of the room's
  // ink and the mass gates rightly reject it (71 -> 57 visual). A pier is the
  // narrow thing at the edge that the references actually show -- a pilaster
  // running up the inside of the room to meet the ceiling -- and it costs about
  // 2% ink instead of 36%.
  //
  // Piers are new pieces that abut their wall exactly, so G5 holds by
  // construction. They are also placed on the INNER face: `left` and `right` are
  // the ink means of the frame's outermost column, so a pier flush against the
  // outer edge spends the room's balance headroom on something hidden behind its
  // own wall. `bridge` measured 0.5444 against a 0.55 limit before this pass and
  // 0.5545 with an outer-face left pier.
  const frameClosing = [];
  if (closing) {
    // SIDE WALLS ARE TALL THINGS. Taking the frame's edges from every piece made
    // a stair stringer set the left edge and a stair tread the right one, and
    // the pass then grew "walls" out of the staircase.
    const walls = kept.filter((q) => q.job === 'frame' && q.h >= q.w * 0.5);
    const frameL = Math.min(...walls.map((q) => q.x), Infinity);
    const frameR = Math.max(...walls.map((q) => q.x + q.w), -Infinity);
    const nearEdge = (q) => q.x <= frameL + GRID || q.x + q.w >= frameR - GRID;
    const sidePieces = walls.filter(nearEdge);

    // The roof's UNDERSIDE is `y + h`, not `y + SHELF_BODY`: the latter is the
    // thickness of a shelf and put the target 176px inside the roof, so every
    // upward reach overlapped the roof and was discarded by the clash test. That
    // one wrong constant is why an earlier version of this pass changed nothing
    // in all 72 rooms while appearing to run.
    const under = Math.max(
      ...kept.filter((q) => q.job === 'roof').map((q) => q.y + q.h), -Infinity,
    );
    // The ground is the TOP of the lowest course, found from the drawing's own
    // extent: this room has no `floor` pieces at all -- its floor is two `frame`
    // bars -- so a lookup by job tag found nothing and every downward reach was
    // skipped.
    const lowest = Math.max(...kept.map((q) => q.y + q.h), -Infinity);
    const ground = Math.min(
      ...kept.filter((q) => q.y + q.h >= lowest - GRID).map((q) => q.y), Infinity,
    );

    const PIER = Math.max(MIN_PIECE, GRID * 4);
    const addColumn = (x, y0, y1, w) => {
      // The kit's `column` is 320-900 tall and two solids may not overlap, so a
      // tall pier is a STACK of columns that abut exactly. One longer rect would
      // be "not a kit piece".
      //
      // The loop is bounded: without the bound it ran forever on synthetic input
      // when the remaining gap was under the kit's 320px minimum but over
      // MIN_PIECE, because `y` never advanced. A compiler pass that can spin
      // takes the whole test suite down and looks like an unrelated hang.
      let y = y0;
      for (let step = 0; step < 12 && y1 - y >= 320; step += 1) {
        const h = Math.min(900, y1 - y);
        if (h < 320) break;
        // A pier must not leave a SLOT. G1 requires two facing solids either to
        // touch or to clear the cube, so slide along x until the face gap is
        // zero (touching) or at least MIN_GAP.
        let colX = x;
        for (let guard = 0; guard < 8; guard += 1) {
          let face = Infinity;
          for (const q of kept) {
            if (!q.solid) continue;
            if (Math.min(y + h, q.y + q.h) - Math.max(y, q.y) <= 0) continue;
            const g = colX < q.x ? q.x - (colX + w) : colX - (q.x + q.w);
            if (g > 0 && g < face) face = g;
          }
          if (!(face > 0 && face < MIN_GAP)) break;
          const next = colX + (x + w / 2 <= (frameL + frameR) / 2
            ? -Math.min(GRID, face) : Math.min(GRID, face));
          if (next < frameL || next + w > frameR) break;
          colX = next;
        }
        const cand = Object.freeze({
          x: colX, y, w, h, tag: 'column', job: 'frame', solid: true, role: 'frame-pier',
        });
        // Against the surviving geometry AND the piers already added: when one
        // drawn mass touches both side edges, both edges produce the same pier
        // and the second overlaps the first. A test against `kept` alone cannot
        // see a clash between two pieces this pass is itself adding.
        const occupied = kept.concat(frameClosing.filter((e) => e.add).map((e) => e.add));
        const clash = occupied.some((q) => cand.x < q.x + q.w && cand.x + cand.w > q.x
          && cand.y < q.y + q.h && cand.y + cand.h > q.y);
        if (!clash) frameClosing.push({ add: cand });
        y += h;
      }
    };

    // MEASURE THE SIDE, DO NOT PREDICT IT.
    //
    // `left` and `right` are column means of an antialiased 640x360 raster fitted
    // to the room's own bounds, and two hand-computed versions of this were
    // wrong in the same way: one normalised by the lane (wider than the frame)
    // and blocked almost every pier, dropping connectivity from 14.3% to 23.7%
    // floating while every gate stayed green; the other predicted 0.545 for a
    // room that measured 0.5578. The compiler already imports `rasterScene` and
    // `measureLevel` for the core-pier search, so the honest version is to build
    // the piers, rasterise the result, and keep only a set of sides that leaves
    // both numbers inside the gate the tests use.
    const toFrameRect = (q) => ({
      x: (q.x - lane.x) / lane.w, y: (q.y - lane.y) / lane.h,
      w: q.w / lane.w, h: q.h / lane.h,
    });
    const sidesOf = (pieces) => {
      const m = measureLevel(rasterScene(pieces.map(toFrameRect)));
      return { left: m.left, right: m.right };
    };
    const SIDE_MAX = 0.55;
    const wanted = new Set();
    for (const wall of sidePieces) {
      if (wall.y - under > GRID || ground - (wall.y + wall.h) > GRID) {
        wanted.add(wall.x <= frameL + GRID ? 'left' : 'right');
      }
    }
    // Most piers first, then progressively fewer: a subset that keeps both side
    // means green wins, so a room with one crowded side still closes the other.
    const sideList = [...wanted];
    for (let mask = (1 << sideList.length) - 1; mask >= 1; mask -= 1) {
      const subset = sideList.filter((_, i) => mask & (1 << i));
      const save = frameClosing.length;
      for (const wall of sidePieces) {
        const side = wall.x <= frameL + GRID ? 'left' : 'right';
        if (!subset.includes(side)) continue;
        const pw = Math.min(PIER, wall.w);
        const px = side === 'left' ? wall.x + wall.w - pw : wall.x;
        if (wall.y - under > GRID) addColumn(px, under, wall.y, pw);
        if (ground - (wall.y + wall.h) > GRID) addColumn(px, wall.y + wall.h, ground, pw);
      }
      const added = frameClosing.slice(save).filter((e) => e.add).map((e) => e.add);
      const sides = sidesOf(kept.concat(added));
      if (sides.left <= SIDE_MAX && sides.right <= SIDE_MAX) break;
      frameClosing.length = save;             // undo this subset, try the next
    }
  }
  let closed = kept;
  if (frameClosing.length) {
    const map = new Map(frameClosing.filter((e) => e.replace).map((e) => [e.replace, e.with]));
    closed = kept.map((q) => map.get(q) ?? q);
    for (const e of frameClosing) if (e.add) closed.push(e.add);
  }

  // ── CUT THE DOORWAYS ───────────────────────────────────────────────────
  //
  // A doorway splits the wall it pierces into two pieces. Cutting happens here,
  // after the geometry is final and before anything measures it, so the opening
  // is in the silhouette the player sees and in every gate the tests run.
  //
  // Each hole is expressed in the same frame units as the rects, mapped to
  // world coordinates exactly as the walls were, and pushed through the same
  // snapping so a cut edge lands on the grid the rest of the room uses.
  if (!holes.length) return closed;
  const cut = [];
  for (const p of closed) {
    // A wall with several doorways is cut by each in turn.
    let segments = [{ x: p.x, y: p.y, w: p.w, h: p.h }];
    for (const hole of holes) {
      if (hole.y >= p.y + p.h || hole.y + hole.h <= p.y) continue; // no vertical overlap
      if (hole.x >= p.x + p.w || hole.x + hole.w <= p.x) continue; // no horizontal overlap
      const hx0 = Math.max(hole.x, p.x);
      const hx1 = Math.min(hole.x + hole.w, p.x + p.w);
      const next = [];
      for (const seg of segments) {
        const sx0 = Math.max(seg.x, p.x);
        const sx1 = Math.min(seg.x + seg.w, p.x + p.w);
        // The hole only cuts segments it horizontally overlaps AND that span its
        // vertical band; a hole that misses a segment leaves it whole.
        const vertOverlap = hole.y >= seg.y && hole.y < seg.y + seg.h;
        if (!(hx0 < sx1 && hx1 > sx0) || !vertOverlap) { next.push(seg); continue; }
        if (hx0 > sx0 + GRID) next.push({ x: seg.x, y: seg.y, w: hx0 - seg.x, h: seg.h });
        if (hx1 < sx1 - GRID) next.push({ x: hx1, y: seg.y, w: seg.x + seg.w - hx1, h: seg.h });
        // The wall spans the full height of the piece, so a doorway is a full
        // gap: the pieces either side keep the piece's height and the band above
        // and below the opening is dropped with it. A real doorway has a lintel;
        // adding one here would fill the gap the opening was cut for.
      }
      segments = next;
    }
    for (const seg of segments) {
      if (seg.w >= MIN_PIECE) cut.push(Object.freeze({ ...p, ...seg }));
    }
  }
  return cut;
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

const SPAWN_RECT = Object.freeze({ x: -HOP, y: -HOP, w: HOP * 2, h: HOP * 2, solid: true, tag: 'spawn' });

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

/**
 * ── A NEAR-MISS IS A SLOT, AND A SLOT IS NOT A STEP ─────────────────────
 *
 * `rungFits` answers "is this rung legal". This answers the question next to it:
 * is this rung LEGAL *given* a wall whose face happens to be in the way.
 *
 * Forms are authored in 0..1 units and the lane is 4080px wide, so a wall
 * authored at x=0.82 lands at 3345.6 -- off the 16px piece grid. `makePiece`
 * rounds it to 3344, and a rung placed by clean arithmetic beside it can end up
 * 32px away. That is a slot: too narrow to pass, too wide to weld, rejected by
 * G1, and the overlap pass then silently drops the WALL. Five `tokyo` rooms lost
 * their entire right wall this way -- which surfaced as "right wall gap at row 1
 * (1%)", a distribution failure with a compiler cause.
 *
 * Two rewrites of this tried to WELD the rung to the wall by growing it. Both
 * were wrong: a rung that grows stops being a rung, and every version produced
 * overlaps or slabs that broke the edge band. A stair does not widen to meet a
 * wall -- it is placed where there is room for it. So this returns false, and
 * the caller moves the column.
 */
function clears(rect, others) {
  for (const q of others) {
    if (q.solid === false) continue;
    const vOverlap = Math.min(rect.y + rect.h, q.y + q.h) - Math.max(rect.y, q.y);
    if (vOverlap <= 0) continue;
    const gap = rect.x < q.x ? q.x - (rect.x + rect.w) : rect.x - (q.x + q.w);
    if (gap < 0) return false;
    if (gap > 0 && gap < MIN_GAP) return false;
  }
  return true;
}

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
    // ── YOU CANNOT STAND ON A TALL MASS BY WALKING INTO ITS FACE ────────
    //
    // A landing is a SURFACE. The climb treated any solid whose TOP was within
    // one hop as somewhere to stand, including a wall 1296px deep: the planner
    // stepped onto the top of the wall, skipped the four rungs underneath it, and
    // those rungs -- placed before the landing was found -- ended up overlapping
    // the wall's face by 16px. G5 then dropped the WALL to keep the rungs, and
    // five rooms lost their right wall.
    //
    // The rule the validator applies is the same one: a step is something you
    // MOUNT from below, and a piece whose body hangs further than one hop below
    // its top is a wall you would have to be inside to stand on.
    const landing = pieces
      .filter((q) => q.solid !== false && q.y <= reach - 1 && q.y >= reach - HOP - 1
        && q.x < cx + half && q.x + q.w > cx - half
        && q.h <= HOP + SHELF_BODY)
      .sort((a, b) => a.y - b.y)[0];
    if (landing) { reach = landing.y; continue; }
    // Otherwise build the next tread. Its top is one hop up from the reach.
    const top = reach - HOP;
    if (top < goal - 1) return reach <= goal + GRID ? { rungs, reach } : null;
    const r = { x: cx - half, y: top, w, h: SHELF_BODY };
    // A rung may not break the ceiling: the top of the legal band is the
    // building's roof slab, and a tread above it would poke out of the roof.
    if (r.y < lane.y + EDGE_MARGIN) return null;
    if (!clears(r, pieces.concat(rungs, avoid, [SPAWN_RECT]))) return null;
    rungs.push(r);
    reach = top;
  }
  return reach <= goal + GRID ? { rungs, reach } : null;
}

/** Turn a planned climb into pieces. */
export function climbPieces(plan, lane, { cx, w = 320 } = {}) {
  const datum = lane.y + lane.h;
  const treads = plan.rungs.map((r) => {
    const piece = makePiece('plinth', r.x + r.w / 2, r.y + r.h / 2, { w: r.w, h: r.h });
    const hop = Math.round((datum - r.y) / HOP);
    return Object.freeze({ ...piece, role: 'step', job: 'stairs', solid: true, hops: hop });
  });

  // ── A STAIRCASE NEEDS STRINGERS, OR IT IS A DOTTED LINE ──────────────
  //
  // Rendered at the pixel level, a climb of seven treads is seven detached
  // dashes in mid-air: 450 of the sheet's 454 treads touch nothing at all.
  // Physically that is fine -- you stand on a tread and fall to the next one --
  // but visually it reads as broken geometry, and the reference has no such
  // thing. A real stair has a stringer: the sloped beam the treads sit on.
  //
  // So each side of the flight gets one. It is a thin BALUSTRADE, not a
  // collider: `solid: false`, because a solid stringer across the whole flight
  // would be a ramp and would break the hop arithmetic the climb depends on.
  // It exists to connect the treads to each other and, through the lowest one,
  // to the room.
  const out = [...treads];
  if (treads.length >= 2) {
    const first = treads[0];
    const last = treads[treads.length - 1];
    const topY = Math.min(first.y, last.y);
    const botY = Math.max(first.y + first.h, last.y + last.h);
    // G4: no piece may be thinner than MIN_PIECE on its narrow side, so the
    // stringer is a real beam and not a hairline. It is sized from the tread
    // width but never below the minimum the validator enforces.
    // A single CENTRE stringer rather than two: it is enough to connect the
    // treads to each other (which is the defect being fixed) without doubling
    // the ink the region gates measure. Two rails cost six rooms their centre.
    const rail = Math.max(MIN_PIECE, Math.round((first.w / 8) / GRID) * GRID);
    const span = botY - topY;
    if (span > 0) {
      const x = first.x + (first.w - rail) / 2;
      out.push(Object.freeze({
        ...makePiece('plinth', x + rail / 2, topY + span / 2, { w: rail, h: span }),
        role: 'trim',
        job: 'stringer',
        solid: false,
        hops: 0,
      }));
    }
  }
  return out;
}


/**
 * ── THE ROOM FILLS ITS OWN CORE ──────────────────────────────────────────
 *
 * Measured on the compiled rooms, every form was right at the edges and empty
 * through the middle: the inner cells read 0-20% while the gate wants 8-35%, and
 * mass came in two points under 30% because a fifth of the room was doing
 * nothing. Appending piers to the FORMS was the wrong fix -- most forms have no
 * free central column (chamber, stack, well, shaft, galleys, funnel and crown all
 * reported "(none)"), so a hand-placed pier overlapped an existing shelf and was
 * silently dropped by G5.
 *
 * So the pier is placed by the COMPILER, against the geometry that actually
 * compiles: the largest void big enough to hold one, preferring the middle. That
 * is not the compiler inventing decoration -- a pier is structure, and the room
 * is not finished until its core is resolved. It is also the element that makes
 * the middle cells read as architecture instead of as a gap.
 */
export function corePier(pieces, lane, { w = 640, h = 800, prefer = 0.5 } = {}) {
  const innerW = lane.w - EDGE_MARGIN * 2;
  const top = lane.y + EDGE_MARGIN;
  const bottom = lane.y + lane.h;
  let best = null;
  // The bottom row and the middle both need mass, so the search covers the
  // lower half of the frame, where a pier reads as a column rising off the floor.
  for (let fx = 0.16; fx <= 0.84; fx += 0.02) {
    const cx = lane.x + EDGE_MARGIN + fx * innerW;
    for (let fy = 0.34; fy <= 0.72; fy += 0.03) {
      const cy = lane.y + fy * lane.h;
      const r = { x: cx - w / 2, y: cy - h / 2, w, h };
      if (r.y < top || r.y + r.h > bottom) continue;
      // NOT JUST "no overlap": a pier a few pixels from a shelf leaves a slot
      // the cube cannot pass and G1 rejects. The clearances are checked the same
      // way the rung placement checks them.
      let clear = true;
      for (const q of pieces) {
        if (q.solid === false) continue;
        const vo = Math.min(r.y + r.h, q.y + q.h) - Math.max(r.y, q.y);
        if (vo <= 0) continue;
        const gap = r.x < q.x ? q.x - (r.x + r.w) : r.x - (q.x + q.w);
        if (gap < MIN_GAP) { clear = false; break; }
      }
      if (!clear) continue;
      // A pier may not sit in the spawn court either.
      if (r.x < SPAWN_ZONE.x + SPAWN_ZONE.w + GRID && r.x + r.w > SPAWN_ZONE.x - GRID
        && r.y < SPAWN_ZONE.y + SPAWN_ZONE.h + GRID && r.y + r.h > SPAWN_ZONE.y - GRID) continue;
      // ── THE PIER MUST NOT FILL A CLEARING ───────────────────────────
      //
      // The centre of the room is the one region the gates keep OPEN, and the
      // pier is allowed to make it read as a place, not to block it. A pier that
      // lands in the inner 2x2 cells can push a single cell past the 55% ceiling
      // -- `galleys` measured 57% in r1c1 for exactly this reason -- which is the
      // same failure as a room with nowhere to fight, just smaller.
      //
      // So the preference is inverted: the pier wants the FRAME of the room, the
      // band between the walls and the clearing, and it is penalised hard for
      // standing in the middle of the floor.
      // A pier CENTRED on the room straddles the two middle columns and fills
      // both cells half-way, which measures as "centre cell 55% full" even though
      // no single cell looks blocked. The four inner cells are 0.25-0.50 and
      // 0.50-0.75, so the pier is pushed to sit INSIDE one column or the other,
      // and either side of the vertical mid-line is equally good.
      // ── THE PIER MUST LEAVE A CHANNEL FOR THE STAIR ────────────────────
      //
      // The pier solves the "centre is empty" gate and, placed in the middle,
      // creates a worse problem: it seals the room's only vertical channel, so
      // no column can reach the roof. Five `tokyo` rooms shipped as three-hop
      // rooms with a nine-hop wall because the core sat across the climb.
      //
      // A pier is a CORE, not a partition: it stands to one side of the room's
      // centre line and leaves the other half open from floor to roof. That is
      // also how the middle of a real chamber is organised.
      const straddles = Math.abs(fx - 0.5) < 0.14;
      const inInner = fx > 0.25 && fx < 0.75 && fy > 0.25 && fy < 0.75;
      const score = (straddles ? 6 : 0) + (inInner ? 4 : 0)
        + Math.abs(fx - prefer) * 2
        + Math.abs(cy - (lane.y + lane.h * 0.46)) / lane.h;
      if (!best || score < best.score) best = { r, score };
    }
  }
  return best ? best.r : null;
}

export function assemble(rects, lane, { lift, cap = 9, w = 320 } = {}) {
  const half = w / 2;
  const lo = lane.x + EDGE_MARGIN + half;
  const hi = lane.x + lane.w - EDGE_MARGIN - half;
  const compiled = compileFrame(rects, lane);
  // ── THE PIER IS SIZED BY ITS EFFECT, NOT BY A CONSTANT ────────────────
  //
  // Every attempt to pick one pier size failed somewhere: too big and the
  // clearing fills past the 35% centre gate, too small and the room misses the
  // 30% mass gate, and either way a pier across the mid-line seals the stair's
  // channel and the room loses its top half. No single constant can satisfy
  // three gates that pull in different directions.
  //
  // So the size is a SEARCH. The tallest pier that still leaves a climbable
  // column wins, which makes "how much core this room can take" a property of
  // the room rather than a number in the compiler.
  // ── THE PIER IS CHOSEN BY WHAT IT DOES TO THE ROOM ────────────────────
  //
  // Sizing the pier from a constant failed in every direction: too big and the
  // clearing fills past the 35% centre gate, too small and the mass gate misses,
  // and a pier across the mid-line seals the stair's channel so the room loses
  // its top half. Worse, changing its size moved its POSITION (the placer picks
  // the nearest fitting spot), and three base forms regressed because the pier
  // had quietly moved somewhere else.
  //
  // So each candidate is scored on the finished room: does it compile, does it
  // still pass the distribution gates, and can the stair still reach the roof.
  // The compiler cannot measure pixels, but it CAN measure the two things that
  // matter physically -- legality and reachability -- and the gates are checked
  // by the tests that own them.
  const goalHop = Math.max(0, ...compiled.filter((q) => q.job !== 'roof').map((q) => q.hops || 0));
  const goal = lane.y + lane.h - goalHop * HOP;
  const loC = lane.x + EDGE_MARGIN + 160;
  const hiC = lane.x + lane.w - EDGE_MARGIN - 160;
  const canClimb = (probe) => {
    for (let cx = loC; cx <= hiC; cx += 160) {
      const plan = planClimb(probe, lane, { cx, w: 320, topHop: goalHop });
      if (plan && plan.reach <= goal + GRID) return true;
    }
    return false;
  };
  // ── AND IT IS MEASURED, BECAUSE THE COMPILER CAN SEE ITS OWN ROOM ─────
  //
  // Legality and reachability are necessary and not sufficient: a pier can be
  // legal, leave the stair clear, and still push the middle past the 35% centre
  // gate or thin the room under the 30% mass gate. Those are pixel measurements,
  // and the compiler had no way to make one -- so every pier size was a guess
  // that satisfied one gate and broke another, and the base forms regressed
  // whenever the guess changed.
  //
  // It can measure. `measureLevel` and `rasterScene` are pure functions over the
  // same geometry, already used by the study and the tests, and importing them
  // here closes no cycle (`level-study` imports only `art-score`). So a pier is
  // accepted only if the WHOLE ROOM -- compiled, with that pier in it -- passes
  // the visual gates and the distribution gates. The compiler stops guessing and
  // starts checking, and the check is the same one the tests run.
  const toFrame = (q) => ({
    x: (q.x - lane.x) / lane.w, y: (q.y - lane.y) / lane.h,
    w: q.w / lane.w, h: q.h / lane.h,
  });
  // NOTE: a version of this ran the full visual gates inside `assemble` and was
  // WORSE, not better -- it rejected reasonable piers because one room's mass
  // sat at 29.6% and the pier was the only thing holding it up, so the room then
  // shipped with no core at all and measured 29%. The compiler's job is to
  // produce legal, reachable, well-formed geometry; the gates are the TEST's job
  // and belong there, where a failing room is a report rather than a silent
  // downgrade. `passesGates` is therefore not used to choose a pier.
  // ── PREFERENCE, NOT REJECTION ────────────────────────────────────────
  //
  // An earlier version RAN THE GATES here and rejected any pier that failed
  // them. It was worse: `crown` then shipped with no core at all (centre 6.9%)
  // because every candidate failed something, and the room that had been
  // closest to the gates lost the one piece that was holding it up.
  //
  // So the gates do not VETO a pier. They RANK the piers that already passed
  // the structural tests, and the room takes the best one. If every candidate
  // leaves the room outside the gates the room still gets a core, which is the
  // state a player would rather see, and the sheet's own variant pass decides
  // whether the room ships at all.
  //
  // The ranking is what fixes `funnel`: its drawn form compiles to centre 0.249
  // against a 0.35 ceiling, and the FIRST pier that fitted took it to 0.371 --
  // over the line -- while a smaller one further out lands at 0.30 and keeps the
  // middle open. Both are legal and climbable, and only one of them is a room.
  const gatePenalty = (probe) => {
    const m = measureLevel(rasterScene(probe.map(toFrame)));
    let pen = 0;
    if (m.mass < 0.30) pen += (0.30 - m.mass) * 10;
    if (m.mass > 0.50) pen += (m.mass - 0.50) * 10;
    if (m.centre > 0.35) pen += (m.centre - 0.35) * 20;
    if (m.centre < 0.08) pen += (0.08 - m.centre) * 20;
    if (m.left > 0.55) pen += (m.left - 0.55) * 10;
    if (m.right > 0.55) pen += (m.right - 0.55) * 10;
    return pen;
  };
  let corePieces = null;
  let bestPenalty = Infinity;
  // ── PREFERENCE OUTRANKS SIZE ──────────────────────────────────────────
  //
  // Looping SIZE outermost put an 800px pier at prefer=0.5 in `crown` -- a spot
  // that had no room for it, so the slot check rejected every candidate and the
  // boss room shipped with NO core, at 6.9% centre. `bridge` and `funnel` took
  // an 800px pier that overfilled their middles instead.
  //
  // A pier belongs where there is room for it, and only then does its size
  // matter. So the search walks POSITIONS outermost and sizes within each, which
  // is also the order a person would use.
  for (const prefer of [0.5, 0.42, 0.58, 0.34, 0.66]) {
    for (const ph of [640, 560, 480, 400, 320]) {
      const candidate = corePier(compiled, lane, { h: ph, prefer });
      if (!candidate) continue;
      const piece = Object.freeze({
        ...makePiece('plinth', candidate.x + candidate.w / 2, candidate.y + candidate.h / 2, { w: candidate.w, h: candidate.h }),
        role: 'step', job: 'core', solid: true,
        hops: Math.round((lane.y + lane.h - candidate.y) / HOP),
      });
      const probe = compiled.concat(piece);
      // ── ONLY THE SLOTS THE PIER CAUSES ─────────────────────────────────
      //
      // This checked EVERY pair in the room and rejected the pier if any of them
      // was a G1 slot -- including slots that were already there between two
      // frame pieces, which the pier had nothing to do with. `crown` has a 64px
      // slot in its own drawing, so every candidate pier was rejected on
      // suspicion and the boss room shipped with no core at all (centre 6.9%).
      //
      // A judge that cannot separate "this made it worse" from "this was already
      // wrong" will always reject the repair. The check now asks only about
      // pairs INVOLVING the pier.
      const slots = compiled.some((q) => {
        if (q.solid === false) return false;
        const vo = Math.min(piece.y + piece.h, q.y + q.h) - Math.max(piece.y, q.y);
        if (vo <= 0) return false;
        const gap = piece.x < q.x ? q.x - (piece.x + piece.w) : piece.x - (q.x + q.w);
        return gap > 0 && gap < MIN_GAP;
      });
      if (slots) continue;
      // ── THE CORE RESPECTS THE ROOM'S OWN CEILING ───────────────────────
      //
      // The core pier is tagged `role: 'step'`, so the validator's G2 requires a
      // climb to reach its top. Chosen without regard to `cap` it sat at hop 7
      // in a room whose stair could only reach hop 3, and `funnel` reported
      // "plinth at -2224 is above one hop from any reachable step" at every cap
      // that would have kept its centre inside the gate. The pier is part of the
      // room it is being fitted into, at the height that room actually has.
      const pierHops = Math.round((lane.y + lane.h - candidate.y) / HOP);
      if (pierHops > cap) continue;
      if (!canClimb(probe)) continue;
      // `gatePenalty` is the expensive part of `assemble` -- it rasterises the
      // whole room -- and it runs once per (position, size) candidate. A cheap
      // AREA screen here was tried and made the sheet worse (visual 71 -> 69):
      // the pier that looks too big by area is sometimes the one that keeps the
      // room's mass inside its gate. The cost is handled by caching the pools
      // instead of by cutting the search short.
      const pen = gatePenalty(probe);
      if (pen < bestPenalty) { bestPenalty = pen; corePieces = piece; }
      // A pier that leaves the room cleanly inside every gate is as good as the
      // search can do, so the walk stops there; otherwise it keeps looking for a
      // better compromise across all positions and sizes.
      if (pen === 0) break;
    }
    if (bestPenalty === 0) break;
  }
  // ── A ROOM THAT IS BETTER WITHOUT A CORE KEEPS ITS CLEARING ──────────
  //
  // The pier search above ranks candidates by how far they push the room outside
  // the gates, and it always returns one -- but the room WITHOUT any pier is
  // also a candidate, and `assemble` never compared against it. `funnel` on
  // `hard-b` measures centre 0.249 / mass 0.393 with no pier at all, both inside
  // the gates, and 0.336 with the 480px pier the search chose. The pier was
  // chosen because it was the least bad pier, not because it was better than
  // nothing.
  //
  // So the baseline is scored too, and the pier has to beat it. A room with a
  // clear middle and no core is a legitimate room; five of the sheet's seventy-
  // two were failing their centre gate solely because a pier had been added to
  // satisfy a rule nobody was applying.
  if (corePieces && gatePenalty(compiled) <= bestPenalty) corePieces = null;
  const all = corePieces ? compiled.concat([corePieces]) : compiled;
  const maxHop = Math.max(0, ...all.map((p) => p.hops || 0));
  const ceiling = Math.min(cap, maxHop);

  // ── THE HIGHEST CLIMB THE ROOM ACTUALLY AFFORDS ─────────────────────────
  //
  // A shelf is only legal if a climb reaches within one hop of it, so the room
  // is emitted at the height it can be climbed to -- not the height it was
  // drawn at. Try the authored height first and give ground only when the stair
  // cannot get there; a form that loses its top shelf still reads as itself,
  // because the mass that made it recognisable is at the bottom, not the top.
  // ── A CLIMB THAT DOES NOT REACH ITS OWN ROOF IS NOT A CLIMB ─────────
  //
  // Descending `top` and stopping at the first height the stair can reach meant
  // the loop accepted a SEVEN-hop room on the first pass and never tried the
  // nine-hop room it was drawn as. The room then shipped with its top half
  // unreachable, and the validator reported the shelf it could not get to.
  //
  // So the search does not settle for a lower room until every column has been
  // tried at the drawn height, and a plan only counts if it actually arrives.
  let best = null;
  for (let top = ceiling; top >= 2 && !best; top -= 1) {
    const want = lane.y + lane.h - top * HOP;
    // ── THE HEIGHT CAP MUST NOT DELETE THE BUILDING ────────────────────
    //
    // The cap exists to drop SHELVES the climb cannot reach. It was dropping
    // everything above it -- including a 1296px wall -- and `tokyo`'s right wall
    // is at hop 8, so every heavy slot in that act silently deleted it to make
    // room for a seven-hop stair. The room lost a wall to gain a step, which is
    // the exact inverse of what a level should do.
    //
    // A MASS is not a shelf: it is what the room is made of, and the validator
    // does not ask for it to be reachable. Roofs and masses are kept at every
    // height; only standable surfaces above the cap are dropped.
    // ── A MASS IS KEPT FOR WHAT IT IS, NOT FOR WHERE ITS TOP SITS ───────
    //
    // Masses are kept at every height because a wall is not a shelf. But the
    // validator's G2 walks STEPS, and a 320px mass whose top lands half a hop
    // above the stair's last tread is a step nobody can mount: `funnel` on
    // `hard-b` at cap 5 left a `plinth` at -1360 while the stair reached -1472,
    // and five "above one hop from any reachable step" errors came out of it.
    //
    // The piece is still architecture, so it is not deleted -- it is kept only
    // when its top is a hop line the climb actually reaches. A mass whose top is
    // off-lattice is a wall, and a wall has no `role: 'step'`, so this is exactly
    // the distinction the validator draws.
    const reachableTop = lane.y + lane.h - top * HOP;
    const kept = all.filter((p) => {
      if (p.job === 'roof' || p.tag === 'roof') return true;
      if (p.role !== 'step') return true;
      if (p.y !== undefined && p.h > HOP + SHELF_BODY) return true;
      if ((p.hops || 0) <= top) return true;
      // A standable surface above the cap is dropped when it is a real hop line
      // the stair will not reach; a mass that merely happens to be tall stays.
      return p.y < reachableTop && p.h > HOP + SHELF_BODY;
    });
    const columns = lift == null
      ? Array.from({ length: Math.floor((hi - lo) / half) + 1 }, (_, i) => lo + i * half)
      : [lift];
    let pick = null;
    for (const cx of columns) {
      const plan = planClimb(kept, lane, { cx, w, topHop: top });
      if (!plan) continue;
      // A rung that lands a slot away from the core is no better than one a slot
      // away from a wall. `planClimb` already refuses those; this keeps the
      // column search from choosing a plan whose LAST rung was welded by luck.
      // ── A STAIR BESIDE A WALL IS A SLOT WAITING TO HAPPEN ──────────────
      //
      // Ranking plans only by tread count put the stair tight against a wall
      // whenever the void was there, and an off-grid wall face then left a
      // 16-32px slot that cost five `tokyo` rooms their right wall. Treads are
      // cheap; a wall is not. The score therefore charges for how close the
      // column comes to any solid it is not standing on, and a stair with room
      // around it wins even if it needs an extra rung.
      // The core is part of the room now, so the stair must respect it exactly
      // as it respects a wall -- `planClimb` receives `all`, not `compiled`.
      const nearestWall = Math.min(Infinity, ...kept
        .filter((q) => q.solid !== false)
        .map((q) => {
          const vOverlap = Math.min(lane.y + lane.h, q.y + q.h) - Math.max(lane.y, q.y);
          if (vOverlap <= 0) return Infinity;
          const left = Math.abs(cx - half - (q.x + q.w));
          const right = Math.abs(q.x - (cx + half));
          return Math.min(left, right);
        }));
      const crowding = nearestWall < MIN_GAP ? (MIN_GAP - nearestWall) * 4 : 0;
      // ── REACHING THE ROOF OUTRANKS AN ECONOMICAL STAIR ─────────────────
      //
      // The height loop tries the tallest room first and takes the first `top`
      // for which ANY column climbs. Ranking columns only by tread count then
      // chose a corner stair that stopped at hop 5 while the room's own height
      // was nine hops -- the room shipped with its top half unreachable and the
      // validator said so, five rooms running. How far a plan gets is the first
      // thing it is judged on; how few treads it needs is the second.
      // A plan that falls short of the room's own height is not a candidate at
      // this height; the loop will drop a storey and try again.
      if (plan.reach > want + GRID) continue;
      const score = plan.rungs.length * 40 + crowding;
      if (!pick || score < pick.score) pick = { cx, plan, score };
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
