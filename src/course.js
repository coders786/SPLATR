/**
 * THE COURSE — a level is a LINE, not a room.
 *
 * ── WHY THIS FILE EXISTS ────────────────────────────────────────────────────
 *
 * Measured before writing it: `geometryFor(7,'twilight',1)` returned 18 pieces
 * — two wide banks, a ladder of EIGHT identical 320x160 plinths stacked up the
 * left edge, two springs, a 64px speck. No start, no goal, no route. A player
 * was dropped in the middle of a box of blocks and asked to survive. That is an
 * arena with debris in it, and it is why every act's 100 screenshots read as
 * one room: the level was never a thing you travel.
 *
 * This module authors a COURSE instead:
 *
 *   START ── hop ── NODE ── hop ── NODE ── ... ── GOAL
 *
 * Every node is a piece the player can stand on. Every hop is labelled by the
 * move that clears it. The line is checked against the real physics numbers
 * before it is allowed to exist, so a course that cannot be run is never built.
 *
 * ── THE FOUR PROPERTIES ─────────────────────────────────────────────────────
 *
 *   ORIENTED  start is one edge, goal is the opposite edge
 *   CHAINED   each node's landing surface sits inside the previous node's reach
 *   METERED   each hop carries EASY / SOLID / LONG / SPRING
 *   GATED     the act's element locks the goal until the element is used
 *
 * ── THE REACH ENVELOPE ──────────────────────────────────────────────────────
 *
 * Not invented here — read off the shipped constants:
 *
 *   HOP      320   the rise a plinth is mounted from the floor at walking speed
 *   MAX_SPEED 42   px/tick, the dash's launch speed
 *
 * `h1` = one hop (320). `h2` = two hops (640). A spring clears SPRING_RISE.
 * Any other rise is a hole in the course, and `courseProblems()` rejects it.
 *
 * ── DIFFICULTY IS AUTHORED, NOT EMERGENT ────────────────────────────────────
 *
 * The old theory let `budget` decide difficulty, so twelve levels had the same
 * shape and different piece counts. Here difficulty is a NUMBER OF METRES the
 * route must cover plus a MIX of hop grades. Level 1 is four easy hops. Level 12
 * is eleven hops ending on a spring, with hazards over the last three.
 */

import { HOP, GRID, EDGE_MARGIN, makePiece, snap } from './level-kit.js';
import { shapeAt } from './endless.js';

/**
 * ── A COURSE HAS ITS OWN SIZE ───────────────────────────────────────────────
 *
 * It is NOT the arena. The chamber theory built every room across the full
 * 4 440 px buildable lane, so at any playable zoom the player saw a fifth of
 * the level and the furniture rendered as hairlines. Measured on the course
 * lens: 4 080 px of route in 1 440 px of screen is a 0.33x zoom, which turns a
 * 48 px platform into a 16 px scratch.
 *
 * A course is authored at a size you can READ: about 1.3 screens wide and most
 * of a screen tall, so its whole line is visible while you run it — the way a
 * parkour level is meant to be seen. `COURSE_W` is the travel; `COURSE_H` is
 * how far up the route may climb.
 */
/**
 * How wide a route is. A parkour course needs AIR: five hops at a 400 px
 * minimum is 2 000 px of gap before a single platform is placed. Measured at
 * 1 880 px wide, the interior was 1 272 px and every gap collapsed to 48 px —
 * the platforms nearly touched, there was no jump, and the route rendered as a
 * row of blocks. 2 760 px is 3 312 px of interior, which carries five legal
 * gaps with a foothold between each and still leaves the goal pad room.
 */
export const COURSE_W = 2760;
/**
 * How far a route may climb. 320 px is one hop, and a course must top out
 * higher than one hop or it is not a climb: measured at 980 px of box the tallest
 * reachable route was 2 hops, and all twelve levels shared it. 1 760 px is five
 * hops of headroom with a hop of standing room left under the summit, which is
 * what lets level 12 read as a summit and level 1 as a doorstep.
 */
export const COURSE_H = 2240;

/** The rise a spring gives, in px. Spring is a real kit piece in six scenes. */
export const SPRING_RISE = 1167;

/**
 * ── THE REACH MODEL ─────────────────────────────────────────────────────────
 *
 * A hop's legality is a pair: how far it climbs, and how far it is allowed to
 * carry. Both come off the shipped physics, and the descent case is FREE —
 * gravity does the work, so the only limit on falling is the lane.
 *
 * The first version of this table rejected a descent as "not a legal grade",
 * which is absurd on its face (you cannot fail to fall) and it rejected a
 * single-hop climb at 1352 px of run, which is the real constraint the kit has
 * always had and the old room generator never checked.
 */
export const REACH = Object.freeze({
  /** Level or descending. Gravity assists, so the run may be long. */
  flat: Object.freeze({ rise: 0, maxRun: HOP * 2.8, id: 'EASY' }),
  /** One hop up. The ordinary mount. */
  up1: Object.freeze({ rise: HOP, maxRun: HOP * 2.0, id: 'EASY' }),
  /** Two hops up. Needs a committed dash. */
  up2: Object.freeze({ rise: HOP * 2, maxRun: HOP * 1.5, id: 'SOLID' }),
  /** Any descent: free. */
  down: Object.freeze({ rise: -HOP, maxRun: HOP * 3.0, id: 'DROP' }),
});

/** The grade a hop of this rise resolves to, for labelling and for the mix. */
export function gradeOfHop(rise, gap) {
  if (rise > HOP * 1.5) return 'SOLID';
  if (rise > HOP * 0.5) return gap > HOP * 1.4 ? 'LONG' : 'SOLID';
  if (rise < -HOP * 0.5) return 'DROP';
  return gap > HOP * 2.0 ? 'LONG' : 'EASY';
}

/** Is this hop inside the reach envelope? */
export function hopLegal(rise, gap) {
  if (rise < -HOP * 0.5) return gap <= REACH.down.maxRun;
  if (rise > HOP * 1.5) return gap <= REACH.up2.maxRun;
  if (rise > HOP * 0.5) return gap <= REACH.up1.maxRun;
  return gap <= REACH.flat.maxRun;
}

/**
 * ── THE ELEMENTS — one new verb every two levels ────────────────────────────
 *
 * The user's ask: "new elements each 2 level after". Six verbs over twelve
 * levels. `adds` is what the level introduces; `locks` is how the course GATES
 * on it, so the element is a verb the player must use and not a decoration they
 * can ignore.
 *
 * `unlockAt` is the local level the element first appears. An element unlocked
 * at 3 is still used by levels 5, 7, 9 and 11 — the vocabulary only ever grows.
 */
export const ELEMENTS = Object.freeze([
  Object.freeze({ id: 'spine', name: 'SPINE', unlockAt: 1, adds: 'the hop chain', locks: null,
    lesson: 'A course is a line. Take the line.' }),
  Object.freeze({ id: 'rail', name: 'RAIL', unlockAt: 3, adds: 'traverse without landing', locks: 'rail',
    lesson: 'Some gaps are crossed without touching down.' }),
  Object.freeze({ id: 'launch', name: 'LAUNCH', unlockAt: 5, adds: 'the spring takes you up', locks: 'spring',
    lesson: 'The spring is a door, not a toy.' }),
  Object.freeze({ id: 'shelf', name: 'SHELF', unlockAt: 7, adds: 'bank off a wall, keep speed', locks: 'shelf',
    lesson: 'Arrive fast and leave faster.' }),
  Object.freeze({ id: 'hazard', name: 'HAZARD', unlockAt: 9, adds: 'the course bites back', locks: 'hazard',
    lesson: 'The line is safe. The gaps are not.' }),
  Object.freeze({ id: 'crucible', name: 'CRUCIBLE', unlockAt: 11, adds: 'everything, one line', locks: 'crucible',
    lesson: 'Everything the act taught, in sequence.' }),
]);

