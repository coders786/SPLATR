// ── px-shots: capture real in-game frames without a browser ───────────────
//
// The renderer is pure Canvas2D. @napi-rs/canvas provides a real 2D context,
// so `createArtRenderer().draw()` here produces the exact pixels a player sees
// on screen — no mock, no screenshot of a mock.
//
// A tiny "bot" flies the run: it aims at live enemies, launches, and dashes on
// the game's own recharge rules. That is what makes the frames *combat* frames
// rather than a still life of the ready screen.
//
//   node tools/px-shots.mjs <outDir> [count]
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createArtRenderer } from '../src/art/splatr-art-engine.js';
import { createRun } from '../src/run.js';

const W = 1440, H = 810;

function pilot(run, tick) {
  // Fly the run the way a player does: ask the game for a solved jump at the
  // nearest live target, then release. `aimAt` returns a real velocity, not a
  // unit vector -- passing a unit vector is why an earlier bot barely moved.
  const e = run.nearest?.();
  if (e) { const v = run.aimAt(e, true); if (v) run.setAim?.({ x: 720 + v.x * 6, y: 405 + v.y * 6 }); }
  if (tick % 7 === 0) {
    const v = e ? run.aimAt(e, true) : null;
    if (v) run.dash({ x: v.x, y: v.y, power: v.power ?? 1 });
  }
}

export async function captureAll({ outDir = 'tools/shots', count = 100, seed = 42 } = {}) {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const engine = createArtRenderer(ctx, { width: W, height: H, cssWidth: W, cssHeight: H });
  const run = createRun(seed, () => {}, { staged: true, waveMode: true, continuous: true });
  const shots = [];
  let tick = 0;
  const snap = (tag) => {
    engine.draw(run, 0.5, null, true);
    const name = `${String(shots.length + 1).padStart(3, '0')}-${tag}.png`;
    const path = `${outDir}/${name}`;
    writeFileSync(path, canvas.toBuffer('image/png'));
    shots.push({ path, tag, tick, phase: run.state.phase, wave: run.state.wave?.phase ?? null,
      level: run.state.wave?.number ?? null, hp: run.state.hp, kills: run.state.kills });
  };

  try {
    // 1. Title / ready screen before the first launch.
    engine.setCourseSpan?.(run.state.geometry?.courseSpan || null);
      engine.tick(run, true); run.setView(engine.viewSnapshot()); snap('ready');
    engine.title?.(); snap('title');
    for (let i = 0; i < 3; i++) { engine.setCourseSpan?.(run.state.geometry?.courseSpan || null);
      engine.tick(run, true); run.setView(engine.viewSnapshot()); snap('menu'); }

    // 2. Launch into play.
    pilot(run, tick);
    for (let i = 0; i < 90 && shots.length < count; i++) {
      tick += 1; run.tick(1 / 60); pilot(run, tick); engine.setCourseSpan?.(run.state.geometry?.courseSpan || null);
      engine.tick(run, true); run.setView(engine.viewSnapshot());
      if (i % 15 === 0) snap(i < 30 ? 'launch' : 'flight');
    }

    // 3. Play the run out, sampling as we go.
    while (shots.length < count && tick < 60 * 60 * 20) {
      tick += 1;
      // Spend wave offers so the run can advance through acts instead of
      // parking forever on the upgrade card.
      if (run.state.wave?.phase === 'choose' && tick % 3 === 0) {
        const offers = run.state.wave?.offers ?? [];
        if (offers.length) run.chooseWaveBuff(offers[tick % offers.length].id);
      }
      run.tick(1 / 60);
      pilot(run, tick);
      engine.setCourseSpan?.(run.state.geometry?.courseSpan || null);
      engine.tick(run, true); run.setView(engine.viewSnapshot());
      const every = tick < 600 ? 10 : tick < 2400 ? 16 : 22;
      if (tick % every === 0) {
        const w = run.state.wave;
        let tag = 'combat';
        if (run.state.phase === 'ready') tag = 'ready';
        else if (run.state.phase === 'dying' || run.state.phase === 'over') tag = 'over';
        else if (run.state.shatter > 100) tag = 'shatter';
        else if (w?.phase === 'choose') tag = 'choose';
        else if (w?.phase === 'breach') tag = 'breach';
        else if (w?.phase === 'return') tag = 'return';
        else if (run.state.wave?.number > 1) tag = `wave${run.state.wave.number}`;
        // The tag used to be `act${levelSet}` — but `levelSet` was a ROOM-PLAN
        // set index (1..12 slots), not an act, so the screenshots were filed
        // under an act number that did not exist. The place a wave happens is
        // its scene, which is what the file name should say.
        const scene = run.state.scene || run.state.geometry?.scene;
        if (scene) tag = `${scene}-${tag}`;
        snap(tag);
      }
    }
  } finally { engine.dispose(); run.dispose?.(); }
  return shots;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const outDir = process.argv[2] || 'tools/shots';
  const count = Number(process.argv[3] || 100);
  const shots = await captureAll({ outDir, count });
  const byTag = {};
  for (const s of shots) byTag[s.tag] = (byTag[s.tag] || 0) + 1;
  console.log(`captured ${shots.length} frames -> ${outDir}`);
  console.log('tags:', JSON.stringify(byTag));
  console.log('last:', JSON.stringify(shots[shots.length - 1]));
}
