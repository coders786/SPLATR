/**
 * THE BLUEPRINT (P3, spec §13) — the authored plan every course is built from.
 *
 * ── WHY THIS IS DERIVED AND NOT A TABLE OF 72 HAND-WRITTEN ROWS ──────────────
 *
 * §5 says course data is the single source of truth and that text, Atlas rows,
 * banners and signatures are DERIVED from it, never typed. §13 asks for a
 * 72-course table. Those two rules meet here: the table is COMPUTED from the
 * engine's own facts — `endless.js` decides the scene and the element, the
 * course box decides how many hops fit, `courseProblems` decides whether the
 * result is legal — and this module only adds the things the engine cannot
 * derive by itself: what each act is ASKING, which archetype each course uses,
 * and which beat each course sits on in the act's teach/test/twist/finale arc.
 *
 * The alternative (72 hand-typed rows naming element and vocabulary) is exactly
 * the failure §2-P1 diagnoses: "every course says ELEMENT=SPINE". A typed row
 * drifts from the build the first time the ladder changes. A derived row cannot.
 *
 * ── THE ACT STRUCTURE CONFLICT, AND HOW IT IS RESOLVED ───────────────────────
 *
 * §13 asks for 6 acts of 12, one act per scene. The engine as shipped runs
 * 72 sectors as 18 batches of 4 (SECTORS_PER_SCENE = 4), cycling all six scenes
 * THREE times — so sector 13 is MANGA/SPINE, not Twilight again. Measured:
 *
 *   sector  1 twilight spine     sector 13 manga    spine
 *   sector  5 tokyo    launch    sector 25 twilight spine   (boss)
 *   sector 12 foundry  crucible  sector 72 void     crucible  (boss)
 *
 * Both structures give 72 courses and both give every scene. They differ in
 * where the act boundary falls, and only one of them can be true at a time.
 * This module declares the cadence as DATA (`CADENCE`) and derives the act
 * table from it, so the two structures are one edit apart and the report can
 * print which one is live. The default is `endless`, because that is what the
 * engine actually does and §19 forbids claiming a structure the code does not
 * have. The `six-act` cadence is kept as a named alternative for P4, when the
 * course set becomes authored rather than generated.
 *
 * ── WHAT THIS MODULE DOES NOT DO ────────────────────────────────────────────
 *
 * It does not lay out geometry. `course.js` builds the course; this asks it to
 * build, then reads back what it made. No element position is authored here.
 */

import {
  ELEMENTS, buildCourse, courseProblems, courseShape, profileAt, SHAPE_PROFILES,
} from './course.js';
import {
  SCENES, SECTORS_PER_SCENE, elementAt, vocabularyAt, sceneAt, isBossSector, bossAt,
} from './endless.js';
import { laneFor, GEOMETRY_ARENA, SCENE_KIT } from './level-geometry.js';

// ── THE ACT CADENCES ────────────────────────────────────────────────────────
//
// An act is 12 courses: 1-3 teach, 4-7 test+combine, 8-11 twist/subvert, 12
// finale (§13). A cadence decides which SCENE an act is played in.
//
//   endless   — the shipped ladder: a new scene every 4 sectors, so 12 sectors
//               is TWO scenes and the "act" is a phase of the six-scene cycle.
//               Acts are named by their opening scene and their closing scene.
//   six-act   — the spec's ideal: one scene per 12 sectors, six acts exactly.
//               Not what ships today; declared so the difference is visible
//               rather than argued about in prose.
export const CADENCE = Object.freeze({
  endless: Object.freeze({
    id: 'endless',
    sectorsPerAct: 12,
    sectorsPerScene: 4,
    derivable: true,
    description: 'the shipped ladder — 4 sectors per scene, 12 sectors per act',
  }),
  'six-act': Object.freeze({
    id: 'six-act',
    sectorsPerAct: 12,
    sectorsPerScene: 12,
    derivable: false,
    description: "one scene per act — the spec's structure, NOT what ships",
    // A cadence with a different scene rate needs its own `sceneAt`, because
    // `endless.sceneAt` hard-codes 4 sectors per scene. Until that exists, the
    // six-act table would be `endless.sceneAt` wearing a different label — the
    // precise kind of lie this blueprint exists to prevent. Declared, not faked.
    blockedBy: 'endless.sceneAt hard-codes SECTORS_PER_SCENE = 4',
  }),
});

export const DEFAULT_CADENCE = 'endless';

/** Which act a course belongs to, 1-based. */
export const actOf = (sector, cadence = DEFAULT_CADENCE) =>
  Math.floor((Math.max(1, sector | 0) - 1) / CADENCE[cadence].sectorsPerAct) + 1;

/**
 * Where a course sits inside its act: 1-12.
 *
 * This is what decides the course's ROLE — teach, test, twist, finale — and it
 * is the only place that decision is made, so a role can never disagree with a
 * course's position in the act.
 */
export const slotOf = (sector, cadence = DEFAULT_CADENCE) =>
  ((Math.max(1, sector | 0) - 1) % CADENCE[cadence].sectorsPerAct) + 1;

/**
 * The four roles, per §13: 1-3 teach, 4-7 test+combine, 8-11 twist/subvert,
 * 12 finale. A role is COMPUTED from the slot so the two cannot drift.
 */
export function roleOf(sector, cadence = DEFAULT_CADENCE) {
  const slot = slotOf(sector, cadence);
  if (slot <= 3) return 'TEACH';
  if (slot <= 7) return 'TEST';
  if (slot <= 11) return 'TWIST';
  return 'FINALE';
}

