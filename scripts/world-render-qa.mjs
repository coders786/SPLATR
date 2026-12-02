// Renders real gameplay frames for each world so a visual change can be seen
// rather than inferred from numbers. Skia canvas + the actual renderer, same
// bootstrap as scripts/camera-image-qa.mjs.
//
// usage: node scripts/world-render-qa.mjs <outDir> [label]
import { createCanvas } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRun } from '../src/run.js';
import { createRenderer } from '../src/renderer.js';
import { worldAt } from '../src/worlds.js';

globalThis.window = {
  addEventListener() {},
  removeEventListener() {},
  devicePixelRatio: 1,
  matchMedia: () => ({ matches: false, addEventListener() {} }),
};
globalThis.document = {
  createElement: () => createCanvas(1, 1),
  documentElement: { style: {} },
  addEventListener() {},
  body: { appendChild() {} },
  querySelector: () => null,
};
globalThis.ResizeObserver = class {
  observe() {}
  disconnect() {}
};
globalThis.devicePixelRatio = 1;

const outDir = process.argv[2] || '.arena/world-qa';
const label = process.argv[3] || 'frame';
mkdirSync(outDir, { recursive: true });

const WIDTH = 960;
const HEIGHT = 720;

const shots = [];
// One frame per world, each taken after the sector has had time to lay out its
// own furniture and settle its camera.
for (const sector of [1, 5, 9, 13, 17, 21]) {
  const surface = createCanvas(WIDTH, HEIGHT);
  const canvas = {
    width: WIDTH,
    height: HEIGHT,
    style: {},
    dataset: {},
    getContext: () => surface.getContext('2d'),
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: WIDTH,
      height: HEIGHT,
      right: WIDTH,
      bottom: HEIGHT,
    }),
  };

  const renderer = createRenderer(canvas);
  const run = createRun(19, () => {}, {
    staged: false,
    waveMode: true,
    continuous: true,
    startSector: sector,
  });
  try {
    run.state.phase = 'playing';
    run.state.invul = 1e9;
    // The renderer owns the camera and advances it per frame (`main.js` calls
    // tick then draw). Ticking the run alone leaves the view at its origin,
    // which renders an almost-empty field — measured, the first attempt drew
    // 25 kB of mostly backdrop.
    renderer.field({ x: 0, y: 0 }, 1);
    for (let i = 0; i < 90; i++) {
      run.tick(1 / 60);
      renderer.tick(run, false);
    }
    renderer.draw(run, 1, null, false);

    const world = worldAt(sector);
    const name = `${label}-s${String(sector).padStart(2, '0')}-${world.id}.png`;
    writeFileSync(`${outDir}/${name}`, surface.toBuffer('image/png'));
    shots.push({
      file: name,
      sector,
      world: world.id,
      name: world.name,
      gravityScale: run.world.engine.gravity.scale,
      scene: run.state.scene,
    });
  } finally {
    renderer.dispose();
    run.dispose();
  }
}

writeFileSync(`${outDir}/manifest.json`, JSON.stringify(shots, null, 2));
console.log(`wrote ${shots.length} frames to ${outDir}`);
for (const s of shots) console.log(`  ${s.file}  gravity=${s.gravityScale}`);
