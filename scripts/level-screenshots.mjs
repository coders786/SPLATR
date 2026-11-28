/**
 * LEVEL SCREENSHOTS — real renderer, real runs, one PNG per level.
 *
 * This is the evidence script for the level system. It boots the production
 * renderer against a native canvas, plays an actual continuous run, and writes
 * a frame of every level so the geometry can be LOOKED AT rather than inferred
 * from assertions. It also writes a twelve-up contact sheet per scene.
 *
 *   node scripts/level-screenshots.mjs [--levels=12] [--seed=7] [--width=960]
 *
 * Output: `docs/level-screenshots/` (git-ignored; see the README in that folder
 * for what each frame is meant to show).
 */
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas, Image, loadImage } from '@napi-rs/canvas';

const args = Object.fromEntries(process.argv.slice(2)
  .map((a) => a.replace(/^--/, '').split('='))
  .map(([k, v]) => [k, v ?? 'true']));
const LEVELS = Math.max(1, Number(args.levels) || 12);
const SEED = Number(args.seed) || 7;
const WIDTH = Number(args.width) || 960;
const HEIGHT = Math.round(WIDTH * 0.5625);
const OUT = args.out || join('docs', 'level-screenshots');
mkdirSync(OUT, { recursive: true });

// ── A DOM just large enough for the renderer ─────────────────────────────────
// The renderer touches `document`, `ResizeObserver`, `devicePixelRatio` and
// matchMedia. It never needs layout, so these are honest stubs, not a browser.
const surface = createCanvas(WIDTH, HEIGHT);
globalThis.document = {
  createElement(tag) {
    if (tag !== 'canvas') return { style: {}, setAttribute() {}, append() {}, addEventListener() {} };
    const c = createCanvas(WIDTH, HEIGHT);
    c.style = {};
    c.setAttribute = () => {};
    c.addEventListener = () => {};
    c.getBoundingClientRect = () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT, right: WIDTH, bottom: HEIGHT });
    return c;
  },
  documentElement: { style: {} },
  addEventListener() {}, removeEventListener() {},
  querySelector: () => null,
  body: { append() {}, style: {} },
  fonts: { ready: Promise.resolve(), add() {} },
};
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
globalThis.devicePixelRatio = 1;
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
globalThis.window = globalThis;
globalThis.location = { search: '', href: 'http://localhost/' };

const Matter = (await import('matter-js/build/matter.js')).default;
const { createRenderer } = await import('../src/renderer.js');
const { createRun } = await import('../src/run.js');
const { sceneFor } = await import('../src/level-plan.js');

/** The canvas the renderer draws into. */
const display = {
  width: WIDTH, height: HEIGHT, style: {},
  dataset: {},
  getContext: () => surface.getContext('2d'),
  getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT, right: WIDTH, bottom: HEIGHT }),
  setAttribute() {}, addEventListener() {}, removeEventListener() {}, focus() {},
};

const events = [];
const run = createRun(SEED, (type, data) => events.push({ type, data }), {
  waveMode: true, continuous: true, postRewards: false,
});
let renderer;
try {
  renderer = createRenderer(display);
} catch (e) {
  console.error('renderer failed to construct:', e.message);
  process.exit(1);
}

/**
 * Is the level's furniture inside the frame? This is the assertion the whole
 * exercise exists to make: a room whose pieces are off-screen is a room the
 * player cannot read, and the screenshot is the only thing that says so.
 */
function frameCheck(pieces, view) {
  const onScreen = pieces.filter((p) => p.x + p.w > view.x && p.x < view.x + view.w
    && p.y + p.h > view.y && p.y < view.y + view.h);
  return { total: pieces.length, onScreen: onScreen.length, tags: onScreen.map((p) => p.tag) };
}

const frames = [];
const shot = (name) => {
  const file = join(OUT, `${name}.png`);
  writeFileSync(file, surface.toBuffer('image/png'));
  return file;
};

/** Clear the field and tick, which is how a level ends in this harness. */
function clearLevel() {
  for (const e of [...run.combat.enemies.values()]) run.combat.remove(e);
  run.state.stop = 0;
  run.tick();
}

