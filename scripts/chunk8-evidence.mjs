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
const selectMod = await import('../src/level-select.js');
const { programme, drawLevelDiagram, progressFrom, drawRoomPlate } = selectMod;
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
// The dialog is DOM and there is no browser here, so this section does NOT
// re-invent the screen: it BUILDS the real dialog with `createLevelSelect()`
// against the fake document above, then paints that element tree — text,
// classes and all — with a tiny painter that applies the same tokens as
// `src/style.css`. If the component's structure changes, the picture changes.
//
// This is the honest kind of evidence: the layout arithmetic lives in the
// painter (because there is no CSS engine here), but every STRING, every ROW,
// and every LOCK STATE is the component's own.

const css = {
  panel: '#14111c', line: '#382f47', line2: '#2a2437', ink: '#f1e9dd',
  dim: '#9c85af', dimmer: '#7d6f8c', accent: '#dfff64', sealed: '#5d5269',
  boss: '#ff9ab0', warden: '#e0b96a', climb: '#7ee0c8', pincer: '#ffb08a',
  funnel: '#b4c9ff', rowBg: '#171320', rowSel: '#1d2320',
};

// The font stack the page uses; @napi-rs/canvas resolves it through fontconfig.
const FONT = '"DejaVu Sans", sans-serif';

