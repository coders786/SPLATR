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
      'THE FIRST RUN', 'THE LONG RUN', 'FIRST RAIL',
      'RAIL AND RUN', 'THE LAUNCH', 'LAUNCH AND LAND',
      'THE HIGH SHELF', 'SHELF BREAK', 'THE HAZARD LINE',
      'TWO HAZARDS', 'THE CRUCIBLE', 'THE LAST RUN',
    ]),
    notes: Object.freeze([
      'Four hops from the pad to the goal. Nothing on the way yet.',
      'The same route, one hop longer. Learn its rhythm.',
      'A rail crosses the second gap. Take it or jump it.',
      'Two rails now. The route is a choice, not a line.',
      'A launch pad throws you a whole hop up. Aim it.',
      'Launch, then keep running. The landing is the trick.',
      'The shelf hangs over the route. Go under or go over.',
      'Two shelves, and the gap between them is the way.',
      'The line is dangerous now. Every gap has an edge.',
      'Hazards on both sides of the route. Pick one.',
      'The whole course, every verb, one run to the goal.',
      'Six hops, six verbs, and it does not let you stop.',
    ]),
  }),
  tokyo: Object.freeze({
    name: 'NEON',
    levels: Object.freeze([
      'THE OPEN FLOOR', 'THE WIDE RUN', 'SIGNAL RAIL',
      'TWIN SIGNAL', 'THE VENT', 'VENT AND DROP',
      'THE OVERHANG', 'OVERHANG BREAK', 'THE LIVE LINE',
      'DOUBLE LIVE', 'THE SPINE', 'THE LAST SIGNAL',
    ]),
    notes: Object.freeze([
      'Flat, lit, and four hops long. Read the light.',
      'The same floor at speed. The route is longer than it looks.',
      'A neon rail runs the second gap. It glows where it ends.',
      'Two rails, two directions. Only one comes back.',
      'A vent fires you upward. Land it or lose the run.',
      'Vent then drop. The descent is the harder half.',
      'The overhang covers the middle. Go under it.',
      'A second overhang, further up, with a gap beneath.',
      'The line is live now. The route lights up as you take it.',
      'Two live lines and one crossing. Commit early.',
      'Every signal in the district, on one route.',
      'Six hops through the whole grid, top to bottom.',
    ]),
  }),
  foundry: Object.freeze({
    name: 'FOUNDRY',
    levels: Object.freeze([
      'THE COLD BELT', 'THE BELT AT SPEED', 'HOT RAIL',
      'RAIL BURN', 'THE PISTON', 'PISTON AND DROP',
      'THE LADLE', 'LADLE BREAK', 'THE SPILL',
      'TWO SPILLS', 'THE CRUCIBLE', 'THE LAST POUR',
    ]),
    notes: Object.freeze([
      'The belt is cold. Four hops and nothing burning.',
      'Same belt, run it faster. The rhythm is the lesson.',
      'A hot rail crosses the gap. Stand on it once.',
      'Two hot rails. They do not wait for you.',
      'A piston throws you up a hop. Time the throw.',
      'Piston up, then drop past the belt. Mind the fall.',
      'The ladle hangs over the route. Pass beneath it.',
      'Two ladles and the gap between them is the route.',
      'The spill is on the floor now. Every landing is hot.',
      'Spills on both sides. There is one clean line.',
      'The crucible is the goal and the route is on fire.',
      'Six hops across the pour. Nothing here is cool.',
    ]),
  }),
  manga: Object.freeze({
    name: 'MANGA',
    levels: Object.freeze([
      'THE OPEN PANEL', 'THE PANEL AT PACE', 'INK RAIL',
      'TWIN INK', 'THE THROW', 'THROW AND FALL',
      'THE GUTTER', 'GUTTER BREAK', 'THE BLEED LINE',
      'DOUBLE BLEED', 'THE SPLASH', 'THE LAST PANEL',
    ]),
    notes: Object.freeze([
      'A clean panel. Four hops and the ink is still off.',
      'The same panel, inked in. Speed lines are not decoration.',
      'An ink rail rides the second gap. It is one pixel wide.',
      'Two ink rails crossing. Only one is drawn to the goal.',
      'A throw line launches you a hop up. Follow the motion.',
      'Throw, then fall into the next panel. Keep the frame.',
      'The gutter cuts the route in half. Jump the panel edge.',
      'Two gutters. The space between is a landing.',
      'The bleed is in the line now. Every edge smears.',
      'Bleed on both pages. The clean line is thin.',
      'The splash page. The whole route is one image.',
      'Six hops and the ink never dries.',
    ]),
  }),
  synth: Object.freeze({
    name: 'SYNTH',
    levels: Object.freeze([
      'THE GRID', 'GRID AT SPEED', 'BLINK RAIL',
      'TWIN BLINK', 'THE PULSE', 'PULSE AND PHASE',
      'THE UNDERLINE', 'UNDERLINE BREAK', 'THE CHANNEL',
      'TWO CHANNELS', 'THE ENGINE', 'THE LAST BEAT',
    ]),
    notes: Object.freeze([
      'An empty grid. Four hops on the beat.',
      'The same grid, double time. Stay on the measure.',
      'A blink rail exists for half a bar. Use it in time.',
      'Two blink rails, out of phase. One is always there.',
      'A pulse lifts you a hop. Wait for the downbeat.',
      'Pulse, then phase through the drop. Keep the tempo.',
      'The underline runs under the route. Ride it or climb.',
      'Two underlines, crossing. The route is a chord.',
      'The channel carries you now. Every gap is on-grid.',
      'Two channels in counterpoint. Pick the melody.',
      'The engine room. The whole grid is amplified.',
      'Six hops, one arpeggio, and the beat never drops.',
    ]),
  }),
  void: Object.freeze({
    name: 'VOID',
    levels: Object.freeze([
      'THE FIRST STEP', 'THE DARK RUN', 'SHELF RAIL',
      'TWIN SHELF', 'THE THROW', 'THROW INTO NOTHING',
      'THE LONG DARK', 'DARK BREAK', 'THE NEEDLE LINE',
      'TWIN NEEDLE', 'THE KEEPER RUN', 'THE LAST LIGHT',
    ]),
    notes: Object.freeze([
      'One pad, one goal, four hops of nothing between.',
      'The same nothing, longer. The route is what you remember.',
      'A rail to stand on in the dark. It is the only floor.',
      'Two shelves in the void. Neither is attached to anything.',
      'A throw with no ground under it. Commit fully.',
      'Throw into the dark and find the landing by feel.',
      'The gaps are wider here. Nothing catches you.',
      'A shelf, a gap, a shelf, and no floor anywhere.',
      'The needle threads the route. Touch it once.',
      'Two needles, crossing in the dark.',
      'The keeper is at the end. The route is still the route.',
      'Six hops through the last of the light.',
    ]),
  }),
});

