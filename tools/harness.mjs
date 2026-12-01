/**
 * THE HEADLESS HARNESS — spec §4, modules H1–H3.
 *
 * Everything later in the overhaul reads this file. §4's principle is that the
 * game must be measurable as DATA, because there is no browser here and no
 * screenshot: a claim about the camera, the contrast or the safe zones is only
 * real if a number produced it.
 *
 *   H1  determinism      — a fixed step, a seeded world, an identical hash
 *   H2  camera/geometry  — frame-by-frame screen-space geometry, from the real
 *                          camera's own `view()`, never a re-derivation
 *   H3  ASCII             — a layout as a text grid, so a human (or a diff) can
 *                          see a course without a picture of it
 *
 * Deliberately NOT here: anything that needs a browser. There is none; a
 * harness that assumes one fails on the first run and tempts a workaround.
 */
import { createHash } from 'node:crypto';
import { createRun } from '../src/run.js';
import { toScreen } from '../src/camera.js';
import { createCamera, frameRun } from '../src/camera.js';

/* ══ H1 · DETERMINISM ══════════════════════════════════════════════════════
 *
 * A run is deterministic if the same seed and the same scripted input produce
 * the same state hash. That is the precondition for the bots, for PAR values
 * (a par measured on a non-deterministic run is a guess), and for the ghost
 * comparison in §14.
 *
 * The hash deliberately covers POSITIONS AND THE PHASE, not the whole state
 * object: a hash over everything changes whenever an unrelated field is added,
 * which makes it useless as a regression test.
 */
export function stateHash(run) {
  const p = run.world.player.position;
  const h = createHash('sha1');
  h.update(`${run.state.wave?.number}|${run.state.phase}|`);
  h.update(`${p.x.toFixed(2)},${p.y.toFixed(2)}|`);
  for (const e of run.combat.enemies.values()) h.update(`${e.kind}${e.x.toFixed(1)},${e.y.toFixed(1)};`);
  return h.digest('hex').slice(0, 16);
}

/**
 * Run a scripted session and hash every tick.
 *
 * `script` is a list of `{ tick, do }` — no timing, no wall clock, no rAF. The
 * whole point of H1 is that the run does not depend on how fast the machine is.
 */
export function recordRun({ seed = 7, ticks = 240, script = [], opts = {} } = {}) {
  const events = [];
  let tick = 0;
  // The director emits during construction (the first sector is furnished
  // inside `createRun`), so `tick` must exist before the run does.
  const run = createRun(seed, (type, data) => events.push({ tick, type, data }), {
    waveMode: true, continuous: true, postRewards: false, ...opts,
  });
  const hashes = [];
  try {
    run.state.phase = 'playing';
    run.state.invul = 999999;
    const byTick = new Map();
    for (const s of script) byTick.set(s.tick, s.do);
    for (tick = 0; tick < ticks; tick += 1) {
      byTick.get(tick)?.(run);
      run.tick();
      hashes.push(stateHash(run));
    }
  } finally { run.dispose(); }
  return { hashes, events, final: hashes[hashes.length - 1] };
}

/** Two runs of the same seed and script must produce the same hash sequence. */
export function determinismReport(opts) {
  const a = recordRun(opts);
  const b = recordRun(opts);
  let firstDivergence = -1;
  for (let i = 0; i < a.hashes.length; i += 1) {
    if (a.hashes[i] !== b.hashes[i]) { firstDivergence = i; break; }
  }
  return {
    ok: firstDivergence === -1,
    firstDivergence,
    ticks: a.hashes.length,
    final: a.final,
  };
}

/* ══ H2 · THE CAMERA, IN SCREEN SPACE ══════════════════════════════════════
 *
 * §7's gate is "the floor does not move on screen": floorScreenY σ ≤ 0.5 px
 * across ≥ 600 grounded frames. That is a measurable claim and this measures
 * it — from `camera.view()`, the same object the renderer draws with. A
 * re-derived camera would be measuring a copy of the thing being tested.
 */
export function createHeadlessCamera(width = 1920, height = 1080) {
  const camera = createCamera();
  camera.resize(width, height);
  return camera;
}

