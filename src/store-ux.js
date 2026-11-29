/**
 * STORE DECISION LAYER — the answers the Garage should give in one glance.
 *
 * WHAT THIS FIXES, IN THE PLAYER'S WORDS
 *
 * Reading the shipped Garage end to end (`customize.js`, `shop-catalog.js`,
 * `power-readout.js`, the four `shop-*` modules) the parts are good and the
 * states are honest — owned, equipped and "trying" really are distinct, nothing
 * is bought by browsing, and challenge items are tryable. The failure is
 * *decision support*, and it is the failure the store-UX literature names
 * first:
 *
 *   1. THE PLAYER HAS TO DO ARITHMETIC. `powerReadout().chips` lists absolute
 *      values ("FOCUS REGEN 1.24"), and `compareSummary` shows two cards labelled
 *      Wearing / Trying. To learn what changes, the player subtracts. Every
 *      source on store UX says the same thing: highlight the DELTA, collapse
 *      everything that does not change.
 *
 *   2. THE PRICE IS IN A CURRENCY THE PLAYER DOES NOT THINK IN. 240 credits is
 *      an amount; "about two runs" is a decision. Nothing in the shop converts.
 *
 *   3. TEN SLOTS AND A FILTER BAR IS A MENU, NOT A CHOICE. The shelves are
 *      real but they are reached through navigation, search, a filter and a
 *      view switch. Four shelves and six cards is the shape of a shop.
 *
 *   4. NOTHING IS PRIMARY. Three panels of equal weight, a toolbar, a footer
 *      and a preset rail all compete. There is no answer to "what do I do here?"
 *
 * This module is pure: it takes data and returns strings and structures. The
 * DOM work stays in `customize.js`. That split is what makes the answers
 * testable without a browser.
 */

/**
 * Credits per run, as the shop should describe them.
 *
 * This is a PRESENTATION constant, derived from what a mid-run actually pays
 * (see `src/shop-wallet.js` and the reward UI). It exists so a price can be
 * shown as an effort. It must stay close to reality: a shop that says "2 runs"
 * for something that takes ten is lying in a way players notice immediately.
 */
export const CREDITS_PER_RUN = 120;

/** How many runs a price costs, rounded the way a player would round it. */
export function runsFor(price, perRun = CREDITS_PER_RUN) {
  if (price == null || price === 0) return 0;
  return Math.max(1, Math.round(price / perRun));
}

/** "= 2 RUNS" / "= 1 RUN" — the label under a price. */
export function effortLabel(price, perRun = CREDITS_PER_RUN) {
  const n = runsFor(price, perRun);
  if (!n) return '';
  return `= ${n} ${n === 1 ? 'RUN' : 'RUNS'}`;
}

/**
 * FOUR SHELVES, not ten slots.
 *
 * The slot list is real and stays (head, eyes, body, core, tail, slash, dash,
 * pointer, radar, trajectory). What changes is the first decision: a player
 * arrives wanting "more focus" or "a better look", not "the trajectory slot".
 *
 * `BLADE` and `SIGHT` are the two that change a fight; `SHELL` changes how you
 * survive one; `STYLE` changes nothing (and says so).
 */
export const SHELVES = Object.freeze([
  Object.freeze({ id: 'blade', label: 'BLADE', blurb: 'How you cut', slots: Object.freeze(['slash', 'core']) }),
  Object.freeze({ id: 'sight', label: 'SIGHT', blurb: 'How you read a fight', slots: Object.freeze(['pointer', 'radar', 'trajectory']) }),
  Object.freeze({ id: 'shell', label: 'SHELL', blurb: 'How you survive one', slots: Object.freeze(['head', 'body', 'tail']) }),
  Object.freeze({ id: 'style', label: 'STYLE', blurb: 'No gameplay change', slots: Object.freeze(['eyes', 'dash']) }),
]);

export const SHELF_CARD_CAP = 6;

export function shelfForSlot(slot) {
  return SHELVES.find((s) => s.slots.includes(slot)) || SHELVES[0];
}

/**
 * THE ORDER THE PLAYER SHOULD SEE.
 *
 * Affordability first, because a shop that opens on things you cannot have is
 * a shop that feels like a wall. Then price ascending, so the cheap end of the
 * shelf is the near end. Owned-but-not-equipped sits ABOVE everything: it is
 * the only free upgrade on the screen and the easiest win to miss.
 */
export function shelfOrder(items, { owned = [], coins = 0 } = {}) {
  const rank = (it) => {
    if (owned.includes(it.id)) return 0;
    if (it.price === null) return 3;            // challenge: not buyable at all
    if (it.price <= coins) return 1;
    return 2;
  };
  return [...items].sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r) return r;
    if (a.price === null || b.price === null) return (a.price === null) - (b.price === null);
    if (a.price !== b.price) return a.price - b.price;
    return String(a.name).localeCompare(String(b.name));
  });
}

/** Cap a shelf without hiding the rest: the caller renders a "+N more" door. */
export function shelfPage(items, page = 0, cap = SHELF_CARD_CAP) {
  const start = page * cap;
  const slice = items.slice(start, start + cap);
  return {
    cards: slice,
    page,
    pages: Math.max(1, Math.ceil(items.length / cap)),
    more: Math.max(0, items.length - start - slice.length),
  };
}

