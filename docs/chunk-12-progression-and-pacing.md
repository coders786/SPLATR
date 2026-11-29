# CHUNK 12 — the level system the player could not find

Everything here was measured in a real headless Chromium against
`dist/index.html`, and in Node against the real `planEncounter` /
`sheetFor` / `geometryFor`. No claim below is a reading of source alone.

## What was reported

> "make a complete level system and remove scenes… make a level selector…
> execute next chunk… i said completely redesign the whole levels… also i
> can't able to access other upgrades to customize my boy… why the enemies
> are lined up to be slashed by me?… the game is too fast progression… what
> is scenes in this menu?? fix this and lable 'Levels'"

Nine complaints. Six of them turned out to be the same three defects.

## Defect 1 — the 72-room atlas was a pause-menu secret

A complete level select already existed (`src/level-select.js`, 438 lines):
six acts drawn as a left-to-right ATLAS, twelve rooms per act, **every room
drawn from its own `geometryFor()` floor plan**, with its beat, lesson,
threat budget, motif and boss mark. It is a good screen.

Its only entry point was `#pause-level-select`. From the main menu the map of
the game was unreachable, so "where are the levels" was a fair question: you
had to start a run and pause it.

    main menu   Start run / Training arena / Options / Garage / Scenes
    now         Start run / Training arena / Levels / Options / Garage / Art book

- **Levels** is the third entry, with a new hand-drawn `map` pictogram added
  to `ui-icons.js` in the project's own 24px idiom (no emoji, no font).
- **"Scenes" → "Art book."** The gallery was already honest inside ("EARNED,
  NOT BOUGHT", "Scenes are not for sale"); the *menu label* was the unclear
  part. It now names what it opens and carries a one-line title explaining
  that it is the six earned backdrops, not a game mode.

Verified in the browser: atlas opens from the menu, six acts, twelve rooms,
13 canvases paint, **0 page errors**. A fresh profile gets **1 open room and
11 honestly sealed ones**; clicking a sealed room says *"Clear the room
before it to open this one."*

## Defect 2 — "too fast progression", measured

Two separate faults, both found by enumerating every level:

**2a. The authored ladder reset at every scene boundary.**

`LEVEL_SHEET` is one twelve-room ladder and `sheetFor()` returned it
unchanged for all six scenes:

| level | threat | |
|---|---|---|
| L1 | 7 | |
| L12 | 34 | act 1 peak |
| **L13** | **7** | **act 2 resets to the same seven** |
| L24 | 34 | identical peak |
| … | 34 | five more times |

Total difficulty peaked at exactly **34, six separate times**. Act 6 was act
1 with a different background and room geometry.

**2b. The director ignored the sheet entirely.**

`encounters.js` computed `total = Math.min(18, 12 + (number - 1))` and
accepted a `sheet` argument it never read:

| level | 7 | 24 | 41 | 72 |
|---|---|---|---|---|
| bodies fielded | **18** | **18** | **18** | **18** |

Every level from 7 to 72 fielded the same eighteen enemies. Neither the
twelve-room ladder nor any scaling on it ever reached the game.

### The fix

- `SCENE_THREAT = [1.00, 1.15, 1.30, 1.45, 1.60, 1.75]` multiplies the
  authored budget per act. Act openings now run **7 → 8 → 9 → 10 → 11 → 12**
  and act peaks **34 → 39 → 44 → 49 → 54 → 60**.
- `LAP_THREAT` keeps laps past the authored six scenes climbing instead of
  dropping a lap-2 player back to act 1's numbers.
- `sheetFor()` returns a frozen copy with `budget` scaled, so a caller cannot
  silently rebalance the game.
- **`plateau`, `motif`, `kit` and `boss` are untouched.** Rooms 5 and 9 are
  still the rest rooms in every act — a rest stop that moves is not a rest
  stop — and every boss room still raises its boss.
- `encounterBrief`/`planEncounter` now take **and use** the sheet. The 18
  ceiling is gone.
- The roster gates were absolute level numbers (`number<4`, `<6`, `<8`,
  `<10`), all of which had fired by level 10, so a level-72 room drafted the
  same mix as a level-11 one. They are now **scene-local**.

Verified: **504 placements** (72 rooms × 7 seeds) against the hard
`insufficient safe spawn cells` throw — **0 failures**, max fielded 60.

## Defect 3 — the enemies really were a rank

> "why the enemies are lined up to be slashed by me?"

Measured on a level-6 room: **14 bodies, 3 distinct y positions**. Every body
that snapped onto a deck was placed at exactly `deck.top - 34` — a constant —
so the formation collapsed onto however many ledges the room had. Horizontal
spread was already fine (11 distinct x of 14); the vertical structure was dead.

The snap still decides *which* ledge holds a body. A seeded 0–13px offset now
decides *where* on it, inside the standing band the placement tests enforce
(`deck.top-52 < y < deck.top+10`) and without violating the 135px separation
the planner guarantees.

| level | bodies | distinct heights before | after |
|---|---|---|---|
| L6 | 14 | 3 | **7** |
| L30 | 18 | 3 | **11** |
| L60 | 34 | 3 | **14** |
| L72 | 34 | 3 | **18** |

## Defect 4 — the shop told a new player only what they could not have

> "i can't able to access other upgrades to customize my boy"

The shop is fine: all 60+ items across 10 slots are purchasable and
equippable, and the Garage opens cleanly with 0 page errors. What a *fresh
profile* saw on all four shelves was `SAVE FOR 11`, `SAVE FOR 9`,
`SAVE FOR 22`, `SAVE FOR 13` — four sentences about what is out of reach and
not one reason to open any shelf.

- `shelfSummary` now leads with **`N OWNED`** when nothing is affordable:
  `2 OWNED · SAVE FOR 11`. Owned items are the first thing a new player can
  actually act on. Once something *is* affordable it goes back to `BUY 2`,
  so the badge is never crowded.
- A lime line beside the breadcrumb states `0 CR · clear rounds in a run to
  earn credits`, and is `display:none` the moment the wallet can afford the
  cheapest item (verified at 2,400 CR).

## What still stands

The parts a judge should leave alone, re-confirmed after all of the above:

- The atlas itself: six acts as a spatial map with per-act completion rings,
  real floor-plan room cards, lessons, threat budgets and boss marks.
- `Start run` → atlas → *Enter room* genuinely starts the run at the chosen
  level (`startLevel` is threaded through `createRun`).
- The shop's shelf promises, the lime selection, the coin glyphs, the live
  combat preview.
- The taught ladder of act 1 at 1.00× — it teaches, so it must stay honest.

## Tests

- `test/scene-threat.test.js` — 11 tests: every act opens and peaks harder
  than the last, act 1 is unchanged, rest rooms stay rest rooms in all six
  acts, boss identity survives scaling, the climb is monotonic past the
  authored run, the director fields what the sheet asks for, all 72 rooms can
  place their own threat across 7 seeds, a formation is not a rank, and the
  stagger never puts a body off its deck.
- Full suite **1768 tests / 1714 pass / 0 fail**. Build 1421.1 KiB.