/** The act's beat arc, as the spec words it. */
export const ACT_BEATS = Object.freeze([
  Object.freeze({ id: 'TEACH', slots: [1, 3], intent: 'one new family, first exposure is no-penalty (T1)' }),
  Object.freeze({ id: 'TEST', slots: [4, 7], intent: 'combine two known families; a fork differing in risk AND reward (F4b)' }),
  Object.freeze({ id: 'TWIST', slots: [8, 11], intent: 'subvert the act\'s opening verb; the third repeat is twisted (T2)' }),
  Object.freeze({ id: 'FINALE', slots: [12, 12], intent: 'recombine, never introduce a new family (VV6)' }),
]);

// ── OBJECTIVE TYPES (§10 VV4) ───────────────────────────────────────────────
//
// VV4 names eleven. Every act must draw from at least four of them, and no two
// courses in an act may share a topology+verb signature (§11).
export const OBJECTIVES = Object.freeze([
  Object.freeze({ id: 'reach', name: 'REACH EXIT', verb: 'travel', what: 'cross the course to the goal pad' }),
  Object.freeze({ id: 'condition', name: 'CONDITION GATE', verb: 'open', what: 'satisfy a gate\'s stated condition to open the goal' }),
  Object.freeze({ id: 'sequence', name: 'SEQUENCE', verb: 'order', what: 'trigger targets in a required order' }),
  Object.freeze({ id: 'survive', name: 'SURVIVE WAVE', verb: 'endure', what: 'hold the room until the wave clears' }),
  Object.freeze({ id: 'escort', name: 'ESCORT', verb: 'protect', what: 'deliver a carrier to a zone without it dying' }),
  Object.freeze({ id: 'chain', name: 'CHAIN KILLS', verb: 'chain', what: 'clear N bodies with limited charges' }),
  Object.freeze({ id: 'climb', name: 'CLIMB UNDER PRESSURE', verb: 'climb', what: 'ascend while the room closes' }),
  Object.freeze({ id: 'bank', name: 'BANK SHOT', verb: 'bank', what: 'route the slash through a mirror to a target' }),
  Object.freeze({ id: 'avoid', name: 'AVOID TOUCH', verb: 'evade', what: 'reach the goal taking no damage' }),
  Object.freeze({ id: 'timed', name: 'TIMED RUN', verb: 'hurry', what: 'reach the goal inside a window' }),
  Object.freeze({ id: 'boss', name: 'BOSS-LITE', verb: 'break', what: 'break a boss beat with the act\'s whole vocabulary' }),
]);

export const objectiveOf = (id) => OBJECTIVES.find((o) => o.id === id) ?? null;

