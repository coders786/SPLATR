import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {SHELVES} from '../src/store-ux.js';
import {SLOTS} from '../src/equipment.js';

// ═══════════════════════════════════════════════════════════════════════════
// THE SHOP'S WIRING — S1 and S2, pinned where the bugs actually lived.
// ═══════════════════════════════════════════════════════════════════════════
//
// Both defects were in how `customize.js` assembles the detail panel, not in
// any decision function. `shop-decision-layer.test.js` pins the contracts;
// this file pins the assembly, because a unit test on `primaryAction` passed
// happily while the shipped shop rendered `BUY 240` and wired two buttons to
// one transaction.
//
// A full DOM mount was attempted and abandoned: the shop draws every product
// thumbnail onto a canvas, and no headless DOM canvas backend survives the
// `drawImage` chain. The defects are statements about SOURCE STRUCTURE — how
// many times a label is assigned, how many handlers spend credits — so source
// structure is where they are best checked. This is honest about the limit:
// it cannot see a rendering regression, only a wiring one.
//
// The shop is minified-ish by convention (long single-line statements), so the
// checks are on counts and on the presence of the correct accessor, never on
// formatting.

const SOURCE = readFileSync(new URL('../src/customize.js', import.meta.url), 'utf8');

test('S2: the primary button label is assigned exactly once', () => {
  // The defect: three assignments in one render, last one wins, and the winner
  // was the one that dropped "· EQUIP".
  const writes = SOURCE.match(/equip\.textContent\s*=/g) || [];
  assert.equal(writes.length, 1,
    `equip.textContent is assigned ${writes.length} times; one decision, one write`);
  // And that single write must come from the decision, not a hand-built string.
  assert.match(SOURCE, /equip\.textContent\s*=\s*action\.label/,
    'the label must come from primaryAction, not be re-derived');
});

test('S1: the preview panel never spends credits', () => {
  // The defect: `previewPurchase.onclick = () => equip.click()`.
  assert.doesNotMatch(SOURCE, /previewPurchase\.onclick\s*=\s*\(\s*\)\s*=>/,
    'the preview panel must not carry a click handler');
  assert.doesNotMatch(SOURCE, /previewPurchase\.onclick\s*=\s*[^n]/,
    'the preview panel must have no handler at all');
  assert.match(SOURCE, /previewPurchase\.onclick\s*=\s*null/,
    'the handler is explicitly cleared, so it cannot be reintroduced silently');
  // `equip.click()` anywhere is the same defect wearing a different hat.
  assert.doesNotMatch(SOURCE, /equip\.click\(\)/,
    'nothing may synthesise a click on the primary action');
});

test('S2: the action is computed once per render, from primaryAction', () => {
  const calls = SOURCE.match(/primaryAction\(\{/g) || [];
  assert.equal(calls.length, 1, `primaryAction is called ${calls.length} times; one decision`);
});

test('S6: the shelf badge reads the catalogue with the player\'s own wallet', () => {
  // A badge computed without `wallet()` would say "BUY 3" to a player with no
  // credits — a worse lie than no badge at all.
  assert.match(SOURCE, /shopItems\(sl,\{owned:state\.owned,wallet:wallet\(\)\}\)/,
    'the shelf count must be computed from the live wallet');
  assert.match(SOURCE, /shelfSummary\(/, 'the shelf summary is used, not reinvented');
});

test('S5: the purchase path captures the readout before and after the buy', () => {
  // A receipt built only from the state AFTER the purchase cannot know what
  // changed; it has to diff against what the player was looking at.
  const buys = SOURCE.match(/purchaseReceipt\(\{/g) || [];
  assert.equal(buys.length, 1, 'one receipt per purchase');
  const before = SOURCE.indexOf('const beforeRead=powerReadout');
  const purchase = SOURCE.indexOf('const bought=buyEquipment');
  const after = SOURCE.indexOf('const afterRead=powerReadout');
  assert.ok(before > 0 && purchase > before && after > purchase,
    'readout → buy → readout, in that order');
});

test('S3: the delta is met before the ability, in DOM order', () => {
  // The complaint was that the detail column led with what the part IS and
  // buried what it CHANGES. A source scan cannot answer this -- both sections
  // are assembled in the same function, and their order is decided by where
  // they are INSERTED into the panel, not by where they are written.
  //
  // So this reads the insertion points: `compareSummary` is placed relative to
  // the lab canvas, `abilityGuide` after the demo controls. If the delta ever
  // moves below the ability, this fails.
  const summaryAt = SOURCE.indexOf('compareSummary)');
  const abilityAt = SOURCE.indexOf("abilityGuide=el('article'");
  assert.ok(abilityAt > 0, 'the ability guide is built');
  // The delta is inserted BEFORE the canvas; the ability guide AFTER it.
  assert.ok(SOURCE.includes("canvas').before(compareViews,compareSummary)"),
    'the delta sits above the demo canvas');
  assert.ok(SOURCE.includes('demoControls.after(abilityGuide)'),
    'the ability guide sits below the demo controls, i.e. below the delta');
  // And the delta must lead with the change, not with two numbers to subtract.
  assert.match(SOURCE, /compare-kicker','WHAT CHANGES/);
  // "Wearing: X / Trying: Y" as a pair of CARDS is the defect; the words
  // themselves are legitimate elsewhere ("Trying" is a card tag, and the
  // compare view is described as "Wearing versus Trying" to screen readers).
  // What must not come back is the pair being the panel's whole content.
  // Strip comments first: the note explaining WHY the cards were removed
  // necessarily quotes them, and a scan that cannot tell a comment from code
  // would fail on its own documentation.
  const CODE = SOURCE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(CODE, /Wearing:\s|`Wearing:/,
    'the old two-numbers-for-the-player-to-subtract cards must not return');
});

test('S4: the shop is organised by SHELVES, and the older grouping is not the UI', () => {
  // Two taxonomies for ten slots existed: SHOP_GROUPS (two pills, one of them
  // holding eight slots) and SHELVES (four, organised by the decision a player
  // arrives with). The nav was built from the first and SHELVES sat unused.
  // A breadcrumb built from the wrong one printed "GEAR & MODS" while the pill
  // above it said "SHELL" -- the panel contradicting its own navigation.
  assert.match(SOURCE, /for\(const group of SHELVES\)/, 'the nav iterates shelves');
  assert.ok(SOURCE.includes("SHELVES.find(g=>g.slots.includes(slot))||SHELVES[0]"),
    'the breadcrumb resolves the shelf, not the legacy group');
  assert.doesNotMatch(SOURCE, /shopGroup\(/, 'nothing in the shop resolves a slot to the legacy group');
  assert.doesNotMatch(SOURCE, /import\s*\{[^}]*SHOP_GROUPS/,
    'SHOP_GROUPS is no longer imported by the shop at all');
  // Every shelf must promise something in words, or it is a label with no answer.
  for (const shelf of SHELVES) {
    assert.ok(shelf.blurb && shelf.blurb.length > 6, `${shelf.id} needs a blurb`);
    assert.ok(shelf.icon, `${shelf.id} needs an icon`);
  }
  // And the slots inside the four shelves must be exactly the shop's slots:
  // a shelf that quietly omits one hides it from the only navigation there is.
  const covered = SHELVES.flatMap((s) => s.slots);
  assert.equal(new Set(covered).size, covered.length, 'no slot may sit on two shelves');
  assert.equal(covered.length, SLOTS.length, 'every slot is on exactly one shelf');
});
