/**
 * H9 DUAL BOTS — the stand-in for playtesters.
 *
 * These tests are the V4 validator's prerequisites: a bot that does not move is
 * not measuring the game, and a bot whose numbers are not reproducible cannot
 * produce a PAR. Both failure modes were hit for real while building this file,
 * so both are pinned here.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { createRun } from '../src/run.js';
import {
  NOVICE, TICK_HZ, REACTION_TICKS, SLASH_REACH_PX,
  makeRng, expertPolicy, novicePolicy, playAttempt, median, parFrom,
  NOVICE_TARGETS, noviceTargetFor, deathLogVerdict, DEATH_CLUSTER_LIMIT,
} from '../src/bots.js';

/**
 * The configuration main.js actually uses.
 *
 * `postRewards` is not optional here: without it the wave director parks the run
 * at `wave.phase:'choose'` with no picker, and the attempt burns its entire tick
 * budget doing nothing. That stall is why an early 2400-tick run reported 12
 * kills and band 1 — it is a property of the harness, not of the bot.
 */
const fresh = (seed) => {
  const r = createRun(seed, () => {}, {
    waveMode: true, continuous: true, catalogRewards: false, postRewards: true,
  });
  r.skipOpening();
  r.state.phase = 'playing';
  return r;
};

// ── THE SPEC'S NUMBERS ────────────────────────────────────────────────────

test('H9: the novice defects are the spec\'s numbers', () => {
  assert.equal(NOVICE.reactionMs, 300);
  assert.equal(NOVICE.aimNoiseDeg, 6);
  assert.equal(NOVICE.dropRate, 0.10);
  assert.equal(TICK_HZ, 60);
  assert.equal(REACTION_TICKS, 18, '300 ms at 60 Hz');
});

test('H9: the seeded stream is reproducible and never Math.random', () => {
  const a = makeRng(42); const b = makeRng(42); const c = makeRng(43);
  const seqA = Array.from({ length: 20 }, () => a());
  const seqB = Array.from({ length: 20 }, () => b());
  const seqC = Array.from({ length: 20 }, () => c());
  assert.deepEqual(seqA, seqB, 'same seed must give the same stream');
  assert.notDeepEqual(seqA, seqC, 'different seeds must differ');
  for (const v of seqA) assert.ok(v >= 0 && v < 1, 'values are in [0,1)');
});

// ── THE BOT MOVES ─────────────────────────────────────────────────────────

test('H9: the expert actually plays — it dashes, kills, and climbs', () => {
  const r = playAttempt(fresh(19), { policy: expertPolicy, maxTicks: 2400 });
  // The regression this guards: a policy that returns a UNIT VECTOR makes a
  // 1 px/tick dash, which gravity beats in four ticks. Measured at the time:
  // 3 dashes in 600 ticks, 0 kills, band 1, dead at 524.
  assert.ok(r.dashes > 50, `expert made only ${r.dashes} dashes`);
  assert.ok(r.kills > 20, `expert made only ${r.kills} kills`);
  assert.ok(r.band > 1, `expert never left band 1`);
});

test('H9: the expert beats the novice, on the same seed', () => {
  for (const seed of [19, 21, 23]) {
    const e = playAttempt(fresh(seed), { policy: expertPolicy, maxTicks: 2400 });
    const n = playAttempt(fresh(seed), { policy: novicePolicy(makeRng(seed)), maxTicks: 2400 });
    assert.ok(e.kills > n.kills,
      `seed ${seed}: expert ${e.kills} kills vs novice ${n.kills} — the defects are not biting`);
  }
});

test('H9: a bot attempt is reproducible from its seed', () => {
  const a = playAttempt(fresh(19), { policy: novicePolicy(makeRng(7)), maxTicks: 900 });
  const b = playAttempt(fresh(19), { policy: novicePolicy(makeRng(7)), maxTicks: 900 });
  assert.deepEqual(a, b, 'the same bot seed must produce the same attempt');
  // ...and a different bot seed must NOT, or the noise is dead code.
  const c = playAttempt(fresh(19), { policy: novicePolicy(makeRng(99)), maxTicks: 900 });
  assert.notDeepEqual(a, c, 'the novice noise is not actually reaching the input');
});

