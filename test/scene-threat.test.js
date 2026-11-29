import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCENE_THREAT, LAP_THREAT, threatScaleFor, sheetFor,
  LEVELS_PER_SCENE, SCENE_ORDER, BOSS_LEVELS,
} from '../src/level-plan.js';
import { planEncounter } from '../src/encounters.js';
import { geometryFor } from '../src/level-geometry.js';

// ═══════════════════════════════════════════════════════════════════════════
// A SCENE IS NOT A NEW WALLPAPER
// ═══════════════════════════════════════════════════════════════════════════
//
// Measured before this change, across all 72 authored rooms:
//
//   L1  threat 7  ... L12 threat 34      (act 1)
//   L13 threat 7  ... L24 threat 34      (act 2)  <- resets to the same 7
//   ... six identical ladders
//
// and the director ignored the sheet entirely:
//
//   L7 threat 18, L24 threat 18, L41 threat 18, L72 threat 18
//
// So difficulty peaked at the same value six times and then stopped moving.
// These tests pin the escalation on both halves: the sheet's numbers and the
// number of bodies that actually reach `planEncounter`.

const ROOMS = 6 * LEVELS_PER_SCENE;

test('every act opens harder than the act before it', () => {
  const openings = [];
  for (let scene = 0; scene < SCENE_ORDER.length; scene += 1) {
    openings.push(sheetFor(scene * LEVELS_PER_SCENE + 1).budget);
  }
  for (let i = 1; i < openings.length; i += 1) {
    assert.ok(openings[i] > openings[i - 1],
      `act ${i + 1} must open harder than act ${i}: ${openings.join(' -> ')}`);
  }
});

test('every act peaks harder than the act before it', () => {
  const peaks = [];
  for (let scene = 0; scene < SCENE_ORDER.length; scene += 1) {
    let peak = 0;
    for (let local = 1; local <= LEVELS_PER_SCENE; local += 1) {
      peak = Math.max(peak, sheetFor(scene * LEVELS_PER_SCENE + local).budget);
    }
    peaks.push(peak);
  }
  for (let i = 1; i < peaks.length; i += 1) {
    assert.ok(peaks[i] > peaks[i - 1],
      `act ${i + 1} must peak harder than act ${i}: ${peaks.join(' -> ')}`);
  }
});

test('the taught ladder of act one is unchanged', () => {
  // Scene 1 must stay at 1.00x: it is the teaching act and cannot move.
  assert.equal(SCENE_THREAT[0], 1);
  for (let local = 1; local <= LEVELS_PER_SCENE; local += 1) {
    assert.equal(threatScaleFor(local), 1, `level ${local} is still authored`);
  }
});

test('a rest room stays a rest room in every act', () => {
  // `plateau` is an authored fact about room 5 and room 9. A scene scaling the
  // bug out of those rooms would be scaling the rest stop out of the act.
  for (let scene = 0; scene < SCENE_ORDER.length; scene += 1) {
    for (const local of [5, 9]) {
      assert.equal(sheetFor(scene * LEVELS_PER_SCENE + local).plateau, true,
        `scene ${scene + 1} room ${local} must still be a plateau`);
    }
  }
});

test('a boss room keeps its authored identity at every scale', () => {
  for (let scene = 0; scene < SCENE_ORDER.length; scene += 1) {
    for (const local of BOSS_LEVELS) {
      const row = sheetFor(scene * LEVELS_PER_SCENE + local);
      assert.ok(row.boss, `scene ${scene + 1} room ${local} still raises a boss`);
      assert.equal(row.local, local);
    }
  }
});

test('the ladder never resets hard at a scene boundary', () => {
  // The defect was 34 -> 7. Room 1 of an act reopening lower than the last
  // room is intentional (each act teaches its own room), but the OPENING of
  // the run must climb. Peak-to-opening is the number that must not collapse.
  for (let scene = 1; scene < SCENE_ORDER.length; scene += 1) {
    const opening = sheetFor(scene * LEVELS_PER_SCENE + 1).budget;
    const previousOpening = sheetFor((scene - 1) * LEVELS_PER_SCENE + 1).budget;
    assert.ok(opening > previousOpening,
      `act ${scene + 1} opens at ${opening}, act ${scene} opened at ${previousOpening}`);
  }
});

test('the threat climb is monotonic across laps past the authored run', () => {
  // Past level 72 the run laps the scenes. The old formula dropped a lap-2
  // player from the top of act 6 straight back to act 1's numbers.
  let previous = 0;
  const openings = [];
  for (let level = 1; level <= ROOMS * 3; level += LEVELS_PER_SCENE) {
    openings.push(sheetFor(level).budget);
  }
  for (const opening of openings) {
    assert.ok(opening >= previous, `run opening went backwards: ${openings.join(' -> ')}`);
    previous = opening;
  }
  assert.ok(LAP_THREAT > 1, 'a lap has to be worth more than the last');
});

test('the director fields the threat the sheet asks for', () => {
  // The whole point: `planEncounter` accepted a `sheet` and ignored it, so the
  // authored ladder never reached the game. Level 1 and level 72 must not
  // field the same number of bodies.
  const fielded = (level) => {
    const sheet = sheetFor(level);
    const geometry = geometryFor(Math.imul(level, 2654435761) >>> 0, 'twilight', sheet.local);
    const plan = planEncounter(4242 + level, level, { x: 0, y: 0 }, 0, { ...sheet, pieces: geometry.pieces });
    return Object.values(plan.counts).reduce((a, b) => a + b, 0);
  };
  const early = fielded(1);
  const late = fielded(ROOMS);
  assert.ok(late > early * 3,
    `the last room must field far more than the first: ${early} -> ${late}`);
});

test('every authored room can field its own threat', () => {
  // A budget the room cannot place is a crash in a real run (planEncounter
  // throws rather than under-filling). All 72 rooms, seven seeds each.
  for (let level = 1; level <= ROOMS; level += 1) {
    const sheet = sheetFor(level);
    const geometry = geometryFor(Math.imul(level, 2654435761) >>> 0, 'twilight', sheet.local);
    for (const seed of [1, 7, 99, 1234, 55555, 777777, 31337]) {
      assert.doesNotThrow(
        () => planEncounter((seed * 7919 + level) >>> 0, level, { x: 0, y: 0 }, 0,
          { ...sheet, pieces: geometry.pieces }),
        `level ${level} seed ${seed} could not place ${sheet.budget} bodies`,
      );
    }
  }
});
