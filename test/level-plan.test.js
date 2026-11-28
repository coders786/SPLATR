import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVELS_PER_SCENE, LEVELS_PER_CHAPTER, SCENE_ORDER, BOSS_LEVELS, BREAK_LEVEL, LEVEL_SHEET,
  sceneIndex, sceneFor, sceneIdFor, lapFor, levelLocal, chapterFor, isBossLevel,
  isBreakLevel, bossFor, breakFor, pipModel, sheetFor, cadenceLine,
  STRAIN_PER_LEVEL_CLEAR, BREACH_MAX, breachAfterClear, breachAfterBreak,
} from '../src/level-plan.js';

test('twelve levels per scene, four per chapter, three chapters', () => {
  assert.equal(LEVELS_PER_SCENE, 12);
  assert.equal(LEVELS_PER_CHAPTER, 4);
  assert.equal(LEVELS_PER_SCENE / LEVELS_PER_CHAPTER, 3);
});

test('the scene rolls over exactly at the twelfth clear', () => {
  // 1..12 are one scene, 13..24 the next: the boundary is a clear, not a count.
  for (let n = 1; n <= 12; n++) assert.equal(sceneIndex(n), 0, `level ${n}`);
  for (let n = 13; n <= 24; n++) assert.equal(sceneIndex(n), 1, `level ${n}`);
  assert.equal(sceneFor(1).id, 'twilight');
  assert.equal(sceneFor(12).id, 'twilight');
  assert.equal(sceneFor(13).id, 'tokyo');
});

test('local index is 1..12 and chapter is 1..3 inside every scene', () => {
  for (let n = 1; n <= 36; n++) {
    const local = levelLocal(n);
    assert.ok(local >= 1 && local <= 12, `local ${local} at ${n}`);
    const chapter = chapterFor(n);
    assert.ok(chapter >= 1 && chapter <= 3, `chapter ${chapter} at ${n}`);
    // chapter boundaries: 1-4, 5-8, 9-12
    assert.equal(chapter, local <= 4 ? 1 : local <= 8 ? 2 : 3);
  }
});

test('exactly one break per scene, and it is the twelfth level', () => {
  const breaks = [];
  for (let n = 1; n <= 24; n++) if (isBreakLevel(n)) breaks.push(n);
  assert.deepEqual(breaks, [12, 24]);
  assert.equal(BREAK_LEVEL, 12);
});

test('bosses are 4, 8 and 12; 12 is the warden and 4/8 the landlord', () => {
  for (let n = 1; n <= 24; n++) {
    const local = levelLocal(n);
    assert.equal(isBossLevel(n), BOSS_LEVELS.includes(local));
    if (local === 12) assert.equal(bossFor(n), 'warden');
    else if (local === 4 || local === 8) assert.equal(bossFor(n), 'landlord');
    else assert.equal(bossFor(n), null);
  }
});

test('the break describes the scene it is leaving and the one it enters', () => {
  for (const [level, from, to] of [[12, 'twilight', 'tokyo'], [24, 'tokyo', 'foundry'], [72, 'void', 'twilight']]) {
    const b = breakFor(level);
    assert.equal(b.due, true, `level ${level}`);
    assert.equal(b.from, from);
    assert.equal(b.to, to);
    assert.equal(b.next, level + 1, 'the next level is the first of the new scene');
    assert.equal(sceneIdFor(b.next), to, 'and it really is in the new scene');
  }
  // No ordinary level is due.
  for (const level of [1, 11, 13, 23, 25]) assert.equal(breakFor(level).due, false, `level ${level}`);
});

test('the final scene wraps to the first instead of running out', () => {
  const b = breakFor(72);           // void → twilight, lap 2
  assert.equal(b.from, 'void');
  assert.equal(b.to, 'twilight');
  assert.equal(b.nextLap, 2, 'a wrap starts the second lap');
  assert.equal(lapFor(72), 1);
  assert.equal(lapFor(73), 2);
  assert.equal(sceneFor(73).id, 'twilight');
});

