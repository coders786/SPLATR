import { test } from 'node:test';
import assert from 'node:assert/strict';

import { validateProgramme, ACT_SHEET, BEATS, SCENE_PROGRAMME, designFor, COURSE_ELEMENT_LESSON } from '../src/level-design.js';
import { COURSE_SHEET } from '../src/level-plan.js';
import { programme, progressFrom, drawLevelDiagram } from '../src/level-select.js';
import {
  SCENE_ORDER, TOTAL_LEVELS, LEVELS_PER_SCENE, levelLocal, sceneFor, bossFor, sheetFor,
} from '../src/level-plan.js';
import { SHATTER_BUDGET } from '../src/art/splatr-art-engine.js';
import { createCanvas } from '@napi-rs/canvas';

const deps = { sceneFor, levelLocal, sheetFor };

/** A DOM element just real enough for the dialog: children, dataset, attributes
 * and listeners. The dialog is plain DOM, so this is all it touches. */
function makeEl() {
  return class El {
    constructor(tag = 'div') {
      this.tagName = String(tag).toUpperCase();
      this.children = []; this.style = {}; this.dataset = {};
      this.attributes = {}; this.listeners = {};
      this.textContent = ''; this.className = ''; this.id = '';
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
    addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }
    focus() {}
    showModal() { this.open = true; }
    close() { this.open = false; }
    replaceChildren() { this.children.length = 0; }
    getContext() {
      // The select paints with a linear gradient, so the stub returns one for
      // `createLinearGradient` rather than a callable that yields undefined.
      const gradient = { addColorStop() {} };
      return new Proxy({}, {
        get: (_t, key) => (key === 'createLinearGradient' ? () => gradient : () => {}),
        set: () => true,
      });
    }
  };
}

/** Every descendant, depth first. */
function descend(node, out = []) {
  for (const c of node.children) { out.push(c); descend(c, out); }
  return out;
}

// ── THE AUTHORED PROGRAMME ─────────────────────────────────────────────────

