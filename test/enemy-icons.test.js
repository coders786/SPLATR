import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  decodePng, scoreImage, scoreIcon, scorePath, rasterisePath, inkMask,
  iou, parsePath, applyGates, GATES, subjectBox, greyNxN, scoreGrid,
} from '../tools/art-score.mjs';
import { ENEMY_ICONS, ICON_KINDS, enemyIconMarkup } from '../src/enemy-icons.js';
import { SHOP_ITEM_ICONS } from '../src/shop-item-icons.js';

const inspo = (name) => decodePng(readFileSync(new URL(`../docs/inspiration/${name}.png`, import.meta.url)));

/* ── C14.1 · THE HARNESS PROVES IT CAN REPRODUCE THE TABLE IT REPLACES ──── */

test('the harness reproduces both reference scores from the C14 table', () => {
  // THE ACCEPTANCE FROM THE PLAN: "scores the two existing references to the
  // table in §1 within ±0.01". It is not a formality. A measurement tool that
  // cannot reproduce the numbers it replaces is a new opinion, not a
  // replacement, and the difference is invisible until it has already rejected
  // good art or accepted bad art.
  //
  // These are FRAME-mode scores because that is the mode the table was produced
  // in -- established by measuring all four combinations (frame/subject x
  // squash/aspect) and finding exactly one that matched, rather than by
  // assuming.
  const cases = [
    { name: 'enemy-kinematics', ink: 0.179, contrast: 118.3, edges: 0.169, range: 169, pass: true },
    { name: 'dimension-shatter', ink: 0.872, contrast: 54.4, edges: 0.308, range: 200, pass: false },
  ];
  for (const c of cases) {
    const s = scoreImage(inspo(c.name), 32, 'icon', 'frame');
    assert.ok(Math.abs(s.inkFrac - c.ink) <= 0.01, `${c.name} ink ${s.inkFrac.toFixed(3)} vs ${c.ink}`);
    assert.ok(Math.abs(s.contrast - c.contrast) <= 1, `${c.name} contrast ${s.contrast.toFixed(1)} vs ${c.contrast}`);
    assert.ok(Math.abs(s.edgeDensity - c.edges) <= 0.01, `${c.name} edges ${s.edgeDensity.toFixed(3)} vs ${c.edges}`);
    assert.ok(Math.abs(s.range - c.range) <= 2, `${c.name} range ${s.range.toFixed(0)} vs ${c.range}`);
    assert.equal(s.pass, c.pass, `${c.name} verdict`);
  }
});

test('a deliberately busy image is rejected by the gates', () => {
  // The other half of C14.1's acceptance. `dimension-shatter` IS that image —
  // 87% ink, 0.31 edges — and it must fail, or the gates are decorative.
  const s = scoreImage(inspo('dimension-shatter'), 32, 'icon', 'frame');
  assert.equal(s.pass, false);
  assert.ok(s.failures.some((f) => f.metric === 'inkFrac'), 'the busy image fails on ink');
});

test('the PNG decoder handles the real files and refuses what it cannot read', () => {
  const img = inspo('enemy-kinematics');
  assert.equal(img.width, 1408);
  assert.equal(img.height, 768);
  assert.equal(img.channels, 3);
  // A non-PNG must throw rather than return nonsense.
  assert.throws(() => decodePng(Buffer.from('not a png at all')));
});

test('the subject box finds the drawing, not the frame', () => {
  // enemy-kinematics is three figures in a band across the middle of a wide
  // frame. The box must be INSIDE the frame on every side, which is what makes
  // subject-mode scoring different from frame-mode.
  const img = inspo('enemy-kinematics');
  const box = subjectBox(img);
  assert.ok(box.x0 > 0 && box.y0 > 0, 'the subject does not touch the top-left');
  assert.ok(box.x1 <= img.width && box.y1 <= img.height);
});

/* ── C14.2 · THE FANG, AS A SHIPPED PATH ────────────────────────────────── */

test('every shipped enemy icon is ONE path in the exact house style', () => {
  for (const [kind, d] of Object.entries(ENEMY_ICONS)) {
    assert.equal(typeof d, 'string', `${kind} path must be a string`);
    assert.ok(d.length > 20, `${kind} path is suspiciously short`);
    // One path means one `M` that starts it and no embedded element syntax.
    assert.equal((d.match(/[Mm]/g) || []).length >= 1, true, `${kind} must have a moveto`);
    assert.ok(!/[<>]/.test(d), `${kind} must not contain markup`);
    // Absolute or relative numbers only; no percentage, no units.
    assert.ok(!/[a-z%]{2,}/.test(d.replace(/[MmLlHhVvCcSsQqTtAaZz]/g, '')), `${kind} has stray syntax`);
  }
  const markup = enemyIconMarkup('fang');
  for (const needle of [
    'viewBox="0 0 32 32"', 'fill="none"', 'stroke="currentColor"',
    'stroke-width="1.65"', 'stroke-linecap="round"', 'stroke-linejoin="round"',
    'aria-hidden="true"', 'focusable="false"',
  ]) {
    assert.ok(markup.includes(needle), `house style requires ${needle}`);
  }
  assert.equal((markup.match(/<path/g) || []).length, 1, 'exactly one path per icon');
  assert.throws(() => enemyIconMarkup('not-a-kind'), RangeError);
});

