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
      const hopsUp = Math.max(0, Math.floor(rawHops + 0.02));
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
      const isRoof = hopsUp > MAX_ROOF_HOP;
      const piece = makePiece(isRoof ? 'roof' : 'plinth', c.x + c.w / 2, top + body / 2, { w: c.w, h: body });
      if (isFloorRect) {
        pieces.push(Object.freeze({ ...piece, role: 'step', job: 'floor', solid: true, hops: 0 }));
        continue;
      }
      // Anything above the climb ceiling is architecture, not a landing.
      pieces.push(isRoof
        ? Object.freeze({ ...piece, job: 'roof', solid: true, hops: hopsUp })
        : Object.freeze({ ...piece, role: 'step', job: 'frame', solid: true, hops: hopsUp }));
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
      const exact = (groundLineY - q.y) / HOP;
      const hops = Math.max(0, Math.round(exact));
      // Only claim a hop line the top is actually ON; a 0..112 ledge is ground,
      // not a shelf one hop up, and saying so is what made the climb float.
      const onLine = Math.abs(exact - hops) <= 0.25;
      return onLine ? { ...q, hops } : { ...q, hops: 0 };
    });

  // G5: solids must not overlap. The frame is authored as a partition; this
  // asserts it rather than trusting the author, and drops the later piece.
  const kept = [];
  for (const p of pieces2) {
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
      const inInner = fx > 0.25 && fx < 0.75 && fy > 0.25 && fy < 0.75;
      const score = (inInner ? 4 : 0)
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
  const core = corePier(compiled, lane);
  const all = core
    ? compiled.concat([Object.freeze({ ...makePiece('plinth', core.x + core.w / 2, core.y + core.h / 2, { w: core.w, h: core.h }), role: 'step', job: 'core', solid: true, hops: Math.round((lane.y + lane.h - core.y) / HOP) })])
    : compiled;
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
    // Roofs are kept at every height: a roof is not part of the climb.
    const kept = all.filter((p) => p.job === 'roof' || (p.hops || 0) <= top);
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