// ── `elementAt` AND `vocabularyAt` USED TO LIVE HERE ────────────────────────
//
// They were a second, quietly different copy of the endless rule. This one
// clamped to 12 (`Math.min(12, ...)`) because a course was twelve levels long,
// and its `elementAt` returned the LAST element at or below the level instead
// of cycling — so at sector 13 it said `crucible` where `endless.js` said
// `spine`, and nothing noticed because the only caller that mattered was the
// course builder, which was clamped with it.
//
// The consequence was not theoretical: `courseShape` returned `local: 12` for
// every sector past 12, so sectors 13, 24, 60 and 200 built the IDENTICAL course
// — same climb, same hot tail, same element. An endless run went visually and
// mechanically flat one minute in. Depth now feeds the shape unclamped and the
// vocabulary comes from `endless.js`, which is the only copy.
//
// The two names are kept as delegations because callers import them from here.
export { elementAt, vocabularyAt } from './endless.js';

/**
 * ── THE SHAPE OF AN ACT ─────────────────────────────────────────────────────
 *
 * `hops` is how many nodes the line has. It grows monotonically: a level 12 is
 * three times the traverse of a level 1, which is what makes act structure
 * legible without a single word of UI.
 *
 * `element` is the element the level is ABOUT. Levels 1-2 are spine, 3-4 rail,
 * 5-6 launch, 7-8 shelf, 9-10 hazard, 11-12 crucible — one new verb every two
 * levels, exactly as asked.
 */
export function courseShape(local) {
  const n = Math.max(1, Number(local) | 0);
  // The element and the vocabulary are `endless.js`'s to decide; this function
  // only turns depth into a BUILD. `shapeAt` already saturates the climb and the
  // run finitely (a 2752 px course box cannot carry a seventh legal hop), so
  // past the saturation point the course stops growing — by design, and with
  // the threat carrying the difficulty instead of an illegal jump.
  const shape = shapeAt(n);
  // A lane is a fixed width. Measured: a legal hop carries at most 896 px
  // (HOP*2.8) and a two-hop climb only 480, so a course MUST have between 5 and
  // 9 nodes to cross the lane — hop count is not a free difficulty dial, and the
  // first version's "4 hops at level 1" demanded 1032 px jumps that nothing in
  // the kit can make.
  //
  // What escalates instead is the GRADE: how much of the route is spent going up
  // on the hard slope. That is legible in the silhouette (a staircase versus a
  // sawtooth) and it is what the player feels.
  const climb = 1 + Math.floor((shape.climb - 2) * 0.9);         // 1 .. 5 hard climbs
  const hotTail = shape.run <= 4 ? 0 : shape.run <= 6 ? 1 : shape.run <= 7 ? 2 : 3;
  return Object.freeze({ local: n, element: shape.element, climb, hotTail });
}

/**
 * ── ONE NODE ────────────────────────────────────────────────────────────────
 *
 * A node is a landing surface: a piece whose TOP the cube can stand on. Nodes
 * are described by their top surface (`top`), left edge (`x`) and width, because
 * that is what the reach envelope is about. `makePiece` wants a centre, so the
 * conversion happens in exactly one place.
 */
// ── PLATFORMS HAVE MASS ─────────────────────────────────────────────────────
//
// The kit's minimum thickness is 48 px, and the first course used exactly that.
// At a readable zoom a 48 px slab is a drawn line: measured in the course-lens
// screenshots, the platforms read as scratches on the backdrop rather than
// things to stand on. 140 px is thick enough to cast a contact shadow and to
// read as a body at every zoom the game uses.
const PLATFORM_H = 140;

/** The start and goal pads: wide enough to land on, narrow enough to be a course. */
/**
 * The tag every course is built from.
 *
 * `plinth` is the ONLY tag present in all six scenes' kits (twilight is
 * plinth + spring alone; tokyo has no spring; manga has no spring). A course
 * built from `roof` passed every gate but failed on a real run in twilight,
 * where the tag does not exist — a level must be buildable in EVERY scene it
 * can appear in, not just the one it was authored in.
 */
const PAD_TAG = 'plinth';
const startPadW = () => 320;
const goalPadW = () => 288;
function node(tag, x, top, w, h = PLATFORM_H) {
  const piece = makePiece(tag, x + w / 2, top + h / 2, { w, h });
  return Object.freeze({
    tag, x: piece.x, top: piece.y, w: piece.w, h: piece.h,
    cx: piece.x + piece.w / 2, piece,
  });
}

/**
 * The landing centre of a node — where the cube actually ends up.
 * A wide bank has many landing points; the course only cares about the one the
 * next hop is measured from, which is the side nearest the next node.
 */
const landingX = (n, toward) => (toward >= n.cx ? n.x + n.w * 0.72 : n.x + n.w * 0.28);

/**
 * ── BUILD THE COURSE ────────────────────────────────────────────────────────
 *
 * Deliberately deterministic and pure: same (seed, lane, local) in, same course
 * out, always. Nothing here reads state, a clock, or a renderer.
 *
 * THE ORDER OF OPERATIONS IS THE WHOLE DESIGN FIX.
 *
 * The first version spread N nodes evenly across the lane and then fitted a
 * legal rise to each gap. It produced 0 valid courses of 12, because a lane is
 * 4080 px wide and the difficulty ramp still demanded four nodes: the gaps came
 * out at 1032 px, and no grade in the kit runs that far. The instrument was
 * right and the builder was backwards.
 *
 * So: BUILD THE LEGAL CHAIN FIRST, then fit it to the lane.
 *
 *   step 1  walk a sawtooth of LEGAL grades, one node at a time, until the
 *           course has the length the difficulty ramp asks for
 *   step 2  if the chain is narrower than the lane, widen every run
 *           proportionally — widening a run never makes a hop illegal, because
 *           the legal test is `run <= grade.run` and we only ever scale down
 *   step 3  if it is still too wide, that level gets fewer hops; a short
 *           course that is *possible* beats a long one that is not
 *
 * Every hop therefore satisfies `rise in {0, HOP, 2*HOP}` and
 * `run <= the grade's own maximum`, by construction rather than by luck.
 */