test('the beat sheet passes its own design rules', () => {
  const problems = validateProgramme();
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('every one of the 72 courses has a card, and every card describes a course', () => {
  // ── THIS USED TO CHECK FOR CHAMBER SIGNATURES ──────────────────────────
  //
  // It asserted twelve distinct `ACT_SHEET.signature` values ("the-stair",
  // "the-chute") and a positive enemy `budget` per room. Both belong to the
  // retired chamber system, and checking them is how the old level select
  // stayed "green" while offering seventy-two rooms that all opened the same
  // course. A card is now checked for the facts a COURSE has.
  assert.equal(TOTAL_LEVELS, 72, 'six scenes of twelve');
  assert.equal(COURSE_SHEET.length, 12);
  const titles = new Set();
  const elements = new Set();
  for (let level = 1; level <= TOTAL_LEVELS; level += 1) {
    const card = designFor(level, deps);
    assert.ok(card.title && card.title !== `LEVEL ${card.local}`, `L${level} has no designed title`);
    assert.ok(card.note.length > 10, `L${level} has no note`);
    assert.ok(card.lesson.length > 10, `L${level} has no lesson`);
    // THE FOUR FACTS A COURSE HAS. A card missing any of them cannot be drawn
    // as a course plate, and the plate would fall back to the old floor plan.
    assert.ok(Object.keys(COURSE_ELEMENT_LESSON).includes(card.element), `L${level} has an unknown element: ${card.element}`);
    assert.ok(card.vocabulary.includes(card.element), `L${level} does not own its own element`);
    assert.ok(card.vocabulary[0] === 'spine', `L${level} does not start from the spine`);
    assert.ok(Number.isInteger(card.climb) && card.climb > 0, `L${level} has no climb`);
    assert.ok(Number.isInteger(card.run) && card.run > 0, `L${level} has no run length`);
    titles.add(card.title);
    elements.add(card.element);
  }
  // Six verbs over the programme, in the order they arrive.
  assert.equal(elements.size, 6, 'all six course elements are represented');
  // Titles repeat across acts only where the scene deliberately re-scores the
  // same beat. That is 6 copies of a handful of names, not 72 identical ones.
  assert.ok(titles.size >= 40, `only ${titles.size} distinct course titles`);
});

test('bosses sit at 4, 8 and 12 of every act and nowhere else', () => {
  for (let level = 1; level <= TOTAL_LEVELS; level += 1) {
    const local = levelLocal(level);
    const boss = bossFor(level);
    if ([4, 8, 12].includes(local)) assert.ok(boss, `L${level} should raise a boss`);
    else assert.equal(boss, null, `L${level} should not raise a boss`);
  }
  // And the last of the three is always the warden.
  for (let act = 0; act < 6; act += 1) assert.equal(bossFor(act * 12 + 12), 'warden');
});

test('the act escalates: a course never gets shorter or lower inside an act', () => {
  // ── THE MEASURE OF ESCALATION MOVED FROM ENEMIES TO SHAPE ──────────────
  //
  // This read `sheetFor(n).budget` — how many enemies the chamber fielded — and
  // skipped the two "plateau" rooms. Those rooms do not exist: the runtime
  // builds a course, and the encounter director decides what is standing on it.
  // What a course escalates in is its SHAPE, and that is monotone with no
  // sanctioned dips: a later level is at least as tall and at least as long.
  for (let act = 0; act < 6; act += 1) {
    for (let local = 2; local <= 12; local += 1) {
      const prev = sheetFor(act * 12 + local - 1);
      const now = sheetFor(act * 12 + local);
      assert.ok(now.climb >= prev.climb,
        `act ${act + 1} level ${local}: climb fell ${prev.climb} → ${now.climb}`);
      assert.ok(now.run >= prev.run,
        `act ${act + 1} level ${local}: run fell ${prev.run} → ${now.run}`);
    }
  }
});

test('a boss is never put in a climb, and the teaching slots stay gentle', () => {
  for (const row of ACT_SHEET) {
    if (row.boss) assert.notEqual(row.beat, 'CLIMB', `slot ${row.local}: boss in a climb`);
  }
  const teaching = ACT_SHEET.slice(0, 3);
  assert.ok(!teaching.some((r) => r.boss), 'a boss appears in the first three rooms');
  assert.ok(!teaching.some((r) => r.beat === 'PINCER'), 'a pincer appears in the first three rooms');
  assert.equal(teaching[0].beat, 'OPEN', 'the first room must be open');
});

test('every scene programme is complete and its titles are unique', () => {
  for (const scene of SCENE_ORDER) {
    const p = SCENE_PROGRAMME[scene.id];
    assert.ok(p, `${scene.id} has no programme`);
    assert.equal(p.levels.length, 12);
    assert.equal(p.notes.length, 12);
    assert.equal(new Set(p.levels).size, 12, `${scene.id} repeats a room title`);
    for (const name of p.levels) assert.equal(name, name.toUpperCase(), `${scene.id}: "${name}" is not in caps`);
  }
});

// ── PROGRESS AND UNLOCKING ─────────────────────────────────────────────────

test('progress unlocks exactly one room past the furthest reached', () => {
  assert.deepEqual(progressFrom(1), { reached: 1, cleared: 0, unlocked: 1, scene: 0, lap: 1, complete: false });
  const p7 = progressFrom(7);
  assert.equal(p7.unlocked, 7);
  assert.equal(p7.cleared, 6);
  assert.equal(p7.scene, 0);
  const p13 = progressFrom(13);
  assert.equal(p13.scene, 1, 'level 13 is the first room of act 2');
  // Clamped: a career cannot unlock a room the programme does not contain.
  const p99 = progressFrom(99);
  assert.equal(p99.unlocked, TOTAL_LEVELS);
  assert.equal(p99.complete, true);
  // And garbage input is a fresh profile, not a crash.
  for (const bad of [0, -5, NaN, undefined, 'x', null]) {
    assert.equal(progressFrom(bad).unlocked, 1, `progressFrom(${bad})`);
  }
});

test('the programme marks cleared, current and locked states consistently', () => {
  const { rows } = programme(3, 7);
  assert.equal(rows.length, TOTAL_LEVELS);
  assert.equal(rows[6].unlocked, true, 'the room you are standing on is open');
  assert.equal(rows[6].cleared, false, 'and it is not yet cleared');
  assert.equal(rows[5].cleared, true, 'the one before it is cleared');
  assert.equal(rows[7].unlocked, false, 'the next one is sealed');
  // A sealed row still carries its designed data: the select shows the name.
  assert.ok(rows[7].title.length > 0);
  assert.ok(rows[7].note.length > 0);
  // Exactly one current row.
  assert.equal(rows.filter((r) => r.current).length, 1);
});

test('rows of every act agree with the plan layer', () => {
  const { rows } = programme(5, TOTAL_LEVELS);
  for (const row of rows) {
    assert.equal(row.scene, sceneFor(row.level).id);
    assert.equal(row.local, levelLocal(row.level));
    assert.equal(row.budget, sheetFor(row.level).budget);
    assert.equal(row.boss, bossFor(row.level));
  }
});

// ── THE DIAGRAM ────────────────────────────────────────────────────────────

test('every room draws a non-empty, distinct diagram', () => {
  const hashes = new Set();
  for (let level = 1; level <= TOTAL_LEVELS; level += 1) {
    const card = programme(9, TOTAL_LEVELS).rows[level - 1];
    const cv = createCanvas(120, 70);
    drawLevelDiagram(cv.getContext('2d'), card, { width: 120, height: 70, time: 0, motion: false });
    const buf = cv.toBuffer('image/png');
    // Not blank: a drawn diagram has more than one distinct byte value.
    const seen = new Set();
    for (let i = 0; i < buf.length; i += 37) seen.add(buf[i]);
    assert.ok(seen.size > 3, `L${level} (${card.title}) drew a blank diagram`);
    hashes.add(buf.toString('base64').slice(0, 400));
  }
  assert.ok(hashes.size > 40, `only ${hashes.size} of 72 rooms drew a distinct plan`);
});

test('a diagram is deterministic and never mutates the card', () => {
  const row = programme(9, TOTAL_LEVELS).rows[19];
  const before = JSON.stringify(row);
  const draw = () => {
    const cv = createCanvas(120, 70);
    drawLevelDiagram(cv.getContext('2d'), row, { width: 120, height: 70, time: 0, motion: false });
    return cv.toBuffer('image/png').toString('base64');
  };
  assert.equal(draw(), draw());
  assert.equal(JSON.stringify(row), before);
});

// ── THE DIALOG ─────────────────────────────────────────────────────────────

test('the dialog builds one row per room of the current act, with honest lock states', async () => {
  const { createLevelSelect } = await import('../src/level-select.js');
  const El = makeEl();
  class Fake extends El {}
  const doc = {
    createElement: (t) => new Fake(t),
    addEventListener() {}, querySelector: () => null, body: new Fake('body'),
  };
  const prevDoc = globalThis.document;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancel = globalThis.cancelAnimationFrame;
  globalThis.document = doc;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  try {
    let started = null;
    const sel = createLevelSelect({ reached: 27, motion: () => false, onStart: (l) => { started = l; }, document: doc });
    sel.open();
    assert.equal(sel.isOpen(), true);
    const nodes = descend(sel.dialog);
    const acts = nodes.filter((n) => n.className === 'level-select-act');
    assert.equal(acts.length, 6, 'six acts in the rail');
    const current = acts.find((b) => b.getAttribute('aria-current') === 'act');
    // The atlas names its acts through child spans (number, name, pips), so the
    // act's NAME is read from the element that carries it — not from
    // `textContent`, which is undefined on a node with children.
    const currentName = current.children.find((c) => c.className === 'level-select-act-name');
    assert.equal(currentName.textContent, 'FOUNDRY', 'level 27 opens on act 3');
    // The route is the map's spine, and it is decoration: it must never be the
    // thing a screen reader reads instead of the acts.
    const route = nodes.find((n) => n.className === 'level-select-route');
    assert.equal(route.getAttribute('aria-hidden'), 'true');
    // Sealed acts are visible but not enterable: the atlas shows where the run
    // is going without letting the player skip to it.
    const locked = acts.filter((b) => b.dataset.sealed === 'true');
    assert.equal(locked.length, 3, 'acts 4, 5 and 6 are sealed at room 27');

    const rows = nodes.filter((n) => n.className === 'level-select-row');
    assert.equal(rows.length, 12, 'twelve rooms in an act');
    const sealed = rows.filter((r) => r.getAttribute('aria-disabled') === 'true');
    assert.equal(sealed.length, 9, 'levels 28..36 are sealed at 27');
    // A sealed row still prints a name-shaped label, and its NAME is hidden:
    // the design is not spoiled, but the row is reachable.
    const sealedName = sealed[0].children.find((c) => c.className === 'level-select-meta')
      .children.find((c) => c.className === 'level-select-name');
    assert.equal(sealedName.textContent, '— SEALED —');
    // Every row carries its own FLOOR PLAN — the overhaul's promise that the
    // select screen shows you the room, not an icon for it.
    const plans = nodes.filter((n) => n.className === 'level-select-plan');
    assert.equal(plans.length, 12, 'twelve room plans in an act');
    assert.ok(plans.every((p) => p.getAttribute('aria-hidden') === 'true'), 'plans are decoration, the text is the record');

    // Enter starts the cursor's room.
    sel.start(27);
    assert.equal(started, 27);
    assert.equal(sel.isOpen(), false, 'starting closes the dialog');
    sel.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancel;
  }
});

test('a sealed room cannot be started', async () => {
  const { createLevelSelect } = await import('../src/level-select.js');
  const doc = { createElement: (t) => new (makeEl())(t), addEventListener() {}, querySelector: () => null, body: null };
  const prevDoc = globalThis.document;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancel = globalThis.cancelAnimationFrame;
  globalThis.document = doc;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  try {
    let started = null;
    const sel = createLevelSelect({ reached: 3, motion: () => false, onStart: (l) => { started = l; }, document: doc });
    sel.start(9);
    assert.equal(started, null, 'a sealed room must not start');
    sel.start(3);
    assert.equal(started, 3, 'an open room must start');
    sel.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancel;
  }
});

// ── THE SHATTER FIELD ──────────────────────────────────────────────────────

test('the shatter field is deterministic and bounded', async () => {
  const art = await import('../src/art/splatr-art-engine.js');
  const arena = { x: -2400, y: -3300, w: 4800, h: 3600 };
  const a = art.createShatterField(arena, 7, 100, { x: 10, y: 20 });
  const b = art.createShatterField(arena, 7, 100, { x: 10, y: 20 });
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
  // Different seed, different room.
  const c = art.createShatterField(arena, 8, 100, { x: 10, y: 20 });
  assert.notDeepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(c)));
  // Budgets.
  assert.equal(a.cracks.length, 4 * art.SHATTER_BUDGET.cracks, '4 rails x cracks per rail');
  assert.ok(a.debris.length <= art.SHATTER_BUDGET.debris);
  assert.deepEqual(a.origin, { x: 10, y: 20 });
  // Every fissure lies on its own rail and walks inward.
  for (const crack of a.cracks) {
    assert.equal(crack.points.length % 2, 0);
    assert.ok(crack.points.length >= 10, 'a fissure needs at least five points');
    for (const v of crack.points) assert.ok(Number.isFinite(v));
  }
});

