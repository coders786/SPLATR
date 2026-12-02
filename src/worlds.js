/**
 * WORLDS — the six places a run travels through, rebuilt with rules.
 *
 * ── WHAT THIS REPLACES ──────────────────────────────────────────────────────
 *
 * Two dead systems. The first was `SCENES` in endless.js: six palettes that a
 * run rotated through every four sectors. Each entry was `{id, name, blurb}` —
 * a colour and a sentence. It changed nothing about how the game played, so it
 * was deleted rather than kept, and for a while the game had exactly one arena.
 *
 * The second was the level-world backdrop art: five themed skylines
 * (tokyo/foundry/manga/synth/void) hand-drawn per world and reached only from a
 * deleted gallery. Also deleted.
 *
 * ── WHAT THIS IS ────────────────────────────────────────────────────────────
 *
 * A world is now a RULE, not a palette. Each one changes something the player
 * can feel in the first ten seconds:
 *
 *   gravity      how hard the cube falls. Ties the jump arc to the place.
 *   spring       the kick a floor/spring gives. A world can be a trampoline.
 *   friction     how much sideways speed survives a landing.
 *   air          drag in flight, i.e. how far a dash carries.
 *   furniture    which course pieces this world can build with.
 *   hazards      which extra encounters the director fields here.
 *
 * The palette is still here, because a world that plays differently should not
 * look identical — but colour is the LAST field, not the only one.
 *
 * ── THE SHAPE OF A RUN ─────────────────────────────────────────────────────
 *
 * A run is endless, so worlds cannot be authored levels. They CYCLE: four
 * sectors per world, all six, then lap back to the first with everything one
 * grade harder. `worldAt(sector)` is total for any depth and never returns
 * nothing — the old system's whole failure mode was a lookup that could miss.
 *
 * Everything here is a pure function of the sector number. No tables to fall
 * off the end of, no authored data to keep in sync.
 */

/**
 * One world: how it plays, and what it looks like.
 *
 * `gravity` and `spring` are MULTIPLIERS on the engine's own numbers, not
 * absolute values — the physics module owns the tuned baseline, and a world
 * scales it. That keeps a rebalance of the base game from silently making one
 * world unplayable.
 */
const defineWorld = (spec) => Object.freeze({
  ...spec,
  palette: Object.freeze(spec.palette),
  furniture: Object.freeze(spec.furniture),
  hazards: Object.freeze(spec.hazards),
});

/**
 * The six worlds, in travel order.
 *
 * Ordered by how much they ask of the player, because a run meets them in this
 * order every lap and the difficulty should read as a climb, not a shuffle.
 */
