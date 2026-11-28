/**
 * SCENE PASSES CLOSED — the one-time migration that retires the world slot.
 *
 * ── WHY A MIGRATION AND NOT JUST A DELETION ──────────────────────────────
 *
 * `world` was a purchased cosmetic slot: six paintings at 0/300/450/550/700/
 * 1 000 credits. Worlds are now earned by clearing twelve levels, so the slot
 * has to go — but a player who already bought one has spent real credits on a
 * product that will no longer exist. Deleting the slot without paying them back
 * is taking something they own, so this module refunds every scene pass in full,
 * exactly once.
 *
 * ── THE THREE INVARIANTS ─────────────────────────────────────────────────
 *
 *   1. FULL REFUND. Every owned scene id pays back its own purchase price.
 *      `twilight` was free, so it refunds nothing and simply disappears.
 *   2. EXACTLY ONCE. The refund is a write-ahead record: `{version, ids,
 *      amount}` is written BEFORE the wallet is credited, and the wallet only
 *      credits a record whose `seen` marker does not match. A crash between the
 *      two leaves an unapplied refund that the next load applies; it can never
 *      apply twice.
 *   3. NOT AN EARNING. The refund never enters `killLedger` or `roundReward`, so
 *      a debrief that says "this run earned N" stays honest.
 *
 * Pure: no storage, no DOM. The caller passes the parsed save and gets a new
 * one back, so the whole matrix is testable without a browser.
 */

/**
 * Purchase prices, in credits, as shipped in the art engine's item table.
 *
 * These are frozen deliberately: the refund must pay what the player actually
 * paid, so it cannot read a live price that a later rebalance might change.
 * If a scene price ever moves, the historical value belongs here.
 */
export const SCENE_PASSES = Object.freeze({
  twilight: 0,
  tokyo: 450,
  foundry: 300,
  manga: 700,
  synth: 550,
  void: 1000,
});

/**
 * Display names for the retired passes. The catalogue no longer holds these
 * items, so the refund receipt has to carry its own labels — otherwise a player
 * is told they were compensated for `tokyo`, `synth`, `void`.
 */
export const SCENE_PASS_NAMES = Object.freeze({
  twilight: 'Twilight Undercut',
  tokyo: 'Cyber Tokyo',
  foundry: 'Blood Foundry',
  manga: 'Manga Paper',
  synth: 'Synthwave Grid',
  void: 'Pro Void',
});

/** The scene ids this migration retires, as a set for membership tests. */
export const RETIRED_SCENES = Object.freeze(Object.keys(SCENE_PASSES));

export const SCENE_MIGRATION_VERSION = 1;

const isScene = (id) => Object.prototype.hasOwnProperty.call(SCENE_PASSES, id);

/**
 * What would this `owned` list be refunded?
 *
 * Deduplicated: a save that somehow lists `tokyo` twice is paid once, because
 * the player only ever paid once. Returns a frozen summary so the caller can
 * show a receipt without re-deriving anything.
 */
export function sceneRefundFor(owned = []) {
  const list = Array.isArray(owned) ? owned : [];
  const seen = new Set();
  const ids = [];
  let amount = 0;
  for (const id of list) {
    if (!isScene(id) || seen.has(id)) continue;
    seen.add(id);
    const price = SCENE_PASSES[id];
    if (price > 0) {
      ids.push(id);
      amount += price;
    }
  }
  return Object.freeze({
    ids: Object.freeze(ids),
    names: Object.freeze(ids.map((id) => SCENE_PASS_NAMES[id])),
    amount,
    freed: [...seen].length,
  });
}

/**
 * The migration itself.
 *
 * @param {object} save  `{ equipment, owned, wallet, presets }` — the normalized save
 * @returns {{equipment, owned, wallet, refund, receipt, changed}}
 *
 * `wallet` is deliberately the input value: computing the refund here never
 * moves money. Callers settle it with `applyRefundOnce`.
 */
export function migrateScenes(save = {}) {
  const owned = Array.isArray(save.owned) ? save.owned : [];
  const refund = sceneRefundFor(owned);

  // Retired ids leave `owned` whether or not they cost anything, so an old save
  // cannot keep a phantom entitlement to a slot that no longer exists.
  const nextOwned = owned.filter((id) => !isScene(id));

  // The equipped world is dropped. `normalizeEquipment` no longer knows the
  // slot, so leaving the key would be dead weight that every preset copies.
  const equipment = { ...(save.equipment || {}) };
  delete equipment.world;

  // Presets are rewritten in place rather than dropped. A preset that was ONLY
  // a world becomes `{}` — an empty preset is still a real slot the player can
  // fill, and silently deleting it would shift the other two presets left.
  const presets = Array.isArray(save.presets)
    ? save.presets.map((preset) => {
        if (!preset || typeof preset !== 'object') return preset;
        const next = { ...preset };
        delete next.world;
        return Object.freeze(next);
      })
    : save.presets;

  const wallet = Number.isSafeInteger(save.wallet) && save.wallet >= 0 ? save.wallet : 0;
  const changed = nextOwned.length !== owned.length || 'world' in (save.equipment || {}) || refund.amount > 0;

  return Object.freeze({
    equipment: Object.freeze(equipment),
    owned: Object.freeze(nextOwned),
    presets,
    // NOT credited here. `applyRefundOnce` is the single code path that moves
    // refund coins, and returning a pre-credited total invites a caller to
    // credit it AND apply the ledger — which double-paid the full refund once
    // already. This field is the wallet the migration received, unchanged.
    wallet,
    refund,
    // A receipt is only shown when something was actually taken from the
    // player. A twilight-only save is told nothing, because nothing happened.
    receipt: refund.amount > 0
      ? Object.freeze({
          kind: 'scene-refund',
          version: SCENE_MIGRATION_VERSION,
          ids: refund.ids,
          names: refund.names,
          amount: refund.amount,
          line: 'SCENE PASSES CLOSED',
          amountLine: `+${refund.amount} CREDITS`,
          note: 'Worlds are now earned, not bought.',
        })
      : null,
    changed,
  });
}

/**
 * Apply the refund once, through a write-ahead ledger.
 *
 * `ledger` is the persisted record: `{version, ids, amount, seen}`. The ledger
 * is written with `seen:false` before the wallet moves, then flipped to `true`.
 * A load that finds `seen:false` finishes the job; a load that finds `seen:true`
 * does nothing. That is what makes a crash mid-credit safe.
 *
 * Returns the ledger to persist and whether the wallet was credited.
 */
export function applyRefundOnce({ ledger = null, wallet = 0 } = {}) {
  if (!ledger || ledger.seen === true) {
    return Object.freeze({ ledger, wallet, credited: 0, applied: false });
  }
  const amount = Number.isSafeInteger(ledger.amount) && ledger.amount > 0 ? ledger.amount : 0;
  return Object.freeze({
    ledger: Object.freeze({ ...ledger, seen: true }),
    wallet: wallet + amount,
    credited: amount,
    applied: amount > 0,
  });
}
