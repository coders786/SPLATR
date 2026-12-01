/**
 * §16 LEVEL COMPLETE — the timeline, as a pure function of elapsed time.
 *
 * ── WHY THIS IS NOT A PILE OF setTimeout ────────────────────────────────────
 *
 * LC1 gives eight beats between T+0 and T+1700, and LC6 says two things that
 * decide the whole design:
 *
 *   "ONE rAF-based virtual clock, never raw setTimeout chains"
 *   "hidden tab mid-sequence → jump to the final state on return"
 *
 * A chain of timers cannot do the second one: leave the tab for three seconds
 * and either every beat fires at once on return, or they fire while hidden and
 * the player comes back to a finished card with no idea what happened.
 *
 * So the sequence is a FUNCTION of elapsed milliseconds. `at(t)` returns the
 * complete state of the card at time t, and every beat is answered by
 * comparison. That makes it:
 *
 *   deterministic — the same t always gives the same frame
 *   resumable     — a hidden tab only has to advance the clock
 *   testable      — no fake timers, no waiting, no browser
 *
 * ── THE BEATS, AS NUMBERS ───────────────────────────────────────────────────
 *
 * Every threshold below is from LC1 and none of them are invented here. The
 * comment on each names the line it comes from.
 */

// ── LC1 TIMELINE ────────────────────────────────────────────────────────────
export const T = Object.freeze({
  SAVE: 0,              // T+0      SAVE (flush) FIRST
  FLASH_START: 0,       // T+0-120  white flash ≤ 2 frames, ≤ 25% alpha
  FLASH_END: 120,
  COUNTER: 100,         // T+100    counter flips to CLEARED, banner collapses
  WORLD_START: 150,     // T+150-700 world responds
  WORLD_END: 700,
  TRAIL_START: 300,     // T+300-900 route trail draws
  TRAIL_END: 900,
  CARD: 700,            // T+700    results card slides in (250 ms)
  CARD_SLIDE: 250,
  STARS_START: 900,     // T+900-1700 stars stamp, 300 ms apart
  STAR_GAP: 300,
  COUNT_START: 900,     // T+900-1500 score counts up ≤ 600 ms
  COUNT_END: 1500,
  NEXT_ENABLED: 1200,   // T+1200   NEXT enabled + focused
  FINAL: 1700,          // T+900-1700 the last star
});

/** LC3: ignore confirm input for 500 ms after the card appears. */
export const INPUT_GUARD_MS = 500;
/** LC3: the first press during animation FINISHES it. */
export const FINISH_MS = T.FINAL;

/**
 * H5 caps the flash. LC1 says "≤ 2 frames, ≤ 25% alpha"; two frames at 60 Hz is
 * 33 ms, so a flash that runs to FLASH_END must be dimming the whole time. The
 * engine reports the alpha so the renderer cannot exceed the cap.
 */
export const FLASH_MAX_ALPHA = 0.25;
export const FLASH_FRAMES = 2;

/**
 * How many stars have stamped by time t.
 *
 * LC1: stars start at T+900 and are 300 ms apart. The FIRST star stamps
 * immediately at 900 (a star that waits 300 ms for its own animation reads as a
 * stutter), so star n stamps at 900 + 300n.
 */
export function starsStamped(t) {
  if (t < T.STARS_START) return 0;
  return Math.min(3, 1 + Math.floor((t - T.STARS_START) / T.STAR_GAP));
}

/** LC1 flash envelope: a linear fade over the flash window, hard-capped at H5. */
export function flashAlpha(t) {
  if (t < T.FLASH_START || t >= T.FLASH_END) return 0;
  const p = (t - T.FLASH_START) / (T.FLASH_END - T.FLASH_START);
  return Math.min(FLASH_MAX_ALPHA, FLASH_MAX_ALPHA * (1 - p));
}

/**
 * The results card's slide, as a transform. 0 = off screen, 1 = settled.
 * LC6: reduced motion replaces this with an opacity fade ≤ 150 ms, which the
 * caller does by asking for `reduced` instead of reading the transform.
 */
export function cardSlide(t) {
  if (t <= T.CARD) return 0;
  return Math.min(1, (t - T.CARD) / T.CARD_SLIDE);
}

/** The score/credit count-up, 0-1 (LC1: ≤ 600 ms). */
export function countProgress(t) {
  if (t <= T.COUNT_START) return 0;
  const p = (t - T.COUNT_START) / (T.COUNT_END - T.COUNT_START);
  return Math.min(1, Math.max(0, p));
}

/**
 * The complete state of the sequence at time `t`.
 *
 * This is the only thing the caller needs. Every animated property on the card
 * is a field here, so the DOM layer never decides WHEN something happens — it
 * only applies what this returns.
 */
