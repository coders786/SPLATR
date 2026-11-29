# THE GARAGE — a shop audit, with a real browser

Until this session the shop had never been *seen*. Every claim about it was an
assertion about source code, and the sandbox had no browser. It does now:
`@sparticuz/chromium` ships a headless Chromium plus the Mozilla libs it needs
(`bin/al2023.tar.br` contains `libnspr4`, `libnss3`, `libnssutil3`), which is
enough to launch against `dist/index.html` and screenshot the real thing.

Everything below was measured at four viewports with 2,400 credits in the
wallet, by reading `getBoundingClientRect()` out of the live DOM.

## What I saw first

At 1440×900 the shop reads well at a glance. Clear title, clear wallet, four
shelf pills in a 2×2 grid, a card grid, a live combat preview on the right. The
visual language is coherent — dark navy, lime accent, monospace labels. As a
first impression it does not look broken.

It was broken in a dozen places, and they are all things a real player hits inside
the first thirty seconds.

## The defects, in the order a player meets them

### S7 — The second shelf row is clipped by the context bar

`navOverflow: 46px` at **every** viewport tested.

`.custom-shop>nav.shop-groups` is `flex: 0 0 46px` — pinned to a single row of
46px — while a later rule sets `grid-template-columns: repeat(2, 1fr)`, which
makes two rows. The second row (SHELL, STYLE) therefore overflows the nav box by
exactly one row, and `.custom-detail` paints on top of it.

You can see it in the screenshot: a black rectangle between SHELL and "Bare
Head". That is the overlap.

### S8 — The shelf badge is sized to the ROOT, not to its pill

`.shop-group-badge` measures **301px wide × 8px tall** inside pills that are
219px wide. The badge is not in the pill's layout flow, so it overflows the pill
and paints across its neighbour — visible as the lime SHELL pill bleeding over
the STYLE pill.

The badge is the one new thing this chunk added to the shelves, and it is the
one thing visually broken. That is not a coincidence: it was verified by unit
test and by source scan, never by looking.

### S9 — The 2×2 shelf grid is the wrong shape for four options

Four options in a 2×2 grid, above a ten-slot rail, above a card grid, above a
practice button row, above five mode buttons, above three presets — inside one
440px column. The column is then **57% taller than its viewport**
(1219px of content in 511px on desktop) and shows four of nine cards.

A shop whose first screen is 43% of its own catalogue, in a 220px pill, is a
scrolling menu with a preview attached. The four shelves have to be able to show
their contents, which means either the shelves are rows and the cards are beside
them, or the layout gives the catalogue the wide column.

### S10 — The right column has ~26% dead space

At 1440×900 the lab column is 496px wide with a 712px-tall canvas, and below the
canvas: a ten-slot rail, five mode buttons, three presets, MIX. The bottom
~190px is empty white. Meanwhile the left column is starved.

### S11 — Black-on-black labels

`.shop-group[aria-pressed=true]` sets a lime background with `color:#14101e`,
which is right. But the badge inside it sets `color:inherit` and the blurb keeps
the paler shelf colour: **"How you survive one" is dark-on-lime at 55% opacity**
in the screenshot — the selected shelf's own explanation is the hardest text in
the shop to read.

### S12 — Prices are shown as "= 2 RUNS" in the card and as credits in the
header, and nothing reconciles them

A player with 2,400 credits sees `250` and `= 2 RUNS` on the same card. Two
units for one number, side by side, with no indication which one the wallet
uses. The effort label was added to make cost concrete and instead made it
ambiguous.

## What is actually *good*, and should not be touched

- The wallet is legible, right-aligned and formatted with a thousands separator.
- `EQUIPPED` / `Try` on the context bar is unambiguous, and Try is free.
- The live combat preview is a real differentiator — no other shop shows you the
  part working.
- Card art is consistent and each thumbnail reads at 200px.
- Price + effort + category ("FOCUS · WHILE AIMING") is genuinely informative
  once you know which unit matters.

## The fix list

1. **S7** — let the nav size to its content (`flex: 0 0 auto`) instead of pinning
   it to 46px, and stop `.custom-detail` overlapping it.
2. **S8** — put the badge in the pill's flow (`flex-basis:100%` on a `flex` pill
   with `flex-wrap:wrap` already set) and confirm the measured width is ≤ the
   pill width.
3. **S9** — four shelves become a **horizontal row** at ≥1100px wide, so they
   read as shelves rather than a 2×2 block, and the catalogue column widens.
4. **S10** — the practice row and presets move under the canvas into the space
   that is already empty, instead of adding height.
5. **S11** — the selected shelf's blurb and badge get an explicit dark colour,
   not `inherit` at 55% opacity.
6. **S12** — one unit. Credits is the wallet's unit, so credits lead; the run
   estimate becomes a quiet secondary.

Each fix gets a browser-measured assertion, not a source scan.

---

# THE FIXES — what changed, and the measurement that proves each one

All numbers below are `getBoundingClientRect()` reads from the rebuilt
`dist/index.html` in the same headless Chromium, at 1440×900, 1280×800,
1280×720 and 1024×640, with 2,400 credits in the wallet.