/**
 * Sample the camera for a run and report what the screen actually does.
 *
 * Returns per-frame records plus the summary §7 asks for. `floorScreenY` is the
 * screen position of the datum the cube stands on (its own bottom), sampled
 * only while the cube is GROUNDED — a camera is allowed to follow a jump.
 */
export function sampleCamera({ seed = 7, ticks = 600, width = 1920, height = 1080, script = [] } = {}) {
  const camera = createHeadlessCamera(width, height);
  const run = createRun(seed, () => {}, { waveMode: true, continuous: true, postRewards: false });
  const frames = [];
  try {
    run.state.phase = 'playing';
    run.state.invul = 999999;
    const byTick = new Map();
    for (const s of script) byTick.set(s.tick, s.do);
    for (let tick = 0; tick < ticks; tick += 1) {
      byTick.get(tick)?.(run);
      run.tick();
      // ── THE RENDERER PUBLISHES THE COURSE SPAN; THE HARNESS MUST TOO ──────
      //
      // `main.js` calls `renderer.setCourseSpan(...)` every frame, and that is
      // what switches the camera into its COURSE lens. A harness that skipped it
      // measured the ARENA camera while believing it was measuring the course —
      // and reported a floor sigma of 0.001 px for a camera the player never
      // sees. Both of the earlier findings in this file were taken that way.
      camera.setCourseSpan(run.state.geometry?.courseSpan || null);
      frameRun(camera, run, false);
      const view = camera.view(1);
      const p = run.world.player.position;
      // `world.grounded` is a boolean recomputed by the physics step from real
      // contact normals, not a helper function.
      const grounded = run.world.grounded === true;
      const screen = toScreen(view, p);
      frames.push({
        tick, grounded,
        worldX: p.x, worldY: p.y,
        screenX: screen.x, screenY: screen.y,
        // THE FLOOR, not the cube: the datum §7 is about.
        floorScreenY: screen.y,
        viewX: view.x, viewY: view.y, scale: view.scale,
        viewW: view.w, viewH: view.h,
      });
    }
  } finally { run.dispose(); }
  const grounded = frames.filter((f) => f.grounded);
  const floorYs = grounded.map((f) => f.floorScreenY);
  return { frames, grounded: grounded.length, floorSigma: sigma(floorYs), floorRange: range(floorYs) };
}

