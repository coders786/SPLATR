import { ITEMS } from './equipment.js';
import { roundReward } from './round-rewards.js';
import { migrateScenes, applyRefundOnce, sceneRefundFor, SCENE_MIGRATION_VERSION } from './scene-migration.js';

const amount = v => Number.isSafeInteger(v) && v >= 0 ? v : 0;
const parse = raw => { try { return JSON.parse(raw) || {}; } catch { return {}; } };
/** Standalone economy. Old quest saves are read once, never advanced or overwritten. */
export function createShopWallet(storage, { unlimited = false } = {}) {
  const raw = storage.get('shop-wallet', null);
  const saved = parse(raw ?? storage.get('quests', '{}'));

  // ── SCENE PASSES CLOSED ────────────────────────────────────────────────
  //
  // The `world` slot is retired, so a save may be holding scene passes the
  // player paid for. This runs on the RAW save, before the ITEMS filter below
  // (which would silently drop the retired ids and lose the refund), and it is
  // idempotent through the persisted `sceneRefund` ledger: a `seen:true` record
  // can never pay twice, and a crash between the write and the credit leaves an
  // unapplied record that the next load finishes.
  const rawOwned = Array.isArray(saved.owned) ? saved.owned : [];

  // TWO CASES, and they must not both pay:
  //
  //   A. A save that has never been migrated still lists scene ids. The
  //      migration computes the refund and the LEDGER carries it into the
  //      wallet — once — so a crash mid-credit is recoverable.
  //   B. A save already migrated (ids gone, ledger present). There is nothing
  //      left to compute; the ledger is only replayed if it never landed.
  //
  // Crediting `migrated.wallet` AND then applying the ledger double-paid by the
  // full refund during development (100 CR + 2 000 came back as 4 100). The
  // migration therefore never credits the wallet itself; `applyRefundOnce` is
  // the only code path that moves coins.
  const migrated = migrateScenes({
    equipment: saved.equipment,
    owned: rawOwned,
    presets: saved.presets,
    wallet: amount(saved.coins),
  });
  let refund = saved.sceneRefund || null;
  let coins = amount(saved.coins);
  if (migrated.receipt) {
    // Write-ahead: the record is written before the credit, so a crash between
    // the two leaves `seen:false` and the next load finishes the job.
    refund = { version: SCENE_MIGRATION_VERSION, ids: migrated.receipt.ids, names: migrated.receipt.names, amount: migrated.receipt.amount, seen: false };
  }
  const settledRefund = applyRefundOnce({ ledger: refund, wallet: coins });
  refund = settledRefund.ledger;
  coins = settledRefund.wallet;

  const owned = new Set(migrated.owned.filter(id => ITEMS.some(x => x.id === id)));
  let activeRun = null, settled = false;
  const save = () => storage.set('shop-wallet', JSON.stringify({
    version: 1,
    coins,
    owned: [...owned],
    ...(refund ? { sceneRefund: refund } : {}),
  }));
  save();
  return {
    /** The one-time receipt the Garage shows, or null if nothing was refunded. */
    sceneRefund: () => (refund && refund.seen && refund.amount > 0)
      ? {
          ids: refund.ids,
          // A ledger written by an older build has ids but no names; recover
          // the display names rather than showing the player raw slugs.
          names: refund.names ?? sceneRefundFor(refund.ids).names,
          amount: refund.amount,
          line: 'SCENE PASSES CLOSED',
          note: 'Worlds are now earned, not bought.',
        }
      : null,
    wallet: () => unlimited ? Number.MAX_SAFE_INTEGER : coins,
    ownedParts: () => [...owned],
    begin(run) { activeRun = run; settled = false; },
    purchase(id, cost) {
      const item = ITEMS.find(x => x.id === id);
      // Never trust a UI-supplied price, or permit challenge unlocks to be bought.
      if (!item || item.price === null || cost !== item.price || owned.has(id) || (!unlimited && coins < cost)) return false;
      if (!unlimited) coins -= cost;
      owned.add(id); save(); return true;
    },
    settle(run) {
      if (!run || run !== activeRun || settled || run.state.practice || run.state.phase !== 'over') return null;
      settled = true;
      const pay = roundReward(run.state);
      coins = Math.min(Number.MAX_SAFE_INTEGER, coins + pay.total);
      save();
      return { ...pay, wallet: coins };
    },
  };
}
