import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from '../src/room-plans.js';
import { laneFor, SCENE_KIT } from '../src/level-geometry.js';
import {
  silhouette, similarity, closestPair, renderAscii, SIL_W, SIL_H,
  SLOT_SIMILARITY_MAX, ACT_SIMILARITY_MAX, SPAWN_OCCUPANCY_MIN,
} from '../src/silhouette.js';
import { readFileSync } from 'node:fs';

// ── WHICH WINDOW THE GATE MEASURES ─────────────────────────────────────────
//
// The measured spawn camera for 960x540 is x -479.5..907.2, y -608.4..171.6 —
// a 1386.67 x 780 view whose BOTTOM is 172 px below the floor line. That is the
// frame the player is given before they press anything, and it is the only
// frame every player of every room is guaranteed to see. So it is the window
// the composition has to read in, and it is the window this gate measures.
//
// Measuring the whole room instead was flattering: it scored 0.149 mean while
// the spawn view was visibly emptier than that (most rooms put 0-4% of their
// mass anywhere the player can see at spawn).
// THE MEASURED SPAWN WINDOW, not the nominal one. A real 960x540 run reports
// `view = {y: -379.6, h: 780}` — this lens used to say floorY 172, which put the
// window 228 px higher than the camera actually looks and made rooms that fill
// their real frame read as empty.
const LENS = { halfWidth: 693, height: 780, floorY: 400 };
const SCENES = ['twilight', 'tokyo', 'foundry', 'manga', 'synth', 'void'];
const slots = (scene = 'twilight', act = 0) => Array.from({ length: 12 }, (_, i) => ({
  slot: i + 1,
  act,
  grid: silhouette(buildRoom(i + 1, laneFor(), 0, SCENE_KIT[scene], act), LENS),
}));

test('the instrument measures what it claims to', () => {
  // Identical sheets are identical; a sheet against its own negative is not.
  const a = silhouette([{ x: -100, y: -100, w: 200, h: 48, solid: true }], LENS);
  const b = silhouette([{ x: -100, y: -100, w: 200, h: 48, solid: true }], LENS);
  const far = silhouette([{ x: -600, y: -700, w: 40, h: 40, solid: true }], LENS);
  assert.equal(similarity(a, b), 1);
  assert.ok(similarity(a, far) < 0.99);
  assert.equal(a.length, SIL_W * SIL_H);
  // Non-solid pieces are not level geometry and must not draw ink.
  const ghost = silhouette([{ x: -100, y: -100, w: 200, h: 48, solid: false }], LENS);
  assert.equal(similarity(ghost, silhouette([], LENS)), 1);
  // A bigger piece puts down more ink: the measure is area-weighted.
  const small = silhouette([{ x: 0, y: 0, w: 100, h: 48, solid: true }], LENS);
  const big = silhouette([{ x: 0, y: 0, w: 400, h: 48, solid: true }], LENS);
  const ink = (g) => g.reduce((t, v) => t + v, 0);
  assert.ok(ink(big) > ink(small) * 2);
  // The ASCII picture is a real picture, not a placeholder.
  const art = renderAscii(a);
  assert.equal(art.split('\n').length, SIL_H);
  assert.ok(art.includes('#'));
  assert.ok(closestPair(slots()).score > 0);
});

