/**
 * PLAY THE GAME, SHOOT WHAT THE PLAYER SEES.
 *
 * The level screenshots proved the furniture draws. This one proves the ENEMY
 * KIT reads: it plays a real run the way a person does — moving, aiming,
 * dashing, cutting — and takes a frame every time an enemy opens a wind-up, so
 * the intent band and the recovery tell are checked on screen instead of in the
 * abstract.
 *
 *   node scripts/enemy-kit-screenshots.mjs [--seed=3] [--seconds=25]
 *
 * Output: `docs/enemy-kit-evidence/` (per-frame PNGs), plus `manifest.json`
 * listing which verbs were actually caught on camera. Frames are only committed
 * when a verb appears in them; the point is coverage of the verbs, not volume.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const args = Object.fromEntries(process.argv.slice(2)
  .map((a) => a.replace(/^--/, '').split('='))
  .map(([k, v]) => [k, v ?? 'true']));
const SEED = Number(args.seed) || 3;
const SECONDS = Number(args.seconds) || 25;
const WIDTH = Number(args.width) || 960;
const HEIGHT = Math.round(WIDTH * 0.5625);
const OUT = args.out || join('docs', 'enemy-kit-evidence');
mkdirSync(OUT, { recursive: true });

// ── A DOM exactly large enough for the renderer ──────────────────────────────
const surface = createCanvas(WIDTH, HEIGHT);
const mkCanvas = () => {
  const c = createCanvas(WIDTH, HEIGHT);
  c.style = {}; c.setAttribute = () => {}; c.addEventListener = () => {};
  c.getBoundingClientRect = () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT, right: WIDTH, bottom: HEIGHT });
  return c;
};
globalThis.document = {
  createElement: (t) => (t === 'canvas' ? mkCanvas() : { style: {}, setAttribute() {}, append() {}, addEventListener() {} }),
  documentElement: { style: {} },
  addEventListener() {}, removeEventListener() {},
  querySelector: () => null, body: { append() {}, style: {} },
  fonts: { ready: Promise.resolve(), add() {} },
};
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
globalThis.devicePixelRatio = 1;
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
globalThis.window = globalThis;
globalThis.location = { search: '', href: 'http://localhost/' };

const { createRenderer } = await import('../src/renderer.js');
const { createRun } = await import('../src/run.js');

const display = {
  width: WIDTH, height: HEIGHT, style: {}, dataset: {},
  getContext: () => surface.getContext('2d'),
  getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT, right: WIDTH, bottom: HEIGHT }),
  setAttribute() {}, addEventListener() {}, removeEventListener() {}, focus() {},
};

const run = createRun(SEED, () => {}, { waveMode: true, continuous: true, postRewards: false });
const renderer = createRenderer(display);
Object.assign(run.state, { phase: 'playing', opening: null, inputLock: false, stop: 0 });

/**
 * Drive one tick like a player.
 *
 * A real input is a direction and a power; the bot aims at the nearest body and
 * commits when the shot is clean, and otherwise keeps moving so it is not a
 * sitting target. It also dodges: if a wind-up is closing inside 220 px it runs
 * away from it. That is enough to keep a run alive long enough to see the verbs
 * without pretending to be a good player.
 */
// A real aim vector carries SPEED, not just direction: `launch()` reads
// `hypot(v)` as the dash speed, so `{x:1,y:0}` is a 1 px/tick nudge rather than
// a dash. This is the same thing the mouse control does (`maxSpeed * power`),
// and passing a unit vector here was why an earlier bot killed almost nothing.
const MAX_SPEED = 42;

function playTick(tick) {
  const p = run.world.player.position;
  const bodies = [...run.combat.enemies.values()];
  let nearest = null, best = Infinity;
  for (const e of bodies) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < best) { best = d; nearest = e; }
  }
  // A pip must be banked or a dash is refused.
  if (Number.isFinite(run.state.edgeMax)) run.state.edge = run.state.edgeMax;
  if (!nearest) return;

  // STAY IN THE FIGHT.
  //
  // A dash is a committed launch — the cube carries its 42 px/tick until a rail
  // turns it. A bot that dashes whenever it likes ends up 1 500 px from the
  // nearest body, outside the 1 120 px threat radius, and the level goes quiet:
  // measured, that is exactly why an earlier bot saw no tells at all. So the
  // bot only commits at short range, and steers back toward the pack otherwise.
  const dist = Math.hypot(nearest.x - p.x, nearest.y - p.y);
  if (dist > 900) {
    const home = Math.atan2(nearest.y - p.y, nearest.x - p.x);
    run.dash({ x: Math.cos(home) * MAX_SPEED * 0.5, y: Math.sin(home) * MAX_SPEED * 0.5, power: 0.5 });
    return;
  }

  // Dodge anything winding up close: the kit's whole point is that this is
  // possible, because the tell is long enough to react to.
  const threat = bodies.find((e) => e.mode === 'tell' && Math.hypot(e.x - p.x, e.y - p.y) < 200);
  const aimAt = threat ?? nearest;
  const away = Boolean(threat);
  const angle = away
    ? Math.atan2(p.y - aimAt.y, p.x - aimAt.x)
    : Math.atan2(aimAt.y - p.y, aimAt.x - p.x);
  const reach = Math.hypot(aimAt.x - p.x, aimAt.y - p.y);
  const power = away ? 0.9 : Math.min(1, reach / 300);
  if (run.state.blade <= 0 && reach > 70 && reach < 460) {
    run.dash({ x: Math.cos(angle) * MAX_SPEED * power, y: Math.sin(angle) * MAX_SPEED * power, power });
  }
}