try {
  Object.assign(run.state, { phase: 'playing', opening: null, inputLock: false, stop: 0 });
  run.state.invul = 999999;

  for (let level = 1; level <= LEVELS; level++) {
    // Let the encounter settle so enemies are on screen.
    for (let i = 0; i < 24; i++) run.tick();

    // FRAME THE ROOM, NOT THE SPAWN.
    //
    // The furniture for a level is laid out in a 4 800x3 600 room, but the
    // camera only shows ~1 387x780 world px and follows the cube at a capped
    // 18 px/tick. Shooting at spawn therefore framed a corner of the room and
    // showed empty floor: measured at spawn, 29 of 72 levels had every piece
    // outside the view. A screenshot of "the level" has to be a screenshot of
    // the level, so the cube is parked just under the room's furniture and the
    // camera is allowed to settle before the frame is taken.
    const pieces = run.state.geometry?.pieces ?? [];
    if (pieces.length) {
      const left = Math.min(...pieces.map((p) => p.x));
      const right = Math.max(...pieces.map((p) => p.x + p.w));
      const mid = (left + right) / 2;
      // Nudge the cube toward the room's centre, then let the camera follow it
      // in its own time: the follow is capped at 18 px/tick by design, so this
      // needs ticks rather than a teleport.
      for (let i = 0; i < 420; i++) {
        const p = run.world.player.position;
        const dx = mid - p.x;
        if (Math.abs(dx) > 24) Matter.Body.setVelocity(run.world.player, { x: Math.sign(dx) * 7, y: run.world.player.velocity.y });
        run.tick();
        renderer.tick(run, true);
      }
    }
    renderer.tick(run, true);
    renderer.draw(run, 1, null, true);

    const geometry = run.state.geometry;
    const scene = geometry?.scene ?? sceneFor(level).id;
    const label = `level-${String(level).padStart(2, '0')}-${scene}-${geometry?.archetype ?? 'none'}`;
    const file = shot(label);
    frames.push({
      level,
      scene,
      archetype: geometry?.archetype ?? null,
      pieces: (geometry?.pieces ?? []).map((p) => ({ tag: p.tag, x: p.x, y: p.y, w: p.w, h: p.h })),
      bodies: run.world.geometry.length,
      framed: frameCheck(run.state.geometry?.pieces ?? [], renderer.viewSnapshot()),
      enemies: run.combat.enemies.size,
      file,
    });
    const framed = frames[frames.length - 1].framed;
    console.log(`L${String(level).padStart(2)} ${scene.padEnd(8)} ${String(geometry?.archetype ?? '-').padEnd(3)} `
      + `furniture ${framed.onScreen}/${framed.total} [${framed.tags.join(',')}]  `
      + `enemies ${String(run.combat.enemies.size).padStart(2)}  -> ${file.split(/[\\/]/).pop()}`);

    let guard = 0;
    while (run.state.wave.number === level && guard++ < 8) clearLevel();
  }
} finally {
  renderer?.dispose();
  run.dispose();
}

// ── Contact sheet: the twelve levels side by side ────────────────────────────
async function contactSheet(rows, name) {
  const cols = 4, cellW = Math.round(WIDTH / 2), cellH = Math.round(HEIGHT / 2);
  const sheetRows = Math.ceil(rows.length / cols);
  const sheet = createCanvas(cellW * cols, cellH * sheetRows);
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#0d1016';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  for (const [i, row] of rows.entries()) {
    const x = (i % cols) * cellW, y = Math.floor(i / cols) * cellH;
    const frame = await loadFrame(row.file);
    if (frame) ctx.drawImage(frame, x, y, cellW, cellH);
    else { ctx.fillStyle = '#3a1020'; ctx.fillRect(x, y, cellW, cellH); }
    ctx.strokeStyle = '#2a3240';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);
    ctx.fillStyle = 'rgba(8,10,14,.78)';
    ctx.fillRect(x + 8, y + 8, 210, 30);
    ctx.fillStyle = '#e6edf5';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(`L${String(row.level).padStart(2, '0')}  ${row.scene}  ${row.archetype ?? '-'}`, x + 16, y + 29);
  }
  const file = join(OUT, `${name}.png`);
  writeFileSync(file, sheet.toBuffer('image/png'));
  return file;
}

/**
 * Decode a PNG we just wrote. Composing the contact sheet out of the real files
 * — rather than re-drawing — also proves each frame on disk is a real image.
 * (This used `require()` inside an ESM module once, which threw and produced a
 * black sheet with correct labels: the failure looked like a rendering bug.)
 */
const decoded = new Map();
async function loadFrame(file) {
  if (!decoded.has(file)) {
    try { decoded.set(file, await loadImage(readFileSync(file))); }
    catch (e) { console.error(`  could not decode ${file}: ${e.message}`); decoded.set(file, null); }
  }
  return decoded.get(file);
}

const byScene = new Map();
for (const frame of frames) {
  if (!byScene.has(frame.scene)) byScene.set(frame.scene, []);
  byScene.get(frame.scene).push(frame);
}
const sheets = [];
for (const [scene, rows] of byScene) sheets.push(await contactSheet(rows, `scene-${scene}`));
if (frames.length) sheets.push(await contactSheet(frames, 'all-levels'));

const manifest = {
  method: 'Production renderer on a native canvas. One frame per level of a real '
    + 'continuous run, plus a contact sheet per scene. No browser, no mocked draw calls.',
  seed: SEED, width: WIDTH, height: HEIGHT, levels: LEVELS,
  archetypes: [...new Set(frames.map((f) => f.archetype).filter(Boolean))],
  rejections: events.filter((e) => e.type === 'geometryRejected').length,
  sheets,
  frames: frames.map(({ file, ...rest }) => ({ ...rest, file: file.split(/[\\/]/).pop() })),
};
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`\n${frames.length} level frames, ${sheets.length} contact sheets -> ${OUT}`);
if (manifest.rejections) console.error(`WARNING: ${manifest.rejections} room(s) were rejected`);
