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
 * ── THE COURSE SHEET: TWELVE COURSES, NOT TWELVE ROOMS ────────────────────
 *
 * This replaced `LEVEL_SHEET`, which described twelve CHAMBERS. Its fields were
 * `budget` (how many enemies the room fields), `plateau` (a rest room), `motif`
 * (which props stand in it) and `kit` (which furniture it gets). Every one of
 * those is a fact about a room you SURVIVE, and the runtime stopped being rooms
 * when the course builder landed: `src/course.js` now authors a line from a
 * start pad to a goal with 4-6 hops between them.
 *
 * The sheet was the last place still describing the old thing, and it showed:
 * the ATLAS offered seventy-two sealed room floor-plans and every one of them
 * opened the same course-shaped fight.
 *
 * What a course needs to know is different, and shorter:
 *
 *   element    the verb this level introduces. One every TWO levels — the
 *              cadence asked for. `vocabularyAt` still exposes the full set the
 *              player knows by then, because a level 9 still uses rails.
 *   climb      how many hops the route climbs. This is the silhouette: a course
 *              that climbs 2 hops reads flat, one that climbs 6 reads tall.
 *   run        how many hops it is long, before level scaling adds more.
 *
 * It ALSO keeps `budget` and `plateau`, and that is deliberate: those two are
 * the FIGHT, not the route. The encounter planner fields `budget` enemies and
 * `SCENE_THREAT` scales it per act, which is how a level gets harder without
 * getting longer. Dropping them here broke seven tests in `scene-threat.test.js`
 * — the ladder is real balance data and no part of the course redesign was ever
 * entitled to delete it. Two columns, two concerns, one row per level.
 *
 * `TOTAL_LEVELS` is still 72 (6 scenes x 12) and a scene is still twelve
 * courses. What changed is that the twelve are now a PROGRAMME — each introduces
 * a verb and then reuses it — rather than eleven variations on one room.
 */
export const COURSE_SHEET = Object.freeze(
  [
    //     the COURSE              the FIGHT
    //  lvl  element     climb run  budget plateau
    { local: 1,  element: 'spine',    climb: 2, run: 4, budget: 7,  plateau: false },
    { local: 2,  element: 'spine',    climb: 2, run: 4, budget: 10, plateau: false },
    { local: 3,  element: 'rail',     climb: 3, run: 4, budget: 10, plateau: false },
    { local: 4,  element: 'rail',     climb: 3, run: 5, budget: 12, plateau: false },
    { local: 5,  element: 'launch',   climb: 4, run: 5, budget: 12, plateau: true  },
    { local: 6,  element: 'launch',   climb: 4, run: 5, budget: 14, plateau: false },
    { local: 7,  element: 'shelf',    climb: 5, run: 5, budget: 15, plateau: false },
    { local: 8,  element: 'shelf',    climb: 5, run: 6, budget: 17, plateau: false },
    { local: 9,  element: 'hazard',   climb: 6, run: 6, budget: 17, plateau: true  },
    { local: 10, element: 'hazard',   climb: 6, run: 6, budget: 18, plateau: false },
    { local: 11, element: 'crucible', climb: 6, run: 6, budget: 22, plateau: false },
    { local: 12, element: 'crucible', climb: 6, run: 6, budget: 34, plateau: false },
  ].map(Object.freeze),
);