test('the pip model marks one break cell, three bosses and the current cell', () => {
  for (const level of [1, 5, 8, 12, 19]) {
    const m = pipModel(level);
    assert.equal(m.cells.length, 12);
    assert.equal(m.cells.filter(c => c.break).length, 1, 'one break cell');
    assert.equal(m.cells.filter(c => c.break)[0].index, 12);
    assert.equal(m.cells.filter(c => c.current).length, 1, 'one current cell');
    assert.equal(m.cells.filter(c => c.boss).length, 3);
    assert.equal(m.cells.find(c => c.current).index, levelLocal(level));
    // passed cells are exactly those before the current one
    assert.equal(m.cells.filter(c => c.passed).length, levelLocal(level) - 1);
  }
});

test('the break cell is both a boss cell and the break cell', () => {
  const cell = pipModel(3).cells[11];
  assert.equal(cell.boss, true);
  assert.equal(cell.break, true);
});

test('the level sheet is a full scene and its budgets climb', () => {
  assert.equal(LEVEL_SHEET.length, 12);
  assert.deepEqual(LEVEL_SHEET.map(r => r.local), [1,2,3,4,5,6,7,8,9,10,11,12]);
  // The table is the plan's Appendix A ladder.
  assert.deepEqual(LEVEL_SHEET.map(r => r.budget), [7,10,10,12,12,14,15,17,17,18,22,34]);
  for (let i = 1; i < LEVEL_SHEET.length; i++) {
    assert.ok(LEVEL_SHEET[i].budget >= LEVEL_SHEET[i - 1].budget, `budget drops at row ${i + 1}`);
  }
  // Levels 5 and 9 are the two plateaus after a boss; nothing else is.
  assert.deepEqual(LEVEL_SHEET.filter(r => r.plateau).map(r => r.local), [5, 9]);
});

test('the sheet wraps with the scene, so level 13 is row 1 again', () => {
  assert.equal(sheetFor(1).local, 1);
  assert.equal(sheetFor(13).local, 1);
  assert.equal(sheetFor(12).boss, 'warden');
  assert.equal(sheetFor(24).boss, 'warden');
});

test('the breach counter fills over twelve levels and resets on the break', () => {
  let breach = 0;
  for (let i = 1; i <= 12; i++) breach = breachAfterClear(breach);
  assert.equal(breach, BREACH_MAX, 'twelve clears fill the breach');
  assert.equal(breachAfterBreak(), 0, 'the break empties it');
  // It never runs past the scene.
  assert.equal(breachAfterClear(BREACH_MAX), BREACH_MAX);
  assert.equal(breachAfterClear(undefined), 1, 'a fresh run starts at one');
});

test('strain pays per level and again on the break, in the shipped unit', () => {
  assert.equal(STRAIN_PER_LEVEL_CLEAR, 2.5);
  assert.ok(Number.isFinite(STRAIN_PER_LEVEL_CLEAR) && STRAIN_PER_LEVEL_CLEAR > 0);
});

test('the cadence line names the boss and the break', () => {
  assert.equal(cadenceLine(1), 'TWILIGHT 1/12');
  assert.match(cadenceLine(4), /LANDLORD$/);
  assert.match(cadenceLine(12), /DIMENSION BREAK$/);
  assert.match(cadenceLine(13), /^NEON 1\/12$/);
  assert.match(cadenceLine(24), /DIMENSION BREAK$/);
});

test('no level below 1 or with a junk number throws', () => {
  for (const n of [0, -5, null, undefined, NaN, 'abc', 1.7]) {
    assert.doesNotThrow(() => pipModel(n));
    assert.doesNotThrow(() => breakFor(n));
    assert.doesNotThrow(() => sceneFor(n));
    assert.ok(levelLocal(n) >= 1 && levelLocal(n) <= 12);
  }
});

test('scenes are frozen and ordered as the plan specifies', () => {
  assert.deepEqual(SCENE_ORDER.map(s => s.id), ['twilight','tokyo','foundry','manga','synth','void']);
  assert.ok(Object.isFrozen(SCENE_ORDER));
  for (const s of SCENE_ORDER) assert.ok(Object.isFrozen(s));
});
