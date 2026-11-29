import test from 'node:test';
import assert from 'node:assert/strict';
import { planEncounter, encounterBrief } from '../src/encounters.js';
import { sheetFor, sceneFor } from '../src/level-plan.js';
import { geometryFor } from '../src/level-geometry.js';

// ═══════════════════════════════════════════════════════════════════════════
// BODIES STAND ON ARCHITECTURE — the fix, pinned.
// ═══════════════════════════════════════════════════════════════════════════
//
// Measured on the shipped build before this: of every enemy a player could see
// in the first frame, 17 of 17 were treading empty air. Not hovering over a
// gap, not dropping in — placed into a 6x6 lattice of absolute coordinates that
// was never compared against the room. The formation fit the BAND (that was an
// earlier chunk's fix) and never touched the FLOOR.
//
// A 2D platformer promises that a body in the frame is standing on something,
// or is visibly arriving. An enemy in the void can be neither run from nor
// jumped at nor read. That is the mechanical root of "the levels make no sense".

const room = (n) => geometryFor(n, sceneFor(n).id, sheetFor(n).local);

test('every placed enemy is standing on a deck, across all 72 levels', () => {
  let floating = 0, total = 0;
  for (let n = 1; n <= 72; n += 1) {
    const g = room(n);
    const decks = g.pieces.filter((p) => p && p.solid !== false && Number.isFinite(p.top));
    const plan = planEncounter(9001, n, { x: 0, y: 0 }, 0, g);
    for (const spec of plan.specs) {
      total += 1;
      const held = decks.some((d) => spec.x >= d.x - 12 && spec.x <= d.x + d.w + 12
        && spec.y > d.top - 52 && spec.y < d.top + 10);
      if (!held) floating += 1;
    }
  }
  assert.equal(floating, 0,
    `${floating}/${total} placed bodies are not on a deck`);
});

test('the placement does not cost the player a single body', () => {
  // Snapping to decks is worthless if it quietly discards cells: a wave that
  // arrives with 18 bodies when its brief declared 24 is a different fight.
  // The budget is the brief's, and the formation must deliver all of it.
  for (let n = 1; n <= 72; n += 1) {
    const planned = planEncounter(9001, n, { x: 0, y: 0 }, 0, room(n));
    const declared = encounterBrief(n, 9001).total;
    assert.equal(planned.specs.length, declared,
      `level ${n} declared ${declared} bodies and placed ${planned.specs.length}`);
  }
});

test('a room with no geometry keeps the old behaviour instead of throwing', () => {
  // The training yard and several tests run without a room. Placement must
  // degrade to the raw lattice, not crash and not empty the wave.
  const plan = planEncounter(3, 4, { x: 0, y: 0 }, 0, null);
  assert.ok(plan.specs.length > 0);
  assert.equal(plan.specs.length, encounterBrief(4, 3).total);
});

test('the formation keeps its shape, so it is not a wall of one line', () => {
  // Snapping everything to the nearest deck would collapse a formation onto a
  // single plateau and destroy the rows the design uses. A 12-body wave must
  // still occupy more than a couple of distinct heights.
  const plan = planEncounter(9001, 6, { x: 0, y: 0 }, 0, room(6));
  const heights = new Set(plan.specs.map((s) => Math.round(s.y / 40)));
  assert.ok(heights.size >= 2,
    `a ${plan.specs.length}-body formation sits on ${heights.size} height(s)`);
});