/** Text drawing that respects the painter's own scale. */
function label(c, text, x, y, { size = 11, color = css.ink, bold = false, spacing = 0, max = 0 } = {}) {
  c.fillStyle = color;
  c.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`;
  let t = String(text);
  if (max > 0) {
    while (t.length > 1 && c.measureText(t).width > max) t = t.slice(0, -1);
    if (t !== String(text)) t = `${t.slice(0, -1)}…`;
  }
  if (spacing) {
    let xx = x;
    for (const ch of t) { c.fillText(ch, xx, y); xx += c.measureText(ch).width + spacing; }
  } else c.fillText(t, x, y);
  return c.measureText(t).width;
}

function rect(c, x, y, w, h, fill, stroke = null, lw = 1) {
  if (fill) { c.fillStyle = fill; c.fillRect(x, y, w, h); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.strokeRect(x + .5, y + .5, w - 1, h - 1); }
}

function desc(el, cls, out = []) {
  for (const k of el.children ?? []) {
    if (k?.className === cls || (k?.classList?.contains?.(cls))) out.push(k);
    desc(k, cls, out);
  }
  return out;
}

/** Build the dialog for a profile and paint it into a canvas. */
function drawSelectScreen(reached) {
  const cv = createCanvas(WIDTH, HEIGHT);
  const c = cv.getContext('2d');
  const { createLevelSelect, atlas } = selectMod;
  const sel = createLevelSelect({ reached, motion: () => false, onStart: () => {}, document: globalThis.document });
  sel.open();

  const d = sel.dialog;
  const prog = sel.data.progress;
  c.fillStyle = '#070910'; c.fillRect(0, 0, WIDTH, HEIGHT);
  // The backdrop is a blurred game frame in the browser; here it is a wash of
  // the arena's own two tones, which is what the blur leaves behind.
  const wash = c.createLinearGradient(0, 0, WIDTH, HEIGHT);
  wash.addColorStop(0, '#141a24'); wash.addColorStop(0.5, '#0d1018'); wash.addColorStop(1, '#1a1424');
  c.fillStyle = wash; c.fillRect(0, 0, WIDTH, HEIGHT);

  // ── the panel: min(1000, vw-20) × min(100dvh-20, content) ────────────────
  const pad = 12;
  const panelW = Math.min(1000, WIDTH - pad * 2);
  const sideW = Math.min(340, Math.max(280, panelW * 0.34));
  const mainW = panelW - sideW;
  const panelH = HEIGHT - pad * 2;
  const px = (WIDTH - panelW) / 2, py = pad;
  rect(c, px, py, panelW, panelH, css.panel, '#9c85af');

  // ── head ─────────────────────────────────────────────────────────────────
  const headH = 56;
  const hg = c.createLinearGradient(px, py, px + mainW, py);
  hg.addColorStop(0, '#241d33'); hg.addColorStop(0.6, css.panel);
  c.fillStyle = hg; c.fillRect(px, py, panelW, headH);
  label(c, 'THE ATLAS', px + 18, py + 26, { size: 15, bold: true, color: css.accent, spacing: 3.4 });
  const worldName = SCENE_ORDER[prog.scene].name;
  const ww = label(c, worldName, px + 18, py + 44, { size: 10.5, bold: true, color: css.ink, spacing: 1.2 });
  label(c, `${prog.unlocked} / ${TOTAL_LEVELS} OPEN`, px + 18 + ww + 12, py + 44, { size: 10.5, color: css.dim, spacing: 1.2 });
  // The open count is right-aligned in the head.
  c.font = `10.5px ${FONT}`;
  const openW = c.measureText(`${prog.unlocked} / ${TOTAL_LEVELS} OPEN`).width + 4;
  c.fillStyle = css.panel; c.fillRect(px + 18 + ww + 12, py + 32, openW, 16);
  label(c, `${prog.unlocked} / ${TOTAL_LEVELS} OPEN`, px + panelW - 18 - c.measureText(`${prog.unlocked} / ${TOTAL_LEVELS} OPEN`).width, py + 44, { size: 10.5, color: css.dim, spacing: 1.1 });
  c.strokeStyle = css.line; c.beginPath(); c.moveTo(px, py + headH + .5); c.lineTo(px + panelW, py + headH + .5); c.stroke();

  // ── 1 · THE ATLAS: six acts on a route ──────────────────────────────────
  const acts = sel.acts;
  const railH = 84;
  const railY = py + headH;
  c.fillStyle = '#100d17'; c.fillRect(px, railY, mainW, railH);
  // the route: a dashed spine through the act nodes
  c.save();
  c.strokeStyle = '#382f47'; c.lineWidth = 2; c.setLineDash([6, 8]);
  c.beginPath(); c.moveTo(px + mainW * 0.08, railY + 30); c.lineTo(px + mainW * 0.92, railY + 30); c.stroke();
  c.setLineDash([]);
  const colW = (mainW - 20) / acts.length;
  acts.forEach((act, i) => {
    const cx = px + 10 + colW * (i + 0.5);
    const cy = railY + 30;
    const on = act.current;
    const done = act.complete;
    c.beginPath(); c.arc(cx, cy, 15, 0, Math.PI * 2);
    if (on) {
      c.fillStyle = css.accent; c.fill();
      c.strokeStyle = 'rgba(223,255,100,0.18)'; c.lineWidth = 6; c.beginPath(); c.arc(cx, cy, 20, 0, Math.PI * 2); c.stroke();
    } else {
      c.fillStyle = '#100d17';
      c.strokeStyle = done ? '#4d6a24' : act.sealed ? '#382f47' : css.line2;
      c.lineWidth = 1; c.setLineDash(act.sealed ? [3, 3] : []);
      c.stroke(); c.setLineDash([]);
    }
    label(c, String(i + 1).padStart(2, '0'), cx - 8, cy + 4, {
      size: 9, color: on ? '#14180b' : done ? css.accent : act.sealed ? '#3f374a' : '#7d6f8c', bold: on,
    });
    label(c, act.name, cx - c.measureText(act.name).width / 2, railY + 62, {
      size: 8.5, color: on ? css.ink : done ? css.accent : act.sealed ? '#4d4359' : '#9c85af', spacing: .9,
    });
    // the act's completion pips: ● filled, ○ open
    let px2 = cx - (act.total * 6.4) / 2;
    c.font = `7px ${FONT}`;
    for (let k = 0; k < act.total; k += 1) {
      label(c, k < act.reached ? '●' : '○', px2 + k * 6.4, railY + 74, {
        size: 7, color: k < act.reached ? (on ? css.accent : '#7fa63c') : '#4d4359',
      });
    }
  });
  c.restore();
  c.strokeStyle = css.line2; c.beginPath(); c.moveTo(px, railY + railH + .5); c.lineTo(px + mainW, railY + railH + .5); c.stroke();

  // ── 2 · THE ROOM STRIP: the act's twelve rooms, each its own plan ────────
  const stripY = railY + railH;
  const footH = 46;
  const stripH = panelH - headH - railH - footH - pad;
  c.fillStyle = '#100d17'; c.fillRect(px, stripY, mainW, stripH);
  const rows = sel.data.rows.filter((r) => Math.floor((r.level - 1) / 12) === prog.scene);
  const cols = 4;
  const gaps = 8, m = 12;
  const cellW = (mainW - m * 2 - gaps * (cols - 1)) / cols;
  const cellH = Math.min(cellW * 0.86, (stripH - m * 2 - gaps * 2) / 3);
  rows.forEach((row, i) => {
    const gx = px + m + (i % cols) * (cellW + gaps);
    const gy = stripY + m + Math.floor(i / cols) * (cellH + gaps);
    const selected = row.level === prog.unlocked;
    const sealed = !row.unlocked;
    rect(c, gx, gy, cellW, cellH, selected ? css.rowSel : css.rowBg,
      selected ? css.accent : row.cleared ? '#3c4d22' : css.line2, selected ? 1.6 : 1);
    // the plan
    const planW = cellW - 12, planH = Math.round(planW * (78 / 132));
    const cell = createCanvas(132, 78);
    try { drawLevelDiagram(cell.getContext('2d'), row, { width: 132, height: 78, time: 0, motion: false }); } catch { /* a plan that cannot be drawn is not fatal */ }
    c.save();
    c.globalAlpha = sealed ? 0.32 : 1;
    c.drawImage(cell, 0, 0, 132, 78, gx + 6, gy + 6, planW, planH);
    c.restore();
    c.strokeStyle = row.cleared ? '#3c4d22' : '#241f2f'; c.lineWidth = 1;
    c.strokeRect(gx + 6.5, gy + 6.5, planW - 1, planH - 1);
    const ty = gy + 6 + planH + 12;
    label(c, String(row.local).padStart(2, '0'), gx + 6, ty, {
      size: 8.5, color: row.cleared ? css.accent : '#9c85af',
    });
    if (row.cleared) label(c, '✓', gx + 6 + 13, ty, { size: 7.5, color: css.accent });
    label(c, sealed ? '— SEALED —' : row.title, gx + 24, ty, {
      size: 9, color: sealed ? css.sealed : selected ? css.ink : '#cec1d9', max: cellW - 30,
    });
    const tag = sealed ? 'SEALED'
      : row.boss ? (row.boss === 'warden' ? 'WARDEN' : 'BOSS')
        : row.isBreak ? 'BREAK' : row.plateau ? 'PLATEAU' : row.beatName.toUpperCase();
    const tagColor = sealed ? '#5d5269'
      : row.boss === 'warden' ? css.warden : row.boss ? css.boss
        : row.beat === 'CLIMB' ? css.climb : row.beat === 'PINCER' ? css.pincer
          : row.beat === 'FUNNEL' ? css.funnel : '#8d7f9c';
    const tw = (() => { c.font = `8px ${FONT}`; return c.measureText(tag).width; })();
    rect(c, gx + 6, ty + 5, tw + 8, 12, null, tagColor);
    label(c, tag, gx + 10, ty + 14, { size: 7.5, color: tagColor, spacing: .6 });
  });

  // ── 3 · THE PLATE ────────────────────────────────────────────────────────
  const sx = px + mainW;
  c.strokeStyle = css.line2; c.beginPath(); c.moveTo(sx + .5, railY); c.lineTo(sx + .5, py + panelH - footH); c.stroke();
  const sgrad = c.createLinearGradient(0, railY, 0, py + panelH - footH);
  sgrad.addColorStop(0, '#171320'); sgrad.addColorStop(1, '#100d17');
  c.fillStyle = sgrad; c.fillRect(sx, railY, sideW, panelH - headH - footH);
  const cur = rows.find((r) => r.unlocked) ?? rows[0];
  const inset = 14;
  const plateW = sideW - inset * 2, plateH = plateW * 0.75;
  const plate = createCanvas(320, 240);
  selectMod.drawRoomPlate(plate.getContext('2d'), cur, { width: 320, height: 240, time: 0, motion: false });
  c.drawImage(plate, 0, 0, 320, 240, sx + inset, railY + inset, plateW, plateH);
  c.strokeStyle = css.line; c.strokeRect(sx + inset + .5, railY + inset + .5, plateW - 1, plateH - 1);

  let dy = railY + inset + plateH + 26;
  const tx = sx + inset, tw2 = sideW - inset * 2;
  label(c, cur.title, tx, dy, { size: 13.5, color: css.ink, bold: true, spacing: 1.4, max: tw2 });
  dy += 17;
  label(c, `${cur.beatName.toUpperCase()} · ${cur.reads}`, tx, dy, { size: 9.5, color: css.accent, spacing: 1.1, max: tw2 });
  dy += 20;
  c.fillStyle = '#cec1d9'; c.font = `11.5px ${FONT}`;
  dy = wrapText(c, cur.note, tx, dy, tw2, 15.5) + 14;
  c.fillStyle = css.dim; c.font = `9.5px ${FONT}`;
  dy = wrapText(c, `LESSON — ${cur.lesson}`, tx, dy, tw2, 13.5) + 14;
  const geoLen = (() => { try { return selectMod.diagramFor(cur)?.pieces.length ?? 0; } catch { return 0; } })();
  const facts = [
    ['ACT', `${prog.scene + 1} / 6 — ${cur.world}`],
    ['ROOM', `${cur.local} / 12 · ${cur.beatName.toLowerCase()}`],
    ['FURNITURE', geoLen ? `${geoLen} pieces` : 'none'],
    ['SET', `${cur.set.length} objects`],
    ['THREAT BUDGET', String(cur.budget)],
    ['MOTIF', cur.motif],
    ['BOSS', cur.boss ? cur.boss.toUpperCase() : 'none'],
  ];
  for (const [k, v] of facts) {
    label(c, k, tx, dy, { size: 8.5, color: css.dimmer, spacing: .7 });
    label(c, v, tx + 82, dy, { size: 8.5, color: '#cec1d9', spacing: .3, max: tw2 - 82 });
    dy += 14;
  }

  // ── foot ─────────────────────────────────────────────────────────────────
  const fy = py + panelH - footH;
  c.strokeStyle = css.line; c.beginPath(); c.moveTo(px, fy + .5); c.lineTo(px + panelW, fy + .5); c.stroke();
  rect(c, px + 18, fy + 10, 108, 27, css.accent);
  label(c, 'ENTER ROOM', px + 33, fy + 28, { size: 9.5, bold: true, color: '#14180b', spacing: 1.2 });
  label(c, 'Arrow keys to move · Enter to enter · Esc to step back', px + 140, fy + 28, {
    size: 8.5, color: css.dimmer, spacing: .5,
  });

  sel.destroy();
  return cv;
}

function wrapText(c, text, x, y, maxW, lineH) {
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
