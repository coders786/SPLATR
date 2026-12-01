/**
 * THE LEVEL SELECT — a MAP, not a list.
 *
 * WHAT IT WAS. Six tabs of twelve rows. It was legible, and it was the same
 * screen a settings menu uses: a list of things you can click. Nothing about it
 * said "this is a run through six acts", and nothing about it showed you the
 * ROOM you were about to walk into.
 *
 * WHAT IT IS NOW. Three things, in the order a player reads them:
 *
 *   1. THE ATLAS — six acts as a SPATIAL map, left to right, joined by a route.
 *      Each act is a node carrying its own room count and its own completion
 *      ring, so progress is a shape on a map rather than a number (Super Mario
 *      World's map, which is the reference this screen has always owed).
 *
 *   2. THE ROOM STRIP — the twelve rooms of the selected act, drawn as twelve
 *      actual floor plans from the same `geometryFor` the game builds from. Not
 *      thumbnails of a shared icon: each card is the room's own silhouette, so
 *      the CHUTE looks like a chute and the WIDE ROOM looks like a wide room.
 *      A locked room is drawn as its sealed outline — visible, named, and not
 *      yet yours (Cuphead's overworld; Mega Man's stage select).
 *
 *   3. THE PLATE — the selected room at 4:3 with its set, its boss mark, its
 *      beat, its lesson, and what the beat is FOR.
 *
 * ACCESSIBILITY. The strip is a real listbox: rows are buttons, arrow keys move,
 * Enter starts, and a locked room is `aria-disabled` but still focusable,
 * because "you cannot go here YET" is information. The canvases are
 * `aria-hidden`; every fact they show is also in the text.
 */

import { SCENE_ORDER, LEVELS_PER_SCENE, levelLocal, sceneFor, sceneIndex, bossFor, breakFor, sheetFor } from './level-plan.js';
import { designFor } from './level-design.js';
import { drawLevelDiagram as engineDiagram, drawRoomPlate as enginePlate } from './art/splatr-art-engine.js';
import { levelSetFor, laneFor, SCENE_KIT } from './level-geometry.js';
import { buildCourse, courseSpanOf } from './course.js';
// CHUNK 18 A18.6: the atlas is a MAP, and a map with no roads is a legend. The
// route gives every room the side it leaves by and the room it leads to, so the
// strip can draw the actual path through the act instead of twelve unconnected
// cards.
import { exitFor, entryFor, actRoute } from './room-route.js';

/**
 * The course's pieces, from the same `buildCourse()` the game builds from.
 *
 * This called `geometryFor`, the CHAMBER builder, which is the single reason
 * every card in the atlas showed a floor plan of scattered blocks and then
 * opened a parkour course: the plate and the run were coming from two different
 * level systems, and only one of them was the game.
 *
 * The seed is the level's own, so a card and the level it opens draw the same
 * route. `laneFor` and the scene's own kit are what `continuous-sectors.js`
 * passes, so a twilight card cannot show a cutter the scene cannot build.
 *
 * A failure to build is not fatal: the plate still draws its frame and label.
 */
export function diagramFor(card, seed = Math.imul((card.level | 0), 2654435761) >>> 0) {
  try {
    const local = card.local ?? 1;
    const course = buildCourse(seed, laneFor(seed, local, 'course'), local, {
      kit: SCENE_KIT[card.scene] || null,
    });
    return { pieces: course.pieces, span: courseSpanOf(course), element: course.element, nodes: course.nodes };
  } catch { return null; }
}

/** One call shape for the dialog, the tests and the evidence script. */
export function drawLevelDiagram(ctx, card, opts = {}) {
  return engineDiagram(ctx, card, { ...opts, geometry: opts.geometry ?? diagramFor(card) });
}

/**
 * Paint the selected room's PLATE: the room's set behind, its floor plan in
 * front. The painter lives in the art engine (which owns every canvas call in
 * the project); this wrapper is only the data — the geometry and the set, both
 * from the same functions the game builds the room with.
 */
export function drawRoomPlate(ctx, card, { width = 320, height = 240, time = 0, motion = true, geometry = null, set = null } = {}) {
  return enginePlate(ctx, card, {
    width, height, time, motion,
    geometry: geometry ?? diagramFor(card),
    set: set ?? card.set ?? levelSetFor(card.local),
  });
}

