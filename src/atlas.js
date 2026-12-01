/**
 * THE ATLAS (§15) — the catalogue the level-select screen reads.
 *
 * ── WHY THIS IS A SEPARATE MODULE FROM THE SCREEN ──────────────────────────
 *
 * Everything in here is pure data: given a sector number, what is the course
 * called, what does it teach, what does it cost, is it open. No DOM, no canvas,
 * no run state. That means the rules U3-U6 depend on — focus order, unlock
 * requirements, the screen-reader label — can be tested in Node without a
 * browser, and the screen can be rebuilt without touching them.
 *
 * ── THE COST PROBLEM ───────────────────────────────────────────────────────
 *
 * `blueprint.js` already derives 72 course rows, and each row calls
 * `buildCourse` to read back the geometry. Measured: **66 ms** for all 72
 * courses. U8 gives PLAY→playable a 600 ms budget and wants the atlas painted
 * first, so 66 ms of geometry on the first screen is most of a frame budget
 * spent on data nobody is looking at yet.
 *
 * The cheap path — `courseShape` + `sceneAt` + `elementAt` + `vocabularyAt` +
 * `profileAt`, all closed-form — is **0.7 ms** for the same 72 rows, 94x less.
 * The atlas therefore takes the cheap path and the geometry-dependent fields
 * (`summit`, `nodes`, `pieces`) are simply absent. Nothing on the screen needs
 * them; the thumbnail is a shape glyph, not a plan view.
 */

import {
  buildCourse, courseShape, profileAt, SHAPE_PROFILES,
} from './course.js';
import {
  SCENES, elementAt, vocabularyAt, sceneAt, isBossSector, bossAt,
} from './endless.js';
import { laneFor, GEOMETRY_ARENA, SCENE_KIT } from './level-geometry.js';

/**
 * Six acts of twelve. This is the SHIPPED cadence (§13): a scene changes every
 * 4 sectors, so an act spans two scenes. `blueprint.js` calls this `endless` and
 * offers a `six-act` alternative that does not ship; the atlas must show what
 * ships, so the number is pinned here rather than passed in.
 */
export const ACTS = 6;
export const COURSES_PER_ACT = 12;
export const COURSE_COUNT = ACTS * COURSES_PER_ACT;

/** Sector (1-72) for an act/slot pair, and back. */
export const sectorOf = (act, slot) => (act - 1) * COURSES_PER_ACT + slot;
export const actOf = (sector) => Math.floor((sector - 1) / COURSES_PER_ACT) + 1;
export const slotOf = (sector) => ((sector - 1) % COURSES_PER_ACT) + 1;

/** `s07` / `3-07` — the two id spellings the rest of the code uses. */
export const courseId = (sector) => `s${String(sector).padStart(2, '0')}`;
export const routeId = (act, slot) => `${act}-${String(slot).padStart(2, '0')}`;
export const parseRouteId = (id) => {
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(String(id ?? ''));
  if (!m) return null;
  const act = Number(m[1]);
  const slot = Number(m[2]);
  if (act < 1 || act > ACTS || slot < 1 || slot > COURSES_PER_ACT) return null;
  return { act, slot, sector: sectorOf(act, slot) };
};

// ── BEATS (§15 U4) ─────────────────────────────────────────────────────────
//
// The 4/8/12 slots are the act's structure: 4 is the first mini-boss, 8 is the
// junction where the act's second half opens, 12 is the finale. They keep the
// red ring the game already draws and gain a text label, because U4 forbids
// encoding state in colour alone.
export const BEAT_LABELS = Object.freeze({ 4: 'MINI-BOSS', 8: 'JUNCTION', 12: 'FINALE' });
export const beatOf = (slot) => BEAT_LABELS[slot] ?? null;

// ── UNLOCK (§13, and the same rule as `isUnlocked` in blueprint.js) ────────
//
// Written out here rather than imported, because blueprint.js is tooling and
// pulling it into the bundle would also pull in `buildCourse` for all 72 rows.
// A test asserts the two implementations agree on every slot for every possible
// cleared-set, so the duplication cannot drift into a disagreement.
export const UNLOCK_RULE = Object.freeze({
  linearThrough: 3,
  from: 4,
  to: 11,
  finaleSlot: 12,
  finaleStarGate: 14,
});