export const WORLDS = Object.freeze([
  defineWorld({
    id: 'lockworks',
    index: 0,
    name: 'THE LOCKWORKS',
    // The teaching world. Everything at 1.0 is the engine's own tune, so this
    // world is the reference the other five are measured against.
    gravity: 1.0,
    spring: 1.0,
    friction: 1.0,
    air: 1.0,
    blurb: 'Ground under you and a spring in the floor. Learn the rules here.',
    furniture: ['plinth', 'spring', 'switch', 'gate', 'node', 'cutter'],
    hazards: ['grunt', 'spike'],
    palette: {
      sky: ['#100f19', '#1b1525', '#1c1426'],
      far: '#241d33', mass: '#2f2740', edge: '#5d5470',
      ink: '#141020', light: '#a8a0c0', accent: '#e1c18a',
      glow: '#7b9aa8', ground: '#0b0a12',
    },
  }),

  defineWorld({
    id: 'neon',
    index: 1,
    name: 'RAIN DISTRICT',
    // Low gravity, high air: the world that rewards being off the floor. A
    // dash carries noticeably further here, which is the whole point.
    gravity: 0.82,
    spring: 1.05,
    friction: 0.94,
    air: 0.88,
    blurb: 'Lighter air. Your dash carries further than you think.',
    furniture: ['plinth', 'column', 'roof', 'anchor', 'conveyor', 'node', 'switch'],
    hazards: ['grunt', 'flyer', 'spike'],
    palette: {
      sky: ['#060f1c', '#12293a', '#0a1826'],
      far: '#173247', mass: '#1d3b52', edge: '#3f6b86',
      ink: '#07131f', light: '#8fd8e8', accent: '#8bdbe1',
      glow: '#5fb8cc', ground: '#04101a',
    },
  }),

  defineWorld({
    id: 'foundry',
    index: 2,
    name: 'THE EMBER WORKS',
    // Heavy gravity and a hard spring: short, sharp arcs. You land sooner and
    // come back up faster. Nothing floats here.
    gravity: 1.22,
    spring: 1.18,
    friction: 1.12,
    air: 1.06,
    blurb: 'Heavy. You fall fast and the floor throws you back hard.',
    furniture: ['plinth', 'spring', 'cutter', 'roof', 'brittle_wall', 'conveyor', 'switch'],
    hazards: ['grunt', 'brute', 'spike'],
    palette: {
      sky: ['#1c1010', '#3d2220', '#211314'],
      far: '#452a26', mass: '#553430', edge: '#8a5a4a',
      ink: '#1a0e0c', light: '#ffc084', accent: '#ffb579',
      glow: '#e07a4a', ground: '#120807',
    },
  }),

  defineWorld({
    id: 'ink',
    index: 3,
    name: 'INK DISTRICT',
    // Fast friction, low air: momentum is punished. Landings bite, dashes stop
    // short. The world that asks you to be deliberate rather than fast.
    gravity: 1.05,
    spring: 0.92,
    friction: 1.24,
    air: 1.18,
    blurb: 'Momentum is expensive here. Land, decide, then move.',
    furniture: ['plinth', 'roof', 'cutter', 'phase_plate', 'brittle_wall', 'node'],
    hazards: ['flyer', 'phantom', 'spike'],
    palette: {
      sky: ['#b1a694', '#d0c3aa', '#a89d8c'],
      far: '#a09689', mass: '#857d75', edge: '#625e5c',
      ink: '#3a383a', light: '#f0e6cc', accent: '#dfd0ad',
      glow: '#c9bda2', ground: '#8f8578',
    },
  }),

  defineWorld({
    id: 'synth',
    index: 4,
    name: 'AFTERGLOW',
    // The opposite of the foundry: very low gravity, very low spring. Long
    // slow arcs across a wide sky, which changes how you read the arena.
    gravity: 0.68,
    spring: 0.86,
    friction: 0.9,
    air: 0.8,
    blurb: 'Almost no gravity. Arcs stretch out and the sky is wide.',
    furniture: ['plinth', 'column', 'anchor', 'roof', 'vent', 'switch', 'node'],
    hazards: ['flyer', 'phantom', 'grunt'],
    palette: {
      sky: ['#120c22', '#3b1f45', '#1b1230'],
      far: '#3c2b48', mass: '#4a3360', edge: '#7c5f9c',
      ink: '#150e26', light: '#f1b0ca', accent: '#efa5d5',
      glow: '#b07ad0', ground: '#0d0818',
    },
  }),

  defineWorld({
    id: 'hollow',
    index: 5,
    name: 'THE HOLLOW',
    // The last world of a lap, and the hardest: heavy, fast, no air. It
    // recombines every furniture family as the closing test.
    gravity: 1.3,
    spring: 1.1,
    friction: 0.86,
    air: 1.24,
    blurb: 'The edge of everything. Everything the run taught, at once.',
    furniture: ['plinth', 'spring', 'roof', 'column', 'node', 'vent', 'phase_plate', 'brittle_wall'],
    hazards: ['brute', 'phantom', 'flyer', 'spike'],
    palette: {
      sky: ['#04050c', '#141529', '#070a16'],
      far: '#1e2038', mass: '#262b46', edge: '#4a5180',
      ink: '#080a14', light: '#b4c0ec', accent: '#aab6f0',
      glow: '#6a76b8', ground: '#03040a',
    },
  }),
]);

/** How many sectors a world holds before the run moves on. */
export const SECTORS_PER_WORLD = 4;

const atLeastOne = (n) => Math.max(1, Math.floor(Number(n) || 1));

/**
 * Which world a sector is played in. Total for any depth, cycles forever.
 *
 * Sector 1..4 -> lockworks, 5..8 -> neon, ... 21..24 -> hollow, 25 -> lockworks
 * again on lap 2, one grade harder (see `worldGrade`).
 */
export function worldAt(sector) {
  const i = Math.floor((atLeastOne(sector) - 1) / SECTORS_PER_WORLD);
  return WORLDS[i % WORLDS.length];
}

export const worldIdAt = (sector) => worldAt(sector).id;

/** How many full passes through all six worlds this sector represents. 1-based. */
export const lapAt = (sector) => 1 + Math.floor((atLeastOne(sector) - 1) / (SECTORS_PER_WORLD * WORLDS.length));

/** The world a sector's sector-within-world index, 0..SECTORS_PER_WORLD-1. */
export const phaseInWorld = (sector) => (atLeastOne(sector) - 1) % SECTORS_PER_WORLD;

/**
 * Difficulty grade, accumulated per lap. A world encountered on lap 2 is the
 * same PLACE but a harder GRADE — the rules are the same, the pressure is not.
 *
 * This is a multiplier on the director's own escalation, never a replacement:
 * `threatAt` in endless.js already climbs every sector, and this only sharpens
 * the world's own character as a lap goes round.
 */
export const worldGrade = (sector) => 1 + (lapAt(sector) - 1) * 0.18;

/**
 * The physics dials for a sector, already multiplied by the lap grade.
 *
 * Returned as one object so the caller reads it once per sector and never
 * re-derives: a world whose gravity is read from two places is a bug waiting.
 */
export function physicsAt(sector) {
  const w = worldAt(sector), grade = worldGrade(sector);
  return Object.freeze({
    world: w.id,
    // Gravity and spring do NOT scale with grade: they define the world's
    // identity, and a lap-3 foundry that suddenly feels like the hollow would
    // erase the thing that made it a different place. Grade moves pressure
    // (enemy count, damage), which is the director's job.
    gravity: w.gravity,
    spring: w.spring,
    friction: w.friction,
    air: w.air,
    grade,
  });
}

/** All six, for a UI that wants to show the run's travel. */
export const worldOrder = () => WORLDS.map((w) => w.id);
