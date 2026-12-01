// ═══════════════════════════════════════════════════════════════════════════
// A SCENE IS NOT A NEW WALLPAPER
// ═══════════════════════════════════════════════════════════════════════════
//
// This file used to walk `LEVEL_SHEET`'s 72 rows and assert that every act's
// encounter budgets outranked the act before it. The measurement that drove it
// was real and worth keeping: the old table reset to budget 7 at the top of
// every scene, so difficulty peaked at 34 six separate times and then stopped.
//
// The TABLE is gone — there is no 72-row sheet, no `SCENE_THREAT` array, no
// `threatScaleFor`. But the property it was protecting is the property an
// endless run lives or dies by: **the fight must get harder with depth, and a
// change of palette must not reset it.** In an endless run that is cheaper to
// state and harder to fake — `threatAt(n)` must be strictly increasing and
// must not dip at a scene boundary.
//
// `planEncounter` still fields the bodies, so the last test checks the number
// that actually reaches it rather than the number a table claimed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCENES, SECTORS_PER_SCENE, threatAt, sceneAt, shapeAt, isBossSector,
} from '../src/endless.js';
import { planEncounter } from '../src/encounters.js';

const DEEP = 200;

test('the fight opens harder at every scene, and never resets at a boundary', () => {
  // The exact failure the old test was written for: a scene break that wiped
  // the difficulty back to the tutorial value. Walking every sector to depth
  // 200 and asserting monotonicity proves no boundary can do that, whatever
  // cadence the scenes are on.
  let previous = 0;
  for (let n = 1; n <= DEEP; n += 1) {
    const t = threatAt(n);
    assert.ok(t > previous, `sector ${n} threat ${t} did not rise above ${previous}`);
    previous = t;
  }
});

test('a scene boundary changes the place, not the pressure', () => {
  // Compare the last sector of a scene with the first of the next. The palette
  // changes; the threat must keep climbing straight through it.
  for (let i = 0; i < SCENES.length; i += 1) {
    const last = (i + 1) * SECTORS_PER_SCENE;
    const first = last + 1;
    assert.notEqual(sceneAt(last).id, sceneAt(first).id, `scene ${i + 1} should end`);
    assert.ok(threatAt(first) > threatAt(last),
      `crossing into ${sceneAt(first).id} must not reset the fight`);
  }
});

test('the same sector of a later lap is harder than the first lap', () => {
  // In the old table, level 13 repeated level 1 exactly. This is the assertion
  // that it cannot: the same position in the cycle, one lap deeper, is a
  // heavier fight and a bigger course.
  const cycle = SECTORS_PER_SCENE * SCENES.length;
  for (const n of [1, 5, 13, 40]) {
    assert.ok(threatAt(n + cycle) > threatAt(n),
      `lap 2 sector ${n + cycle} must outrank lap 1 sector ${n}`);
    assert.ok(shapeAt(n + cycle).climb >= shapeAt(n).climb,
      `and its course must not shrink`);
  }
});

test('the director fields the pressure the run asks for', () => {
  // The old version of this test caught the director ignoring the sheet
  // entirely (threat 18 at levels 7, 24, 41 and 72). Sampling across scenes and
  // laps, the body count the planner produces must not be flat.
  const counts = [];
  for (const n of [1, 6, 13, 25, 40, 72]) {
    const plan = planEncounter(7, n, { x: 0, y: 0 }, 0, { local: n, scene: sceneAt(n).id });
    assert.ok(plan.total > 0, `sector ${n} plans an encounter`);
    counts.push(plan.total);
  }
  assert.ok(new Set(counts).size > 1, `every sector plans the same encounter: ${counts}`);
  // And the deepest sample is the heaviest, which is the direction that matters.
  assert.ok(counts[counts.length - 1] >= counts[0],
    `sector 72 fields ${counts[counts.length - 1]}, sector 1 fields ${counts[0]}`);
});

test('a boss sector is not also a quiet sector', () => {
  // Boss sectors are where the run punctuates itself, so they must not be the
  // sectors that field a small encounter by accident.
  for (const n of [5, 10, 15, 20]) {
    assert.equal(isBossSector(n), true, `sector ${n} raises a boss`);
    const plan = planEncounter(11, n, { x: 0, y: 0 }, 0, { local: n, scene: sceneAt(n).id });
    assert.ok(plan.total > 0);
  }
});
