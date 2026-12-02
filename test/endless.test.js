// ── ENDLESS: there is no level ──────────────────────────────────────────────
//
// The concept of levels was deleted on request. `level-plan.js`'s seventy-two
// authored rows, the ATLAS, `bestLevel` and every slot table are gone; what
// remains is `src/endless.js`, where every quantity is a pure function of how
// many sectors a run has cleared.
//
// These tests exist because the properties that make an endless run WORK are
// the same properties a table used to guarantee by enumerating all 72 rows. A
// function that is total, monotone and unbounded cannot be checked by reading a
// table any more, so it is checked by probing the function — including far past
// where any player will go.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SECTORS_PER_ELEMENT, SECTORS_PER_WORLD,
  depthOf, sceneAt, sceneIdAt, lapAt,
  elementAt, vocabularyAt, shapeAt, threatAt,
  isBossSector, bossAt, nameAt, depthLabel,
} from '../src/endless.js';
import { ELEMENTS } from '../src/course.js';

test('every query is TOTAL: a thousand sectors deep, nothing returns nothing', () => {
  // The old system could not answer past 72 without wrapping to a table row it
  // had already used. An endless run must answer at ANY depth, and the failure
  // mode if it does not is a crash a player reaches by playing well.
  for (const n of [1, 2, 12, 72, 73, 500, 5000, 100000]) {
    assert.ok(sceneAt(n)?.id, `scene at ${n}`);
    assert.ok(elementAt(n)?.id, `element at ${n}`);
    assert.ok(vocabularyAt(n).length > 0, `vocabulary at ${n}`);
    const s = shapeAt(n);
    assert.ok(Number.isInteger(s.climb) && s.climb > 0, `climb at ${n}`);
    assert.ok(Number.isInteger(s.run) && s.run > 0, `run at ${n}`);
    assert.ok(Number.isFinite(threatAt(n)) && threatAt(n) >= 1, `threat at ${n}`);
    assert.equal(typeof nameAt(n), 'string');
    assert.ok(nameAt(n).length > 0);
  }
});

test('degenerate depth never produces a broken sector', () => {
  // A run can be asked for sector 0 or a float by a save file or a UI slip. The
  // answer must be a usable sector, never NaN, never empty.
  for (const bad of [0, -5, 1.7, NaN, undefined, null, '3']) {
    const s = shapeAt(bad);
    assert.ok(s.sector >= 1, `sector for ${String(bad)}`);
    assert.ok(Number.isFinite(s.climb), `climb for ${String(bad)}`);
    assert.ok(vocabularyAt(bad).length > 0);
    assert.equal(depthOf(bad) >= 1, true);
  }
});

test('the vocabulary only ever grows — a lap must never take verbs away', () => {
  // MEASURED BUG: the first implementation wrapped the kit with the element lap,
  // so sector 13 owned `[spine]` and every verb the player had earned was gone.
  // This walks the first hundred sectors and asserts the set never shrinks.
  let previous = 0;
  for (let n = 1; n <= 100; n += 1) {
    const owned = vocabularyAt(n).length;
    assert.ok(owned >= previous,
      `sector ${n} owns ${owned} verbs but sector ${n - 1} owned ${previous}`);
    previous = owned;
  }
  assert.equal(previous, ELEMENTS.length, 'all six are owned by sector 11');
});

test('the element laps, and a lap is an emphasis change not a wipe', () => {
  // One verb every two sectors, six verbs, then back to the first.
  assert.equal(elementAt(1).id, 'spine');
  assert.equal(elementAt(3).id, 'rail');
  assert.equal(elementAt(5).id, 'launch');
  assert.equal(elementAt(11).id, 'crucible');
  assert.equal(elementAt(13).id, 'spine', 'the lap returns to the first verb');
  assert.equal(elementAt(25).id, 'spine', 'and keeps returning');
  // The lap is full length, so two sectors per element, six elements.
  assert.equal(ELEMENTS.length * SECTORS_PER_ELEMENT, 12);
  // ...and by the time it laps, the player still owns everything.
  assert.equal(vocabularyAt(13).length, ELEMENTS.length);
});