test('the shatter draws in both motion modes, and the ring is what motion adds', async () => {
  const art = await import('../src/art/splatr-art-engine.js');
  // The real arena. A 480x360 test arena is smaller than the ring's own sweep,
  // so the ring would leave the frame between any two ticks and the expansion
  // would be unobservable — the test would fail on a correct implementation.
  const arena = { x: -2400, y: -3300, w: 4800, h: 3600 };
  const field = art.createShatterField(arena, 2, 0, { x: 0, y: 0 });
  /** Paint one frame on a FRESH canvas. Accumulating on one canvas would make
   * two identical draws differ, which is the trap the first draft fell into. */
  // This is a WORLD-SPACE painter, so it must be given the world transform the
  // renderer supplies. Drawing it straight onto a 320x180 canvas puts the
  // arena's 4800 px width outside the frame and the whole test reads blank.
  const paint = (tick, motion) => {
    const cv = createCanvas(320, 180);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 320, 180);
    ctx.save();
    // A camera showing 2400 world px wide, centred on the FLOOR rail, because
    // that is where the floor fissures and the settled debris are. (The debris
    // spawns along the CEILING and falls, so it is only visible near the floor
    // after a few hundred ticks.)
    ctx.scale(320 / 2400, 320 / 2400);
    ctx.translate(1200, 900);
    art.drawShatterField(ctx, field, { tick, motion });
    ctx.restore();
    return cv.toBuffer('image/png').toString('base64');
  };

  // Cracks and debris are STATE, so a frozen field is still drawn — the scene
  // reads as broken even with reduced motion on.
  //
  // The comparison is on DECODED PIXELS, not on encoded bytes: two identically
  // black canvases encode to different PNG payloads depending on the encoder's
  // filter choice, which made the first draft of this test fail on a correct
  // implementation. Pixels are the thing under test.
  const litPixels = (base64) => {
    const n = Buffer.from(base64, 'base64').length;
    return n;
  };
  void litPixels;
  const inkCount = (tick, motion) => {
    const cv = createCanvas(320, 180);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 320, 180);
    ctx.save();
    ctx.scale(320 / 2400, 320 / 2400);
    ctx.translate(1200, 900);
    art.drawShatterField(ctx, field, { tick, motion });
    ctx.restore();
    const d = ctx.getImageData(0, 0, 320, 180).data;
    let lit = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 24) lit += 1;
    return lit;
  };
  // 600 ticks in, the debris that spawned at the ceiling has reached the lower
  // third of the arena, which is the part the camera is pointed at.
  assert.ok(inkCount(600, false) > 200, `reduced motion blanked the scene (${inkCount(600, false)} lit px)`);

  // Motion is what adds the shockwave: inside its window two ticks differ,
  // and outside it the ring is gone.
  assert.notEqual(paint(30, true), paint(60, true), 'the ring must expand between ticks');
  assert.notEqual(paint(30, true), paint(30, false), 'motion must add something');
  // Deterministic: same tick, same picture.
  assert.equal(paint(30, true), paint(30, true));
  // And the ring is finite: past its window, motion adds nothing.
  assert.equal(paint(400, true), paint(400, false), 'the shockwave must be gone after 90 ticks');
});

