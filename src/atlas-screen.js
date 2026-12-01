/**
 * THE ATLAS SCREEN (§15 U1-U9) — 6 acts x 4x3 grid x detail panel.
 *
 * ── THIS REPLACES A SCREEN THAT WAS DELETED ────────────────────────────────
 *
 * `main.js` used to list a level select and does not any more ("There is no
 * atlas and there are no levels" — l.1778, from an earlier pass that removed the
 * whole ladder UI). The stars this screen renders were added by `progression.js`
 * and had nowhere to be shown. This is that surface, rebuilt from the spec
 * rather than restored from git, because the old one assumed a 72-level
 * programme the game no longer pretends to be.
 *
 * ── WHAT IS AND IS NOT HERE ────────────────────────────────────────────────
 *
 * All the RULES live in `atlas.js` and are tested in Node. This file is DOM:
 * it lays out cards, moves focus, opens the sheet, reads the hash. Keeping it
 * dumb means the parts that can be wrong can also be tested.
 *
 * ── THE ACCESSIBILITY CONTRACT (§15 U3/U4) ─────────────────────────────────
 *
 *   - the grid is ONE tab stop (roving tabindex); arrows move inside it
 *   - [ and ] change act; Enter plays; Esc closes the sheet / leaves
 *   - never trap focus; every state is visible without colour
 *   - hover only previews, and only under `(hover:hover)`
 *   - no gesture is the only path to anything
 */
import {
  ACTS, COURSES_PER_ACT, STATES, BEAT_LABELS,
  catalogue, cardState, cardLabel, actRollup, clearedSlotsIn,
  continueTarget, actUnlocked, actScene, routeId, parseRouteId, sectorOf, slotOf,
  requirementFor, isSlotUnlocked,
} from './atlas.js';
import { courseId } from './atlas.js';

const STAR_ON = '★';
const STAR_OFF = '☆';

const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};

/** ★★☆ for a star count, so state is never carried by colour alone. */
const starPips = (n, max = 3) => STAR_ON.repeat(Math.max(0, n)) + STAR_OFF.repeat(Math.max(0, max - n));

/**
 * Build the Atlas.
 *
 * @param {object} opts
 * @param {() => object} opts.progress     the live progression document
 * @param {(sector: number) => void} opts.onPlay   launch a course
 * @param {() => boolean} [opts.motion]    reduced-motion gate
 * @param {(route: string) => void} [opts.onRoute]  hash sync
 */
