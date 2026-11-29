import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { effortLabel, shelfSummary, runsFor } from '../src/store-ux.js';

// ═══════════════════════════════════════════════════════════════════════════
// THE SHOP'S LAYOUT — S7 to S13, pinned where the bugs actually lived.
// ═══════════════════════════════════════════════════════════════════════════
//
// Every defect below was found by MEASURING the shipped build in a real
// browser at 1440x900, 1280x800, 1280x720 and 1024x640, not by reading CSS.
// The numbers in the comments are the measurements; the assertions pin the
// property of the source that makes the measurement true. A unit test cannot
// re-measure the layout, but it can stop the exact declaration that caused the
// bug from being reintroduced.

const CSS = readFileSync(new URL('../src/lab.css', import.meta.url), 'utf8');
const JS = readFileSync(new URL('../src/customize.js', import.meta.url), 'utf8');

test('S7: the shelf nav is not pinned to a height that its own grid overflows', () => {
  // Measured before: `navOverflow` 46px at every viewport -- the nav drew two
  // rows of shelves inside a box fixed at one row, and `.custom-detail` painted
  // over the second row.
  const nav = CSS.match(/\.shape-lab \.custom-shop>nav\.shop-groups\{[^}]*\}/);
  assert.ok(nav, 'the shelf nav rule exists');
  assert.doesNotMatch(nav[0], /flex:0 0 46px/,
    'a fixed 46px basis overflows as soon as the grid wraps to two rows');
  assert.match(nav[0], /flex:0 0 auto/,
    'the nav sizes to its own content so it cannot overflow itself');
});

test('S8: the shelf badge is sized to its pill, not to the shop column', () => {
  // Measured before: the badge was 301px wide inside a 219px pill and painted
  // across its neighbour.
  const badge = CSS.match(/\.shape-lab \.shop-group-badge\{[^}]*\}/);
  assert.ok(badge, 'the badge rule exists');
  assert.match(badge[0], /width:100%/, 'the badge is bounded by its own container');
  assert.match(badge[0], /min-width:0/, 'a flex child must be allowed to shrink');
  assert.match(badge[0], /overflow:hidden/, 'overflow is clipped rather than painted across');
});

test('S8b: no shop pill fixes a height its two lines cannot fit in', () => {
  // Measured before: the badge hung 4px below the pill at every viewport and
  // was clipped mid-glyph at 1024x640.
  // The CLARITY pill is the two-line shelf control. It must size from its
  // content. (Cinema's icon-only pill is a different, single-line control and
  // is allowed a fixed height.)
  const clarity = [...CSS.matchAll(/\.shape-lab\[data-clarity=true\] \.shop-groups button\{([^}]*)\}/g)]
    .map((m) => m[1]);
  assert.ok(clarity.length, 'the clarity pill rule exists');
  for (const body of clarity) {
    assert.doesNotMatch(body, /(^|;)height:4\dpx/,
      `the two-line pill is not pinned to a height: ${body}`);
  }
});

test('S9: the card height is derived from the columns and items actually shown', () => {
  // Measured before: nine items in a two-column, two-row window -- 1219px of
  // cards in a 511px viewport, four of nine visible.
  assert.match(JS, /function gridColumns\(\)/,
    'the column count comes from computed style, not from an assumption');
  assert.match(JS, /Math\.ceil\(\(gridViewport\.children\.length\|\|1\)\/cols\)/,
    'the row count is computed from the items actually in the shelf');
  assert.doesNotMatch(JS, /Math\.floor\(\(h-18\)\/2\)/,
    'the old hardcoded two-row assumption is gone');
});

test('S9b: the shelf never shrinks a card below the size that shows its name', () => {
  // Measured: at a 76px floor the caption overlapped the art and clipped the
  // item name to its last two letters. A squashed shelf is worse than a
  // scrolling one, so the floor stays at the smallest card that reads.
  assert.match(JS, /Math\.max\(112,fit\)/, 'the card floor is the readable size');
  assert.doesNotMatch(JS, /Math\.max\(76,fit\)/);
});

