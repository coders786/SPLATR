import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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
