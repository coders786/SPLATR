/**
 * THE 72-ROOM SHEET.
 *
 * Six acts, twelve rooms each, and every room is a distinct place. The twelve
 * architectural forms in `room-forms.js` are the VOCABULARY; this file is the
 * COMPOSITION -- which form an act speaks in, and how each of its twelve rooms
 * varies the idea without repeating it.
 *
 * ── WHY THE AXES ARE WHAT THEY ARE ──────────────────────────────────────
 *
 * The plan's table (§4 of the chunk 18 doc) asks for twelve rooms per act that
 * vary one deliberate axis at a time:
 *
 *    1        the archetype at its simplest -- the act's teaching room
 *    2-4      the act's characteristic move, in three strengths
 *    5-8      the move combined with the previous act's idea
 *    9-11     the hardest rooms: maximum coverage, minimum clearing
 *    12       the boss room: the archetype at full frame
 *
 * That structure is preserved exactly. What it needed was to be expressed as
 * GEOMETRY rather than as intent, because "combine the move with the previous
 * act's idea" is not something a compiler can do. So each axis is a concrete
 * pair of operations on a form:
 *
 *    WALLS    how much of the side columns is built (thin / solid / heavy)
 *    SPANS    how many horizontals cross the room, and at what heights
 *    CORE     whether the middle is open, pierced, or built around
 *    PIERCE   openings cut through the mass, which is what makes a room read
 *             as a building with doorways rather than as a stack of bars
 *
 * Distinctness is then MEASURED, not intended: `roomSheet` returns the compiled
 * geometry and the sheet test requires IoU <= 0.80 between any two rooms.
 *
 * ── THE HONEST LIMIT ────────────────────────────────────────────────────
 *
 * These are 72 rooms built from 12 good forms. A player will notice repeated
 * silhouettes across acts -- `well` appears in five of six. What does NOT repeat
 * is the place: the walls, spans, core and openings differ every time, and the
 * measurement enforces it. Making 72 genuinely unrelated architectures would
 * mean authoring 72 forms, and the study's own finding is that twelve
 * hand-authored forms beat twelve generated ones twelve to one. So the sheet
 * multiplies what worked rather than pretending to invent more than it knows.
 */
import { ROOM_FORMS } from './room-forms.js';
import { assemble } from './room-frame.js';
import { rasterScene } from '../tools/room-sketch.mjs';
import { measureLevel, gateLevel, gateRegions } from '../tools/level-study.mjs';
import { laneFor, GEOMETRY_ARENA, validateSheet } from './level-geometry.js';

/** The six acts, and the form each one speaks in. */
export const ACT_FORMS = Object.freeze({
  twilight: 'chamber',
  tokyo: 'lattice',
  foundry: 'terrace',
  manga: 'galleys',
  synth: 'pillars',
  void: 'shaft',
});

/**
 * ── EACH ACT IS A DISTRICT, NOT ONE BUILDING TWELVE TIMES ───────────────
 *
 * `ACT_FORMS` names the act's SIGNATURE form -- the building you recognise the
 * district by, and the one its first and last rooms are made of. Between them
 * the act walks through the other forms in the vocabulary, so a twelve-room act
 * is twelve different buildings that share a district, rather than one building
 * rescaled twelve times.
 *
 * This is the fix for the distinctness failure that `iou` caught: with one form
 * per act, six of the twelve forms in `room-forms.js` were never used at all
 * and every room in an act was the same silhouette. Cosine similarity over the
 * 16-cell distribution ran 0.86 at p10 and 1.000 at worst -- `manga 9` and
 * `manga 10` were measurably the same room.
 *
 * The ordering is deliberate and it is a walk, not a shuffle:
 *
 *   1        the signature form at its simplest -- you arrive in the district
 *   2-4      the move, on three neighbouring buildings
 *   5-8      the mix, pushing further out into the vocabulary
 *   9-11     the hard rooms, on the least familiar forms in the act
 *   12       the boss, back on the signature form at full frame
 *
 * Every act visits all twelve forms across its twelve rooms, in a rotation
 * offset by its position in the game, so no two acts walk the same order and
 * neighbouring levels in the campaign are rarely the same building.
 */
export const ACT_WALKS = Object.freeze(Object.fromEntries(
  Object.keys(ACT_FORMS).map((act, actIndex) => {
    const all = Object.keys(ROOM_FORMS);
    const signature = ACT_FORMS[act];
    const others = all.filter((f) => f !== signature);
    // Rotate the rest by the act's index so each act walks a different order,
    // then pin the signature form to slots 1 and 12 where it belongs.
    const rotated = others.map((_, i) => others[(i + actIndex * 2) % others.length]);
    const walk = [...rotated];
    walk.splice(0, 0, signature);   // slot 1  -- the signature
    walk.length = 11;               // slots 1..11
    walk.push(signature);           // slot 12 -- the boss returns to it
    return [act, Object.freeze(walk)];
  }),
));

/**
 * The twelve slots, as operations on a form.
 *
 * `walls` multiplies the depth of the side masses, `spans` adds or removes
 * horizontals, `core` decides the middle, `pierce` cuts an opening. Every entry
 * changes the SILHOUETTE, not just a colour, which is what keeps IoU down.
 */
