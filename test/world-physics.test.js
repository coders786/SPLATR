// ─────────────────────────────────────────────────────────────────────────────
// A WORLD'S RULES MUST REACH THE BODY
//
// `worlds.js` is only a table until something pushes it into the engine. The
// failure this file guards against is silent and total: the table reads
// correctly, the sector announces the right name, and the cube still falls
// under the reference gravity because the value was computed and stored but
// never written to `world.engine.gravity.scale`.
//
// It is an easy mistake to make because gravity is *also* written on every
// focus change (held-aim lightens it). A run that starts directly in a heavy
// world never triggers that path before the first tick, so the weight is
// invisible — measured, every world used to start at 0.00100.
// ─────────────────────────────────────────────────────────────────────────────
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRun } from '../src/run.js';
import { worldAt, SECTORS_PER_WORLD } from '../src/worlds.js';

const BASE_GRAVITY = 0.001;

/** Start a run directly in `sector` and let real physics settle. */
function runAt(sector, ticks = 120) {
  const run = createRun(42, () => {}, {
    waveMode: true,
    continuous: true,
    startSector: sector,
  });
  run.state.invul = 1e9; // survive long enough to observe the world, not fight it
  for (let i = 0; i < ticks; i++) run.tick(1 / 60);
  return run;
}

const OPENING_SECTORS = [1, 5, 9, 13, 17, 21];

test('every world starts the body at its own weight', () => {
  for (const sector of OPENING_SECTORS) {
    const run = runAt(sector, 8);
    const world = worldAt(sector);
    assert.equal(
      run.state.scene,
      world.id,
      `sector ${sector} should announce ${world.name}`,
    );
    assert.ok(
      Math.abs(run.world.engine.gravity.scale - BASE_GRAVITY * world.gravity) < 1e-12,
      `sector ${sector} (${world.name}) gravity ${world.gravity} did not reach the engine: ` +
        `got ${run.world.engine.gravity.scale}, want ${BASE_GRAVITY * world.gravity}`,
    );
  }
});

test('the weight holds through sustained play, not just the first tick', () => {
  for (const sector of OPENING_SECTORS) {
    const run = runAt(sector, 120);
    const world = worldAt(sector);
    assert.ok(
      Math.abs(run.world.engine.gravity.scale - BASE_GRAVITY * world.gravity) < 1e-12,
      `sector ${sector} (${world.name}) drifted off its weight after 120 ticks: ` +
        `${run.world.engine.gravity.scale}`,
    );
  }
});

test('the worlds are actually different from one another', () => {
  // A table that silently collapsed to 1.0 everywhere would pass a per-world
  // check that only compared against the same table, so compare the spread.
  const scales = OPENING_SECTORS.map((s) => runAt(s, 8).world.engine.gravity.scale);
  const lo = Math.min(...scales);
  const hi = Math.max(...scales);
  assert.ok(hi / lo > 1.8, `worlds should span a real weight range, got ${lo}..${hi}`);
  assert.ok(lo < BASE_GRAVITY, 'AFTERGLOW should float lighter than the reference');
  assert.ok(hi > BASE_GRAVITY, 'THE HOLLOW should press heavier than the reference');
});

test('the cycle is stable past the first lap', () => {
  // Six worlds, four sectors each. Sector 25 is lap two and must return to the
  // opening world rather than running off the end of the table.
  for (const n of [25, 26, 49, 50]) {
    const a = worldAt(n);
    const b = worldAt(n - 24);
    assert.equal(a.id, b.id, `sector ${n} should be ${b.name}, got ${a.name}`);
  }
  assert.equal(SECTORS_PER_WORLD, 4);
});