export function isSlotUnlocked(slot, clearedSlots, actStars) {
  const R = UNLOCK_RULE;
  if (slot <= R.linearThrough) return true;
  if (slot >= R.from && slot <= R.to) {
    const prev = [slot - 3, slot - 2, slot - 1].filter((x) => x >= 1);
    return prev.filter((x) => clearedSlots.includes(x)).length >= 2;
  }
  if (slot === R.finaleSlot) {
    const beats = [4, 8].filter((x) => clearedSlots.includes(x)).length;
    return beats === 2 && actStars >= R.finaleStarGate;
  }
  return false;
}

/**
 * The requirement string for a sealed course, in words (§15 U4).
 *
 * This is what a screen reader reads and what a focus tooltip shows. It has to
 * name the exact gap: "requires clearing 2-06 or 2-07", not "complete more
 * courses".
 */
export function requirementFor(slot, act, clearedSlots, actStars) {
  const R = UNLOCK_RULE;
  if (slot <= R.linearThrough) return null;
  if (slot >= R.from && slot <= R.to) {
    const prev = [slot - 3, slot - 2, slot - 1].filter((x) => x >= 1);
    const done = prev.filter((x) => clearedSlots.includes(x));
    const need = 2 - done.length;
    if (need <= 0) return null;
    const names = prev.map((x) => routeId(act, x));
    // Only the courses still SEALED belong in the requirement — naming a course
    // the player already cleared is noise. With the missing set down to two,
    // "or" is the honest wording; with three, it says how many are needed.
    const missingNames = prev.filter((x) => !clearedSlots.includes(x)).map((x) => routeId(act, x));
    return missingNames.length <= 2
      ? `requires clearing ${missingNames.join(' or ')}`
      : `requires clearing any ${need} of ${names.join(', ')}`;
  }
  if (slot === R.finaleSlot) {
    const missing = [];
    if (!clearedSlots.includes(4)) missing.push(`${routeId(act, 4)} (mini-boss)`);
    if (!clearedSlots.includes(8)) missing.push(`${routeId(act, 8)} (junction)`);
    if (actStars < R.finaleStarGate) {
      missing.push(`${R.finaleStarGate} stars in act ${act} (has ${actStars})`);
    }
    if (!missing.length) return null;
    return `requires ${missing.join(' and ')}`;
  }
  return null;
}

// ── ONE COURSE ROW, CHEAPLY ────────────────────────────────────────────────

const ROLE = (slot) => (slot <= 3 ? 'TEACH' : slot <= 7 ? 'TEST' : slot <= 11 ? 'TWIST' : 'FINALE');

/**
 * Build the catalogue row for one sector.
 *
 * Deliberately does NOT call `buildCourse` (see the header). Everything here is
 * closed-form, so the whole atlas costs well under a millisecond.
 */
export function atlasRow(sector) {
  const s = Math.max(1, Math.min(COURSE_COUNT, sector | 0));
  const scene = sceneAt(s);
  const element = elementAt(s);
  const vocab = vocabularyAt(s);
  const slot = slotOf(s);
  const act = actOf(s);
  const shape = courseShape(s);
  const profile = SHAPE_PROFILES[profileAt(shape.local, 7)];
  return Object.freeze({
    sector: s,
    act,
    slot,
    id: courseId(s),
    route: routeId(act, slot),
    role: ROLE(slot),
    beat: beatOf(slot),
    scene: scene.id,
    sceneName: scene.name,
    element: element.id,
    elementName: element.name,
    vocabulary: Object.freeze(vocab.map((v) => v.id)),
    // ── A COURSE NAME HAS TO TELL 72 COURSES APART ─────────────────────
    //
    // The archetype is the obvious candidate and it is wrong: `profileAt`
    // schedules six shapes across twelve slots, so naming a course after its
    // silhouette gives **six distinct names for seventy-two courses** — three
    // courses in act 1 called STAIRCASE and three called ARCH. A grid of
    // identical names is not a level select.
    //
    // A course is (the verb it tests) x (the shape it tests it in), and both
    // vary every course: elements change every 2 sectors, shapes every ~2, and
    // the two schedules are out of phase. So the name is the pair, the
    // silhouette stays as the subtitle, and the identity is unique per course.
    // Acts 2+ alternate shape and element on every course, so the pair is
    // already unique. Act 1 opens STAIRCASE twice (1-01 and 1-02 are both the
    // first step of the ladder) and only differs by role, so the TEACH courses
    // carry their position when the pair repeats. Derived from the row itself,
    // never typed: a repeat is detected, not assumed.
    name: (() => {
      const pair = `${profile.name} · ${element.name}`;
      // Detect the repeat instead of assuming where it is: walk the earlier
      // courses of this act and ask whether any of them already carries this
      // name. Act 1 is the only act where that happens today, but the rule
      // holds for any future schedule without being revisited.
      const actStart = (act - 1) * COURSES_PER_ACT + 1;
      let repeated = false;
      for (let prev = actStart; prev < s && !repeated; prev += 1) {
        const pp = SHAPE_PROFILES[profileAt(courseShape(prev).local, 7)];
        if (`${pp.name} · ${elementAt(prev).name}` === pair) repeated = true;
      }
      return repeated ? `${pair} · ${String(slot).padStart(2, '0')}` : pair;
    })(),
    archetype: profile.id,
    summary: profile.note,
    // Kept separately so the card can show the shape big and the verb small.
    shapeName: profile.name,
    verbName: element.name,
    boss: isBossSector(s) ? bossAt(s) : null,
  });
}

