import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCENE_PASSES,
  RETIRED_SCENES,
  SCENE_MIGRATION_VERSION,
  sceneRefundFor,
  migrateScenes,
  applyRefundOnce,
} from '../src/scene-migration.js';
import { createShopWallet } from '../src/shop-wallet.js';
import { ITEMS, DEFAULT_EQUIPMENT, loadEquipment } from '../src/equipment.js';
import { readFileSync } from 'node:fs';
import { UI_ICONS } from '../src/ui-icons.js';

/** A minimal `{get,set}` storage, the shape createShopWallet expects. */
const storage = (save = null) => {
  const box = { shop: save ? JSON.stringify(save) : null };
  return {
    box,
    get: (key, fallback) => (key === 'shop-wallet' ? box.shop : fallback),
    set: (key, value) => { if (key === 'shop-wallet') box.shop = value; },
  };
};

test('the six retired scene passes are priced and no longer catalogue items', () => {
  assert.deepEqual(Object.keys(SCENE_PASSES), ['twilight', 'tokyo', 'foundry', 'manga', 'synth', 'void']);
  assert.deepEqual([...RETIRED_SCENES], Object.keys(SCENE_PASSES));
  // Twilight was always the free default, so it is worth nothing back.
  assert.equal(SCENE_PASSES.twilight, 0);
  assert.equal(Object.values(SCENE_PASSES).reduce((sum, n) => sum + n, 0), 3000);
  // The point of retiring them: no catalogue entry can be bought OR equipped.
  for (const id of RETIRED_SCENES) {
    assert.equal(ITEMS.some((item) => item.id === id), false, id);
    assert.equal(ITEMS.some((item) => item.slot === 'world'), false, 'the world slot has no items');
  }
});

test('sceneRefundFor deduplicates and ignores non-scene entitlements', () => {
  assert.deepEqual(sceneRefundFor([]), { ids: [], names: [], amount: 0, freed: 0 });
  const once = sceneRefundFor(['tokyo']);
  assert.deepEqual(once.ids, ['tokyo']);
  // The receipt names the pass, because the catalogue no longer can.
  assert.deepEqual(once.names, ['Cyber Tokyo']);
  assert.equal(once.amount, 450);
  // Paying twice for the same pass is impossible in play, so it must not pay 900.
  const twice = sceneRefundFor(['tokyo', 'tokyo', 'tokyo']);
  assert.deepEqual(twice.ids, ['tokyo']);
  assert.equal(twice.amount, 450);
  // Real gear is left alone, and a free pass frees the entitlement without cash.
  const mixed = sceneRefundFor(['neko', 'twilight', 'void', 'sniper']);
  assert.deepEqual(mixed.ids, ['void']);
  assert.equal(mixed.amount, 1000);
  assert.equal(mixed.freed, 2, 'twilight still releases its entitlement');
  assert.ok(Object.isFrozen(mixed) && Object.isFrozen(mixed.ids));
});

test('migration strips retired scenes from owned, equipment and every preset without crediting', () => {
  const equipment = { ...DEFAULT_EQUIPMENT, eyes: 'sniper', world: 'manga' };
  const save = {
    equipment,
    owned: ['sniper', 'manga', 'tokyo'],
    presets: [{ eyes: 'sniper', world: 'manga' }, { world: 'synth' }, null],
    wallet: 100,
  };
  const out = migrateScenes(save);
  assert.deepEqual(out.owned, ['sniper']);
  assert.equal('world' in out.equipment, false);
  assert.equal(out.equipment.eyes, 'sniper');
  // Presets are rewritten in place, not removed: index 2 stays null, so the
  // other two do not shift under the player's finger.
  assert.equal(out.presets.length, 3);
  assert.deepEqual(out.presets[0], { eyes: 'sniper' });
  assert.deepEqual(out.presets[1], {}, 'a world-only preset becomes an empty slot, not a gap');
  assert.equal(out.presets[2], null);
  // THE CONTRACT: migration never moves coins. Only applyRefundOnce may.
  assert.equal(out.wallet, 100, 'migrateScenes must not credit the wallet');
  assert.equal(out.receipt.amount, 1150, 'manga 700 + tokyo 450');
  assert.deepEqual(out.receipt.names, ['Manga Paper', 'Cyber Tokyo']);
  assert.equal(out.receipt.amountLine, '+1150 CREDITS');
  assert.equal(out.changed, true);
  // The input save is untouched.
  assert.equal(save.equipment.world, 'manga');
  assert.equal(save.wallet, 100);
});