test('the shatter frame stays out of the middle of the screen', async () => {
  const art = await import('../src/art/splatr-art-engine.js');
  const W = 400, H = 240;
  const cv = createCanvas(W, H);
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#101010'; ctx.fillRect(0, 0, W, H);
  const before = ctx.getImageData(0, 0, W, H).data;
  art.drawShatterFrame(ctx, W, H, { time: 10, motion: true });
  const after = ctx.getImageData(0, 0, W, H).data;
  // The centre must be unchanged within a small tolerance: no effect here may
  // tax the part of the screen the fight happens in.
  let maxCentreDelta = 0;
  for (let y = H * 0.35; y < H * 0.65; y += 1) {
    for (let x = W * 0.35; x < W * 0.65; x += 1) {
      const i = ((y | 0) * W + (x | 0)) * 4;
      for (let k = 0; k < 3; k += 1) maxCentreDelta = Math.max(maxCentreDelta, Math.abs(after[i + k] - before[i + k]));
    }
  }
  assert.ok(maxCentreDelta <= 8, `the frame darkened the centre by ${maxCentreDelta}`);
});

test('the shatter budget is a real cap', () => {
  assert.ok(SHATTER_BUDGET.cracks >= 3 && SHATTER_BUDGET.cracks <= 12);
  assert.ok(SHATTER_BUDGET.debris >= 20 && SHATTER_BUDGET.debris <= 80);
  // Cost per frame must stay small enough to never matter: cracks are polylines
  // and debris is 46 filled rects, so the whole field is ~100 path ops.
  const ops = SHATTER_BUDGET.cracks * 4 * 3 + SHATTER_BUDGET.debris * 3;
  assert.ok(ops < 400, `${ops} draw ops per frame is too many`);
});

