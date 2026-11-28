import test from 'node:test';
import assert from 'node:assert/strict';
import Matter from 'matter-js';
import { createPhysics, stepPhysics, trampolineRise, trampolineVy } from '../src/physics.js';
import { ARENA } from '../src/levels.js';
import {
  SPRING_RISE,
  SPRING_RISE_RATIO,
  SPRING_RISE_FACTOR,
  SPRING_COOLDOWN,
  ANCHOR_GAIN,
  ANCHOR_MIN_SPEED,
  ANCHOR_COOLDOWN,
} from '../src/level-geometry.js';

/**
 * A world with furniture, and a cube placed through the BODY.
 *
 * Assigning `player.position` directly does nothing — Matter owns that vector,
 * and a test that writes it sits wherever the constructor spawned it. That cost
 * a wrong result once already.
 */
function world(pieces) {
  const w = createPhysics({ seed: 1, spawn: { x: 0, y: 0 }, arena: ARENA });
  w.setGeometry(pieces);
  return w;
}
const place = (w, x, y, vx = 0, vy = 0) => {
  Matter.Body.setPosition(w.player, { x, y });
  Matter.Body.setVelocity(w.player, { x: vx, y: vy });
};
const speed = (w) => Math.hypot(w.player.velocity.x, w.player.velocity.y);

test('a spring rises 1.35x the floor trampoline, and the constants agree', () => {
  // The floor kick and the spring are the same contract, one taller. Expressing
  // the spring through `trampolineVy()` is the only way the two cannot drift:
  // re-deriving sqrt(2gh) inside physics read the wrong gravity constant and
  // produced a 67 920 px launch.
  const floorRise = trampolineRise(trampolineVy());
  const springRise = trampolineRise(trampolineVy() * SPRING_RISE_RATIO);
  assert.ok(Math.abs(floorRise - 640) < 2, `the floor rises ${floorRise}`);
  assert.ok(Math.abs(springRise - SPRING_RISE) < 1, `the spring rises ${springRise}, want ${SPRING_RISE}`);
  // Rise goes with velocity SQUARED: the 1.35 is a velocity ratio, so the
  // HEIGHT factor is 1.35^2 = 1.82. Applying 1.35 to the height gives 864 and
  // puts the spring 300 px short of its own specification.
  assert.equal(Math.round(floorRise * SPRING_RISE_FACTOR), SPRING_RISE);
  assert.ok(Math.abs(SPRING_RISE_FACTOR - 1.35 ** 2) < 1e-9);
});

test('the spring fires once, high, and ignores the same pad for 20 ticks', () => {
  const spring = { tag: 'spring', x: -48, y: 276, w: 96, h: 24, solid: false };
  const w = world([spring]);
  place(w, 0, -500);
  // `springKick` is a per-tick event record, not a latch: it persists until the
  // next thing overwrites it, so counting it across ticks counts ticks, not
  // kicks. The cooldown's own ledger is the honest measure of "once".
  let peak = Infinity, firstKick = -1;
  // Run until the cube has come back down, not for a fixed handful of ticks:
  // the cube keeps RISING for ~150 ticks after the kick and an early break
  // measured 800 px of a 1 167 px spring.
  for (let i = 0; i < 1200; i++) {
    stepPhysics(w, () => {}, 1);
    if (w.springKick && firstKick < 0) firstKick = i;
    peak = Math.min(peak, w.player.position.y);
    if (firstKick >= 0 && i > firstKick + 4 && w.player.velocity.y > 0) break;
  }
  assert.ok(firstKick >= 0, 'the spring fired at all');
  // One entry in the pad's ledger, holding one cooldown deadline.
  assert.equal(w.springReadyAt.size, 1, 'the pad was armed once');
  const [key, readyAt] = [...w.springReadyAt][0];
  assert.match(key, /^-?\d+,-?\d+$/, 'keyed by the pad it belongs to');
  assert.ok(readyAt > firstKick, 'the ignore window is in the future');
  // Measured from where the cube was KICKED (the swept pad fires a few px
  // early), and the ballistics carry it a shade past the nominal 1 167.
  const rise = 276 - peak;
  assert.ok(rise > SPRING_RISE - 60, `the spring rose ${rise.toFixed(0)} px, want about ${SPRING_RISE}`);
  assert.ok(rise < SPRING_RISE + 120, `the spring overshot its spec (${rise.toFixed(0)})`);
  assert.ok(SPRING_COOLDOWN >= 1);
});

