/**
 * PROGRESSION (P4a, §14) — the save contract.
 *
 * PR10 names four failure modes that must not crash or lose data: throwing
 * storage, corrupt JSON, an old/newer schema, and two tabs. Each has a test
 * here, because each is a thing that happens to real players and none of them
 * shows up in a happy-path run.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PROGRESS_KEY, PROGRESS_SCHEMA, STARS_PER_COURSE, MAX_STARS,
  emptyProgress, emptyCourseRecord, parseProgress, totalStarsOf, courseRecord,
  recordCourse, createProgressStore, TOP_RUNS,
} from '../src/progression.js';

const fakeBackend = (initial = {}) => {
  const store = { ...initial };
  return {
    store,
    backend: () => ({
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
    }),
  };
};

// ── THE DOCUMENT ──────────────────────────────────────────────────────────

test('§14: a course record has every field the detail panel needs', () => {
  const r = emptyCourseRecord();
  for (const key of ['stars', 'par', 'mark', 'routes', 'seen', 'clearTicks', 'slashes', 'charges']) {
    assert.ok(key in r, `course record is missing "${key}"`);
  }
  assert.equal(r.stars, 0);
  assert.equal(r.seen, false);
});

test('§14 PR2: 72 courses x 3 stars = 216 max', () => {
  assert.equal(MAX_STARS, 216);
  assert.equal(STARS_PER_COURSE, 3);
});

// ── FAILURE MODE 1: CORRUPT SAVE ──────────────────────────────────────────

test('§14 PR10: corrupt JSON never throws and never returns an invalid document', () => {
  for (const bad of ['{"broken":', 'not json at all', '[[[', 'null', '{"courses":5}']) {
    const p = parseProgress(bad);
    assert.equal(typeof p, 'object');
    assert.ok(p.courses && typeof p.courses === 'object');
    assert.equal(p.totalStars, 0);
  }
});

test('§14 PR10: a corrupt save is REPORTED, not silently swallowed', () => {
  const p = parseProgress('{"broken":');
  assert.equal(p.notice, 'save-corrupt',
    'the UI needs a notice to show "start fresh / paste save code" (U9)');
});

test('§14: a corrupt course entry costs that course, not the profile', () => {
  const raw = JSON.stringify({
    schema: 1,
    courses: { s01: { stars: 3 }, s02: 'garbage', s03: { stars: 'abc' } },
  });
  const p = parseProgress(raw);
  assert.equal(p.courses.s01.stars, 3, 'a good course must survive a bad neighbour');
  assert.ok(!p.courses.s02, 'a non-object entry is dropped');
  assert.equal(p.courses.s03.stars, 0, 'a non-numeric star count is zero, not NaN');
});

test('§14: stars are clamped — an edited save cannot buy a rank', () => {
  const p = parseProgress(JSON.stringify({ schema: 1, courses: { s01: { stars: 99 } } }));
  assert.equal(p.courses.s01.stars, 3);
  const q = parseProgress(JSON.stringify({ schema: 1, courses: { s01: { stars: -5 } } }));
  assert.equal(q.courses.s01.stars, 0);
});

// ── FAILURE MODE 2: SCHEMA DRIFT ──────────────────────────────────────────

test('§14 PR10: an older schema migrates and says so', () => {
  const p = parseProgress(JSON.stringify({ schema: 0, courses: { s01: { stars: 2 } } }));
  assert.equal(p.courses.s01.stars, 2, 'the data must survive a schema change');
  assert.equal(p.notice, 'save-migrated');
});

test('§14 PR10: a NEWER schema is read, flagged, and not overwritten blindly', () => {
  const p = parseProgress(JSON.stringify({ schema: PROGRESS_SCHEMA + 5, courses: { s01: { stars: 1 } } }));
  assert.equal(p.notice, 'save-newer');
  assert.equal(p.courses.s01.stars, 1);
});

// ── FAILURE MODE 3: STORAGE THROWS ────────────────────────────────────────

test('§14 PR10: a throwing backend keeps the profile in memory and reports unavailable', () => {
  const backend = () => ({
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('quota'); },
  });
  const s = createProgressStore(backend);
  assert.doesNotThrow(() => s.load());
  s.complete('s01', { stars: 3 });
  assert.doesNotThrow(() => s.flush());
  assert.equal(s.get().courses.s01.stars, 3, 'the session must not lose the star');
  assert.equal(s.isAvailable(), false, 'the UI must be able to say "not saving"');
});

test('§14: writes are debounced, and flush is immediate', () => {
  const { store, backend } = fakeBackend();
  const s = createProgressStore(backend, { debounceMs: 1000 });
  s.load();
  s.complete('s01', { stars: 1 });
  assert.equal(store[`riot.${PROGRESS_KEY}`], undefined, 'not written yet');
  s.flush();
  assert.ok(store[`riot.${PROGRESS_KEY}`], 'flush must write immediately');
});

// ── FAILURE MODE 4: TWO TABS ──────────────────────────────────────────────

test('§14 PR10: merging two tabs keeps max(stars) and min(time)', () => {
  const { backend } = fakeBackend();
  const a = createProgressStore(backend);
  a.load();
  a.complete('s01', { stars: 1, clearTicks: 900 });

  const b = createProgressStore(backend);
  b.load();
  b.complete('s01', { stars: 3, clearTicks: 1200 });

  a.merge(JSON.stringify(b.get()));
  const rec = a.get().courses.s01;
  assert.equal(rec.stars, 3, 'the better star count wins');
  assert.equal(rec.clearTicks, 900, 'the better TIME wins, even from the other tab');
});

test('§14 PR2: a replay can never lose a star', () => {
  const { backend } = fakeBackend();
  const s = createProgressStore(backend);
  s.load();
  s.complete('s01', { stars: 3, clearTicks: 500 });
  const changed = s.complete('s01', { stars: 1, clearTicks: 700 });
  assert.equal(s.get().courses.s01.stars, 3, 'replays cannot lose stars');
  assert.equal(changed.stars, 0, 'and the UI must not report a downgrade');
  assert.equal(s.get().courses.s01.clearTicks, 500, 'the best time stands');
});

// ── RECORDING ─────────────────────────────────────────────────────────────

test('§14: recording a first clear reports NEW, a better run reports a best', () => {
  const { backend } = fakeBackend();
  const s = createProgressStore(backend);
  s.load();

  const first = s.complete('s01', { stars: 1, clearTicks: 900 });
  assert.equal(first.isNew, true);
  assert.equal(first.stars, 1);

  const better = s.complete('s01', { stars: 2, clearTicks: 700 });
  assert.equal(better.isNew, false);
  assert.equal(better.stars, 2);
  assert.equal(better.isNewBest, true);
});

test('§14 PR2: the mastery mark is taken once and stays', () => {
  const { backend } = fakeBackend();
  const s = createProgressStore(backend);
  s.load();
  assert.equal(s.complete('s01', { stars: 2, mark: true }).mark, true);
  assert.equal(s.complete('s01', { stars: 2 }).mark, false, 'a later run cannot un-take it');
  assert.equal(s.get().courses.s01.mark, true);
});

test('§14 PR6: routes found accumulate and cap at 2', () => {
  const { backend } = fakeBackend();
  const s = createProgressStore(backend);
  s.load();
  s.complete('s01', { stars: 1, routes: 1 });
  assert.equal(s.get().courses.s01.routes, 1);
  s.complete('s01', { stars: 1, routes: 2 });
  assert.equal(s.get().courses.s01.routes, 2);
  s.complete('s01', { stars: 1, routes: 2 });
  assert.equal(s.get().courses.s01.routes, 2);
});

test('§14: totalStars is recomputed, never trusted from the file', () => {
  const p = parseProgress(JSON.stringify({
    schema: 1,
    totalStars: 999,
    courses: { s01: { stars: 3 }, s02: { stars: 2 } },
  }));
  assert.equal(p.totalStars, 5, 'a lying totalStars must be corrected');
  assert.equal(totalStarsOf(p), 5);
});

// ── UNLOCK ────────────────────────────────────────────────────────────────
//
// The unlock RULE moved to `atlas.js` (it needs the course layout, and this
// module deliberately does not know one). Its tests are in `test/atlas.test.js`,
// including the exhaustive check that it agrees with `blueprint.isUnlocked`.

// ── SAVE CODES (COPY/PASTE) ───────────────────────────────────────────────

test('§14 PR10: a save code round-trips, and a tampered one is refused', () => {
  const { backend } = fakeBackend();
  const s = createProgressStore(backend);
  s.load();
  s.complete('s01', { stars: 3, clearTicks: 400 });
  const code = s.exportCode();

  const other = createProgressStore(fakeBackend().backend);
  assert.equal(other.importCode(code), true);
  assert.equal(other.get().courses.s01.stars, 3);

  assert.equal(other.importCode(`${code}x`), false, 'a corrupt code must be refused');
  assert.equal(other.importCode('not-a-code'), false);
  assert.equal(other.importCode(''), false);
});

test('§14: importing a bad code leaves the existing profile untouched', () => {
  const { backend } = fakeBackend();
  const s = createProgressStore(backend);
  s.load();
  s.complete('s01', { stars: 2 });
  const before = JSON.stringify(s.get());
  s.importCode('garbage.garbage');
  assert.equal(JSON.stringify(s.get()), before);
});

// ── ADDITIVE, PER §3 ──────────────────────────────────────────────────────

test('§3: progression uses ONE new key and touches no existing one', () => {
  const { store, backend } = fakeBackend({
    'riot.best': '4200',
    'riot.bestWave': '17',
    'riot.bestLevel': '23',
  });
  const s = createProgressStore(backend);
  s.load();
  s.complete('s01', { stars: 3 });
  s.flush();

  assert.equal(store['riot.best'], '4200', 'the old score must be untouched');
  assert.equal(store['riot.bestWave'], '17');
  assert.equal(store['riot.bestLevel'], '23');
  assert.ok(store[`riot.${PROGRESS_KEY}`], 'and the new key exists alongside them');
  // Exactly one new key.
  assert.deepEqual(
    Object.keys(store).sort(),
    ['riot.best', 'riot.bestLevel', 'riot.bestWave', `riot.${PROGRESS_KEY}`].sort(),
  );
});

// ── THE RUN SUMMARY (§3: additive) ─────────────────────────────────────────
//
// C1 replaced the star/course record on the debrief with a plain run number.
// The save shape had to absorb that WITHOUT breaking the §3 promise: an old
// save still parses, a new save keeps its fields, and the writer cannot throw.

test('a save written before runs existed still parses, with zeroed fields', () => {
  const old = JSON.stringify({
    schema: 1,
    courses: { s01: { stars: 2, seen: true } },
    totalStars: 2,
    act: 1,
  });
  const doc = parseProgress(old);
  assert.equal(doc.runs, 0, 'absent runs must read as 0, not undefined');
  assert.equal(doc.best, 0, 'absent best must read as 0, not undefined');
  assert.equal(doc.totalStars, 2, 'and the old fields must survive untouched');
  assert.equal(doc.notice, null, 'an older save is migrated, not flagged corrupt');
});

test('runs and best survive a round trip through storage', () => {
  const saved = JSON.stringify({ schema: 1, courses: {}, totalStars: 0, act: 1, runs: 7, best: 9999 });
  const doc = parseProgress(saved);
  assert.equal(doc.runs, 7);
  assert.equal(doc.best, 9999);
});

test('recordRun counts a run, keeps the high score, and never throws', () => {
  const { backend } = fakeBackend({});
  const s = createProgressStore(backend);
  s.load();

  const first = s.recordRun({ score: 500 });
  assert.equal(first.runs, 1);
  assert.equal(first.best, 500);
  // A WORSE run counts, and must not lower the best.
  const second = s.recordRun({ score: 200 });
  assert.equal(second.runs, 2);
  assert.equal(second.best, 500);
  // Garbage in the run-end path is a zero, not an exception: a throw here would
  // take the debrief with it.
  assert.equal(s.recordRun(null).runs, 3);
  assert.equal(s.recordRun({ score: -40 }).best, 500, 'a negative score cannot set a best');
  assert.equal(s.recordRun({}).runs, 5);
});

// ── THE HIGH-SCORE TABLE (C2) ──────────────────────────────────────────────
//
// Five best runs with dates, kept sorted on write and re-validated on load so a
// hand-edited save cannot put a null where the menu expects a number.

test('the top-5 table keeps the five best, sorted, with dates', () => {
  const { backend } = fakeBackend({});
  const s = createProgressStore(backend);
  s.load();
  for (const [score, at] of [[100, 'a'], [900, 'b'], [500, 'c'], [700, 'd'], [300, 'e'], [800, 'f']]) {
    s.recordRun({ score, at });
  }
  const top = s.get().top;
  assert.deepEqual(top.map((e) => e.score), [900, 800, 700, 500, 300]);
  assert.equal(top.length, TOP_RUNS, 'the table is capped at five');
  assert.ok(top.every((e) => typeof e.at === 'string'), 'every entry carries a date');
  assert.equal(s.get().best, 900);
});

test('a run that scored nothing does not evict a real one', () => {
  const { backend } = fakeBackend({});
  const s = createProgressStore(backend);
  s.load();
  for (const score of [10, 20, 30, 40, 50]) s.recordRun({ score });
  s.recordRun({ score: 0 });
  assert.deepEqual(s.get().top.map((e) => e.score), [50, 40, 30, 20, 10]);
  assert.equal(s.get().runs, 6, 'it still counts as a run');
});

test('a damaged table is repaired on load, not trusted', () => {
  const doc = parseProgress(JSON.stringify({
    schema: 1, courses: {}, top: [null, 7, { score: 'nope' }, { score: 42, at: 'x' }, { score: 99 }],
  }));
  assert.deepEqual(doc.top, [{ score: 99, at: '' }, { score: 42, at: 'x' }]);
});

test('an old save has an empty table rather than no table', () => {
  const doc = parseProgress(JSON.stringify({ schema: 1, courses: {}, totalStars: 0, act: 1 }));
  assert.deepEqual(doc.top, []);
});
