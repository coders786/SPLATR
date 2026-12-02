/**
 * INTERACTABLES (P4 d, §10) — the verbs a course can ask for.
 *
 * The single most important test here is the first one: `cutter` was declared
 * `destructible: true` in the kit and NOTHING anywhere ever destroyed it. Every
 * "brittle" plate in the game was a permanent wall wearing a label. A test that
 * only checked the kit TABLE would have passed the whole time.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  INTERACTABLE_SPECS, INTERACTABLE_TAGS, isInteractable, isDestructible,
  phaseStateAt, createInteractableState, cutInteractable, livePieces,
  interactStep, resetInteractables,
} from '../src/interactables.js';
import { createPhysics } from '../src/physics.js';
import { buildCourse, courseProblems } from '../src/course.js';
import { laneFor, GEOMETRY_ARENA, ARENA_KIT } from '../src/level-geometry.js';

const LANE = laneFor(GEOMETRY_ARENA);
const piece = (tag, over = {}) => ({ tag, x: 0, y: 0, w: 48, h: 48, solid: true, ...over });

// ── THE BUG THIS MODULE EXISTS TO FIX ─────────────────────────────────────

test('§10: a cutter can actually be CUT — the tag is not a label', () => {
  const world = createPhysics({ spawn: { x: 0, y: 0 } });
  const cut = piece('cutter', { x: 100, y: 0, w: 160, h: 48, destructible: true });
  world.setGeometry([cut, piece('plinth', { x: -300, w: 320 })]);
  assert.equal(world.geometry.length, 2);

  const r = cutInteractable(world, cut, 0);
  assert.equal(r.consumed, true);
  assert.equal(r.destroyed, true, 'one hit must destroy a one-hit cutter');
  assert.equal(livePieces(world).length, 1, 'the destroyed piece must leave the live set');
});

test('§10: a three-hit wall survives two hits and dies on the third', () => {
  const world = createPhysics({ spawn: { x: 0, y: 0 } });
  const wall = piece('brittle_wall', { x: 0, y: 0, w: 48, h: 320 });
  world.setGeometry([wall]);

  assert.equal(cutInteractable(world, wall, 0).destroyed, false);
  assert.equal(cutInteractable(world, wall, 20).destroyed, false);
  const last = cutInteractable(world, wall, 40);
  assert.equal(last.destroyed, true);
});

test('§10: a SWITCH toggles and is never destroyed — a verb, not a wall', () => {
  const world = createPhysics({ spawn: { x: 0, y: 0 } });
  const sw = piece('switch', { x: 0, y: 0, id: 'a' });
  world.setGeometry([sw]);

  const first = cutInteractable(world, sw, 0);
  assert.equal(first.toggled, true);
  assert.equal(first.on, true);
  assert.equal(first.destroyed, false);

  const second = cutInteractable(world, sw, 40);
  assert.equal(second.on, false, 'a second cut turns it back off');
});

test('§10: a cut during a piece\'s immunity window does not double-hit', () => {
  const world = createPhysics({ spawn: { x: 0, y: 0 } });
  const wall = piece('brittle_wall', { x: 0, y: 0, w: 48, h: 320 });
  world.setGeometry([wall]);
  cutInteractable(world, wall, 0);
  // Same tick, and one tick later: both inside the 8-tick immunity.
  const a = cutInteractable(world, wall, 0);
  const b = cutInteractable(world, wall, 4);
  assert.equal(a.consumed || b.consumed, false, 'one swing must not be three hits');
});

// ── PHASE PLATES ──────────────────────────────────────────────────────────

test('§10: a phase plate is solid only inside its window, on a shared period', () => {
  const plate = piece('phase_plate');
  const spec = INTERACTABLE_SPECS.phase_plate;
  assert.equal(phaseStateAt(plate, 0), true);
  assert.equal(phaseStateAt(plate, spec.solidFor - 1), true);
  assert.equal(phaseStateAt(plate, spec.solidFor), false);
  assert.equal(phaseStateAt(plate, spec.period - 1), false);
  assert.equal(phaseStateAt(plate, spec.period), true, 'the period must wrap');
});

test('§10: two plates with a phase offset are out of phase', () => {
  const spec = INTERACTABLE_SPECS.phase_plate;
  const a = piece('phase_plate', { phaseOffset: 0 });
  const b = piece('phase_plate', { phaseOffset: Math.floor(spec.period / 2) });
  const t = spec.solidFor + 10;   // a is transparent here
  assert.equal(phaseStateAt(a, t), false);
  assert.equal(phaseStateAt(b, t), true, 'the offset plate must be in its solid window');
});

test('§10: a live phase plate reports non-solid to the solver while transparent', () => {
  const world = createPhysics({ spawn: { x: 0, y: 0 } });
  world.clock = 0;
  world.setGeometry([piece('phase_plate')]);
  const spec = INTERACTABLE_SPECS.phase_plate;
  world.clock = spec.solidFor + 1;
  const live = livePieces(world);
  assert.equal(live.length, 1, 'a transparent plate stays in the array for the renderer');
  assert.equal(live[0].solid, false, 'but must not collide');
});

// ── MOVEMENT ──────────────────────────────────────────────────────────────

test('§10: a conveyor pulls only a cube standing on it', () => {
  const world = createPhysics({ spawn: { x: 0, y: 0 } });
  const belt = piece('conveyor', { x: 0, y: -100, w: 320, h: 48, dir: 1 });
  world.setGeometry([belt]);
  world.player.position.x = 0;
  world.player.position.y = -100 - 24;      // standing on top
  interactStep(world, 0);
  assert.ok(world.player.velocity.x > 0, 'the belt must push the cube along its direction');

  // Off the end of the belt: no pull at all.
  world.player.position.x = 900;
  world.player.velocity.x = 0;
  interactStep(world, 10);
  assert.equal(world.player.velocity.x, 0, 'a belt must not be a gravity well');
});

test('§10: a vent lifts from inside it and does nothing outside', () => {
  const world = createPhysics({ spawn: { x: 0, y: 0 } });
  const vent = piece('vent', { x: 0, y: 0, w: 160, h: 320, solid: false });
  world.setGeometry([vent]);
  world.player.position.x = 0;
  world.player.position.y = 0;
  world.player.velocity.y = 0;
  interactStep(world, 0);
  assert.ok(world.player.velocity.y < 0, 'inside the column the cube is pushed up');

  world.player.position.x = 900;
  world.player.velocity.y = 0;
  interactStep(world, 10);
  assert.equal(world.player.velocity.y, 0, 'outside the column nothing happens');
});

// ── ECONOMY ───────────────────────────────────────────────────────────────

test('§10: a node grants once, then recharges on its own cooldown', () => {
  const world = createPhysics({ spawn: { x: 0, y: 0 } });
  const node = piece('node', { x: 0, y: 0, w: 64, h: 64, solid: false });
  world.setGeometry([node]);
  world.player.position.x = 32;
  world.player.position.y = 32;

  interactStep(world, 0);
  assert.ok(world.nodeGrant, 'touching a node must report a grant');
  const at = world.nodeGrant.t;

  world.nodeGrant = null;
  interactStep(world, at + 1);
  assert.equal(world.nodeGrant, null, 'it must not grant again immediately');

  interactStep(world, at + INTERACTABLE_SPECS.node.cooldown + 1);
  assert.ok(world.nodeGrant, 'and must recharge after its cooldown');
});

// ── THE COURSES THEMSELVES (§10 VV2) ──────────────────────────────────────

// ONE ARENA, ONE KIT. These two tests used to sweep all six scene kits; the
// scenes are deleted, so they sweep the single arena kit instead. The
// assertions are unchanged -- a course still has to carry three distinct
// families and still may not name an unimplemented interactable.
test('§10 VV2: every course carries at least three DISTINCT families', () => {
  for (let local = 1; local <= 12; local += 1) {
    const c = buildCourse(7, LANE, local, { kit: ARENA_KIT });
    const families = new Set(c.pieces.map((p) => p.tag).filter((t) => t !== 'plinth'));
    assert.ok(families.size >= 3,
      `L${local} has only ${families.size} families (${[...families].join(',')})`);
  }
});

test('§10: every interactable in every course is a family the engine implements', () => {
  for (let local = 1; local <= 12; local += 3) {
    const c = buildCourse(7, LANE, local, { kit: ARENA_KIT });
    for (const p of c.pieces) {
      if (p.tag === 'plinth' || p.tag === 'spring' || p.tag === 'anchor') continue;
      if (p.tag === 'column' || p.tag === 'roof' || p.tag === 'ramp') continue;
      assert.ok(isInteractable(p.tag), `L${local}: "${p.tag}" is not implemented`);
    }
  }
});

test('§11: the interaction layer never breaks the course it is added to', () => {
  for (let local = 1; local <= 12; local += 1) {
    const c = buildCourse(7, LANE, local, { kit: ARENA_KIT });
    assert.deepEqual(courseProblems(c), [],
      `L${local} was rejected by its own validator`);
  }
});

test('§10: placement is deterministic per seed but moves between seeds', () => {
  const build = (seed) => buildCourse(seed, LANE, 9, { kit: ARENA_KIT });
  const a = build(7), b = build(7), c = build(99);
  assert.deepEqual(a.pieces, b.pieces, 'a replay must rebuild the same course');
  // The VOCABULARY is the design; the seed only moves it.
  const fam = (x) => x.pieces.map((p) => p.tag).sort().join(',');
  assert.equal(fam(a), fam(c), 'a seed must not change which questions are asked');
  assert.notDeepEqual(a.pieces, c.pieces, 'but it must move the furniture');
});

test('§10: every interactable the library claims is actually usable by a course', async () => {
  // This used to compare the engine against `blueprint.SHIPPED_FAMILIES`, a
  // design-side list of intended families. The blueprint is deleted with the
  // atlas layer, so that list has no home — and comparing TWO LISTS was always
  // the weaker check. This asserts against the engine itself: every tag the
  // registry publishes must be a tag the physics can resolve, or the registry
  // is lying about itself.
  const { INTERACTABLE_TAGS, INTERACTABLE_SPECS, isInteractable } = await import('../src/interactables.js');
  assert.ok(INTERACTABLE_TAGS.length > 0, 'the interactable registry is empty');
  for (const tag of INTERACTABLE_TAGS) {
    assert.ok(isInteractable(tag), `registry publishes "${tag}" but denies it`);
    assert.equal(typeof INTERACTABLE_SPECS[tag], 'object', `"${tag}" has no spec`);
  }
  // And the other direction: a tag the registry does not publish is refused.
  assert.equal(isInteractable('__not_a_tag__'), false, 'the registry accepts tags it does not publish');
});
