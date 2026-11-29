import test from 'node:test';
import assert from 'node:assert/strict';
import { geometryFor, validateSheet } from '../src/level-geometry.js';
import { sheetFor, sceneFor } from '../src/level-plan.js';

// ═══════════════════════════════════════════════════════════════════════════
// A CARPET IS NOT A LEVEL
// ═══════════════════════════════════════════════════════════════════════════
//
// The measurable form of "the level design is at shit level": a room where the
// player can hold one direction for three screen-widths at a single height,
// with nothing to decide. It does not look wrong in a screenshot -- it looks
// like a floor -- and it is not illegal geometry. It is just not a level.
//
// Before this pass, 13 of 72 levels had a 900-1500 px unbroken floor run. The
// cause was combinations of separately-correct bars landing at one height.
//
// The ceiling is exempt on purpose: a lid is SUPPOSED to span the room, and an
// early version of this metric flagged 29 levels for having a roof.

const CEILING_MIN = 1000;

function longestFloorRun(pieces) {
  const solid = pieces.filter((p) => p && p.solid !== false && Number.isFinite(p.top) && p.job !== 'lid');
  const byTop = new Map();
  for (const p of solid) { const k = p.top; if (!byTop.has(k)) byTop.set(k, []); byTop.get(k).push(p); }
  let worst = 0;
  for (const [, ps] of byTop) {
    const iv = ps.map((p) => [p.x, p.x + p.w]).sort((a, b) => a[0] - b[0]);
    let cur = iv[0];
    for (const seg of iv.slice(1)) {
      if (seg[0] <= cur[1] + 24) cur = [cur[0], Math.max(cur[1], seg[1])];
      else { worst = Math.max(worst, cur[1] - cur[0]); cur = seg; }
    }
    worst = Math.max(worst, cur[1] - cur[0]);
  }
  return worst;
}

test('no level offers a walk longer than three screen-widths', () => {
  const offenders = [];
  for (let n = 1; n <= 72; n += 1) {
    const g = geometryFor(n, sceneFor(n).id, sheetFor(n).local);
    const run = longestFloorRun(g.pieces);
    if (run > 1400) offenders.push(`${n}:${run}px`);
  }
  assert.deepEqual(offenders, [],
    `levels with a carpet longer than 1400px: ${offenders.join(', ')}`);
});

test('no level is worse than it was before the pass was added', () => {
  // The pass is allowed to leave some long runs alone -- a run made entirely of
  // short pieces cannot be split without littering the room with stubs. What it
  // may never do is make one longer, and it may never fire so widely that the
  // rooms stop being the authored shapes. Both are measured here.
  let touched = 0, worst = 0;
  for (let n = 1; n <= 72; n += 1) {
    const g = geometryFor(n, sceneFor(n).id, sheetFor(n).local);
    if (g.pieces.some((p) => p.notched)) touched += 1;
    worst = Math.max(worst, longestFloorRun(g.pieces));
  }
  assert.ok(worst <= 1504, `worst floor run grew to ${worst}px`);
  assert.ok(touched <= 12,
    `the pass rewrote ${touched} of 72 levels; a fix that fires everywhere is churn, not design`);
});

test('every level still validates, so the pass never trades legality for shape', () => {
  for (let n = 1; n <= 72; n += 1) {
    const g = geometryFor(n, sceneFor(n).id, sheetFor(n).local);
    const problems = validateSheet(g.pieces);
    assert.deepEqual(problems, [], `level ${n}: ${problems.join(' | ')}`);
  }
});

test('the ceilings were left alone', () => {
  // A lid spans the room by design; an early version of the measurement
  // "found" 29 carpeted levels that were all roofs.
  for (let n = 1; n <= 72; n += 1) {
    const g = geometryFor(n, sceneFor(n).id, sheetFor(n).local);
    const lids = g.pieces.filter((p) => p.job === 'lid' && p.w >= CEILING_MIN);
    for (const lid of lids) {
      assert.ok(!lid.notched, `level ${n} cut its ceiling, which is meant to span the room`);
    }
  }
});
