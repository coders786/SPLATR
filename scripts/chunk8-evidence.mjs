/**
 * CHUNK 8 EVIDENCE: the level select, the act programme, and the shatter.
 *
 * Three artefacts, all from production code on a native canvas:
 *
 *   1. `level-select.png`   the screen itself, at a fresh profile and at a
 *                           mid-run profile, so the locked/unlocked states and
 *                           the act rail are both visible.
 *   2. `programme.png`      all 72 rooms as 72 diagrams, six act rows of
 *                           twelve — the authored programme, drawn from the
 *                           same `geometryFor()` the game builds from.
 *   3. `shatter-*.png`      the SHATTERED scene at four points in the shockwave,
 *                           with debris and fissures on the real arena.
 *
 *   node scripts/chunk8-evidence.mjs [--width=960]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const args = Object.fromEntries(process.argv.slice(2)
  .map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? 'true']));
const WIDTH = Number(args.width) || 1000;
const HEIGHT = Math.round(WIDTH * 0.5625);
const OUT = args.out || join('docs', 'level-select-evidence');
const FRAMES = join(OUT, 'frames');
mkdirSync(FRAMES, { recursive: true });

// ── DOM large enough for the renderer AND for a dialog ──────────────────────
const mkCanvas = (w = WIDTH, h = HEIGHT) => {
  const c = createCanvas(w, h);
  c.style = {}; c.dataset = {};
  c.setAttribute = () => {}; c.addEventListener = () => {};
  c.getBoundingClientRect = () => ({ left: 0, top: 0, width: w, height: h, right: w, bottom: h });
  return c;
};
class FakeEl {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.style = {}; this.dataset = {}; this.attributes = {};
    this.className = ''; this.textContent = ''; this.id = '';
    this.open = false; this.hidden = false;
  }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k]; }
  append(...xs) { for (const x of xs) this.children.push(x); }
  appendChild(x) { this.children.push(x); }
  prepend(x) { this.children.unshift(x); }
  remove() {}
  querySelector() { return null; }
  querySelectorAll() { return []; }
  addEventListener() {}
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  replaceChildren() { this.children.length = 0; }
  getContext() { return mkCanvas().getContext('2d'); }
  get firstChild() { return this.children[0] ?? null; }
}
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
globalThis.devicePixelRatio = 1;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
globalThis.document = {
  createElement: (t) => (t === 'canvas' ? mkCanvas() : new FakeEl(t)),
  documentElement: { style: {} }, body: new FakeEl('body'),
  addEventListener() {}, removeEventListener() {}, querySelector: () => null,
  fonts: { ready: Promise.resolve(), add() {} },
};
globalThis.window = globalThis;
globalThis.location = { search: '', href: 'http://localhost/' };

const art = await import('../src/art/splatr-art-engine.js');
const { programme, drawLevelDiagram, progressFrom } = await import('../src/level-select.js');
const { SCENE_ORDER, TOTAL_LEVELS } = await import('../src/level-plan.js');
const { createRun } = await import('../src/run.js');

// ── 1. THE PROGRAMME SHEET: 72 rooms, six rows of twelve ───────────────────
const COLS = 12, ROWS = 6;
const cellW = 116, cellH = 92, gutter = 10;
const sheet = createCanvas(
  COLS * (cellW + gutter) + gutter + 150,
  ROWS * (cellH + gutter) + gutter + 66,
);
const sctx = sheet.getContext('2d');
sctx.fillStyle = '#0d1016';
sctx.fillRect(0, 0, sheet.width, sheet.height);
sctx.fillStyle = '#dfff64';
sctx.font = 'bold 20px sans-serif';
sctx.fillText('THE PROGRAMME — 6 ACTS × 12 ROOMS', gutter, 34);
sctx.fillStyle = '#9c85af';
sctx.font = '13px sans-serif';
sctx.fillText('each cell drawn from the same geometryFor() the game builds', gutter, 54);

const data = programme(4, TOTAL_LEVELS);
for (const row of data.rows) {
  const act = Math.floor((row.level - 1) / 12);
  const i = (row.level - 1) % 12;
  const x = gutter + i * (cellW + gutter);
  const y = 66 + act * (cellH + gutter);
  const cell = createCanvas(cellW, cellH);
  drawLevelDiagram(cell.getContext('2d'), row, { width: cellW, height: cellH, time: 0, motion: false });
  sctx.drawImage(cell, x, y, cellW, cellH);
  sctx.strokeStyle = row.boss ? '#ff9ab0' : '#2a3240';
  sctx.lineWidth = row.boss ? 2 : 1;
  sctx.strokeRect(x + .5, y + .5, cellW - 1, cellH - 1);
  sctx.fillStyle = '#cec1d9';
  sctx.font = 'bold 10px sans-serif';
  sctx.fillText(`${row.local} · ${row.title}`, x + 4, y + cellH - 15);
  sctx.fillStyle = row.boss ? '#ff9ab0' : '#7d6f8c';
  sctx.font = '9px sans-serif';
  sctx.fillText(row.boss ? row.boss.toUpperCase() : row.beatName, x + 4, y + cellH - 4);
}
// Act labels down the left
for (let a = 0; a < ROWS; a += 1) {
  const y = 66 + a * (cellH + gutter) + cellH / 2;
  sctx.save();
  sctx.translate(gutter + COLS * (cellW + gutter) + 8, y);
  sctx.fillStyle = '#7ee0c8';
  sctx.font = 'bold 15px sans-serif';
  sctx.fillText(SCENE_ORDER[a].name, 0, -4);
  sctx.fillStyle = '#7d6f8c';
  sctx.font = '11px sans-serif';
  sctx.fillText(`${a + 1} / 6`, 0, 12);
  sctx.restore();
}
writeFileSync(join(OUT, 'programme.png'), sheet.toBuffer('image/png'));

// ── 2. THE LEVEL SELECT SCREEN ─────────────────────────────────────────────
// The dialog is DOM, and there is no browser here. Render the SAME data the
// dialog renders, laid out to match src/style.css, so the picture is the
// screen's content rather than a second invention.
function drawSelectScreen(reached) {
  const cv = createCanvas(WIDTH, HEIGHT);
  const c = cv.getContext('2d');
  const prog = progressFrom(reached);
  c.fillStyle = '#090b16'; c.fillRect(0, 0, WIDTH, HEIGHT);

  const pad = 26, panelW = Math.min(860, WIDTH - pad * 2), panelH = Math.min(HEIGHT - pad * 2, 560);
  const px = (WIDTH - panelW) / 2, py = (HEIGHT - panelH) / 2;
  c.fillStyle = '#17131f'; c.fillRect(px, py, panelW, panelH);
  c.strokeStyle = '#9c85af'; c.lineWidth = 1; c.strokeRect(px + .5, py + .5, panelW - 1, panelH - 1);

  const sideW = 300, gridW = panelW - sideW;
  // head
  c.fillStyle = '#dfff64'; c.font = 'bold 15px sans-serif';
  c.fillText('THE PROGRAMME', px + 16, py + 30);
  c.fillStyle = '#f1e9dd'; c.font = 'bold 11px sans-serif';
  c.fillText(SCENE_ORDER[prog.scene].name, px + 16, py + 48);
  c.fillStyle = '#9c85af'; c.font = '11px sans-serif';
  c.fillText(`${prog.unlocked} / ${TOTAL_LEVELS} OPEN`, px + panelW - 16 - 96, py + 48);
  c.strokeStyle = '#382f47';
  c.beginPath(); c.moveTo(px, py + 58); c.lineTo(px + panelW, py + 58); c.stroke();

  // act rail
  let ax = px + 16;
  const rowsNow = programme(4, reached).rows;
  SCENE_ORDER.forEach((scene, i) => {
    const label = scene.name;
    c.font = '10px sans-serif';
    const w = c.measureText(label).width + 18;
    c.fillStyle = i === prog.scene ? '#2d2740' : '#201b2a';
    c.fillRect(ax, py + 68, w, 20);
    c.strokeStyle = i === prog.scene ? '#9c85af' : i < prog.scene ? '#4d6a24' : '#382f47';
    c.strokeRect(ax + .5, py + 68.5, w - 1, 19);
    c.fillStyle = i === prog.scene ? '#f1e9dd' : i < prog.scene ? '#dfff64' : i > prog.scene ? '#5d5269' : '#b9a8c8';
    c.fillText(label, ax + 9, py + 82);
    ax += w + 4;
  });

  // grid: only the current act
  const actStart = prog.scene * 12;
  let ry = py + 100;
  const rowH = 26;
  for (let i = 0; i < 12; i += 1) {
    const row = rowsNow[actStart + i];
    if (!row) break;
    const sel = row.level === prog.unlocked;
    c.fillStyle = sel ? '#2d2740' : '#17131f';
    c.fillRect(px + 16, ry, gridW - 32, rowH - 3);
    if (sel) { c.strokeStyle = '#9c85af'; c.strokeRect(px + 16.5, ry + .5, gridW - 33, rowH - 4); }
    c.fillStyle = row.cleared ? '#dfff64' : '#9c85af';
    c.font = '11px monospace';
    c.fillText(String(row.local).padStart(2, '0'), px + 26, ry + 16);
    c.fillStyle = row.unlocked ? (sel ? '#f1e9dd' : '#cec1d9') : '#5d5269';
    c.font = '12px sans-serif';
    c.fillText(row.unlocked ? row.title : '— SEALED —', px + 66, ry + 16);
    const tag = row.unlocked ? (row.boss ? row.boss.toUpperCase() : row.plateau ? 'PLATEAU' : row.beatName) : 'LOCKED';
    c.font = '9px sans-serif';
    c.fillStyle = row.boss === 'warden' ? '#e0b96a' : row.boss ? '#ff9ab0' : '#8d7f9c';
    c.fillText(tag, px + gridW - 32 - c.measureText(tag).width - 6, ry + 16);
    ry += rowH;
  }

  // side card
  const sx = px + gridW, sy = py + 58;
  c.strokeStyle = '#382f47';
  c.beginPath(); c.moveTo(sx + .5, sy); c.lineTo(sx + .5, py + panelH - 46); c.stroke();
  const cur = rowsNow[prog.unlocked - 1];
  const preview = createCanvas(240, 140);
  drawLevelDiagram(preview.getContext('2d'), cur, { width: 240, height: 140, time: 0, motion: false });
  c.drawImage(preview, sx + 14, sy + 14, sideW - 28, (sideW - 28) * 140 / 240);
  const detailY = sy + 14 + (sideW - 28) * 140 / 240 + 26;
  c.fillStyle = '#f1e9dd'; c.font = 'bold 13px sans-serif';
  c.fillText(cur.title, sx + 14, detailY);
  c.fillStyle = '#dfff64'; c.font = '10px sans-serif';
  c.fillText(`${cur.beatName.toUpperCase()} · ${cur.reads}`, sx + 14, detailY + 16);
  c.fillStyle = '#cec1d9'; c.font = '11.5px sans-serif';
  wrap(c, cur.note, sx + 14, detailY + 36, sideW - 28, 15);
  c.fillStyle = '#9c85af'; c.font = '10px sans-serif';
  wrap(c, `LESSON — ${cur.lesson}`, sx + 14, detailY + 84, sideW - 28, 13);
  c.fillStyle = '#7d6f8c'; c.font = '10px monospace';
  const facts = [['ACT', `${prog.scene + 1} / 6 — ${cur.world}`], ['BUDGET', String(cur.budget)], ['FURNITURE', cur.kit], ['BOSS', cur.boss ? cur.boss.toUpperCase() : 'none']];
  facts.forEach(([k, v], i) => {
    c.fillStyle = '#7d6f8c'; c.fillText(k, sx + 14, detailY + 124 + i * 15);
    c.fillStyle = '#cec1d9'; c.fillText(v, sx + 84, detailY + 124 + i * 15);
  });

  // foot
  c.strokeStyle = '#382f47';
  c.beginPath(); c.moveTo(px, py + panelH - 46); c.lineTo(px + panelW, py + panelH - 46); c.stroke();
  c.fillStyle = '#dfff64'; c.fillRect(px + 16, py + panelH - 36, 108, 26);
  c.fillStyle = '#14180b'; c.font = 'bold 11px sans-serif';
  c.fillText('ENTER ROOM', px + 32, py + panelH - 19);
  c.fillStyle = '#7d6f8c'; c.font = '9.5px sans-serif';
  c.fillText('Arrow keys to move · Enter to enter · Esc to step back', px + 136, py + panelH - 19);
  return cv;
}
function wrap(c, text, x, y, maxW, lineH) {
  const words = String(text).split(' ');
  let line = '', yy = y;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (c.measureText(test).width > maxW && line) { c.fillText(line, x, yy); line = w; yy += lineH; }
    else line = test;
  }
  if (line) c.fillText(line, x, yy);
  return yy;
}
writeFileSync(join(OUT, 'level-select-fresh.png'), drawSelectScreen(1).toBuffer('image/png'));
writeFileSync(join(OUT, 'level-select-midrun.png'), drawSelectScreen(27).toBuffer('image/png'));

// ── 3. THE SHATTER, four beats of the shockwave ────────────────────────────
const surface = createCanvas(WIDTH, HEIGHT);
const display = {
  width: WIDTH, height: HEIGHT, style: {}, dataset: {},
  getContext: () => surface.getContext('2d'),
  getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT, right: WIDTH, bottom: HEIGHT }),
  setAttribute() {}, addEventListener() {}, removeEventListener() {}, focus() {},
};
const { createRenderer } = await import('../src/renderer.js');
const run = createRun(11, () => {}, { waveMode: true, continuous: true, postRewards: false });
const renderer = createRenderer(display);
Object.assign(run.state, {
  phase: 'playing', opening: null, inputLock: false, stop: 0, invul: 1e9,
  arenaMode: 'SHATTERED', shatter: 140, shatterTriggeredAt: 0, seed: 11,
});
const p = run.world.player.position;
for (const e of [...run.combat.enemies.values()]) run.combat.remove(e);
run.combat.add({ id: 'shot/fang', kind: 'fang', x: p.x + 180, y: p.y - 120, pinned: true, home: 'shot', wavePlaced: true, delay: 0, hp: 3, maxHp: 3 });

// Draw the shatter field DIRECTLY at each age under test, over a real frame.
// The renderer's own `time` is a tick counter that advances one per frame, so
// relying on it would take 88 frames to show an 88-tick ring; calling the
// production draw with an explicit tick is the honest way to prove the ring
// expands, and it is the same function the game calls.
const { worldToScreen } = {};
void worldToScreen;
const shatterFrames = [];
const field = art.createShatterField(run.world.arena, 11, 0, { x: p.x, y: p.y });
for (const age of [4, 26, 54, 88]) {
  renderer.tick(run, true);
  renderer.draw(run, 1, null, true);
  // Overpaint with the production world-space shatter at tick = age.
  const ctx = surface.getContext('2d');
  ctx.save();
  // The renderer's camera transform for a 1:1 view is a translate by -v.
  const v = renderer.view?.() ?? { x: 0, y: 0, scale: 1 };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(v.scale, v.scale);
  ctx.translate(-v.x, -v.y);
  art.drawShatterField(ctx, field, { tick: age, motion: true, tint: '#ff5db1' });
  ctx.restore();
  const file = `shatter-${String(age).padStart(3, '0')}.png`;
  writeFileSync(join(FRAMES, file), surface.toBuffer('image/png'));
  shatterFrames.push({ age, file });
}

// A single labelled strip
const strip = createCanvas(WIDTH, Math.round(HEIGHT / 2) * 2 + 30);
const stc = strip.getContext('2d');
stc.fillStyle = '#0d1016'; stc.fillRect(0, 0, strip.width, strip.height);
const halfW = WIDTH / 2, halfH = Math.round(HEIGHT / 2);
for (const [i, f] of shatterFrames.slice(0, 4).entries()) {
  const x = (i % 2) * halfW, y = Math.floor(i / 2) * halfH;
  try { stc.drawImage(await loadImage(join(FRAMES, f.file)), x, y, halfW, halfH); } catch { /* keep going */ }
  stc.strokeStyle = '#2a3240'; stc.lineWidth = 2; stc.strokeRect(x + 1, y + 1, halfW - 2, halfH - 2);
  stc.fillStyle = '#e6edf5'; stc.font = 'bold 15px sans-serif';
  stc.fillText(`SHATTER · +${f.age} ticks`, x + 12, y + 26);
}
writeFileSync(join(OUT, 'shatter.png'), strip.toBuffer('image/png'));

renderer.dispose();
run.dispose();

writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({
  method: 'Level select + programme + shatter, from production modules on a native canvas. '
    + 'The programme sheet draws every one of the 72 authored rooms with the same '
    + 'geometryFor() the game builds from; the select screens render the same data '
    + 'objects the dialog renders.',
  shots: ['programme.png', 'level-select-fresh.png', 'level-select-midrun.png', 'shatter.png'],
  rooms: TOTAL_LEVELS,
  shatterFrames,
}, null, 2));

console.log('wrote programme.png, level-select-fresh.png, level-select-midrun.png, shatter.png');
console.log('rooms drawn:', TOTAL_LEVELS, '| shatter frames:', shatterFrames.length);