const SCENES = SCENE_ORDER.length;
const TOTAL = SCENES * LEVELS_PER_SCENE;

/**
 * Career progress, as the select screen needs it.
 *
 * `reached` is the furthest level the player has STOOD ON — that is what
 * `bestLevel` records, and it is the honest input: a player who reached level 7
 * and died has reached 7, not cleared 6. So:
 *
 *   unlocked  the furthest enterable room, clamped to the authored programme
 *   cleared   how many rooms are behind them, which paints the ticks
 *
 * Levels are always replayable, so `unlocked` never shrinks and the last room
 * stays open once it has been seen.
 */
export function progressFrom(reached = 1) {
  const r = Math.max(1, Math.min(TOTAL, Math.floor(Number(reached) || 1)));
  return Object.freeze({
    reached: r,
    cleared: Math.max(0, r - 1),
    unlocked: r,
    scene: sceneIndex(r),
    lap: 1 + Math.floor(sceneIndex(r) / SCENES),
    complete: r >= TOTAL,
  });
}

/**
 * The full programme, as rows. This is the data the screen renders and the
 * shape a test asserts against, so the screen cannot silently disagree with
 * `level-design.js`.
 */
export function programme(seed = 1, reached = 1) {
  const progress = progressFrom(reached);
  const rows = [];
  for (let level = 1; level <= TOTAL; level += 1) {
    const card = designFor(level, { sceneFor, levelLocal, sheetFor });
    // The encounter half of the sheet travels with the course half: a row is
    // both "which route is this" and "what is standing on it", and the atlas
    // and the director must read the same row or a card can promise a fight the
    // level does not field.
    const fight = sheetFor(level) || {};
    rows.push(Object.freeze({
      ...card,
      budget: fight.budget ?? 0,
      plateau: !!fight.plateau,
      unlocked: level <= progress.unlocked,
      cleared: level < progress.unlocked,
      current: level === progress.unlocked,
      boss: bossFor(level) || null,
      isBreak: breakFor(level).due,
      set: levelSetFor(card.local),
      // Where this room goes, and how. `route.exit.side` is the arrow the card
      // draws; `route.to` is the room the road leads to — which for a boss is
      // the act's junction, so the strip's last road loops back to its first
      // card rather than running off the end of the act.
      route: Object.freeze({
        ...exitFor(level),
        to: exitFor(level).kind === 'return'
          ? exitFor(level).returnsTo
          : level + 1,
        arrivesFrom: entryFor(level).from,
      }),
    }));
  }
  return Object.freeze({ progress, rows: Object.freeze(rows) });
}

/** The six acts, as the atlas draws them. */
export function atlas(progress) {
  return SCENE_ORDER.map((scene, i) => {
    const total = LEVELS_PER_SCENE;
    const reachedInAct = Math.max(0, Math.min(total, progress.reached - i * LEVELS_PER_SCENE));
    return Object.freeze({
      id: scene.id,
      name: scene.name,
      index: i,
      room: i * LEVELS_PER_SCENE + 1,
      reached: reachedInAct,
      total,
      cleared: Math.max(0, Math.min(total, progress.unlocked - 1 - i * LEVELS_PER_SCENE)),
      current: i === progress.scene,
      sealed: i > progress.scene,
      complete: reachedInAct >= total && progress.unlocked > (i + 1) * LEVELS_PER_SCENE - 1,
    });
  });
}

/**
 * Build the dialog. Returns `{ open, close, isOpen, destroy }`.
 *
 * `onStart(level)` is called once, with the chosen level. The caller owns what
 * starting means; this module never creates a run, which is what keeps it
 * testable without a game loop.
 */