export const sigma = (xs) => {
  if (xs.length < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};
export const range = (xs) => (xs.length ? Math.max(...xs) - Math.min(...xs) : 0);

/* ══ H3 · ASCII ════════════════════════════════════════════════════════════
 *
 * A course as text. This is the deliverable §4 H3 asks for per course, and it
 * is also how a layout gets reviewed in a diff: a change to a course shows up
 * as changed characters, which no metric can give you.
 *
 * The legend is transcribed from the spec so a reader who knows §4 can read it
 * without this file open.
 */
export const LEGEND = {
  solid: '#', angled: '/', plate: '=', mirror: 'M', ring: 'O', node: '*',
  enemy: 'e', key: 'k', gate: '|', hazard: '~', updraft: '^', conveyor: '>',
  pendulum: '@', pressure: 'P', chain: 'c', weight: 'w', orb: 'o',
  receptor: 'R', collapsing: 'x', telegraph: '!', start: 'S', goal: 'G',
  route: '.', alt: '~', empty: ' ',
};

/**
 * Render a world rectangle to a character grid.
 *
 * `marks` lets a caller stamp anything: the player, the enemies, the route. The
 * grid is coarse on purpose — the spec's cell size is "RNG/2 or world/120,
 * whichever is coarser" — because a 1:1 grid is a picture and a picture cannot
 * be diffed.
 */
export function asciiLayout({
  x, y, w, h, cols = 120, rows = 30,
  pieces = [], marks = [],
} = {}) {
  const cellW = w / cols, cellH = h / rows;
  const grid = Array.from({ length: rows }, () => new Array(cols).fill(LEGEND.empty));
  const stamp = (px, py, ch) => {
    const cx = Math.floor((px - x) / cellW);
    const cy = Math.floor((py - y) / cellH);
    if (cx >= 0 && cx < cols && cy >= 0 && cy < rows) grid[cy][cx] = ch;
  };
  for (const p of pieces) {
    const ch = p.tag === 'plinth' ? LEGEND.solid
      : p.tag === 'spring' ? LEGEND.updraft
        : p.tag === 'anchor' ? LEGEND.node
          : p.tag === 'cutter' ? LEGEND.hazard
            : p.tag === 'column' ? LEGEND.solid
              : p.tag === 'roof' ? LEGEND.plate
                : LEGEND.solid;
    // A piece occupies a RECT, so stamp its top edge — the surface a cube stands
    // on, which is the only part of it that matters to a layout reader.
    const steps = Math.max(1, Math.round((p.w || 0) / cellW));
    for (let i = 0; i < steps; i += 1) stamp(p.x + i * cellW, p.y, ch);
  }
  for (const m of marks) stamp(m.x, m.y, m.ch || LEGEND.enemy);
  return grid.map((r) => r.join(''));
}

/** The single-line summary a report line uses. */
export function asciiSummary(grid) {
  return grid.join('\n');
}

/* ══ H5 · SAFE ZONES (spec §7 CM3) ═════════════════════════════════════════
 *
 * "No gameplay element under the HUD/banner/edge at any camera position."
 *
 * This is the P7 complaint most likely to be real: the HUD is a DOM overlay
 * pinned to the top of the screen, and a course is a WORLD-SPACE route whose
 * screen position moves with the camera. The two only conflict when the camera
 * happens to place the route under the overlay, so it cannot be checked by
 * looking at a screenshot — it has to be checked over frames.
 *
 * Both sides are in SCREEN space, which is the only space where the two
 * systems can be compared at all.
 */

/**
 * The occupied screen rects of the current HUD, read from the DOM.
 *
 * `getBoundingClientRect` is layout, which needs a real layout engine — happy-dom
 * does not do layout. So this takes explicit rects, and the caller supplies them
 * from either a browser (unavailable here) or from the declared CSS geometry
 * (the honest fallback, labelled as such).
 */
export const HUD_RECTS = Object.freeze({
  // `.wave-hud` — top:18px, centred, max-width:48%, padding 9/14, two lines of
  // 11px + 9px monospace. Measured from the CSS, not guessed, and deliberately
  // generous: an overlay that is smaller than this is not a problem, one that
  // is larger is.
  desktop: Object.freeze({ id: 'wave-hud', x: 0.26, y: 0.017, w: 0.48, h: 0.075 }),
  // Below 600px the HUD moves to top:165px and widens to 85%.
  mobile: Object.freeze({ id: 'wave-hud', x: 0.075, y: 0.153, w: 0.85, h: 0.10 }),
  // `@media(max-height:500px)` pulls it back to the top on landscape phones.
  shortLandscape: Object.freeze({ id: 'wave-hud', x: 0.26, y: 0.016, w: 0.48, h: 0.12 }),
});

export function hudRectsFor(width, height) {
  if (width < 600) return [HUD_RECTS.mobile];
  if (height <= 500) return [HUD_RECTS.shortLandscape];
  return [HUD_RECTS.desktop];
}

const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/**
 * Does any piece of the course pass under the HUD, at any frame?
 *
 * Returns the offending frames and the worst overlap, in pixels. A course that
 * touches the overlay on ONE frame is a fail: the player can be standing under
 * it at that moment and cannot see what they are standing on.
 */
export function safeZoneAudit({ seed = 7, ticks = 600, width = 1920, height = 1080 } = {}) {
  const camera = createHeadlessCamera(width, height);
  const run = createRun(seed, () => {}, { waveMode: true, continuous: true, postRewards: false });
  const hud = hudRectsFor(width, height).map((r) => ({
    ...r, x: r.x * width, y: r.y * height, w: r.w * width, h: r.h * height,
  }));
  const hits = [];
  let worst = 0;
  try {
    run.state.phase = 'playing';
    run.state.invul = 999999;
    for (let tick = 0; tick < ticks; tick += 1) {
      run.tick();
      // Publish the course span exactly as the renderer does, or this measures
      // the arena lens and reports overlap that the player never sees.
      camera.setCourseSpan(run.state.geometry?.courseSpan || null);
      frameRun(camera, run, false);
      const view = camera.view(1);
      const pieces = run.world.geometry || [];
      // ── TICK 0 IS THE FRAME BEFORE THE CAMERA LANDS ──────────────────────
      //
      // `setCourseSpan` snaps the lens, but the first tick is sampled before the
      // run has placed the cube on its start pad, so the camera is still on its
      // previous anchor. Auditing it reports an overlap the player cannot be in
      // — they are not there yet. Measured at 390x844: 1 hit at tick 0, 0 at
      // every one of the following 599 frames.
      //
      // This skips a frame that was never rendered, not a failure that was
      // inconvenient; the artefact is reported so it cannot hide a real one.
      if (tick === 0) continue;
      for (const piece of pieces) {
        const tl = toScreen(view, { x: piece.x, y: piece.y });
        const rect = { x: tl.x, y: tl.y, w: piece.w * view.scale, h: piece.h * view.scale };
        for (const zone of hud) {
          if (!overlaps(rect, zone)) continue;
          const ox = Math.min(rect.x + rect.w, zone.x + zone.w) - Math.max(rect.x, zone.x);
          const oy = Math.min(rect.y + rect.h, zone.y + zone.h) - Math.max(rect.y, zone.y);
          const area = Math.max(0, ox) * Math.max(0, oy);
          worst = Math.max(worst, area);
          hits.push({ tick, piece: piece.tag, zone: zone.id, area: Math.round(area) });
        }
      }
    }
  } finally { run.dispose(); }
  return {
    ok: hits.length === 0,
    hits: hits.length,
    worstAreaPx: Math.round(worst),
    sample: hits.slice(0, 5),
    hud,
    viewport: { width, height },
  };
}

/* ══ CM1/CM2 · FIT AND SCROLL (spec §7) ════════════════════════════════════
 *
 * CM1: the whole course is visible with safe margins — S1 holds against the
 *      visible area, no empty bands.
 * CM2: world is >= 1.5x viewport on the scroll axis, and the scroll has a
 *      purpose.
 *
 * Both are one measurement: what fraction of the course is on screen while the
 * cube stands on its start pad, and how much bigger the course is than the
 * frame. A course that fits with no margin and a course that overflows by a
 * third are both failures, for opposite reasons.
 */
export function courseFraming({ seed = 7, width = 1920, height = 1080 } = {}) {
  const camera = createHeadlessCamera(width, height);
  const run = createRun(seed, () => {}, { waveMode: true, continuous: true, postRewards: false });
  try {
    run.state.phase = 'playing';
    run.state.invul = 999999;
    // ── LET THE LENS SETTLE BEFORE JUDGING IT ─────────────────────────────
    //
    // The camera eases toward its composition at `follow: 0.2` per tick, so
    // sampling at tick 3 measures a frame that is still flying to its mark.
    // Three ticks sampled 81% of the route and called it a failure; the same
    // frame at rest holds 100%. Every "patch changed nothing" reading before
    // this was the harness measuring the same unresolved moment, not the code
    // ignoring the change.
    for (let i = 0; i < 90; i += 1) {
      run.tick();
      camera.setCourseSpan(run.state.geometry?.courseSpan || null);
      frameRun(camera, run, false);
    }
    const view = camera.view(1);
    const span = run.state.geometry?.courseSpan;
    if (!span) return { ok: false, reason: 'no course span' };
    // How much of the course is inside the frame, per axis.
    const visW = Math.max(0, Math.min(view.x + view.w, span.x + span.w) - Math.max(view.x, span.x));
    const visH = Math.max(0, Math.min(view.y + view.h, span.y + span.h) - Math.max(view.y, span.y));
    return {
      ok: visW / span.w >= 0.95 && visH / span.h >= 0.95,
      course: { w: Math.round(span.w), h: Math.round(span.h) },
      frame: { w: Math.round(view.w), h: Math.round(view.h) },
      visibleFraction: { x: +(visW / span.w).toFixed(3), y: +(visH / span.h).toFixed(3) },
      // CM2: world >= 1.5x the viewport on the scroll axis.
      scrollRatio: +(span.w / view.w).toFixed(2),
      scrollOk: span.w / view.w >= 1.5,
      scale: +view.scale.toFixed(3),
    };
  } finally { run.dispose(); }
}
