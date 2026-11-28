/**
 * THE LEVEL SELECT — SIX ACTS, TWELVE ROOMS EACH, DRAWN AS A PROGRAMME.
 *
 * Why this exists. The run has always been a ladder of numbered levels, and a
 * number is not a place. The player could tell you they were "on 27"; they could
 * not tell you they were about to walk into the Chute, or that the next room was
 * a breathing one. `level-design.js` wrote that programme down. This screen is
 * where a person reads it.
 *
 * WHAT IT BORROWS, AND FROM WHAT
 *
 *   · Mega Man's stage select: one glance tells you WHICH level, WHAT it is
 *     called, and WHAT is in it. The choice is legible before it is made.
 *   · Super Mario World's map: progress is spatial, not a bar. You can see how
 *     far you have come and what is still dark.
 *   · Cuphead's overworld: a level you have not unlocked is VISIBLE and named.
 *     Hiding it makes the run feel shorter than it is; showing it makes it
 *     feel like a place you are working through.
 *
 * WHAT IT DELIBERATELY DOES NOT DO
 *
 * It is a SELECT, not a map you walk around. Free-roaming overworlds are lovely
 * and cost more than they return in a game whose entire verb is one button. The
 * player comes here to read one card and press one row.
 *
 * ACCESSIBILITY
 *
 * The grid is real DOM: rows are buttons, the selected row is `aria-current`,
 * arrow keys move the cursor, Enter/Space start. A locked row is `aria-disabled`
 * and still focusable, because "you cannot go here YET" is information a screen
 * reader should be able to reach. The preview canvas is `aria-hidden` — the
 * same facts are in the text.
 */

import { SCENE_ORDER, LEVELS_PER_SCENE, levelLocal, sceneFor, sceneIndex, bossFor, breakFor, sheetFor } from './level-plan.js';
import { designFor, BEATS } from './level-design.js';
import { drawLevelDiagram as engineDiagram } from './art/splatr-art-engine.js';
import { geometryFor } from './level-geometry.js';

/**
 * The room's pieces, from the same `geometryFor()` the game builds from.
 * The art engine is dependency-free and cannot import this, so the geometry is
 * resolved here and passed in. A failure to build is not fatal: the diagram
 * still draws its frame, beat tag and boss ring.
 */
export function diagramFor(card, seed = Math.imul((card.level | 0), 2654435761) >>> 0) {
  try { return geometryFor(seed, card.scene, card.local); } catch { return null; }
}