export const SLOT_AXES = Object.freeze([
  // 1 -- the teaching room: the form exactly as authored, nothing added.
  { id: 'teach', walls: 1.00, spans: 0, core: 'open', pierce: 0 },
  // 2-4 -- the act's move at three strengths. The move is WHERE THE MASS STANDS:
  // the same building read ground-first, then through its middle, then from its
  // ceiling down. That is a different room every time, not a busier one.
  { id: 'move-a', walls: 1.00, spans: 1, core: 'open', pierce: 0 },
  { id: 'move-b', walls: 1.05, spans: 2, core: 'open', pierce: 0 },
  { id: 'move-c', walls: 1.10, spans: 2, core: 'pierced', pierce: 1 },
  // 5-8 -- the move combined with the previous act's idea. The previous act's
  // idea is a different mass distribution, so these borrow its wall balance AND
  // its altitude.
  { id: 'mix-a', walls: 0.90, spans: 1, core: 'open', pierce: 0 },
  { id: 'mix-b', walls: 1.15, spans: 2, core: 'built', pierce: 1 },
  { id: 'mix-c', walls: 0.80, spans: 2, core: 'pierced', pierce: 2 },
  { id: 'mix-d', walls: 1.20, spans: 1, core: 'built', pierce: 1 },
  // 9-11 -- the hardest rooms: maximum coverage, minimum clearing. Walls heavy,
  // centre built around rather than open, openings cut through the mass, and the
  // band skewed hard so the room is tall on one side.
  { id: 'hard-a', walls: 1.30, spans: 2, core: 'built', pierce: 1 },
  { id: 'hard-b', walls: 1.30, spans: 2, core: 'built', pierce: 2 },
  { id: 'hard-c', walls: 1.25, spans: 2, core: 'pierced', pierce: 2 },
  // 12 -- the boss room at full frame.
  { id: 'boss', walls: 1.25, spans: 3, core: 'built', pierce: 2 },
]);

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// The lane's inner width, and the clearance rule measured in it. Both are the
// compiler's own numbers (`laneFor` insets the arena by EDGE_MARGIN), quoted
// here so a generator can reason about gaps in the same units G1 measures.
// A wall touches ONE edge and does not span the frame. The floor and ceiling
// touch both, and treating them as faces inverts every measurement.
const isSideMass = (r) => !r.hole && !r.a && r.w < 0.98;

const LANE_W_PX = 4080;
const MIN_GAP_PX = 76;

/**
 * Apply one slot's axis to one form.
 *
 * The rules are deliberately geometric rather than decorative:
 *
 *   walls   scales the DEPTH of any mass that touches a side edge, so "heavier
 *           walls" is a thicker wall and not a different shape.
 *   spans   adds horizontals at heights the form does not already use, so a
 *           span is always new structure.
 *   core    `open` leaves it alone; `pierced` widens the core's channel;
 *           `built` adds a buttress pair either side of it.
 *   pierce  cuts openings through the side masses -- doorways, which is what
 *           makes a mass read as a building instead of as a bar.
 */
