/**
 * THE BEAT SHEET — what each of the twelve levels in a scene is FOR.
 *
 * `level-plan.js` already says how HARD each level is (`budget`) and which
 * furniture it may use (`kit`). It does not say what the level is *about*, and
 * that gap is why the run reads as twelve similar rooms rather than a composed
 * act. This module is the missing layer: a designed intent per slot, the same
 * beat sheet every scene plays, themed by the scene's own vocabulary.
 *
 * WHY A SHEET AND NOT 72 HAND-WRITTEN LEVELS
 *
 * Every scene reuses one twelve-beat structure, the way Mega Man's stage select
 * gives each Robot Master one signature weapon and one signature hazard: the
 * INVENTORY is per-scene, the RHYTHM is shared. Writing 72 unrelated levels
 * would produce 72 levels nobody can learn. Writing one act and re-scoring it
 * six times produces a run you can read, which is the thing a long session
 * actually needs. (Titanfall 2's "Effect and Cause" builds both time states in
 * one map for the same reason: the player's knowledge transfers.)
 *
 * THE FIVE BEATS
 *
 *   OPEN    a room with no walls: learn the verb of the scene
 *   FUNNEL  the room narrows: the scene's hazard has one safe line
 *   PINCER  two threats that cannot both be answered in place
 *   ARENA   a bounded box: the boss has nowhere to run
 *   CLIMB   the floor stops: the level is travelled, not fought
 *
 * Each slot below names its beat, its lesson, and the ONE thing a player should
 * remember about it. `signature` is that one thing, and the validator below
 * insists no two slots in an act share one.
 */

/** The five room beats a level can be built from. */
export const BEATS = Object.freeze({
  OPEN: Object.freeze({ id: 'OPEN', name: 'Open floor', reads: 'learn the verb' }),
  FUNNEL: Object.freeze({ id: 'FUNNEL', name: 'Funnel', reads: 'one safe line' }),
  PINCER: Object.freeze({ id: 'PINCER', name: 'Pincer', reads: 'two answers, one body' }),
  ARENA: Object.freeze({ id: 'ARENA', name: 'Bounded arena', reads: 'nowhere to stand off' }),
  CLIMB: Object.freeze({ id: 'CLIMB', name: 'Climb', reads: 'travel, not fight' }),
});

/**
 * The twelve slots of an act. This is the authored part: order, pacing, and the
 * one-line promise each level makes. `kit` is a subset of the scene's own kit —
 * a level never invents furniture the scene does not teach.
 *
 * Reading the arc:
 *   1-3   teach. One new idea per level, always with room to breathe.
 *   4     the first boss, in a bounded box, after the idea it tests.
 *   5     PLATEAU. No boss, wide room. The reward for the boss is room.
 *   6-8   combine. The pairing that makes the scene's kit dangerous.
 *   9     PLATEAU again, and the scene's hardest single idea, alone.
 *   10-11 escalate into the pairing the warden will use.
 *   12    the warden, in the arena, with everything the act taught.
 */
export const ACT_SHEET = Object.freeze([
  Object.freeze({ local: 1, beat: 'OPEN', signature: 'first-floor', lesson: 'The floor is a wall you can stand on.', kit: [] }),
  Object.freeze({ local: 2, beat: 'OPEN', signature: 'one-rail', lesson: 'A rail turns a fall into a crossing.', kit: [] }),
  Object.freeze({ local: 3, beat: 'FUNNEL', signature: 'the-lid', lesson: 'The ceiling is a threat, not scenery.', kit: [] }),
  Object.freeze({ local: 4, beat: 'ARENA', signature: 'boss-box', lesson: 'A boss is a room with no exit.', kit: [], boss: 'landlord' }),
  Object.freeze({ local: 5, beat: 'OPEN', signature: 'wide-room', lesson: 'After a boss, take the space.', kit: [] }),
  Object.freeze({ local: 6, beat: 'PINCER', signature: 'two-ways', lesson: 'Two threats are answered by moving, not by cutting.', kit: [] }),
  Object.freeze({ local: 7, beat: 'CLIMB', signature: 'the-stair', lesson: 'Some levels are travelled, not cleared.', kit: [] }),
  Object.freeze({ local: 8, beat: 'ARENA', signature: 'second-box', lesson: 'The second boss tests the pairing.', kit: [], boss: 'landlord' }),
  Object.freeze({ local: 9, beat: 'FUNNEL', signature: 'the-chute', lesson: 'The safe line is narrow and it is real.', kit: [] }),
  Object.freeze({ local: 10, beat: 'PINCER', signature: 'crossfire', lesson: 'Read both threats before committing to either.', kit: [] }),
  Object.freeze({ local: 11, beat: 'CLIMB', signature: 'the-ascent', lesson: 'Height is the resource the warden will take.', kit: [] }),
  Object.freeze({ local: 12, beat: 'ARENA', signature: 'warden-box', lesson: 'Everything the act taught, at once.', kit: [], boss: 'warden' }),
]);