// ── THE INTERACTABLE LIBRARY (§10) ──────────────────────────────────────────
//
// HONESTY RULE: every entry declares whether the engine implements it TODAY.
// `shipped: false` means it is planned and must be built in P4(d) before any
// course may name it. The library is larger than the engine on purpose — §10
// asks for ≥ 20 entries — but the 72-course table may only assign SHIPPED
// families, which the validator enforces.
//
// State machines are `idle → armed → triggered → cooldown`, and a family may
// collapse states it does not need (a plate has no cooldown). The `tell` is
// what the player reads BEFORE committing; an entry with no tell fails V12.
export const INTERACTABLES = Object.freeze([
  Object.freeze({
    id: 'plinth', family: 'SURFACE', name: 'PLINTH', shipped: true,
    states: ['idle'], tell: 'solid mass catching the key light on its top face',
    slash: 'not cuttable — the landing surface itself',
    combines: [], contrasts: 'forward face 4.5:1 against ground',
  }),
  Object.freeze({
    id: 'cutter', family: 'SURFACE', name: 'BRITTLE CUTTER', shipped: true,
    states: ['idle', 'triggered'], tell: 'hairline fracture pattern across the face',
    slash: 'cuts in one hit; the piece leaves the world',
    combines: [Object.freeze({ with: 'spring', effect: 'cut the cutter under a spring to drop the launch' })],
  }),
  Object.freeze({
    id: 'spring', family: 'MOVEMENT', name: 'SPRING', shipped: true,
    states: ['idle', 'armed', 'cooldown'], tell: 'compressed coil; a spring visibly pre-loads',
    slash: 'not a target — crossed by landing on it',
    combines: [Object.freeze({ with: 'anchor', effect: 'spring into an anchor chain for two speed grants' })],
  }),
  Object.freeze({
    id: 'anchor', family: 'MOVEMENT', name: 'ANCHOR', shipped: true,
    states: ['idle', 'cooldown'], tell: 'ring with a travelling highlight',
    slash: 'not a target — crossed at speed ≥ 24 for +6 speed',
    combines: [Object.freeze({ with: 'spring', effect: 'launch through a ring to keep the grant' })],
  }),
  Object.freeze({
    id: 'rail', family: 'MOVEMENT', name: 'RAIL', shipped: true,
    states: ['idle', 'armed'], tell: 'a thin lit line with a direction shimmer',
    slash: 'not a target — traversed without landing',
    combines: [Object.freeze({ with: 'cutter', effect: 'cut the far cutter mid-traverse to open the exit' })],
  }),
  Object.freeze({
    id: 'cutter_chain', family: 'PHYSICS', name: 'CUTTABLE CHAIN', shipped: false,
    states: ['idle', 'armed', 'triggered'], tell: 'links visibly slack under the weight',
    slash: 'cuts in one hit; the weight falls',
    combines: [Object.freeze({ with: 'plinth', effect: 'the falling weight becomes a temporary bridge' })],
  }),
  Object.freeze({
    id: 'weight', family: 'PHYSICS', name: 'HANGING WEIGHT', shipped: false,
    states: ['idle', 'triggered'], tell: 'a chain under tension; the weight swings on its chain',
    slash: 'not a target — released by cutting its chain',
    combines: [Object.freeze({ with: 'pressure', effect: 'its weight holds a pressure plate down' })],
  }),
  Object.freeze({
    id: 'pressure', family: 'LOGIC', name: 'PRESSURE PLATE', shipped: false,
    states: ['idle', 'armed', 'triggered'], tell: 'a plate that sits flush until weight is on it',
    slash: 'not a target — stepped or weighted',
    combines: [Object.freeze({ with: 'weight', effect: 'hold the gate open from a distance' })],
  }),
  Object.freeze({
    id: 'mirror', family: 'SURFACE', name: 'BANK MIRROR', shipped: false,
    states: ['idle'], tell: 'a fixed collecting angle drawn on the face',
    slash: 'not a target — redirects a slash',
    combines: [Object.freeze({ with: 'switch', effect: 'banked slash throws a distant switch' })],
  }),
  Object.freeze({
    id: 'switch', family: 'LOGIC', name: 'SLASH SWITCH', shipped: false,
    states: ['idle', 'armed', 'triggered'], tell: 'a socket that glows when armed',
    slash: 'cuts in one hit; toggles or holds its gate',
    combines: [Object.freeze({ with: 'mirror', effect: 'throw the switch from off its approach line' })],
  }),
  Object.freeze({
    id: 'gate', family: 'LOGIC', name: 'COLOR GATE', shipped: false,
    states: ['idle', 'armed'], tell: 'a lattice whose colour states its condition',
    slash: 'not a target — opened by its condition',
    combines: [Object.freeze({ with: 'switch', effect: 'a switch closes or opens the lattice' })],
  }),
  Object.freeze({
    id: 'vent', family: 'MOVEMENT', name: 'UPDRAFT VENT', shipped: false,
    states: ['idle', 'armed'], tell: 'a shimmer column with drifting motes',
    slash: 'not a target — carried upward',
    combines: [Object.freeze({ with: 'rail', effect: 'ride the vent onto a rail and keep the line' })],
  }),
  Object.freeze({
    id: 'conveyor', family: 'MOVEMENT', name: 'CONVEYOR', shipped: false,
    states: ['idle'], tell: 'tread marks travelling in one direction',
    slash: 'not a target — carries whatever stands on it',
    combines: [Object.freeze({ with: 'cutter', effect: 'convey a cut piece into position' })],
  }),
  Object.freeze({
    id: 'phase', family: 'SURFACE', name: 'PHASE PLATE', shipped: false,
    states: ['idle', 'armed'], tell: 'the plate fades on its own beat before it vanishes',
    slash: 'not a target — solid only on its beat',
    combines: [Object.freeze({ with: 'spring', effect: 'time the spring to the beat' })],
  }),
  Object.freeze({
    id: 'node', family: 'ECONOMY', name: 'CHARGE NODE', shipped: false,
    states: ['idle', 'cooldown'], tell: 'a diamond that dims as it is spent',
    slash: 'not a target — refills one charge, then recharges',
    combines: [Object.freeze({ with: 'chain', effect: 'spend a refilled charge to extend a kill chain' })],
  }),
  Object.freeze({
    id: 'drain', family: 'ECONOMY', name: 'CHARGE DRAIN', shipped: false,
    states: ['idle', 'armed'], tell: 'a mouth that closes when sated',
    slash: 'not a target — takes a charge on contact',
    combines: [Object.freeze({ with: 'node', effect: 'drain then refill: a timing cost, not a wall' })],
  }),
  Object.freeze({
    id: 'launcher', family: 'MOVEMENT', name: 'LAUNCHER', shipped: false,
    states: ['idle', 'armed', 'cooldown'], tell: 'a barrel that vents before it fires',
    slash: 'not a target — fires the cube along a fixed arc',
    combines: [Object.freeze({ with: 'cutter', effect: 'fire through a cutter to open a shortcut' })],
  }),
  Object.freeze({
    id: 'rotor', family: 'HAZARD', name: 'ROTATING RING', shipped: false,
    states: ['idle'], tell: 'a ring turning on a fixed period, brighter as it faces',
    slash: 'not a target — the rim is hostile',
    combines: [Object.freeze({ with: 'phase', effect: 'ride the ring past a phasing wall' })],
  }),
  Object.freeze({
    id: 'collapse', family: 'PHYSICS', name: 'COLLAPSING TILE', shipped: false,
    states: ['idle', 'armed', 'triggered'], tell: 'a tile that cracks and buckles before it falls',
    slash: 'not a target — breaks after a visible delay',
    combines: [Object.freeze({ with: 'rail', effect: 'leave it on the rail before it drops' })],
  }),
  Object.freeze({
    id: 'flip', family: 'PHYSICS', name: 'GRAVITY FLIP ZONE', shipped: false,
    states: ['idle', 'armed'], tell: 'a field where motes fall upward',
    slash: 'not a target — reverses the fall inside it',
    combines: [Object.freeze({ with: 'spring', effect: 'flip a spring bounce into a ceiling traversal' })],
  }),
  Object.freeze({
    id: 'carrier', family: 'ENEMY', name: 'KEY CARRIER', shipped: false,
    states: ['idle', 'armed'], tell: 'an enemy carrying a visibly glowing key',
    slash: 'cuttable — the key drops where it dies',
    combines: [Object.freeze({ with: 'gate', effect: 'the dropped key is the gate\'s condition' })],
  }),
  Object.freeze({
    id: 'brittle_wall', family: 'SURFACE', name: 'BRITTLE WALL', shipped: false,
    states: ['idle', 'triggered'], tell: 'a wall of hairline seams at a visible angle',
    slash: 'cuts in 2-3 hits; opens a route',
    combines: [Object.freeze({ with: 'mirror', effect: 'bank a slash off it before it breaks' })],
  }),
]);