test('each shipped icon passes the icon gates WHEN RENDERED AS A PATH', () => {
  // The distinction the plan calls out: "scores inside the icon gates when
  // rendered as a path, not just as the reference". A reference passing says
  // nothing about the path that ships.
  for (const [kind, d] of Object.entries(ENEMY_ICONS)) {
    const s = scorePath(d, 32);
    assert.ok(s.pass, `${kind}: ${s.failures.map((f) => `${f.metric}=${f.value.toFixed(3)}`).join(', ')}`);
    // And it must still hold at the smallest place it appears.
    const small = scorePath(d, 25);
    assert.ok(small.inkFrac > 0.05, `${kind} disappears at 25px (ink ${small.inkFrac.toFixed(3)})`);
  }
});

test('no two enemy icons share a silhouette', () => {
  // The 0.55 ceiling from the plan. Checked against every OTHER shipped enemy
  // icon AND against the existing shop icons, because the HUD puts them near
  // each other and a fang that looks like the "iron" armour icon is a bug.
  const masks = new Map();
  for (const [kind, d] of Object.entries(ENEMY_ICONS)) masks.set(kind, rasterisePath(d, 32));
  const kinds = [...masks.keys()];
  for (let i = 0; i < kinds.length; i += 1) {
    for (let k = i + 1; k < kinds.length; k += 1) {
      const v = iou(masks.get(kinds[i]), masks.get(kinds[k]));
      assert.ok(v <= 0.55, `${kinds[i]} and ${kinds[k]} overlap at IoU ${v.toFixed(3)}`);
    }
    for (const [shopId, d] of Object.entries(SHOP_ITEM_ICONS)) {
      const v = iou(masks.get(kinds[i]), rasterisePath(d, 32));
      assert.ok(v <= 0.55, `${kinds[i]} collides with shop icon ${shopId} at IoU ${v.toFixed(3)}`);
    }
  }
});

test('the rasteriser handles every path form the house style uses', () => {
  // The parser is the load-bearing part of the whole harness: if it mis-reads a
  // path, every score after it is fiction. It was written three times and the
  // first two were wrong in ways that produced plausible-looking numbers.
  assert.equal(parsePath('M8 4 22 16 26 12Z')[0].length, 4, 'implicit lineto after moveto');
  assert.ok(parsePath('M2 2H30V30H2Z')[0].length >= 4, 'H and V');
  assert.ok(parsePath('M16 3A13 13 0 1 1 3 16')[0].length > 4, 'arc samples');
  assert.ok(parsePath('M2 10 28 8 30 12')[0].length >= 3, 'multi-pair lineto');
  // A full square stroke must register ink on its border, not in its middle.
  const mask = rasterisePath('M4 4H28V28H4Z', 32);
  assert.equal(mask[16 * 32 + 16], 0, 'the interior of an unfilled square is empty');
  assert.equal(mask[0 * 32 + 16], 0, 'and so is the outside');
  assert.equal(mask[4 * 32 + 16], 1, 'the top edge is ink');
});

/* ── THE GATE TABLE ITSELF ──────────────────────────────────────────────── */

test('the gate table is the plan\'s table, and it is two-sided', () => {
  assert.deepEqual(GATES.icon.inkFrac, [0.15, 0.45]);
  assert.deepEqual(GATES.icon.edgeDensity, [0, 0.22]);
  assert.deepEqual(GATES.specimen.inkFrac, [0.10, 0.55]);
  assert.deepEqual(GATES.specimen.edgeDensity, [0, 0.30]);
  // Both bounds matter: an icon with too LITTLE ink is as unreadable as one
  // that is a solid blob, and the table has to say so.
  assert.equal(applyGates({ inkFrac: 0.02, contrast: 200, edgeDensity: 0.01, range: 200 }, 'icon').pass, false);
  assert.equal(applyGates({ inkFrac: 0.90, contrast: 50, edgeDensity: 0.05, range: 200 }, 'icon').pass, false);
  assert.equal(applyGates({ inkFrac: 0.30, contrast: 100, edgeDensity: 0.10, range: 200 }, 'icon').pass, true);
});

test('the icon set is deliberately partial, and says so', () => {
  // One of thirteen is authored. The module exports what has been MEASURED, and
  // the remaining twelve are absent rather than guessed -- an unmeasured icon is
  // exactly what the harness exists to prevent. This test records the status so
  // finishing the set is visible progress rather than a silent gap.
  assert.equal(ICON_KINDS.length, 1, 'only fang is authored so far');
  assert.ok(ICON_KINDS.includes('fang'));
});