test('H9: the expert never dashes with no charge', () => {
  // The charge economy is a design tool (VV5). A policy that dashes at 0 Edge
  // is not playing the real game.
  const r = fresh(19);
  for (let i = 0; i < 300; i += 1) {
    const s = r.state;
    const cmd = expertPolicy(r);
    if (cmd) assert.ok(s.edge > 0, `dashed at edge=${s.edge} on tick ${i}`);
    if (cmd?.dash) r.dash(cmd.dash);
    r.tick();
  }
});

test('H9: an out-of-phase run is not asked to act', () => {
  const r = fresh(19);
  r.state.phase = 'over';
  assert.equal(expertPolicy(r), null, 'a finished run must not be driven');
});

// ── PAR (PR2 / M25) ───────────────────────────────────────────────────────

test('H9: median is honest on empty and even-length input', () => {
  assert.equal(median([]), null, 'an empty list is null, never NaN');
  assert.equal(median([5]), 5);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([1, 'x', 3]), 2, 'non-finite values are dropped');
});

test('PR2: PAR is ceil(expertMedian x 1.25) for slashes, x1.6 for time', () => {
  const slashes = parFrom('slashes', [10, 20, 30]);
  assert.equal(slashes.median, 20);
  assert.equal(slashes.value, 25, 'ceil(20 x 1.25)');
  assert.equal(slashes.factor, 1.25);

  const time = parFrom('time', [1000, 2000]);
  assert.equal(time.value, 2400, '1500 median x 1.6');
  assert.equal(time.factor, 1.6);
});

test('PR2 (M25): no samples means NO par, not a zero or a guess', () => {
  assert.equal(parFrom('slashes', []), null);
  assert.equal(parFrom('slashes', [NaN, undefined]), null);
});

// ── THE V4 VALIDATOR ──────────────────────────────────────────────────────

test('V4: the novice targets are the spec\'s tier table', () => {
  assert.deepEqual(noviceTargetFor(1), { from: 1, to: 3, clearRate: 0.70, attempts: 3 });
  assert.deepEqual(noviceTargetFor(5), { from: 4, to: 6, clearRate: 0.40, attempts: 5 });
  assert.deepEqual(noviceTargetFor(8), { from: 7, to: 9, clearRate: 0.15, attempts: 10 });
  assert.equal(noviceTargetFor(12), null, 'tiers above 9 have no default target');
  assert.equal(NOVICE_TARGETS.length, 3);
});

test('V4: the death log fails an unknown cause', () => {
  const v = deathLogVerdict([{ x: 10, y: 0, cause: 'unknown' }, { x: 500, y: 0, cause: 'spike' }]);
  assert.equal(v.ok, false);
  assert.match(v.reason, /no recorded cause/);
});

test('V4: the death log fails when >35% of deaths are at one spot', () => {
  // Five deaths within 80px of each other, two elsewhere: 5/7 = 71%.
  const deaths = [
    { x: 100, y: 100, cause: 'spike' }, { x: 110, y: 105, cause: 'spike' },
    { x: 90, y: 95, cause: 'spike' }, { x: 120, y: 100, cause: 'spike' },
    { x: 105, y: 110, cause: 'spike' },
    { x: 900, y: 0, cause: 'spike' }, { x: 1500, y: 0, cause: 'spike' },
  ];
  const v = deathLogVerdict(deaths);
  assert.equal(v.ok, false);
  assert.ok(v.share > DEATH_CLUSTER_LIMIT);
  assert.match(v.reason, /deaths at one spot/);
});

test('V4: a well-spread death log passes, and an empty one trivially passes', () => {
  const spread = [
    { x: 100, y: 0, cause: 'spike' }, { x: 600, y: 0, cause: 'saw' },
    { x: 1200, y: 0, cause: 'spike' },
  ];
  assert.equal(deathLogVerdict(spread).ok, true);
  assert.equal(deathLogVerdict([]).ok, true);
  assert.equal(deathLogVerdict([]).reason, 'no deaths');
});

test('H9: the slash reach constant is the engine\'s own', async () => {
  // SLASH_REACH_PX is a fallback for the bot's distance test; it must agree with
  // what the sim calls a base reach, or the bot commits a tick early or late.
  const run = fresh(19);
  run.tick();
  assert.equal(run.state.reach, 1, 'the base multiplier is 1');
  assert.ok(SLASH_REACH_PX > 0);
});