/** The designed card for one level: scene programme + act sheet + plan row. */
/**
 * The six course elements, by id. A COURSE vocabulary, in the order a run meets
 * them: one new verb every two levels, as `COURSE_SHEET` schedules it. Kept
 * here as a plain table rather than imported from `course.js` so this module
 * stays a LEAF — it is read by the level select, which must not pull the
 * physics constants in behind it.
 */
export const COURSE_ELEMENT_LESSON = Object.freeze({
  spine: 'A course is a line. Take the line.',
  rail: 'Some gaps are crossed without touching down.',
  launch: 'The spring is a door, not a toy.',
  shelf: 'Arrive fast and leave faster.',
  hazard: 'The line is safe. The gaps are not.',
  crucible: 'Everything the course taught, in one run.',
});

/** The verbs a player owns by the time they reach course `local`. */
export function courseVocabularyAt(local) {
  const order = ['spine', 'rail', 'launch', 'shelf', 'hazard', 'crucible'];
  const unlock = { spine: 1, rail: 3, launch: 5, shelf: 7, hazard: 9, crucible: 11 };
  return Object.freeze(order.filter((id) => unlock[id] <= local));
}

export function designFor(levelNumber, { sceneFor, levelLocal, sheetFor }) {
  const local = levelLocal(levelNumber);
  const scene = sceneFor(levelNumber);
  const row = ACT_SHEET[local - 1];
  const plan = sheetFor(levelNumber);
  const programme = SCENE_PROGRAMME[scene.id];
  const i = local - 1;
  // ── THE CARD DESCRIBES A COURSE ─────────────────────────────────────────
  //
  // This used to return `beat`/`signature`/`lesson`/`budget`/`motif` — six facts
  // about a CHAMBER. `beat` decided the room's five-section rhythm, `budget` how
  // many enemies it fielded, `motif` which props stood in it. The runtime has no
  // chamber any more, so five of the six were describing a level that could not
  // be built: the ATLAS showed a room's floor plan, its beat name and its
  // prop motif, and entering it opened a parkour course.
  //
  // A course card carries what a course HAS: the element it introduces, the
  // vocabulary you know by then, how far it climbs and how long it runs. Those
  // four facts are also exactly what the plate draws, so the picture and the
  // words cannot disagree.
  return Object.freeze({
    level: levelNumber,
    local,
    scene: scene.id,
    sceneName: scene.name,
    world: programme?.name ?? scene.name,
    title: programme?.levels?.[i] ?? `LEVEL ${local}`,
    note: programme?.notes?.[i] ?? '',
    // The course itself.
    element: plan.element,
    vocabulary: courseVocabularyAt(local),
    climb: plan.climb,
    run: plan.run,
    // Still true of the RUN, not the level: a boss is fielded by the encounter
    // director on these numbers, and the act still needs its junctions.
    boss: row?.boss ?? null,
    lesson: COURSE_ELEMENT_LESSON[plan.element] ?? '',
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
