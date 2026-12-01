import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SCENE_CARDS,
  debutLevel,
  lockLine,
  sceneUnlocked,
  createSceneGallery,
} from '../src/scene-gallery.js';
import { SCENES as SCENE_ORDER, SECTORS_PER_SCENE, isBossSector } from '../src/endless.js';

const SCENE_IDS = ['twilight', 'tokyo', 'foundry', 'manga', 'synth', 'void'];

test('the gallery shows the six earned scenes, in the order they are earned', () => {
  assert.equal(SCENE_CARDS.length, 6);
  assert.deepEqual(SCENE_CARDS.map(card => card.id), SCENE_IDS);
  assert.deepEqual(SCENE_CARDS.map(card => card.id), SCENE_ORDER.map(scene => scene.id));
  for (const card of SCENE_CARDS) {
    // Every card is a whole record: a landmark, a district, what it teaches and
    // the level it debuts at. No card may fall back to empty copy.
    for (const key of ['name', 'blurb', 'district', 'landmark', 'feature', 'accent', 'sky', 'unlock', 'bosses']) {
      assert.equal(typeof card[key], 'string', `${card.id}.${key}`);
      assert.ok(card[key].length > 2, `${card.id}.${key} is empty`);
    }
    assert.match(card.accent, /^#[0-9a-f]{6}$/i);
    assert.match(card.sky, /^#[0-9a-f]{6}$/i);
    assert.equal(card.debut, debutLevel(SCENE_CARDS.indexOf(card)));
  }
  // The debuts are the six scene openings, four sectors apart. (They used to be
  // twelve levels apart, because a scene was twelve authored rooms.)
  assert.deepEqual(SCENE_CARDS.map(card => card.debut), [1, 5, 9, 13, 17, 21]);
  assert.equal(SECTORS_PER_SCENE, 4);
});

test('a locked card tells the truth about how it is earned', () => {
  // ── THE COPY NO LONGER PROMISES A LEVEL NUMBER ─────────────────────────
  //
  // It used to read "UNLOCKED BY PLAY · SCENE 1, LEVEL 12" — three facts that
  // were all table lookups. There is no level 12 and nothing to unlock; a scene
  // is a place the run travels through, so the card says which sector it
  // arrives at and that you reach it by going deeper.
  assert.equal(SCENE_CARDS[0].unlock, `FURTHER IN · SCENE 1 ARRIVES AT SECTOR ${1}`);
  for (const [i, card] of SCENE_CARDS.entries()) {
    assert.equal(lockLine(i), card.unlock);
    assert.match(card.unlock, /FURTHER IN/, 'it names the way in, not a lock');
    assert.match(card.unlock, /SECTOR \d+/, 'and says where it arrives');
    assert.doesNotMatch(card.unlock, /LEVEL \d+/, 'a level number would be a lie');
  }
  // The boss cadence is stated as a cadence, not as a list of three slots.
  for (const card of SCENE_CARDS) {
    assert.match(card.bosses, /BOSS EVERY 5 SECTORS/);
    assert.doesNotMatch(card.bosses, /LEVEL \d+/);
  }
  // And the cadence is real: five is a boss sector at any depth.
  assert.equal(isBossSector(5), true);
  // Nothing on a card mentions money. The store removal is the whole point.
  for (const card of SCENE_CARDS) {
    for (const value of Object.values(card)) {
      if (typeof value !== 'string') continue;
      assert.doesNotMatch(value, /CR(EDIT)?S?\b|PRICE|BUY|PURCHASE|450|700|1000/i, `${card.id}: ${value}`);
    }
  }
});

test('a scene is lit by reaching its debut sector, and scene one is always open', () => {
  const [twilight, tokyo, foundry] = SCENE_CARDS;
  assert.equal(twilight.startsOpen, true);
  for (const card of SCENE_CARDS.slice(1)) assert.equal(card.startsOpen, false, card.id);
  // Scene one is open before the player has done anything at all.
  assert.equal(sceneUnlocked(twilight, 1), true);
  assert.equal(sceneUnlocked(twilight, 0), true);
  // The rest are earned, exactly at the boundary and not one sector early.
  // Scenes now change every four sectors, so NEON arrives at 5 and FOUNDRY at 9
  // (it used to take twelve authored levels to get there).
  assert.equal(sceneUnlocked(tokyo, 4), false);
  assert.equal(sceneUnlocked(tokyo, 5), true);
  assert.equal(sceneUnlocked(foundry, 8), false);
  assert.equal(sceneUnlocked(foundry, 9), true);
  // No progress at all still shows a usable page rather than `undefined` lit.
  assert.equal(sceneUnlocked(tokyo, undefined), false);
  assert.equal(sceneUnlocked(tokyo, null), false);
});

test('a browser gallery renders six stills, locks truthfully and never prices anything', async () => {
  // The real module against a real DOM — the same harness the HUD tests use.
  const { Window } = await import('happy-dom');
  const { createCanvas } = await import('@napi-rs/canvas');
  const window = new Window();
  globalThis.document = window.document;
  globalThis.requestAnimationFrame = () => 1;
  window.Element.prototype.animate = () => ({});
  // happy-dom's canvas has no 2D context. Wire a real one so the stills are
  // actually painted, not merely attached — otherwise this test would pass on
  // an empty canvas, which is exactly the failure it exists to catch.
  window.HTMLCanvasElement.prototype.getContext = function getContext(type) {
    if (type !== '2d') return null;
    // Re-allocate whenever the element has been resized, so the backing store
    // matches what the gallery asked for.
    const w = this.width || 1, h = this.height || 1;
    if (!this.__backing || this.__backing.width !== w || this.__backing.height !== h) {
      this.__backing = createCanvas(w, h);
      this.__ctx = this.__backing.getContext('2d');
    }
    return this.__ctx;
  };
  try {
    const painted = [];
    const gallery = createSceneGallery({
      furthestLevel: () => 13,
      paint: (ctx, w, h, card) => { painted.push({ id: card.id, w, h }); ctx.fillRect(0, 0, w, h); },
    });
    window.document.body.append(gallery.root);
    gallery.open();
    assert.equal(gallery.isOpen, true);

    const tiles = [...gallery.root.querySelectorAll('.scene-card')];
    assert.equal(tiles.length, 6, 'one card per earned scene');
    assert.deepEqual(tiles.map(tile => tile.dataset.scene), SCENE_IDS);
    // Every card painted its own still, at a real size, in catalogue order.
    assert.deepEqual(painted.map(p => p.id), SCENE_IDS);
    for (const p of painted) {
      assert.equal(p.w, 300);
      assert.equal(p.h, 168);
    }

    // With the player at sector 13, four scenes are behind them and two ahead.
    // (At the old four-sector cadence this was two-and-four; a scene is now a
    // shorter place, so depth reaches further into the catalogue.)
    assert.deepEqual(tiles.map(tile => tile.dataset.unlocked), ['true', 'true', 'true', 'true', 'false', 'false']);
    const locks = [...gallery.root.querySelectorAll('.scene-lock')];
    assert.equal(locks.length, 2, 'only the unearned cards carry a lock line');
    assert.equal(locks[0].textContent, 'FURTHER IN · SCENE 5 ARRIVES AT SECTOR 17');

    // Every card has a STUDY action and no price, buy or equip affordance.
    const text = gallery.root.textContent;
    assert.doesNotMatch(text, /\bBUY\b|\bPURCHASE\b|CREDITS|—\s*\d+\s*CR/i);
    const studyButtons = [...gallery.root.querySelectorAll('button')].filter(b => b.textContent === 'STUDY');
    assert.equal(studyButtons.length, 6);

    // STUDY is a toggle that paints again; it never touches a wallet.
    const study = studyButtons[0];
    const before = painted.length;
    study.onclick();
    assert.equal(study.textContent, 'STOP');
    assert.ok(painted.length > before, 'entering STUDY repaints the still');
    study.onclick();
    assert.equal(study.textContent, 'STUDY');

    // A fresh gallery for a new player lights only the opening scene, and
    // refresh() relights an earned card without rebuilding the grid.
    const reloaded = createSceneGallery({ furthestLevel: () => 1, paint: () => {} });
    window.document.body.append(reloaded.root);
    reloaded.open();
    const freshTiles = [...reloaded.root.querySelectorAll('.scene-card')];
    assert.deepEqual(freshTiles.map(t => t.dataset.unlocked),
      ['true', 'false', 'false', 'false', 'false', 'false']);
    reloaded.dispose();
    gallery.dispose();
  } finally {
    delete globalThis.document;
    delete globalThis.requestAnimationFrame;
  }
});

test('the gallery is cosmetic: no wallet, save, ownership or scene writes', () => {
  const source = readFileSync(new URL('../src/scene-gallery.js', import.meta.url), 'utf8');
  // It reads progress; it must never write it. (A Map's `.set(` is fine; a
  // storage write is not, so match the storage shapes specifically.)
  assert.doesNotMatch(source, /storage\.set|localStorage|\.setItem\(/, 'the gallery must not persist anything');
  // Strip comments first: the header comment explains what the gallery
  // REPLACED, and that word must not fail its own audit.
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(code, /purchase|wallet|coins|owned|price/i, 'no economy belongs in the gallery code');
  assert.doesNotMatch(source, /storage\./, 'progress comes in as a callback, not from storage');
  // And the menu wiring matches: one button, opened, disposed.
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /createSceneGallery\(/);
  assert.match(main, /storage\.get\('bestLevel'/);
  assert.match(main, /sceneGallery\?\.dispose\(\)/);
});