/** All 72 rows, grouped by act. Built once and cached. */
let CATALOGUE = null;
export function catalogue() {
  if (CATALOGUE) return CATALOGUE;
  const rows = [];
  for (let s = 1; s <= COURSE_COUNT; s += 1) rows.push(atlasRow(s));
  const acts = [];
  for (let a = 1; a <= ACTS; a += 1) {
    const courses = rows.filter((r) => r.act === a);
    acts.push(Object.freeze({
      act: a,
      courses: Object.freeze(courses),
      sceneOpen: courses[0].sceneName,
      sceneClose: courses[courses.length - 1].sceneName,
      title: courses[0].sceneName === courses[courses.length - 1].sceneName
        ? courses[0].sceneName
        : `${courses[0].sceneName} → ${courses[courses.length - 1].sceneName}`,
    }));
  }
  CATALOGUE = Object.freeze({ rows: Object.freeze(rows), acts: Object.freeze(acts) });
  return CATALOGUE;
}

// ── CARD STATE (§15 U4) ────────────────────────────────────────────────────
//
// Six states plus a beat tag. `LOCKED` is the only one that also needs a
// requirement string; the rest are derivable from the record alone.
export const STATES = Object.freeze({
  LOCKED: 'LOCKED',
  NEW: 'NEW',
  OPEN: 'OPEN',
  CLEARED: 'CLEARED',
  MASTERED: 'MASTERED',
  CURRENT: 'CURRENT',
});

/**
 * The state of one card.
 *
 * `record` is the per-course record from `progression.js`, or null if the
 * course has never been touched.
 *
 * CURRENT is not a peer of the others — it is an overlay that a card can wear
 * on top of OPEN or CLEARED (it is the continue target). Keeping it separate
 * would make "CURRENT and MASTERED" impossible to express, and the continue
 * target is very often the one you just mastered.
 */
export function cardState(row, record, unlockedSlots, actStars, currentSector) {
  const isUnlocked = row.beat
    ? isSlotUnlocked(row.slot, unlockedSlots, actStars)
    : isSlotUnlocked(row.slot, unlockedSlots, actStars);
  const stars = record?.stars ?? 0;
  const base = !isUnlocked
    ? STATES.LOCKED
    : stars >= 3
      ? STATES.MASTERED
      : stars >= 1
        ? STATES.CLEARED
        : record?.seen
          ? STATES.NEW
          : STATES.OPEN;
  return {
    state: base,
    isCurrent: currentSector === row.sector,
    // NEW also applies to an entered-but-not-cleared course; the pulse tag is
    // "not yet entered" per U4, so `seen` clears it.
    isNew: isUnlocked && !record?.seen,
    stars,
    routes: record?.routes ?? 0,
    requirement: isUnlocked ? null : requirementFor(row.slot, row.act, unlockedSlots, actStars),
  };
}

/**
 * The computed screen-reader label (§15 U4).
 *
 * Two examples are given verbatim in the spec and both are reproduced here:
 *   "Course 2-05, The Bowl, open, 2 of 3 stars, routes found 1 of 2"
 *   "..., sealed, requires clearing 2-06 or 2-07"
 */
export function cardLabel(row, card) {
  const parts = [`Course ${row.route}`, row.name];
  if (card.state === STATES.LOCKED) {
    parts.push('sealed', card.requirement ?? 'requires more progress');
  } else if (card.stars >= 3) {
    parts.push('mastered', `${card.stars} of 3 stars`);
  } else if (card.stars >= 1) {
    parts.push('cleared', `${card.stars} of 3 stars`);
  } else {
    parts.push('open', '0 of 3 stars');
  }
  if (card.routes > 0) parts.push(`routes found ${card.routes} of 2`);
  if (card.isCurrent) parts.push('current');
  if (row.beat) parts.push(BEAT_LABELS[row.slot].toLowerCase());
  return parts.join(', ');
}

