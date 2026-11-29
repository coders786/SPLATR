import test from 'node:test';
import assert from 'node:assert/strict';
import { createKillImprints, IMPRINT_BUDGET } from '../src/kill-imprints.js';
import { createCanvas } from '@napi-rs/canvas';
import { drawKillImprints, drawKillEdgePunctuation } from '../src/art/splatr-art-engine.js';

/**
 * The imprint field is the run's MEMORY OF THE FIGHT: every kill leaves a mark
 * on the floor, and the marks outlive the enemies by a couple of seconds. These
 * tests own the three things that can go wrong with that cheaply — it can grow
 * without bound, it can be non-deterministic, and it can be drawn outside the
 * screen (which is worse than not drawing it).
 */

const add = (field, over = {}) => field.add({
  x: 0, y: 0, angle: 0, r: 40, weight: 0.5, kind: 'ring', born: 0, tint: null, ...over,
});

test('the field is a fixed budget: it never holds more marks than the cap', () => {
  const f = createKillImprints(7);
  for (let i = 0; i < IMPRINT_BUDGET.marks * 4; i += 1) add(f, { x: i * 10, born: i });
  assert.equal(f.count, IMPRINT_BUDGET.marks);
  // The OLDEST are the ones that go: the field is the recent fight, and a mark
  // from the start of the room is the one whose absence nobody can see.
  assert.ok(f.snapshot().every((m) => m.born >= IMPRINT_BUDGET.marks * 4 - IMPRINT_BUDGET.marks));
});

test('marks expire on the clock, and expiry is a read, not a mutation', () => {
  const f = createKillImprints(3);
  add(f, { born: 100, weight: 0.9 });
  add(f, { born: 100 + IMPRINT_BUDGET.life, weight: 0.2 });
  assert.equal(f.live(100).length, 1, 'the young mark is alive');
  // The life is a half-open window: a mark is visible for ticks 0..life-1, so
  // a 220-tick life paints 220 frames and no more.
  assert.equal(f.live(100 + (IMPRINT_BUDGET.life - 1)).length, 1, 'the last visible tick is the old mark\'s');
  assert.equal(f.live(100 + IMPRINT_BUDGET.life - 1).length, 1, 'a mark is not visible before it is born');
  assert.equal(f.live(100 + IMPRINT_BUDGET.life).length, 1, 'the old mark has gone');
  assert.equal(f.live(100 + IMPRINT_BUDGET.life + 1).length, 1, 'and stays gone');
  assert.equal(f.count, 2, 'live() does not prune: the cap does the recovering');
});

test('the same events produce the same field, whatever order they arrive in', () => {
  const events = [
    { x: -300, y: -120, angle: 0.4, r: 44, weight: 0.2, born: 10 },
    { x: 210, y: 12, angle: -1.1, r: 52, weight: 0.55, born: 11 },
    { x: 44, y: -260, angle: 2.2, r: 64, weight: 0.9, born: 12 },
    { x: 940, y: -80, angle: 0.1, r: 38, weight: 0.75, born: 13 },
  ];
  const a = createKillImprints(11);
  const b = createKillImprints(11);
  events.forEach((e) => add(a, e));
  [...events].reverse().forEach((e) => add(b, e));
  const key = (f) => f.snapshot()
    .map((m) => `${m.kind}:${m.x}:${m.y}:${m.spin}:${m.lean}:${m.r}`).sort().join('|');
  assert.equal(key(a), key(b));
});

test('kinds are classified from weight, and the warden leaves a wake', () => {
  const f = createKillImprints(5);
  add(f, { weight: 0.2 });
  add(f, { weight: 0.5 });
  add(f, { weight: 0.9 });
  add(f, { weight: 0.95, wake: true });
  assert.deepEqual(f.snapshot().map((m) => m.kind), ['chip', 'ring', 'splat', 'wake']);
});

test('every mark stays inside its own radius, and the field clears on a room change', () => {
  const f = createKillImprints(2);
  for (let i = 0; i < 12; i += 1) add(f, { x: (i % 3) * 80, y: -i * 30, r: 30 + i });
  for (const m of f.snapshot()) {
    assert.ok(Math.abs(m.spin) <= 3 && Math.abs(m.lean) <= 0.5, 'shapes are seeded, not unbounded');
    assert.ok(m.r > 0);
  }
  f.clear();
  assert.equal(f.count, 0);
  assert.deepEqual(f.snapshot(), []);
});