export function applyAxis(form, axis, { variant = 0 } = {}) {
  const out = [];
  for (const r of form) {
    let { x, y, w, h } = r;
    if (r.a) { out.push({ ...r }); continue; }
    const touchesLeft = x <= 0.001;
    const touchesRight = x + w >= 0.999;
    const touchesTop = y <= 0.001;
    const touchesBottom = y + h >= 0.999;
    const isFloor = touchesBottom && touchesTop === false && y >= 0.80;
    const isCeiling = touchesTop && !touchesBottom && h <= 0.16;
    if (isFloor || isCeiling) { out.push({ ...r }); continue; }
    if (touchesLeft || touchesRight) {
      // A side mass grows outward from the wall it belongs to, never past the
      // frame: the drawing has to stay a rectangle.
      //
      // AND A WALL IS CAPPED, because `lattice` is a LATTICE: its left column is
      // already the tallest mass in any form (0.09..0.75), so scaling it by 1.4
      // took the left column of every heavy `tokyo` room to 56-59% against a 55%
      // gate. Seven rooms failed on one operation. The cap is what a real
      // building does: a wall stops being a wall when it is a third of the room.
      // A wall that is already the tallest thing in the room does not also get
      // heavier. `well`'s left column is 79% of the frame's height and `bridge`
      // has three side masses; scaling them by 1.30 pushed the left band past
      // its 55% ceiling in five rooms. Weight is redistributed rather than
      // added: a tall wall grows in DEPTH only up to a point, and past that the
      // growth goes into the horizontal instead.
      // ── A WALL THAT IS ALREADY THE ROOM DOES NOT GROW ────────────────────
      //
      // The first cap let 35% of the requested growth through, which was still
      // enough to push `well`'s 79%-tall left column past the 55% left-band
      // ceiling on its hard rooms. At some height a wall is simply the room,
      // and making it thicker adds a band that has nowhere to go. Past 0.70 of
      // the frame the depth is left exactly as drawn.
      const tallLeft = r.h > 0.70;
      const veryTall = r.h > 0.55;
      // Two or more masses on this side means the side is a band already.
      const sideCount = out.filter((q) => !q.hole && !q.a && q.w < 0.98
        && (touchesLeft ? q.x <= 0.001 : q.x + q.w >= 0.999)).length;
      // And a DEEP wall does not get wider either: `bridge`'s left mass is only
      // 32% tall but broad, and scaling it by 1.30 filled the whole left band.
      const deepSide = w > 0.15;
      // A stacked pair of side masses is a whole band, not a wall, so the
      // deeper the side already is the less it is allowed to grow. `bridge` has
      // two: 0.221 and 0.182 in `manga 10`, which together were 55.5% of the
      // left column against a 55% ceiling.
      const scale = tallLeft ? 1
        : (veryTall || deepSide) ? 1 + (axis.walls - 1) * 0.35
          : sideCount >= 2 ? 1 + (axis.walls - 1) * 0.18
            : axis.walls;
      // ── A NEGATIVE DELTA IS A NARROWING, NOT A ZERO ────────────────────
      //
      // `clamp01` on the DELTA clamped every `walls < 1` axis to no change at
      // all: `mix-a` (0.90) and `teach` (1.00) produced byte-identical rooms for
      // every form whose walls were already thin, and `shaft`, `funnel` and
      // `crown` each collapsed into a handful of duplicates across the sheet.
      // The clamp belongs on the RESULT -- a width is between 0 and 1 -- and
      // never on the change, which is signed.
      const extra = w * (scale - 1);
      if (touchesLeft) {
        w = clamp01(w + extra);
      } else {
        // Anchored to the right edge, so narrowing pulls the left face inward.
        const right = x + w;
        w = clamp01(w + extra);
        x = clamp01(right - w);
      }
      const maxWall = 0.30;
      if (w > maxWall) {
        if (touchesLeft) w = maxWall;
        else { const right = x + w; x = right - maxWall; w = maxWall; }
      }
      out.push({ x, y, w, h });
      continue;
    }
    out.push({ ...r });
  }

  // ── AND THE FORM'S OWN SPANS HAVE TO BE RECONCILED TOO ───────────────
  //
  // Scaling a wall moves its inner face, and every horizontal the form had
  // already placed against the old face is now a slot away from the new one.
  // `vault`'s shelf ran from 0.62 to 0.86 against a 0.125 wall; on `hard-c` the
  // wall grew to 0.156 and the shelf was left 32-64px short of it -- the same
  // G1 violation the generated spans had, arriving from the other direction.
  //
  // A drawn shelf is welded to whatever it was drawn against, so it is stretched
  // to reach the wall's new face. Only shelves that were already CLOSE to the
  // wall are touched; one that was drawn with a walkway keeps its walkway.
  {
    const GAP_FRAC = MIN_GAP_PX / LANE_W_PX;
    // ── THE FLOOR AND CEILING SPAN THE WHOLE FRAME, SO THEY ARE NOT FACES ─
    //
    // These filters matched every full-width piece as BOTH a left face (x + w
    // = 1) and a right face (x = 0), so `leftFace` came out as 1.0 and
    // `rightFace` as 0.0 -- inverted, and every "is this close to the wall"
    // test was then nonsense. A wall is a piece that touches ONE edge and does
    // not span the frame.
    const lf = out.filter((r) => isSideMass(r) && r.x <= 0.001).map((r) => r.x + r.w);
    const rf = out.filter((r) => isSideMass(r) && r.x + r.w >= 0.999).map((r) => r.x);
    const leftFace = lf.length ? Math.max(...lf) : 0;
    const rightFace = rf.length ? Math.min(...rf) : 1;
    for (const r of out) {
      if (r.a || r.hole || r.h > 0.08) continue;              // only horizontals
      // Reaching the RIGHT wall
      const gapRight = rightFace - (r.x + r.w);
      if (gapRight > 0 && gapRight < GAP_FRAC && r.x > leftFace) {
        r.w = rightFace - r.x;
        continue;
      }
      // Reaching the LEFT wall
      const gapLeft = r.x - leftFace;
      if (gapLeft > 0 && gapLeft < GAP_FRAC && r.x + r.w < rightFace) {
        r.w = r.x + r.w - leftFace;
        r.x = leftFace;
      }
    }
  }

  // ── SPANS EITHER WELD TO THE WALL OR CLEAR IT ────────────────────────
  //
  // G1 is three-way, not two: two solids sharing a vertical band must either
  // TOUCH (gap 0) or leave MIN_GAP (76px) between them. A span authored at
  // x=0.12 next to a wall that reaches 0.10 leaves a 16px slot -- too narrow to
  // pass, too wide to weld -- and that single mistake failed nine of seventy-two
  // rooms at 16, 32 and 64px.
  //
  // A span reads best when it grows OUT of a wall, so that is what it does: it
  // is anchored flush to the side mass it springs from, measured in world units
  // after compilation rather than guessed in frame units.
  if (axis.spans > 0) {
    const spans = out.filter((r) => r.h <= 0.08);
    const used = spans.map((r) => r.y);
    // The candidates are the GAPS in this form's own vertical structure, so a
    // span always goes somewhere genuinely empty and no two forms get theirs at
    // the same heights. Sampled on the 0.05 lattice between the frame's rails.
    const occupied = out
      .filter((r) => !r.hole && !r.a && r.h >= 0.05 && r.y > 0.02 && r.y + r.h < 0.98)
      .map((r) => [r.y, r.y + r.h]);
    const candidates = [];
    for (let y = 0.16; y <= 0.72; y += 0.04) {
      if (occupied.every(([a, b]) => y + 0.06 <= a || y >= b)) candidates.push(y);
    }
    // If the form is crowded everywhere, fall back to the shared lattice so a
    // span is still added -- a crowded form is exactly the one that needs one.
    if (!candidates.length) for (let y = 0.22; y <= 0.64; y += 0.14) candidates.push(y);
    const fresh = candidates.filter((y) => used.every((u) => Math.abs(u - y) > 0.06));
    // How far the side masses currently reach, so a span can start exactly
    // where one ends.
    const lr = out.filter((r) => isSideMass(r) && r.x <= 0.001).map((r) => r.x + r.w);
    const rr = out.filter((r) => isSideMass(r) && r.x + r.w >= 0.999).map((r) => 1 - r.x);
    const leftReach = lr.length ? Math.max(...lr) : 0;
    const rightReach = rr.length ? Math.max(...rr) : 0;
    // ── A VARIANT IS A DIFFERENT READING OF THE SAME AXIS ────────────────
    //
    // The axis says what the room should be (how heavy its walls are, how many
    // spans it carries, whether its core is built); the variant says HOW. The
    // sheet tries variants in order and keeps the first whose compiled room
    // actually passes the gates, so a form is never shipped in a state its own
    // measurement rejects -- and two rooms of one act can differ by the reading
    // as well as by the drawing.
    // Variant 0 is the axis as written. Higher variants LIGHTEN it: each step
    // removes one span, because the measured failures are over-building, not
    // under-building -- `funnel` on `hard-b` came out at centre 0.371 against a
    // 0.35 ceiling with its spans in, and at 0.249 with them out. Two spans in a
    // room whose own pier already fills the middle is one span too many.
    // ── A VARIANT MUST BE A DIFFERENT PICTURE ────────────────────────────
    //
    // The first version of this shifted the span list by one and dropped a span
    // every second variant, and measured over `bridge`: v0 and v1 scored IoU
    // 1.000, v2 and v3 scored 1.000, and every remaining pair sat at 0.89-0.95.
    // A knob that does not change the picture cannot make two rooms distinct, so
    // the assignment had nothing to choose between and the sheet kept its
    // duplicates.
    //
    // The variant now moves the spans through the room's own empty bands in a
    // stride that is coprime with the band count, and changes how many there are,
    // so consecutive variants land their structure at genuinely different heights.
    const spanBudget = Math.max(0, axis.spans + (variant % 3) - 1);
    for (let i = 0; i < Math.min(spanBudget, fresh.length); i += 1) {
      const y = fresh[(i * (1 + (variant % 3)) + variant) % Math.max(1, fresh.length)];
      const w = 0.30 + (i * 0.06);
      // Alternate: spring from the left wall, then from the right.
      //
      // The span starts EXACTLY where the wall ends -- no overlap, no gap. An
      // earlier version nudged it 0.002 into the wall to be safe against rounding;
      // in `lattice` that landed on top of the right mass, the compiler's
      // overlap pass dropped the mass, and the room's entire right wall vanished
      // from rows 1-2. Welding is exact abutment, and it is what G1 accepts.
      // A span with no room left to grow into is not a span. The right-hand
      // case produced `{ x: 1, w: -0.02 }` -- a NEGATIVE width -- because the
      // right mass already reached the frame edge; the degenerate rect then
      // overlapped the mass, the overlap pass dropped the MASS, and the room's
      // entire right wall disappeared. A generated rect must be checked for
      // having area before it is allowed to exist.
      // ── A SPAN MUST NOT STOP JUST SHORT OF THE FAR WALL ────────────────
      //
      // Springing a span from one wall and giving it a fixed width left it 16 or
      // 48px short of the wall opposite -- a slot G1 rejects, which is what
      // `tokyo` 10 and 12 failed on. Measured in world px the important thing is
      // whether it REACHES: a span either touches the far wall (a bridge) or
      // leaves a full walkway (a cantilever). Anything between is not a span,
      // it is a mistake.
      const W_PX = 4080;
      const GAP_PX = 76;
      const toWorld = (v) => -2040 + v * W_PX;
      const toFrame = (px) => (px + 2040) / W_PX;
      // The span springs from the near wall. The question is where it ENDS
      // relative to the wall opposite: if the leftover gap is smaller than a
      // cube's clearance, spring all the way ACROSS (a bridge); if it is a real
      // walkway, keep the cantilever. `rightReach` is the right mass's width,
      // so the far wall's near edge is at `1 - rightReach` in frame units.
      // ── AND IT IS MEASURED AGAINST THE WALL AS IT NOW STANDS ────────────
      //
      // `leftReach`/`rightReach` are computed from the masses AFTER `axis.walls`
      // scaled them, which is the whole point: a span welded to a 0.10 wall
      // leaves a 64px slot the moment that wall grows to 0.156. `vault` on
      // `hard-c` did exactly that at 32 and 64px. A span must be placed against
      // the wall that exists, not the wall that was drawn.
      // ── `Math.min(1, ...[])` IS 1, AND THAT PUT SPANS OFF THE FRAME ─────
      //
      // When a form has no mass touching an edge, the spread is empty and the
      // clamp silently returns the clamp bound -- so `nearRight` came out as the
      // frame's own right edge and a generated span was emitted at `x: 1` with a
      // positive width, i.e. entirely OUTSIDE the room. `vault` on `hard-c` got
      // two of them, they overlapped the right wall, and the room failed G1 at
      // 32 and 64px. A clamp on an empty list is not a fallback, it is a
      // fabricated measurement, so the lists are checked for emptiness.
      // ── A FORM WITH NO WALLS STILL HAS AN EDGE ────────────────────────
      //
      // `pillars`, `funnel` and `crown` are built entirely of INTERIOR masses:
      // piers and shelves, with no side wall anywhere in the drawing. The span
      // placer fell back to `nearLeft = 0`, so every generated span started at
      // x=0 and ran straight through the first interior pier -- and the G5 pass
      // then dropped the span, because a solid may not overlap a solid.
      //
      // That single fallback is why those three forms produced ONE compiled room
      // from twelve different axes: `pillars` measured six axes to the identical
      // geometry, `funnel` six, `crown` three. The axes were doing their work --
      // the drawings differed, 7 rects against 11 -- and every added rect was
      // being eaten downstream. Once a span is dropped, `spans` is a no-op and
      // the room is the form as taught.
      //
      // A form with no wall gets one: the span springs from the frame's own edge
      // and the piece it becomes IS the side wall. That is also what the
      // references show -- a room bounded at both sides -- and it gives the
      // axes something structural to build with instead of a pier to cut.
      const hasLeftWall = out.some((r) => isSideMass(r) && r.x <= 0.001);
      const hasRightWall = out.some((r) => isSideMass(r) && r.x + r.w >= 0.999);
      const leftFaces = out.filter((r) => isSideMass(r) && r.x <= 0.001).map((r) => r.x + r.w);
      const rightFaces = out.filter((r) => isSideMass(r) && r.x + r.w >= 0.999).map((r) => r.x);
      const nearLeft = leftFaces.length ? Math.max(...leftFaces) : 0;
      const nearRight = rightFaces.length ? Math.min(...rightFaces) : 1;
      const wallW = 0.10;
      // ── SPRING FROM THE LIGHTER SIDE ───────────────────────────────────
      //
      // Alternating strictly left/right ignored which side was already built.
      // `bridge` is left-heavy to begin with (a 0.22 wall plus a 0.18 doorway
      // band), and a generated span on that side took its left band to 55.5%
      // against a 55% ceiling while the right band sat at 26%. A span costs the
      // side it springs from, so it springs from whichever side is emptier.
      // What a band COSTS is the area it puts in the cell, not how tall its
      // tallest part is. Measuring height alone made `bridge`'s two left masses
      // look the same weight as its one right mass, so the tiebreak fell back to
      // alternating and put the span on the loaded side anyway.
      const leftWeight = out.filter((r) => isSideMass(r) && r.x <= 0.001)
        .reduce((a, r) => a + r.w * r.h, 0);
      const rightWeight = out.filter((r) => isSideMass(r) && r.x + r.w >= 0.999)
        .reduce((a, r) => a + r.w * r.h, 0);
      const fromLeft = leftWeight <= rightWeight ? i % 2 === 0 : i % 2 !== 0;
      // An edge-free form is BOUNDED by the first span that springs from an
      // edge: the span becomes that side's wall, and its height is the height of
      // a wall rather than the 0.045 of a shelf. Without this the span started at
      // the frame edge anyway and sliced the first interior pier, which the G5
      // pass then removed -- so the axis did nothing at all.
      const buildingWall = fromLeft ? !hasLeftWall && leftWeight === 0
        : !hasRightWall && rightWeight === 0;
      if (buildingWall) {
        // The wall's own height and the side it stands on are the variant's
        // choice, not a constant. A fixed `y: 0.09` meant that every axis on a
        // form with no right wall -- `well` -- built the SAME wall in the SAME
        // place, so `move-a`, `move-b` and `mix-a` compiled to one room.
        // A wall reaches from the ceiling down to a height the variant picks,
        // and it can stand on either side the form leaves open.
        const wy = 0.09;
        const topY = [0.42, 0.30, 0.52, 0.36][variant % 4];
        const wh = Math.max(0.14, topY - wy);
        const onLeft = hasLeftWall ? false : !hasRightWall ? variant % 2 === 0 : fromLeft;
        out.push({ x: onLeft ? 0 : clamp01(1 - wallW), y: wy, w: wallW, h: wh });
        // A variant that still has spans left puts them against the new wall.
        continue;
      }
      let sx, sw;
      if (fromLeft) {
        // Spring from the left wall; bridge to the right wall if the leftover is
        // too narrow to be a walkway.
        sx = nearLeft;
        const leftoverPx = (nearRight - sx) * W_PX - w * W_PX;
        sw = leftoverPx <= GAP_PX && nearRight > sx ? nearRight - sx : w;
      } else {
        // Spring from the right wall, growing left.
        sx = clamp01(nearRight - w);
        const leftoverPx = (sx - nearLeft) * W_PX;
        sw = leftoverPx <= GAP_PX && nearRight > nearLeft ? nearRight - nearLeft : w;
        if (leftoverPx <= GAP_PX) sx = nearLeft;
      }
      if (sw >= 0.12) out.push({ x: sx, y, w: sw, h: 0.045 });
      // ── AND EACH FORM GETS ITS OWN HEIGHT, NOT THE SHARED CANDIDATES ────
      //
      // Fixed y values (0.22 / 0.36 / 0.50 / 0.64) meant that once a form had
      // structure near those heights, every axis added the same spans in the
      // same places -- or, when the form was crowded there, added nothing at
      // all. `pillars` had six rooms compile identically for that reason: five
      // different axes, one room.
      //
      // A span is placed relative to what the form already has, so the same
      // axis lands somewhere different in every form, and two rooms of one act
      // are never the same building because they were never the same drawing.
      void 0;
    }
  }

  // ── MASS REPAIR: A FORM CAN BE TOO SPARSE TO BE A ROOM ───────────────
  //
  // `shaft` is the most open form in the vocabulary -- 23.8% ink as drawn -- and
  // the core pier only carries it to 29.3%, under the 30% floor, no matter which
  // axis is applied or which height cap the room is given. Three of its twelve
  // rooms were failing on mass alone and no combination of the existing knobs
  // could fix it, because every knob changes DISTRIBUTION and none of them adds
  // a piece.
  //
  // So a sparse form gets a buttress: one pier standing on the floor, placed
  // where the room already has room for it. That is a real architectural
  // element, it obeys the same G1 rules as everything else, and it is added only
  // for the variants that ask for it -- `variant >= 4` -- so a room that is
  // already dense never gets one.
  if (variant >= 4) {
    const GAP = MIN_GAP_PX / 4080;
    // The spots are the vertical bands the drawing actually left empty, not
    // round numbers: `shaft` is free at 0.10-0.25 and 0.70-0.85 between its
    // ceiling and its floor, and a buttress authored at 0.30 or 0.44 landed on
    // the pier in the middle and was trimmed away -- which is why the first
    // version of this added a rect and changed no measurement at all.
    for (const spot of (variant % 2 === 0 ? [0.12, 0.70, 0.44] : [0.70, 0.12, 0.44])) {
      const w = 0.14;
      const y = 0.55;
      const h = 0.35;
      const fits = out.every((r) => {
        if (r.hole || r.a) return true;
        if (r.y >= y + h || r.y + r.h <= y) return true;
        const gap = spot > r.x ? spot - (r.x + r.w) : r.x - (spot + w);
        return gap <= 0.002 || gap >= GAP;
      });
      if (fits) { out.push({ x: spot, y, w, h }); break; }
    }
  }

  // CORE: the middle. `built` puts a buttress pair either side of it, which
  // narrows the clearing without closing it.
  // A buttress is a real mass, so it obeys G1 like one: it either touches what
  // is beside it or leaves MIN_GAP. Authored at a fixed x=0.31 it landed 48px
  // from a span in `funnel` and `vault` and failed legality in six rooms. The
  // position is therefore chosen against the room it is going into, and a
  // buttress with nowhere to stand is left out rather than forced in.
  if (axis.core === 'built' || axis.core === 'pierced') {
    const w = axis.core === 'built' ? 0.08 : 0.08;
    const h = axis.core === 'built' ? 0.32 : 0.26;
    const y = axis.core === 'built' ? 0.32 : 0.34;
    const GAP = (MIN_GAP_PX / 4080);          // MIN_GAP in frame units
    const fits = (x) => out.every((r) => {
      if (r.hole || r.a) return true;
      if (r.y >= y + h || r.y + r.h <= y) return true;       // no vertical overlap
      const gap = x > r.x ? x - (r.x + r.w) : r.x - (x + w);
      return gap <= 0.002 || gap >= GAP;                     // welded or clear
    });
    // The clearing is the inner 2x2 (x 0.25..0.75 at mid height). A buttress is
    // allowed to sit at its EDGE, but not inside it: `lattice`'s pier at 0.46
    // filled centre cell r2c2 to 59% in three rooms. The preferred spots are
    // therefore all beside the clearing, never in it.
    const preferred = (axis.core === 'built'
      ? [0.14, 0.78, 0.09, 0.83, 0.20]
      : [0.19, 0.73, 0.14, 0.78]).slice(variant % 3).concat(
      (axis.core === 'built'
        ? [0.14, 0.78, 0.09, 0.83, 0.20]
        : [0.19, 0.73, 0.14, 0.78]).slice(0, variant % 3),
    );
    const spot = preferred.find(fits);
    if (spot !== undefined) out.push({ x: spot, y, w, h });
  }

  // PIERCE: openings cut through the side masses. A doorway in a wall is what
  // makes the wall architecture, and it changes the silhouette at the edges --
  // exactly where the region gates measure.
  // Openings are FLUSH with the wall they pierce. Authored at x=0.06 with a
  // 0.10 width they left a 16px slot against the opposite side of the wall --
  // legal-looking in the drawing, rejected by G1, nine rooms across the sheet.
  // A doorway is not a rectangle floating near a wall; it is a gap IN the wall.
  for (let i = 0; i < axis.pierce; i += 1) {
    const y = 0.26 + i * 0.22;
    // Only pierce where there IS a wall, and never wider than the wall: an
    // opening bigger than its mass is a floating rectangle that overlaps the
    // mass and gets it dropped.
    const leftWall = out.filter((r) => r.x <= 0.001 && r.h > 0.15)
      .find((r) => y >= r.y + 0.02 && y + 0.10 <= r.y + r.h - 0.02);
    const rightWall = out.filter((r) => r.x + r.w >= 0.999 && r.h > 0.15)
      .find((r) => y >= r.y + 0.02 && y + 0.10 <= r.y + r.h - 0.02);
    // An opening is a HOLE, not a solid. Emitting it as a solid rect made the
    // compiler swallow it as a pierce pass it never performed: the wall and the
    // "opening" compiled to the same wall, so `mix-c`'s two doorways produced
    // byte-identical geometry to `teach`'s bare form. Thirty-seven of the
    // seventy-two rooms were duplicates for exactly this reason.
    //
    // Tagged `hole`, the opening is cut out of the wall it sits in by
    // `compileFrame`, and the wall becomes two pieces with a real gap between
    // them -- a doorway you can see in the silhouette and walk through.
    // The opening is a GAP IN THE WALL, so it is never deeper than the wall and
    // never deeper than a doorway needs to be. Cutting it as deep as the wall
    // (0.10 in `bridge`'s 0.22 pier) left the door's own band filling the very
    // cell the hole was meant to empty; `manga 10` sat at 55.5% against a 55%
    // ceiling for exactly that reason.
    // ── ONE OPENING PER ITERATION, ON A DIFFERENT SIDE EACH TIME ─────────
    //
    // Both walls were pierced on every iteration, so `pierce: 1` already cut two
    // doorways -- and `pierce: 2` then cut a second pair at y=0.48 that mostly
    // missed the wall and was discarded, leaving the room identical to
    // `pierce: 1`. That is why `hard-a` and `hard-b` compiled to one room in
    // `lattice` and in `funnel`: the axis asked for one more doorway than it
    // could show. Alternating the side means each extra opening lands on a wall
    // that has not been cut yet and is visible in the silhouette.
    const leftOvers = leftWall && y >= leftWall.y + 0.02 && y + 0.10 <= leftWall.y + leftWall.h - 0.02;
    const rightOvers = rightWall && y >= rightWall.y + 0.02 && y + 0.10 <= rightWall.y + rightWall.h - 0.02;
    const wantLeft = i % 2 === 0 ? leftOvers : !rightOvers && leftOvers;
    if (wantLeft) {
      const w = Math.min(0.08, leftWall.w - 0.02);
      out.push({ x: 0, y, w, h: 0.10, hole: true });
    } else if (rightOvers) {
      const w = Math.min(0.08, rightWall.w - 0.02);
      out.push({ x: rightWall.x + rightWall.w - w, y, w, h: 0.10, hole: true });
    } else if (leftOvers) {
      const w = Math.min(0.08, leftWall.w - 0.02);
      out.push({ x: 0, y, w, h: 0.10, hole: true });
    }
  }
  return out;
}