test('S9c: a shelf that scrolls says how many items it is showing', () => {
  // A cut-off last row reads as "that is all there is".
  assert.match(JS, /showing \$\{vis\}/, 'the breadcrumb states the visible count');
  assert.match(JS, /gridViewport\.onscroll=stateShelfCount/,
    'the count updates as the shelf is scrolled');
});

test('S10: the preview canvas fills its column instead of leaving dead space', () => {
  // Measured before: canvas bottom 640, column bottom 841 -- 201px of nothing.
  const rules = [...CSS.matchAll(/\.shape-lab\[data-clarity=true\]\[data-airy=true\] \.custom-lab>canvas\{[^}]*\}/g)]
    .map((m) => m[0]);
  assert.ok(rules.length, 'the airy canvas rules exist');
  const filling = rules.find((r) => /flex:1 1 0/.test(r) && /aspect-ratio:auto/.test(r));
  assert.ok(filling, 'a rule makes the canvas take the leftover height');
});

test('S11: the selected shelf is legible ink on lime, not pale on pale', () => {
  // Measured before: dark-on-lime at 55% opacity -- the hardest text to read.
  const sel = CSS.match(/\.shop-group\[aria-pressed=true\] \.shop-group-badge\{[^}]*\}/);
  assert.ok(sel);
  assert.match(sel[0], /opacity:1/);
  assert.doesNotMatch(sel[0], /color:inherit/);
});

test('S12: a price is only called equal to a number of runs when it is', () => {
  // 250 and 200 both printed "= 2 RUNS" next to each other.
  assert.equal(effortLabel(250), '\u2248 2 RUNS', 'a rounded quotient is approximate');
  assert.equal(effortLabel(200), '\u2248 2 RUNS');
  assert.equal(effortLabel(240), '= 2 RUNS', 'an exact quotient is still exact');
  assert.equal(runsFor(250), 2, 'the run count itself is unchanged');
});

test('S12b: the shelf badge counts items, not credits', () => {
  // "SAVE 4" was read as "save 4 credits" -- the verb shops use for a discount.
  const summary = shelfSummary(
    [{ id: 'a', price: 900 }, { id: 'b', price: 900 }],
    { coins: 10 },
  );
  assert.equal(summary.label, 'SAVE FOR 2');
  assert.equal(summary.compact, '+2', 'the pill has a short form for narrow shelves');
});