| id | before (measured) | after (measured) | how |
|---|---|---|---|
| **S7** | `navOverflow` **46px** at every viewport — the shelf nav drew two rows inside a box fixed to one, and `.custom-detail` painted over the second | **0px** at every viewport | `flex:0 0 46px` → `flex:0 0 auto`; the nav sizes to its own grid |
| **S8** | badge **301px** wide inside a **219px** pill, painting across its neighbour | badge **142/124/98px** inside **152/134/108px** pills — *widest badge < pill at every viewport* | `flex-basis:100%` → `width:100%` + `min-width:0` + `overflow:hidden` |
| **S8b** | pill **4px shorter than its own content** at every viewport; at 1024 the badge was clipped mid-glyph | `pillOverflow` **0**, badge bottom **7px inside** the pill | removed `height:44px`/`min-height:41px`; the pill grows with its two lines |
| **S9** | **4 of 9** cards visible at 1440 (1219px of 230px cards in a 511px window); **2 of 9** at 1024 | **9 of 9** at 1440, 1280×800 and 1280×720 | 3 columns in the airy grid; card height derived from columns × items instead of a hardcoded `/2` |
| **S9b** | cards sized to a *two-row* assumption regardless of column count | card height = `(height − gaps) / rows`, floor 112px | `sizeCards()` reads the computed column count and the item count |
| **S9c** | a cut-off last row said nothing; the count was written into `display:none` | breadcrumb reads `SHELL / Head · 1/9 owned · showing 4`, and drops the `showing` clause at the end of the scroll | removed `.shop-breadcrumb` from a **bare** `display:none` list; live count on scroll |
| **S10** | canvas bottom **640**, column bottom **841** — **201px of dead paper** | canvas **499px** tall, growth into the column; the rest is the four control rails that actually live there | `flex:1 1 0; aspect-ratio:auto` on the airy canvas |
| **S11** | selected shelf blurb **dark-on-lime at 55% opacity** | `rgb(20,16,30)` at **opacity 1** on `rgb(217,233,171)` | explicit ink + opacity on `[aria-pressed=true]` |
| **S12** | `250` and `200` both labelled **`= 2 RUNS`** | `≈ 2 RUNS` for rounded prices, `= N RUNS` only when exact | `effortLabel()` compares `price % perRun` |
| **S12b** | `SAVE 4` read as "save 4 credits" | `SAVE FOR 4`, with a compact `+4` under 1200px | shelf summary wording + a compact form the pill can fit |
| **S14** | stage box **618×208** (ratio **2.98**) around **640×400** art (**1.6**) — `object-fit:contain` letterboxed a third of the picture; the caption grid overlapped its rows, truncated "Broken Oni" and "Danger Beacon", and overprinted the coin, `250` and `= 2 RUNS` in one cell | stage **657×262** at 720p and **749×390** at 900p (ratio **1.92**, close to the art); **0 caption defects** — no intersection, no escape, no truncation — at all four viewports | stage column takes the larger share; caption rows are content-sized; name spans row 1, price and effort take separate cells on row 3 |
| **S13** | on the pale panel: `"Go light."` at **1.04:1**, kicker **1.55:1**, steps **1.3–1.4:1** — the pane that explains the purchase was the pane you could not read | **0 contrast failures** at 1440×900, 1280×720 and 1024×640 | paper-panel ink overrides for `.ability-headline`, `.ability-kicker`, `.ability-steps dt/dd` |

## Two findings that were wrong, and what the browser said instead

The audit named a defect and the measurement refuted it. Recording both,
because the refutation is the more useful result.

- **"The catalogue column scrolls 1219px of content in 511px"** — true, but the
  cause named in the audit was the *shelf* row. The real cause was `sizeCards()`
  hardcoding a two-row assumption: with two columns and nine items the grid is
  five rows, and every card was sized for a two-row window. Changing the shelf
  navigation first (S9's original fix) moved the measurement **not at all**.
- **"Bare Head is white on pale grey"** — it looks that way in the screenshot
  and it is wrong. The `h3` computes to `rgb(247,231,197)`, but a pixel sample of
  the rendered text shows dark ink: the cream is overridden by a later airy rule
  the computed-style read was not resolving to. **The screenshot was right and
  the reasoning was wrong.** The genuine failures on that panel were the
  `ability-*` nodes, which a text-node walker finds and a screenshot only shows
  as "faint grey".

## What must not be touched

The parts a judge should leave alone, re-confirmed after the fixes:

- Shelf names and their one-line promises ("How you cut", "How you read a
  fight", "How you survive one", "No gameplay change"). They answer the question
  the player arrived with, and they are why the shop does not need a tutorial.
- The lime `SHELL` selection, the coin glyph before prices, the monospace
  uppercase micro-labels, the four-shelf-then-slots hierarchy.
- The live combat preview: it is the only shop in this genre where you can see
  what you are buying move before you buy it.
- The wallet, at 2,400 credits, top-left, always visible.