export function stateAt(t, { reduced = false } = {}) {
  const ms = Math.max(0, Number(t) || 0);
  const stamped = starsStamped(ms);

  // LC6 reduced motion: no flash, no slide — the card appears by opacity within
  // 150 ms with IDENTICAL information. So the timings collapse but the content
  // does not.
  if (reduced) {
    const shown = ms >= Math.min(150, T.CARD);
    return {
      t: ms,
      reduced: true,
      flash: 0,
      cleared: ms >= 0,                 // already CLEARED; nothing is withheld
      slide: shown ? 1 : 0,
      opacity: shown ? 1 : 0,
      starsStamped: shown ? 3 : 0,
      count: shown ? 1 : 0,
      nextEnabled: shown,
      trail: shown ? 1 : 0,
      world: shown ? 1 : 0,
      done: ms >= 150,
    };
  }

  const slide = cardSlide(ms);
  return {
    t: ms,
    reduced: false,
    flash: flashAlpha(ms),
    cleared: ms >= T.COUNTER,
    slide,
    // Before the card arrives it is fully transparent; the slide and the fade
    // happen together (LC1 says transform+opacity).
    opacity: slide,
    starsStamped: stamped,
    count: countProgress(ms),
    nextEnabled: ms >= T.NEXT_ENABLED,
    // LC1 T+150-700: "world responds"; used by the caller to pulse geometry.
    world: ms <= T.WORLD_START ? 0 : Math.min(1, (ms - T.WORLD_START) / (T.WORLD_END - T.WORLD_START)),
    // LC1 T+300-900: the route trail.
    trail: ms <= T.TRAIL_START ? 0 : Math.min(1, (ms - T.TRAIL_START) / (T.TRAIL_END - T.TRAIL_START)),
    done: ms >= T.FINAL,
  };
}

/**
 * The result rows, computed once — LC1 says the card shows
 * "PAR 5 slashes / par 6 ✓" or "PAR 8 / 6 ✗ (2 over)".
 *
 * PROVENANCE is a parameter, not an assumption. PAR comes from the H9 bots,
 * which do not exist (P4 e). Until they do, every par row must report
 * `source: 'unset'` and the UI must say so rather than print a number that
 * looks measured. This is the same discipline as PAR/MARK reading "???" in the
 * Atlas (§15 U5).
 */
export function parRow(label, actual, par, { lowerIsBetter = true, source = 'unset' } = {}) {
  if (source !== 'bot' || par == null || !Number.isFinite(par)) {
    return {
      label, actual, par: null, met: null, over: null, source: 'unset',
      // The row still renders — it shows the player's own number with the par
      // column honestly blank.
      text: String(actual),
      mark: '',
    };
  }
  const over = lowerIsBetter ? actual - par : par - actual;
  const met = over <= 0;
  return {
    label, actual, par, met, over, source: 'bot',
    text: `${actual} / ${par}`,
    // "✓" or "✗ (2 over)" — words after the glyph, never the glyph alone.
    mark: met ? '✓' : `✗ (${Math.abs(over)} over)`,
  };
}

/**
 * The star rows for a cleared course.
 *
 * Three stars, in the order PR2 gives them: CLEAR is the first and is always
 * earned by finishing; PAR and MARK come from the bots. Until the bots exist,
 * a star that depends on them can be shown as EARNED but not EXPLAINED, which
 * is a lie. So it is shown as pending, and the row says why.
 */
export function starRows({ stars = 1, slashes = null, par = null, mark = false, botsLive = false } = {}) {
  const rows = [];
  rows.push({
    id: 'clear',
    label: 'CLEAR',
    earned: stars >= 1,
    detail: stars >= 1 ? 'course finished' : 'not finished',
  });
  rows.push({
    id: 'par',
    label: 'PAR',
    earned: botsLive && stars >= 2,
    // LC1's exact shape, when it is real:
    detail: botsLive && par != null && slashes != null
      ? (stars >= 2 ? `${slashes} / ${par} ✓` : `${slashes} / ${par} ✗ (${Math.max(0, slashes - par)} over)`)
      : 'measured by bots — not yet live',
    pending: !botsLive,
  });
  rows.push({
    id: 'mark',
    label: 'MARK',
    earned: botsLive && mark && stars >= 3,
    detail: botsLive ? (mark ? 'mastery taken' : 'no mastery route found') : 'measured by bots — not yet live',
    pending: !botsLive,
  });
  return rows;
}

/**
 * The near-miss line (LC2): shown ONLY when a star was missed by ≤ 2 units,
 * and "never fake". With no bots there is no distance to a par star, so there
 * is never a near-miss to report — the honest answer is null, not a guess.
 */
export function nearMiss({ botsLive = false, slashes = null, par = null } = {}) {
  if (!botsLive || slashes == null || par == null) return null;
  const over = slashes - par;
  if (over <= 0 || over > 2) return null;
  return {
    over,
    text: over === 1 ? 'ONE SLASH OVER PAR' : `${over} SLASHES OVER PAR`,
  };
}

/**
 * LC2's unlock strip: what this clear opened, and what vocabulary is new.
 *
 * Both are computed from the progression document rather than announced — a
 * course that unlocked nothing says nothing.
 */
