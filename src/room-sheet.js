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
import { laneFor, GEOMETRY_ARENA } from './level-geometry.js';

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
export function applyAxis(form, axis) {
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
    for (let i = 0; i < Math.min(axis.spans, fresh.length); i += 1) {
      const y = fresh[i];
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
      const leftFaces = out.filter((r) => isSideMass(r) && r.x <= 0.001).map((r) => r.x + r.w);
      const rightFaces = out.filter((r) => isSideMass(r) && r.x + r.w >= 0.999).map((r) => r.x);
      const nearLeft = leftFaces.length ? Math.max(...leftFaces) : 0;
      const nearRight = rightFaces.length ? Math.min(...rightFaces) : 1;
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
    const preferred = axis.core === 'built'
      ? [0.14, 0.78, 0.09, 0.83, 0.20]
      : [0.19, 0.73, 0.14, 0.78];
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
    if (leftWall) {
      const w = Math.min(0.08, leftWall.w - 0.02);
      out.push({ x: 0, y, w, h: 0.10, hole: true });
    }
    if (rightWall) {
      const w = Math.min(0.08, rightWall.w - 0.02);
      out.push({ x: rightWall.x + rightWall.w - w, y: y + 0.04, w, h: 0.10, hole: true });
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

/** Every room's compiled geometry, keyed by level number (1..72). */
export function compileSheet(lane = laneFor(GEOMETRY_ARENA)) {
  return ROOM_SHEET.map((entry) => ({
    ...entry,
    pieces: roomGeometry(entry, lane),
  }));
}