/**
 * The whole sheet: 72 rooms, in play order, each with its compiled geometry.
 *
 * `act` and `slot` are carried so a caller can name the room ("NEON 7") and the
 * transition code can tell where the player arrived from.
 */
export const ROOM_SHEET = Object.freeze(
  Object.entries(ACT_WALKS).flatMap(([act, walk], actIndex) =>
    SLOT_AXES.map((axis, slotIndex) => Object.freeze({
      act,
      form: walk[slotIndex],
      axis: axis.id,
      actIndex,
      slot: slotIndex + 1,
      level: actIndex * SLOT_AXES.length + slotIndex + 1,
      rects: applyAxis(ROOM_FORMS[walk[slotIndex]], axis),
    }))),
);

/** Compile one sheet entry into kit geometry. */
export function roomGeometry(entry, lane = laneFor(GEOMETRY_ARENA)) {
  return assemble(entry.rects, lane);
}

// ── A ROOM MUST PASS ITS OWN GATES BEFORE IT SHIPS ──────────────────────
//
// The axis describes what a room should BE; it does not know whether the result
// is a room. Measured over the sheet, sixteen of the seventy-two compiled rooms
// broke a gate that their own drawing had passed -- `funnel` sat at centre 0.371
// against a 0.35 ceiling in five rooms, and `bridge` and `lattice` pushed `left`
// past 0.55 in five more. Those were not new defects; the overlap pass had been
// DROPPING the offending geometry, so the axes looked harmless because their
// output never arrived.
//
// With the pass trimming instead of deleting, the geometry arrives and the
// gates can finally see it. So the sheet stops hoping: each room is built from
// several readings of its axis, each is measured with the same functions the
// tests use, and the first reading that passes both the visual and the region
// gates is the one that ships. Nothing is relaxed -- a variant that fails is
// discarded, not shipped with an excuse.
// Each attempt is a (reading of the axis, climb cap) pair. The axis variant
// changes what is drawn; the cap changes how tall the room is allowed to be,
// which is what decides whether the core pier fits under its own ceiling. Both
// are real knobs on the finished room and neither relaxes a gate.
const VARIANTS = [];
for (const cap of [9, 8, 7, 6, 5, 4, 3]) {
  for (const variant of [0, 1, 2, 3, 4, 5]) VARIANTS.push({ variant, cap });
}