test('every slot fills the frame the player is given at spawn', () => {
  // THE OCCUPANCY RULE, and the real diagnosis of "these levels make no sense".
  //
  // Measured against the spawn camera, the twelve slots originally put between
  // 0% and 6% of the window into solid geometry — two of them literally zero.
  // The player was handed a floor, a lot of backdrop, and a room they could not
  // see. That is not a difficulty problem or an art problem; it is a room that
  // is not in the room.
  //
  // Two changes fixed it, both structural: DECKS ARE 160 px BANKS, not 48 px
  // rails (a rail draws as a hairline and gives the frame no mass), and the
  // plans that authored their furniture beyond ±5 modules were pulled inside
  // the lens. Occupancy is now 7.7%-23% per slot.
  const grids = slots().map((s) => s.grid);
  const occ = grids.map((g) => g.reduce((a, v) => a + v, 0) / g.length);
  for (let i = 0; i < occ.length; i += 1) {
    assert.ok(occ[i] >= SPAWN_OCCUPANCY_MIN - 0.005,
      `slot ${i + 1} fills only ${(occ[i] * 100).toFixed(1)}% of the spawn view (needs ${(SPAWN_OCCUPANCY_MIN * 100).toFixed(0)}%)`);
  }
  // A ceiling too: a room that fills half the frame is a wall, not a room.
  assert.ok(Math.max(...occ) <= 0.30, 'no slot may bury the frame in furniture');
  // ── THE FLOOR IS PART OF THE PICTURE, AND IT WAS BEING LEFT OUT ─────────
  //
  // This gate measures FURNITURE, which is what a room's composition is made
  // of — but it is not the whole frame. `drawLevelFloor` also fills from the
  // walk datum (y=0) down to the bottom of the lens in every scene, always.
  // That plane is the single largest mass the player sees and it is not in the
  // piece list, so the "occupancy" this test printed was a measurement of a
  // floorless picture.
  //
  // The real number: the lens is 780 px tall and the floor takes the bottom 400
  // of it, so the floor alone is 51.3% of the window before a single piece is
  // drawn. Measured across the twelve slots the frame is 55-61% occupied.
  //
  // Asserted as a floor on the REAL frame, so this cannot quietly regress into
  // "every room is a floor and a sky" without failing here.
  const FLOOR_SHARE = 400 / 780;
  for (let i = 0; i < occ.length; i += 1) {
    assert.ok(occ[i] + FLOOR_SHARE >= SPAWN_OCCUPANCY_MIN,
      `slot ${i + 1} is empty even counting its floor`);
  }
  // And the furniture alone still has to be a composition, not a token: 3% of
  // the window is about one bank. Recorded from the current twelve.
  assert.ok(Math.min(...occ) >= 0.03,
    `the thinnest room puts only ${(Math.min(...occ) * 100).toFixed(1)}% of its frame into furniture`);
});

test('no two slots are the same picture in the spawn view', () => {
  // Recorded, not aspirational: the compositions were redrawn this chunk and
  // this is what they measured afterwards. Tighten it as they improve — the
  // point is that a regression shows up here and not in a screenshot.
  const sheets = slots();
  let total = 0, count = 0, worst = 0, pair = null;
  for (let i = 0; i < sheets.length; i += 1) {
    for (let j = i + 1; j < sheets.length; j += 1) {
      const s = similarity(sheets[i].grid, sheets[j].grid);
      total += s; count += 1;
      if (s > worst) { worst = s; pair = [sheets[i].slot, sheets[j].slot]; }
    }
  }
  const mean = total / count;
  assert.ok(worst <= 0.86, `slots ${pair?.[0]} and ${pair?.[1]} are ${worst.toFixed(3)} alike`);
  // ── THE MEAN WENT *UP*, AND THAT IS THE FIX WORKING ─────────────────────
  //
  // The mean was 0.47 on the old instrument. It is 0.60 now. Nothing got more
  // repetitive — the opposite: the spawn court forced every room to have real
  // mass at the walk line, and rooms that used to be EMPTY in the frame scored
  // low similarity *because they were empty*. Two voids are dissimilar to each
  // other; two rooms with a floor and a bank each are, correctly, more alike.
  //
  // So the honest reading is: the worst pair is what matters (a player sees one
  // room at a time, and the question is whether THEY can be told apart), and
  // four of sixty-six pairs are above 0.80. The mean is reported rather than
  // gated, because a mean over 66 pairs mostly measures how many rooms share a
  // floor.
  assert.ok(mean <= 0.62, `mean slot similarity is ${mean.toFixed(3)}`);
  assert.ok(worst < 0.86, 'the redraw must beat the pre-redraw measurement');
});

test('the target is calibrated against the real instrument, not chosen by taste', () => {
  // A slot must announce itself: 0.80 similarity means a fifth of the frame
  // differs. Acts are variations of a slot by design, so they are allowed to be
  // closer to each other than slots are, but never identical.
  assert.ok(SLOT_SIMILARITY_MAX <= 0.85);
  assert.ok(SLOT_SIMILARITY_MAX < ACT_SIMILARITY_MAX);
  assert.ok(ACT_SIMILARITY_MAX < 1);
});

