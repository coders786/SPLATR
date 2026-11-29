import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CREDITS_PER_RUN, runsFor, effortLabel, SHELVES, SHELF_CARD_CAP, shelfForSlot,
  shelfOrder, shelfPage, powerDelta, primaryAction, MAX_CLICKS_TO_EQUIP,
} from '../src/store-ux.js';
import { ITEMS } from '../src/equipment.js';
import { powerReadout } from '../src/power-readout.js';
import { isCosmeticSlot } from '../src/cosmetic-slots.js';

test('four shelves cover every slot, and no slot is listed twice', () => {
  const seen = new Set();
  for (const shelf of SHELVES) {
    assert.ok(shelf.label && shelf.blurb);
    for (const slot of shelf.slots) {
      assert.ok(!seen.has(slot), `${slot} appears on two shelves`);
      seen.add(slot);
    }
  }
  const allSlots = [...new Set(ITEMS.map((i) => i.slot))].sort();
  assert.deepEqual([...seen].sort(), allSlots, 'every real slot has a shelf');
  // STYLE is the "no gameplay change" shelf and must only hold cosmetic slots.
  const style = SHELVES.find((s) => s.id === 'style');
  for (const slot of style.slots) assert.ok(isCosmeticSlot(slot), `${slot} is not cosmetic`);
});

test('a shelf never shows more than six cards at once', () => {
  assert.equal(SHELF_CARD_CAP, 6);
  for (const shelf of SHELVES) {
    for (const slot of shelf.slots) {
      const items = shelfOrder(ITEMS.filter((i) => i.slot === slot), { coins: 0 });
      const first = shelfPage(items, 0);
      assert.ok(first.cards.length <= SHELF_CARD_CAP, `${slot} overflows the shelf`);
      assert.equal(first.cards.length + first.more, items.length);
      if (items.length > SHELF_CARD_CAP) assert.ok(first.more > 0, 'overflow is surfaced, not hidden');
    }
  }
});

test('the shelf leads with what you can actually act on', () => {
  const items = [
    { id: 'c', name: 'C', price: 900 },
    { id: 'b', name: 'B', price: 100 },
    { id: 'a', name: 'A', price: 400 },
    { id: 'owned', name: 'Owned', price: 50 },
    { id: 'locked', name: 'Locked', price: null },
  ];
  const order = shelfOrder(items, { owned: ['owned'], coins: 500 }).map((i) => i.id);
  assert.deepEqual(order, ['owned', 'b', 'a', 'c', 'locked'],
    'owned first, then affordable by price, then unaffordable, then challenge-locked');
});

test('a price is shown as an effort, not just a number', () => {
  assert.equal(runsFor(0), 0);
  assert.equal(runsFor(null), 0);
  assert.equal(runsFor(CREDITS_PER_RUN), 1);
  assert.equal(runsFor(CREDITS_PER_RUN * 2), 2);
  assert.equal(runsFor(30), 1, 'nothing costs "0 runs"');
  assert.equal(effortLabel(240), '= 2 RUNS');
  assert.equal(effortLabel(120), '= 1 RUN');
  assert.equal(effortLabel(0), '');
  // S12: "=" is an arithmetic claim. A rounded quotient must not make it.
  assert.equal(effortLabel(250), '\u2248 2 RUNS', 'a rounded price is approximate');
  assert.equal(effortLabel(200), '\u2248 2 RUNS');
  assert.equal(effortLabel(360), '= 3 RUNS');
});

test('the detail panel leads with the change, not with two numbers to subtract', () => {
  const before = { chips: ['FOCUS RECOVERY +0%', 'MAX EDGE +3', 'CUT WIDTH +0%'], short: 'NO CHANGE' };
  const after = { chips: ['FOCUS RECOVERY +12%', 'MAX EDGE +3', 'CUT WIDTH +0%'], short: 'FOCUS +12%' };
  const d = powerDelta(before, after);
  assert.deepEqual(d.gains, ['FOCUS RECOVERY +12%']);
  assert.deepEqual(d.costs, []);
  assert.ok(d.same.includes('MAX EDGE'), 'unchanged stats are collected, not shown as a pair');
  assert.ok(d.same.includes('CUT WIDTH'));
  assert.equal(d.headline, 'FOCUS RECOVERY +12%');
  assert.equal(d.changed, true);
});

test('a trade-off is shown as a cost, and the biggest one leads', () => {
  const before = { chips: ['MAX EDGE +3', 'SCORE +0%'], short: '' };
  const after = { chips: ['MAX EDGE +2', 'SCORE +10%'], short: '' };
  const d = powerDelta(before, after);
  assert.deepEqual(d.gains, ['SCORE +10%']);
  assert.deepEqual(d.costs, ['MAX EDGE −1'], 'the COST is the change, not the new total');
  assert.equal(d.headline, 'SCORE +10%', 'a gain leads even when there is a cost');
  // Costs are ordered by magnitude, and each states the change it is.
  const big = powerDelta({ chips: ['MAX EDGE +3', 'HEALTH +5'] }, { chips: ['MAX EDGE +0', 'HEALTH +1'] });
  assert.deepEqual(big.costs, ['HEALTH −4', 'MAX EDGE −3']);
});

test('no change is stated as no change', () => {
  const same = { chips: ['SCORE +0%'], short: 'NO STAT CHANGE' };
  const d = powerDelta(same, same);
  assert.equal(d.changed, false);
  assert.equal(d.gains.length, 0);
  assert.equal(d.costs.length, 0);
  assert.equal(d.headline, 'NO STAT CHANGE');
});

test('the primary button is never a dead end', () => {
  const item = { id: 'x', name: 'X', price: 300 };
  const poor = primaryAction({ item, coins: 60 });
  assert.equal(poor.kind, 'earn');
  assert.equal(poor.disabled, false, 'being poor disables a purchase, not the session');
  assert.equal(poor.label, 'PLAY 2 RUNS');
  assert.equal(poor.missing, 240);

  const rich = primaryAction({ item, coins: 400 });
  assert.equal(rich.kind, 'buy');
  assert.equal(rich.label, 'BUY 300 · EQUIP');
  assert.equal(rich.disabled, false);

  assert.equal(primaryAction({ item, owned: true, coins: 0 }).label, 'EQUIP');
  assert.equal(primaryAction({ item, owned: true, equipped: true, coins: 0 }).disabled, true);
  assert.equal(primaryAction({ item: { id: 'c', price: null }, coins: 9999 }).kind, 'challenge');
});

test('every real item resolves to exactly one primary action', () => {
  for (const item of ITEMS) {
    for (const coins of [0, 60, 500, 100000]) {
      const a = primaryAction({ item, owned: false, equipped: false, coins });
      assert.ok(a && a.kind && a.label, `${item.id} @${coins}`);
      assert.notEqual(a.label, '', `${item.id} @${coins} has no label`);
      if (a.kind === 'earn') assert.ok(a.runs >= 1);
    }
  }
});

test('every item has a readable power readout for the delta to compare', () => {
  // The delta is only as good as the chips; an item with no chips cannot be
  // compared and would render an empty "what changes" panel.
  for (const item of ITEMS) {
    const p = powerReadout(item);
    assert.ok(Array.isArray(p.chips) && p.chips.length > 0, `${item.id} has no chips`);
    assert.ok(typeof p.short === 'string' && p.short.length > 0, `${item.id} has no short line`);
  }
});

test('the shop is a three-click shape, not a maze', () => {
  assert.equal(MAX_CLICKS_TO_EQUIP, 3);
  // shelf → detail → buy. The sandbox is optional and must not be required.
});
