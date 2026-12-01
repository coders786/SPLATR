/**
 * P0 — THE NUMBERS EVERY RULE IS MEASURED AGAINST (spec §6 P0).
 *
 * §11 defines its rulers in terms of RNG ("max slash range"), H, W and the
 * player's own envelope. Those cannot be remembered or estimated: a tolerance
 * derived from a number nobody measured is a tolerance that fails on the first
 * real course. This script reads them off the shipped modules and the real
 * integrator, and writes them to reports/p0-numbers.json so later phases cite a
 * file rather than a memory.
 *
 * Every value is labelled with how it was obtained:
 *   [CONST] read from a source module
 *   [SIM]   measured by driving the real physics
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import Matter from 'matter-js';
import { createPhysics, stepPhysics, placePlayer, stopPlayer } from '../src/physics.js';
import { ARENA, PLAYER_SIZE } from '../src/levels.js';
import { HOP, GRID, MIN_PIECE, MIN_GAP, EDGE_MARGIN, SPAWN_ZONE, CUBE_HALF } from '../src/level-kit.js';
import { GEOMETRY_ARENA, SPRING_RISE, SPRING_RISE_RATIO, ANCHOR_GAIN } from '../src/level-geometry.js';
import { COURSE_W, COURSE_H, REACH, hopLegal } from '../src/course.js';
import { MOVEMENT } from '../src/movement-model.js';

const out = {};
const put = (k, v, how, note) => { out[k] = { value: v, source: how, note }; };

// ── SPACE ─────────────────────────────────────────────────────────────────
put('arena', ARENA, 'CONST', 'the shipped run arena (levels.js)');
put('courseArena', GEOMETRY_ARENA, 'CONST', 'the box a course is authored in');
put('courseBox', { w: COURSE_W, h: COURSE_H }, 'CONST', 'the course itself, smaller than the arena');
put('playerSize', PLAYER_SIZE, 'CONST', 'the cube');
put('cubeHalf', CUBE_HALF, 'CONST', 'playerSize / 2 — the body radius');

// ── THE RULER: RNG ────────────────────────────────────────────────────────
//
// `REACH` is not a scalar — it is the shipped grade table (flat / up1 / up2 /
// down), each with its own maxRun. The number §11 means by "RNG" is the longest
// run the kit will legally author, which is `REACH.flat.maxRun` (a level hop at
// full commit). Reading it as `REACH` whole produced `[object Object]` and
// every derived ruler as NaN, which is exactly the class of silent error this
// inventory exists to prevent.
const RNG = REACH.flat.maxRun;
put('RNG', RNG, 'CONST', 'THE RULER: REACH.flat.maxRun — the longest legal authored run.');
put('reachTable', REACH, 'CONST', 'the shipped grade table, for reference');
put('movement', {
  maxSpeed: MOVEMENT.maxSpeed, maxPull: MOVEMENT.maxPull,
  gravityScale: MOVEMENT.gravityScale, gravityY: MOVEMENT.gravityY,
  floorKick: MOVEMENT.floorKick, ascent: MOVEMENT.ascent, fall: MOVEMENT.fall,
}, 'CONST', 'the movement contract every jump resolves against');
put('HOP', HOP, 'CONST', 'one lattice hop');
put('GRID', GRID, 'CONST', 'grid step');
put('minPiece', MIN_PIECE, 'CONST', 'nothing narrower is buildable');
put('minGap', MIN_GAP, 'CONST', 'nothing narrower is passable');
put('edgeMargin', EDGE_MARGIN, 'CONST', 'outer band a course may not use');
put('spawnZone', SPAWN_ZONE, 'CONST', 'kept clear at the start');

// ── MOVEMENT, MEASURED ON THE REAL INTEGRATOR ─────────────────────────────
//
// A hand-built Matter world does not reproduce this game: `physics.js` owns the
// gravity scale, the velocity caps, the floor-kick and the post-integration
// envelope. Measuring a lookalike produced a cube that rose 76 000 px under
// gravity that should have pulled it down — a number that would have quietly
// poisoned every tolerance derived from it. So the probe drives the REAL world.
function measureEnvelope() {
  const results = {};
  for (const speed of [MOVEMENT.floorKick, MOVEMENT.ascent, MOVEMENT.maxPull, 280]) {
    const world = createPhysics({
      spawn: { x: 0, y: -CUBE_HALF - 1 },
      arena: ARENA,
      // A single wide floor under the shot, so "reach" is the distance the cube
      // travels through AIR, not the distance until it finds something to land
      // on. A landing pad would silently cap every measurement at its own edge.
      solids: [{ tag: 'plinth', x: -30000, y: 40, w: 60000, h: 200, solid: true }],
    });
    try {
      Matter.Body.setVelocity(world.player, { x: speed, y: -MOVEMENT.ascent });
      let peak = 0, apexAt = 0, travel = 0;
      const startX = world.player.position.x;
      for (let t = 0; t < 240; t += 1) {
        stepPhysics(world, null, 1, null);
        const p = world.player.position;
        if (-p.y > peak) { peak = -p.y; apexAt = t; travel = p.x - startX; }
      }
      // `travel` is only written on apex ticks; a shot whose apex is tick 0
      // never sets it. Read the final position as well so the number is always
      // defined.
      const finalTravel = world.player.position.x - startX;
      results[speed] = {
        rise: Math.round(peak),
        apexTicks: apexAt,
        // How far a committed shot at this speed reaches by the time it apexes.
        // That is the number §11's "can the player cross this gap" question is
        // really asking.
        reachAtApex: Math.round(travel || finalTravel),
        reachAtRest: Math.round(finalTravel),
        legalRun: hopLegal(0, Math.abs(travel)) ? 'inside REACH' : 'beyond REACH',
      };
    } finally { world.dispose?.(); }
  }
  return results;
}
put('envelope', measureEnvelope(), 'SIM', 'the REAL physics.js world: rise and reach per launch speed');

// ── SPRINGS AND PADS ──────────────────────────────────────────────────────
put('springRise', SPRING_RISE, 'CONST', 'a spring rises this far, measured against the trampoline');
put('springRiseRatio', SPRING_RISE_RATIO, 'CONST', 'a VELOCITY ratio; rise goes with its square');
put('anchorGain', ANCHOR_GAIN, 'CONST', 'speed granted per anchor pass');

// ── DERIVED RULERS (the multiplications §11 actually uses) ────────────────
const R = RNG;
put('derived.clusterNear', Math.round(0.6 * R), 'CONST', 'D1 nearest target in a cluster');
put('derived.clusterFar', Math.round(0.95 * R), 'CONST', 'D1 farthest target in a cluster');
put('derived.gapMin', Math.round(1.2 * R), 'CONST', 'D2 between-cluster gap, needs a bank');
put('derived.gapMax', Math.round(2 * R), 'CONST', 'D2 upper bound before it reads as dead space');
put('derived.voidMax', Math.round(1.5 * R), 'CONST', 'S4 largest allowed empty circle');
put('derived.scaleM', Math.round(1 * R), 'CONST', 'K5 medium tier');
put('derived.scaleL', Math.round(3 * R), 'CONST', 'K5 large tier — a landmark candidate');
put('derived.reactionTicks', 21, 'CONST', 'M6: 0.35s at 60 ticks/s');
put('derived.leadTicks', 32, 'CONST', 'M6: 1.5x reaction — minimum visible warning');

mkdirSync('reports', { recursive: true });
writeFileSync('reports/p0-numbers.json', `${JSON.stringify(out, null, 2)}\n`);

// Human-readable summary.
const pad = (s, n) => String(s).padEnd(n);
console.log('\n╔══ P0 NUMBERS ═══════════════════════════════════════════════════════╗');
console.log(`  ${pad('RNG (the ruler)', 22)} ${pad(RNG, 10)} [CONST]  = REACH.flat.maxRun`);
console.log(`  ${pad('HOP / GRID', 22)} ${pad(`${HOP} / ${GRID}`, 10)}`);
console.log(`  ${pad('course box', 22)} ${COURSE_W} x ${COURSE_H}`);
console.log(`  ${pad('arena', 22)} ${ARENA.w} x ${ARENA.h}`);
console.log('  ── measured envelope [SIM] ───────────────────────────────────────');
for (const [speed, r] of Object.entries(out.envelope.value)) {
  console.log(`  ${pad(`launch @ ${speed}px/t`, 22)} rise ${pad(r.rise, 6)} apex ${pad(`${r.apexTicks}t`, 5)} reach ${pad(r.reachAtApex, 7)} rest ${pad(r.reachAtRest, 7)} ${r.legalRun}`);
}
console.log('  ── derived rulers ───────────────────────────────────────────────');
for (const [k, v] of Object.entries(out).filter(([k]) => k.startsWith('derived.'))) {
  console.log(`  ${pad(k.replace('derived.', ''), 22)} ${v.value}`);
}
console.log('╚════════════════════════════════════════════════════════════════════╝');
console.log(`\nWrote reports/p0-numbers.json (${Object.keys(out).length} entries)\n`);