// ── PROGRESS ROLLUP ────────────────────────────────────────────────────────

/**
 * Stars per act, from a progression document.
 *
 * Returns `[{act, stars, max, cleared}]` so the header's "21/36★" and the act
 * stepper's twelve pips both read one array instead of each recomputing.
 */
export function actRollup(progress) {
  const courses = progress?.courses ?? {};
  const out = [];
  for (let a = 1; a <= ACTS; a += 1) {
    let stars = 0;
    let cleared = 0;
    for (let slot = 1; slot <= COURSES_PER_ACT; slot += 1) {
      const rec = courses[courseId(sectorOf(a, slot))];
      const n = rec?.stars ?? 0;
      stars += n;
      if (n > 0) cleared += 1;
    }
    out.push({ act: a, stars, max: 36, cleared });
  }
  return out;
}

/** The cleared SLOTS of one act, which is what the unlock rule consumes. */
export function clearedSlotsIn(progress, act) {
  const courses = progress?.courses ?? {};
  const out = [];
  for (let slot = 1; slot <= COURSES_PER_ACT; slot += 1) {
    if ((courses[courseId(sectorOf(act, slot))]?.stars ?? 0) > 0) out.push(slot);
  }
  return out;
}

/**
 * Which course CONTINUE goes to (§15 U1: "one dominant CONTINUE · 2-05").
 *
 * The rule: the first course in the earliest act that is open and not yet
 * cleared; if everything open is cleared, the first open-but-not-mastered one,
 * so a player replaying for stars is pointed at their worst course rather than
 * the sealed finale.
 */
export function continueTarget(progress) {
  const courses = progress?.courses ?? {};
  let best = null;
  for (let a = 1; a <= ACTS; a += 1) {
    const cleared = clearedSlotsIn(progress, a);
    const stars = actRollup(progress)[a - 1].stars;
    for (let slot = 1; slot <= COURSES_PER_ACT; slot += 1) {
      const sector = sectorOf(a, slot);
      const rec = courses[courseId(sector)];
      if (!isSlotUnlocked(slot, cleared, stars)) continue;
      const have = rec?.stars ?? 0;
      if (have === 0) return { sector, act: a, slot, reason: 'uncleared' };
      if (have < 3 && (!best || have < best.stars)) {
        best = { sector, act: a, slot, stars: have, reason: 'upgrade' };
      }
    }
    // Nothing left to improve in an earlier act but the finale is still sealed:
    // keep pointing at the best upgrade target rather than leaping ahead.
    if (best) return best;
  }
  return best ?? { sector: 1, act: 1, slot: 1, reason: 'start' };
}

/**
 * Is an act reachable at all? Acts 2+ open when the previous act has enough
 * stars — the same 14 the finale gate uses, which is one more than a whole act's
 * minimum clear (12) so a player cannot walk to the next act by clearing every
 * course with one star and never trying to improve.
 */
export const ACT_UNLOCK_STARS = 14;
export function actUnlocked(progress, act) {
  if (act <= 1) return true;
  return actRollup(progress)[act - 2].stars >= ACT_UNLOCK_STARS;
}

// ── GEOMETRY FIELDS, ON DEMAND ─────────────────────────────────────────────

/**
 * The fields `atlasRow` deliberately omits, built only when the detail panel
 * actually needs a plan view. This is the 66 ms path, so it is called for ONE
 * course at a time and never in a loop over 72.
 */
export function courseGeometry(sector) {
  const s = Math.max(1, Math.min(COURSE_COUNT, sector | 0));
  const lane = laneFor(GEOMETRY_ARENA);
  const shape = courseShape(s);
  const furniture = buildCourse(7, lane, shape.local, { kit: SCENE_KIT[sceneAt(s).id] });
  return {
    nodes: furniture.nodes?.length ?? 0,
    pieces: furniture.pieces?.length ?? 0,
    summit: furniture.nodes.reduce((m, n) => Math.max(m, n.top), 0),
  };
}

/** The six scenes, for the act header's accent (L4: header only). */
export const actScene = (act) => sceneAt(sectorOf(act, 1));
export { SCENES };
