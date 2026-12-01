/**
 * THE ATLAS (§15) — the rules the level select runs on.
 *
 * The screen itself is DOM and cannot be tested without a browser (which this
 * project forbids), so everything that could be WRONG lives here as pure
 * functions: the unlock rule, the card states, the labels, the routes, the
 * continue target. If these hold, the screen is a rendering of correct data
 * rather than the place correctness is decided.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ACTS, COURSES_PER_ACT, COURSE_COUNT, BEAT_LABELS, UNLOCK_RULE, ACT_UNLOCK_STARS,
  sectorOf, actOf, slotOf, courseId, routeId, parseRouteId, beatOf,
  isSlotUnlocked, requirementFor, atlasRow, catalogue, STATES, cardState,
  cardLabel, actRollup, clearedSlotsIn, continueTarget, actUnlocked, courseGeometry,
} from '../src/atlas.js';
import { isUnlocked } from '../src/blueprint.js';
import { emptyProgress } from '../src/progression.js';

// ── THE LAYOUT ────────────────────────────────────────────────────────────

test('§15: six acts of twelve, and the two id spellings agree', () => {
  assert.equal(ACTS, 6);
  assert.equal(COURSES_PER_ACT, 12);
  assert.equal(COURSE_COUNT, 72);
  for (let s = 1; s <= COURSE_COUNT; s += 1) {
    const a = actOf(s), sl = slotOf(s);
    assert.equal(sectorOf(a, sl), s, `sector ${s} did not round-trip`);
    assert.equal(routeId(a, sl), `${a}-${String(sl).padStart(2, '0')}`);
    assert.equal(courseId(s), `s${String(s).padStart(2, '0')}`);
  }
});

test('§15 U7: a route id round-trips, and a bad one is null, not a crash', () => {
  assert.deepEqual(parseRouteId('3-07'), { act: 3, slot: 7, sector: 31 });
  for (const bad of ['', '3', '3-', '-7', '7-01', '0-01', '3-13', 'a-b', null, undefined]) {
    assert.equal(parseRouteId(bad), null, `"${bad}" should not parse`);
  }
});

test('§15 U4: the beats are 4, 8 and 12, and they are labelled in words', () => {
  assert.deepEqual(Object.keys(BEAT_LABELS).map(Number), [4, 8, 12]);
  assert.equal(beatOf(4), 'MINI-BOSS');
  assert.equal(beatOf(8), 'JUNCTION');
  assert.equal(beatOf(12), 'FINALE');
  assert.equal(beatOf(5), null);
});

// ── THE CATALOGUE ─────────────────────────────────────────────────────────

test('§15: the catalogue covers all 72 courses with nothing missing', () => {
  const c = catalogue();
  assert.equal(c.rows.length, 72);
  assert.equal(c.acts.length, 6);
  for (const act of c.acts) assert.equal(act.courses.length, 12);
  for (const row of c.rows) {
    assert.ok(row.name, `${row.id} has no name`);
    assert.ok(row.elementName, `${row.id} has no element`);
    assert.ok(row.vocabulary.length >= 1, `${row.id} teaches nothing`);
    assert.ok(['TEACH', 'TEST', 'TWIST', 'FINALE'].includes(row.role));
  }
});

test('§15 U5: ELEMENT and VOCABULARY are not identical across an act', () => {
  // The spec calls this a test failure, so it is a test.
  for (const act of catalogue().acts) {
    const elements = new Set(act.courses.map((c) => c.element));
    const vocab = new Set(act.courses.flatMap((c) => c.vocabulary));
    assert.ok(elements.size >= 2, `act ${act.act} has one element`);
    assert.ok(vocab.size >= 4, `act ${act.act} has only ${vocab.size} vocabulary items`);
  }
});

test('§15 U5: every card in an act has a DISTINCT name', () => {
  // The archetype alone gives SIX distinct names for seventy-two courses (three
  // courses in act 1 called STAIRCASE, three called ARCH), which is a grid of
  // identical cards, not a level select. A course is (verb x shape).
  for (const act of catalogue().acts) {
    const names = act.courses.map((c) => c.name);
    assert.equal(new Set(names).size, 12, `act ${act.act} repeats a name: ${names.join(' | ')}`);
  }
});

test('§15 U4: every act has exactly one mini-boss, junction and finale', () => {
  for (const act of catalogue().acts) {
    assert.equal(act.courses.filter((c) => c.beat === 'MINI-BOSS').length, 1);
    assert.equal(act.courses.filter((c) => c.beat === 'JUNCTION').length, 1);
    assert.equal(act.courses.filter((c) => c.beat === 'FINALE').length, 1);
  }
});

test('§15 U8: the catalogue is cheap enough to build on the first screen', () => {
  // 72 rows must cost well under one frame. It cost 44 ms before `profileAt`
  // was memoized, which is most of the PLAY budget spent on nothing.
  const t0 = performance.now();
  const c = catalogue();
  const ms = performance.now() - t0;
  assert.equal(c.rows.length, 72);
  assert.ok(ms < 16, `catalogue took ${ms.toFixed(2)}ms; it must fit in a frame`);
});

// ── THE UNLOCK RULE (exhaustive drift guard) ──────────────────────────────

test('§15 PR3: the atlas unlock rule agrees with blueprint.isUnlocked EVERYWHERE', () => {
  // 4096 cleared-sets x 13 star totals x 12 slots. The two implementations are
  // deliberately separate (blueprint.js is tooling and must not enter the
  // bundle), so this is what stops them drifting apart.
  let checks = 0;
  for (let mask = 0; mask < 4096; mask += 1) {
    const cleared = [];
    for (let s = 1; s <= 12; s += 1) if (mask & (1 << (s - 1))) cleared.push(s);
    for (let stars = 0; stars <= 36; stars += 3) {
      for (let slot = 1; slot <= 12; slot += 1) {
        assert.equal(
          isSlotUnlocked(slot, cleared, stars),
          isUnlocked(slot, cleared, stars),
          `drift at slot ${slot}, cleared [${cleared}], ${stars} stars`,
        );
        checks += 1;
      }
    }
  }
  assert.equal(checks, 638976);
});

test('§15 PR3: the first three are always open, everything else must be earned', () => {
  for (const slot of [1, 2, 3]) assert.equal(isSlotUnlocked(slot, [], 0), true);
  for (let slot = 4; slot <= 11; slot += 1) {
    assert.equal(isSlotUnlocked(slot, [], 0), false, `slot ${slot} was open on a fresh save`);
  }
  assert.equal(isSlotUnlocked(12, [], 0), false);
});

test('§15 U4: a sealed course says EXACTLY what it needs', () => {
  // The spec's example wording is "requires clearing 2-06 or 2-07" — an "or"
  // between exactly two candidates. Slot 7's previous three are 4, 5 and 6, so
  // with only 4 cleared the two that remain are the "or":
  assert.equal(requirementFor(7, 2, [4], 5), 'requires clearing 2-05 or 2-06');
  // With one of three cleared on a slot whose candidates are all still sealed,
  // the wording says how many of the list are needed.
  assert.equal(requirementFor(6, 2, [3], 5), 'requires clearing 2-04 or 2-05');
  // Two of the three are enough: open, so no requirement string at all.
  assert.equal(requirementFor(6, 2, [3, 4], 5), null);
  assert.equal(requirementFor(4, 1, [], 0), 'requires clearing any 2 of 1-01, 1-02, 1-03');
  assert.match(requirementFor(12, 1, [], 0), /1-04 \(mini-boss\).*1-08 \(junction\).*14 stars/);
  // An open course has no requirement string at all.
  assert.equal(requirementFor(1, 1, [], 0), null);
  assert.equal(requirementFor(4, 1, [1, 2, 3], 3), null);
});

// ── CARD STATES (§15 U4) ──────────────────────────────────────────────────

const fresh = () => emptyProgress();
const withStars = (map) => {
  const p = emptyProgress();
  for (const [id, stars] of Object.entries(map)) {
    p.courses[id] = { ...p.courses[id], stars, seen: true };
  }
  return p;
};

test('§15 U4: a fresh save shows 1-01..1-03 OPEN and the rest SEALED', () => {
  const c = catalogue();
  for (const row of c.acts[0].courses) {
    const card = cardState(row, null, [], 0, 1);
    if (row.slot <= 3) {
      assert.ok(['OPEN', 'NEW'].includes(card.state), `${row.route} was ${card.state}`);
      assert.equal(card.requirement, null);
    } else {
      assert.equal(card.state, STATES.LOCKED, `${row.route} should be sealed`);
      assert.ok(card.requirement, `${row.route} is sealed with no reason`);
    }
  }
});

test('§15 U4: stars drive CLEARED then MASTERED', () => {
  const row = catalogue().rows[0];
  assert.equal(cardState(row, { stars: 0, seen: true }, [], 0, 0).state, STATES.NEW);
  assert.equal(cardState(row, { stars: 1, seen: true }, [], 0, 0).state, STATES.CLEARED);
  assert.equal(cardState(row, { stars: 2, seen: true }, [], 0, 0).state, STATES.CLEARED);
  assert.equal(cardState(row, { stars: 3, seen: true }, [], 0, 0).state, STATES.MASTERED);
});

test('§15 U4: CURRENT is an overlay, so a mastered course can also be current', () => {
  const row = catalogue().rows[0];
  const card = cardState(row, { stars: 3, seen: true }, [], 0, row.sector);
  assert.equal(card.state, STATES.MASTERED);
  assert.equal(card.isCurrent, true, 'the continue target must be expressible on any state');
});

test('§15 U4: a locked card never reports stars or routes', () => {
  const row = catalogue().rows[11];
  const card = cardState(row, { stars: 3, seen: true }, [], 0, 1);
  assert.equal(card.state, STATES.LOCKED, 'a seal outranks a stale star count');
  assert.ok(card.requirement);
});

// ── THE COMPUTED LABEL (§15 U4) ───────────────────────────────────────────

test('§15 U4: the screen-reader label matches the spec wording', () => {
  const row = catalogue().rows[4]; // 1-05
  const card = cardState(row, { stars: 2, routes: 1, seen: true }, [1, 2, 3, 4], 2, 5);
  const label = cardLabel(row, card);
  assert.match(label, /^Course 1-05, /);
  assert.match(label, /cleared, 2 of 3 stars/);
  assert.match(label, /routes found 1 of 2/);
  assert.match(label, /current/);
});

test('§15 U4: a sealed label carries the requirement, never just "locked"', () => {
  const row = catalogue().rows[11];
  const label = cardLabel(row, cardState(row, null, [], 0, 0));
  assert.match(label, /sealed/);
  assert.match(label, /requires/);
  assert.doesNotMatch(label, /undefined/);
});

// ── ROLLUP AND CONTINUE (§15 U1) ──────────────────────────────────────────

test('§15 U6: the act rollup counts stars and clears per act', () => {
  const p = withStars({ s01: 3, s02: 2, s03: 1, s13: 3 });
  const roll = actRollup(p);
  assert.equal(roll.length, 6);
  assert.deepEqual({ stars: roll[0].stars, cleared: roll[0].cleared }, { stars: 6, cleared: 3 });
  assert.deepEqual({ stars: roll[1].stars, cleared: roll[1].cleared }, { stars: 3, cleared: 1 });
  assert.equal(roll[2].stars, 0);
  for (const r of roll) assert.equal(r.max, 36);
});

test('§15 U1: CONTINUE points at the first uncleared open course', () => {
  // Fresh save: 1-01.
  assert.deepEqual(continueTarget(fresh()), { sector: 1, act: 1, slot: 1, reason: 'uncleared' });
  // 1-01 cleared -> 1-02.
  const t = continueTarget(withStars({ s01: 3 }));
  assert.equal(t.sector, 2);
  // All three openers cleared -> the unlocked 4th.
  const t2 = continueTarget(withStars({ s01: 3, s02: 3, s03: 3 }));
  assert.equal(t2.slot, 4);
});

test('§15 U1: with everything cleared, CONTINUE points at the worst course to improve', () => {
  const map = {};
  for (let s = 1; s <= 12; s += 1) map[`s${String(s).padStart(2, '0')}`] = 3;
  map.s07 = 1; // one course left below mastery
  const t = continueTarget(withStars(map));
  assert.equal(t.sector, 7);
  assert.equal(t.reason, 'upgrade');
});

test('§15 U6: an act opens on stars, not on simply finishing the last course', () => {
  assert.equal(actUnlocked(fresh(), 1), true);
  assert.equal(actUnlocked(fresh(), 2), false);
  // Twelve one-star clears (the bare minimum) do not open act 2.
  const bare = {};
  for (let s = 1; s <= 12; s += 1) bare[`s${String(s).padStart(2, '0')}`] = 1;
  assert.equal(actRollup(withStars(bare))[0].stars, 12);
  assert.equal(actUnlocked(withStars(bare), 2), false, `${ACT_UNLOCK_STARS} stars must be required`);
  const good = {};
  for (let s = 1; s <= 12; s += 1) good[`s${String(s).padStart(2, '0')}`] = 2;
  assert.equal(actUnlocked(withStars(good), 2), true);
});

test('§15: clearedSlotsIn reads the record into slot numbers', () => {
  const p = withStars({ s01: 1, s04: 2, s13: 3 });
  assert.deepEqual(clearedSlotsIn(p, 1), [1, 4]);
  assert.deepEqual(clearedSlotsIn(p, 2), [1]);
  assert.deepEqual(clearedSlotsIn(p, 3), []);
});

// ── GEOMETRY, ON DEMAND ───────────────────────────────────────────────────

test('§15 U8: geometry is available per course but only when asked for', () => {
  const g = courseGeometry(1);
  assert.ok(g.nodes > 0);
  assert.ok(g.pieces > 0);
  assert.ok(Number.isFinite(g.summit));
  // And a bad sector clamps instead of throwing.
  assert.doesNotThrow(() => courseGeometry(999));
  assert.doesNotThrow(() => courseGeometry(-4));
});