export function buildCourse(seed = 7, lane, local = 1, { arena = null, kit = null } = {}) {
  if (!lane) throw new TypeError('buildCourse needs a lane');
  const shape = courseShape(local);
  const rng = mulberry(seed * 2654435761 + local * 40503);

  // ── THE COURSE BOX ────────────────────────────────────────────────────────
  //
  // A course has its OWN size; it is not the arena. The chamber theory built
  // every room across the full 4 440 px lane, so at any playable zoom the
  // player saw a fifth of the level and the furniture drew as hairlines.
  // Centred on the spawn (x = 0), because that is where the cube starts.
  const left = -COURSE_W / 2;
  const right = COURSE_W / 2;
  const interiorWidth = COURSE_W - startPadW() - goalPadW();

  // ── THE WALK LINE IS y = 0, NOT THE LANE'S BOTTOM ────────────────────────
  // The lane's bottom is 1 440 px above the real floor: this arena is a giant
  // pinball table whose bottom is a landmark. The player settles with its body
  // centre at y = 0, so the surface a course is authored against is the spawn
  // line. Composing against the lane's bottom put the whole course 704 px below
  // the cube, in every screenshot.
  const floorY = 48;
  const ceilY = floorY - COURSE_H;
  // Clearance under the highest node: a full hop of standing room.
  const maxClimb = Math.max(2, Math.floor((floorY - ceilY - HOP) / HOP));

  // ── THE HOP COUNT: HOW MANY FOOTHOLDS THE COURSE CAN CARRY ───────────────
  //
  // ── WHY THIS IS A DIRECT CONSTRUCTION AND NOT A SEARCH ──────────────────
  //
  // The previous version searched hop counts 5..9, checked whether a legal
  // chain could cover the course, and fell back to a three-hop stub when none
  // could. Measured, NONE could: six platforms at 144-208 px consumed 1 056 px
  // of a 1 272 px interior, so `room` was 216 px against a required minimum of
  // 800 — every k was rejected and all twelve levels shipped one silhouette.
  // A fallback that fires on 100% of inputs is not a fallback, it is the
  // design, and the search around it was decoration.
  //
  // The course is built the other way round: choose how many footholds the
  // route carries, then give every hop the run that is LEFT. Because the gaps
  // are solved to fill `room`, there is no arrangement left to reject.
  // ── HOW MANY HOPS THE ROOM CAN ACTUALLY CARRY ────────────────────────────
  //
  // A hop needs ~340 px of run to be a jump rather than a step, and the course
  // has `interiorWidth` to spend on gaps plus footholds. Footholds average
  // ~170 px, so the count is
  //     k = interior / (hopRun + foothold)
  // Measured without the foothold term, seven hops got 176 px each — a shuffle,
  // not a jump, and the last gap overflowed the box.
  const NOMINAL_RUN = 380;
  // Later levels carry MORE footholds, so their ramp has more nodes to climb
  // through and the act's last course genuinely summits higher than its fifth.
  // Measured without the level term: every course had four hops, the ramp
  // saturated at 1 280 px by level 5, and levels 5-12 shared one silhouette.
  const extraHops = Math.floor((shape.local - 1) / 4);        // +1 at 5, +2 at 9
  const k = Math.max(3, Math.min(7,
    Math.round(interiorWidth / (NOMINAL_RUN + 170)) + extraHops));

  // ── THE FOOTHOLDS ────────────────────────────────────────────────────────
  //
  // A parkour platform is a place to land and leave, not a floor. The kit's
  // minimum is 48 px; 112-176 px is generous and it hands the course back to
  // the jumps, which is where the game is.
  // The foothold widths must MOVE with the seed, or every seed builds the same
  // course and the seed is decorative. Measured: seeds 1 and 99 produced
  // `320,144,144,160,128,288` for both.
  // ── FOOTHOLD WIDTH IS THE COURSE'S SHOCK ABSORBER ────────────────────────
  //
  // Measured: 112-208 px footholds left ~1 700 px of the interior to be spent
  // on GAPS, which pushed single hops to 672 px while their neighbours sat at
  // 272. The gaps were legal and the course read as a scatter, because the
  // spread between adjacent hops was 2.5x.
  //
  // Widening the footholds takes length out of the GAPS and gives it to the
  // platforms, which is the right place for it: a parkour course is a chain of
  // landings, and a landing you can see is worth more than a jump that is one
  // pixel legal. 200-340 px also gives the player somewhere to actually stop,
  // which 112 px did not.
  // ── THE FOOTHOLD BUDGET MUST SOLVE FOR k, NOT ASSUME IT ──────────────────
  //
  // Footholds were fixed at 200-344 px, which is right at level 1 (4 hops) and
  // IMPOSSIBLE at level 12 (6 hops): 5 footholds plus the goal pad came to
  // 1 568 px, leaving 584 px of interior for six gaps that each need a 176 px
  // minimum. The course over-ran the box by 472 px and the goal landed on top
  // of its neighbour on every seed.
  //
  // The budget is now derived: gaps get their minimum first, the goal pad takes
  // its own width, and the footholds share what is left — bounded so they stay
  // landable. A wider course would also fix this, and `COURSE_W` is sized for
  // the worst case, but a foothold that shrinks with hop count is the honest
  // relationship: more hops per pixel means shorter landings, not a longer act.
  const minGapPx0 = HOP * 0.55;
  const gapBudget = minGapPx0 * k;
  const footholdSpace = Math.max(0, interiorWidth - goalPadW() - gapBudget);
  // The ceiling came down from 232 to 208 because the shape profiles changed what
  // the goal pad absorbs: an ARCH arrives LOW and leaves more slack in the final
  // gap, the pad eats it, and L6 measured 54.5% air against a 55% floor. Trimming
  // the widest footholds restores the air budget without touching the gaps.
  const baseW = Math.min(208, Math.max(160, Math.floor(footholdSpace / Math.max(1, k - 1))));
  const widths = Array.from({ length: Math.max(0, k - 1) }, (_, i) =>
    snap(Math.max(112, baseW - 32) + rng() * 64));
  const widthSum = widths.reduce((a, b) => a + b, 0) + goalPadW();
  const room = interiorWidth - widthSum;

  // ── THE RISE SEQUENCE: A STAIRCASE THAT CLIMBS ───────────────────────────
  //
  // The level names how high its route must reach, in hops, and the builder
  // climbs toward it before it may descend. Level 1 tops at two hops, level 12
  // at the course ceiling. This is the silhouette the redesign is for: a course
  // reads as a staircase, a chamber reads as a box.
  // ── THE SUMMIT IS THE LEVEL'S OWN NUMBER ────────────────────────────────
  //
  // The route must REACH the height its level names, not merely climb toward
  // it. With only k-2 climbing hops available, a k of 4 saturates at three
  // hops and levels 3-12 all summited at 960 — one silhouette for the whole
  // act, which is the failure this redesign exists to fix.
  //
  // So the target is clamped to what the hop count can hold, and the climb is
  // spread across the hops that exist: some hops take two steps when the
  // summit is high. That is also what makes a later level read as STEEPER and
  // not just as longer.
  const wanted = 2 + Math.floor((shape.local - 1) * 0.62);       // 2 .. 8 hops
  const targetRise = Math.max(2, Math.min(maxClimb, Math.floor((floorY - ceilY) / HOP) - 1, wanted));
  // ── THE SUMMIT IS THE LAST CLIMBING NODE, NOT THE SECOND ONE ────────────
  //
  // Distributing the climb greedily from the start reaches the summit at node
  // 2 and then has nothing left to do: measured, level 7 topped out at -1 232
  // by its third node and then ran FLAT for the rest of the course — 32 px of
  // travel after the summit, which reads as a table with one step at the front.
  //
  // A course rises for its whole length and arrives at the top. So the rise is
  // allocated as a MONOTONE RAMP across the interior nodes: node i sits at
  //     round(i / (k-2) * targetRise)
  // which makes the climb proportional to distance travelled and puts the
  // summit at the final interior node, immediately before the flat arrival.
  // ── THE SHAPE PROFILE: HOW THE ROUTE SPENDS ITS HEIGHT ─────────────────
  //
  // Every course used to climb the same monotone ramp, which is why the atlas
  // showed one silhouette 72 times. The ramp is still the DEFAULT, but it is now
  // one of six named profiles, chosen per sector from the ladder's own data.
  //
  // A profile is a list of RISE LEVELS (in hops) for the interior nodes, given
  // the summit height the level earns and how many climbing nodes it has. The
  // result is still a chain of legal hops — the profile only decides where the
  // height sits, and `hopLegal` still has the final word on every hop.
  //
  // The profiles differ in SILHOUETTE, which is what a thumbnail reads:
  //
  //   STAIR    monotone ramp, summit at the last interior node   /\/  (the old one)
  //   ARCH     up over the apex and back down to a LOW goal       /\.
  //   DESCENT  start high, step down the whole way                \\
  //   BOWL     down into a basin and back up to high ground       \_/
  //   TERRACE  two flats with one step between them               _|-_
  //   SPIRE    a long flat run, then a short sharp climb          --/
  //
  // ASCII of the RISES (not to scale), so the difference is legible:
  //
  //   STAIR    0 1 2 3 3        ARCH     0 2 4 2 0
  //   DESCENT  4 3 2 1 0        BOWL     3 1 0 1 3
  //   TERRACE  0 0 0 2 2        SPIRE    0 0 0 0 4
  const profiles = shapeProfiles(shape.local, targetRise, Math.max(1, k - 2));
  const chosen = profiles[profileAt(shape.local, seed)];
  // `chosen` is the PROFILE object (with .at()/.arrival); `chosen.rises` is its
  // raw array. Taking the array here made `interiorRises.arrival` undefined and
  // `snap(floorY - undefined)` NaN, so the goal node's top was null on every
  // course — caught by the climb test, which reported it as `climb NaNpx`.
  const interiorRises = chosen;

  const rises = [];
  for (let i = 0; i < k; i += 1) {
    if (i === k - 1) {
      // The goal pad's height is the profile's own choice, not "always at the
      // summit": an ARCH summits in the middle and ARRIVES low.
      rises.push({ step: 0, rise: Math.max(0, Math.min(maxClimb, interiorRises.arrival)) });
      continue;
    }
    const clamped = Math.max(0, Math.min(maxClimb, i === 0 ? 0 : interiorRises.at(i - 1)));
    const prev = i === 0 ? 0 : rises[i - 1].rise;
    rises.push({ step: clamped - prev, rise: clamped });
  }

  // ── THE GAPS: FILL `room` EXACTLY, EACH WITHIN ITS OWN CEILING ───────────
  //
  // The ceilings come from the physics and are not negotiable: a climbing hop
  // carries 512 px, a flat hop 896, a descent 960. Every gap starts at an equal
  // share, is clamped to its own ceiling, and any surplus the clamps free is
  // handed to the hops that still have headroom. If the course cannot be
  // covered in k hops it is a LANE error and is reported, never stubbed.
  const ceilings = rises.map((r) => {
    if (r.step === 0) return REACH.flat.maxRun;
    if (r.step > 0) return r.step >= 2 ? REACH.up2.maxRun : REACH.up1.maxRun;
    return REACH.down.maxRun;
  });
  const ceilingSum = ceilings.reduce((a, b) => a + b, 0);
  const gaps = new Array(k).fill(0);
  if (room > ceilingSum) {
    // The route cannot exist at this length. Report it through the instrument
    // rather than pretending a course was built.
    gaps.fill(Math.floor(REACH.flat.maxRun / GRID) * GRID);
  } else {
    // ── FILL IN PORTION TO HEADROOM ────────────────────────────────────────
    //
    // Giving every gap `room / k` and then adding a surplus looks right and
    // flattens the course: the climbing hops are clamped at 512 while the flat
    // hops are still empty, so the first pass puts a tiny share everywhere and
    // the remainder has nowhere to go. Measured: seven hops of 96 px with a
    // 400 px jump at the end — the platforms nearly touch and the level is not
    // a parkour course at all.
    //
    // Distributing by each gap's remaining headroom keeps the climbs SHORT and
    // the runs LONG, which is the rhythm the physics asks for.
    let surplus = room;
    for (let pass = 0; pass < 12 && surplus > 0; pass += 1) {
      const open = gaps.map((g, i) => (g < ceilings[i] - 1 ? i : -1)).filter((i) => i >= 0);
      if (!open.length) break;
      const headroom = open.map((i) => ceilings[i] - gaps[i]);
      const headSum = headroom.reduce((a, b) => a + b, 0);
      if (headSum <= 0) break;
      let placed = 0;
      for (let j = 0; j < open.length; j += 1) {
        const i = open[j];
        const add = Math.min(headroom[j], (surplus * headroom[j]) / headSum);
        if (add > 0) { gaps[i] += add; placed += add; }
      }
      if (placed <= 0) break;
      surplus -= placed;
    }
    // ── THE RHYTHM: A GAP IS A JUMPS, NOT A DISTANCE ───────────────────────
    //
    // Raising the floor is not enough on its own. Measured on seed 11 at level
    // 1: gaps of 384, 272, 272, 672 — a 2.5x spread. Every gap was legal and
    // the route still read as a scatter of floating blocks, because there was
    // no RELATIONSHIP between one jump and the next.
    //
    // A player judges a gap by whether they have jumped it before, so adjacent
    // hops must stay within a factor of ~1.6 of each other. That is one band
    // and it is not cosmetic: a 672 px leap after a 272 px step is not a
    // harder jump, it is an unread one — there is no step-up in the ladder.
    //
    // Two passes of local relaxation, preserving the sum, converges the spread
    // while keeping the CLIMBS short and the RUNS long, since only the
    // outlying hops move.
    const minGapPx = HOP * 0.55;
    for (let i = 0; i < k; i += 1) gaps[i] = Math.max(minGapPx, gaps[i]);
    const RATIO = 1.6;
    for (let pass = 0; pass < 3; pass += 1) {
      for (let i = 1; i < k; i += 1) {
        const a = gaps[i - 1], b = gaps[i];
        if (b > a * RATIO) {
          // Pull the long hop down toward the short one; move the excess to the
          // short side so the course length is unchanged.
          const target = Math.min(b, Math.max(a, Math.sqrt(a * b)));
          const move = Math.min(target - a, (b - target));
          gaps[i - 1] += move; gaps[i] -= move;
        } else if (a > b * RATIO) {
          const target = Math.min(a, Math.max(b, Math.sqrt(a * b)));
          const move = Math.min(target - b, (a - target));
          gaps[i] += move; gaps[i - 1] -= move;
        }
        if (gaps[i] < minGapPx) gaps[i] = minGapPx;
        if (gaps[i - 1] < minGapPx) gaps[i - 1] = minGapPx;
      }
    }
    // ── THE BAND, AND WHY THE LAST HOP IS THE ONE THAT BREAKS IT ───────────
    //
    // A descent carries 960 px against a climb's 512, so the final hop into the
    // goal pad — flat or falling by construction — is the one the relaxation
    // can always push length into. Measured: 592 px after neighbours of 224,
    // a 2.6x spread that made the goal pad look like it had been left behind.
    //
    // Every gap is therefore held to a common band in only its DOWNWARD
    // direction: the ceiling still applies (it is physics), and the band caps
    // it well under the descent ceiling. The length that comes out goes to the
    // GOAL PAD, which is a landing and can be as wide as it likes.
    const band = Math.max(minGapPx * RATIO, Math.round((room / k) * RATIO));
    for (let i = 0; i < k; i += 1) gaps[i] = Math.min(gaps[i], ceilings[i], band);
    for (let i = 0; i < k; i += 1) gaps[i] = Math.max(minGapPx, gaps[i]);
  }
  // Snap DOWN so a gap can never creep past its own ceiling.
  for (let i = 0; i < k; i += 1) gaps[i] = Math.floor(gaps[i] / GRID) * GRID;
  // ── THE REMAINDER GOES TO THE PAD'S WIDTH, AND THE LAST GAP STAYS ITS OWN ─
  //
  // The goal pad is anchored to the box edge, so widening it moves its LEFT
  // edge inwards — which shortens the final hop. Adding `padExtra` to the pad
  // and leaving `gaps[k-1]` alone is therefore self-contradictory: the last gap
  // measured 592 px on a course whose other hops were 224, because the pad
  // absorbed 200 px of length the gap array still believed was a jump.
  //
  // The remainder is spent on the pad's width OUT OF THE FINAL GAP, and only
  // when the final gap can afford it. That keeps the last hop inside the band
  // and the landing as wide as the leftover allows.
  // ── THE SPARE LENGTH WIDENS THE LANDING, NOT THE LAST JUMP ──────────────
  //
  // The goal pad is anchored to the box edge, so its left edge — and therefore
  // the final gap — is determined by its WIDTH. Giving the spare to the pad
  // widens the landing and SHORTENS the final hop, which is exactly what the
  // band wants: the hop stays inside it and the landing grows. Adding the
  // spare to the gap array instead re-created the 592 px runaway.
  const best = { widths, rises, gaps, padExtra: 0 };

  // ── STEP 3: PLACE THE NODES ──────────────────────────────────────────────
  const nodes = [];
  // `makePiece` snaps from a centre, so a pad whose width is not a grid multiple
  // lands one step outside the box. The pads are re-anchored INSIDE it here,
  // which is the single place that guarantee is made.
  nodes.push(node(PAD_TAG, Math.ceil(left / GRID) * GRID, snap(floorY), startPadW()));
  let x = nodes[0].x + nodes[0].w;
  for (let i = 0; i < best.gaps.length; i += 1) {
    const isGoal = i === best.gaps.length - 1;
    // ── THE GOAL PAD TAKES WHATEVER IS LEFT ────────────────────────────────
    //
    // Not `goalPadW() + spare`: that kept the pad near 288 px and forced the
    // final hop to absorb the difference, which is where the 592 px jump came
    // from. The pad now grows into the leftover interior, so the last hop lands
    // wherever the budget put it and the LANDING is what gets wider. There is
    // always slack because the headroom-proportional fill cannot quite fill a
    // 16 px grid, and the goal is the right place for it.
    // The pad starts `gaps[i]` after the last foothold and runs to the box
    // edge, so the final hop is exactly the gap the rhythm chose and the pad is
    // everything that is left. Both cannot be wide without the course getting
    // longer, and the gap is the one the player has to read.
    const w = isGoal
      ? snap(Math.max(goalPadW(), right - (x + best.gaps[i])))
      : best.widths[i];
    const top = snap(floorY - best.rises[i].rise * HOP);
    // ── THE GOAL PAD IS PLACED FROM ITS GAP, NOT PINNED TO THE EDGE ────────
    //
    // This said `px = right - w` for the goal, which silently DISCARDED the
    // final hop's length: the builder could size gaps to a clean 304, 224, 224,
    // 304 and the goal would still land wherever the box edge put it, yielding
    // a 592 px last jump. The gap array was right and the placement ignored it,
    // which is why two rounds of tuning the distributer changed nothing.
    //
    // Placed from the gap instead, the course ends on the landing its rhythm
    // earned. `padExtra` is still applied to the pad's WIDTH, so leftover
    // interior length widens the landing rather than stretching a jump.
    // ── THE FINAL HOP TAKES THE SPACE THAT IS LEFT, NOT ITS NOMINAL GAP ────
    //
    // The last gap's length was computed from a budget that `padExtra` then
    // re-spent on the goal pad's WIDTH, so honouring the nominal gap pushed the
    // goal past the box (and, once clamped, back on top of the previous node).
    // Measured at level 9: node 5 spans to 1232 and the goal started at 1088 —
    // a 144 px overlap, on every seed, because the arithmetic could not add up.
    //
    // So the final hop is whatever remains between the last foothold and the
    // box edge, minus the pad. The pad WIDTH is derived first and the hop is
    // the remainder, which is the only order in which both can be true.
    // The goal pad is anchored to the box edge; its width IS its distance from
    // the previous foothold, so the final hop is `right - w - x` and cannot be
    // anything else. Earlier versions treated the gap and the pad width as
    // independent and produced a 592 px last jump beside 224 px ones.
    const px = isGoal ? Math.floor((right - w) / GRID) * GRID : snap(x + best.gaps[i]);
    nodes.push(node(PAD_TAG, px, top, w));
    x = nodes[nodes.length - 1].x + nodes[nodes.length - 1].w;
  }

  const goal = nodes[nodes.length - 1];
  // The gate is built from the SCENE'S OWN KIT. A hazard gate needs a `cutter`,
  // and twilight's kit is plinth + spring: a course that used a tag its scene
  // cannot build passed every gate and then failed on a real run. When the
  // scene lacks the element's piece, the gate degrades to the universal
  // `plinth`, so the level is still gated and still buildable everywhere.
  const gate = gateFor(shape.element.id, goal, floorY, left, right, kit);
  // ── THE INTERACTION LAYER (P4 d, §10) ──────────────────────────────────
  //
  // A course used to be a chain of plinths and nothing else, so the only verb was
  // "walk". The kit now owns real interactables; this places them on the route
  // so a player MEETS them: 2-4 pieces per course, chosen from the scene's own
  // kit, never blocking the required line (they sit beside a foothold or on its
  // face, and the validator still runs over the result).
  // Its OWN stream, seeded from the same numbers. Sharing `rng` made placement
  // depend on how many draws the foothold solver happened to make before it,
  // which is a coupling nobody wants: a change to gap tuning would silently
  // move every switch in the game.
  const interactions = interactionLayer(nodes, {
    kit, local: shape.local, seed,
    rng: mulberry(seed * 2246822519 + local * 3266489917 + 0x1d1e),
  });
  const pieces = [...nodes.map((nd) => nd.piece), ...gate.pieces, ...interactions];
  pieces.sort((a, b) => a.x - b.x || a.y - b.y);

  return Object.freeze({
    local: shape.local,
    element: shape.element,
    hops: nodes.length - 1,
    nodes: Object.freeze(nodes),
    gate,
    start: Object.freeze({ x: nodes[0].cx, y: nodes[0].top - 60 }),
    goal: Object.freeze({ x: goal.cx, y: goal.top - 60 }),
    pieces: Object.freeze(pieces),
    lane: Object.freeze({ x: lane.x, y: lane.y, w: lane.w, h: lane.h }),
  });
}