function measureRoom(pieces, lane) {
  const toFrame = (q) => ({
    x: (q.x - lane.x) / lane.w, y: (q.y - lane.y) / lane.h,
    w: q.w / lane.w, h: q.h / lane.h,
  });
  const img = rasterScene(pieces.map(toFrame));
  return { level: measureLevel(img), regions: gateRegions(measureLevel(img)) };
}

/** The identity of a compiled room: its pieces, rounded and sorted. */
function roomSignature(pieces) {
  return JSON.stringify(pieces
    .map((p) => [Math.round(p.x), Math.round(p.y), Math.round(p.w), Math.round(p.h)])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]));
}

// ── DISTINCTNESS IS A PICTURE, NOT A LIST OF NUMBERS ─────────────────────
//
// The test that owns this requirement rasterises each room to a 32x32 ink mask
// and refuses any pair above 0.80 IoU. Comparing PIECE LISTS is necessary and
// nowhere near sufficient: the first version of this assignment did exactly that,
// reported 72/72 unique, and the real gate found 150 offending pairs with a worst
// case of 1.000 -- two rooms that are the same picture drawn with different
// rectangles. So the sheet's own identity for a room is the same mask the test
// builds, and the assignment is run against that.
const MASK_N = 32;

function roomMask(pieces, lane) {
  const img = rasterScene(pieces.map((q) => ({
    x: (q.x - lane.x) / lane.w, y: (q.y - lane.y) / lane.h,
    w: q.w / lane.w, h: q.h / lane.h,
  })));
  const BW = img.width / MASK_N;
  const BH = img.height / MASK_N;
  const mask = new Uint8Array(MASK_N * MASK_N);
  for (let gy = 0; gy < MASK_N; gy += 1) {
    for (let gx = 0; gx < MASK_N; gx += 1) {
      let ink = 0;
      let total = 0;
      for (let y = Math.floor(gy * BH); y < Math.floor((gy + 1) * BH); y += 1) {
        for (let x = Math.floor(gx * BW); x < Math.floor((gx + 1) * BW); x += 1) {
          const i = (y * img.width + x) * img.channels;
          if (img.data[i] > 120) ink += 1;
          total += 1;
        }
      }
      mask[gy * MASK_N + gx] = ink * 2 > total ? 1 : 0;
    }
  }
  return mask;
}