test('a free-only or clean save produces no receipt and reports no change', () => {
  const free = migrateScenes({ owned: ['twilight', 'sniper'], equipment: {}, wallet: 7 });
  assert.equal(free.receipt, null, 'twilight cost nothing, so there is nothing to announce');
  assert.equal(free.wallet, 7);
  assert.deepEqual(free.owned, ['sniper']);
  assert.equal(free.changed, true, 'the entitlement still went away');

  const clean = migrateScenes({ owned: ['sniper'], equipment: { eyes: 'sniper' }, wallet: 7 });
  assert.equal(clean.receipt, null);
  assert.equal(clean.changed, false);
  assert.deepEqual(clean.owned, ['sniper']);
});

test('the refund ledger pays exactly once and survives a crash between write and credit', () => {
  // Case A: a fresh, unapplied ledger.
  const first = applyRefundOnce({ ledger: { version: 1, ids: ['tokyo'], amount: 450, seen: false }, wallet: 100 });
  assert.equal(first.credited, 450);
  assert.equal(first.wallet, 550);
  assert.equal(first.applied, true);
  assert.equal(first.ledger.seen, true);

  // Case B: replaying the same settled ledger must not pay again.
  const replay = applyRefundOnce({ ledger: first.ledger, wallet: first.wallet });
  assert.equal(replay.credited, 0);
  assert.equal(replay.wallet, 550);
  assert.equal(replay.applied, false);

  // Case C: nothing to apply.
  const none = applyRefundOnce({ wallet: 5 });
  assert.equal(none.wallet, 5);
  assert.equal(none.ledger, null);

  // Case D: a corrupt amount is treated as zero rather than NaN-ing the wallet.
  for (const amount of [NaN, -100, 1.5, '450', undefined]) {
    const bad = applyRefundOnce({ ledger: { version: 1, ids: ['tokyo'], amount, seen: false }, wallet: 5 });
    assert.equal(bad.wallet, 5, `amount ${String(amount)} must not credit`);
  }
});

test('the wallet pays a legacy save once, and reloading never pays again', () => {
  const store = storage({ version: 1, coins: 100, owned: ['tokyo', 'synth', 'void', 'neko'] });
  const first = createShopWallet(store);
  assert.equal(first.wallet(), 2100, '100 + 450 + 550 + 1000');
  assert.deepEqual(first.ownedParts(), ['neko'], 'scene passes are not parts');
  assert.deepEqual(first.sceneRefund(), {
    ids: ['tokyo', 'synth', 'void'],
    names: ['Cyber Tokyo', 'Synthwave Grid', 'Pro Void'],
    amount: 2000,
    line: 'SCENE PASSES CLOSED',
    note: 'Worlds are now earned, not bought.',
  });

  // The ledger is persisted as seen:true, so three further loads are inert.
  const persisted = JSON.parse(store.box.shop);
  assert.equal(persisted.version, 1);
  assert.equal(persisted.coins, 2100);
  assert.deepEqual(persisted.owned, ['neko']);
  // The ledger carries the display names too, so a refund announced after a
  // reload still reads as passes rather than raw slugs.
  assert.deepEqual(persisted.sceneRefund, {
    version: 1,
    ids: ['tokyo', 'synth', 'void'],
    names: ['Cyber Tokyo', 'Synthwave Grid', 'Pro Void'],
    amount: 2000,
    seen: true,
  });
  for (let i = 0; i < 3; i++) assert.equal(createShopWallet(store).wallet(), 2100);

  // And the item purchase path still works against the refunded balance.
  const wallet = createShopWallet(store);
  const item = ITEMS.find((x) => x.price !== null && x.price > 0);
  assert.equal(wallet.purchase(item.id, item.price), true);
  assert.equal(wallet.wallet(), 2100 - item.price);
  assert.ok(wallet.ownedParts().includes(item.id));
});