/**
 * ── THE INTERACTION LAYER ───────────────────────────────────────────────────
 *
 * Places 2-4 real interactables from the scene's own kit on a course, so a route
 * is not a walk down a corridor of identical plinths.
 *
 * ── THE RULE THAT KEEPS IT FAIR ─────────────────────────────────────────────
 *
 * An interactable is NEVER placed on the line between two footholds' surfaces —
 * it goes on a foothold's FACE (a switch on the side of a plinth, a conveyor
 * lying on top of one, a node floating in the air above one). That way the
 * mandatory jumps are unchanged by construction, and `courseProblems` is handed
 * a course it should always accept. A course whose required route depended on a
 * new mechanic would be one failed build away from unplayable.
 *
 * Placement is seeded and deterministic: a replay of a seed meets the same
 * switches in the same places.
 */
function interactionLayer(nodes, { kit = null, local = 1, seed = 7, rng = null } = {}) {
  if (!kit || !kit.length) return [];
  const rand = rng || (() => 0.5);
  const has = (tag) => kit.includes(tag);
  const out = [];

  // Which families this scene can offer.
  const offers = [];
  // A switch is a verb on its own — it toggles and it makes a sound. It is only
  // a GATE's key when the scene also has a gate, so the two are offered
  // separately: requiring both was leaving tokyo and synth with two families.
  if (has('switch')) offers.push('switch');
  if (has('conveyor')) offers.push('conveyor');
  if (has('vent')) offers.push('vent');
  if (has('node')) offers.push('node');
  if (has('phase_plate')) offers.push('phase_plate');
  if (has('brittle_wall')) offers.push('brittle_wall');
  if (has('cutter')) offers.push('cutter');
  if (!offers.length) return [];

  // §10 VV2 needs ≥ 3 DISTINCT families in every course, so the piece count is
  // never allowed below the number of families the scene can actually offer.
  // Early levels get exactly three; later ones get up to five.
  const want = 3 + Math.floor((Math.max(1, local) - 1) / 5);
  const count = Math.min(5, Math.max(3, want), Math.max(3, offers.length));
  // Interior nodes only: the start pad and the goal stay clean so the player is
  // never asked to learn a verb while landing.
  const interior = nodes.slice(1, Math.max(2, nodes.length - 1));
  if (!interior.length) return [];

  // EVERY OFFER GETS A TURN before any repeats. Picking independently from
  // `offers` produced four conveyors in one course — one verb wearing four
  // copies, which is the exact failure §10 VV2 exists to prevent. Cycling
  // guarantees a course shows as many DIFFERENT families as its scene can make,
  // up to the piece budget.
  const rotation = offers.slice();
  for (let i = 0; i < count; i += 1) {
    const node = interior[Math.floor(rand() * interior.length)];
    if (!node) continue;
    // ── THE FAMILY SEQUENCE IS THE DESIGN; THE SEED MOVES THE PLACEMENT ────
    //
    // Which families a course asks from is authored (the scene's kit, in kit
    // order). WHERE each one sits is seeded. Letting the seed pick the family
    // too made two seeds build different QUESTIONS, which the run test rejects
    // for exactly the right reason: a seed is a layout variation, not a
    // different course.
    const kind = rotation[i % rotation.length];
    const cx = node.piece.x + node.piece.w / 2;
    const top = node.piece.top;
    switch (kind) {
      case 'switch':
        // On the FACE of a plinth, below its top surface: reachable by a slash
        // without being something you stand on.
        out.push(makePiece('switch', cx + (rand() > 0.5 ? 60 : -60), top + 80, { w: 64, h: 64 }));
        break;
      case 'conveyor':
        // ON the foothold, not replacing it: a belt you land on and get carried by.
        out.push(makePiece('conveyor', cx, top - 24, { w: Math.min(node.piece.w, 320), h: 48, dir: rand() > 0.5 ? 1 : -1 }));
        break;
      case 'vent':
        // A column resting ON a foothold's face, not floating in the sky. The
        // first version put it 220 px above the platform, which at 844x390 put
        // 479 pieces inside the HUD band (CM3) — the band is where the top of
        // the course already is on a short viewport.
        out.push(makePiece('vent', cx, top - 140, { w: 160, h: 240 }));
        break;
      case 'node':
        // On the face of the foothold, where a jump already passes.
        out.push(makePiece('node', cx, top + 96, { w: 64, h: 64 }));
        break;
      case 'phase_plate':
        // A plate on the face, offset so plates in one course alternate.
        out.push(makePiece('phase_plate', cx, top + 120, { w: 160, h: 48, phaseOffset: (i % 2) * 90 }));
        break;
      case 'brittle_wall':
        // A wall beside a foothold: cuttable, and cutting it opens nothing that
        // the route requires.
        out.push(makePiece('brittle_wall', cx + 120, top + 100, { w: 48, h: 320 }));
        break;
      case 'cutter':
        out.push(makePiece('cutter', cx + 140, top + 40, { w: 160, h: 48 }));
        break;
      default:
        break;
    }
  }
  // Never let the layer push a piece outside the course box.
  const lo = nodes[0].piece.x;
  const hi = nodes[nodes.length - 1].piece.x + nodes[nodes.length - 1].piece.w;
  return out.filter((p) => p.x >= lo && p.x + p.w <= hi);
}