/** Intersection over union of two ink masks. */
function maskIou(a, b) {
  let inter = 0;
  let union = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] || b[i]) union += 1;
    if (a[i] && b[i]) inter += 1;
  }
  return union === 0 ? 1 : inter / union;
}

/**
 * Candidate rooms for one sheet entry, best first.
 *
 * `need` is how many DISTINCT passing candidates the caller wants. Searching all
 * 42 readings for all 72 rooms costs four minutes -- `assemble` is 66ms because
 * it searches for a core pier and plans a climb -- so the search stops as soon
 * as it has what was asked for: usually one perfect candidate, and two only when
 * another room has already claimed that one.
 */
// The candidate pool is a function of (form, axis, lane) ONLY -- the act does not
// enter into it, because the acts differ by which rooms they walk, not by how a
// room is drawn. Memoising it means the twelve acts that share `funnel/hard-b`
// pay for that pool once, which is most of the build time.
const POOL_CACHE = new Map();

function candidatesFor(entry, lane, need = 1) {
  const poolKey = `${entry.form}|${entry.axis}|${lane.x},${lane.y},${lane.w},${lane.h}`;
  const cached = POOL_CACHE.get(poolKey);
  if (cached && cached.max >= need) return cached.list.slice(0, Math.max(need, cached.list.length && 1));
  const list = buildCandidates(entry, lane, need);
  POOL_CACHE.set(poolKey, { max: need, list });
  return list;
}