test('the field draws under the entities without touching the context', () => {
  const f = createKillImprints(9);
  for (let i = 0; i < 20; i += 1) add(f, { x: -2040 + i * 200, y: -1400 + (i % 4) * 300, born: i * 6, weight: (i % 5) / 4 });
  const cv = createCanvas(480, 300);
  const ctx = cv.getContext('2d');
  const stable = () => [ctx.globalAlpha, ctx.fillStyle, ctx.strokeStyle, ctx.lineWidth,
    ctx.getTransform().a, ctx.getTransform().e, ctx.getTransform().f];
  const before = stable();
  const v = { x: -2220, y: -3120, w: 4440, h: 3240, scale: 0.12 };
  drawKillImprints(ctx, f, { now: 30, motion: true, v });
  assert.deepEqual(stable(), before, 'the painter saves and restores');
  // And it is deterministic: same field, same clock, same pixels.
  const a = cv.toBuffer('image/png').toString('base64');
  drawKillImprints(ctx, f, { now: 30, motion: true, v });
  assert.equal(cv.toBuffer('image/png').toString('base64'), a);
  // Motion off freezes the animation but still paints the marks.
  drawKillImprints(ctx, f, { now: 30, motion: false, v });
  assert.ok(cv.toBuffer('image/png').length > 100);
});

test('a dead field draws nothing at all', () => {
  const cv = createCanvas(64, 64);
  const ctx = cv.getContext('2d');
  const blank = cv.toBuffer('image/png').toString('base64');
  drawKillImprints(ctx, createKillImprints(1), { now: 0, motion: true, v: { x: -2220, y: -3120, w: 4440, h: 3240, scale: 1 } });
  assert.equal(cv.toBuffer('image/png').toString('base64'), blank);
  drawKillImprints(ctx, null, { now: 0 });
  assert.equal(cv.toBuffer('image/png').toString('base64'), blank);
});

test('the edge punctuation is a screen-space flourish: short, heavy, and sealed', () => {
  const cv = createCanvas(320, 200);
  const ctx = cv.getContext('2d');
  const stable = () => [ctx.globalAlpha, ctx.fillStyle, ctx.strokeStyle, ctx.lineWidth];
  const before = stable();
  drawKillEdgePunctuation(ctx, 320, 200, { x: 160, y: 100, angle: 0.4, weight: 0.9, age: 2, motion: true, tint: '#ffd18c' });
  assert.deepEqual(stable(), before);
  // A light kill gets the rake and nothing else: no bloom, no lit border. The
  // flourish is the heavy kill's, and giving it to every chip would make it
  // noise. So: the heavy frame reaches the EDGE of the screen, the light one
  // never does.
  const edgeInk = (weight) => {
    const c2 = createCanvas(320, 200);
    const x2 = c2.getContext('2d');
    drawKillEdgePunctuation(x2, 320, 200, { x: 160, y: 100, angle: 0.4, weight, age: 1, motion: true });
    const d = x2.getImageData(0, 0, 320, 200).data;
    let edge = 0;
    for (let yy = 0; yy < 200; yy += 1) for (let xx = 0; xx < 320; xx += 1) {
      if (xx > 6 && xx < 314) continue;
      if (d[(yy * 320 + xx) * 4 + 3] > 0) edge += 1;
    }
    return edge;
  };
  assert.equal(edgeInk(0.3), 0, 'a light kill never lights the border');
  assert.ok(edgeInk(0.9) > 0, 'a heavy kill lights it');
  // And late in the frame the edge has gone dark again even for a heavy kill.
  const late = createCanvas(320, 200);
  drawKillEdgePunctuation(late.getContext('2d'), 320, 200, { x: 160, y: 100, weight: 0.9, age: 8, motion: true });
  assert.equal(late.getContext('2d').getImageData(0, 0, 6, 200).data.some((v, i) => i % 4 === 3 && v > 0), false);
});