/**
 * ── THE SHAPE PROFILES (§13 archetypes, §11 K4/K6) ──────────────────────────
 *
 * Six silhouettes, each a legal chain of hops. `ate` is a percent-height of the
 * summit; the profile turns it into absolute rise levels and clamps every hop
 * so no node ever asks for more than `maxClimb` in one hop.
 *
 * A profile returns:
 *   at(i)      the rise (in hops) of interior node i, 0-based
 *   arrival    the rise of the goal pad
 *   id/name    for the blueprint and the atlas
 *
 * The profiles are ORDERED by how much they differ from a staircase, so that the
 * ladder can introduce them one at a time — a player meets STAIR, then ARCH, then
 * the rest, rather than all six in act 1.
 */
export const SHAPE_PROFILES = Object.freeze([
  Object.freeze({ id: 'stair', name: 'STAIRCASE', note: 'monotone ramp, arrives at the summit' }),
  Object.freeze({ id: 'arch', name: 'ARCH', note: 'up over an apex, drops to a low goal' }),
  Object.freeze({ id: 'terrace', name: 'TERRACE', note: 'two flats joined by one step' }),
  Object.freeze({ id: 'descent', name: 'DESCENT', note: 'starts high, steps down the whole way' }),
  Object.freeze({ id: 'bowl', name: 'BOWL', note: 'down into a basin, back up to high ground' }),
  Object.freeze({ id: 'spire', name: 'SPIRE', note: 'a flat run, then one sharp climb' }),
]);

