import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodePng } from '../tools/art-score.mjs';
import { measureLevel, gateLevel, longestSpan, backgroundLevel, LEVEL_GATES, MIN_SPAN } from '../tools/level-study.mjs';
import { rasterScene } from '../tools/room-sketch.mjs';

const study = (name) => decodePng(readFileSync(new URL(`../docs/study/${name}.png`, import.meta.url)));

/* ── THE INSTRUMENT ─────────────────────────────────────────────────────── */

test('the background is the dark mode, not the corner pixel', () => {
  // The bug this pins: `act-synth-b` has a bone-white top-left corner because
  // architectural frames put mass along their edges. Corner-sampling compared
  // every pixel against white and reported 0.0% mass for a frame that is 39%.
  const img = study('act-synth-b');
  const m = measureLevel(img);
  assert.ok(m.mass > 0.30, `mass ${(m.mass * 100).toFixed(1)}% must not collapse to 0`);
  // A frame whose corner is dark must still work.
  const d = study('act-tokyo');
  assert.ok(backgroundLevel(d) < 60, 'a dark corner still resolves to a dark mode');
});

test('mass and occupancy are measured independently and do not track', () => {
  // THE STUDY'S CENTRAL FINDING, pinned as a test so it cannot be quietly
  // forgotten: across fifteen references mass and occupancy correlate at
  // r = 0.16 -- i.e. not at all. `act-foundry` is 17% mass and 87% occupancy;
  // `act-twilight` is 45% mass and 70% occupancy. A gate that treated mass as a
  // proxy for "how full the room is" would reject the densest reference.
  const foundry = measureLevel(study('act-foundry'));
  const twilight = measureLevel(study('act-twilight'));
  assert.ok(foundry.occupancy > 0.80, `foundry occupancy ${(foundry.occupancy * 100).toFixed(0)}%`);
  assert.ok(foundry.mass < 0.25, `foundry mass ${(foundry.mass * 100).toFixed(0)}%`);
  assert.ok(foundry.occupancy > twilight.occupancy,
    'the low-mass scaffold must out-occupy the high-mass terrace');
});

test('spanning is what buys occupancy', () => {
  // The other half of the finding: a scattered set of corner clusters has low
  // occupancy however much mass it carries, because each cluster is solid far
  // from everything else. A long run is solid near everything it passes.
  const scattered = rasterScene([
    { x: 0, y: 0, w: 0.18, h: 0.18 },
    { x: 0.82, y: 0, w: 0.18, h: 0.18 },
    { x: 0, y: 0.82, w: 0.18, h: 0.18 },
    { x: 0.82, y: 0.82, w: 0.18, h: 0.18 },
  ]);
  const spanning = rasterScene([
    { x: 0, y: 0.90, w: 1, h: 0.10 },
    { x: 0, y: 0, w: 1, h: 0.09 },
    { x: 0, y: 0.09, w: 0.10, h: 0.72 },
    { x: 0.90, y: 0.09, w: 0.10, h: 0.72 },
  ]);
  const a = measureLevel(scattered), b = measureLevel(spanning);
  assert.ok(b.occupancy > a.occupancy + 0.15,
    `spanning ${(b.occupancy * 100).toFixed(0)}% must beat scattered ${(a.occupancy * 100).toFixed(0)}%`);
  assert.ok(longestSpan(spanning) >= MIN_SPAN, 'a full floor is a full span');
  assert.ok(longestSpan(scattered) < MIN_SPAN, 'four corner blocks are not a span');
});

test('every generated reference is measured and classified', () => {
  // Not every reference has to pass -- most should not; that is the study
  // working. What must hold is that the measurement is total and the gate is
  // discriminating: at least one passes and at least one fails.
  const names = [
    'act-twilight', 'act-twilight-b', 'act-twilight-c', 'act-twilight-d',
    'act-tokyo', 'act-tokyo-c', 'act-foundry', 'act-foundry-c',
    'act-manga', 'act-manga-c', 'act-synth', 'act-synth-b',
    'act-void', 'act-void-c', 'act-void-d',
  ];
  let pass = 0, fail = 0;
  for (const n of names) {
    const m = measureLevel(study(n));
    assert.ok(Number.isFinite(m.mass) && Number.isFinite(m.occupancy), `${n} measured`);
    const ok = gateLevel(m).pass && longestSpan(study(n)) >= MIN_SPAN;
    if (ok) pass += 1; else fail += 1;
  }
  assert.ok(pass >= 1, 'at least one reference is usable');
  assert.ok(fail >= 1, 'the gates are not decorative -- some references must fail');
});