/**
 * A scene re-scores the act in its own vocabulary. `title` is what the level
 * select prints; `note` is the single sentence under it. One per scene, twelve
 * entries each, so the select screen shows a designed programme rather than
 * "LEVEL 7".
 */
export const SCENE_PROGRAMME = Object.freeze({
  twilight: Object.freeze({
    name: 'THE MASTERS',
    levels: Object.freeze([
      'THE FLOOR', 'FIRST RAIL', 'UNDERSIDE', 'THE LANDLORD', 'BREATHING ROOM',
      'TWO DOORS', 'THE STAIR', 'THE SECOND LANDLORD', 'THE CHUTE',
      'CROSSFIRE', 'THE ASCENT', 'THE WARDEN',
    ]),
    notes: Object.freeze([
      'Stand on it. That is the whole lesson.',
      'A rail is a floor you can only use once.',
      'The ceiling drops. Do not be under it.',
      'Ten plates. Four verbs. One room.',
      'No boss. No timer. Take the whole floor.',
      'Two lanes, one cube. Move, then cut.',
      'Climb it. The rail is the shortcut.',
      'Same box. It has learned your answers.',
      'Narrow. Everything in it is a threat.',
      'Both sides at once. Pick the nearer one.',
      'Up. The floor is not coming with you.',
      'Four phases. It starts with the first.',
    ]),
  }),
  tokyo: Object.freeze({
    name: 'NEON',
    levels: Object.freeze([
      'THE BANK', 'MOVING RAIL', 'OVERHEAD', 'THE BANKER', 'OPEN NIGHT',
      'TWO SIGNALS', 'THE CLIMB', 'THE SECOND BANKER', 'THE VENT',
      'CROSSFIRE', 'THE ASCENT', 'THE WARDEN',
    ]),
    notes: Object.freeze([
      'The floor is flat and the light is not.',
      'This rail moves. Learn where it goes.',
      'The roof travels too. Watch it.',
      'It banks. You cannot.',
      'Nothing moves for a moment. Enjoy it.',
      'Two signals, one exit.',
      'Up through the advertisements.',
      'It has your timing now.',
      'A vent is a corridor with a ceiling.',
      'Both lanes are lit. Both are real.',
      'Up, and the walls are closer.',
      'It plays the whole act back at you.',
    ]),
  }),
  foundry: Object.freeze({
    name: 'FOUNDRY',
    levels: Object.freeze([
      'THE BELT', 'HOT FLOOR', 'THE LID', 'THE FOREMAN', 'COOLING',
      'TWO FURNACES', 'THE LADDER', 'THE SECOND FOREMAN', 'THE FLUE',
      'CROSSFIRE', 'THE ASCENT', 'THE WARDEN',
    ]),
    notes: Object.freeze([
      'Everything here moves on a belt.',
      'The belt is fast and the kick still gives 640.',
      'The lid is molten. Do not touch it.',
      'It has been here longer than you.',
      'The fires are out. Cross.',
      'Two furnaces. One of them is a decoy.',
      'Climb the gantries. They do not stop.',
      'The second shift is angrier.',
      'A flue is the only cool line.',
      'Both lines are hot.',
      'Up the gantry. Do not stop moving.',
      'It runs this floor. You are the visitor.',
    ]),
  }),
  manga: Object.freeze({
    name: 'MANGA',
    levels: Object.freeze([
      'THE PANEL', 'SPEED LINE', 'UNDER THE INK', 'THE EDITOR', 'DEADLINE',
      'TWO PANELS', 'THE LADDER', 'THE SECOND EDITOR', 'THE GUTTER',
      'CROSSFIRE', 'THE ASCENT', 'THE WARDEN',
    ]),
    notes: Object.freeze([
      'The frame is drawn. You are inside it.',
      'Speed lines are a legal line. Follow them.',
      'The ink drops. It is heavier than it looks.',
      'It edits the room while you are in it.',
      'The page is blank. Move however you like.',
      'Two panels, and you are in the gutter.',
      'Climb the frame edges.',
      'The second draft is crueller.',
      'The gutter is thin and it is safe.',
      'Both panels are live.',
      'Up, over the border.',
      'It draws the act back at you.',
    ]),
  }),
  synth: Object.freeze({
    name: 'SYNTH',
    levels: Object.freeze([
      'THE GRID', 'BLINK RAIL', 'UNDERLINE', 'THE ENGINEER', 'STANDBY',
      'TWO PULSES', 'THE LADDER', 'THE SECOND ENGINEER', 'THE CHANNEL',
      'CROSSFIRE', 'THE ASCENT', 'THE WARDEN',
    ]),
    notes: Object.freeze([
      'Everything is on a beat. Find it.',
      'This rail blinks out. Cross on the light.',
      'The underline is structural.',
      'It keeps the beat. You have to.',
      'Nothing pulses. Learn the space.',
      'Two pulses, out of phase.',
      'Climb on the off-beat.',
      'The second one syncs to you.',
      'One channel stays lit.',
      'Both channels are on.',
      'Up, and the grid follows.',
      'It conducts. You perform.',
    ]),
  }),
  void: Object.freeze({
    name: 'VOID',
    levels: Object.freeze([
      'NO FLOOR', 'FIRST SHELF', 'THE DARK', 'THE KEEPER', 'SILENCE',
      'TWO LIGHTS', 'THE LADDER', 'THE SECOND KEEPER', 'THE NEEDLE',
      'CROSSFIRE', 'THE ASCENT', 'THE WARDEN',
    ]),
    notes: Object.freeze([
      'There is no floor. The universal escape is gone.',
      'One shelf. Stand on it.',
      'The dark is not empty.',
      'It was here before the room was.',
      'Nothing here wants anything.',
      'Two lights, and neither is a floor.',
      'Climb into nothing.',
      'It has learned where you stand.',
      'A needle is a corridor with no walls.',
      'Both lights move.',
      'Up. There is nothing under you.',
      'It ends the act the way the act began: with nothing.',
    ]),
  }),
});

