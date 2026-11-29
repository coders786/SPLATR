import test from 'node:test';
import assert from 'node:assert/strict';
import { geometryFor } from '../src/level-geometry.js';
import { sheetFor, sceneFor } from '../src/level-plan.js';
import { ROOM_BEATS } from '../src/room-plans.js';

// ═══════════════════════════════════════════════════════════════════════════
// A BEAT IS A PROMISE ABOUT HOW THE ROOM PLAYS
// ═══════════════════════════════════════════════════════════════════════════
//
// `ROOM_BEATS` names every slot OPEN / FUNNEL / ARENA / PINCER / CLIMB. Those
// words are a claim: that the room's SHAPE shapes the fight, and that twelve
// rooms are not twelve drawings of one idea.
//
// Measured across all 72 spawn frames, the claim was thin. Average open floor
// in the spawn lens: OPEN 1902px, FUNNEL 1973, ARENA 2043, PINCER 1400,
// CLIMB 1888. Average aerial footholds: OPEN 1.3, FUNNEL 0.5, ARENA 0.5,
// PINCER 1.5, CLIMB 1.0. ARENA -- which should be the most open floor in the
// game -- had 0.5 pieces above the half-height, i.e. no vertical structure at
// all. PINCER, which should flank you ACROSS open ground, had the LEAST open
// floor of any beat.
//
// These tests do not demand a rewrite. They pin the two properties the names
// actually promise, so that a room claiming a beat has to deliver it, and so
// that drift away from it fails loudly instead of quietly becoming "12 rooms".

const LENS = 693;
const HALF_H = -512;

function profile(n) {
  const g = geometryFor(n, sceneFor(n).id, sheetFor(n).local);
  const decks = g.pieces.filter((p) => p.solid !== false && Number.isFinite(p.top) && p.job === 'deck');
  const inLens = decks.filter((p) => p.x < LENS && p.x + p.w > -LENS);
  return {
    beat: g.beat,
    open: inLens.filter((p) => p.top >= HALF_H).reduce((a, p) => a + p.w, 0),
    aerial: inLens.filter((p) => p.top < HALF_H).length,
    heights: new Set(inLens.map((p) => p.top)).size,
  };
}

const all = [];
for (let n = 1; n <= 72; n += 1) all.push({ n, ...profile(n) });

test('every slot declares a beat the code actually knows', () => {
  const known = new Set(['OPEN', 'FUNNEL', 'ARENA', 'PINCER', 'CLIMB']);
  assert.equal(ROOM_BEATS.length, 12);
  for (const b of ROOM_BEATS) assert.ok(known.has(b), `unknown beat ${b}`);
});

test('ARENA rooms carry vertical structure, not just a wide floor', () => {
  // An arena is a space you can be attacked IN, from more than one level. The
  // measured failure was ARENA having the fewest aerial footholds of any beat
  // (0.5), which makes it a corridor with a wide floor.
  const arenas = all.filter((r) => r.beat === 'ARENA');
  assert.ok(arenas.length >= 12, 'there are ARENA slots to check');
  const withAir = arenas.filter((r) => r.aerial >= 1).length;
  assert.ok(withAir >= Math.ceil(arenas.length * 0.6),
    `only ${withAir}/${arenas.length} ARENA rooms have anything above half height`);
});

test('PINCER is the beat that spends its floor on its arms', () => {
  // My first version of this test asserted that PINCER is MORE open than ARENA,
  // on the reasoning that a pincer converges across ground. It failed on real
  // data, and reading the plan showed the test was wrong, not the room: the V's
  // two arms are deliberately lifted off the floor (one at a hop, one climbing
  // straight up), because flights that both begin on the ground made the room a
  // mirror image of itself (measured 0.98) and the V vanished into the floor.
  //
  // So PINCER's identity is the opposite of what I assumed: it is the beat that
  // spends its ground on vertical arms. Its open-floor number should therefore
  // be LOW, and a pincer room with an arena's worth of floor has lost its V.
  const mean = (rows) => rows.reduce((a, r) => a + r.open, 0) / Math.max(1, rows.length);
  const pincer = mean(all.filter((r) => r.beat === 'PINCER'));
  const arena = mean(all.filter((r) => r.beat === 'ARENA'));
  assert.ok(pincer < arena,
    `PINCER averages ${Math.round(pincer)}px of open floor against ARENA's ${Math.round(arena)}; the V has collapsed into a floor`);
  // And the arms have to exist as HEIGHTS, or the room is just narrow.
  const arms = all.filter((r) => r.beat === 'PINCER' && r.heights >= 2).length;
  assert.ok(arms >= 4, `only ${arms} PINCER rooms have two or more heights`);
});

test('CLIMB rooms offer more distinct heights than FUNNEL rooms', () => {
  // The two names describe opposite travel: one goes up, one squeezes. If they
  // measure the same, neither word means anything.
  const mean = (rows) => rows.reduce((a, r) => a + r.heights, 0) / Math.max(1, rows.length);
  const climb = mean(all.filter((r) => r.beat === 'CLIMB'));
  const funnel = mean(all.filter((r) => r.beat === 'FUNNEL'));
  assert.ok(climb >= funnel,
    `CLIMB averages ${climb.toFixed(1)} heights and FUNNEL ${funnel.toFixed(1)}; the stair is flatter than the funnel`);
});