/* ── THE DESIGN INSTRUMENT ──────────────────────────────────────────────── */

test('hand-designed frames pass the gates that generated references mostly fail', () => {
  // THE POINT OF `tools/room-sketch.mjs`. Twelve generated references and three
  // iteration passes produced ONE passing frame; four of six hand-designed
  // frames passed on the first try, because the instrument was in the loop
  // instead of a round trip away. If this ratio inverts, the tool is not doing
  // its job.
  const F = { x: 0, y: 0.90, w: 1, h: 0.10 };
  const C = { x: 0, y: 0, w: 1, h: 0.09 };
  const rooms = {
    chamber: [F, C, { x: 0, y: 0.09, w: 0.10, h: 0.62 }, { x: 0.90, y: 0.09, w: 0.10, h: 0.52 },
      { x: 0.10, y: 0.46, w: 0.40, h: 0.05 }, { x: 0.58, y: 0.30, w: 0.33, h: 0.05 },
      { x: 0.30, y: 0.74, w: 0.16, h: 0.16 }],
    stack: [F, C, { x: 0, y: 0.09, w: 0.10, h: 0.45 }, { x: 0.90, y: 0.40, w: 0.10, h: 0.50 },
      { x: 0.10, y: 0.38, w: 0.34, h: 0.05 }, { x: 0.53, y: 0.26, w: 0.37, h: 0.05 },
      { x: 0.20, y: 0.62, w: 0.42, h: 0.05 }],
    well: [F, C, { x: 0, y: 0.09, w: 0.10, h: 0.81 }, { x: 0.74, y: 0.09, w: 0.16, h: 0.50 },
      { x: 0.10, y: 0.52, w: 0.54, h: 0.05 }, { x: 0.54, y: 0.52, w: 0.30, h: 0.025, a: -0.42 }],
  };
  let passed = 0;
  for (const [name, rects] of Object.entries(rooms)) {
    const m = measureLevel(rasterScene(rects));
    if (gateLevel(m).pass && longestSpan(rasterScene(rects)) >= MIN_SPAN) passed += 1;
    else assert.fail(`${name} should pass: ${gateLevel(m).failures.map((f) => f.metric).join(',')}`);
  }
  assert.equal(passed, 3, 'all three taught rooms pass');
});

test('the centre gate is two-sided, and that is deliberate', () => {
  // A room at 40% EVERYWHERE has nowhere to fight. `act-twilight` and
  // `act-synth` both fill the middle (71% and 56%) and both are rejected for it
  // however good their other numbers are.
  assert.deepEqual(LEVEL_GATES.centre, [0.08, 0.35]);

  // A frame that fills its centre: a floor, a ceiling, side walls and one heavy
  // mass right across the middle. It must be rejected -- and it is, for exactly
  // one reason, which is what makes the gate meaningful rather than incidental.
  const filled = rasterScene([
    { x: 0, y: 0.90, w: 1, h: 0.10 },
    { x: 0, y: 0, w: 1, h: 0.09 },
    { x: 0, y: 0.09, w: 0.10, h: 0.81 },
    { x: 0.90, y: 0.09, w: 0.10, h: 0.81 },
    { x: 0.30, y: 0.34, w: 0.40, h: 0.34 },
  ]);
  const m = measureLevel(filled);
  assert.ok(m.centre > LEVEL_GATES.centre[1], `the centre is ${(m.centre * 100).toFixed(0)}%, over the cap`);
  const failures = gateLevel(m).failures.map((f) => f.metric);
  assert.ok(failures.includes('centre'), 'and the gate names the centre as the reason');

  // A frame that is solid EVERYWHERE has no tonal spread at all: the dark-mode
  // background estimator has nothing to find, so every pixel compares equal to
  // its own mass. That is not a room, it is a blank, and it is now rejected
  // before any other number is believed -- a bug a test found, not a reference.
  const blank = measureLevel(rasterScene([{ x: 0, y: 0, w: 1, h: 1 }]));
  assert.equal(blank.featureless, true, 'a uniform frame is detected as featureless');
  assert.equal(gateLevel(blank).pass, false, 'and is rejected outright');
  assert.deepEqual(LEVEL_GATES.bottom, [0.30, 0.80]);
  assert.equal(MIN_SPAN, 0.55);
});