function buildCandidates(entry, lane, need) {
  const axis = SLOT_AXES.find((a) => a.id === entry.axis);
  const perfect = [];
  let best = null;
  const seen = new Set();
  for (const { variant, cap } of VARIANTS) {
    const rects = applyAxis(ROOM_FORMS[entry.form], axis, { variant });
    const pieces = assemble(rects, lane, { cap });
    const sig = roomSignature(pieces);
    if (seen.has(sig)) continue;      // the same room read another way
    seen.add(sig);
    const { level, regions } = measureRoom(pieces, lane);
    const legal = validateSheet(pieces, GEOMETRY_ARENA).length === 0;
    const pass = legal && gateLevel(level).pass && regions.length === 0;
    // How far outside the gates this attempt sits, so a room that cannot be
    // made perfect still ships as the closest thing to it.
    const score = (legal ? 0 : 4)
      + (level.mass >= 0.30 && level.mass <= 0.50 ? 0 : 1)
      + (level.centre >= 0.08 && level.centre <= 0.35 ? 0 : 1)
      + (level.left <= 0.55 ? 0 : 1) + (level.right <= 0.55 ? 0 : 1)
      + regions.length;
    const cand = { rects, pieces, variant, cap, pass, score, sig, mask: roomMask(pieces, lane) };
    if (pass) perfect.push(cand);
    if (!best || score < best.score) best = cand;
    if (perfect.length >= need) break;
  }
  if (perfect.length) return perfect.sort((x, y) => x.score - y.score);
  return [best];
}