export function createAtlas({
  progress = () => ({ courses: {} }),
  onPlay = () => {},
  motion = () => true,
  onRoute = null,
} = {}) {
  const doc = catalogue();
  const root = el('div', 'atlas');
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Atlas');

  let act = 1;
  let selected = 1;        // sector
  let focusIndex = 0;      // index within the current act's grid
  let lastTrigger = null;

  // ── CONSISTENT DERIVED STATE ────────────────────────────────────────────
  //
  // Everything below is recomputed from ONE place so a card, the header and the
  // sheet can never disagree about what is open.
  const snapshot = () => {
    const p = progress() ?? { courses: {} };
    const rollup = actRollup(p);
    const slots = clearedSlotsIn(p, act);
    const stars = rollup[act - 1].stars;
    return { p, rollup, slots, stars, total: rollup.reduce((t, r) => t + r.stars, 0) };
  };

  // ── HEADER ──────────────────────────────────────────────────────────────
  const header = el('header', 'atlas-header');
  const stepper = el('div', 'atlas-stepper');
  stepper.setAttribute('role', 'tablist');
  stepper.setAttribute('aria-label', 'Acts');

  const starTotal = el('p', 'atlas-total');
  starTotal.setAttribute('aria-live', 'polite');

  const continueBtn = el('button', 'atlas-continue');

  header.append(stepper, starTotal, continueBtn);

  // ── GRID ────────────────────────────────────────────────────────────────
  const gridWrap = el('div', 'atlas-grid-wrap');
  const grid = el('div', 'atlas-grid');
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', 'Courses');
  gridWrap.append(grid);

  // ── DETAIL SHEET ────────────────────────────────────────────────────────
  const sheet = el('aside', 'atlas-sheet');
  sheet.setAttribute('aria-label', 'Course detail');

  const scroller = el('div', 'atlas-scroll');
  scroller.append(gridWrap);
  root.append(header, scroller, sheet);

  // ── ACT STEPPER (U6) ────────────────────────────────────────────────────
  function buildStepper() {
    const { rollup } = snapshot();
    stepper.replaceChildren();
    for (let a = 1; a <= ACTS; a += 1) {
      const open = actUnlocked(progress(), a);
      const btn = el('button', 'atlas-act');
      btn.type = 'button';
      btn.dataset.act = String(a);
      btn.dataset.open = String(open);
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(a === act));
      btn.tabIndex = a === act ? 0 : -1;
      const scene = actScene(a);
      btn.setAttribute('aria-label', open
        ? `Act ${a}, ${rollup[a - 1].stars} of 36 stars`
        : `Act ${a}, sealed, requires ${14} stars in act ${a - 1}`);
      btn.append(
        el('b', '', String(a)),
        el('small', '', open ? `${rollup[a - 1].stars}/36${STAR_ON}` : 'SEALED'),
        el('span', 'atlas-act-name', scene.name),
      );
      if (!open) btn.append(el('span', 'atlas-seal', '⌾'));
      btn.onclick = () => { if (open) goAct(a); else announce(`Act ${a} is sealed — requires 14 stars in act ${a - 1}`); };
      stepper.append(btn);
    }
  }

  // A polite live region for the "why is this sealed" toast and sheet changes.
  const live = el('p', 'atlas-live');
  live.setAttribute('aria-live', 'polite');
  live.setAttribute('role', 'status');
  root.append(live);
  function announce(text) { live.textContent = text; }

  // ── GRID (U4) ───────────────────────────────────────────────────────────
  function buildGrid() {
    const snap = snapshot();
    const courses = doc.acts[act - 1].courses;
    grid.replaceChildren();
    grid.setAttribute('aria-rowcount', String(Math.ceil(courses.length / 4)));

    courses.forEach((row, i) => {
      const card = cardState(row, snap.p.courses[row.id], snap.slots, snap.stars, selected);
      const cell = el('button', 'atlas-card');
      cell.type = 'button';
      cell.dataset.sector = String(row.sector);
      cell.dataset.state = card.state;
      cell.dataset.current = String(card.isCurrent);
      cell.dataset.beat = row.beat ?? '';
      // Roving tabindex: exactly one card is tabbable, the rest are reachable
      // with arrows. U3 calls for ONE tab stop for the whole grid.
      cell.tabIndex = i === focusIndex ? 0 : -1;
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', cardLabel(row, card));
      cell.setAttribute('aria-selected', String(row.sector === selected));
      if (card.state === STATES.LOCKED) cell.setAttribute('aria-disabled', 'true');

      // Top line: the route id. It is how the player says which course they mean.
      const top = el('span', 'atlas-card-id', row.route);

      // State glyph + word. Never colour alone (U4).
      const glyph = {
        [STATES.LOCKED]: '⌾ SEALED',
        [STATES.MASTERED]: '✓ MASTERED',
        [STATES.CLEARED]: '✓ CLEARED',
        [STATES.NEW]: '● NEW',
        [STATES.OPEN]: '○ OPEN',
      }[card.state] ?? '○ OPEN';
      const tag = el('span', 'atlas-card-state', glyph);

      const name = el('span', 'atlas-card-name', row.name);
      const stars = el('span', 'atlas-card-stars', starPips(card.stars));
      stars.setAttribute('aria-hidden', 'true');

      cell.append(top, tag, name, stars);
      if (row.beat) {
        const beat = el('span', 'atlas-card-beat', BEAT_LABELS[row.slot]);
        cell.append(beat);
      }
      if (card.isCurrent) {
        const chev = el('span', 'atlas-card-current', '▶');
        chev.setAttribute('aria-hidden', 'true');
        cell.append(chev);
      }
      // Route pips (PR6): two forks per course.
      if (card.state !== STATES.LOCKED) {
        const routes = el('span', 'atlas-card-routes');
        for (let r = 0; r < 2; r += 1) {
          const pip = el('i', '', '');
          pip.dataset.found = String(r < card.routes);
          routes.append(pip);
        }
        routes.setAttribute('aria-hidden', 'true');
        cell.append(routes);
      }

      cell.onclick = () => { select(row.sector, i, false); };
      // U3: a SECOND tap on the selected card launches.
      cell.ondblclick = () => { if (selected === row.sector) launch(row); };
      grid.append(cell);
    });
    grid.setAttribute('aria-colcount', '4');
  }

  // ── DETAIL SHEET (U5) ───────────────────────────────────────────────────
  function buildSheet() {
    const snap = snapshot();
    const row = doc.rows[selected - 1];
    const card = cardState(row, snap.p.courses[row.id], snap.slots, snap.stars, selected);
    sheet.replaceChildren();
    sheet.dataset.state = card.state;

    const head = el('div', 'atlas-sheet-head');
    head.append(
      el('small', 'atlas-sheet-route', `COURSE ${row.route} · ACT ${row.act} · SLOT ${row.slot}`),
      el('h2', 'atlas-sheet-name', row.name),
      el('p', 'atlas-sheet-summary', row.summary ?? ''),

      // ③ objective type + vocabulary chips. A chip is the Codex link (§15 U5),
      // wired when the Codex exists; until then it is labelled but inert so it
      // does not lie about being clickable.
      el('p', 'atlas-sheet-objective', `${row.sceneName} · ${row.elementName} · ${row.role}`),
    );

    const chips = el('div', 'atlas-chips');
    for (const v of row.vocabulary) {
      const chip = el('span', 'atlas-chip', v);
      chip.dataset.vocab = v;
      chips.append(chip);
    }
    head.append(chips);

    // ④ stars block: CLEAR / PAR / MARK. PAR and MARK are honestly "???" until
    // the H9 bots exist (P4 e) — U5 says MARK is "???" until first clear, and
    // PAR is null until there are bots to measure a median with.
    const starsBlock = el('dl', 'atlas-sheet-stars');
    const addRow = (label, value, id) => {
      const wrap = el('div', 'atlas-datum');
      const dt = el('dt', '', label);
      const dd = el('dd', '', value);
      if (id) dd.id = id;
      wrap.append(dt, dd);
      starsBlock.append(wrap);
    };
    addRow('CLEAR', card.stars >= 1 ? 'CLEARED' : '—');
    // ── PAR: MEASURED, OR HONESTLY ABSENT ────────────────────────────────
    //
    // `row.par` comes from `tools/par.mjs`, which runs the expert bot 20 times
    // and refuses to publish a number it cannot stand behind. A course with no
    // par is not "???" forever — it says WHY, because "???" reads as a mystery
    // the player can solve and a refused measurement is a fact about the design.
    addRow('PAR', row.par ? `${row.par.value} ${row.par.metric}` : 'unmeasured');
    addRow('MARK', card.state === STATES.MASTERED ? 'TAKEN' : '???');
    if (!row.par) {
      const note = el('p', 'atlas-par-note',
        `No measured par yet — the expert bot could not settle this course. `
        + `Clear it and the star still counts; PAR is what is missing.`);
      head.append(note);
    }

    // ⑤ bests: time / slashes / charges / routes found.
    const rec = snap.p.courses[row.id];
    const bests = el('dl', 'atlas-sheet-bests');
    const addBest = (label, value) => {
      const wrap = el('div', 'atlas-datum');
      wrap.append(el('dt', '', label), el('dd', '', value));
      bests.append(wrap);
    };
    addBest('TIME', rec?.clearTicks != null ? `${rec.clearTicks} tk` : '—');
    addBest('SLASHES', rec?.slashes != null ? String(rec.slashes) : '—');
    addBest('CHARGES', rec?.charges != null ? String(rec.charges) : '—');
    addBest('ROUTES', `${card.routes} / 2`);
    head.append(starsBlock, bests);

    // ⑥ PLAY, or the lock requirement with a progress bar (U5).
    if (card.state === STATES.LOCKED) {
      const lock = el('div', 'atlas-lock');
      lock.append(
        el('p', 'atlas-lock-req', card.requirement ?? 'Sealed'),
        el('p', 'atlas-lock-why', `Cleared in act ${row.act}: ${snap.slots.length} of 12`),
      );
      const bar = el('span', 'atlas-bar');
      const fill = el('i', '');
      fill.style.width = `${Math.round((snap.slots.length / 12) * 100)}%`;
      bar.append(fill);
      lock.append(bar);
      sheet.append(head, lock);
    } else {
      const play = el('button', 'choice primary atlas-play');
      play.append(el('span', '', 'PLAY'), el('kbd', '', '↵'));
      play.setAttribute('aria-label', `Play course ${row.route}`);
      play.onclick = () => launch(row);
      sheet.append(head, play);
    }
  }

  // ── ACTIONS ─────────────────────────────────────────────────────────────

  function launch(row) {
    const snap = snapshot();
    const card = cardState(row, snap.p.courses[row.id], snap.slots, snap.stars, selected);
    if (card.state === STATES.LOCKED) {
      announce(`Course ${row.route} is sealed — ${card.requirement}`);
      return;
    }
    if (typeof onRoute === 'function') onRoute(`#/play/${row.route}`);
    onPlay(row.sector);
  }

  function select(sector, index, moveFocus = true) {
    selected = sector;
    if (index != null) focusIndex = index;
    buildGrid();
    buildSheet();
    if (moveFocus) {
      const card = grid.querySelector(`[data-sector="${sector}"]`);
      card?.focus();
    }
  }

  function goAct(next) {
    if (next < 1 || next > ACTS) return;
    if (!actUnlocked(progress(), next)) {
      announce(`Act ${next} is sealed — requires 14 stars in act ${next - 1}`);
      return;
    }
    act = next;
    // Focus goes to the FIRST card, or the CURRENT one if the act has one (U6).
    const t = continueTarget(progress());
    focusIndex = t.act === act ? Math.max(0, t.slot - 1) : 0;
    selected = sectorOf(act, focusIndex + 1);
    buildStepper();
    buildGrid();
    buildSheet();
    if (typeof onRoute === 'function') onRoute(`#/atlas/${act}`);
    grid.querySelector(`[data-sector="${selected}"]`)?.focus();
  }

  // ── KEYBOARD (U3) ───────────────────────────────────────────────────────
  //
  // One tab stop, arrows inside. This is the whole contract; everything else is
  // a bonus that must not be required.
  grid.addEventListener('keydown', (e) => {
    const courses = doc.acts[act - 1].courses;
    const cols = 4;
    let next = null;
    if (e.key === 'ArrowRight') next = focusIndex + 1;
    else if (e.key === 'ArrowLeft') next = focusIndex - 1;
    else if (e.key === 'ArrowDown') next = focusIndex + cols;
    else if (e.key === 'ArrowUp') next = focusIndex - cols;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = courses.length - 1;
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      // Enter plays the SELECTED course (U3), even if focus has just arrived.
      if (selected === courses[focusIndex].sector) launch(courses[focusIndex]);
      else select(courses[focusIndex].sector, focusIndex);
      return;
    } else if (e.key === '[' || e.key === 'PageUp') {
      e.preventDefault(); goAct(act - 1); return;
    } else if (e.key === ']' || e.key === 'PageDown') {
      e.preventDefault(); goAct(act + 1); return;
    } else if (e.key === 'Escape') {
      close(); return;
    }
    if (next == null) return;
    e.preventDefault();
    // Moving focus also SELECTS: on touch there is no hover, and U3 says click
    // or tap selects. Keeping focus and selection together means the sheet never
    // describes a card the player is not on.
    const clamped = Math.max(0, Math.min(courses.length - 1, next));
    select(courses[clamped].sector, clamped);
  });

  // ── ROUTES (U7) ─────────────────────────────────────────────────────────
  //
  // The atlas owns `#/atlas` and `#/atlas/N`. It does NOT own `#/play/...`;
  // entering play is a pushState the caller performs, so Back returns here with
  // the same act and selection (U7).
  function syncFromHash() {
    const h = String(globalThis.location?.hash ?? '');
    const m = /^#\/atlas(?:\/(\d+))?$/.exec(h);
    if (!m) return false;
    const want = Number(m[1] ?? 1);
    if (want >= 1 && want <= ACTS && actUnlocked(progress(), want)) {
      act = want;
      const t = continueTarget(progress());
      focusIndex = t.act === act ? Math.max(0, t.slot - 1) : 0;
      selected = sectorOf(act, focusIndex + 1);
    }
    return true;
  }

  // ── PUBLIC ──────────────────────────────────────────────────────────────
  function open(trigger = null) {
    lastTrigger = trigger;
    // U7: a DEEP LINK outranks the continue target. `open()` used to call
    // `syncFromHash()` and then immediately overwrite `act` with the continue
    // target, so `#/atlas/3` opened act 1 and — worse — then rewrote the
    // address to match, destroying the link the player arrived on.
    const fromHash = syncFromHash();
    if (fromHash) {
      // syncFromHash has already set act/selected from the URL.
      focusIndex = Math.max(0, slotOf(selected) - 1);
    } else {
      // U1: otherwise the atlas opens on the CONTINUE target, selected and ready,
      // so load -> playing is two inputs.
      const t = continueTarget(progress());
      act = actUnlocked(progress(), t.act) ? t.act : 1;
      focusIndex = Math.max(0, t.slot - 1);
      selected = t.sector;
    }
    rebuild();
    root.dataset.open = 'true';
    // The grid is the entry point; the card that should be focused is the one
    // the player is about to play.
    grid.querySelector(`[data-sector="${selected}"]`)?.focus?.();
    if (typeof onRoute === 'function') onRoute(`#/atlas/${act}`);
    return root;
  }

  function close() {
    root.dataset.open = 'false';
    if (lastTrigger?.focus) lastTrigger.focus();
  }

  function rebuild() {
    buildStepper();
    buildGrid();
    buildSheet();
    const snap = snapshot();
    starTotal.textContent = `${snap.total} / 216 ${STAR_ON}`;
    const t = continueTarget(progress());
    const tRow = doc.rows[t.sector - 1];
    continueBtn.replaceChildren(
      el('small', '', 'CONTINUE'),
      el('b', '', `${tRow.route} · ${tRow.name}`),
    );
    continueBtn.onclick = () => launch(tRow);
    // The card in the header is the one the header button points at too.
    if (t.sector !== selected) {
      const card = grid.querySelector(`[data-sector="${t.sector}"]`);
      card?.classList.add('is-continue');
    }
  }

  /** Re-read progress (a run just finished) without losing the selection. */
  function refresh() { rebuild(); }

  return {
    root,
    open,
    close,
    refresh,
    rebuild,
    // Exposed for tests and for main.js to deep-link into a course.
    get act() { return act; },
    get selected() { return selected; },
    select: (sector) => select(sector, doc.acts[act - 1].courses.findIndex((c) => c.sector === sector), false),
    goAct,
    syncFromHash,
    dispose() { root.remove(); },
  };
}