export function unlockStrip({ unlockedIds = [], newVocab = [] } = {}) {
  return {
    unlocked: unlockedIds.slice(),
    vocab: newVocab.slice(),
    // "UNLOCKED 2-06" with a seal-crack (the crack is CSS on data-unlocked).
    text: unlockedIds.length ? `UNLOCKED ${unlockedIds.join(', ')}` : '',
    vocabText: newVocab.length ? 'NEW VOCABULARY' : '',
  };
}

/**
 * LC3 focus target: NEXT, or RETRY "if not 3★ and failed > 2×".
 *
 * `attempts` is how many times this course has been tried. A player who has
 * bounced off a course three times should land on RETRY, not be nudged onward.
 */
export function focusTarget({ stars = 0, attempts = 1 } = {}) {
  if (stars < 3 && attempts > 2) return 'retry';
  return 'next';
}

/**
 * Drive the sequence with ONE clock.
 *
 * The caller owns the rAF loop (or, in Node, its own stepping). This object
 * only converts elapsed time into state and reports the beats that have passed
 * so the caller can fire the one-shot side effects — a burst, a sound — exactly
 * once.
 *
 * LC6: `skipToEnd()` is what a returning hidden tab calls. It does not replay
 * anything; it moves the clock and the next `frame()` reports every pending
 * beat as skipped.
 */
export function createSequence({ reduced = false, onBeat = null } = {}) {
  let elapsed = 0;
  let started = false;
  const fired = new Set();

  const BEATS = [
    ['save', 0],
    ['flash', T.FLASH_START],
    ['counter', T.COUNTER],
    ['world', T.WORLD_START],
    ['trail', T.TRAIL_START],
    ['card', T.CARD],
    ['stars', T.STARS_START],
    ['count', T.COUNT_START],
    ['next', T.NEXT_ENABLED],
    ['done', T.FINAL],
  ];

  const emit = (name, at, skipped = false) => {
    if (fired.has(name)) return;
    fired.add(name);
    if (typeof onBeat === 'function') onBeat(name, { t: at, skipped });
  };

  return {
    start() {
      started = true;
      elapsed = 0;
      // T+0: SAVE FIRST (LC1). The caller's onBeat('save') must flush the store
      // before anything else in the sequence runs.
      emit('save', 0);
      return this;
    },
    /** Advance by dt milliseconds. Returns the new state. */
    frame(dt) {
      if (!started) return stateAt(0, { reduced });
      elapsed += Math.max(0, Number(dt) || 0);
      // Fire every beat that has passed, in timeline order.
      for (const [name, at] of BEATS) if (elapsed >= at) emit(name, elapsed);
      return stateAt(elapsed, { reduced });
    },
    /** LC6: a hidden tab came back. Do not replay; jump. */
    skipToEnd() {
      elapsed = Math.max(elapsed, T.FINAL);
      for (const [name, at] of BEATS) emit(name, elapsed, true);
      return stateAt(elapsed, { reduced });
    },
    /**
     * LC3: "the first press during animation FINISHES it".
     *
     * Not skipToEnd(): that reports every beat as SKIPPED, which is right for a
     * hidden tab and wrong for a press — the player is watching, so the stars
     * should still land, just immediately. This advances the clock and lets the
     * next frame emit the beats normally.
     */
    finish() {
      const was = elapsed;
      elapsed = Math.max(elapsed, T.FINAL);
      for (const [name, at] of BEATS) if (elapsed >= at) emit(name, at);
      return { from: was, to: elapsed };
    },
    get elapsed() { return elapsed; },
    get finished() { return elapsed >= T.FINAL; },
    state() { return stateAt(elapsed, { reduced }); },
    /** LC3: the first press during animation FINISHES it. */
    isBusy() { return elapsed < FINISH_MS; },
    /** LC3: confirm input is ignored for the first 500 ms of the card. */
    acceptsInput() { return elapsed >= T.CARD + INPUT_GUARD_MS; },
  };
}

/**
 * LC5: the share line, built from the real numbers.
 * "SPLATR 2-05 The Bowl ★★☆ · 5 slashes · 0:42"
 */
export function shareText({ route, name, stars, slashes, ticks, tickRate = 60, url = '' } = {}) {
  const secs = Math.max(0, Math.round((Number(ticks) || 0) / tickRate));
  const mm = Math.floor(secs / 60);
  const ss = String(secs % 60).padStart(2, '0');
  const pips = '★'.repeat(Math.max(0, Math.min(3, stars))) + '☆'.repeat(Math.max(0, 3 - Math.min(3, stars)));
  const parts = [`SPLATR ${route}`, name, pips];
  if (slashes != null) parts.push(`${slashes} ${slashes === 1 ? 'slash' : 'slashes'}`);
  parts.push(`${mm}:${ss}`);
  const line = parts.join(' · ');
  return url ? `${line}\n${url}` : line;
}