/**
 * Which profile a level uses.
 *
 * Three rules fight here and all of them matter:
 *
 *   PROGRESSION — a player must meet STAIR first and the stranger shapes later,
 *                 so the unlocked set grows one profile every 3 levels.
 *   DISTINCTNESS — two levels in the same act must not share a silhouette+verb
 *                 signature (V8). A plain hash collided on 6 of 72 courses and
 *                 left acts at 10-11 of 12; a fixed stride was WORSE (9 of 12),
 *                 because the unlocked set grows and the stride aliases against
 *                 it.
 *   DETERMINISM  — a replay of a seed must build the identical course.
 *
 * The honest solution is not arithmetic, it is a choice: within an act, take the
 * unlocked profiles and pick the one that was used LONGEST AGO, ties broken by the
 * seed. That is a least-recently-used schedule, it is fully deterministic, and it
 * spreads the six shapes across the twelve courses of an act by construction
 * rather than by luck.
 */
// ── MEMO ───────────────────────────────────────────────────────────────────
//
// `profileAt` asks for every earlier level of the act and then RECURSES into
// itself for each of them, so deriving the schedule for 72 levels in order was
// quadratic: 30 ms for the atlas catalogue. The function is pure (its result
// depends only on `local` and `seed`), so the first answer is the answer
// forever. A memo makes the whole ladder linear and the atlas free.
//
// Seeded entries are separated because `seed` only breaks ties; today it does
// not change the result, but caching across seeds would be wrong the moment it
// does.
const PROFILE_MEMO = new Map();

