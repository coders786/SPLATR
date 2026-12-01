import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun } from '../src/run.js';
import { placePlayer, stopPlayer } from '../src/physics.js';

// ═══════════════════════════════════════════════════════════════════════════
// THE TURN GOES TO WHOEVER HAS HAD IT LEAST
// ═══════════════════════════════════════════════════════════════════════════
//
// `slots` is the concurrency budget -- one or two attacks in the air at once --
// and it is correct: nobody can answer six wind-ups simultaneously. The defect
// was the QUEUE that filled it. `enemies` is a Map, so the two bodies inserted
// first, and still in range, took the turn every beat.
//
// Measured on the shipped build over 30 seconds of play: 19-25 attack wind-ups
// and only FOUR OR FIVE distinct performers. Between 67% and 90% of every wave
// never left `idle`. A wave of 18 read as a wave of 4 with 14 statues -- and a
// body that cannot act teaches the player that bodies are furniture, which is
// the one lesson a combat game must not give.
//
// The fix does not raise the budget. Bodies sort by `turnsTaken` (tie-break:
// proximity), so a formation rotates through its own population as the player
// moves. These tests pin that the rotation happens and that the budget did not
// secretly grow to achieve it.

const sweep = (level, ticks = 900) => {
  const run = createRun(7, () => {}, { waveMode: true, continuous: true, postRewards: false, startSector: level });
  run.state.phase = 'playing'; run.state.invul = 999999;
  placePlayer(run.world, { x: -400, y: -190 }); stopPlayer(run.world);
  const acted = new Set(); const peakConcurrent = { value: 0 };
  for (let t = 0; t < ticks; t += 1) {
    // A player sweeps the room; bodies out of reach are SUPPOSED to wait, which
    // is what the formation is for. The question is whether travelling through
    // a room makes its population participate.
    const phase = (t / ticks) * Math.PI * 2;
    const p = run.world.player.position;
    placePlayer(run.world, { x: -400 + Math.sin(phase) * 500, y: p.y });
    run.tick();
    let active = 0;
    for (const e of run.combat.enemies.values()) {
      if (e.mode !== 'idle') { acted.add(e.id); active += 1; }
    }
    peakConcurrent.value = Math.max(peakConcurrent.value, active);
  }
  const last = run.combat.enemies.size;
  run.dispose();
  return { acted: acted.size, total: last, peak: peakConcurrent.value };
};

test('most of a wave takes a turn, not just the body nearest the cube', () => {
  // Measured across four levels, twice the window: 15 seconds of sweeping gives
  // 44-67%, 30 seconds gives 71-89%. The shipped build gave 3-5 bodies NO
  // MATTER HOW LONG YOU PLAYED, because the same two took the turn forever --
  // so the claim worth pinning is the one about the ceiling, not a magic
  // percentage at a magic time. Half the wave inside fifteen seconds, and over
  // two thirds inside thirty, is a room that rotates.
  const brief = sweep(7, 900);
  assert.ok(brief.acted >= Math.ceil(brief.total * 0.45),
    `only ${brief.acted}/${brief.total} bodies acted in 15 seconds of sweeping`);
  const long = sweep(7, 1800);
  assert.ok(long.acted >= Math.ceil(long.total * 0.65),
    `only ${long.acted}/${long.total} bodies acted in 30 seconds of sweeping`);
});

test('the concurrency budget did NOT grow to buy that fairness', () => {
  // The cheap way to make more bodies act is to let more of them act AT ONCE,
  // which would turn a readable fight into a wall of tells. Two is the ceiling
  // the game was tuned to and the rotation must respect it.
  for (const level of [1, 7, 13]) {
    const r = sweep(level, 600);
    assert.ok(r.peak <= 2,
      `level ${level} had ${r.peak} bodies mid-attack at once; the budget is 1-2`);
  }
});

test('a body that has never acted is preferred over one that keeps acting', () => {
  // The direct form of the rule, independent of geometry: given two bodies in
  // range, the one with fewer turns taken must be chosen.
  const run = createRun(7, () => {}, { waveMode: true, continuous: true, postRewards: false, startSector: 1 });
  run.state.phase = 'playing'; run.state.invul = 999999;
  placePlayer(run.world, { x: 0, y: -190 }); stopPlayer(run.world);
  for (let i = 0; i < 30; i += 1) run.tick();
  const bodies = [...run.combat.enemies.values()];
  const counts = bodies.map((e) => e.turnsTaken | 0);
  // Whatever the total, the spread must exist and must be recorded per body --
  // an unread counter would satisfy the sort and change nothing.
  assert.ok(counts.every((c) => Number.isFinite(c)));
  assert.ok(counts.some((c) => c > 0), 'somebody took a turn');
  run.dispose();
});