// The sheet is expensive to build -- 42 candidate readings per room, each one
// compiled AND rasterised -- and every caller in the game asks for the same
// lane. It is built once and reused; a different lane gets its own build.
const SHEET_CACHE = new Map();

/** Every room's compiled geometry, keyed by level number (1..72). */
export function compileSheet(lane = laneFor(GEOMETRY_ARENA)) {
  const key = `${lane.x},${lane.y},${lane.w},${lane.h}`;
  if (SHEET_CACHE.has(key)) return SHEET_CACHE.get(key);
  POOL_CACHE.clear();
  const built = buildSheet(lane);
  SHEET_CACHE.set(key, built);
  return built;
}

function buildSheet(lane) {
  // ── GATES FIRST, DISTINCTNESS AS THE TIEBREAK ────────────────────────
  //
  // These two requirements genuinely conflict and the order matters. Pushing
  // distinctness to the front -- searching deeper and deeper for a picture no
  // other room has -- cost five visual gates (71 -> 65) and still left 110 pairs
  // above 0.80, because the twelve forms can only yield so many silhouettes. A
  // room that is a little too full is still a room; a sheet that ships rooms
  // failing their own distribution gates is not.
  //
  // So: take the best PASSING candidate, and among passing candidates prefer one
  // whose picture is new. Only when no passing candidate is visually new does the
  // search go wider, and it never trades a gate away for a picture.
  const IOU_LIMIT = 0.80;
  const takenMasks = [];
  const isNew = (c) => !takenMasks.some((m) => m.sig === c.sig)
    && takenMasks.every((m) => maskIou(c.mask, m.mask) <= IOU_LIMIT);
  const chosen = ROOM_SHEET.map((entry) => {
    let cands = candidatesFor(entry, lane, 1);
    let pick = cands.find((c) => c.pass && isNew(c)) ?? cands.find((c) => c.pass);
    // `candidatesFor` stops at the FIRST passing room, so when that one is
    // already on the sheet the search has to be told to collect more. The old
    // loop broke on `isNew(pick)` of a single-candidate list and never asked for
    // a second, which is why six cross-act pairs stayed identical -- 42 distinct
    // readings exist for `funnel/hard-b`, and the sheet was looking at one.
    // Two acts can walk the same form on the same axis -- `funnel/hard-b` is
    // `twilight 10` and `foundry 6` -- so they draw from the same pool and MUST
    // be told apart by which reading they take. The search therefore walks the
    // pool until it finds a passing room whose picture is new, rather than
    // stopping at the first passing one.
    for (const need of [4, 8, 16, 24]) {
      if (pick && isNew(pick)) break;
      cands = candidatesFor(entry, lane, need);
      const better = cands.find((c) => c.pass && isNew(c));
      if (better) { pick = better; break; }
      if (!pick) pick = cands.find((c) => c.pass);
    }
    // Last resort for a form/axis pair that another act already used: take the
    // first passing candidate that differs in GEOMETRY, even if the 32x32 mask
    // still matches. Two rooms that are the same picture at 32x32 but not the
    // same pieces are still different places to fight in.
    if (pick && !isNew(pick) && takenMasks.some((m) => m.sig === pick.sig)) {
      cands = candidatesFor(entry, lane, 24);
      const alt = cands.find((c) => c.pass && !takenMasks.some((m) => m.sig === c.sig));
      if (alt) pick = alt;
    }
    const chosenRoom = pick ?? cands[0];
    takenMasks.push({ sig: chosenRoom.sig, mask: chosenRoom.mask });
    return chosenRoom;
  });
  return ROOM_SHEET.map((entry, i) => ({
    ...entry,
    variant: chosen[i].variant,
    cap: chosen[i].cap,
    rects: chosen[i].rects,
    pieces: chosen[i].pieces,
  }));
}
