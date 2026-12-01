# P4(b) — The Atlas (§15)

**Status: shipped.** 6 acts × 4×3 grid × detail panel, on top of the §14 record.

## It is a rebuild, not an extension

`main.js` l.1778 removed the level select outright — *"There is no atlas and
there are no levels"* — and left `openLevelSelect` referenced by a menu entry
that no longer existed (a ReferenceError on the first line of menu setup). The
P4(a) stars had nowhere to be shown. This is that surface, rebuilt from §15
rather than restored from git, because the old one assumed a 72-level
programme the game no longer pretends to be.

## The cost problem, and the 28× fix

`blueprint.js` derives 72 course rows, and each one calls `buildCourse` to read
back its geometry: **66 ms** for the whole ladder. U8 gives PLAY→playable 600 ms
and wants the atlas painted first, so that is a frame budget spent on data
nobody is looking at yet.

The closed-form path (`courseShape` + `sceneAt` + `elementAt` + `vocabularyAt`)
is **0.7 ms**. The catch was `profileAt`, which asks for every earlier level of
the act and then *recurses into itself for each of them* — quadratic. It is
pure, so memoizing it made the ladder linear:

| | before | after |
|---|---|---|
| catalogue (72 rows) | 44 ms | **1.58 ms** |
| import | — | 5.4 ms |

Verified byte-identical: the memoized schedule matches the original algorithm
on all 72 levels, and every act still uses all six shapes.

## Bugs found while building it

1. **Six distinct names for seventy-two courses.** Naming a course after its
   silhouette gave three courses called STAIRCASE and three called ARCH in act
   1 alone — a grid of identical cards. A course is (verb × shape); elements
   turn over every 2 sectors and shapes every ~2, out of phase, so the pair is
   unique. Act 1's deliberate double-staircase opening is detected as a repeat
   and carries its slot number. **Now 12/12 distinct in every act**, enforced
   by a test.
2. **Deep links were ignored and then destroyed.** `open()` called
   `syncFromHash()` and immediately overwrote the result with the continue
   target — `#/atlas/3` opened act 1 and then rewrote the address to match.
   A deep link now outranks CONTINUE; a bad hash falls back to act 1 rather
   than a blank page (U7).
3. **The requirement named courses you had already cleared.** "requires clearing
   2-04 or 2-05" instead of listing all three candidates. Only the still-sealed
   courses appear now, with "or" below three and "any 2 of" at three.
4. **A duplicated unlock rule.** P4(a) shipped `unlocked()` in
   `progression.js` re-deriving act membership with a `% 12` that only happened
   to be right. `atlas.js` owns the layout, so it owns the rule; the duplicate
   is deleted and an **exhaustive** test (4096 cleared-sets × 13 star totals ×
   12 slots = 638,976 comparisons) pins it to `blueprint.isUnlocked`.

## What the screen does

- **U2** mobile-first: 2-column grid on phones, 4 from 700px, `[grid | detail]`
  side by side from 1100px; bottom sheet below that; landscape phones get a
  fixed sheet with the grid behind it; `<320px` single column. `min-height:0`
  on every scroller, `dvh`, `env(safe-area-inset-*)`, no fixed pixel heights.
- **U3** the grid is ONE tab stop (roving tabindex); arrows move and select
  together; `[`/`]`/PageUp/PageDown change act; Enter plays; Home/End jump;
  `:focus-visible`; focus never trapped.
- **U4** LOCKED / NEW / OPEN / CLEARED / MASTERED, each as a **word** plus a
  glyph, never colour alone; beat rings 4/8/12 keep the red edge and gain
  MINI-BOSS / JUNCTION / FINALE; CURRENT is an overlay so a mastered course can
  also be the continue target.
- **U5** detail panel: route, name, question, objective, vocab chips, stars
  block (CLEAR / PAR / MARK), bests (time / slashes / charges / routes), PLAY or
  the lock requirement with a progress bar. PAR and MARK read `???` until the
  H9 bots exist (P4 e) — they are not faked.
- **U6** six-node act stepper with per-act `16/36★` and SEALED labels; acts open
  at 14 stars, one more than a bare 12-clear lap, so you cannot walk to act 2
  by never improving.
- **U7** `#/atlas` and `#/atlas/N` are owned by the screen; entering play
  pushes `#/play/A-SS`; refresh on a `#/play/...` URL lands on the atlas
  instead of starting a stale run.

## Checks

- `node --test` → **1818 tests / 1764 pass / 0 fail**
- `npm run build` → one file, 1428.1 KiB, blueprint unchanged (0 violations, 19 signatures)
- gzip **+1.17%** vs baseline (U8 budget 10%)
- The §14→§15 loop, end to end: three clears saved to disk, fresh boot, atlas
  reads `6 / 216★`, marks 1-01 MASTERED, opens 1-04, and CONTINUE points at it.

## Not done, and why

- **U8 code-splitting** — the build is deliberately a single file (embedded
  fonts, one `dist/index.html`); splitting per act would break that contract.
  The data path is 1.58 ms, so there is nothing to defer.
- **SVG thumbnail with fog-of-knowledge** — needs the geometry pass per course
  (66 ms for all 72); it belongs on the detail panel behind an idle callback,
  not on first paint.
- **Codex** — the vocab chips are inert and labelled, not fake links.
- **PAR / MARK** — blocked on H9 bots (P4 e).