/** One call shape for the dialog, the tests and the evidence script. */
export function drawLevelDiagram(ctx, card, opts = {}) {
  return engineDiagram(ctx, card, { ...opts, geometry: opts.geometry ?? diagramFor(card) });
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
    rows.push(Object.freeze({
      ...card,
      unlocked: level <= progress.unlocked,
      cleared: level < progress.unlocked,
      current: level === progress.unlocked,
      boss: bossFor(level) || null,
      isBreak: breakFor(level).due,
    }));
  }
  return Object.freeze({ progress, rows: Object.freeze(rows) });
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
  const dialog = doc.createElement('dialog');
  dialog.className = 'level-select';
  dialog.setAttribute('aria-labelledby', 'level-select-title');

  const head = doc.createElement('header');
  head.className = 'level-select-head';
  const title = doc.createElement('h2');
  title.id = 'level-select-title';
  title.textContent = 'THE PROGRAMME';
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

  // ── the world rail: six acts, showing which one you are in ──────────────
  const rail = doc.createElement('nav');
  rail.className = 'level-select-rail';
  rail.setAttribute('aria-label', 'Acts');
  const railButtons = SCENE_ORDER.map((scene, i) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'level-select-act';
    b.dataset.act = scene.id;
    b.textContent = scene.name;
    b.setAttribute('aria-label', `Act ${i + 1}, ${scene.name}`);
    rail.append(b);
    return b;
  });

  // ── the programme grid ──────────────────────────────────────────────────
  const grid = doc.createElement('div');
  grid.className = 'level-select-grid';
  grid.setAttribute('role', 'listbox');
  grid.setAttribute('aria-label', 'Levels');

  const preview = doc.createElement('canvas');
  preview.className = 'level-select-preview';
  preview.width = 240; preview.height = 140;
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

  const side = doc.createElement('div');
  side.className = 'level-select-side';
  side.append(preview, detail);

  const buttons = [];
  let cursor = Math.max(0, data.progress.unlocked - 1);
  let actFilter = data.progress.scene;

  /** Repaint only the rows of the selected act. */
  function renderGrid() {
    grid.textContent = '';
    buttons.length = 0;
    for (let level = 1; level <= TOTAL; level += 1) {
      if (sceneIndex(level) !== actFilter) continue;
      const row = data.rows[level - 1];
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'level-select-row';
      b.dataset.level = String(level);
      b.dataset.beat = row.beat;
      if (row.cleared) b.dataset.cleared = 'true';
      if (row.unlocked === false) b.setAttribute('aria-disabled', 'true');
      if (row.boss) b.dataset.boss = row.boss;
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', level === cursor ? 'true' : 'false');

      const num = doc.createElement('span');
      num.className = 'level-select-num';
      num.textContent = String(row.local).padStart(2, '0');
      const name = doc.createElement('span');
      name.className = 'level-select-name';
      name.textContent = row.unlocked ? row.title : '— SEALED —';
      const tag = doc.createElement('span');
      tag.className = 'level-select-tag';
      tag.textContent = !row.unlocked ? 'LOCKED'
        : row.boss ? (row.boss === 'warden' ? 'WARDEN' : 'BOSS')
          : row.isBreak ? 'BREAK'
            : row.plateau ? 'PLATEAU'
              : BEATS[row.beat].id;

      b.append(num, name, tag);
      b.addEventListener('click', () => {
        cursor = level - 1;
        select(level);
        if (row.unlocked) start(level);
        else renderGrid();
      });
      b.addEventListener('focus', () => { cursor = level - 1; select(level); });
      grid.append(b);
      buttons.push(b);
    }
    highlightAct();
  }

  function highlightAct() {
    railButtons.forEach((b, i) => {
      b.setAttribute('aria-current', i === sceneIndex(cursor + 1) ? 'act' : 'false');
      b.dataset.done = i < data.progress.scene ? 'true' : 'false';
      b.dataset.locked = i > data.progress.scene ? 'true' : 'false';
    });
  }

  /** Paint the side card for a level. */
  function select(level) {
    const row = data.rows[level - 1];
    dTitle.textContent = row.unlocked ? row.title : 'SEALED';
    dBeat.textContent = row.unlocked
      ? `${row.beatName.toUpperCase()} · ${row.reads}`
      : 'Clear the level before it to open this room.';
    dNote.textContent = row.unlocked ? row.note : '';
    dLesson.textContent = row.unlocked ? `LESSON — ${row.lesson}` : '';
    dFacts.textContent = '';
    if (row.unlocked) {
      const facts = [
        ['ACT', `${sceneIndex(level) + 1} / ${SCENES} — ${row.world}`],
        ['THREAT BUDGET', String(row.budget)],
        ['FURNITURE', row.kit],
        ['MOTIF', row.motif],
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
    drawLevelDiagram(pctx, row, { width: 240, height: 140, time: 0, motion: false });
  }

  function start(level) {
    if (data.rows[level - 1].unlocked === false) return;
    close();
    onStart(level);
  }

  // ── keyboard: arrows move, Enter starts ─────────────────────────────────
  grid.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    // Left/Right is local, Up/Down crosses the beat list; both walk the same
    // order so a player cannot get lost in two different navigations.
    const next = Math.max(0, Math.min(TOTAL - 1, cursor + step));
    if (sceneIndex(next + 1) !== actFilter) {
      // Moving past the edge of an act follows it, unless the act is sealed.
      if (next + 1 > data.progress.unlocked) return;
      actFilter = sceneIndex(next + 1);
      cursor = next;
      renderGrid();
    } else {
      cursor = next;
      renderGrid();
    }
    select(cursor + 1);
    buttons.find((b) => Number(b.dataset.level) === cursor + 1)?.focus({ preventScroll: true });
    e.preventDefault();
  });
  grid.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    start(cursor + 1);
  });

  railButtons.forEach((b, i) => {
    b.addEventListener('click', () => {
      // A sealed act is visible but not enterable: the rail is a place to read
      // where the run is going, not a shortcut past it.
      if (i > data.progress.scene) return;
      actFilter = i;
      if (sceneIndex(cursor + 1) !== i) {
        cursor = Math.min(TOTAL - 1, i * LEVELS_PER_SCENE + data.rows.slice(i * LEVELS_PER_SCENE, (i + 1) * LEVELS_PER_SCENE)
          .findIndex((r) => r.unlocked) + i * LEVELS_PER_SCENE);
      }
      renderGrid();
      select(cursor + 1);
    });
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

  body.append(rail, grid);
  dialog.append(head, body, side, footer);

  let alive = true;
  let raf = 0;
  let t0 = 0;
  function tick(now) {
    if (!alive || !dialog.open) return;
    if (!t0) t0 = now;
    if (motion()) {
      drawLevelDiagram(pctx, data.rows[cursor], { width: 240, height: 140, time: now - t0, motion: true });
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

  return { dialog, open, close, isOpen, destroy, data, select, start };
}
