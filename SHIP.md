# SHIP PLAN — READ THIS FIRST

**This file is the source of truth for the ship work. Read it at the start of every
session before touching code. Update the checkboxes as things land. Do not work
from memory, and do not trust a chat summary over this file.**

Last updated: 2026-12-01 · Branch: `arena/61896ff6-splatr`

---

## THE RULES OF THIS PLAN

1. **A chunk is DONE only when its checkbox says so AND its proof command passes.**
   Every chunk has a `PROOF` line. Run it. Paste the number in the chunk note.
2. **`[x]` means verified by a command in this session**, not "I think I did it".
   If a chunk was completed but not re-verified, mark it `[~]` and say why.
3. **Never delete a file without first running the C0 probe.** The probe is the
   only thing that can see a browser-level break, and we have no browser.
4. **The size ceiling is a hard gate.** `scripts/check-bundle.mjs` fails the build
   above the ceiling. Raising the ceiling requires editing this file first.
5. **If a chunk turns out to be impossible, mark it `[!]` with one sentence** —
   do not silently skip it, and do not rewrite history.
6. Baseline numbers live in `reports/ship-baseline.json`. Never overwrite it;
   write a new dated file.

---

## STATUS LEGEND

| mark | meaning |
|---|---|
| `[ ]` | not started |
| `[~]` | in progress / partly done |
| `[x]` | done and **verified by its PROOF command** in this session |
| `[!]` | blocked or abandoned — reason written in the note |
| `[-]` | deliberately dropped from scope |

---

## THE NUMBERS WE ARE MOVING (measured 2026-12-01, before any ship work)

| metric | today | target |
|---|---|---|
| Bundle raw | 1,441 KiB | **≤ 900 KiB** |
| Bundle gzip | 516 KiB | **≤ 300 KiB** |
| Bundle brotli | 437 KiB | **≤ 250 KiB** |
| First-load JS executed | ~1,095 KiB | **≤ 500 KiB** |
| Source lines (`src/`) | 44,231 | **≤ 25,000** |
| Unreachable modules | 24 files / 4,967 lines | **0** |
| Repo size (excl. node_modules/.git) | 247 MB | **≤ 20 MB** |
| Test files | 214 / 26,257 lines | match surviving code |

**Measured facts that constrain the plan** (do not re-derive, they are checked):

- The art engine is **48% of all JS** (510 KiB minified of 1,095 KiB).
- It is **already tree-shaken**: 131 of its 159 exports are unreferenced
  externally, and 4 sampled dead ones are absent from `dist/`. There is no
  free win left in dead-code elimination; the win is **splitting** it.
- Brotli only buys **15%** over gzip here (437 vs 516 KiB), not the usual 25%,
  because a third of the bundle is high-entropy geometry near its limit.
- `src/main.js` **cannot be imported in Node** (`Unknown file extension ".css"`).
  There is no headless boot test. This is why C0 exists.
- `s.arcade` is a **dead mode's remnant** — it is only ever *set* by
  `continuous-sectors.js` (which C1 deletes). 13 files reference it.

---

## THE CHUNKS, IN EXECUTION ORDER

Order is `C0 → C1 → C5 → C2 → C4 → C3 → C6 → C7 → C8`.
Deletion first (free, reversible, shrinks everything after it). AI rewrite late
(highest risk, most benefit from a smaller codebase).

---

### [x] C0 · HARNESS FIRST — *do not skip, do not reorder*

Build a headless boot probe, because no test currently loads the real game.

- [x] `scripts/probe-boot.mjs` — boots the built page in a DOM stub, starts a
      run, ticks 600 frames, asserts: no throw, score > 0, no console error.
- [x] `scripts/probe-boot.mjs` writes `reports/ship-baseline-<timestamp>.json`
      with raw/gzip/brotli bytes, module count, source lines, and the play result.
- [x] `npm run probe` script wired in `package.json` (+ `npm run verify`).
- [x] `scripts/check-bundle.mjs` gains a **hard size ceiling** (start at today's
      number so it fails on any future growth, then lower it per chunk).

**PROOF:** `npm run probe` exits 0 and prints `BOOT OK` + the four size numbers.

**DONE — measured 2026-12-01.** `npm run probe` → `BOOT OK`, exit 0, in ~3 s.
It boots the **real** `src/main.js` (not a copy) against a stub DOM built from
the real `index.html` tree, then **plays**: it presses `start-btn`, forces the
phase to `playing`, and for 600 frames every 15th frame asks `run.suggestion()`
and dashes it — the same aim assist the expert bot uses.

Hard-won facts, so C1+ does not rediscover them:

