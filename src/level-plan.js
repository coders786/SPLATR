/**
 * THE CADENCE — 12 levels per scene, and the Dimension Break that ends a scene.
 *
 * ── WHY THIS IS ITS OWN MODULE ────────────────────────────────────────────
 *
 * The shipped loop is five waves per dimension (`Math.floor((wave.number-1)/5)`
 * open-coded in two directors, five HUD pips, a breach on the fifth clear).
 * Changing that number to twelve is not a constant edit: the same arithmetic
 * appears in the director, the HUD, the fracture economy and the boss cadence,
 * and every copy is a place the numbers can disagree.
 *
 * So every one of those formulas lives here once, as a pure function of the
 * level number. Nothing in this file imports a renderer, a physics world, or
 * `state`; it can be exhaustively tested by enumerating 1..N, which is what
 * `test/level-plan.test.js` does.
 *
 * ── VOCABULARY ────────────────────────────────────────────────────────────
 *
 * `level` is the run-scoped counter (`state.wave.number`) — level 13 is the
 * first level of scene 2. `local` is 1..12 within a scene. `scene` is a world
 * (twilight, tokyo, …). `chapter` is a group of four levels inside a scene.
 *
 * "scene" here does NOT mean a guideboarding scene (`guideSceneFor`,
 * `scene-alt` in the customizer). Those are a different, older meaning; this
 * module never touches them.
 */

export const LEVELS_PER_SCENE = 12;

/** Four levels per chapter, three chapters per scene. */
export const LEVELS_PER_CHAPTER = 4;

/**
 * The six authored scenes, in the order they are earned.
 *
 * The old store sold exactly these six as the `world` cosmetic slot for
 * 3 000 CR. The store removal (plan Part 6) deletes that purchase; this order
 * is now earned purely by clearing twelve levels, so the only thing a player
 * can spend on a scene is attention.
 */
export const SCENE_ORDER = Object.freeze([
  Object.freeze({ id: 'twilight', name: 'TWILIGHT', blurb: 'The masters. Floor, rail, ceiling, brake.' }),
  Object.freeze({ id: 'tokyo', name: 'NEON', blurb: 'Moving rails. The bank vector goes relative.' }),
  Object.freeze({ id: 'foundry', name: 'FOUNDRY', blurb: 'The floor travels. The kick still gives 640.' }),
  Object.freeze({ id: 'manga', name: 'MANGA', blurb: 'Speed lines. The level pushes a legal line.' }),
  Object.freeze({ id: 'synth', name: 'SYNTH', blurb: 'Rails that blink out on a period.' }),
  Object.freeze({ id: 'void', name: 'VOID', blurb: 'No floor. Survive without the universal escape.' }),
]);

/** Levels 4, 8 and 12 raise a boss. Level 12's boss ends the scene. */
export const BOSS_LEVELS = Object.freeze([4, 8, 12]);

/** The scene-change level: clearing it starts the Dimension Break. */
export const BREAK_LEVEL = 12;

const atLeastOne = (n) => {
  const v = Math.floor(Number(n));
  return Number.isFinite(v) && v > 0 ? v : 1;
};

/** 0-based scene index. Level 1–12 → 0, 13–24 → 1, … */
export const sceneIndex = (n) => Math.floor((atLeastOne(n) - 1) / LEVELS_PER_SCENE);

/** Scene record for a level. Wraps: past six scenes it is the same worlds, remixed. */
export const sceneFor = (n) => SCENE_ORDER[sceneIndex(n) % SCENE_ORDER.length];

/** Scene id for a level (`'twilight'`, `'tokyo'`, …). */
export const sceneIdFor = (n) => sceneFor(n).id;

/**
 * 1-based lap of the six-scene set. Laps are the endless tail: lap 2 replays
 * the six signatures with every enemy's second verb already unlocked. It is
 * deliberately NOT called a difficulty tier — difficulty comes from the level
 * sheet, not from a multiplier.
 */
export const lapFor = (n) => 1 + Math.floor(sceneIndex(n) / SCENE_ORDER.length);

/** 1..12 within the current scene. */
export const levelLocal = (n) => ((atLeastOne(n) - 1) % LEVELS_PER_SCENE) + 1;

/** 1..3 within the scene (levels 1–4, 5–8, 9–12). */
export const chapterFor = (n) => 1 + Math.floor((levelLocal(n) - 1) / LEVELS_PER_CHAPTER);

/** True on 4, 8 and 12 of every scene. */
export const isBossLevel = (n) => BOSS_LEVELS.includes(levelLocal(n));

/** True exactly on level 12: the level whose clear runs the Dimension Break. */
export const isBreakLevel = (n) => levelLocal(n) === BREAK_LEVEL;

/**
 * Which boss a level raises: `'landlord'` on 4 and 8, `'warden'` on 12, else
 * null. The warden is per-scene, so it is the same body with a different
 * signature each scene (plan Part 5.7).
 */
export function bossFor(n) {
  const local = levelLocal(n);
  if (local === BREAK_LEVEL) return 'warden';
  return local === 4 || local === 8 ? 'landlord' : null;
}

/**
 * The Dimension Break flag, as the director sees it.
 *
 * This is the one function the director uses to decide whether a clear is an
 * ordinary level or the end of a scene. It returns a description rather than a
 * boolean so the HUD, the ritual and the save migration all read the same
 * object instead of re-deriving the numbers.
 */
