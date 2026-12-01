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
  recordCourse, unlocked, createProgressStore,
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

test('§14 PR3: the unlock rule reads the record', () => {
  const { backend } = fakeBackend();
  const s = createProgressStore(backend);
  s.load();

  // Nothing cleared: 1-3 are open, 4 is not.
  assert.equal(unlocked(s.get(), 1, 0), true);
  assert.equal(unlocked(s.get(), 3, 0), true);
  assert.equal(unlocked(s.get(), 4, 0), false);

  // Two of the first three cleared opens 4.
  s.complete('s01', { stars: 1 });
  s.complete('s02', { stars: 1 });
  assert.equal(unlocked(s.get(), 4, 0), true);
  assert.equal(unlocked(s.get(), 5, 0), false, '5 needs two of 2-4');
});

test('§14 PR3: the finale needs the 4 and 8 beats AND the star gate', () => {
  const { backend } = fakeBackend();
  const s = createProgressStore(backend);
  s.load();
  for (const id of ['s01', 's02', 's03', 's04', 's05', 's06', 's07', 's08']) {
    s.complete(id, { stars: 1 });
  }
  assert.equal(unlocked(s.get(), 12, 8), false, 'the star gate must bind');
  assert.equal(unlocked(s.get(), 12, 14), true, 'beats + gate opens the finale');
});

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