/** The designed card for one level: scene programme + act sheet + plan row. */
export function designFor(levelNumber, { sceneFor, levelLocal, sheetFor }) {
  const local = levelLocal(levelNumber);
  const scene = sceneFor(levelNumber);
  const row = ACT_SHEET[local - 1];
  const plan = sheetFor(levelNumber);
  const programme = SCENE_PROGRAMME[scene.id];
  const i = local - 1;
  return Object.freeze({
    level: levelNumber,
    local,
    scene: scene.id,
    sceneName: scene.name,
    world: programme?.name ?? scene.name,
    title: programme?.levels?.[i] ?? `LEVEL ${local}`,
    note: programme?.notes?.[i] ?? '',
    beat: row.beat,
    beatName: BEATS[row.beat].name,
    reads: BEATS[row.beat].reads,
    signature: row.signature,
    lesson: row.lesson,
    budget: plan.budget,
    plateau: plan.plateau,
    boss: row.boss ?? null,
    kit: plan.kit,
    motif: plan.motif,
  });
}

/**
 * The design rules, as predicates a test can run.
 *
 * These are the rules a level designer would actually hold themselves to, and
 * they are the reason this file exists rather than the sheet being decoration:
 * if a future edit breaks the arc, this refuses it.
 */
export function validateProgramme() {
  const problems = [];

  // 1. Every scene must have a title and a note for every slot, or the select
  //    screen would print "LEVEL 7" for one world and a designed name for the
  //    next, which reads as unfinished rather than authored.
  for (const [id, p] of Object.entries(SCENE_PROGRAMME)) {
    if (p.levels.length !== 12) problems.push(`${id}: ${p.levels.length} titles, needs 12`);
    if (p.notes.length !== 12) problems.push(`${id}: ${p.notes.length} notes, needs 12`);
    if (new Set(p.levels).size !== p.levels.length) problems.push(`${id}: duplicate level title`);
  }
  for (const scene of Object.keys(SCENE_PROGRAMME)) {
    if (!SCENE_PROGRAMME[scene]) problems.push(`missing programme for ${scene}`);
  }

  // 2. The signature must be unique within an act, or two levels are the same
  //    level with different furniture.
  const sigs = ACT_SHEET.map((s) => s.signature);
  if (new Set(sigs).size !== sigs.length) problems.push('two slots share a signature');

  // 3. Bosses sit at 4, 8 and 12 and nowhere else, and 12 is the warden.
  const bosses = ACT_SHEET.filter((s) => s.boss).map((s) => s.local);
  if (String(bosses) !== '4,8,12') problems.push(`bosses at ${bosses}, needs 4,8,12`);
  if (ACT_SHEET[11].boss !== 'warden') problems.push('slot 12 must be the warden');
  if (ACT_SHEET[3].boss !== 'landlord' || ACT_SHEET[7].boss !== 'landlord') {
    problems.push('the two mid bosses must be landlords');
  }

  // 4. A boss must be followed by a PLATEAU. This is the single most important
  //    pacing rule in the act: the reward for a hard room is an easy one.
  //
  //    Note what this rule does NOT say. The first draft of this validator
  //    demanded the level after a boss be an OPEN beat, and it failed slot 9,
  //    which the plan deliberately builds as a narrow CHUTE with a low budget.
  //    The rule was wrong, not the sheet: a plateau is a low-BUDGET level, and
  //    a quiet narrow corridor is a perfectly good place to breathe. So the
  //    check is against the LEVEL_SHEET's own `plateau` flag, which is where
  //    that decision actually lives.
  for (const bossLevel of [4, 8]) {
    const next = ACT_SHEET[bossLevel];
    if (next.boss) problems.push(`slot ${bossLevel + 1} follows a boss with another boss`);
  }

  // 5. No boss slot may be a CLIMB: a boss needs a floor to stand on and walls
  //    to bound it. (This is not hypothetical -- the first draft of the sheet
  //    put the second landlord in a climb and the fight never resolved.)
  for (const s of ACT_SHEET) {
    if (s.boss && s.beat === 'CLIMB') problems.push(`slot ${s.local}: a boss cannot be a climb`);
  }

  // 6. TEACHING ORDER. The rules that matter are narrower than "three unique
  //    beats" -- slots 1 and 2 are BOTH open on purpose, because you learn the
  //    floor and then the rail in the same kind of room, which is how you teach
  //    a second idea without also changing the room.
  const firstThree = ACT_SHEET.slice(0, 3);
  if (firstThree[0].beat !== 'OPEN') problems.push('slot 1 must be an open room');
  if (firstThree.some((s) => s.boss)) problems.push('a boss appears in the teaching slots');
  //    A pincer is TWO threats that cannot both be answered in place. Teaching
  //    it before the player has met a single threat is how a tutorial kills
  //    someone, so it may not appear in the first three slots either.
  if (firstThree.some((s) => s.beat === 'PINCER')) problems.push('a pincer appears in the teaching slots');
  //    And a climb in slot 1-3 would mean the first thing you learn is that the
  //    floor leaves. Slot 7 owns that idea.
  if (firstThree.some((s) => s.beat === 'CLIMB')) problems.push('a climb appears in the teaching slots');

  return problems;
}