export function createLevelSelect({
  reached = 1, onStart = () => {}, motion = () => true,
  seed = 1, document: doc = globalThis.document,
} = {}) {
  const data = programme(seed, reached);
  const acts = atlas(data.progress);
  const dialog = doc.createElement('dialog');
  dialog.className = 'level-select';
  dialog.setAttribute('aria-labelledby', 'level-select-title');

  // ── header ────────────────────────────────────────────────────────────────
  const head = doc.createElement('header');
  head.className = 'level-select-head';
  const title = doc.createElement('h2');
  title.id = 'level-select-title';
  title.textContent = 'THE ATLAS';
  const sub = doc.createElement('p');
  sub.className = 'level-select-sub';
  const world = doc.createElement('span');
  world.className = 'level-select-world';
  const count = doc.createElement('span');
  count.className = 'level-select-count';
  sub.append(world, count);
  head.append(title, sub);

  const body = doc.createElement('div');
  body.className = 'level-select-body';

  // ── 1 · THE ATLAS: six acts on a route, left to right ─────────────────────
  const rail = doc.createElement('nav');
  rail.className = 'level-select-rail level-select-atlas';
  rail.setAttribute('aria-label', 'Acts');
  const route = doc.createElement('span');
  route.className = 'level-select-route';
  route.setAttribute('aria-hidden', 'true');
  rail.append(route);
  const railButtons = acts.map((act, i) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'level-select-act';
    b.dataset.act = act.id;
    b.dataset.sealed = act.sealed ? 'true' : 'false';
    b.dataset.complete = act.complete ? 'true' : 'false';
    b.setAttribute('aria-label',
      `Act ${i + 1}, ${act.name}, ${act.reached} of ${act.total} rooms reached`);
    b.append(
      obj(doc, 'span', 'level-select-act-num', String(i + 1).padStart(2, '0')),
      obj(doc, 'span', 'level-select-act-name', act.name),
      obj(doc, 'span', 'level-select-act-pips', pips(act.reached, act.total)),
    );
    b.addEventListener('click', () => {
      // A sealed act is visible but not enterable: the atlas is a place to read
      // where the run is going, not a shortcut past it.
      if (act.sealed) return;
      actFilter = i;
      if (sceneIndex(cursor + 1) !== i) {
        const first = data.rows.findIndex((r, k) => Math.floor(k / LEVELS_PER_SCENE) === i && r.unlocked);
        cursor = first >= 0 ? first : i * LEVELS_PER_SCENE;
      }
      renderGrid();
      select(cursor + 1);
    });
    rail.append(b);
    return b;
  });

  // ── 2 · THE ROOM STRIP: twelve actual floor plans ─────────────────────────
  const strip = doc.createElement('div');
  strip.className = 'level-select-strip';
  strip.setAttribute('role', 'listbox');
  strip.setAttribute('aria-label', 'Rooms');

  const side = doc.createElement('div');
  side.className = 'level-select-side';

  // ── 3 · THE PLATE ─────────────────────────────────────────────────────────
  const preview = doc.createElement('canvas');
  preview.className = 'level-select-preview';
  preview.width = 320; preview.height = 240;
  preview.setAttribute('aria-hidden', 'true');
  const pctx = preview.getContext('2d');

  const detail = doc.createElement('div');
  detail.className = 'level-select-detail';
  detail.setAttribute('aria-live', 'polite');
  const dTitle = doc.createElement('h3');
  const dBeat = doc.createElement('p'); dBeat.className = 'level-select-beat';
  const dNote = doc.createElement('p'); dNote.className = 'level-select-note';
  const dLesson = doc.createElement('p'); dLesson.className = 'level-select-lesson';
  const dFacts = doc.createElement('dl'); dFacts.className = 'level-select-facts';
  detail.append(dTitle, dBeat, dNote, dLesson, dFacts);
  side.append(preview, detail);

  const buttons = [];
  let cursor = Math.max(0, data.progress.unlocked - 1);
  let actFilter = data.progress.scene;

  /** A small element helper, because every card is three spans deep. */
  function obj(d, tag, cls, text) {
    const e = d.createElement(tag);
    e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /** `●●●●○○○○○○○○` — the act's own completion, as text the AT puts in order. */
  function pips(done, of) {
    let s = '';
    for (let i = 0; i < of; i += 1) s += i < done ? '●' : '○';
    return s;
  }

  /** Repaint only the rooms of the selected act, and their floor plans. */
  function renderGrid() {
    // Clear the strip: `replaceChildren` where the document has it, because the
    // screenshot harness's fake element tracks children separately from
    // `textContent` and would otherwise accumulate a whole act per repaint.
    if (typeof strip.replaceChildren === 'function') strip.replaceChildren();
    else strip.textContent = '';
    buttons.length = 0;
    for (let level = 1; level <= TOTAL; level += 1) {
      if (sceneIndex(level) !== actFilter) continue;
      const row = data.rows[level - 1];
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'level-select-row';
      b.dataset.level = String(level);
      b.dataset.beat = row.beat;
      b.dataset.state = row.cleared ? 'cleared' : row.unlocked ? 'open' : 'sealed';
      if (row.boss) b.dataset.boss = row.boss;
      // ── THE ROAD OUT OF THIS ROOM ──────────────────────────────────────
      //
      // A map that shows twelve rooms and no roads is a legend, not a map.
      // Every card carries the side it leaves by, so the strip can draw the
      // path through the act — and the boss's card says RETURN, because its
      // road loops back to the first card of the act rather than running off
      // the end of the strip. That loop is the thing §5.1 actually asked for:
      // the junction is the hub you come back to.
      const exitSide = row.route?.side ?? null;
      const isReturn = row.route?.kind === 'return';
      b.dataset.exit = isReturn ? 'return' : (exitSide ?? 'none');
      b.dataset.road = isReturn ? 'loop' : 'onward';
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', level === cursor ? 'true' : 'false');
      if (row.unlocked === false) {
        b.setAttribute('aria-disabled', 'true');
        b.setAttribute('aria-label', `Room ${row.local}, sealed. Clear the room before it to open this one.`);
      } else {
        b.setAttribute('aria-label',
          `Room ${row.local}, ${row.title}. ${row.beatName}: ${row.reads}. ${row.boss ? `Boss: ${row.boss}.` : ''}`);
      }

      // The card's own floor plan, drawn from the room's real geometry. A
      // sealed room gets the SAME plan, unlit: the shape is a promise, and
      // hiding it makes the run feel shorter than it is.
      const cv = doc.createElement('canvas');
      cv.className = 'level-select-plan';
      cv.width = 132; cv.height = 78;
      cv.setAttribute('aria-hidden', 'true');
      const cctx = cv.getContext('2d');
      try { drawLevelDiagram(cctx, row, { width: 132, height: 78, time: 0, motion: false }); } catch { /* a plan that cannot be drawn is not fatal */ }

      const meta = doc.createElement('span');
      meta.className = 'level-select-meta';
      meta.append(
        obj(doc, 'span', 'level-select-num', String(row.local).padStart(2, '0')),
        obj(doc, 'span', 'level-select-name', row.unlocked ? row.title : '— SEALED —'),
        obj(doc, 'span', 'level-select-tag',
          !row.unlocked ? 'SEALED'
            : row.boss ? (row.boss === 'warden' ? 'WARDEN' : 'BOSS')
              : row.isBreak ? 'BREAK'
                : (row.element || 'COURSE').toUpperCase()),
        // The exit arrow. Text, not a glyph alone: it is the one fact on the
        // card a sighted player and a screen reader must agree on, and it is
        // also what makes the strip read left-to-right as a route.
        obj(doc, 'span', 'level-select-exit',
          isReturn ? '↩ JUNCTION' : exitSide === 'east' ? '→' : exitSide === 'west' ? '←' : exitSide === 'north' ? '↑' : ''),
      );
      if (isReturn) meta.querySelector('.level-select-exit')?.setAttribute('title', 'returns to the act junction');
      b.append(cv, meta);

      b.addEventListener('click', () => {
        cursor = level - 1;
        select(level);
        if (row.unlocked) start(level);
        else renderGrid();
      });
      b.addEventListener('focus', () => { cursor = level - 1; select(level); });
      strip.append(b);
      buttons.push(b);
    }
    highlightAct();
  }

  function highlightAct() {
    railButtons.forEach((b, i) => {
      const on = i === sceneIndex(cursor + 1);
      b.setAttribute('aria-current', on ? 'act' : 'false');
      b.dataset.current = on ? 'true' : 'false';
    });
  }

  /** Paint the plate and the text card for a level. */
  function select(level) {
    const row = data.rows[level - 1];
    dTitle.textContent = row.unlocked ? row.title : 'SEALED';
    // ── THE DETAIL PANEL DESCRIBES A COURSE ─────────────────────────────
    //
    // It used to read `beatName` and `reads` ("ARENA · a boss is a room with no
    // exit") — the chamber's five-beat intent. There is no beat and there is no
    // room. What a player needs before entering is the shape of the route they
    // are about to run and which verb it is teaching.
    dBeat.textContent = row.unlocked
      ? `${row.climb} HOP CLIMB · ${row.run} HOPS LONG`
      : 'Clear the course before it to open this one.';
    dNote.textContent = row.unlocked ? row.note : '';
    dLesson.textContent = row.unlocked ? `LESSON — ${row.lesson}` : '';
    dFacts.textContent = '';
    if (row.unlocked) {
      const geo = diagramFor(row);
      const facts = [
        ['ACT', `${sceneIndex(level) + 1} / ${SCENES} — ${row.world}`],
        ['COURSE', `${row.local} / ${LEVELS_PER_SCENE}`],
        ['ELEMENT', (row.element || '—').toUpperCase()],
        ['VOCABULARY', row.vocabulary.map((v) => v.toUpperCase()).join(' · ')],
        ['ROUTE', `${row.climb} hops up · ${row.run} hops long`],
        ['LANDINGS', geo ? `${geo.pieces.length} pieces` : 'none'],
        ['BOSS', row.boss ? row.boss.toUpperCase() : 'none'],
      ];
      for (const [k, v] of facts) {
        const dt = doc.createElement('dt'); dt.textContent = k;
        const dd = doc.createElement('dd'); dd.textContent = v;
        dFacts.append(dt, dd);
      }
    }
    world.textContent = row.world;
    count.textContent = `${data.progress.unlocked} / ${TOTAL} OPEN`;
    drawRoomPlate(pctx, row, { width: 320, height: 240, time: 0, motion: false });
  }

  function start(level) {
    if (data.rows[level - 1].unlocked === false) return;
    close();
    onStart(level);
  }

  // ── keyboard: arrows move, Enter starts ───────────────────────────────────
  strip.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    const next = Math.max(0, Math.min(TOTAL - 1, cursor + step));
    if (sceneIndex(next + 1) !== actFilter) {
      // Moving past the edge of an act follows it, unless the act is sealed.
      if (next + 1 > data.progress.unlocked) return;
      actFilter = sceneIndex(next + 1);
    }
    cursor = next;
    renderGrid();
    select(cursor + 1);
    buttons.find((b) => Number(b.dataset.level) === cursor + 1)?.focus({ preventScroll: true });
    e.preventDefault();
  });
  strip.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    start(cursor + 1);
  });

  const footer = doc.createElement('footer');
  footer.className = 'level-select-foot';
  const go = doc.createElement('button');
  go.type = 'button';
  go.className = 'level-select-go';
  go.textContent = 'ENTER ROOM';
  go.addEventListener('click', () => start(cursor + 1));
  const hint = doc.createElement('p');
  hint.className = 'level-select-hint';
  hint.textContent = 'Arrow keys to move · Enter to enter · Esc to step back';
  footer.append(go, hint);

  body.append(rail, strip);
  dialog.append(head, body, side, footer);

  let alive = true;
  let raf = 0;
  let t0 = 0;
  function tick(now) {
    if (!alive || !dialog.open) return;
    if (!t0) t0 = now;
    if (motion()) {
      drawRoomPlate(pctx, data.rows[cursor], { width: 320, height: 240, time: now - t0, motion: true });
    }
    raf = requestAnimationFrame(tick);
  }

  function open() {
    renderGrid();
    select(cursor + 1);
    if (!dialog.open) {
      dialog.showModal?.();
      dialog.open = true;
    }
    buttons[0]?.focus({ preventScroll: true });
    raf = requestAnimationFrame(tick);
  }
  function close() {
    if (rafless()) return;
    cancelAnimationFrame(raf);
    t0 = 0;
    if (dialog.open) { dialog.close?.(); dialog.open = false; }
  }
  const rafless = () => !dialog.open;
  function isOpen() { return !!dialog.open; }
  function destroy() { alive = false; close(); dialog.remove?.(); }

  return { dialog, open, close, isOpen, destroy, data, acts, select, start, strip, rail };
}