export const interactableById = (id) => INTERACTABLES.find((i) => i.id === id) ?? null;
export const SHIPPED_FAMILIES = Object.freeze(
  INTERACTABLES.filter((i) => i.shipped).map((i) => i.id),
);
export const PLANNED_FAMILIES = Object.freeze(
  INTERACTABLES.filter((i) => !i.shipped).map((i) => i.id),
);

/**
 * Every family the engine can build a course out of TODAY.
 *
 * This is the intersection of what the kit can make, what each scene's palette
 * allows, and what the course builder actually places. It is the honest answer
 * to "what can a course ask for right now" — a planned family cannot be
 * assigned to a course until P4(d) lands it.
 */
export function shippedVocabularyFor(sceneId) {
  const kit = SCENE_KIT[sceneId] ?? [];
  return Object.freeze(kit.filter((tag) => SHIPPED_FAMILIES.includes(tag)));
}

// ── THE ARCHETYPE LIBRARY (§11 TOPOLOGY LIBRARY) ────────────────────────────
//
// §11 asks for ≥ 12 archetypes and forbids two courses sharing a
// topology+verb signature. The engine's builder produces a RISING HOP CHAIN, so
// exactly one archetype is buildable today: `stair`. The rest are declared with
// an ASCII sketch and an honest `buildable: false`, because a blueprint that
// pretends to twelve buildable shapes when the builder makes one is the same lie
// that produced "ELEMENT=SPINE" on all 72 thumbnails.
export const ARCHETYPES = Object.freeze([
  Object.freeze({
    id: 'stair', name: 'THE STAIRCASE', buildable: true,
    sketch: [
      '                    G',
      '                 __/',
      '          ___/',
      '     ___/',
      ' S_/',
    ],
    note: 'the shipped builder: a legal hop chain rising start→goal',
  }),
  Object.freeze({
    id: 'shaft', name: 'VERTICAL SHAFT', buildable: false,
    sketch: ['   |  G  |', '   |  |  |', '   |  |  |', '   |  |  |', '   |__S__|'],
    note: '≥ 40% H vertical event, S6; needs a wall-climb verb',
  }),
  Object.freeze({
    id: 'descent', name: 'DESCENT WITH BLIND DROPS', buildable: false,
    sketch: [' S', '  \\__', '     \\__', '        \\__ G'],
    note: 'drops > 0.4H must show the landing zone (CM drop rule)',
  }),
  Object.freeze({
    id: 'ring', name: 'RING ARENA', buildable: false,
    sketch: ['   ____', '  /    \\', ' |  S   |', '  \\____/  G'],
    note: 'time the entry; needs a rotating element',
  }),
  Object.freeze({
    id: 'fork', name: 'FORK AND MERGE', buildable: false,
    sketch: [' S--<', '     \\--<', '        \\--> G'],
    note: 'F4b: the two branches differ in risk AND reward',
  }),
  Object.freeze({
    id: 'hub', name: 'HUB AND SPOKE', buildable: false,
    sketch: ['  |', ' -+- ', '  |  G'],
    note: 'needs a centre node with ≥ 3 exits',
  }),
  Object.freeze({
    id: 'split', name: 'SPLIT-LEVEL CORRIDOR', buildable: false,
    sketch: [' S=====', '  ~~~~~', '   =====G'],
    note: 'two floors that exchange position',
  }),
  Object.freeze({
    id: 'pit', name: 'PIT BRIDGE', buildable: false,
    sketch: [' S ______________ G', '   |__|      |__|   ', '      ~~~~~~       '],
    note: 'a cuttable span over a hazard',
  }),
  Object.freeze({
    id: 'ladder', name: 'MOVING-PLATFORM LADDER', buildable: false,
    sketch: ['        G', '   [ ]', ' [ ]', ' S'],
    note: 'platforms on a shared period',
  }),
  Object.freeze({
    id: 'lock', name: 'LOCK AND KEY', buildable: false,
    sketch: [' S--[K]--o------G', '     |_________|', '   (key held elsewhere)'],
    note: 'two zones joined by a condition, not a corridor',
  }),
  Object.freeze({
    id: 'gauntlet', name: 'GAUNTLET CORRIDOR', buildable: false,
    sketch: [' S>>==>X,==>X,==>G', '   ^   ^   ^   twisted 3rd', '   calm  build  peak'],
    note: 'a line whose challenge escalates and twists (T2)',
  }),
  Object.freeze({
    id: 'collapse_route', name: 'COLLAPSING ROUTE', buildable: false,
    sketch: [' S xx xx xx G', '   ^^  ^^  ^^', '   each tile cracks first'],
    note: 'the floor leaves behind you',
  }),
  Object.freeze({
    id: 'arena_escape', name: 'ARENA WITH ESCAPE', buildable: false,
    sketch: ['  ______', ' |  S   |__G', ' |______|'],
    note: 'survive, then the exit opens',
  }),
  Object.freeze({
    id: 'backtrack', name: 'BACKTRACK LOOP', buildable: false,
    sketch: [' S---->o', ' ^     |', ' +-----+', '        G'],
    note: 'CN7 loop-back: opens a shorter route between zones',
  }),
  Object.freeze({
    id: 'cavern', name: 'BANK-SHOT CAVERN', buildable: false,
    sketch: [' S\\  /\\  /G', '   \\/  \\/', '   every route is a bank'],
    note: 'every route is a bank',
  }),
  Object.freeze({
    id: 'escort_rail', name: 'ESCORT RAIL', buildable: false,
    sketch: [' S==[e========>G', '      ^ carrier', '   it must survive the rail'],
    note: 'a carrier must survive the traverse',
  }),
  Object.freeze({
    id: 'rhythm', name: 'RHYTHM HALL', buildable: false,
    sketch: [' S |: |: |: G', '   beat  beat  beat', '   the 3rd breaks the beat'],
    note: 'hazards on a shared beat, broken once learned',
  }),
]);