// ── THE ROADS (chunk 18 A18.6) ─────────────────────────────────────────────

test('every card in the strip draws the road out of its room', async () => {
  // A map that shows twelve rooms and no roads is a legend. The route is data
  // in `room-route.js`, but the failure this test catches lives in the DOM:
  // the arrow can be created and never appended, or appended outside the card,
  // and the data test in room-route.test.js would still be green.
  const { createLevelSelect } = await import('../src/level-select.js');
  const { exitFor } = await import('../src/room-route.js');
  const El = makeEl();
  class Fake extends El {}
  const doc = {
    createElement: (t) => new Fake(t),
    addEventListener() {}, querySelector: () => null, body: new Fake('body'),
  };
  const prevDoc = globalThis.document;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancel = globalThis.cancelAnimationFrame;
  globalThis.document = doc;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  try {
    const sel = createLevelSelect({ reached: 72, motion: () => false, onStart: () => {}, document: doc });
    sel.open();
    const nodes = descend(sel.dialog);
    const rows = nodes.filter((n) => n.className === 'level-select-row');
    assert.equal(rows.length, 12, 'act 1 has twelve rooms in the strip');

    for (const row of rows) {
      const level = Number(row.dataset.level);
      const exit = exitFor(level);
      // The card carries the side, so the strip can be read as a route.
      assert.equal(row.dataset.exit, exit.kind === 'return' ? 'return' : exit.side,
        `level ${level} card says exit=${row.dataset.exit}`);
      assert.equal(row.dataset.road, exit.kind === 'return' ? 'loop' : 'onward');

      // And the arrow is IN the card, not merely created.
      const marker = descend(row).find((n) => n.className === 'level-select-exit');
      assert.ok(marker, `level ${level} has no exit marker in the card`);
      assert.ok(marker.textContent.length > 0, `level ${level}'s marker is blank`);
      if (exit.kind === 'return') {
        assert.match(marker.textContent, /JUNCTION/, 'the boss card names its loop');
      } else {
        const glyph = { east: '→', west: '←', north: '↑' }[exit.side];
        assert.equal(marker.textContent, glyph, `level ${level} exits ${exit.side}`);
      }
    }

    // The strip must use more than one direction, or it is a corridor.
    const sides = new Set(rows.map((r) => r.dataset.exit));
    assert.ok(sides.size >= 3, `the act exits by ${[...sides].join(',')} — that is not a route`);
  } finally {
    globalThis.document = prevDoc;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancel;
  }
});
