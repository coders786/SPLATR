// Capture real frames of the running game through the shipping 2D renderer.
// No browser: the art engine draws through a plain CanvasRenderingContext2D, and
// @napi-rs/canvas provides one, so these are the same pixels a player sees.
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { writeFileSync, mkdirSync } from 'node:fs';
import { createArtRenderer } from '../src/art/splatr-art-engine.js';
import { createRun } from '../src/run.js';
import { sceneFor } from '../src/level-plan.js';

const W = 1440, H = 810;
const OUT = process.argv[2] || 'tools/shots';

export async function captureRun({ seed = 42, level = null, ticks = 0, frames = 1, gap = 6, tag = 'run', act = null }) {
  mkdirSync(OUT, { recursive: true });
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const engine = createArtRenderer(ctx, { width: W, height: H, cssWidth: W, cssHeight: H });
  const run = createRun(seed, () => {}, { staged: true });
  const files = [];
  try {
    if (run.state.phase === 'ready') run.skipOpening?.();
    if (act && run.state.level !== undefined) { /* act chosen by seed */ }
    for (let i = 0; i < ticks; i += 1) {
      run.tick(1 / 60);
      engine.tick(run, true);
    }
    for (let f = 0; f < frames; f += 1) {
      for (let g = 0; g < gap && f > 0; g += 1) { run.tick(1 / 60); engine.tick(run, true); }
      engine.draw(run, 0.5, null, true);
      const path = `${OUT}/${tag}-${String(f).padStart(2, '0')}.png`;
      writeFileSync(path, canvas.toBuffer('image/png'));
      files.push(path);
    }
  } finally { engine.dispose(); run.dispose?.(); }
  return files;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const f = await captureRun({ ticks: 120, frames: 1, tag: 'probe' });
  console.log(f.join('\n'));
}