test('a tokyo-only save recovers its 450 exactly once and twilight is silent', () => {
  const store = storage({ version: 1, coins: 0, owned: ['tokyo'] });
  const wallet = createShopWallet(store);
  assert.equal(wallet.wallet(), 450);
  assert.equal(wallet.sceneRefund().amount, 450);
  assert.equal(createShopWallet(store).wallet(), 450);

  // Twilight was the free default: the entitlement goes, nothing is announced.
  const free = storage({ version: 1, coins: 5, owned: ['twilight'] });
  const freeWallet = createShopWallet(free);
  assert.equal(freeWallet.wallet(), 5);
  assert.equal(freeWallet.sceneRefund(), null);
  assert.equal(JSON.parse(free.box.shop).sceneRefund, undefined, 'no ledger is written when nothing was owed');
});

test('an unapplied ledger left by a crash is finished by the next load', () => {
  // Simulates dying between the write-ahead record and the credit: the ids are
  // already stripped from owned, but seen is still false.
  const store = storage({
    version: 1,
    coins: 300,
    owned: ['neko'],
    sceneRefund: { version: SCENE_MIGRATION_VERSION, ids: ['tokyo', 'void'], amount: 1450, seen: false },
  });
  const wallet = createShopWallet(store);
  assert.equal(wallet.wallet(), 1750, 'the interrupted credit is completed');
  assert.equal(wallet.sceneRefund().amount, 1450);
  assert.equal(createShopWallet(store).wallet(), 1750, 'and then never again');
});

test('equipment loaded from a legacy save holds no retired keys', () => {
  const legacy = JSON.stringify({
    version: 1,
    owned: ['sniper', 'manga', 'synth'],
    equipped: { ...DEFAULT_EQUIPMENT, eyes: 'sniper', world: 'manga' },
    presets: [{ eyes: 'sniper', world: 'manga' }],
  });
  const save = loadEquipment(legacy);
  assert.equal('world' in save.equipped, false);
  assert.equal('world' in save.presets[0], false);
  assert.equal(save.equipped.eyes, 'sniper');
  assert.deepEqual(loadEquipment(JSON.stringify(save)), save, 'loading is idempotent');
});

test('every retired pass has a display name, so no refund can read as a raw id', async () => {
  const { SCENE_PASS_NAMES } = await import('../src/scene-migration.js');
  assert.deepEqual(Object.keys(SCENE_PASS_NAMES), Object.keys(SCENE_PASSES));
  for (const [id, name] of Object.entries(SCENE_PASS_NAMES)) {
    assert.equal(typeof name, 'string', id);
    assert.ok(name.length > 4 && name !== id, `${id} needs a human name`);
  }
  // A player who owned every paid pass sees real words, never slugs.
  const all = sceneRefundFor(Object.keys(SCENE_PASSES));
  assert.deepEqual(all.names, ['Cyber Tokyo', 'Blood Foundry', 'Manga Paper', 'Synthwave Grid', 'Pro Void']);
  for (const name of all.names) assert.ok(!name.includes('-'), name);
});

