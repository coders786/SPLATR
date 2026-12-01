/**
 * §16 LEVEL COMPLETE — the timeline.
 *
 * LC1 names eight beats and LC6 forbids the obvious implementation of them
 * ("ONE rAF-based virtual clock, never raw setTimeout chains"). So every
 * assertion here is about a FUNCTION OF TIME: the same t must always give the
 * same frame, and a hidden tab must be able to jump without replaying.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  T, FLASH_MAX_ALPHA, INPUT_GUARD_MS,
  starsStamped, flashAlpha, cardSlide, countProgress, stateAt,
  parRow, starRows, nearMiss, unlockStrip, focusTarget, createSequence, shareText,
} from '../src/level-complete.js';

// ── LC1: THE BEATS ────────────────────────────────────────────────────────

test('§16 LC1: the timeline matches the spec to the millisecond', () => {
  assert.equal(T.SAVE, 0);
  assert.equal(T.FLASH_END, 120);
  assert.equal(T.COUNTER, 100);
  assert.equal(T.WORLD_START, 150);
  assert.equal(T.WORLD_END, 700);
  assert.equal(T.TRAIL_START, 300);
  assert.equal(T.TRAIL_END, 900);
  assert.equal(T.CARD, 700);
  assert.equal(T.STARS_START, 900);
  assert.equal(T.STAR_GAP, 300);
  assert.equal(T.COUNT_START, 900);
  assert.equal(T.COUNT_END, 1500);
  assert.equal(T.NEXT_ENABLED, 1200);
  assert.equal(T.FINAL, 1700);
});

test('§16 LC1: the counter flips to CLEARED at T+100, not before', () => {
  assert.equal(stateAt(99).cleared, false);
  assert.equal(stateAt(100).cleared, true);
});

test('§16 LC1: the card does not exist before T+700', () => {
  for (const t of [0, 150, 400, 699]) {
    assert.equal(stateAt(t).slide, 0, `card was visible at ${t}`);
    assert.equal(stateAt(t).opacity, 0);
  }
  assert.ok(stateAt(701).slide > 0);
  // ...and it is fully settled 250 ms later.
  assert.equal(stateAt(950).slide, 1);
});

test('§16 LC1: stars stamp one by one, 300 ms apart, first at T+900', () => {
  assert.equal(starsStamped(899), 0);
  assert.equal(starsStamped(900), 1);
  assert.equal(starsStamped(1199), 1);
  assert.equal(starsStamped(1200), 2);
  assert.equal(starsStamped(1499), 2);
  assert.equal(starsStamped(1500), 3);
  assert.equal(starsStamped(99999), 3, 'never more than 3');
});

test('§16 LC1: NEXT is not enabled until T+1200 — the objective is met at 1.2 s', () => {
  assert.equal(stateAt(1199).nextEnabled, false);
  assert.equal(stateAt(1200).nextEnabled, true);
});

test('§16 LC1/LC6 H5: the flash never exceeds 25% alpha and is over by T+120', () => {
  let peak = 0;
  for (let t = 0; t <= 200; t += 1) {
    const a = flashAlpha(t);
    peak = Math.max(peak, a);
    assert.ok(a <= FLASH_MAX_ALPHA, `flash ${a} at ${t} exceeds the cap`);
    assert.ok(a >= 0);
  }
  assert.equal(peak, FLASH_MAX_ALPHA);
  assert.equal(flashAlpha(120), 0);
  assert.equal(flashAlpha(500), 0);
});

test('§16 LC1: the score counts up and STOPS at T+1500', () => {
  assert.equal(countProgress(900), 0);
  assert.ok(countProgress(1200) > 0.4 && countProgress(1200) < 0.6);
  assert.equal(countProgress(1500), 1);
  assert.equal(countProgress(9000), 1);
});

test('§16 LC6: reduced motion collapses the timings but not the information', () => {
  const at = (t) => stateAt(t, { reduced: true });
  assert.equal(at(0).flash, 0, 'no flash under reduced motion');
  assert.equal(at(100).slide, 0, 'no slide — the card fades, it does not move');
  // It appears by opacity within 150 ms...
  assert.equal(at(149).opacity, 0);
  assert.equal(at(150).opacity, 1);
  // ...and arrives with IDENTICAL information, not a partial card.
  const final = at(150);
  assert.equal(final.starsStamped, 3, 'all three stars present immediately');
  assert.equal(final.count, 1);
  assert.equal(final.nextEnabled, true);
  assert.equal(final.cleared, true);
});

// ── LC3: INPUT GUARD ──────────────────────────────────────────────────────

test('§16 LC3: confirm input is ignored for 500 ms after the card appears', () => {
  const seq = createSequence();
  seq.start();
  seq.frame(T.CARD);                      // card just appeared
  assert.equal(seq.acceptsInput(), false, 'card + 0 ms is too early');
  seq.frame(INPUT_GUARD_MS - 1);
  assert.equal(seq.acceptsInput(), false);
  seq.frame(2);
  assert.equal(seq.acceptsInput(), true);
});

test('§16 LC3: the first press during the animation FINISHES it', () => {
  const seq = createSequence();
  seq.start();
  seq.frame(300);
  assert.equal(seq.isBusy(), true, 'mid-animation a press must finish, not activate');
  seq.frame(2000);
  assert.equal(seq.isBusy(), false);
});

// ── LC6: ONE CLOCK, AND THE HIDDEN TAB ────────────────────────────────────

test('§16 LC1: SAVE fires first, before anything else in the sequence', () => {
  const beats = [];
  const seq = createSequence({ onBeat: (name) => beats.push(name) });
  seq.start();
  assert.deepEqual(beats, ['save'], 'the flush must be the first beat, at T+0');
});

test('§16 LC6: a hidden tab JUMPS to the final state, it does not replay', () => {
  const beats = [];
  const seq = createSequence({ onBeat: (name, d) => beats.push({ name, skipped: d.skipped }) });
  seq.start();
  seq.frame(400);                          // flash/counter/world/trail have fired
  const before = beats.length;
  seq.skipToEnd();
  const after = beats.slice(before);
  assert.ok(after.length > 0, 'the remaining beats must still be reported');
  assert.ok(after.every((b) => b.skipped), 'a jump reports its beats as SKIPPED');
  // The card is complete and in its final state.
  assert.equal(seq.state().starsStamped, 3);
  assert.equal(seq.state().done, true);
  assert.equal(seq.finished, true);
});

test('§16 LC6: no beat ever fires twice, on any path', () => {
  for (const path of [[], [400], [900], [1700], [5000]]) {
    const seen = [];
    const seq = createSequence({ onBeat: (n) => seen.push(n) });
    seq.start();
    for (const t of path) seq.frame(t);
    seq.skipToEnd();
    seq.skipToEnd();
    const counts = seen.reduce((m, n) => ({ ...m, [n]: (m[n] ?? 0) + 1 }), {});
    assert.deepEqual(Object.entries(counts).filter(([, c]) => c > 1), [], `duplicate on path ${path}`);
  }
});

test('§16 LC6: frame() is a pure function of elapsed time', () => {
  // Stepping 60 x 16.67ms must land on the SAME state as one 1000ms step.
  const a = createSequence();
  a.start();
  for (let i = 0; i < 60; i += 1) a.frame(16.67);
  const b = createSequence();
  b.start();
  b.frame(60 * 16.67);
  // Accumulating 60 x 16.67 is not exactly 1000 in binary floating point, so
  // the comparison is on the rounded frame, not on the float.
  const round = (st) => Object.fromEntries(
    Object.entries(st).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v]),
  );
  assert.deepEqual(round(a.state()), round(b.state()));
});

// ── LC2: THE ROWS ─────────────────────────────────────────────────────────

test('§16 LC2: a par row with no bots reports UNSET rather than inventing a number', () => {
  const row = parRow('SLASHES', 5, 6);
  assert.equal(row.source, 'unset');
  assert.equal(row.par, null, 'an unmeasured par is null, not 6');
  assert.equal(row.met, null);
  assert.equal(row.text, '5', 'the player still sees their own number');
});

test('§16 LC1: a real par row reads exactly like the spec', () => {
  const met = parRow('SLASHES', 5, 6, { source: 'bot' });
  assert.equal(met.text, '5 / 6');
  assert.equal(met.mark, '✓');
  assert.equal(met.met, true);

  const over = parRow('SLASHES', 8, 6, { source: 'bot' });
  assert.equal(over.met, false);
  assert.equal(over.mark, '✗ (2 over)');
});

test('§16 LC2: star rows say a bot star is PENDING, not failed', () => {
  const rows = starRows({ stars: 1, botsLive: false });
  assert.equal(rows.length, 3);
  assert.equal(rows[0].earned, true, 'CLEAR is earned by finishing');
  assert.equal(rows[1].pending, true, 'PAR is measured by bots');
  assert.match(rows[1].detail, /not yet live/);
  assert.equal(rows[2].pending, true);
});

test('§16 LC2: with bots live, all three rows report honestly', () => {
  const rows = starRows({ stars: 2, slashes: 7, par: 6, botsLive: true });
  assert.equal(rows[1].earned, true);
  assert.equal(rows[1].detail, '7 / 6 ✓');
  assert.equal(rows[2].earned, false);
});

test('§16 LC2: a near-miss is never faked — no bots means no near-miss', () => {
  assert.equal(nearMiss({ botsLive: false, slashes: 7, par: 6 }), null,
    'without bots there is no distance to a par star to report');
  assert.equal(nearMiss({ botsLive: true, slashes: 6, par: 6 }), null, 'met is not near');
  assert.equal(nearMiss({ botsLive: true, slashes: 10, par: 6 }), null, '4 over is not near');
  assert.equal(nearMiss({ botsLive: true, slashes: 7, par: 6 }).text, 'ONE SLASH OVER PAR');
  assert.equal(nearMiss({ botsLive: true, slashes: 8, par: 6 }).text, '2 SLASHES OVER PAR');
});

test('§16 LC2: the unlock strip is silent when nothing was unlocked', () => {
  const none = unlockStrip();
  assert.equal(none.text, '');
  assert.equal(none.vocabText, '');
  const some = unlockStrip({ unlockedIds: ['2-06'], newVocab: ['rail'] });
  assert.equal(some.text, 'UNLOCKED 2-06');
  assert.equal(some.vocabText, 'NEW VOCABULARY');
});

test('§16 LC3: focus goes to RETRY for a player who has bounced off a course', () => {
  assert.equal(focusTarget({ stars: 3, attempts: 1 }), 'next');
  assert.equal(focusTarget({ stars: 1, attempts: 1 }), 'next');
  assert.equal(focusTarget({ stars: 2, attempts: 3 }), 'retry');
  assert.equal(focusTarget({ stars: 1, attempts: 5 }), 'retry');
});

// ── LC5: SHARE ────────────────────────────────────────────────────────────

test('§16 LC5: the share line matches the spec format', () => {
  const line = shareText({ route: '2-05', name: 'The Bowl', stars: 2, slashes: 5, ticks: 2520 });
  assert.equal(line, 'SPLATR 2-05 · The Bowl · ★★☆ · 5 slashes · 0:42');
  assert.equal(shareText({ route: '1-01', name: 'X', stars: 3, slashes: 1, ticks: 60 }),
    'SPLATR 1-01 · X · ★★★ · 1 slash · 0:01');
});

test('§16 LC5: a deep link is appended on its own line', () => {
  const line = shareText({ route: '1-01', name: 'X', stars: 3, slashes: 1, ticks: 60, url: 'https://x/#/play/1-01' });
  assert.match(line, /\nhttps:\/\/x\/#\/play\/1-01$/);
});

// ── LC3: THE FIRST PRESS FINISHES ─────────────────────────────────────────

test('§16 LC3: finish() completes the sequence without marking beats SKIPPED', () => {
  const beats = [];
  const seq = createSequence({ onBeat: (n, d) => beats.push({ n, skipped: d.skipped }) });
  seq.start();
  seq.frame(400);
  const before = beats.length;
  seq.finish();
  const after = beats.slice(before);

  assert.ok(after.length > 0, 'the remaining beats must still be emitted');
  assert.ok(after.every((b) => !b.skipped),
    'a PRESSED finish is watched — its beats are not skipped like a hidden tab');
  assert.equal(seq.finished, true);
  assert.equal(seq.state().starsStamped, 3);

  // The difference that matters: skipToEnd marks skipped, finish does not.
  const s2 = createSequence({ onBeat: (n, d) => beats.push({ n, skipped: d.skipped }) });
  s2.start(); s2.frame(400); s2.skipToEnd();
  assert.ok(beats.slice(-1)[0].skipped || beats.some((b) => b.skipped),
    'a hidden-tab jump DOES mark its beats skipped');
});

test('§16 LC3: finish() is idempotent', () => {
  const seq = createSequence();
  seq.start();
  seq.frame(200);
  const a = seq.finish();
  const b = seq.finish();
  assert.equal(a.to, T.FINAL);
  assert.equal(b.to, T.FINAL, 'a second press changes nothing');
});