- **The probe must be deterministic or its baseline is worthless.** `freshSeed()`
  draws from `crypto.getRandomValues`, so a random stub gave **25 650 → 39 940**
  on identical runs. The stub is now a fixed LCG; the score is **15 180 every
  run**. If that number moves without a code change, the *harness* broke.
- **The DOM stub has to mirror the real tree**, not a flat list of ids: the app
  queries inside structure (`#result-page .bank`, `.custom-lab>canvas`,
  `.speedo-fill`). Selectors are tokenised (descendant, child, compound, attr).
- **`innerHTML` must build nodes**, because `customize.js` builds its whole
  dialog that way and then queries it.
- **Strip only the SVG sprite** (the svg containing `<symbol>`s). Collapsing
  every `<svg>` deleted `.speedo-fill`, which is a `<path>` inside a gauge.
- **rAF is captured, not scheduled** — a real 16 ms timer races the assertions
  and keeps Node alive forever.
- **`?debug` in `location.search`** is what makes the app publish `window.__riot`.
- Missing stubs found by playing, in order: `style.setProperty`, `before/after/
  replaceWith`, `insertAt`, `firstChild`, `prepend`, and a full WebAudio graph
  (`exponentialRampToValueAtTime` was the first audio failure, at `audio.js:74`).

**Ceilings live in `scripts/check-bundle.mjs`:** 1480 / 530 / 450 KiB
(raw / gzip / brotli) against today's 1442 / 516 / 437. Verified to fail:
temporarily setting `raw` to 1 made the build assert on the real size.
C7 lowers these to the targets.

---

### [ ] C1 · DEMOLISH THE ATLAS LAYER

Delete every file that exists only to serve courses/levels/atlas/stars.

**Files to delete (verify each with the probe after):**
`src/atlas.js`, `src/atlas-screen.js`, `src/level-complete.js`,
`src/progression.js`, `src/marks.js`, `src/par.js`, `src/bots.js`,
`src/par-data.js`, `src/blueprint.js`, `src/course.js`, `src/level-kit.js`,
`src/level-geometry.js`, `src/continuous-sectors.js`,
`tools/par.mjs`, `tools/blueprint.mjs`,
`scripts/check-blueprint.mjs`, `reports/p3-baseline.json`, `reports/par.json`,
and their tests.

**Also remove:**
- [ ] the Atlas menu entry + `atlasButton` in `src/main.js`
- [ ] the hash router (`#/atlas`, `#/play`) in `src/main.js`
- [ ] the debrief star rows (`result-star-rows`, `result-share-line`,
      `result-focus-target`) added in P4(c)
- [ ] `check-blueprint` from the `npm run build` chain

**KEEP:** the run-end screen itself — score, best, retry. Stars are gone; a run
ends with a number.

**PROOF:** `npm run probe` green + `grep -rc "atlas\|blueprint\|progression" src/` = 0.
**Note:** *filled in when done.*

---

### [ ] C5 · "EVERYTHING BEFORE ARCADE STARTS" — easy on web

Collapse the pre-game gauntlet to **title → play**.

- [ ] delete the opening cinematic path (`src/opening.js` use in `main.js`)
- [ ] delete the lab / practice / teaching surfaces and their CSS
- [ ] delete the tutorial chain (`src/teaching.js`, `visual-tutorial` paths)
- [ ] one transition: title screen → first wave. Teaching-by-doing for 30 s.
- [ ] remove ~25 modules' worth of entry branches from `main.js`

**PROOF:** `npm run probe` boots and reaches wave 2 with no branch into any
deleted surface; `grep -rc "opening\|tutorial\|practice\|lab" src/main.js`
reports only deliberate survivors (list them in the note).
**Note:** *filled in when done.*

---

### [ ] C2 · ONE RUN SHAPE, ONE HIGH SCORE

- [ ] exactly one mode: procedural endless ladder
- [ ] score + `riot.best` + **new top-5 table** (additive key, §3-safe)
- [ ] delete `arcade` remnants (13 files reference it)
- [ ] delete the dual `ladder` / `practice` paths
- [ ] delete `waves.js`'s `choose` phase — it is a real dead end (hit it in P4(e):
      the run parks forever when `postRewards` is false)

**PROOF:** probe: boot → play → die → score persisted → reload shows best.
**Note:** *filled in when done.*

---

### [ ] C4 · REWRITE THE SHOP

901 lines (`customize.js` 494 + `shop-*.js` 407) → **one `shop.js`**.