// The worlds are BACK, and they cycle. A run travels six of them, four sectors
// each, then laps. The query is total at any depth -- that was the one property
// the single-arena period did preserve, and it still holds.
test('the world cycles through all six and comes back', () => {
  const ids = [];
  for (let n = 1; n <= SECTORS_PER_WORLD * 6; n += 1) {
    const id = sceneIdAt(n);
    if (ids[ids.length - 1] !== id) ids.push(id);
  }
  assert.equal(ids.length, 6, 'every world is visited');
  assert.equal(sceneIdAt(1), sceneIdAt(1 + SECTORS_PER_WORLD * 6), 'and the cycle repeats');
  assert.equal(lapAt(1), 1);
  assert.equal(lapAt(SECTORS_PER_WORLD * 6 + 1), 2);
});

test('every sector at any depth resolves to a real world', () => {
  for (const n of [1, 7, 24, 25, 100, 1000, 100000]) {
    const w = sceneAt(n);
    assert.equal(typeof w.id, 'string');
    assert.equal(typeof w.gravity, 'number', 'a world is rules, not just a name');
    assert.ok(w.gravity > 0 && w.spring > 0);
  }
});

test('the course shape climbs then saturates inside what the box can carry', () => {
  // The course box is finite, so climb and run must saturate rather than grow
  // without bound — a 2752 px route cannot carry more than six legal hops, and
  // an illegal jump is a far worse failure than a plateau.
  assert.ok(shapeAt(1).climb < shapeAt(12).climb, 'a deep sector climbs more');
  assert.ok(shapeAt(1).run <= shapeAt(12).run, 'and runs at least as long');
  // Saturated, and STILL saturated much deeper — never exceeding the caps.
  for (let n = 20; n <= 400; n += 7) {
    assert.ok(shapeAt(n).climb <= 6, `climb cap at ${n}`);
    assert.ok(shapeAt(n).run <= 8, `run cap at ${n}`);
  }
  assert.equal(shapeAt(400).climb, 6);
});

test('threat is the one quantity that does not saturate, so a run can end', () => {
  assert.equal(threatAt(1), 1);
  let previous = 0;
  for (let n = 1; n <= 200; n += 1) {
    const t = threatAt(n);
    assert.ok(t > previous, `threat must rise at ${n}`);
    previous = t;
  }
  assert.ok(threatAt(200) > 20, 'a deep run is genuinely lethal');
});

test('a boss is a cadence, not a slot in a table', () => {
  // No BOSS_LEVELS array. Every fifth sector, at any depth, with no table to
  // run out of.
  for (const n of [5, 10, 15, 500, 5000]) {
    assert.equal(isBossSector(n), true, `sector ${n} raises a boss`);
    assert.ok(bossAt(n), `sector ${n} names one`);
  }
  for (const n of [1, 4, 6, 9, 11, 499]) {
    assert.equal(isBossSector(n), false, `sector ${n} does not`);
    assert.equal(bossAt(n), null);
  }
});

test('the name is composed from the sector, not looked up in a table', () => {
  const name = nameAt(14);
  assert.match(name, /^SECTOR 14/);
  // Sector 14 is the `spine` lap played in the one arena -- the name says both.
  assert.match(name, /SPINE/, 'it names the verb');
  assert.match(name, /INK DISTRICT/, 'it names the place');
  assert.ok(!/^LEVEL 14$/.test(name), 'and it is not a level number');
  // With one arena, two sectors still read differently because the VERB
  // changes even though the place does not.
  assert.notEqual(nameAt(1), nameAt(5));
});

test('depth is presented without a total, because there is no end', () => {
  assert.equal(depthLabel(1), '01');
  assert.equal(depthLabel(9), '09');
  assert.equal(depthLabel(1234), '1234', 'it does not clamp to a made-up cap');
});