/**
 * ── SCENE SCALING: WHY ACT 6 IS NO LONGER ACT 1 ───────────────────────────
 *
 * `LEVEL_SHEET` is one authored twelve-room ladder, and `sheetFor` returned it
 * for every scene. Measured across all 72 rooms:
 *
 *   L1  budget 7   ...  L12 budget 34
 *   L13 budget 7   ...  L24 budget 34      <- the ladder RESETS
 *   ...                                    <- five times, identical
 *
 * So a player who had cleared thirty-six rooms met the same seven enemies as
 * their first-ever room, and total difficulty peaked at exactly 34 six
 * separate times. What a scene changed was the background and the room
 * geometry; the threat never carried. That is the "progression is too fast /
 * too flat" report in numbers: a scene break feels like a wipe because it is
 * one, and no act is harder than the act before it.
 *
 * The fix keeps the authored ladder and scales it by scene. Scene 1 is the
 * tutorial ladder unchanged (1.00x) -- it teaches, so it must stay honest.
 * Each further act multiplies the fielded threat, so the same twelve-room
 * rhythm escalates instead of repeating:
 *
 *   scene 1  1.00x   budget  7 .. 34
 *   scene 2  1.15x   budget  8 .. 39
 *   scene 3  1.30x   budget  9 .. 44
 *   scene 4  1.45x   budget 10 .. 49
 *   scene 5  1.60x   budget 11 .. 54
 *   scene 6  1.75x   budget 12 .. 60
 *
 * The multiplier is applied to the BUDGET ONLY. `plateau`, `motif` and `kit`
 * are authored facts about the room and are untouched: level 5 and level 9
 * are still the breathing rooms in every act, because a rest stop that moves
 * is not a rest stop. Boss levels keep their authored budget floor so the
 * boss room never fields a smaller escort than the room before it.
 */

/** Threat multiplier for a scene index (0-based). Scene 1 is authored. */
export const SCENE_THREAT = Object.freeze([1, 1.15, 1.3, 1.45, 1.6, 1.75]);

/** Each full lap of the six scenes multiplies the field again. */
export const LAP_THREAT = 1.75;

/** Levels past the authored six scenes keep climbing, one step per lap. */
export const threatScaleFor = (n) => {
  /* The climb is MONOTONIC across the whole run, including past the authored
     six scenes. `sceneIndex` laps back to 0 after scene 6, so the base alone
     would drop a lap-2 player from 60 threats at L72 to 8 at L73 -- the same
     reset this fix exists to remove, one lap out. The lap factor is applied to
     the CONTINUOUS scene count instead, so L73 continues from L72. */
  const level = Math.max(1, Math.floor(Number(n)) || 1);
  const index = Math.max(0, sceneIndex(level));
  // Whole scenes already completed in this run. Level 1 is scene 0, so L73
  // (scene index 6) has completed six scenes and is one lap out.
  const completedScenes = Math.floor((level - 1) / LEVELS_PER_SCENE);
  const laps = Math.floor(completedScenes / SCENE_THREAT.length);
  const base = SCENE_THREAT[index % SCENE_THREAT.length];
  return base * Math.pow(LAP_THREAT, laps);
};

/**
 * Sheet row for a level, by local index, with the scene's threat scale folded
 * into `budget`. Every other field is the authored one, unchanged.
 *
 * Returns a frozen copy rather than the shared row: a caller that mutated
 * `sheet.budget` would silently rebalance the whole game.
 */
/**
 * The course a level number builds. Scene scaling does NOT live here: a course's
 * shape is authored (`climb`/`run`) and a later scene does not make the same
 * route longer, it makes the FIGHT on it harder. That scaling is
 * `threatScaleFor`, which the encounter director applies.
 *
 * (An earlier draft added a hop per lap using `lapFor(n)`. That function counts
 * SCENE laps — it returns 1 for all seventy-two designed levels and only moves
 * past them — so the branch was dead code that read as if it did something.
 * Deleted rather than left in place to mislead the next reader.)
 */
export const sheetFor = (n) => {
  const row = COURSE_SHEET[levelLocal(n) - 1];
  if (!row) return null;
  const scale = threatScaleFor(n);
  if (!row.budget || scale === 1) return row;
  return Object.freeze({ ...row, budget: Math.round(row.budget * scale) });
};

/**
 * How many levels the authored programme contains: six scenes of twelve.
 *
 * A run is ENDLESS — the ladder keeps climbing past level 72 and laps the
 * scenes. This constant is the size of the DESIGNED programme, and it is what
 * the level select offers. Past it, the select stops rather than pretending to
 * have authored acts it does not.
 */
export const TOTAL_LEVELS = SCENE_ORDER.length * LEVELS_PER_SCENE;