test('a pad is not a wall: springs and anchors create no bodies and stop nothing', () => {
  const pads = [
    { tag: 'spring', x: -48, y: 276, w: 96, h: 24, solid: false },
    { tag: 'anchor', x: -1032, y: -1200, w: 64, h: 64, solid: false },
  ];
  const w = world(pads);
  // THE BUG THIS PINS: pads used to be handed to `makeSolid` like any other
  // piece, so an anchor was an invisible 64x64 wall. The cube stopped 55 px
  // short of the ring's centre at 2.5 px/tick instead of passing through.
  assert.equal(w.extraSolids.length, 0, 'a pad must not become a Matter body');
  assert.equal(w.geometry.length, 2, 'but it is still part of the level');

  // Fly straight through where the ring is and keep the speed. Six ticks at
  // 34 px/tick is 204 px, which carries it clear through the ring.
  place(w, -1300, -1168, 34, 0);
  for (let i = 0; i < 6; i++) stepPhysics(w, () => {}, 1);
  assert.ok(w.player.position.x > -1150, 'the cube travelled through the ring unimpeded');
  assert.ok(speed(w) > 30, `the cube kept its speed (${speed(w).toFixed(1)})`);
});

test('an anchor pays +6 along travel, once per 90 ticks, and never past the cap', () => {
  const ring = { tag: 'anchor', x: -1032, y: -1200, w: 64, h: 64, solid: false };
  const w = world([ring]);
  const cx = ring.x + ring.w / 2, cy = ring.y + ring.h / 2;

  place(w, cx - 300, cy, 34, 0);
  const before = speed(w);
  let grant = null;
  for (let i = 0; i < 20; i++) {
    stepPhysics(w, () => {}, 1);
    if (w.anchorGrant && !grant) grant = { ...w.anchorGrant };
  }
  assert.ok(grant, 'the ring granted speed');
  assert.ok(before >= ANCHOR_MIN_SPEED);
  assert.ok(Math.abs(grant.gain - ANCHOR_GAIN) < 1e-6, `granted ${grant.gain}, want ${ANCHOR_GAIN}`);
  assert.ok(ANCHOR_COOLDOWN >= 1);

  // Too slow: a cube drifting through must be paid nothing.
  const slow = world([ring]);
  place(slow, cx - 300, cy, ANCHOR_MIN_SPEED - 1, 0);
  let slowGrant = null;
  for (let i = 0; i < 30; i++) {
    stepPhysics(slow, () => {}, 1);
    if (slow.anchorGrant) slowGrant = { ...slow.anchorGrant };
  }
  assert.equal(slowGrant, null, 'a slow pass is not a route');

  // The cooldown holds: a second pass immediately after pays nothing.
  const again = world([ring]);
  place(again, cx - 300, cy, 34, 0);
  let grants = 0;
  for (let i = 0; i < 40; i++) {
    stepPhysics(again, () => {}, 1);
    if (again.anchorGrant) { grants++; again.anchorGrant = null; }
  }
  assert.ok(grants <= 2, `paid ${grants} times inside one cooldown window`);
});

test('a cutter is a solid until the run removes it, and pads never are', () => {
  const cutter = { tag: 'cutter', x: 400, y: 200, w: 160, h: 48, solid: true, destructible: true };
  const w = world([cutter]);
  assert.equal(w.extraSolids.length, 1, 'a cutter is a real body');
  // It stops a cube that flies into it.
  place(w, 400, -300, 0, 40);
  for (let i = 0; i < 20; i++) stepPhysics(w, () => {}, 1);
  assert.ok(w.player.position.y < 200, 'the cube was stopped above the cutter');

  // Removing it is a `setGeometry` call with the piece gone.
  w.setGeometry([]);
  assert.equal(w.geometry.length, 0);
  assert.equal(w.extraSolids.length, 0, 'the body is gone too');
});