/**
 * THE DELTA — the one thing the detail panel must lead with.
 *
 * `before` and `after` are `powerReadout()` results for the equipped part and
 * the previewed one. Chips are strings like "FOCUS RECOVERY +12%" or
 * "MAX EDGE −1"; the signed number is what carries the decision, so the delta
 * is computed on the head of each chip (`label` vs `value`).
 *
 * Returns, in priority order:
 *   gains    — what you get, biggest first
 *   costs    — what you give up, biggest first
 *   same     — everything unchanged, collapsed in the UI
 *   headline — the single line a player reads if they read nothing else
 */
export function powerDelta(before, after) {
  const parse = (chip) => {
    const m = String(chip).match(/^(.*?)\s*([+−-]\s*\d+(?:\.\d+)?%?)$/);
    if (m) return { label: m[1].trim(), signed: m[2].replace(/\s+/g, '').replace('-', '−'), value: parseFloat(m[2].replace('−', '-').replace('%', '')) };
    return { label: String(chip).trim(), signed: '', value: null };
  };
  const key = (chip) => parse(chip).label.toUpperCase();
  const b = new Map((before?.chips || []).map((c) => [key(c), parse(c)]));
  const gains = [];
  const costs = [];
  const same = [];
  for (const chip of after?.chips || []) {
    const a = parse(chip);
    const was = b.get(a.label.toUpperCase());
    if (!was || was.signed === a.signed) { same.push(a.label); continue; }
    if (was.value == null || a.value == null) { gains.push(`${a.label} ${a.signed}`); continue; }
    const d = a.value - was.value;
    // PRINT THE CHANGE, NOT THE NEW TOTAL.
    //
    // The first version echoed the incoming chip — so going from HEALTH +5 to
    // HEALTH +1 rendered "HEALTH +1" as a COST, which reads like a gain. A
    // delta panel that shows an absolute number is the arithmetic problem it
    // was built to remove. The suffix is the difference, and its sign is the
    // word the player needs.
    const pct = /%$/.test(a.signed) || /%$/.test(was.signed);
    const mag = Math.abs(d);
    const num = Number.isInteger(mag) ? String(mag) : mag.toFixed(1);
    const text = `${a.label} ${d > 0 ? '+' : '−'}${num}${pct ? '%' : ''}`;
    if (d > 0) gains.push(text);
    else if (d < 0) costs.push(text);
    else same.push(a.label);
  }
  // A chip the new part drops entirely is a loss, and is stated as one.
  for (const [k, was] of b) {
    if (!(after?.chips || []).some((c) => key(c) === k) && was.signed) costs.push(`${was.label} LOST`);
  }
  const byValue = (u) => {
    const m = String(u).match(/([+−-])\s*(\d+(?:\.\d+)?)/);
    return m ? Math.abs(parseFloat(m[2].replace('−', '-'))) : 0;
  };
  gains.sort((x, y) => byValue(y) - byValue(x));
  costs.sort((x, y) => byValue(y) - byValue(x));
  const headline = gains[0] || costs[0] || (after?.short || 'NO STAT CHANGE');
  return Object.freeze({
    gains: Object.freeze(gains),
    costs: Object.freeze(costs),
    same: Object.freeze([...new Set(same)]),
    headline,
    changed: gains.length > 0 || costs.length > 0,
  });
}

/**
 * THE PRIMARY ACTION.
 *
 * One button, and it says what will actually happen next. Three sources of
 * truth exist in the shipped shop (`shopDecision`, the inline `equip` button,
 * and `previewPurchase`) that can disagree; this is one function they can all
 * consult.
 *
 * The important difference from `shopDecision`: when the player cannot afford
 * something the button is still an ACTION ("PLAY 2 RUNS"), not a disabled stub.
 * A dead end is where a shop loses a session.
 */
export function primaryAction({ item, owned = false, equipped = false, coins = 0, perRun = CREDITS_PER_RUN }) {
  if (equipped) return Object.freeze({ kind: 'equipped', label: 'EQUIPPED', disabled: true, hint: 'Ready for your next run.' });
  if (owned) return Object.freeze({ kind: 'equip', label: 'EQUIP', disabled: false, hint: 'You own this. Equipping is free and applies to your next run.' });
  if (item?.price === null) return Object.freeze({ kind: 'challenge', label: 'CHALLENGE LOCKED', disabled: true, hint: 'Try it here for free. Unlock it by earning it.' });
  const price = Number(item?.price ?? 0);
  const missing = Math.max(0, price - coins);
  if (missing > 0) {
    const runs = Math.max(1, Math.ceil(missing / perRun));
    return Object.freeze({
      kind: 'earn',
      label: `PLAY ${runs} ${runs === 1 ? 'RUN' : 'RUNS'}`,
      disabled: false,          // starts a run — never a dead button
      missing,
      runs,
      hint: `You need ${missing} more credits. About ${runs} ${runs === 1 ? 'run' : 'runs'} of play.`,
    });
  }
  return Object.freeze({
    kind: 'buy', label: `BUY ${price} · EQUIP`, price, disabled: false,
    hint: `Buys and equips for your next run. ${effortLabel(price, perRun)} of play.`,
  });
}

/**
 * ONE QUESTION PER SCREEN.
 *
 * The Garage currently answers four questions at once. This is the order they
 * should be asked in, and what each screen is FOR. Used by the UI to decide
 * what to show, and by the test to prove the shape.
 */
export const SCREEN_QUESTION = Object.freeze({
  shelf: 'What can I get for this part of my build?',
  detail: 'What changes if I take it?',
  sandbox: 'Let me feel it before I commit.',
});

/** The three clicks this shop is allowed to take, from "I want this" to done. */
export const MAX_CLICKS_TO_EQUIP = 3;