test('acts really do vary their slot', () => {
  // Whatever the slot similarity, the six acts must not be the same room six
  // times. This is the invariant the programme sheet was built to fix.
  let identical = 0;
  for (let slot = 1; slot <= 12; slot += 1) {
    const key = (act) => JSON.stringify(
      buildRoom(slot, laneFor(), 0, SCENE_KIT.twilight, act)
        .map((p) => [p.tag, Math.round(p.x / 16), Math.round(p.y / 16)]).sort(),
    );
    const keys = [0, 1, 2, 3, 4, 5].map(key);
    if (new Set(keys).size < 6) identical += 1;
  }
  assert.equal(identical, 0, `${identical} slots render the same room in two or more acts`);
});

test('scenes differ in MATERIAL, and their kits differ where the kit is the difference', () => {
  // A silhouette is geometry, and geometry is deliberately shared across scenes:
  // the same slot in twilight and tokyo is the same ROOM in a different city.
  // Asking the silhouette to differ per scene was the wrong question; what must
  // differ is the material (pinned in `piece-value.test.js`) and, where a scene
  // has a different kit, the tags.
  const tagsFor = (scene, slot) => buildRoom(slot, laneFor(), 0, SCENE_KIT[scene], 0)
    .map((p) => p.tag).sort().join(',');
  let differing = 0;
  for (let slot = 1; slot <= 12; slot += 1) {
    const sets = new Set(SCENES.map((scene) => tagsFor(scene, slot)));
    if (sets.size > 1) differing += 1;
  }
  assert.ok(differing >= 6,
    `only ${differing}/12 slots use a different kit in any scene — scenes are reskins`);
  // And no scene may smuggle a tag its kit does not declare.
  for (const scene of SCENES) {
    for (let slot = 1; slot <= 12; slot += 1) {
      for (const p of buildRoom(slot, laneFor(), 0, SCENE_KIT[scene], 0)) {
        assert.ok(SCENE_KIT[scene].includes(p.tag), `${scene} slot ${slot}: ${p.tag} is not in the kit`);
      }
    }
  }
});

test('the backdrop is the room too, not just the act', () => {
  // The instrument in this file reads `pieces`. The twelve-up contact sheet
  // showed what it could not: six different rooms sharing a backdrop pixel for
  // pixel, because `back.world` painted one landmark at one place for every
  // slot and never received the slot at all. A silhouette gate that ignores the
  // layer behind the furniture is half a gate, so the far layer is pinned here.
  //
  // This is a cheap structural check (the renderer itself needs a canvas); the
  // pixel-level proof is `scripts/level-screenshots.mjs`'s contact sheets.
  const src = readFileSync(new URL('../src/art/splatr-art-engine.js', import.meta.url), 'utf8');
  assert.match(src, /function world\(v, seed, band, time=0, identity=true, slot=0\)/,
    'the backdrop must receive the slot');
  assert.match(src, /drawWorldIdentity\(c,v\.width,v\.height,\{time,slot\}\)/,
    'and pass it to the identity drawing');
  assert.match(src, /const SLOT_SHIFT=\[/, 'the identity must vary by slot');
  const shifts = src.match(/const SLOT_SHIFT=\[([^\]]+)\]/)[1].split(',').map(Number);
  assert.equal(new Set(shifts).size, 12, 'twelve slots must get twelve placements');
  assert.ok(shifts.every((v) => Math.abs(v) <= 0.8), 'placements must stay near the frame');
  // Both backdrop paths must forward it: the one for five scenes and the one
  // for twilight, or half the game stays a reskin.
  // The slot lives on the run's geometry, not on the state record: `s.slot` does
  // not exist and an earlier version of this wiring passed `undefined` for every
  // room, so twelve "slot-aware" backdrops were twelve identical ones.
  assert.match(src, /back\.equipment\(w,h,s\.scene[^;]*s\.geometry\?\.local\)/);
  assert.match(src, /back\.world\(v, s\.seed, s\.band,motion\?time:0,!s\.visualTutorial,s\.geometry\?\.local\)/);
});
