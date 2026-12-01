/**
 * PAR DERIVATION (PR2 / M25).
 *
 * The whole point of this module is that it can say NO. A derived number that is
 * published whatever the samples look like is exactly the hand-typed par M25
 * forbids — it just has a computer's fingerprints on it instead of a human's.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PAR_SAMPLES, PAR_METRIC, PAR_MAX_SPREAD,
  metricForObjective, parVerdict, parRecord,
} from '../src/par.js';
import { median, parFrom } from '../src/bots.js';

test('PR2: a PAR needs 20 samples because the median stops moving there', () => {
  // Measured on the shipped ladder: median error vs a 24-seed reference falls
  // to ~5% at N≈20. Below 12 it moves by ~10% per sample added.
  assert.equal(PAR_SAMPLES, 20);
});

test('PR2: every objective maps to a primary metric', () => {
  assert.equal(metricForObjective('survive'), 'time');
  assert.equal(metricForObjective('timed'), 'time');
  assert.equal(metricForObjective('reach'), 'slashes');
  assert.equal(metricForObjective('chain'), 'slashes');
  assert.equal(metricForObjective('not-an-objective'), 'slashes', 'unknown falls back, never null');
  // Every objective in the table resolves.
  for (const id of Object.keys(PAR_METRIC)) {
    assert.ok(['slashes', 'time'].includes(metricForObjective(id)));
  }
});

// ── THE VERDICT MUST BE ABLE TO FAIL ──────────────────────────────────────

const good = () => ({ metric: 'slashes', value: 25, median: 20, spread: 0.51, samples: 20, timedOut: 0 });

test('M25: a trustworthy par passes with its reasoning', () => {
  const v = parVerdict(good());
  assert.equal(v.ok, true);
  assert.match(v.reason, /20 samples/);
  assert.match(v.reason, /51%/);
});

test('M25: no samples is not a par', () => {
  assert.equal(parVerdict(null).ok, false);
  assert.match(parVerdict(null).reason, /no samples/);
});

test('M25: a few timed-out attempts are survivable, most are not', () => {
  // A timed-out sample is EXCLUDED from the median, so the question is whether
  // enough good samples remain. Refusing on a single slow sample out of twenty
  // failed 10 of 12 shipped courses for reasons that had nothing to do with the
  // course.
  assert.equal(parVerdict({ ...good(), timedOut: 2 }).ok, true, '10% losses is fine');
  assert.equal(parVerdict({ ...good(), timedOut: 4 }).ok, true, '20% is the limit, inclusive');
  const v = parVerdict({ ...good(), timedOut: 5 });
  assert.equal(v.ok, false);
  assert.match(v.reason, /not reliably reachable/);
});

test('M25: a bimodal course is refused, not averaged', () => {
  const p = { ...good(), spread: PAR_MAX_SPREAD + 0.01 };
  const v = parVerdict(p);
  assert.equal(v.ok, false);
  assert.match(v.reason, /two solutions/);
  // At exactly the limit it still passes: the limit is a ceiling, not a floor.
  assert.equal(parVerdict({ ...good(), spread: PAR_MAX_SPREAD }).ok, true);
});

test('M25: a metric of 0 is refused — the target was already met', () => {
  const p = { ...good(), value: 0, median: 0, spread: 0 };
  const v = parVerdict(p);
  assert.equal(v.ok, false);
  assert.match(v.reason, /already satisfied at the start/);
});

// ── THE RECORD ────────────────────────────────────────────────────────────

test('PR2: a stored par record carries its provenance', () => {
  const rec = parRecord(good(), { fingerprint: 'e1f2' });
  assert.equal(rec.value, 25);
  assert.equal(rec.median, 20, 'rounded, because it is a record not a measurement');
  assert.equal(rec.samples, 20);
  assert.equal(rec.fingerprint, 'e1f2');
  assert.ok(Object.isFrozen(rec), 'a stored par must not be mutable');
});

test('PR2: no par means no record, never a null-valued one', () => {
  assert.equal(parRecord(null), null);
});

// ── PAR IS COMPUTED, NOT TYPED ────────────────────────────────────────────

test('PR2: the par value follows from the samples alone', () => {
  // If this ever stops holding, a par has been hand-edited.
  for (const values of [[10, 20, 30], [5, 5, 5], [1, 100]]) {
    const m = median(values);
    const p = parFrom('slashes', values);
    assert.equal(p.median, m);
    assert.equal(p.value, Math.ceil(m * 1.25));
  }
});

test('PR2: time uses a 1.6 factor, slashes 1.25', () => {
  assert.equal(parFrom('time', [100]).value, 160);
  assert.equal(parFrom('slashes', [100]).value, 125);
  assert.equal(parFrom('charges', [100]).value, 125, 'charges share the slash factor');
});