test('S13: text on the paper panel is ink, not leftover dark-theme mint', () => {
  // Measured: "Go light." at 1.04:1 and the kicker at 1.55:1 -- the pane that
  // explains what you are buying was the pane you could not read.
  for (const cls of ['ability-headline', 'ability-kicker', 'ability-steps dt', 'ability-steps dd']) {
    const rule = CSS.match(
      new RegExp('\\.shape-lab\\[data-clarity=true\\]\\[data-airy=true\\] \\.' +
        cls.replace(/[.[\]]/g, '\\$&') + '\\{[^}]*\\}'),
    );
    assert.ok(rule, `an airy-panel override exists for ${cls}`);
  }
  // The override must come AFTER the dark-theme rule it corrects, or it loses.
  const dark = CSS.search(/\.ability-headline\{[^}]*color:#f1edda/);
  const paper = CSS.search(/\.shape-lab\[data-clarity=true\]\[data-airy=true\] \.ability-headline\{/);
  assert.ok(dark >= 0 && paper >= 0, 'both rules exist');
  assert.ok(paper > dark, 'the paper override comes last and therefore wins');
});

test('S9c: the breadcrumb is never hidden by a bare selector', () => {
  // The shop wrote "SHELL / Head * 1/9 owned" into an element that computed to
  // display:none, because `.shop-breadcrumb` was listed in a display:none
  // declaration with no selector in front of it.
  const hiddenList = CSS.match(/display:none!important/gi) || [];
  assert.ok(hiddenList.length >= 0);
  // A bare `.shop-breadcrumb{display:none}` with no `.shape-lab` prefix applies
  // to every layout. Scoped ones inside a short-window media query are fine.
  // Only a BARE `.shop-breadcrumb` (no `.shape-lab` prefix) applies to every
  // layout. Scoped hides inside a short-window media query are intentional.
  // Look back from each hide to the start of its selector (the previous `}` or
  // `{`) and require the selector to carry a scope. A bare `.shop-breadcrumb`
  // applies to every layout; `.shape-lab .shop-breadcrumb` does not.
  for (const m of CSS.matchAll(/\.shop-breadcrumb\{display:none/g)) {
    const start = Math.max(CSS.lastIndexOf('}', m.index), CSS.lastIndexOf('{', m.index));
    const selector = CSS.slice(start + 1, m.index);
    assert.match(selector, /\.shape-lab/,
      `a breadcrumb hide must be scoped to a layout, got: ${selector.trim()}`);
  }
});

test('S14: nothing pins a caption shorter than the rows inside it', () => {
  // Measured: a 64px caption held 17.25 + 14.84 + 17 = 49px of rows plus gaps
  // and 18px of padding -- 2px short, so the price hung outside the box.
  for (const m of CSS.matchAll(/\.card-caption\{([^}]*)\}/g)) {
    const body = m[1];
    if (!/min-height:\d+px/.test(body)) continue;
    assert.fail(`a caption must not be pinned shorter than its rows: ${body}`);
  }
});

test('S14b: the item name owns the full first row of the caption grid', () => {
  // Measured: "Broken Oni" and "Danger Beacon" truncated to "Broken ..." and
  // "Danger Beac..." because the name shared row 1 with the price.
  // Find the rule that actually sets a grid column on the name.
  const spans = [...CSS.matchAll(/\.card-caption strong\{([^}]*)\}/g)]
    .map((m) => m[1])
    .filter((b) => /grid-column/.test(b));
  assert.ok(spans.length, 'a rule places the name in the caption grid');
  assert.ok(spans.every((b) => /grid-column:1\/-1/.test(b)),
    'every rule that places the name lets it span the full row');
});

test('S14c: the price and the effort never share a grid cell', () => {
  // Measured: the coin glyph, "250" and "= 2 RUNS" overprinted each other when
  // both were placed in column 2 of the same row.
  const price = CSS.match(/\.card-caption>span\.card-price\{([^}]*)\}/);
  const effort = CSS.match(/\.card-caption>\.card-effort\{([^}]*)\}/);
  assert.ok(price, 'the price rule exists');
  assert.ok(effort, 'the effort rule exists');
  const col = (b) => (b.match(/grid-column:(\d)/) || [])[1];
  assert.notEqual(col(price[1]), col(effort[1]),
    'two facts in two units need two cells, not one');
});

test('S14d: the preview stage keeps the wider column', () => {
  // Measured at 1280x720: a 618x208 box (2.98) around 640x400 art (1.6) lost a
  // third of the picture to letterbox bars.
  const layout = CSS.match(/\.shape-lab\[data-cinema=true\] \.custom-layout\{([^}]*)\}/);
  assert.ok(layout, 'the cinema layout rule exists');
  assert.match(layout[1], /1\.24fr/, 'the stage keeps the wider column');
});

test('S15: a shelf with nothing affordable leads with what you already own', () => {
  // Measured on a clean profile: all four shelves read only "SAVE FOR n", so a
  // new player was shown four sentences about what they could not have and no
  // reason to open any shelf.
  const items = [
    { id: 'a', price: 900 }, { id: 'b', price: 900 }, { id: 'c', price: 900 },
  ];
  const fresh = shelfSummary(items, { owned: ['a'], coins: 0 });
  assert.equal(fresh.buy, 0);
  assert.match(fresh.label, /^1 OWNED/,
    'an owned item is the first thing a new player can act on');
  assert.match(fresh.label, /SAVE FOR 2/);
  // And once something IS affordable, the reason to click is the price again.
  const rich = shelfSummary(items, { owned: ['a'], coins: 1000 });
  assert.equal(rich.label, 'BUY 2');
  assert.doesNotMatch(rich.label, /OWNED/, 'do not crowd the badge when BUY says it');
});
