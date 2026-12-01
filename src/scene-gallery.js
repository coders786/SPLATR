/**
 * THE SCENE GALLERY — what replaced the world purchase.
 *
 * The store used to sell six arena skins for 3 000 CR. They are gone (plan
 * Part 6): a scene is now what you clear twelve levels to reach, not something
 * you buy, and nothing in here prices, equips or persists ownership. What is
 * left is the six paintings the art pass already built, shown honestly — each
 * card says which scene it is, what that scene teaches, and the level it
 * debuts at.
 *
 * Deliberately dumb: no run state, no currency, no save. The one thing it reads
 * is the player's furthest level, and only to decide whether a card is lit.
 */
import { SCENES as SCENE_ORDER, SECTORS_PER_SCENE, isBossSector } from './endless.js';
import { WORLD_GUIDES } from './world-guide.js';

// ── SCENES ARE PLACES IN A RUN, NOT CHAPTERS IN A PROGRAMME ──────────────
//
// These three helpers named levels: `debutLevel` was "scene 2 begins at level
// 13", `lockLine` said "unlocked by play, level 12", and `sceneBossLine` said
// "3 bosses, ends level 12". Every one of those numbers came from a 72-row
// table, and none of them means anything on a run that has no end.
//
// What is still true is the ORDER: the sixth palette arrives after the fifth.
// So the card says which sector the palette first appears at, and that it is a
// place you travel through rather than a chapter you finish.

/** The sector a scene first appears at: 1, 5, 9, 13, 17, 21. */
export const debutLevel = (index) => index * SECTORS_PER_SCENE + 1;

/** What the card says while the scene is still out of reach. */
export const lockLine = (index) => `FURTHER IN · SCENE ${index + 1} ARRIVES AT SECTOR ${debutLevel(index)}`;

/** How a scene's boss cadence reads on the card. */
export const sceneBossLine = (index) => {
  const first = Array.from({ length: 40 }, (_, i) => debutLevel(index) + i).find(isBossSector);
  return `BOSS EVERY 5 SECTORS · FIRST AT ${first}`;
};

/**
 * The six cards, in earned order. Pure data — no DOM, no canvas — so the copy
 * can be tested without a browser.
 */
export const SCENE_CARDS = Object.freeze(SCENE_ORDER.map((scene, index) => Object.freeze({
  id: scene.id,
  name: scene.name,
  blurb: scene.blurb,
  district: WORLD_GUIDES[scene.id].district,
  landmark: WORLD_GUIDES[scene.id].name,
  feature: WORLD_GUIDES[scene.id].feature,
  accent: WORLD_GUIDES[scene.id].accent,
  sky: WORLD_GUIDES[scene.id].sky,
  debut: debutLevel(index),
  unlock: lockLine(index),
  bosses: sceneBossLine(index),
  // Scene 1 is open from the first launch; the rest are earned.
  startsOpen: index === 0,
})));

/** A card is lit when the player has reached that scene's debut level. */
export const sceneUnlocked = (card, furthestLevel = 1) =>
  card.startsOpen || Number(furthestLevel) >= card.debut;

/**
 * Build the gallery dialog.
 *
 * @param {object} options
 * @param {() => number} options.furthestLevel  reads progress (a save, not the run)
 * @param {(ctx, w, h, scene) => void} options.paint  paints one still
 * @param {(accent: string, sky: string) => void} [options.tint]  optional CSS hook
 * @param {() => boolean} [options.motion]  reduced-motion gate for STUDY
 */