export function profileAt(local, seed = 7) {
  const key = `${seed}:${Math.max(1, local | 0)}`;
  const hit = PROFILE_MEMO.get(key);
  if (hit !== undefined) return hit;
  const out = profileAtUncached(local, seed);
  PROFILE_MEMO.set(key, out);
  return out;
}

function profileAtUncached(local, seed = 7) {
  const n = Math.max(1, local | 0);
  // Levels 1-2 are always the staircase: the first thing a player meets must be
  // the plainest shape, so the new ones read as new.
  if (n <= 2) return 0;
  // One new profile every 2 levels, so an ACT (12 levels) meets all six. Every 3
  // was too slow: act 1 ends at level 12 with only four unlocked shapes, and 12
  // courses over 4 shapes cannot be distinct.
  const unlocked = Math.min(SHAPE_PROFILES.length, 1 + Math.floor((n - 1) / 2));

  // Walk back over this act's earlier levels and find the least recently used
  // unlocked profile. An act is 12 levels, so this looks back at most 11.
  const actStart = Math.floor((n - 1) / 12) * 12 + 1;
  const lastSeen = new Map();             // profile index -> most recent level
  for (let prev = actStart; prev < n; prev += 1) {
    if (prev <= 2) { lastSeen.set(0, prev); continue; }
    // Recurse through the same rule so the schedule is self-consistent.
    lastSeen.set(profileAt(prev, seed), prev);
  }
  let best = 0;
  let bestSeen = Infinity;
  for (let p = 0; p < unlocked; p += 1) {
    const seen = lastSeen.has(p) ? lastSeen.get(p) : -Infinity;
    if (seen < bestSeen) { bestSeen = seen; best = p; }
  }
  // Never repeat the immediately previous profile if another is available.
  const prevIdx = n > actStart ? profileAt(n - 1, seed) : -1;
  if (best === prevIdx && unlocked > 1) {
    for (let p = 0; p < unlocked; p += 1) {
      if (p !== prevIdx && !lastSeen.has(p)) { return p; }
    }
    for (let p = 0; p < unlocked; p += 1) {
      if (p !== prevIdx) return p;
    }
  }
  return best;
}

/**
 * Build the rise tables for a level.
 *
 * `summit` is the height the level EARNS (in hops) and `climbing` is how many
 * interior nodes exist. Every profile must spend the same summit: they differ in
 * where it sits, not how high it is, so difficulty stays on the ladder while the
 * silhouette changes.
 */
export function shapeProfiles(local, summit, climbing) {
  const S = Math.max(2, Math.min(8, summit | 0));
  const C = Math.max(1, climbing | 0);
  const clampStep = (arr, cap) => {
    const out = [];
    for (let i = 0; i < arr.length; i += 1) {
      const prev = i === 0 ? 0 : out[i - 1];
      // Never ask one hop for more than `cap`; hold the height instead.
      out.push(Math.max(0, Math.min(prev + cap, arr[i])));
    }
    return out;
  };
  const mk = (id, name, arr, arrival) => Object.freeze({
    id, name,
    at: (i) => arr[Math.max(0, Math.min(arr.length - 1, i | 0))] ?? 0,
    arrival: Math.max(0, Math.min(S, arrival | 0)),
    rises: Object.freeze([...arr]),
    length: arr.length,
  });

  // STAIR — the shipped ramp: linear from 0 to the summit over the interior.
  const stairArr = Array.from({ length: C }, (_, i) => Math.round(((i + 1) / C) * S));
  // ARCH — climb to an apex at the middle, then come back down; the goal is LOW.
  //
  // `sin` alone cannot express this at low resolution: at C=2 it samples 0 and 0
  // and the "arch" is a flat line, which is what shipped for a while. The apex is
  // therefore placed explicitly at the middle index and the sides taper from it,
  // so an arch is an arch at ANY node count — two nodes give [0, S], three give
  // [0, S, 0], five give [0, S, S, S, 0].
  const archArr = Array.from({ length: C }, (_, i) => {
    if (C === 1) return S;         // one interior node IS the apex; the goal is the drop
    if (C === 2) return i === 0 ? S : Math.round(S * 0.5);
    const mid = (C - 1) / 2;
    const dist = Math.abs(i - mid) / mid;          // 1 at the ends, 0 at the apex
    return Math.round((1 - dist) * S);
  });
  // TERRACE — one flat at 0 and one at the summit, with a single step between.
  const terraceArr = Array.from({ length: C }, (_, i) => (i < Math.ceil(C / 2) ? 0 : S));
  // DESCENT — the goal is at the BOTTOM; the interior starts high and steps down.
  // The first node is already high, which is a big first hop, so the step cap
  // spreads the climb over the opening hops instead of one leap.
  const descentArr = Array.from({ length: C }, (_, i) => Math.round(S * (1 - (i + 1) / C)) + (i === 0 ? S : 0));
  const descentArrCapped = clampStep(Array.from({ length: C }, (_, i) => Math.round(S * (1 - (i) / C))), 2);
  // BOWL — down into a basin at the middle, then back up to high ground.
  // The mirror of the arch, and it had the mirror bug: at C=2 both samples were
  // the rim, so the basin vanished. The depth is placed at the middle explicitly.
  const bowlArr = Array.from({ length: C }, (_, i) => {
    if (C === 1) return 0;         // one interior node IS the basin floor
    if (C === 2) return i === 0 ? 0 : Math.round(S * 0.5);
    const mid = (C - 1) / 2;
    const dist = Math.abs(i - mid) / mid;
    return Math.round(dist * S);
  });
  // SPIRE — flat until the last interior node, then the whole climb in one go.
  const spireArr = Array.from({ length: C }, (_, i) => (i >= C - 1 ? S : 0));

  return Object.freeze([
    mk('stair', 'STAIRCASE', clampStep(stairArr, 2), S),
    mk('arch', 'ARCH', clampStep(archArr, 2), 0),
    mk('terrace', 'TERRACE', clampStep(terraceArr, 2), S),
    mk('descent', 'DESCENT', descentArrCapped, 0),
    mk('bowl', 'BOWL', clampStep(bowlArr, 2), S),
    mk('spire', 'SPIRE', clampStep(spireArr, 2), S),
  ]);
}