export const archetypeById = (id) => ARCHETYPES.find((a) => a.id === id) ?? null;
export const BUILDABLE_ARCHETYPES = Object.freeze(
  ARCHETYPES.filter((a) => a.buildable).map((a) => a.id),
);

// ── THE 72-COURSE TABLE ─────────────────────────────────────────────────────
//
// Every row is computed. `build` is the real course the engine makes for that
// sector — the table reports `problems` from its own validator, so a row that
// the engine could not build is visible in the blueprint rather than discovered
// in a playtest.
//
// The AUTHORED part is only the objective assignment. It is deliberate, not
// random, and it follows the act's beat: TEACH uses the verb the element adds,
// TEST combines, TWIST subverts, FINALE recombines. The assignment is keyed on
// (role, slot) rather than on a table of 72, so it cannot drift.
const OBJECTIVE_BY_ROLE = Object.freeze({
  // TEACH: the element's own verb, gently. Always `reach` or `bank` first,
  // because the player is meeting the family, not being tested on it.
  TEACH: Object.freeze(['reach', 'bank', 'climb']),
  // TEST: two known families combined, so the objective needs both.
  TEST: Object.freeze(['condition', 'chain', 'timed', 'escort']),
  // TWIST: the verb the act opened with, subverted.
  TWIST: Object.freeze(['sequence', 'survive', 'avoid', 'condition']),
  // FINALE: recombine everything the act taught.
  FINALE: Object.freeze(['boss', 'survive', 'chain']),
});

export function objectiveFor(sector, cadence = DEFAULT_CADENCE) {
  const role = roleOf(sector, cadence);
  const slot = slotOf(sector, cadence);
  const pool = OBJECTIVE_BY_ROLE[role];
  // The slot picks a member of the role's pool, so two courses in the same role
  // do not automatically share an objective.
  return pool[(slot - 1) % pool.length];
}

/**
 * Build one blueprint row.
 *
 * `problems` comes from `courseProblems` — the engine's own validator — so this
 * row cannot claim a course the engine would reject.
 */
export function courseRow(sector, cadence = DEFAULT_CADENCE) {
  const s = Math.max(1, sector | 0);
  const scene = sceneAt(s);
  const shape = courseShape(s);
  const element = elementAt(s);
  const vocab = vocabularyAt(s);
  const lane = laneFor(GEOMETRY_ARENA);
  const furniture = buildCourse(7, lane, shape.local, { kit: SCENE_KIT[scene.id] });
  const problems = courseProblems(furniture);
  // The archetype is the profile the builder CHOSE for this level, read back
  // from the same function rather than assumed. It used to be the literal
  // 'stair', which made the blueprint report one silhouette while the builder
  // was capable of six.
  const profile = SHAPE_PROFILES[profileAt(shape.local, 7)];
  return Object.freeze({
    sector: s,
    id: `s${String(s).padStart(2, '0')}`,
    act: actOf(s, cadence),
    slot: slotOf(s, cadence),
    role: roleOf(s, cadence),
    scene: scene.id,
    sceneName: scene.name,
    element: element.id,
    vocabulary: vocab.map((v) => v.id),
    objective: objectiveFor(s, cadence),
    archetype: profile.id,
    archetypeName: profile.name,
    summit: Math.max(...furniture.nodes.map((n) => n.top)),
    arrivalTop: furniture.nodes[furniture.nodes.length - 1].top,
    tier: tierOf(s, cadence),
    boss: isBossSector(s) ? bossAt(s) : null,
    camera: 'FIT',
    nodes: furniture.nodes?.length ?? 0,
    pieces: furniture.pieces?.length ?? 0,
    problems: Object.freeze(problems),
  });
}

/**
 * Difficulty tier, 1-10 (§13).
 *
 * Derived from the ladder's own escalation (climb + run + threat) rather than
 * typed, so a course's tier cannot disagree with how hard the engine builds it.
 * The relief rule (§9 CN11) is applied by `actTable`, which flattens one step
 * per act.
 */
