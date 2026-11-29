import test from 'node:test';
import assert from 'node:assert/strict';
import { purchaseReceipt, shelfSummary, primaryAction, SHELVES } from '../src/store-ux.js';

// ═══════════════════════════════════════════════════════════════════════════
// THE SHOP'S DECISION LAYER — S1, S2, S5, S6
// ═══════════════════════════════════════════════════════════════════════════
//
// These four defects were named in the chunk-10 audit and left unimplemented:
//
//   S1  two buttons perform one transaction (`previewPurchase.onclick` called
//       `equip.click()`), so the player cannot tell which is "the" button.
//   S2  the primary label is overwritten three times and the last write drops
//       the "· EQUIP" half of "BUY 240 · EQUIP" — computed, then discarded.
//   S5  after a purchase the shop says what it cost and nothing about what it
//       now DOES, so the argument that justified the price vanishes at the
//       moment it becomes true.
//   S6  affordability exists only inside a card, so a category cannot answer
//       "is there anything in here for me?" before it is opened.
//
// S1/S2 are DOM wiring and are verified in `shop-action-separation.test.js`;
// their *contract* is here — one action object, one label, no second verb.

// `price` must be overridable: a challenge item has no price at all.
const item = (extra = {}) => ({ id: 'wingplate', name: 'Wingplate', slot: 'body', price: 240, ...extra });

test('S2: the buy label keeps BOTH halves of its promise', () => {
  const action = primaryAction({ item: item(), coins: 500 });
  assert.equal(action.kind, 'buy');
  // The whole defect: `primaryAction` said "BUY 240 · EQUIP" and the button
  // rendered "BUY 240". The label is now read once from here and never
  // overwritten, so what the shop computes is what the player presses.
  assert.match(action.label, /BUY 240/);
  assert.match(action.label, /EQUIP/);
  assert.match(action.hint, /Buys and equips/);
});

test('S1: there is exactly one verb per state, and it is a real action', () => {
  // Every state resolves to ONE action with ONE label. "Earn" is still an
  // action (it starts the run that earns the credits), never a dead stub.
  const states = [
    { coins: 500, owned: false, equipped: false, kind: 'buy' },
    { coins: 10, owned: false, equipped: false, kind: 'earn' },
    { coins: 10, owned: true, equipped: false, kind: 'equip' },
    { coins: 10, owned: true, equipped: true, kind: 'equipped' },
    { coins: 9999, owned: false, equipped: false, kind: 'challenge', itemPrice: null },
  ];
  for (const s of states) {
    const action = primaryAction({ item: item(s.itemPrice === null ? { price: null } : {}), ...s });
    assert.equal(action.kind, s.kind);
    assert.ok(action.label, `${s.kind} must have a label`);
    // A disabled action must never be a state the player cannot leave: the
    // only two disabled states are "already equipped" and "challenge locked",
    // both of which have a way forward (equip something else / earn it).
    if (action.disabled) assert.ok(['equipped', 'challenge'].includes(action.kind));
  }
});

test('S5: the receipt says what it cost, what is left, and what it now does', () => {
  const slip = purchaseReceipt({
    item: item(),
    before: { chips: ['FOCUS +8%', 'MAX EDGE +5'] },
    after: { chips: ['FOCUS +20%', 'MAX EDGE +5'] },
    cost: 240,
    balance: 120,
  });
  const text = slip.lines.join(' | ');
  assert.match(text, /WINGPLATE BOUGHT/);
  assert.match(text, /−240 CREDITS/);
  assert.match(text, /120 CREDITS LEFT/);
  // The line the old shop never printed, and the only one the player asked for.
  assert.match(text, /NOW FOCUS \+12%/);
});

test('S5: a trade is stated as a trade, not as a gain', () => {
  const slip = purchaseReceipt({
    item: item({ name: 'Notched Core' }),
    before: { chips: ['FOCUS +20%', 'MAX EDGE +5'] },
    after: { chips: ['FOCUS +32%', 'MAX EDGE +4'] },
    cost: 180,
    balance: 60,
  });
  const text = slip.lines.join(' | ');
  assert.match(text, /NOW FOCUS \+12%/);
  // A receipt that showed only the gain would be a half-truth about a purchase
  // that cost the player a pip.
  assert.match(text, /BUT MAX EDGE −1/);
});

test('S5: a part with no stat change says so instead of inventing one', () => {
  const slip = purchaseReceipt({
    item: item({ name: 'Sniper Dot' }),
    before: { chips: ['VISUAL ONLY'], short: 'VISUAL ONLY' },
    after: { chips: ['VISUAL ONLY'], short: 'VISUAL ONLY' },
    cost: 120,
    balance: 0,
  });
  assert.match(slip.lines.join(' '), /NO STAT CHANGE|VISUAL ONLY/);
});

test('S5: the receipt never prints a balance it was not given', () => {
  const slip = purchaseReceipt({
    item: item(), before: { chips: [] }, after: { chips: [] }, cost: 100,
  });
  assert.doesNotMatch(slip.lines.join(' '), /CREDITS LEFT/);
});

test('S6: a shelf answers "is there anything for me here?" in one glance', () => {
  const items = [
    { id: 'a', price: 100 },   // affordable
    { id: 'b', price: 400 },   // saving for
    { id: 'c', price: null },  // challenge: no price to compare
    { id: 'd', price: 220 },   // affordable
  ];
  const summary = shelfSummary(items, { owned: [], coins: 250 });
  assert.equal(summary.buy, 2);
  assert.equal(summary.save, 1);
  assert.equal(summary.label, 'BUY 2 · SAVE FOR 1');
  assert.equal(summary.hasAffordable, true);
  // Owned items are not a price question; they must not inflate either count.
  const owned = shelfSummary(items, { owned: ['a', 'b'], coins: 250 });
  assert.equal(owned.buy, 1);
  assert.equal(owned.save, 0);
  assert.equal(owned.owned, 2);
});

test('S6: a shelf with nothing affordable says only so, and never "BUY 0"', () => {
  const summary = shelfSummary([{ id: 'x', price: 900 }], { coins: 10 });
  assert.equal(summary.label, 'SAVE FOR 1');
  assert.equal(summary.hasAffordable, false);
  assert.doesNotMatch(summary.label, /BUY 0/);
  // And a shelf with nothing in it produces NO badge at all, rather than a
  // decoration that says nothing.
  assert.equal(shelfSummary([], { coins: 10 }).label, '');
});

test('the four shelves still account for every slot exactly once', () => {
  // The badge work touches the category layer; if a slot ever belongs to two
  // shelves or none, its affordability count is wrong in a way nobody would
  // notice from a screenshot.
  const all = SHELVES.flatMap((s) => s.slots);
  assert.equal(new Set(all).size, all.length, 'a slot is in two shelves');
  assert.equal(all.length, 10, 'ten slots, in four shelves');
});
