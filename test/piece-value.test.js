import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCENE_VALUE, VALUE_CONTRACT, contrast, luminance, valueReport, valueReportAll, valueTable,
} from '../src/piece-value.js';

test('the value contract: every scene is legible, and the numbers are the proof', () => {
  assert.deepEqual(valueReportAll(), [], 'every scene must satisfy the contract');
  assert.deepEqual(Object.keys(SCENE_VALUE).sort(),
    ['foundry', 'manga', 'synth', 'tokyo', 'twilight', 'void']);
});

test('the contract rejects the palette this game actually shipped', () => {
  // The measured masses from the previous build. These were the defect: the
  // floor, the furniture and the backdrop were the same value, so the level was
  // invisible. If a future edit drifts back toward them, this test says so with
  // the same numbers the audit used.
  const shipped = {
    twilight: { mass: '#343541', ground: '#2c2d38' },
    tokyo: { mass: '#1b3a3a', ground: '#20293c' },
    foundry: { mass: '#3a231a', ground: '#3a2a24' },
    manga: { mass: '#2b2b30', ground: '#2c2c33' },
    synth: { mass: '#2c2140', ground: '#2a2338' },
    void: { mass: '#17223a', ground: '#1a2133' },
  };
  for (const [scene, pair] of Object.entries(shipped)) {
    const before = contrast(pair.mass, pair.ground);
    assert.ok(before < 1.25, `${scene} really did ship at ${before.toFixed(2)}:1`);
  }
  // And the replacement clears the bar the contract sets.
  for (const [scene, v] of Object.entries(SCENE_VALUE)) {
    const after = contrast(v.surface, v.ground);
    assert.ok(after >= VALUE_CONTRACT.surfaceVsGround,
      `${scene} ships at ${after.toFixed(2)}:1, needs ${VALUE_CONTRACT.surfaceVsGround}`);
  }
});

test('strata is quiet on purpose: it must not compete with the surface', () => {
  // A rule that demands high separation between every tier makes the backdrop
  // louder than the level — defect #3 of the chunk-9 audit. Strata is allowed
  // to sit close to the ground; it is not allowed to approach the surface.
  for (const [scene, v] of Object.entries(SCENE_VALUE)) {
    assert.ok(contrast(v.strata, v.ground) >= VALUE_CONTRACT.strataVsGround, scene);
    assert.ok(contrast(v.surface, v.strata) >= VALUE_CONTRACT.surfaceVsStrata, scene);
  }
});

test('contrast math matches the WCAG definition', () => {
  assert.equal(contrast('#ffffff', '#000000').toFixed(2), '21.00');
  assert.equal(contrast('#777777', '#777777').toFixed(2), '1.00');
  assert.ok(Math.abs(luminance('#ffffff') - 1) < 1e-9);
  assert.ok(luminance('#000000') === 0);
  // Order must not matter.
  assert.equal(contrast('#5a6b8f', '#101420'), contrast('#101420', '#5a6b8f'));
});

test('the art engine mirrors the palette exactly', async () => {
  // `splatr-art-engine.js` is a standalone module by contract (no imports), so
  // it carries its own copy of the six palettes. This pins the copy to the
  // source of truth; if they disagree the build fails here rather than in a
  // screenshot six weeks later.
  const engine = await import('../src/art/splatr-art-engine.js');
  const mirrored = engine.PIECE_MATERIAL;
  assert.ok(mirrored, 'the engine must expose PIECE_MATERIAL for this pin');
  for (const [scene, v] of Object.entries(SCENE_VALUE)) {
    assert.equal(mirrored[scene].mass, v.surface, `${scene} mass/surface drifted`);
    // The two planes that make a block a VOLUME. They were added after the
    // rendered frames showed pale cards floating on a detailed backdrop; if
    // either drifts, a boulder quietly turns back into a sticker.
    assert.equal(mirrored[scene].top, v.top, `${scene} top plane drifted`);
    assert.equal(mirrored[scene].foot, v.foot, `${scene} foot band drifted`);
    assert.equal(mirrored[scene].ground, v.ground, `${scene} ground drifted`);
    assert.equal(mirrored[scene].strata, v.strata, `${scene} strata drifted`);
    assert.equal(mirrored[scene].edge, v.walkLine, `${scene} walk line drifted`);
  }
});

test('the measured table is reported, so the evidence is not a claim', () => {
  const table = valueTable();
  assert.equal(table.length, 6);
  for (const row of table) {
    assert.ok(row.surfaceGround >= VALUE_CONTRACT.surfaceVsGround, row.scene);
    assert.ok(Number.isFinite(row.walkSurface) && row.walkSurface >= 1.9, row.scene);
  }
});