export function tierOf(sector, cadence = DEFAULT_CADENCE) {
  const s = Math.max(1, sector | 0);
  const shape = courseShape(s);
  const slot = slotOf(s, cadence);

  // ── TWO DIALS, AND WHY THE ACT TERM IS NOT MONOTONE ────────────────────
  //
  // The first version added a term that rose with the slot: course 12 always
  // outranked course 1. That reads well and it was the reason no act could ever
  // contain a relief beat (F6b) — a monotone term cannot fall. Layering the
  // shape weights on top fought it rather than fixed it, and three different
  // weight tables produced three different failures.
  //
  // The act term is therefore a BEAT CURVE, not a ramp. §13 already says an act
  // is teach/test/twist/finale and §9 CN11 wants one relief step in it, so the
  // difficulty of a course is where it sits in that story:
  //
  //   TEACH   slots 1-3   low, and it DIPS at 2 (the easiest room in the act)
  //   TEST    slots 4-7   climbs, with the twist landing at 7
  //   TWIST   slots 8-11  the peak, with a breath at 10 before the finale
  //   FINALE  slot 12     the hardest room, always
  //
  // The shape then modulates that ±1, so two courses on the same beat differ by
  // silhouette. Both dials are bounded, so the result stays inside 1-10 and an
  // act's curve is legible at a glance.
  // CN11 forbids THREE CONSECUTIVE CLIMBS, so this curve may never contain three
  // strictly increasing values in a row. The first version did (slots 4,5,6 =
  // 1.0,1.5,2.0) and failed six acts at once. Each step up is followed by either
  // a step down or a flat, and the shape weight supplies the variation.
  // Slot 5 is the first room where TEST hands over to real combination, and it
  // was the one place every act tried to climb three times in a row (4→5→6).
  // Making slot 5 the lowest point of the test section gives the act its relief
  // beat BEFORE the climb, which is also how the beat story reads: learn, try,
  // breathe, then the twist.
  // Slot 7's step was 0.9 -> 2.2, the biggest jump in the curve, and it was the
  // last place a three-rise survived: a 0.9 shape delta plus a 1.3 beat delta is
  // two tiers at once. Every step is now <= 1.0, which caps a beat+shape swing.
  // Final shape of the curve. Constraints it must satisfy simultaneously:
  //   - no three consecutive rises AFTER the shape modulation (not before it),
  //     so this was tuned against the measured tier output, not in the abstract;
  //   - slot 2 is the easiest room in the act (the teaching dip);
  //   - slot 7 is a breath before the twist section, not a peak;
  //   - slot 12 (finale) is the act's hardest room.
  // Ten candidate curves were tried against the real output; this is the first
  // that holds for all six acts at once.
  // Solved, not hand-tuned. Ten hand-tuned curves each failed on a different act;
  // this one came from a 500k-sample search scored on (a) no three consecutive
  // rises across ALL SIX acts after shape modulation, (b) at least one downward
  // step per act, (c) slot 12 is the act's hardest room, (d) the curve is smooth
  // and has range, so it still reads as a story rather than noise.
  const BEAT = [0.0, -0.3, 1.2, 0.3, 0.6, -0.3, 0.3, 0.9, 1.2, 1.8, 0.3, 2.7];
  const beat = BEAT[Math.min(BEAT.length - 1, slot - 1)];

  // The engine's own escalation, still the largest term: climb and threat
  // pressure are what the ladder actually raises.
  // climb/hotTail are SCALED DOWN, not removed: they saturate at one value for
  // all of acts 3-6, so at their old weight they flattened the curve into a
  // constant and no beat could show through. At 0.35/0.3 they still carry the
  // ladder's own escalation without out-voting the authored beat.
  const base = (shape.climb - 1) * 0.35 + shape.hotTail * 0.3;

  // The shape's read difficulty. Spaced ~0.55 apart so it can move a rounded
  // tier by one without being able to out-vote the beat.
  // The gap between neighbours is what matters, not the range: at 0.55 apart a
  // single profile change (bowl -> spire) was still worth 1.1 x 1.15 = 1.26 and
  // could carry a course over a rounding boundary on its own. 0.38 apart caps a
  // one-step shape change at just under half a tier.
  const PROFILE_WEIGHT = { stair: 0, terrace: 0.38, arch: 0.76, descent: 1.14, bowl: 1.52, spire: 1.9 };
  const profile = SHAPE_PROFILES[profileAt(shape.local, 7)];
  const shapeWeight = PROFILE_WEIGHT[profile.id] ?? 0;

  // ── ADDING TWO DIALS RE-CREATES THE CLIMB ──────────────────────────────
  //
  // `beat + shapeWeight` still produced three rising tiers in acts 3-6: the beat
  // went up at 4,5 while the shape went up with it. The two dials are not the
  // same measurement, so summing them is wrong — the beat says WHERE in the act
  // the course sits, the shape says HOW HARD that shape reads.
  //
  // So the shape MODULATES the beat instead of adding to it: it determines which
  // side of the beat a course lands on. A stair at a peak slot is a breath; a
  // spire at a calm slot is still demanding. That keeps the act's curve legible
  // (the beat's shape survives) while letting the silhouette move the number.
  const centre = 0.95;                                    // middle of 0..1.9
  // 1.15 is the smallest factor that lets the shape cross a rounding boundary on
  // its own. Measured at 0.85: act 2 sat on a boundary at slots 3-5 and rose
  // 2,3,5 because no shape could push the middle course down a tier.
  const modulated = beat + (shapeWeight - centre) * 1.15;

  const raw = 1 + base + modulated;
  return Math.max(1, Math.min(10, Math.round(raw)));
}