test('the garage announces the refund at boot, once, with human names', () => {
  // main.js pulls in CSS and cannot be imported by node:test, so the wiring is
  // pinned at the source level — the same way the boot screen is pinned.
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const at = main.indexOf('const sceneRefund = shopWallet.sceneRefund');
  assert.ok(at > 0, 'boot must read the one-time receipt');
  const block = main.slice(at, at + 420);
  assert.match(block, /if \(sceneRefund\)/, 'the callout is conditional: a clean save says nothing');
  assert.match(block, /pop\(/, 'the receipt is announced through the callout channel');
  assert.match(block, /sceneRefund\.line/);
  assert.match(block, /sceneRefund\.amount/);
  assert.match(block, /names/);
  assert.doesNotMatch(block, /SHOP_ITEM_NAME/, 'retired items have no catalogue name to look up');
  // And it must run before the receipt can be consumed by anything else.
  assert.ok(at < main.indexOf('rewardUI = createRoundRewardUI'));
});

test('the arena used for backdrop and music is defined once at module scope', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  // One declaration, at top level (column 0), so BOTH start() and safeStep()
  // can call it. A helper declared inside start() threw when the music beat ran.
  //
  // The SHAPE changed with the scenes: this used to DERIVE a palette per sector
  // (`state.scene || sceneIdAt(sector)`), because a run travelled through six.
  // There is one arena now, so it is a constant -- and the test that matters is
  // that it is still declared once, still at module scope, and still the single
  // source both call sites read, rather than two string literals drifting apart.
  const decl = [...main.matchAll(/^const sceneOf = /gm)];
  assert.equal(decl.length, 1, 'sceneOf is declared exactly once, at module scope');
  // It reads the run's world, whatever that world is. (During the single-arena
  // period this asserted a constant; the worlds are back, so it derives again.)
  const uses = [...main.matchAll(/sceneOf\(run\.state\)/g)];
  assert.equal(uses.length, 2, 'start() paints the backdrop and safeStep() voices the beat');
  const declAt = main.indexOf('const sceneOf = ');
  for (const m of uses) assert.ok(m.index > declAt, 'declared before use');
  // It must be the arena id, imported rather than spelled out twice.
  const body = main.slice(declAt, declAt + 160);
  assert.match(body, /worldIdAt|worldPhysics/, 'reads the world the run is in');
});

test('no live surface still sells, equips, saves or lists the retired slot', async () => {
  // A textual grep for the word `world` is useless here: `world` is also the
  // name of the Matter physics world, used hundreds of times, and the phrase
  // "world ticks" is the simulation clock. What matters is that no SURFACE a
  // player or a save can reach still offers the slot. Those surfaces are
  // enumerable, so this pins them one by one.
  const { SLOTS } = await import('../src/art/splatr-art-engine.js');
  const { COSMETIC_SLOTS, isCosmeticSlot } = await import('../src/cosmetic-slots.js');
  const { SHOP_GROUPS, SLOT_LABELS } = await import('../src/shop-catalog.js');
  const { SHOP_ABILITIES } = await import('../src/shop-language.js');
  const { SHOP_ITEM_ICONS } = await import('../src/shop-item-icons.js');

  // 1. The slot lists.
  assert.equal(SLOTS.includes('world'), false, 'engine SLOTS');
  assert.equal(COSMETIC_SLOTS.includes('world'), false, 'cosmetic slots');
  assert.equal(isCosmeticSlot('world'), false);

  // 2. Nothing is labelled or grouped as an arena.
  assert.equal('world' in SLOT_LABELS, false, 'slot labels');
  for (const group of SHOP_GROUPS) assert.equal(group.slots.includes('world'), false, group.id);

  // 3. The catalogue, its cards and its icons are one-to-one at 67.
  assert.equal(ITEMS.length, 67);
  assert.equal(SLOTS.length, 10);
  for (const id of RETIRED_SCENES) {
    assert.equal(ITEMS.some((item) => item.id === id), false, `${id} is not buyable`);
    assert.equal(id in SHOP_ABILITIES, false, `${id} has no shop card`);
    assert.equal(id in SHOP_ITEM_ICONS, false, `${id} has no shop icon`);
  }
  // 4. The dead arena icon is gone too.
  assert.equal('world' in UI_ICONS, false);

  // 5. A save cannot carry the slot through either loader.
  const save = loadEquipment(JSON.stringify({ equipped: { world: 'manga' }, owned: ['manga'] }));
  assert.equal('world' in save.equipped, false);
  // The ten free starter parts are still granted; only the retired pass is gone.
  assert.equal(save.owned.includes('manga'), false);
  assert.equal(save.owned.length, 10);
});