export function breakFor(n) {
  const level = atLeastOne(n);
  const local = levelLocal(level);
  const index = sceneIndex(level);
  const from = sceneFor(level);
  const to = SCENE_ORDER[(index + 1) % SCENE_ORDER.length];
  return Object.freeze({
    level,
    local,
    due: local === BREAK_LEVEL,
    sceneIndex: index,
    from: from.id,
    to: to.id,
    /** The level number of the first level in the next scene. */
    next: level + 1,
    /** Lap of the outgoing and incoming scene, for the endless tail. */
    lap: lapFor(level),
    nextLap: lapFor(level + 1),
  });
}

/**
 * The HUD pip model: three chapters of four, with the last cell marked as the
 * break cell. Returned as data so `wave-ui.js` only renders.
 */
export function pipModel(n) {
  const local = levelLocal(n);
  return Object.freeze({
    total: LEVELS_PER_SCENE,
    local,
    chapters: 3,
    perChapter: LEVELS_PER_CHAPTER,
    breakAt: BREAK_LEVEL,
    chapter: chapterFor(n),
    scene: sceneFor(n).id,
    sceneName: sceneFor(n).name,
    lap: lapFor(n),
    boss: bossFor(n),
    isBreak: local === BREAK_LEVEL,
    cells: Object.freeze(
      Array.from({ length: LEVELS_PER_SCENE }, (_, i) =>
        Object.freeze({
          index: i + 1,
          passed: i + 1 < local,
          current: i + 1 === local,
          break: i + 1 === BREAK_LEVEL,
          boss: BOSS_LEVELS.includes(i + 1),
        }),
      ),
    ),
  });
}

/**
 * The strain/breach economy, in the same units the shipped fracture meter uses.
 *
 * `strain` is the persistent 0–100 crack (it keeps the shipped name so the save
 * migration is a rename, not a rewrite). `breach` counts the levels cleared
 * since the last Dimension Break, 0–12, and is what the pip bar's break cell
 * fills from. They move together: every clear feeds the meter a little and the
 * breach counter a lot, and the break itself pays the big lump.
 */
export const STRAIN_PER_LEVEL_CLEAR = 2.5;
export const BREACH_PER_LEVEL_CLEAR = 1;
export const STRAIN_PER_BREAK = 6;
export const BREACH_MAX = LEVELS_PER_SCENE;

/** Increment applied to the breach counter by one cleared level. */
export const breachAfterClear = (previous = 0) =>
  Math.min(BREACH_MAX, Math.max(0, Math.floor(Number(previous) || 0)) + BREACH_PER_LEVEL_CLEAR);

/** A Dimension Break resets the breach counter and pays its own strain. */
export const breachAfterBreak = () => 0;

/**
 * One-line labels for the HUD and the result page. Kept here so the same
 * sentence is used in the pip bar, the receipt and the break card.
 */
export function cadenceLine(n) {
  const local = levelLocal(n);
  const s = sceneFor(n);
  const boss = bossFor(n);
  if (local === BREAK_LEVEL) return `${s.name} ${local}/12 — DIMENSION BREAK`;
  if (boss) return `${s.name} ${local}/12 — ${boss.toUpperCase()}`;
  return `${s.name} ${local}/12`;
}

/**
 * The 12-level sheet, as the director walks it. This is data, not balance:
 * `budget` is the threat budget the encounter planner should field (the
 * plan's Appendix A ladder), and `plateau` marks the two breathing levels
 * (5 and 9) that follow a boss.
 *
 * Chunk 1 uses only `budget` and `plateau`. Later chunks read `kit`/`motif`.
 */
export const LEVEL_SHEET = Object.freeze(
  [
    { local: 1, budget: 7, plateau: false, motif: 'trampoline', kit: 'bare' },
    { local: 2, budget: 10, plateau: false, motif: 'carom', kit: 'rail' },
    { local: 3, budget: 10, plateau: false, motif: 'lid', kit: 'rail-ceiling' },
    { local: 4, budget: 12, plateau: false, motif: 'trampoline', kit: 'rail-ceiling', boss: 'landlord' },
    { local: 5, budget: 12, plateau: true, motif: 'post+carom', kit: 'brake' },
    { local: 6, budget: 14, plateau: false, motif: 'gate+trampoline', kit: 'brake' },
    { local: 7, budget: 15, plateau: false, motif: 'stair+well', kit: 'brake-spring' },
    { local: 8, budget: 17, plateau: false, motif: 'gate+well', kit: 'brake-spring', boss: 'landlord' },
    { local: 9, budget: 17, plateau: true, motif: 'chute', kit: 'angle' },
    { local: 10, budget: 18, plateau: false, motif: 'post+chute+racket', kit: 'angle' },
    { local: 11, budget: 22, plateau: false, motif: 'lid+chute+racket', kit: 'full' },
    { local: 12, budget: 34, plateau: false, motif: 'all', kit: 'full', boss: 'warden' },
  ].map(Object.freeze),
);

/** Sheet row for a level, by local index. */
export const sheetFor = (n) => LEVEL_SHEET[levelLocal(n) - 1];

/**
 * How many levels the authored programme contains: six scenes of twelve.
 *
 * A run is ENDLESS — the ladder keeps climbing past level 72 and laps the
 * scenes. This constant is the size of the DESIGNED programme, and it is what
 * the level select offers. Past it, the select stops rather than pretending to
 * have authored acts it does not.
 */
export const TOTAL_LEVELS = SCENE_ORDER.length * LEVELS_PER_SCENE;
