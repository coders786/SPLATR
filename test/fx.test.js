import test from 'node:test';
import assert from 'node:assert/strict';
import { createFX, createFeel, MAX_PARTICLES, HERO_CLEAR, PALETTE, TIERS } from '../src/fx.js';

test('the pool never allocates after construction', () => {
  const fx = createFX(64, 3);
  // Fill, overflow, and drain repeatedly. If any of this allocated per
  // emission there would be a GC spike precisely when a kill happens — the
  // moment the player is looking at the screen.
  for (let round = 0; round < 40; round += 1) {
    for (let i = 0; i < 30; i += 1) fx.burst(0, 0, 'T3');
    fx.step();
  }
  const s = fx.stats();
  assert.equal(s.capacity, 64);
  assert.ok(s.live <= 64, 'live count is capped by capacity');
  assert.ok(s.dropped > 0, 'overflow is dropped, not grown');
  assert.ok(s.emitted > 64, 'emission really happened');
});

test('swap-remove keeps every live particle consistent', () => {
  const fx = createFX(8, 11);
  fx.burst(0, 0, 'T4');
  for (let i = 0; i < 200; i += 1) fx.step();
  // A long drain must leave exactly zero, not a stale slot.
  assert.equal(fx.stats().live, 0);
  // And it must still work afterwards — a broken swap leaves holes.
  fx.burst(10, 10, 'T2');
  assert.ok(fx.stats().live > 0);
});

test('batched paint issues at most one fill per palette bucket', () => {
  const fx = createFX(640, 5);
  for (let i = 0; i < 20; i += 1) fx.burst(i * 10, 0, 'T4');
  const calls = [];
  const sink = {
    begin() { calls.push('begin'); },
    rect() { calls.push('rect'); },
    quad() { calls.push('quad'); },
    fill() { calls.push('fill'); },
  };
  const fills = fx.paint(sink, null);
  assert.ok(fills <= PALETTE.length, `${fills} fills, budget is ${PALETTE.length}`);
  assert.equal(calls.filter((c) => c === 'fill').length, fills);
  // The important half: ONE path per fill, never one path per particle.
  // Streaks changed the shape vocabulary but not the batching contract: a
  // quad is four segments into the SAME path as the boxes in its bucket.
  assert.equal(calls.filter((c) => c === 'begin').length, fills);
  const shapes = calls.filter((c) => c === 'rect' || c === 'quad').length;
  assert.ok(shapes > fills, 'many motes, few passes');
});

test('particles never obscure the hero', () => {
  const fx = createFX(64, 9);
  // One burst centred exactly on the hero, plus one far away.
  fx.burst(0, 0, 'T4', { speed: 0 });
  fx.burst(400, 400, 'T4');
  let near = 0, far = 0;
  const sink = {
    begin() {},
    rect(px, py) {
      const d = Math.hypot(px, py);
      if (d < HERO_CLEAR) near += 1; else far += 1;
    },
    quad(x1, y1, x2, y2) {
      // Both ends of the streak must clear the hero, or its tail is on him.
      const d = Math.min(Math.hypot(x1, y1), Math.hypot(x2, y2));
      if (d < HERO_CLEAR) near += 1; else far += 1;
    },
    fill() {},
  };
  fx.paint(sink, { x: 0, y: 0 });
  assert.equal(near, 0, 'nothing inside the hero clear radius is drawn');
  assert.ok(far > 0, 'the far burst still draws');
});

test('feedback is proportional to importance', () => {
  const order = ['T0', 'T1', 'T2', 'T3', 'T4'];
  for (let i = 1; i < order.length; i += 1) {
    const a = TIERS[order[i - 1]], b = TIERS[order[i]];
    assert.ok(b.count > a.count, `${order[i]} must emit more than ${order[i - 1]}`);
    assert.ok(b.stop >= a.stop, `${order[i]} must not stop less`);
    assert.ok(b.shake >= a.shake, `${order[i]} must not shake less`);
  }
  // Routine actions must never get hit-stop; that is the rule that keeps the
  // big moments big.
  assert.equal(TIERS.T0.stop, 0);
  assert.equal(TIERS.T1.stop, 0);
  assert.equal(TIERS.T0.shake, 0);
});

test('reduced motion scales the whole system down and keeps it deterministic', () => {
  const a = createFX(640, 12), b = createFX(640, 12);
  b.setReduced(true);
  const na = a.burst(0, 0, 'T4');
  const nb = b.burst(0, 0, 'T4');
  assert.ok(nb < na, 'reduced motion emits fewer particles');
  assert.ok(nb > 0, 'reduced motion does not remove feedback entirely');
  // Same seed, same result: the screenshot harness depends on this.
  const c = createFX(640, 12), d = createFX(640, 12);
  c.burst(5, 5, 'T3'); d.burst(5, 5, 'T3');
  c.step(3); d.step(3);
  assert.deepEqual(Array.from(c.read().x), Array.from(d.read().x));
});

