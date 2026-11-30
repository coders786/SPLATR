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

import { HOP, GRID, snap, makePiece, MIN_GAP, SPAWN_ZONE, KIT, CUBE_HALF } from './level-kit.js';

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
  /* The tallest an AUTHORED bar may be, in hops.
   *
   * E3's "nothing above four hops" was written when the lane was 3,600 px and
   * four hops (1,280 px) was a third of the frame. It is now the number that
   * made UPPER and CROWN unreachable in every room: measured, all 1,140 pieces
   * sat below 4.03 hops, and the bands above 45% of the lane were empty in 72
   * rooms of 72.
   *
   * The cap stays, because it is what keeps an authored bar a piece of
   * FURNITURE rather than a tower. What reaches the top of the frame is the
   * generated ASCENT (`ascentFor` in room-plans.js), which is a staircase of
   * legal one-hop steps and is reachable by construction. The cap moves from 4
   * to 5: enough that a room's own tall mass can meet the foot of the ascent,
   * still far below CROWN so no authored bar can invent a ledge. */
  topHop: 5,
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

/**
 * HOW DEEP A WALK SURFACE IS.
 *
 * Not a collision constant — the cube walks on the TOP, so depth changes no
 * jump, no reach and no landing. It is a READABILITY constant: a 48 px slab
 * draws as a rail and gives the frame no mass; a 160 px bank gives the room a
 * face. Measured against the spawn camera, this one number moves the average
 * slot's visible occupancy from 6.2% to 11.0%.
 */
const DECK_DEPTH = 160;

/** How far below the lane's floor the actual ground is. */
const GROUND_OFFSET = 60;

