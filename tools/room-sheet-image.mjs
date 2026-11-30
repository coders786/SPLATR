/**
 * ROOM SHEET IMAGES — every shipped room, drawn as a picture.
 *
 * A18.7 asks for "render every shipped room beside its reference, by eye and by
 * the 16-cell numbers". This tool does the rendering half. It exists because
 * three times in this project a room satisfied every numeric gate and looked
 * like nothing — the gates measure a distribution, and a distribution is not a
 * building. The only instrument that catches that is an eye looking at pixels.
 *
 * ── WHY THIS IS NOT THE GAME'S RENDERER ─────────────────────────────────
 *
 * The art engine draws kit pieces with materials, lighting and a camera. This
 * draws the COMPILED GEOMETRY — the rectangles `compileFrame` actually emits —
 * with no decoration beyond enough shading to read depth. That is deliberate:
 * when a room looks wrong here, the fault is in the geometry and not in a
 * material, a light, or a camera. This is a design instrument, the same status
 * as `tools/room-sketch.mjs`.
 *
 * ── THE PICTURE CARRIES THE MEASUREMENTS ────────────────────────────────
 *
 * Each room is drawn over a faint 4x4 grid with its own cell percentages in the
 * margin, so the number the gates use and the shape the eye sees are the same
 * object. A room that reads as "empty in the middle" and reports 34% centre is
 * a room where somebody has misread the units, and that is exactly the class of
 * bug this sheet is for.
 *
 * Usage:
 *   node tools/room-sheet-image.mjs              # six act sheets + an overview
 *   node tools/room-sheet-image.mjs --act tokyo  # one act
 *   node tools/room-sheet-image.mjs --scale 2    # everything at 2x ("clear to px")
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { compileSheet, ROOM_SHEET } from '../src/room-sheet.js';
import { laneFor, GEOMETRY_ARENA } from '../src/level-geometry.js';
import { measureLevel } from './level-study.mjs';
import { rasterScene } from './room-sketch.mjs';

const LANE = laneFor(GEOMETRY_ARENA);
/**
 * The card's true aspect. The lane is 4440 x 3240, and drawing it at any other
 * ratio STRETCHES every room -- the first version used 300x168 (1.79:1) for a
 * 1.37:1 frame, which widened every wall by 30% and made thin slabs read as
 * bars. A sheet that distorts the thing it is measuring is worse than no sheet.
 */
const ASPECT = LANE.h / LANE.w;
const ACTS = ['twilight', 'tokyo', 'foundry', 'manga', 'synth', 'void'];
const ACT_COLOR = {
  twilight: [150, 138, 178],
  tokyo: [120, 190, 220],
  foundry: [226, 150, 96],
  manga: [212, 120, 150],
  synth: [130, 214, 178],
  void: [176, 168, 200],
};

const INK = [233, 228, 216];
const INK_SHADE = [176, 170, 158];
const INK_DEEP = [120, 116, 108];
const CORE = [214, 158, 104];
const CORE_SHADE = [160, 114, 70];
const STAIR = [206, 200, 186];
const BG = [22, 24, 29];
const GRID = [255, 255, 255, 0.07];

const C = (rgb, a = 1) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;

/** The room's pieces, in frame units, from the same compiler the game uses. */
function frameOf(room) {
  return room.pieces.map((p) => ({
    p,
    x: (p.x - LANE.x) / LANE.w,
    y: (p.y - LANE.y) / LANE.h,
    w: p.w / LANE.w,
    h: p.h / LANE.h,
  }));
}

/**
 * Draw one room at (ox, oy) with size (w, h).
 *
 * The shading is a single extrusion: each piece is drawn once in a shade tone
 * offset up-left, then once in its face tone. That is enough to read depth and
 * no more — any more decoration and the eye starts judging the decoration.
 */