export function createSceneGallery({ furthestLevel = () => 1, paint, tint, motion = () => true } = {}) {
  const document = globalThis.document;
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const root = el('dialog', 'scene-gallery');
  root.setAttribute('aria-label', 'Scene gallery');
  root.innerHTML = '<header><div><small>EARNED, NOT BOUGHT</small><h2>SCENES</h2>'
    + '<p>Twelve levels per scene. The break at level 12 is how you move on.</p></div></header>';

  const grid = el('div', 'scene-grid');
  root.append(grid);

  const footer = el('p', 'scene-gallery-note',
    'Scenes are not for sale. Clear twelve levels to reach the next one.');
  root.append(footer, Object.assign(el('button', 'choice quiet', 'BACK'), {
    onclick: () => root.close(),
  }));

  let frames = 0, disposed = false, painting = false;
  /** card element lookup, so a repaint can relight without rebuilding nodes */
  const cards = new Map();

  function paintCard(card, canvas) {
    if (!canvas || typeof paint !== 'function') return;
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return;
    canvas.width = 300;
    canvas.height = 168;
    try {
      paint(ctx, canvas.width, canvas.height, card);
    } catch {
      // A still that fails to paint must not take the menu down with it.
    }
  }

  function build() {
    grid.replaceChildren();
    cards.clear();
    const level = Number(furthestLevel()) || 1;
    for (const card of SCENE_CARDS) {
      const unlocked = sceneUnlocked(card, level);
      const tile = el('article', 'scene-card');
      tile.dataset.scene = card.id;
      tile.dataset.unlocked = String(unlocked);
      tile.setAttribute('aria-label', `${card.name} — ${card.landmark}${unlocked ? '' : `, locked`}`);

      const canvas = document.createElement('canvas');
      canvas.className = 'scene-still';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `${card.landmark}, ${card.district}`);
      paintCard(card, canvas);

      const copy = el('div', 'scene-copy');
      copy.append(
        el('small', 'scene-district', `${card.district} · SECTOR ${card.debut}`),
        el('h3', '', card.name),
        el('p', 'scene-feature', card.feature),
        el('p', 'scene-blurb', card.blurb),
        el('p', 'scene-bosses', card.bosses),
      );

      if (!unlocked) copy.append(el('p', 'scene-lock', card.unlock));

      // STUDY is free, always: a four-second still of the backdrop, no combat,
      // no pricing. It is the old world demo minus the shop around it.
      const study = el('button', 'choice quiet', 'STUDY');
      study.setAttribute('aria-label', `Study ${card.name}`);
      let studying = false;
      study.onclick = () => {
        studying = !studying;
        tile.dataset.study = String(studying);
        study.textContent = studying ? 'STOP' : 'STUDY';
        if (studying) paintCard(card, canvas);
      };
      copy.append(study);

      tile.append(canvas, copy);
      grid.append(tile);
      cards.set(card.id, tile);
      if (typeof tint === 'function') tint(card.accent, card.sky);
    }
  }

  root.addEventListener('close', () => { disposed = true; });
  return {
    root,
    open() {
      disposed = false;
      frames = 0;
      build();
      root.showModal();
    },
    close() { root.close(); },
    /** Relight the cards without rebuilding (progress changed mid-session). */
    refresh() {
      const level = Number(furthestLevel()) || 1;
      for (const card of SCENE_CARDS) {
        const tile = cards.get(card.id);
        if (!tile) continue;
        const unlocked = sceneUnlocked(card, level);
        tile.dataset.unlocked = String(unlocked);
        const lock = tile.querySelector('.scene-lock');
        if (unlocked && lock) lock.remove();
        else if (!unlocked && !lock) {
          tile.querySelector('.scene-copy')?.append(el('p', 'scene-lock', card.unlock));
        }
      }
    },
    /** The STUDY loop: one repaint every few frames while a card is studying. */
    tick() {
      if (disposed || painting || !motion()) return;
      if (![...cards.values()].some(tile => tile.dataset.study === 'true')) return;
      painting = true;
      try {
        frames++;
        for (const card of SCENE_CARDS) {
          const tile = cards.get(card.id);
          if (tile?.dataset.study !== 'true') continue;
          paintCard(card, tile.querySelector('canvas'));
        }
      } finally { painting = false; }
    },
    dispose() { disposed = true; root.remove?.(); },
    get isOpen() { return !!root.open; },
    get frameCount() { return frames; },
  };
}
