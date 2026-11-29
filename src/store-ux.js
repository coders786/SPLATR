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

/**
 * "≈ 2 RUNS" / "= 1 RUN" -- the label under a price.
 *
 * Defect S12. This used to write "=" from a ROUNDED quotient, so Gold Halo
 * (250) and Cyber Ears (200) both printed "= 2 RUNS" next to each other while
 * costing different amounts. The equals sign claimed an arithmetic identity
 * that was not true, which is the one thing a shop cannot do: it made a paying
 * owner distrust the price. "=" is now reserved for prices that are an exact
 * whole number of runs; everything else is approximate, and says so.
 */
export function effortLabel(price, perRun = CREDITS_PER_RUN) {
  const n = runsFor(price, perRun);
  if (!n) return '';
  const exact = price % perRun === 0;
  return `${exact ? '=' : '≈'} ${n} ${n === 1 ? 'RUN' : 'RUNS'}`;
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
  Object.freeze({ id: 'blade', label: 'BLADE', blurb: 'How you cut', icon: 'crescent', slots: Object.freeze(['slash', 'core']) }),
  Object.freeze({ id: 'sight', label: 'SIGHT', blurb: 'How you read a fight', icon: 'target', slots: Object.freeze(['pointer', 'radar', 'trajectory']) }),
  Object.freeze({ id: 'shell', label: 'SHELL', blurb: 'How you survive one', icon: 'shield', slots: Object.freeze(['head', 'body', 'tail']) }),
  Object.freeze({ id: 'style', label: 'STYLE', blurb: 'No gameplay change', icon: 'bolt', slots: Object.freeze(['eyes', 'dash']) }),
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

/**
 * THE RECEIPT — what did I just buy, and what does it do now?
 *
 * Defect S5 of the chunk-10 audit: after a purchase the shop said
 * "BOUGHT & EQUIPPED" and nothing else. The player had just spent credits, the
 * game had just computed a delta to convince them to spend them, and then the
 * delta vanished at the exact moment it became true.
 *
 * Researched against post-purchase UX writing (Steam's order confirmation
 * teardown, the "task dashboard" confirmation pattern, and Nintendo/Steam
 * library conventions): a confirmation has to restate four things, in this
 * order, or the player has to go looking —
 *
 *   1. WHAT happened        "WINGPLATE BOUGHT"
 *   2. WHAT IT COST         "−240 CREDITS"
 *   3. WHAT SCHOOLS IT NOW  the balance, so they can plan the next buy
 *   4. WHAT IT CHANGED      the mechanical difference, in the game's own words
 *
 * Item 4 is the one this shop was missing, and it is the only one that answers
 * the question the player is actually asking: "was that a good idea?".
 *
 * `before`/`after` are `powerReadout()` results, the same ones the pre-purchase
 * delta panel uses — so the receipt cannot promise anything the panel did not.
 *
 * Returns a frozen `{ lines, tone }`; `lines[0]` is the headline the shop uses
 * for its live region, and the rest are the receipt body.
 */
export function purchaseReceipt({ item, before, after, cost = 0, balance = null }) {
  const name = String(item?.name ?? 'PART').toUpperCase();
  const delta = powerDelta(before, after);
  const lines = [];
  lines.push(`${name} BOUGHT`);
  if (cost > 0) lines.push(`−${cost} CREDITS`);
  // The balance only earns a line when it is knowable; a receipt that prints
  // "0 CREDITS LEFT" because the wallet was not passed is worse than silence.
  if (Number.isFinite(balance)) lines.push(`${balance} CREDITS LEFT`);
  // WHAT CHANGED. Prefer a gain; if the part is a trade, state the trade
  // honestly rather than hiding it -- a player who is told about a cost before
  // they buy is a player who trusts the next price.
  if (delta.gains.length) lines.push(`NOW ${delta.gains[0].toUpperCase()}`);
  else if (delta.costs.length) lines.push(`NOW ${delta.costs[0].toUpperCase()}`);
  else if (after?.short) lines.push(String(after.short).toUpperCase());
  else lines.push('NO STAT CHANGE');
  // A trade is worth naming even when there is also a gain: "NOW +12%" alone
  // would be a half-truth if the same purchase cost you a pip.
  if (delta.gains.length && delta.costs.length) lines.push(`BUT ${delta.costs[0].toUpperCase()}`);
  return Object.freeze({ lines: Object.freeze(lines), headline: lines[0], tone: 'success' });
}

/**
 * SHELF AFFORDABILITY — "BUY 3 / SAVE 2" at the level of the CATEGORY.
 *
 * Defect S6 of the chunk-10 audit: affordability was visible only inside a
 * card, so a player had to open every item in a category to learn that they
 * could afford any of it. That is the shop asking them to do the arithmetic the
 * shop already knows.
 *
 * Research (Baymard's navigation guidance; the "task hierarchy" confirmation
 * pattern; Nintendo eShop category badges) converges on one rule: a category
 * control should answer "is there anything for me in here?" BEFORE it is
 * opened, in one glance, without a number the player has to interpret.
 *
 * So the count is split into the two words that matter:
 *
 *   buy   — affordable right now (the reason to open this shelf)
 *   save  — real, priced, and currently out of reach (the reason to come back)
 *
 * Owned-but-not-equipped is deliberately NOT counted: it is not a price
 * question and it belongs to the equipped-slot rail, not the shelf badge.
 */
export function shelfSummary(items, { owned = [], coins = 0 } = {}) {
  let buy = 0, save = 0, ownedCount = 0;
  for (const it of items) {
    if (owned.includes(it.id)) { ownedCount += 1; continue; }
    if (it.price == null) continue;             // challenge: no price to compare
    if (it.price <= coins) buy += 1;
    else save += 1;
  }
  // The label is empty when there is nothing to say, so a shelf with no
  // affordances is not decorated with "BUY 0".
  const parts = [];
  // "SAVE 4" is read as "save 4 credits" -- the same verb shops use for a
  // discount. The badge counts ITEMS, so it says so. The compact form below
  // keeps the pill short on narrow shelves.
  /* ── S15: A FRESH SAVE WAS TOLD ONLY WHAT IT COULD NOT HAVE ─────────────
     Measured on a clean profile (0 credits, nothing owned): all four shelves
     read "SAVE FOR 11", "SAVE FOR 9", "SAVE FOR 22", "SAVE FOR 13". Four
     pills, four sentences about what is out of reach, and not one reason to
     open any of them. A new player reads that as a broken shop, which is
     exactly the report this fixed: "I can't access the upgrades."

     The shells they DO own are the reason to open a shelf -- equipping what
     you already have is the first thing a new player can actually do. So
     "1 OWNED" leads, and it is only shown when nothing is affordable and
     nothing is owned-in-view would otherwise be said. */
  if (buy) parts.push(`BUY ${buy}`);
  if (save) parts.push(`SAVE FOR ${save}`);
  // When there is nothing to buy yet, what you already own is the only reason
  // to open the shelf. It goes first in that case, and never pretends a price.
  if (!buy && ownedCount) parts.unshift(`${ownedCount} OWNED`);
  return Object.freeze({
    buy, save, owned: ownedCount, total: items.length,
    label: parts.join(' · '),
    // S12c: a shelf pill is ~100px wide at 1024. "BUY 5 · SAVE FOR 4" is 17
    // glyphs and truncated to an ellipsis, which is worse than saying less.
    // The compact form keeps the count that is a reason to click.
    compact: [buy ? `BUY ${buy}` : '', save ? `+${save}` : '', !buy && ownedCount ? `${ownedCount} OWNED` : '']
      .filter(Boolean).join(' '),
    // The one state worth an announcement: something in here is affordable.
    hasAffordable: buy > 0,
  });
}