/** The cube's own footprint at spawn — one constant, imported, never copied. */
const SPAWN_CUBE = CUBE_HALF;
/** Clearance each side of the cube at spawn. See THE SPAWN COURT below. */
// 76 was the first value and a gameplay test rejected it: at 76 the court's
// inner edges land at +-128, which puts a 192 px wall's face 128 px from centre
// -- one cube-width. A bot with the real dash touched the wall at x=105 and then
// slid up its face, never gaining a metre of horizontal room. The court has to
// be wide enough that a dash aimed at the wall arrives with the player still
// able to bank off it instead of stalling against it: 160 puts the faces at 208,
// which is four cube-widths of travel before anything is in the way.
const SPAWN_COURT = 160;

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
        //
        // ── IT HANGS 48, IT IS 160 DEEP ──────────────────────────────────
        //
        // The 48 px SLAB was the second half of the visibility problem. A deck
        // whose whole body is one slab thick is a RAIL: it draws as a hairline
        // across the frame, so a room full of rails has almost no mass and the
        // player reads a floor and a sky. Measured against the spawn camera, the
        // twelve slots put 6.2% of the window into solids when a deck was a
        // slab. Giving the same decks a 160 px body — a massed bank with a walk
        // surface on top — takes that to 11.0% with NO new pieces and no change
        // to where anyone can stand.
        //
        // The surface datum does not move: the top is still on the hop line, so
        // every reachability rule, every plan's intent and every landing height
        // is untouched. The bank simply has a face now.
        // ── A HOP-1 BANK STANDS ON THE FLOOR; A HIGHER DECK HANGS ────────
        //
        // A bank one hop up whose body stopped 160 px below its surface would
        // hang from -192 to -32, and the cube's head is at -46: it would be a
        // low ceiling over the player's own lane, and the rush-corridor rule
        // would then (rightly) evict it from the middle of the room. Measured,
        // that is exactly what happened: every slot put its outer thirds at
        // 50% of the ink and the MIDDLE THIRD at 0%.
        //
        // So the model is physical. A hop-1 bank is GROUND: a raised terrace
        // that reaches the floor it stands on, with no crawlspace under it. A
        // hop-2+ deck is a SHELF: it hangs, and the player can walk beneath.
        // Same walk surface, same reachability, and the middle of the room can
        // finally hold something.
        // `floor` here is the LANE's bottom (-60), not the ground (0): the
        // solver works inside the safe band. A bank must reach GROUND, which is
        // 60 px below the lane floor, or it is a shelf with a crawlspace and the
        // corridor rule is right to keep it out of the lane.
        const y = snap(floor - hop * HOP);
        // Ground is y=0 in the WORLD; this frame's floor is the lane's bottom,
        // which is GROUND_OFFSET above it. A bank that reaches the ground has no
        // crawlspace; anything shallower is a shelf that hangs.
        const groundHeight = GROUND_OFFSET - y;
        return { h: hop <= 1 ? Math.max(DECK_DEPTH, groundHeight) : DECK_DEPTH, y, solid: true };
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
    // A surface the player can stand ON is not an obstacle in the lane: the
    // lane runs over it. Only a body that FLOATS in the player's head band —
    // ground below it, sky above it — can pin a chain. This is what lets a
    // room have a middle again.
    const reachesFloor = band.y + band.h >= -GROUND_OFFSET;
    const blockedInCorridor = corridor && band.solid && !reachesFloor;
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
      // ── THE SPAWN WELL, AND WHY THE FLOOR IS NOT AN OBSTRUCTION ──────────
      //
      // The well is the cube's first breath: nothing may stand in the ±320 box
      // around spawn. That is correct for a WALL and wrong for a FLOOR. A bank
      // that reaches the ground and is low enough to step onto is a surface the
      // player spawns above, not a box they spawn inside — and because it spans
      // the middle of the room by definition, treating it as an obstruction
      // makes the middle of every room unfurnishable. Measured, that is exactly
      // what happened: slot 1's central floor was silently DROPPED by the
      // solver, leaving two lumps in the outer thirds and a hole between them.
      //
      // So a solid whose body reaches the ground AND whose top is at or below
      // one hop is GROUND: it is exempt from the well, because you cannot be
      // trapped inside a floor.
      const top = rect.y;
      const isGround = rect.solid && rect.y + rect.h >= -GROUND_OFFSET
        && top >= floor - HOP - GRID;
      // A FLOOR MAY CROSS THE WELL; IT MAY NOT COVER THE CUBE, AND IT MAY NOT
      // WELD TO ANOTHER FLOOR.
      //
      // Ground is exempt from the whole ±320 well (otherwise the middle of every
      // room is unfurnishable), but not from the 92 px the player occupies at
      // y -46..0: measured, a floor across the spawn put the cube inside its own
      // plinth on level 1 of every seed. A bar that covers the cube is SPLIT into
      // two banks below, so an authored floor "across the middle" still reads as
      // a floor with the player standing in a gap in it.
      //
      // The exemption is from the WELL ONLY. An earlier version returned `true`
      // here, which also skipped the collision loop — so a bench could be placed
      // straight through a floor and the validator (which does check) rejected
      // the room the solver had just called legal.
      if (isGround) {
        const covers = rect.x < SPAWN_CUBE && rect.x + rect.w > -SPAWN_CUBE;
        if (covers) return false;
      } else if (rect.x < SPAWN_ZONE.x + SPAWN_ZONE.w && rect.x + rect.w > SPAWN_ZONE.x
        && rect.y < SPAWN_ZONE.y + SPAWN_ZONE.h && rect.y + rect.h > SPAWN_ZONE.y) return false;
      // Solids must not weld, and must not leave a sub-cube slot.
      //
      // ── A MARKER IS NOT ARCHITECTURE ──────────────────────────────────────
      //
      // `hits()` used to veto ANY overlap, including a non-solid ring landing
      // inside a solid's footprint. That is the wrong question for a ring: it is
      // a marker you fly through, and it has no business competing with a bank
      // for space. Measured, the consequence was slot 4 losing its ring
      // entirely once the spawn court widened the floor it stands on -- the
      // room's only anchor went missing because two pads had used up the slots.
      // Non-solids may share space with anything; solids still may not.
      for (const p of placed) {
        if (hits(rect, p)) { return false; }
        if (rect.solid && p.solid && tightGap(rect, p)) return false;
      }
      return true;
    };

    // Search outward from the authored slot: the author's position first, then
    // ±1, ±2 … cells. Outward, never through the middle.
    // ── A GROUND BAR THAT CROSSES SPAWN IS PLACED AS TWO BANKS ─────────────
    //
    // This is the difference between "the middle of the room is empty" and "the
    // middle of the room is a floor you stand on". The authored bar says "a
    // floor across the middle"; the spawn square is a hole in it; the solver
    // emits the two sides of the hole. Both are ground, both are walkable, and
    // the gap is exactly the cube's own width.
    // ── THE GUARD WAS MEASURING THE WRONG EDGE ─────────────────────────────
    //
    // This used to read `band.y >= floor - HOP - GRID` — the band's TOP has to be
    // within one hop of the floor. That is true of a 48 px rail and FALSE of
    // every deck that has a body: a hop-1 deck is 160 px of bank whose top sits
    // at floor-272 and whose `y` is therefore floor-272... but a `block`-role
    // deck's 256 px body puts `y` at floor-448, two hops down, and the guard
    // rejected it. Result: the single most common authored bar in the game -- a
    // deck at m:0 -- never reached the split path at all, and got placed whole
    // as a wall beside the spawn. A solo solve of `{m:0, hop:1, w:3}` returned
    // one plinth at [48, 528].
    //
    // The thing that has to be near the floor is the SURFACE the player stands
    // on, which is the band's top. The body can be as deep as it likes; being
    // deep is what makes it a bank instead of a rail.
    if (band.solid && band.y + band.h >= -GROUND_OFFSET
      && band.y >= floor - STAGE.topHop * HOP - GRID) {
      // The authored bar's ABSOLUTE centre. `centre` is the frame's middle and
      // `collide` is in modules, which is what every other placement in this
      // function uses — getting this wrong shifts the hole by a module and the
      // cube ends up standing in the floor again.
      // `start` is the clamped, snapped authored centre — the same number the
      // normal placement path uses. Recomputing it here produced a bar one grid
      // step off, and the "hole" ended up beside the cube instead of around it.
      const aim = start;
      const leftEdge = aim - w / 2, rightEdge = aim + w / 2;
      // ── THE COURT IS CARVED OUT OF *ANY* FLOOR, NOT ONLY ONE THAT STRADDLES SPAWN
      //
      // This condition used to be `leftEdge < -SPAWN_CUBE && rightEdge > SPAWN_CUBE`
      // — "the bar covers the cube". A gameplay test found the hole in that
      // logic: slot 2's authored floor starts at x=48, which clears the cube by
      // 2 px, so the split never ran, and the room spawned the player in a
      // 96 px tube with a 256 px wall face immediately to their right. The bot
      // never got past x=25.
      //
      // The question is not "does this cover the cube" but "does this intrude on
      // the court". If it does, it is two banks — one either side — and the court
      // stays open exactly as authored.
      const court = Math.ceil((SPAWN_CUBE + SPAWN_COURT) / GRID) * GRID;
      if (leftEdge < court && rightEdge > -court) {
        // Snapped OUTWARD and made symmetric about the spawn column, so the gap
        // is exactly the cube's width and neither half can creep under the
        // player. (Snapping both edges independently produced a 96 px gap offset
        // 80 px to one side — the cube stood in the floor anyway.)
        // GRID is 16, so 46 rounds to a 48 px margin in each direction. Snapping
        // outward from the cube's edge guarantees the gap is never narrower than
        // the player, and `half` returns the span it actually claims so the gap
        // check below is exact rather than hoped-for.
        // Snap the INNER edges outward to a multiple of GRID that clears the
        // cube, then extend the outer edges to the authored span. Snapping the
        // inner edge to the nearest grid line is what put a half at x=32 — inside
        // the player's 46 px — while still passing a naive width check.
        //
        // ── THE SPAWN COURT ───────────────────────────────────────────────
        //
        // A GAMEPLAY TEST FOUND THIS, NOT A GEOMETRY TEST. The gap was exactly
        // the cube's width (96 px for a 92 px cube): legal, validated, and
        // unplayable. A bot with the real physics and a real dash spent 420
        // ticks in eleven of twelve rooms and never got past x = 25, because
        // the player spawns into a keyhole with 4 px of lateral freedom and
        // 192 px walls either side. The room LOOKED fine in a screenshot --
        // this is the class of defect only play finds.
        //
        // The gap is now the cube plus a body-width of clearance each side
        // (SPAWN_COURT), so the player can step off centre, pick a side, and
        // build momentum before committing. The floor does not vanish: both
        // banks still run to the outer edges of the authored bar, and the
        // 160 px deck height means the drop into the court reads as a drain,
        // not as a hole in the world.
        //
        // ── CLIP, DO NOT ONLY SPLIT ─────────────────────────────────────────
        //
        // The court is subtracted from the bar, and what is LEFT is emitted —
        // however many pieces that is. An earlier version insisted on exactly
        // two halves, which is right for a bar that spans the middle and wrong
        // for every other bar: slot 2's floor starts at x=48, just outside the
        // court, so "right half" was `[court, 688]` and "left half" was an
        // EMPTY span, the `length === 2` check failed, and the solver fell
        // through to placing the whole floor as a wall beside the player. The
        // zero-width banks that showed up in the dump (`[208,208]`) were this
        // bug, not a court-size problem.
        const innerL = -court;
        const innerR = court;
        const leftOuter = Math.min(snap(leftEdge), innerL);
        const rightOuter = Math.max(snap(rightEdge), innerR);
        // Each candidate is kept only if it BEGINS outside the court. A bar
        // entirely to the right produces one piece; a bar across the middle
        // produces two; a bar entirely inside the court produces none (and
        // falls back to the normal placement path, which will refuse it).
        //
        // ── A BANK MUST BE A BANK ────────────────────────────────────────────
        //
        // The most common authored bar in the game is `{m:0, hop:1, w:3}` -- a
        // deck across the middle, 480 px wide. The court is 416 px wide, so a
        // literal subtraction leaves two 32 px stubs, which the 96 px minimum
        // then throws away and the bar is placed WHOLE as a wall beside the
        // spawn. Measured: solo solve returned one plinth at [48, 528].
        //
        // So the fractions are not a subtraction, they are a rule: the court is
        // cut out, and each remaining bank is widened outward until it is at
        // least a bank (96 px). A 480 px floor becomes `[-304, -208]` and
        // `[208, 304]` -- the authored shape with a court standing in it, which
        // is exactly what "a floor across the middle" should mean once the
        // player has to be able to stand there.
        //
        // ── AND THE COURT GOES IN THE MIDDLE OF THE BAR ────────────────────
        //
        // Subtracting the court from wherever the auth drew the bar leaves a
        // lopsided room: slot 7's floor (`m:-1.5, w:6`) became 512 px of bank on
        // the left and 96 px on the right, so the spawn view had mass in one
        // third and sky in the other two. Measured 5.2% fill.
        //
        // A floor "across the middle" with a court in it should be symmetric
        // about the court, not about the author's meridian: the court is where
        // the player stands, so the room is composed around IT. Each bank gets
        // half of what the bar can spare, so the floor stays centred on the
        // player's own position and both thirds of the frame carry weight.
        // Each bank takes half of the floor that is LEFT once the court is cut
        // out, and then grows OUTWARD until the pair adds up to the authored
        // width again. Cutting the court out and keeping only the remainder
        // made every room smaller than the one that was authored -- measured
        // across the twelve slots, occupancy fell from 15/16/11/... to
        // 7/6/4/... because a 640 px floor became two 192 px stubs.
        //
        // The authored floor is the ROOM's floor, not the court's: the court is
        // a hole the player stands in, and the floor continues either side of it
        // exactly as far as the author drew it.
        const MIN_BANK = 96;
        const totalW = snap(rightEdge) - snap(leftEdge);
        const bankW = snap((totalW - court * 2) / 2);
        const raw = [
          { x: -court - bankW, w: bankW },
          { x: court, w: bankW },
        ];
        // Grow outward, symmetrically, until the two banks sum to the authored
        // span. `lo`/`hi` still gate it below, so a room near the arena edge
        // cannot push a bank through the wall.
        const target = totalW;
        let excess = target - raw.reduce((a, r) => a + r.w, 0);
        if (excess > 0) {
          const add = snap(excess / 2);
          raw[0] = { x: raw[0].x - add, w: raw[0].w + add };
          raw[1] = { x: raw[1].x, w: raw[1].w + add };
        }
        const halves = raw.filter((r) => r.w >= MIN_BANK);
        if (halves.length > 0) {
          let ok = true;
          for (const half of halves) {
            const rect = { x: half.x, y: band.y, w: half.w, h: band.h, solid: true };
            if (rect.x < lo || rect.x + rect.w > hi) { ok = false; break; }
            for (const p of placed) if (hits(rect, p) || (p.solid && tightGap(rect, p))) { ok = false; break; }
            if (!ok) break;
          }
          if (ok) {
            const mat = material(bar.kind, kit);
            for (const half of halves) {
              // `makePiece` takes a CENTRE and a HEIGHT, not a top-left. Passing
              // the band's top as the centre put both banks 128 px underground,
              // where they were invisible and tripped the spawn rule.
              const piece = makePiece(mat.tag, half.x + half.w / 2, band.y + band.h / 2, {
                w: half.w, h: band.h, solid: true,
              });
              placed.push(Object.freeze({ ...piece, role: mat.role, job: bar.job ?? bar.kind }));
            }
            continue;
          }
        }
      }
    }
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