/** The gate piece(s) that lock the goal behind the act's element. */
function gateFor(elementId, goal, floorY, left, right, kit = null) {
  const has = (tag) => !kit || kit.includes(tag);
  switch (elementId) {
    case 'rail': {
      // A rail the cube must land on and run along to reach the goal. It is a
      // thin solid, one hop below the goal, spanning the approach.
      // A RAIL is a long, thin, high run: built from `roof`, which is the kit's
      // own long-thin piece, so it is a real physics body and not a label.
      const p = makePiece(PAD_TAG, Math.max(-COURSE_W / 2 + 8, goal.x - 210), goal.top + HOP + 24, { w: 420, h: 48 });
      return Object.freeze({ kind: 'rail', pieces: [p], target: Object.freeze({ x: p.x + p.w / 2, y: p.y }) });
    }
    case 'launch': {
      // A spring directly under the goal: the goal is unreachable without it.
      // The spring sits ONE HOP below the goal, not half a spring-rise: a body
      // placed at goal.top + 583 lands outside the lane's floor band, which is
      // why the spring was reported missing from its own gate.
      if (!has('spring')) return shelfGate(goal);
      const p = makePiece('spring', goal.x - 160, goal.top + 24, { w: 96, h: 24 });
      return Object.freeze({ kind: 'spring', pieces: [p], target: Object.freeze({ x: p.x + p.w / 2, y: p.y }) });
    }
    case 'shelf': {
      // A shelf between the last two nodes: a wall to bank off.
      const p = makePiece('plinth', goal.x - HOP * 1.6, goal.top + 16, { w: 160, h: 160 });
      return Object.freeze({ kind: 'shelf', pieces: [p], target: Object.freeze({ x: p.x + p.w / 2, y: p.y }) });
    }
    case 'hazard': {
      // The hazard is a cutter on the approach — it blocks the naive line.
      if (!has('cutter')) return shelfGate(goal);
      const p = makePiece('cutter', goal.x - HOP * 0.9, goal.top + 8, { w: 160, h: 48 });
      return Object.freeze({ kind: 'hazard', pieces: [p], target: Object.freeze({ x: p.x + p.w / 2, y: p.y }) });
    }
    case 'crucible': {
      // All three, in sequence: a shelf, a cutter, and a spring on the goal.
      const shelf = makePiece('plinth', goal.x - HOP * 2.4, goal.top + 16, { w: 160, h: 160 });
      const cut = has('cutter') ? makePiece('cutter', goal.x - HOP * 1.1, goal.top + 8, { w: 160, h: 48 }) : makePiece(PAD_TAG, goal.x - HOP * 1.1, goal.top + 8, { w: 160, h: 48 });
      const spring = has('spring') ? makePiece('spring', goal.x - 160, goal.top + 24, { w: 96, h: 24 }) : makePiece(PAD_TAG, goal.x - 160, goal.top + 24, { w: 96, h: 24 });
      return Object.freeze({ kind: 'crucible', pieces: [shelf, cut, spring], target: Object.freeze({ x: spring.x + spring.w / 2, y: spring.y }) });
    }
    default:
      return Object.freeze({ kind: 'none', pieces: [], target: Object.freeze({ x: goal.cx, y: goal.top }) });
  }
}

/**
 * ── THE INSTRUMENT ──────────────────────────────────────────────────────────
 *
 * Every property the header claims, as a check that returns named problems
 * instead of throwing, so a test can report all of them at once.
 */
/**
 * The route's bounding box, in world space. Derived from the nodes here so the
 * camera, the atlas plate and the level diagram all measure the same rectangle;
 * `continuous-sectors.js` publishes this as `state.geometry.courseSpan`.
 */
export function courseSpanOf(course) {
  const nodes = course?.nodes;
  if (!Array.isArray(nodes) || !nodes.length) return null;
  const b = nodes.reduce((a, n) => ({
    x: Math.min(a.x, n.x), y: Math.min(a.y, n.top),
    r: Math.max(a.r, n.x + n.w), b: Math.max(a.b, n.top + n.h),
  }), { x: Infinity, y: Infinity, r: -Infinity, b: -Infinity });
  return { x: b.x, y: b.y, w: b.r - b.x, h: b.b - b.y };
}

export function courseProblems(course) {
  const problems = [];
  const nodes = course.nodes;
  if (nodes.length < 3) problems.push('a course needs at least 3 nodes');

  // ORIENTED: the goal must be a real distance forward of the start.
  if (course.goal.x - course.start.x < HOP * 2) problems.push('the goal is not forward of the start');

  // CHAINED: every hop is inside the reach envelope, using the GAP between the
  // two facing edges. Rising while that gap is wide is the failure mode this
  // whole module exists to prevent.
  for (let i = 1; i < nodes.length; i += 1) {
    const a = nodes[i - 1], b = nodes[i];
    const rise = a.top - b.top;
    const gap = b.x - (a.x + a.w);
    if (gap < 0) { problems.push(`node ${i} overlaps node ${i - 1}`); continue; }
    if (gap > REACH.down.maxRun) problems.push(`hop ${i}: gap ${Math.round(gap)} is wider than any grade`);
    if (!hopLegal(rise, gap)) problems.push(`hop ${i}: rise ${rise} over gap ${Math.round(gap)} is outside the reach envelope`);
  }

  // METERED: the route must ARRIVE high.
  //
  // A course rises monotonically and summits at its last interior node, with a
  // flat arrival onto the goal pad — the pad is pinned to the right edge so its
  // gap cannot be chosen, and a climb into it is a shape the design forbids.
  //
  // So the property that matters is the ARRIVAL HEIGHT, not a climb in the back
  // half: checked over the last nodes, it asks "did we get up the mountain",
  // which is what the level's difficulty is actually promising.
  if (course.local >= 7) {
    const summit = Math.min(...nodes.map((n) => n.top));
    const climbed = nodes[0].top - summit;
    if (climbed < HOP * 2) {
      problems.push(`level ${course.local} arrives only ${climbed}px above its start; it should summit two hops up`);
    }
  }

  // GATED: the level's element is physically present, in its gate and in the
  // course.
  //
  // ── WHAT "GATED" MEANS WHEN A SCENE LACKS THE PIECE ──────────────────────
  //
  // A hazard level wants a `cutter`, and twilight's kit is plinth + spring. The
  // builder DEGRADES such a gate to a shelf so the level is still gated and
  // still buildable in every scene — and the check used to demand the original
  // tag anyway, rejecting the level. That is wrong twice over: it made six of
  // twelve levels unbuildable in three scenes, and it confused "the scene
  // cannot make this piece" with "the level has no gate".
  //
  // The property checked is the one that matters: the gate EXISTS, it is made
  // of real pieces that are part of the course, and `gate.kind` names what it
  // actually is.
  if (course.element.locks) {
    if (!course.gate.pieces.length) problems.push(`level ${course.local} has no gate`);
    if (course.gate.kind === 'none') problems.push(`level ${course.local} is ungated`);
    for (const p of course.gate.pieces) {
      if (!course.pieces.includes(p)) problems.push(`level ${course.local}: a gate piece is not in the course`);
    }
  }

  // BOUNDED: nothing crosses the edge margin.
  for (const p of course.pieces) {
    if (p.x < course.lane.x + EDGE_MARGIN - 1 || p.x + p.w > course.lane.x + course.lane.w - EDGE_MARGIN + 1) {
      problems.push(`${p.tag} at x ${p.x} crosses the edge margin`);
      break;
    }
  }
  return problems;
}

/** A stable 32-bit integer hash, used for per-hop bias. */
function hash(a, b, c) {
  let h = (a | 0) * 374761393 + (b | 0) * 668265263 + (c | 0) * 2147483647;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** A shelf gate — the universal fallback, buildable from any scene's kit. */
function shelfGate(goal) {
  const p = makePiece(PAD_TAG, goal.x - HOP * 1.6, goal.top + 16, { w: 160, h: 160 });
  return Object.freeze({ kind: 'shelf', pieces: [p], target: Object.freeze({ x: p.x + p.w / 2, y: p.y }) });
}

/** Small deterministic PRNG. No Math.random anywhere in level authoring. */
function mulberry(a) {
  let t = a >>> 0;
  return function next() {
    t += 0x6d2b79f5;
    let r = t;
    r = Math.imul(r ^ (r >>> 15), r | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