function drawRoom(ctx, room, ox, oy, w, h, { cells = null, scale = 1, showGrid = true } = {}) {
  const depth = Math.max(1.2, 3 * scale);

  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, w, h);
  ctx.clip();
  ctx.fillStyle = C(BG);
  ctx.fillRect(ox, oy, w, h);

  const pieces = frameOf(room);
  const sx = (v) => ox + v * w;
  const sy = (v) => oy + v * h;
  const sw = (v) => v * w;
  const sh = (v) => v * h;

  // Sort so big masses are painted first: a stair tread must sit in front of
  // the wall it leans on, not behind it.
  const order = { frame: 0, floor: 0, roof: 0, core: 2, stairs: 3 };
  const sorted = [...pieces].sort((a, b) => (order[a.p.job] ?? 1) - (order[b.p.job] ?? 1));

  for (const { p, x, y, w: pw, h: ph } of sorted) {
    const px = sx(x), py = sy(y), pw2 = sw(pw), ph2 = sh(ph);
    const isCore = p.job === 'core';
    const isStairs = p.job === 'stairs';
    const face = isCore ? CORE : isStairs ? STAIR : p.job === 'roof' ? [228, 224, 212] : INK;
    const shade = isCore ? CORE_SHADE : isStairs ? INK_SHADE : INK_SHADE;

    // The extrusion: the underside and right face, which is where the light
    // falls away in the reference.
    ctx.fillStyle = C(shade);
    ctx.fillRect(px + depth, py + depth, pw2, ph2);
    // And the face.
    ctx.fillStyle = C(face);
    ctx.fillRect(px, py, pw2, ph2);

    // A one-pixel top edge keeps thin slabs from reading as flat bars.
    if (pw2 > 6 && ph2 > 2) {
      ctx.fillStyle = C(INK_DEEP, 0.28);
      ctx.fillRect(px, py + ph2 - Math.max(1, depth * 0.5), pw2, Math.max(1, depth * 0.5));
    }
  }

  // The 4x4 measurement grid, drawn over the room so the cells and the shape
  // are read together.
  if (showGrid) {
    ctx.strokeStyle = `rgba(255,255,255,${GRID[3]})`;
    ctx.lineWidth = Math.max(1, 1 * scale);
    for (let i = 1; i < 4; i += 1) {
      ctx.beginPath();
      ctx.moveTo(ox + (w * i) / 4, oy);
      ctx.lineTo(ox + (w * i) / 4, oy + h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ox, oy + (h * i) / 4);
      ctx.lineTo(ox + w, oy + (h * i) / 4);
      ctx.stroke();
    }
    // The centre 2x2 is the clearing the plan keeps emptiest; ring it so the
    // one region with a ceiling is identifiable at a glance.
    ctx.strokeStyle = 'rgba(255,225,140,0.22)';
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.strokeRect(ox + w / 4, oy + h / 4, w / 2, h / 2);
  }

  // Per-cell percentages in the corner of each cell, small.
  if (cells) {
    ctx.font = `${Math.max(7, Math.round(9 * scale))}px monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (let r = 0; r < 4; r += 1) {
      for (let c = 0; c < 4; c += 1) {
        const v = cells[r * 4 + c];
        ctx.fillStyle = v >= 0.55 ? 'rgba(255,180,120,0.85)' : 'rgba(210,210,220,0.5)';
        ctx.fillText(`${Math.round(v * 100)}`, ox + (w * c) / 4 + 2 * scale, oy + (h * r) / 4 + 1.5 * scale);
      }
    }
  }

  ctx.restore();
}

function label(ctx, text, x, y, { size = 12, color = [220, 216, 206], align = 'left', weight = '' } = {}) {
  ctx.font = `${weight} ${size}px monospace`;
  ctx.fillStyle = C(color);
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

/** Measure one room exactly as the tests do. */
function measure(room, W = 320, H = 180) {
  const toFrame = (p) => ({
    x: (p.x - LANE.x) / LANE.w, y: (p.y - LANE.y) / LANE.h,
    w: p.w / LANE.w, h: p.h / LANE.h,
  });
  return measureLevel(rasterScene(room.pieces.map(toFrame), W, H));
}

/* ── ONE ACT: twelve rooms, four across ────────────────────────────────── */

function renderAct(act, { scale = 1, cols = 4, roomW = 300, roomH = Math.round(300 * ASPECT) } = {}) {
  const rooms = compileSheet(LANE).filter((r) => r.act === act);
  const pad = 18 * scale;
  const headerH = 54 * scale;
  const rows = Math.ceil(rooms.length / cols);
  const W = pad * 2 + cols * (roomW * scale + pad);
  const H = headerH + pad + rows * (roomH * scale + pad + 34 * scale);

  const cv = createCanvas(W, H);
  const ctx = cv.getContext('2d');
  ctx.fillStyle = C([14, 15, 19]);
  ctx.fillRect(0, 0, W, H);

  const accent = ACT_COLOR[act];
  label(ctx, `${act.toUpperCase()}`, pad, 30 * scale, { size: 22 * scale, color: accent, weight: 'bold' });
  label(ctx, `12 rooms · compiled geometry · 4x4 cell fill in %`, pad + 190 * scale, 30 * scale, { size: 11 * scale, color: [120, 118, 126] });
  ctx.fillStyle = C(accent, 0.5);
  ctx.fillRect(pad, 40 * scale, W - pad * 2, 1.5 * scale);

  rooms.forEach((room, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    const ox = pad + c * (roomW * scale + pad);
    const oy = headerH + pad + r * (roomH * scale + pad + 34 * scale);

    const m = measure(room);
    drawRoom(ctx, room, ox, oy, roomW * scale, roomH * scale, { cells: m.cells, scale });

    // The card's margin: which slot, which form, which axis, and the two numbers
    // that decide whether it is shippable.
    const centre = Math.round(m.centre * 100);
    const mass = Math.round(m.mass * 100);
    ctx.fillStyle = C([8, 9, 12], 0.85);
    ctx.fillRect(ox, oy + roomH * scale + 2 * scale, roomW * scale, 32 * scale);
    label(ctx, `${String(room.slot).padStart(2, '0')} ${room.form}`, ox + 4 * scale, oy + roomH * scale + 15 * scale, { size: 10 * scale, color: [226, 222, 212] });
    label(ctx, `${room.axis}`, ox + 4 * scale, oy + roomH * scale + 27 * scale, { size: 9 * scale, color: [150, 146, 150] });
    label(ctx, `m${mass} c${centre}`, ox + roomW * scale - 4 * scale, oy + roomH * scale + 15 * scale,
      { size: 10 * scale, align: 'right', color: centre > 35 ? [255, 170, 120] : [150, 200, 160] });
    label(ctx, `L${room.level}`, ox + roomW * scale - 4 * scale, oy + roomH * scale + 27 * scale,
      { size: 9 * scale, align: 'right', color: [130, 128, 134] });
  });

  return cv;
}

/* ── THE OVERVIEW: all 72 at a glance ──────────────────────────────────── */

function renderOverview({ scale = 1 } = {}) {
  const roomW = 150, roomH = Math.round(150 * ASPECT), pad = 10, cols = 12;
  const pad2 = 20 * scale;
  const rowH = roomH * scale + pad + 16 * scale;
  const W = pad2 * 2 + cols * (roomW * scale + pad);
  const H = 62 * scale + pad2 + 6 * rowH + pad2;
  const cv = createCanvas(W, H);
  const ctx = cv.getContext('2d');
  ctx.fillStyle = C([12, 13, 17]);
  ctx.fillRect(0, 0, W, H);

  label(ctx, 'THE 72 ROOMS', pad2, 30 * scale, { size: 20 * scale, color: [236, 232, 222], weight: 'bold' });
  label(ctx, 'six acts, twelve rooms each, in play order — level 1 top-left to level 72 bottom-right',
    pad2, 46 * scale, { size: 10 * scale, color: [126, 124, 132] });

  const rooms = compileSheet(LANE);
  ACTS.forEach((act, actIndex) => {
    const oy = 58 * scale + pad2 + actIndex * rowH;
    label(ctx, act.toUpperCase(), pad2 - 2 * scale, oy + 11 * scale, { size: 9 * scale, color: ACT_COLOR[act] });
    rooms.filter((r) => r.act === act).forEach((room, i) => {
      const ox = pad2 + 74 * scale + i * (roomW * scale + pad);
      const m = measure(room);
      drawRoom(ctx, room, ox, oy, roomW * scale, roomH * scale, { scale, showGrid: false });
      // A hairline under each cell so the act reads as a row of rooms.
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.strokeRect(ox - 0.5, oy - 0.5, roomW * scale + 1, roomH * scale + 1);
      void m;
    });
  });

  return cv;
}

/* ── CLI ───────────────────────────────────────────────────────────────── */

const args = process.argv.slice(2);
const argOf = (flag, dflt) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const scale = Number(argOf('--scale', '1')) || 1;
const wantAct = argOf('--act', null);
const outDir = argOf('--out', 'docs/rooms');

mkdirSync(outDir, { recursive: true });

const written = [];
const acts = wantAct ? [wantAct] : ACTS;
for (const act of acts) {
  if (!ACTS.includes(act)) {
    console.error(`unknown act "${act}" — one of ${ACTS.join(', ')}`);
    process.exit(1);
  }
  const cv = renderAct(act, { scale });
  const file = `${outDir}/act-${act}.png`;
  writeFileSync(file, cv.toBuffer('image/png'));
  written.push({ file, w: cv.width, h: cv.height });
}

if (!wantAct) {
  const cv = renderOverview({ scale: Math.min(scale, 1.5) });
  const file = `${outDir}/all-72.png`;
  writeFileSync(file, cv.toBuffer('image/png'));
  written.push({ file, w: cv.width, h: cv.height });
}

for (const { file, w, h } of written) console.log(`  ${file}  ${w}x${h}`);
console.log(`\n  ${written.length} sheet(s), ${ROOM_SHEET.length} rooms measured and drawn`);