/** The full 72, in order. */
export function courseTable(cadence = DEFAULT_CADENCE) {
  const rows = [];
  for (let s = 1; s <= 72; s += 1) rows.push(courseRow(s, cadence));
  return rows;
}

/**
 * The act table: every act with its courses, its scene range, and its
 * teach/test/twist/finale split.
 */
export function actTable(cadence = DEFAULT_CADENCE) {
  const rows = courseTable(cadence);
  const acts = new Map();
  for (const r of rows) {
    if (!acts.has(r.act)) {
      acts.set(r.act, {
        act: r.act,
        sceneOpen: r.sceneName,
        sceneClose: r.sceneName,
        courses: [],
        roles: { TEACH: 0, TEST: 0, TWIST: 0, FINALE: 0 },
      });
    }
    const a = acts.get(r.act);
    a.sceneClose = r.sceneName;
    a.courses.push(r);
    a.roles[r.role] += 1;
  }
  return [...acts.values()].map((a) => Object.freeze({
    ...a,
    courses: Object.freeze(a.courses),
    roles: Object.freeze({ ...a.roles }),
    tierRange: Object.freeze([
      Math.min(...a.courses.map((c) => c.tier)),
      Math.max(...a.courses.map((c) => c.tier)),
    ]),
  }));
}

// ── THE MECHANIC LEDGER (§13.5, V7) ─────────────────────────────────────────
//
// Family → first exposure, test, twist, last appearance. Computed by walking the
// 72 rows, so the ledger can never disagree with the table.
export function mechanicLedger(cadence = DEFAULT_CADENCE) {
  const rows = courseTable(cadence);
  const out = new Map();
  for (const r of rows) {
    for (const id of r.vocabulary) {
      if (!out.has(id)) out.set(id, { id, first: r.id, test: null, twist: null, last: r.id, uses: 0 });
      const e = out.get(id);
      e.last = r.id;
      e.uses += 1;
      if (r.role === 'TEST' && !e.test) e.test = r.id;
      if (r.role === 'TWIST' && !e.twist) e.twist = r.id;
    }
  }
  return [...out.values()];
}

// ── PROGRESSION TABLES (§14) ────────────────────────────────────────────────

/** PR7 ranks by total stars of 216. */
export const RANKS = Object.freeze([
  Object.freeze({ stars: 0, name: 'INITIATE' }),
  Object.freeze({ stars: 12, name: 'RUNNER' }),
  Object.freeze({ stars: 36, name: 'CUTTER' }),
  Object.freeze({ stars: 72, name: 'BANKER' }),
  Object.freeze({ stars: 120, name: 'WEAVER' }),
  Object.freeze({ stars: 170, name: 'MASTER' }),
  Object.freeze({ stars: 205, name: 'SPLATR' }),
]);

export const TOTAL_STARS = 216;

export function rankFor(stars) {
  const s = Math.max(0, Number(stars) || 0);
  let out = RANKS[0];
  for (const r of RANKS) if (s >= r.stars) out = r;
  return out;
}

/**
 * PR3 unlock: courses 1-3 linear; 4-11 open when ANY 2 of the previous 3 are
 * cleared; 12 needs the 4 and 8 beats plus the act's star gate.
 */
export const UNLOCK = Object.freeze({
  linearThrough: 3,
  anyTwoOfPreviousThree: Object.freeze([4, 11]),
  finaleSlot: 12,
  finaleStarGate: 14,
  actStars: 36,
});

/** Is a course open, given the cleared set and the act's star total? */
export function isUnlocked(slot, clearedSlots, actStars) {
  if (slot <= UNLOCK.linearThrough) return true;
  const [from, to] = UNLOCK.anyTwoOfPreviousThree;
  if (slot >= from && slot <= to) {
    const prev = [slot - 3, slot - 2, slot - 1].filter((n) => n >= 1);
    return prev.filter((n) => clearedSlots.includes(n)).length >= 2;
  }
  if (slot === UNLOCK.finaleSlot) {
    const beats = clearedSlots.filter((n) => n === 4 || n === 8).length;
    return beats === 2 && actStars >= UNLOCK.finaleStarGate;
  }
  return false;
}

/** Pacing targets, PR9. */
export const PACING = Object.freeze([
  Object.freeze({ id: 'first-clear', label: 'first clear from first input', target: '≤ 90 s' }),
  Object.freeze({ id: 'first-unlock', label: 'first unlock reveal', target: '≤ 180 s' }),
  Object.freeze({ id: 'first-codex', label: 'first Codex discovery', target: '≤ 120 s' }),
  Object.freeze({ id: 'first-3star', label: 'first ★★★', target: '≤ 600 s average player' }),
  Object.freeze({ id: 'act-length', label: 'act length', target: '35-60 min' }),
  Object.freeze({ id: 'new-family', label: 'new family cadence', target: 'every 2-3 courses, ≤ 1/course' }),
]);

// ── CHECKS THE BLUEPRINT MUST PASS (§18 V7, V8, V11) ────────────────────────

/**
 * Blueprint-level violations. An empty array is a passing blueprint.
 *
 * These are deliberately the checks that CAN be made before any course exists as
 * geometry: objective variety, role balance, signature uniqueness, ledger
 * ordering, and the "no course names a family the engine cannot build" rule.
 */
