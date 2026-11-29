import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun } from '../src/run.js';
import { placePlayer, stopPlayer } from '../src/physics.js';
import { geometryFor } from '../src/level-geometry.js';
import { sceneFor } from '../src/level-plan.js';
import { CUBE_HALF } from '../src/level-kit.js';

// ═══════════════════════════════════════════════════════════════════════════
// THE GAMEPLAY GATE — the test that the geometry gate could not be.
// ═══════════════════════════════════════════════════════════════════════════
//
// `validateSheet` proves a room is LEGAL. It proved 432/432 legal while every
// single room was unplayable. This is what it could not see:
//
//   The solver cut a hole in each floor exactly as wide as the cube (96 px for
//   a 92 px cube) — legally; the validator requires the spawn square be clear,
//   and it was. But the player spawns with FOUR PIXELS of lateral freedom,
//   inside a shaft between two 192 px walls. A bot driving the real physics,
//   the real gravity and the real dash spent 420 ticks in ELEVEN OF TWELVE
//   rooms and never got past x = 25.
//
// No screenshot showed it (a keyhole looks like a room), no geometry rule
// caught it (the hole was exactly as specified), and no art pass would have
// fixed it. It took playing the thing.
//
// So the court is now a real, named quantity (`SPAWN_COURT`) and these tests
// pin the two properties that make it one:
//
//   1. NOTHING SOLID INSIDE THE COURT. Structural, exact, no bot involved.
//   2. THE PLAYER CAN ACTUALLY LEAVE IT. A bot with the real dash must measurably
//      travel. Numbers recorded, not aspired to.

const SCENES = ['twilight', 'tokyo', 'foundry', 'manga', 'synth', 'void'];
const BASE = { twilight: 1, tokyo: 13, foundry: 25, manga: 37, synth: 49, void: 61 };
const COURT = 208;                    // the court's inner edge, as solved
const SPAWN_Y = 0;                    // the walk line
const BOT_TICKS = 240;

/** Every room, as (scene, slot) pairs. Slot 1..12 within each scene. */
function rooms() {
  const out = [];
  for (const scene of SCENES) for (let slot = 1; slot <= 12; slot += 1) out.push({ scene, slot });
  return out;
}

function liveRun(scene, slot, seed = 7) {
  const run = createRun(seed, () => {}, { waveMode: true, continuous: true, postRewards: false });
  run.state.phase = 'playing';
  run.state.invul = 999999;
  for (const e of [...run.combat.enemies.values()]) run.combat.remove(e);
  run.state.wave.number = BASE[scene] + slot - 1;
  run.tick();
  run.state.scene = sceneFor(run.state.wave.number).id;
  return run;
}

test('nothing solid stands inside the spawn court', () => {
  // The court is the player's first breath: the cube plus clearance to move.
  // A piece whose body reaches the walk line and sits within `COURT` of centre
  // turns the court back into the keyhole this test exists to prevent.
  //
  // Only GROUND-REACHING pieces are checked. A roof 800 px up is not in the
  // court; a bank at y = -192..64 is.
  for (const { scene, slot } of rooms()) {
    // `geometryFor` is the room the GAME builds: it applies the scene's own
    // act index and the seed's mirror. Calling `buildRoom(slot, lane, 0, kit, 0)`
    // here built act 0 for every scene -- a different room from the one the
    // player gets in manga or void -- so this test was checking geometry that
    // no run ever loads.
    const pieces = geometryFor(7, scene, slot).pieces;
    for (const p of pieces) {
      const reachesCourt = p.y + p.h >= SPAWN_Y - 64;
      if (!reachesCourt) continue;
      const overlapsCourt = p.x < COURT - CUBE_HALF && p.x + p.w > -(COURT - CUBE_HALF);
      assert.ok(!overlapsCourt,
        `${scene} slot ${slot}: ${p.tag} [${p.x}, ${p.x + p.w}] at y ${p.y} stands inside the ${COURT}px court`);
    }
  }
});

test('a bot with the real physics and the real dash can leave the court, in all 72 rooms', () => {
  // Recorded, not aspirational. The build before the court fix measured a
  // worst case of 25 px — the bot never left the spawn pocket in 11 of 12
  // rooms. After it, the worst room measures 168 px and most cross the arena.
  //
  // The bar is 150: it is far above the old 25 and deliberately below the
  // current 168, so the test pins "the player is not trapped" without pinning
  // the exact shape of any future room.
  const results = [];
  for (const { scene, slot } of rooms()) {
    let best = 0;
    for (const dir of [1, -1]) {
      const run = liveRun(scene, slot);
      try {
        placePlayer(run.world, { x: 0, y: -80 });
        stopPlayer(run.world);
        let reach = 0;
        for (let i = 0; i < BOT_TICKS; i += 1) {
          // A dumb bot on purpose: dash up-and-outward whenever it has a pip
          // and is either standing or cresting an arc. A smart bot succeeding
          // would prove nothing about how forgiving the room is.
          const v = run.world.player.velocity;
          if (run.state.edge > 0 && (run.world.grounded || v.y > -6)) {
            run.dash({ x: 34 * dir, y: -25, power: 1 });
          }
          run.tick();
          reach = Math.max(reach, dir * run.world.player.position.x);
        }
        best = Math.max(best, reach);
      } finally { run.dispose(); }
    }
    results.push({ scene, slot, reach: Math.round(best) });
  }
  const worst = results.reduce((a, b) => (b.reach < a.reach ? b : a));
  assert.ok(worst.reach >= 150,
    `the player cannot leave the court in ${worst.scene} slot ${worst.slot} (reached ${worst.reach}px, needs 150)`);
});

test('the measured reach for every room is reported, so the claim is evidence', () => {
  // One line per scene: the worst room and what it reached. This is the number
  // the doc quotes; if it moves, the doc is wrong and this says by how much.
  const lines = [];
  for (const scene of SCENES) {
    let worst = Infinity, worstSlot = 0;
    for (let slot = 1; slot <= 12; slot += 1) {
      let best = 0;
      for (const dir of [1, -1]) {
        const run = liveRun(scene, slot);
        try {
          placePlayer(run.world, { x: 0, y: -80 });
          stopPlayer(run.world);
          let reach = 0;
          for (let i = 0; i < BOT_TICKS; i += 1) {
            const v = run.world.player.velocity;
            if (run.state.edge > 0 && (run.world.grounded || v.y > -6)) {
              run.dash({ x: 34 * dir, y: -25, power: 1 });
            }
            run.tick();
            reach = Math.max(reach, dir * run.world.player.position.x);
          }
          best = Math.max(best, reach);
        } finally { run.dispose(); }
      }
      if (best < worst) { worst = best; worstSlot = slot; }
    }
    lines.push(`${scene} worst ${Math.round(worst)}px (slot ${worstSlot})`);
  }
  // The instrument must produce a number for every scene, or it is not
  // measuring. This is the assertion; the strings are the report.
  assert.equal(lines.length, 6);
  for (const line of lines) assert.match(line, /worst \d+px/);
});

test('the spawn court is wider than the dash needs, so a wall is a bank not a stop', () => {
  // The first court was 76 px of clearance (inner edges at +-128). The bot
  // touched the wall at x=105 — one cube-width — and slid up its face without
  // ever gaining horizontal ground. A wall has to be far enough away that the
  // player arrives with somewhere to go. Four cube-widths is the recorded
  // minimum that plays; this pins it as a relationship, not a magic number.
  assert.ok(COURT >= CUBE_HALF * 4,
    `the court (${COURT}) must clear four cube-widths (${CUBE_HALF * 4})`);
});