test('hit-stop freezes for the tier budget and then releases', () => {
  const feel = createFeel();
  assert.equal(feel.tick(), false, 'nothing frozen by default');
  feel.hit('T3');
  let frozen = 0;
  while (feel.tick()) frozen += 1;
  assert.equal(frozen, TIERS.T3.stop);
  assert.equal(feel.tick(), false);
});

test('shake decays to rest and is off under reduced motion', () => {
  const feel = createFeel();
  feel.hit('T4');
  const first = feel.offset(true);
  assert.ok(Math.hypot(first.x, first.y) > 0, 'a big hit shakes');
  for (let i = 0; i < 200; i += 1) feel.offset(true);
  const rest = feel.offset(true);
  assert.deepEqual(rest, { x: 0, y: 0 }, 'shake must return to rest, never persist');
  const quiet = createFeel();
  quiet.hit('T4');
  assert.deepEqual(quiet.offset(false), { x: 0, y: 0 }, 'no shake when motion is off');
});

test('capacity is the documented budget', () => {
  assert.equal(MAX_PARTICLES, 640);
  // 640 at 2 px is ~2.5k px of fill — deliberately small next to the frame.
  assert.ok(MAX_PARTICLES > TIERS.T4.count * 8, 'at least eight boss bursts can coexist');
});

test('the engine owns the particle painter, and its palette matches', async () => {
  // All Canvas work lives in the art engine (enforced by art-engine.test.js).
  // This pins the engine's copy of the palette to the simulation's.
  const art = await import('../src/art/splatr-art-engine.js');
  assert.equal(typeof art.drawParticles, 'function');
  assert.deepEqual([...art.PARTICLE_COLORS], [...PALETTE]);
  // And it really paints: six buckets means at most six fills.
  const fx = createFX(64, 4);
  for (let i = 0; i < 10; i += 1) fx.burst(i * 7, 0, 'T3');
  const calls = { begin: 0, rect: 0, quad: 0, fill: 0 };
  const ctx = {
    beginPath() { calls.begin += 1; }, rect() { calls.rect += 1; },
    moveTo() {}, lineTo() {}, closePath() { calls.quad += 1; },
    fill() { calls.fill += 1; }, set fillStyle(v) { this._f = v; }, get fillStyle() { return this._f; },
  };
  const fills = art.drawParticles(ctx, fx, null);
  assert.ok(fills > 0 && fills <= PALETTE.length);
  assert.equal(calls.fill, fills);
  assert.equal(calls.begin, fills);
});

test('a big hit is a MIX of debris and sparks, and a small one is not', () => {
  // The defect this replaces: every particle was a square on the same shrink
  // ramp, so a T2 hit and a T3 hit were the same picture at different scales.
  // Shape is now what separates them, and the separation has to be measured --
  // a "sparks" flag nobody reads would pass a source scan and change nothing.
  const count = (tier) => {
    const fx = createFX(256, 5);
    fx.burst(0, 0, tier, { speed: 1 });
    let boxes = 0, sparks = 0;
    const sink = {
      begin() {}, fill() {},
      rect() { boxes += 1; },
      quad() { sparks += 1; },
    };
    fx.paint(sink, null);
    return { boxes, sparks };
  };
  const small = count('T1');
  const big = count('T4');
  // A footstep-size effect is debris only: a 0.5 px/tick mote stretched along
  // its motion reads as noise, not as a spark.
  assert.equal(small.sparks, 0, 'a small hit must not emit streaks');
  assert.ok(small.boxes > 0);
  // A break is a spray with sparks in it.
  assert.ok(big.sparks > 0, 'a large hit must emit streaks');
  assert.ok(big.boxes > big.sparks, 'sparks are a minority: they accent, not flood');
});

test('a caller can force a single shape for effects that are all one kind', () => {
  // A dash trail is all streak; a rubble break is all box. Without this the
  // shape mix would make every effect in the game the same texture.
  const fx = createFX(256, 6);
  fx.burst(0, 0, 'T3', { spark: 1 });
  fx.burst(0, 0, 'T3', { spark: 0 });
  let boxes = 0, sparks = 0;
  fx.paint({ begin() {}, fill() {}, rect() { boxes += 1; }, quad() { sparks += 1; } }, null);
  assert.ok(sparks > 0, 'forced streaks emit streaks');
  assert.ok(boxes > 0, 'forced boxes emit boxes');
});

test('a streak follows its own velocity', () => {
  // The streak must be ALONG the motion, or it is a rotated rectangle the
  // player cannot decode. Emit a single forced spark moving right and check
  // the quad's axis.
  const fx = createFX(64, 7);
  fx.burst(0, 0, 'T3', { spark: 1, dir: { x: 1, y: 0 }, spread: 0, speed: 2 });
  let axis = null;
  fx.paint({
    begin() {}, fill() {}, rect() {},
    quad(x1, y1, x2, y2) { axis = { dx: Math.abs(x2 - x1), dy: Math.abs(y2 - y1) }; },
  }, null);
  assert.ok(axis, 'a streak was drawn');
  // Travelling along +x, the quad is long in x and thin in y.
  assert.ok(axis.dx > axis.dy * 2, `streak axis should follow velocity, got ${JSON.stringify(axis)}`);
});