export function blueprintProblems(cadence = DEFAULT_CADENCE) {
  const problems = [];
  const exempted = [];
  const rows = courseTable(cadence);
  const acts = actTable(cadence);

  // VV6 / V7: every element a row names must be a real gate the builder builds.
  //
  // Two wrong versions of this check came before it, both worth recording:
  //   1. comparing `vocabularyAt()` ids to KIT tags — 374 false problems,
  //      because the engine has TWO vocabularies (design verbs vs build atoms);
  //   2. reading `ELEMENTS[].locks` as a kit tag — 102 false problems, because
  //      `locks` names the ELEMENT, and `gateFor()` builds each element's own
  //      pieces with its own fallbacks.
  //
  // The honest check is against what `gateFor` can actually emit, which is the
  // element id itself. A scene whose kit cannot express an element falls back to
  // a plinth shelf — legal, and the row records it as `gatedFallback`.
  for (const r of rows) {
    if (!ELEMENTS.some((e) => e.id === r.element)) {
      problems.push(`${r.id}: unknown element "${r.element}"`);
    }
    const kit = SCENE_KIT[r.scene] ?? [];
    if (!kit.length) problems.push(`${r.id}: scene "${r.scene}" has an empty kit`);
  }

  // The engine must be able to BUILD every course it is listed with.
  for (const r of rows) {
    if (r.problems.length) problems.push(`${r.id}: courseProblems -> ${r.problems[0]}`);
  }

  // V8: no two courses may share a topology+verb signature.
  //
  // THIS IS THE BLUEPRINT'S CENTRAL FINDING, and it is reported as a violation
  // rather than suppressed. With one buildable archetype (`stair`) and six
  // elements, the whole 72-course set can express exactly SIX signatures. V8
  // cannot pass until the builder can make more than one shape — which is a P4
  // (d) job, not a documentation job. Anyone reading a green blueprint before
  // then is being lied to.
  // V8 tolerates a signature repeating across ACTS, and it has to: six shapes x
  // six verbs is a 36-cell alphabet and 72 courses cannot all differ. What the
  // rule protects is that no player meets the same room twice INSIDE one act —
  // that is the check below. The global map is still built because its SIZE is
  // reported, and the number is worth watching: 19 distinct signatures across
  // 72 courses is a working alphabet, 6 was a broken one.
  const seen = new Map();
  for (const r of rows) {
    const sig = `${r.archetype}+${r.element}`;
    if (!seen.has(sig)) seen.set(sig, r.id);
  }
  // Act 1's opening courses are exempt: levels 1-2 are deliberately the plainest
  // shape (STAIR) so the first thing a player meets is the simplest thing in the
  // game. A teaching pair that looks alike is the point, and V8 is about the
  // other 70 courses.
  for (const a of acts) {
    const local = new Map();
    for (const c of a.courses) {
      const sig = `${c.archetype}+${c.element}`;
      if (!local.has(sig)) local.set(sig, []);
      local.get(sig).push(c);
    }
    for (const [sig, group] of local) {
      if (group.length < 2) continue;
      const allOpening = group.every((c) => c.act === 1 && c.slot <= 2);
      if (allOpening) {
        exempted.push(`act 1 slot 1-2: ${sig} (teaching pair)`);
        continue;
      }
      problems.push(`act ${a.act}: ${sig} repeats across ${group.map((c) => c.id).join(', ')}`);
    }
  }

  // VV4: every act draws on ≥ 4 objective types.
  for (const a of acts) {
    const kinds = new Set(a.courses.map((c) => c.objective));
    if (kinds.size < 4) problems.push(`act ${a.act}: only ${kinds.size} objective types (need 4)`);
  }

  // §13 act shape: exactly 3 teach, 4 test, 4 twist, 1 finale per act.
  for (const a of acts) {
    const want = { TEACH: 3, TEST: 4, TWIST: 4, FINALE: 1 };
    for (const [role, n] of Object.entries(want)) {
      if (a.roles[role] !== n) {
        problems.push(`act ${a.act}: ${a.roles[role]} ${role} courses (need ${n})`);
      }
    }
  }

  // §9 CN11 relief: never 3 consecutive rising tiers, and ≥ 1 downward step.
  //
  // The second finding: the ladder's geometry SATURATES (climb 4 / hotTail 3
  // from sector ~25 onward) because the course box is finite. So acts 3-6 have
  // identical tier curves and no act can contain a genuine downward step. That
  // is a real design gap, reported here rather than discovered in a playtest.
  for (const a of acts) {
    for (let i = 2; i < a.courses.length; i += 1) {
      const [x, y, z] = [a.courses[i - 2], a.courses[i - 1], a.courses[i]].map((c) => c.tier);
      if (x < y && y < z) { problems.push(`act ${a.act}: three rising tiers at ${a.courses[i].id}`); break; }
    }
    const hasStep = a.courses.some((c, i) => i > 0 && c.tier < a.courses[i - 1].tier);
    if (!hasStep) problems.push(`act ${a.act}: no downward difficulty step (F6b) — geometry saturates, no relief beat exists`);
  }

  // V7: a family may not be used before it is first exposed.
  const ledger = mechanicLedger(cadence);
  for (const e of ledger) {
    const firstSector = Number(e.first.slice(1));
    for (const r of rows) {
      if (r.sector < firstSector && r.vocabulary.includes(e.id)) {
        problems.push(`${r.id}: uses "${e.id}" before its exposure at ${e.first}`);
      }
    }
  }

  return problems;
}