const shots = [];
const seen = new Map(); // verb -> first frame
try {
  const ticks = SECONDS * 60;
  for (let tick = 0; tick < ticks; tick += 1) {
    playTick(tick);
    run.tick();
    renderer.tick(run, true);

    // Shoot every wind-up once per verb, and every recovery once per kind.
    // A body's verb lives on the combat's per-attack ledger, not on the body:
    // `verbOf` is the API that knows that. Reading `e.verb` here silently
    // captured nothing once the record moved.
    const winding = [...run.combat.enemies.values()]
      .filter((e) => e.mode === 'tell')
      .map((e) => ({ e, verb: run.combat.verbOf?.(e) }))
      .filter((x) => x.verb);
    const recovering = [...run.combat.enemies.values()].filter((e) => e.mode === 'recover');
    for (const { e, verb } of winding) {
      if (seen.has(`tell:${verb}`)) continue;
      seen.set(`tell:${verb}`, shots.length + 1);
      renderer.draw(run, 1, null, true);
      const file = join(OUT, `tell-${String(shots.length + 1).padStart(2, '0')}-${verb.toLowerCase()}.png`);
      writeFileSync(file, surface.toBuffer('image/png'));
      shots.push({ kind: 'tell', verb, enemy: e.kind, level: run.state.wave?.number, tick, file: file.split(/[\\/]/).pop() });
    }
    for (const e of recovering) {
      if (seen.has(`recover:${e.kind}`)) continue;
      seen.set(`recover:${e.kind}`, shots.length + 1);
      renderer.draw(run, 1, null, true);
      const file = join(OUT, `recover-${String(shots.length + 1).padStart(2, '0')}-${e.kind}.png`);
      writeFileSync(file, surface.toBuffer('image/png'));
      shots.push({ kind: 'recover', verb: null, enemy: e.kind, level: run.state.wave?.number, tick, file: file.split(/[\\/]/).pop() });
    }
  }
} finally {
  renderer.dispose();
  run.dispose();
}

// ── Contact sheet: every captured verb, labelled ─────────────────────────────
async function sheet(rows, name) {
  if (!rows.length) return null;
  const cols = Math.min(4, rows.length), cellW = Math.round(WIDTH / 2), cellH = Math.round(HEIGHT / 2);
  const sheetRows = Math.ceil(rows.length / cols);
  const img = createCanvas(cellW * cols, cellH * sheetRows);
  const ctx = img.getContext('2d');
  ctx.fillStyle = '#0d1016';
  ctx.fillRect(0, 0, img.width, img.height);
  for (const [i, row] of rows.entries()) {
    const x = (i % cols) * cellW, y = Math.floor(i / cols) * cellH;
    try { ctx.drawImage(await loadImage(join(OUT, row.file)), x, y, cellW, cellH); } catch { /* keep the label */ }
    ctx.strokeStyle = '#2a3240'; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);
    ctx.fillStyle = 'rgba(8,10,14,.80)'; ctx.fillRect(x + 8, y + 8, 250, 30);
    ctx.fillStyle = '#e6edf5'; ctx.font = 'bold 17px sans-serif';
    const label = row.kind === 'tell' ? `${row.verb} · ${row.enemy} · L${row.level}` : `RECOVER · ${row.enemy} · L${row.level}`;
    ctx.fillText(label, x + 16, y + 29);
  }
  const file = join(OUT, `${name}.png`);
  writeFileSync(file, img.toBuffer('image/png'));
  return file;
}

const tells = shots.filter((s) => s.kind === 'tell');
const recovers = shots.filter((s) => s.kind === 'recover');
const tellSheet = await sheet(tells, 'verbs');
const recoverSheet = await sheet(recovers, 'recovery');

writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({
  method: 'A driven bot plays a real continuous run through the production renderer on a '
    + 'native canvas; a frame is taken the first time each verb winds up, so coverage is '
    + 'what the manifest counts.',
  seed: SEED, seconds: SECONDS, ticks: SECONDS * 60,
  verbsSeen: [...new Set(tells.map((t) => t.verb))],
  kindsSeen: [...new Set(shots.map((s) => s.enemy))],
  sheets: [tellSheet, recoverSheet].filter(Boolean).map((f) => f.split(/[\\/]/).pop()),
  shots,
}, null, 2));

console.log(`captured ${tells.length} wind-ups and ${recovers.length} recoveries`);
console.log(`verbs: ${[...new Set(tells.map((t) => t.verb))].join(', ') || '(none)'}`);
console.log(`kinds: ${[...new Set(shots.map((s) => s.enemy))].join(', ') || '(none)'}`);