- [ ] 3-item procedural pick after each sector, priced in score, no screen
- [ ] equipment slots survive as a **loadout panel on the title screen**
- [ ] delete `quest-ui.js` (1,098 lines), `quests.js`, `deeds.js` (49 KiB minified,
      reachable only through quest-ui), `shop-*.js` × 8

**PROOF:** probe reaches a shop pick, buys an item, and the item is active next
run. `grep -rc "quest\|deed" src/` = 0.
**Note:** *filled in when done.*

---

### [ ] C3 · REWRITE THE AI — highest risk, do last of the code chunks

`src/slasher.js` is 1,451 lines. Target: one `src/enemy-brain.js`.

- [ ] 4 behaviours: approach / telegraph / strike / recover
- [ ] driven by the **existing event vocabulary** so nothing else changes
- [ ] telegraph ≥ 300 ms (the H9 novice measurement: below that it is unfair)
- [ ] behaviour-parity check against the old file before deleting it

**PROOF:** probe survives 600 frames with enemies alive; a `parity` script shows
the same kill rate ±20% on 20 seeds.
**Note:** *filled in when done.*

---

### [ ] C6 · GRAPHICS + SPLIT THE ART ENGINE (48% of the bundle)

- [ ] split 510 KiB into **core (ships) + scene packs (lazy, per-sector)**
- [ ] move the ~470 inline SVG `<symbol>`s out of first paint into an idle sprite
- [ ] keep vector art — it is what makes 516 KiB possible; raster is far worse

**PROOF:** probe still renders; first-load JS executed ≤ 500 KiB.
**Note:** *filled in when done.*

---

### [ ] C7 · DELIVERY + COMPRESSION

- [ ] verify whether the host serves `Content-Encoding: br` (437 vs 516 KiB free)
- [ ] inline the critical path only; defer the rest
- [ ] fonts: 87 KiB of base64 woff2 inside CSS → separate cached files with
      `font-display: swap`, so first paint never waits for them
- [ ] lower the `check-bundle` ceiling to the new target

**PROOF:** `npm run build` prints the ceiling next to the actual, and passes.
**Note:** *filled in when done.*

---

### [ ] C8 · REPO PURGE

- [ ] `tools/` 108 MB and `docs/` 103 MB are tracking artifacts — move or delete
- [ ] cull `test/` (214 files, 26,257 lines) to the suites that still have code
- [ ] target: shipped repo ≤ 20 MB

**PROOF:** `du -sh --exclude=node_modules --exclude=.git .` ≤ 20 MB.
**Note:** *filled in when done.*

---

## STANDING CONSTRAINTS (do not violate)

- **No Playwright / Puppeteer / Selenium / headless browser.** The probe uses a
  DOM stub, `node --test`, and static inspection. Never claim visual verification.
- **Verify with `npm run build` + `npm run probe` + `node --test`.** `node --test`,
  never `tsc` or Vitest.
- **Save system is PROTECTED** (§3 of `docs/COURSE_SPEC.md`): additive keys and
  migration only. `riot.best` must keep working.
- **A python `assert`-then-`write` silently no-ops** when the anchor count is
  wrong. **Always grep to confirm an insert landed** before testing.
- The repo root is `/home/user/SPLATR`. Never delete or move it or `.git`.

---

## KNOWN LANDMINES (learned the hard way — do not rediscover)

- `launch()` is the dash/throw, **not** the slash. The swing is `dash(v)`.
- `dash(v)` takes a **velocity, not a unit vector**. A unit vector is a 1 px/tick
  dash and gravity beats it in four ticks.
- The player body is `run.world.player.position` — **not** `run.state.world`.
- A run needs `postRewards: true` or the director parks at `wave.phase:'choose'`.
- `run.tick()` takes no `dt`.
- `PLAYER_SIZE` lives in `src/levels.js`, not `physics.js`.
- Never write `world.player.velocity.x` directly — use `Matter.Body.setVelocity`.
- `staged: true` is a test rig with no wave; it cannot exercise dashes.

---

## WHAT CHANGED FROM THE USER'S ORIGINAL ASK

Nothing has been dropped. The user asked for: remove atlas/levels, ship now,
optimise graphics, compress + fast decompress, rewrite shop, procedural run +
high score, rewrite AI, everything before arcade easy on web, remove junk,
optimise for web. All eight map to C1–C8.

The one **honest correction**: "make it decompress quickly" cannot be the main
lever — gzip/brotli decompression of 500 KiB is already ~1 ms. The slow part is
**parsing and executing 1,095 KiB of JS**, so C6 (split the art engine) and C7
(defer non-critical) buy more than any compression tweak. This is recorded here
so it is not re-litigated from scratch.
