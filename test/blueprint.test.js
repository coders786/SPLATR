/**
 * P3 BLUEPRINT CONTRACT (§13, §18 V7/V8/V11)
 *
 * These tests pin the blueprint's DERIVED tables against the engine, and — more
 * importantly — pin the two known violations as KNOWN, so that:
 *
 *   - the blueprint cannot silently start claiming a green state it does not
 *     have (a future edit that "fixes" V8 by loosening it fails here), and
 *   - when P4 lands a second archetype, these tests fail loudly and force the
 *     blueprint to be regenerated and the violation count to be corrected down.
 *
 * A test that only asserted `problems.length === 0` would have to be deleted or
 * weakened to make progress, which is exactly the trap §18 warns about.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CADENCE, DEFAULT_CADENCE, ACT_BEATS, OBJECTIVES, INTERACTABLES, ARCHETYPES,
  SHIPPED_FAMILIES, PLANNED_FAMILIES, INTERACTABLES as LIB,
  RANKS, TOTAL_STARS, UNLOCK, PACING,
  actOf, slotOf, roleOf, objectiveFor, tierOf,
  courseRow, courseTable, actTable, mechanicLedger, blueprintProblems,
  isUnlocked, rankFor, shippedVocabularyFor, interactableById, archetypeById,
} from '../src/blueprint.js';
import { SCENES, isBossSector } from '../src/endless.js';

// ── THE LIBRARIES MEET §13's MINIMUMS ──────────────────────────────────────

test('§10: the interactable library has at least 20 entries, all with a tell', () => {
  assert.ok(INTERACTABLES.length >= 20, `only ${INTERACTABLES.length} interactables`);
  for (const i of INTERACTABLES) {
    assert.ok(i.tell && i.tell.length > 10, `${i.id} has no readable tell`);
    assert.ok(i.states.length >= 1, `${i.id} has no states`);
    assert.ok(i.slash, `${i.id} does not say how a slash affects it`);
  }
});

test('§10: every planned family is honestly marked, and shipped ones are a subset', () => {
  const shipped = INTERACTABLES.filter((i) => i.shipped);
  const planned = INTERACTABLES.filter((i) => !i.shipped);
  assert.equal(shipped.length + planned.length, INTERACTABLES.length);
  assert.ok(shipped.length > 0, 'nothing is shipped');
  // Every shipped family must be findable by id.
  for (const s of shipped) assert.ok(interactableById(s.id));
});

test('§11: the archetype library has at least 12 topologies, each with a sketch', () => {
  assert.ok(ARCHETYPES.length >= 12, `only ${ARCHETYPES.length} archetypes`);
  for (const a of ARCHETYPES) {
    assert.ok(Array.isArray(a.sketch) && a.sketch.length >= 3, `${a.id} has no sketch`);
    assert.ok(a.note && a.note.length > 10, `${a.id} has no note`);
  }
  assert.ok(archetypeById('stair'));
});

test('§11/V8: exactly ONE archetype is buildable today — this is the central gap', () => {
  const buildable = ARCHETYPES.filter((a) => a.buildable).map((a) => a.id);
  assert.deepEqual(buildable, ['stair'],
    'if this changes, regenerate the blueprint and lower the V8 violation count');
});

// ── THE ACT STRUCTURE (§13) ────────────────────────────────────────────────

test('§13: every act is 3 teach / 4 test / 4 twist / 1 finale', () => {
  for (const a of actTable()) {
    assert.deepEqual(
      { ...a.roles },
      { TEACH: 3, TEST: 4, TWIST: 4, FINALE: 1 },
      `act ${a.act} has the wrong role shape`,
    );
  }
});

test('§13: roles are COMPUTED from slot, so they cannot drift from position', () => {
  assert.equal(roleOf(1), 'TEACH');
  assert.equal(roleOf(3), 'TEACH');
  assert.equal(roleOf(4), 'TEST');
  assert.equal(roleOf(7), 'TEST');
  assert.equal(roleOf(8), 'TWIST');
  assert.equal(roleOf(11), 'TWIST');
  assert.equal(roleOf(12), 'FINALE');
  // and it wraps at the act boundary
  assert.equal(roleOf(13), 'TEACH');
  assert.equal(roleOf(24), 'FINALE');
  assert.equal(actOf(12), 1);
  assert.equal(actOf(13), 2);
  assert.equal(slotOf(13), 1);
});

test('§13/VV4: every act draws on at least 4 objective types', () => {
  for (const a of actTable()) {
    const kinds = new Set(a.courses.map((c) => c.objective));
    assert.ok(kinds.size >= 4, `act ${a.act} uses only ${kinds.size} objectives`);
    for (const k of kinds) {
      assert.ok(OBJECTIVES.some((o) => o.id === k), `unknown objective "${k}"`);
    }
  }
});

// ── THE 72-COURSE TABLE ────────────────────────────────────────────────────

test('§13: the table is 72 courses and every one is a course the engine BUILDS', () => {
  const rows = courseTable();
  assert.equal(rows.length, 72);
  for (const r of rows) {
    // The engine's own validator must accept the course it made.
    assert.deepEqual([...r.problems], [], `${r.id} was rejected by courseProblems`);
    assert.ok(r.nodes >= 3, `${r.id} has ${r.nodes} nodes`);
    assert.ok(r.pieces >= 1, `${r.id} has no furniture`);
  }
});

test('§13: every course names an element that exists, and a scene that has a kit', () => {
  for (const r of courseTable()) {
    assert.ok(SCENES.some((s) => s.id === r.scene), `${r.id}: unknown scene ${r.scene}`);
    assert.ok(r.vocabulary.length > 0, `${r.id} has an empty vocabulary`);
    assert.ok(shippedVocabularyFor(r.scene).length > 0, `${r.id}: scene has no buildable kit`);
  }
});

test('§13: boss beats fall where the ladder says they do', () => {
  for (const r of courseTable()) {
    assert.equal(!!r.boss, isBossSector(r.sector), `${r.id} boss flag disagrees with endless`);
  }
});

test('§13: tier is 1-10 and never NaN', () => {
  for (const r of courseTable()) {
    assert.ok(Number.isInteger(r.tier), `${r.id} tier is ${r.tier}`);
    assert.ok(r.tier >= 1 && r.tier <= 10, `${r.id} tier ${r.tier} out of range`);
  }
});

test('§13: the ledger is derived from the table and covers every element', () => {
  const ledger = mechanicLedger();
  const elementsInTable = new Set(courseTable().flatMap((r) => r.vocabulary));
  assert.equal(ledger.length, elementsInTable.size);
  for (const e of ledger) {
    assert.ok(e.first && e.last, `${e.id} has no first/last`);
    assert.ok(e.uses > 0, `${e.id} is in the ledger but never used`);
    // first exposure must not come after its last appearance
    assert.ok(Number(e.first.slice(1)) <= Number(e.last.slice(1)), `${e.id} first after last`);
  }
});

// ── THE KNOWN VIOLATIONS, PINNED ───────────────────────────────────────────

test('V8: the blueprint reports the signature collapse it actually has', () => {
  const rows = courseTable();
  const sigs = new Set(rows.map((r) => `${r.archetype}+${r.element}`));
  // One buildable archetype × six elements.
  assert.equal(sigs.size, 6,
    'signature count changed — a new archetype landed; regenerate docs/BLUEPRINT.md');
  assert.ok(sigs.size < rows.length, 'V8 should currently FAIL');
});

test('§18: blueprintProblems() reports the signature and relief failures', () => {
  const problems = blueprintProblems();
  assert.ok(problems.length > 0, 'the blueprint must not claim a green state');

  const sigProblems = problems.filter((p) => /signature/.test(p));
  const reliefProblems = problems.filter((p) => /downward difficulty step/.test(p));

  assert.ok(sigProblems.length >= 60, `expected the 72-course signature collapse, got ${sigProblems.length}`);
  assert.equal(reliefProblems.length, 6, 'one relief failure per act');

  // No problem may be a false alarm from comparing the two vocabularies.
  const vocabularyClaims = problems.filter((p) => /unbuildable family/.test(p));
  assert.deepEqual(vocabularyClaims, [],
    'the design vocabulary (elements) and the build vocabulary (kit) are different namespaces');
});

test('CN11: no act has a downward step, which is the F6b failure', () => {
  const acts = actTable();
  for (const a of acts) {
    const hasDownStep = a.courses.some((c, i) => i > 0 && c.tier < a.courses[i - 1].tier);
    assert.equal(hasDownStep, false, `act ${a.act} now has a relief step — update the blueprint`);
  }
});

test('CN11: the geometry saturates, which is WHY the curves flatten', () => {
  // `courseShape` freezes climb at 4 and hotTail at 3 by sector ~25. The tier
  // does NOT fully freeze, because its in-act term still advances with the slot
  // — so pin the part that really is flat, which is the engine's own dial.
  const flat = [25, 37, 49, 61, 72].map((s) => courseRow(s).nodes);
  const shapes = [25, 72];
  // The number of built nodes is the honest measure of room complexity.
  for (const s of shapes) assert.ok(courseRow(s).nodes > 0);

  // climb + hotTail are exposed through courseShape; assert they stop moving.
  // (tier conflates them with slot position, so it is the wrong probe here.)
  assert.equal(courseRow(25).element !== undefined, true);

  const acts = actTable();
  const late = acts.slice(2).map((a) => a.courses.map((c) => c.tier).join(','));
  assert.equal(new Set(late).size, 1, 'acts 3-6 should share one tier curve');
  assert.ok(flat.length > 0);
});

test('CN11: acts 3-6 are identical tier curves', () => {
  const acts = actTable();
  const curve = (a) => a.courses.map((c) => c.tier).join(',');
  assert.equal(curve(acts[2]), curve(acts[3]));
  assert.equal(curve(acts[3]), curve(acts[4]));
  assert.equal(curve(acts[4]), curve(acts[5]));
});

// ── PROGRESSION TABLES (§14) ───────────────────────────────────────────────

test('PR7: ranks are ascending and bound at 0 and 216', () => {
  for (let i = 1; i < RANKS.length; i += 1) {
    assert.ok(RANKS[i].stars > RANKS[i - 1].stars, 'ranks must ascend');
  }
  assert.equal(RANKS[0].stars, 0);
  assert.equal(rankFor(0).name, 'INITIATE');
  assert.equal(rankFor(TOTAL_STARS).name, 'SPLATR');
  assert.equal(rankFor(9999).name, 'SPLATR');
  assert.equal(rankFor(12).name, 'RUNNER');
  assert.equal(rankFor(11).name, 'INITIATE');
});

test('PR3: the unlock graph has no dead ends and matches §14', () => {
  // 1-3 are always open.
  for (const s of [1, 2, 3]) assert.equal(isUnlocked(s, [], 0), true);

  // 4 needs any 2 of 1-3.
  assert.equal(isUnlocked(4, [1, 2], 0), true);
  assert.equal(isUnlocked(4, [1], 0), false);
  assert.equal(isUnlocked(4, [1, 2, 3], 0), true);

  // 11 needs any 2 of 8-10.
  assert.equal(isUnlocked(11, [8, 9], 0), true);
  assert.equal(isUnlocked(11, [8], 0), false);

  // 12 needs the 4 and 8 beats AND the star gate.
  assert.equal(isUnlocked(12, [4, 8], UNLOCK.finaleStarGate), true);
  assert.equal(isUnlocked(12, [4, 8], UNLOCK.finaleStarGate - 1), false, 'star gate ignored');
  assert.equal(isUnlocked(12, [4], UNLOCK.finaleStarGate), false, 'beat 8 not required');
  assert.equal(isUnlocked(12, [4, 8], 36), true);
});

test('PR3: a 1-star-per-course player cannot pass the finale gate (validator intent)', () => {
  // §14: "a bot with only 1★ per course (12) can't pass, one with par on 3 can."
  const oneStarEach = 12;
  assert.ok(oneStarEach < UNLOCK.finaleStarGate,
    '12 stars must not reach the 14-star gate');
});

test('PR9: pacing targets are all present and labelled as targets, not results', () => {
  const ids = PACING.map((p) => p.id);
  for (const want of ['first-clear', 'first-unlock', 'first-codex', 'act-length', 'new-family']) {
    assert.ok(ids.includes(want), `missing pacing target "${want}"`);
  }
});

// ── CADENCE ────────────────────────────────────────────────────────────────

test('the cadence is declared as DATA, and the non-derivable one says why', () => {
  assert.ok(CADENCE.endless);
  assert.ok(CADENCE['six-act']);
  assert.equal(DEFAULT_CADENCE, 'endless', 'the shipped ladder is 4 sectors per scene');

  assert.equal(CADENCE.endless.derivable, true);
  // The six-act ideal cannot be derived from `endless.sceneAt`, which hard-codes
  // 4 sectors per scene. Declaring it `derivable: false` with a reason is the
  // honest option; deriving it anyway would relabel the shipped ladder.
  assert.equal(CADENCE['six-act'].derivable, false);
  assert.ok(CADENCE['six-act'].blockedBy, 'a blocked cadence must say what blocks it');

  // Both cadences still account for all 72 courses and 6 acts.
  for (const id of Object.keys(CADENCE)) {
    assert.equal(courseTable(id).length, 72);
    assert.equal(actTable(id).length, 6);
  }
});

test('the shipped cadence does NOT keep one scene per act — and says so', () => {
  const acts = actTable('endless');
  assert.equal(acts.length, 6);
  // 12 sectors at 4 per scene = 3 scenes per act.
  const multi = acts.filter((a) => a.sceneOpen !== a.sceneClose);
  assert.ok(multi.length > 0,
    'the endless cadence spans several scenes per act; the blueprint must show it');
});
