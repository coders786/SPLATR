# P3 — BLUEPRINT (§13)

Branch `arena/61896ff6-splatr`, on top of `b47fa25` (P2).

## Verdict

**The blueprint is built, and it says the course set cannot be authored yet.**

P3 asked for seven artifacts. Five are delivered as derived data. Two cannot be
finished, and both for one reason: the builder makes **one shape**.

| §13 artifact | Status |
|---|---|
| 1 Interactable library | **DONE** — 22 families, 5 shipped, 17 planned |
| 2 Archetype library + ASCII | **DONE** — 17 outlines, **1 buildable** |
| 3 72-course table | **DONE, DERIVED** — all 72 build cleanly |
| 4 Topology+verb signature | **FAILING** — 6 signatures for 72 courses |
| 5 Mechanic ledger | **DONE** — derived from the table |
| 6 Unlock graph, ranks, pacing | **DONE** (par/mark/Codex blocked on bots) |
| 7 Difficulty curves + relief | **FAILING** — no act has a downward step |

## The two failures, measured

**1. V8 — signature collapse.** 72 courses express **6** distinct
topology+verb signatures, because there is exactly one buildable archetype
(`stair`) and six elements. Every course is `stair + <element>`. That is §2-P1's
diagnosis ("every course is the same staircase") still true — six variations
rather than one, but the room is the same room.

**2. F6b — no relief.** `courseShape` freezes `climb` at 4 and `hotTail` at 3 by
sector ~25. The tier keeps creeping via its in-act term, so acts 3–6 have
**identical** curves (4 4 4 5 5 5 5 5 6 6 6 6) and no tier ever falls. There is
no relief beat in any act.

Neither is a threshold to loosen. Both are engine work.

## What is genuinely delivered

- `src/blueprint.js` — 22 interactables (state/tell/reaction/combinations),
  17 archetypes with sketches, the computed 72-course table, mechanic ledger,
  ranks, unlock graph, pacing targets, and `blueprintProblems()`.
- `docs/BLUEPRINT.md` — 529 lines, **generated**, every value from the engine.
- `scripts/check-blueprint.mjs` — the §18 gate, three modes.
- `test/blueprint.test.js` — 23 tests.

## Honesty decisions worth recording

**The act-structure conflict.** §13 wants 6 acts of 12, one scene per act. The
engine runs 4 sectors per scene, so an act spans **three** scenes and the six
scenes cycle three times over 72. Both give 72 courses; only one is true. The
cadence is now declared as DATA with `derivable: false` on the six-act variant
and a `blockedBy` reason, rather than derived from the wrong function and
relabelled. Fixing it is one edit plus a `sceneAt` that takes a rate.

**Two false-alarm validator bugs, both caught by their own nonsense output.**
1. Comparing `vocabularyAt()` ids to `KIT` tags — 374 "unbuildable family"
   problems. The engine has **two vocabularies**: design verbs (spine, rail,
   launch) and build atoms (plinth, spring, cutter). They are not the same
   namespace.
2. Reading `ELEMENTS[].locks` as a kit tag — 102 more. `locks` names the
   *element*; `gateFor()` builds each element's own pieces with fallbacks.

The honest check is against what `gateFor` can emit. A validator that reports
374 failures on a working system is worse than no validator.

**Par, marks, Codex, star gates are left EMPTY.** PAR is
`ceil(expertMedian × 1.25)` and needs the H9 bot, which is P4(e). Typing values
now would be the hand-typed number §5/M25 forbids. They are listed with what
blocks them, not guessed.

## The gate

`scripts/check-blueprint.mjs` is wired into `npm run build`:

| Mode | Behaviour | Now |
|---|---|---|
| `--check` (build) | fails on regression past `reports/p3-baseline.json`; baseline may only move **down** | **PASS** (73 = baseline) |
| `--strict` | fails on ANY violation — the P4(e) target | **FAIL** (correct) |

I tested the regression path by lowering the baseline to 10: it exits 1. A gate
that cannot fail is not a gate.

## Verification

| Check | Result |
|---|---|
| Suite | **1749 tests, 1695 pass, 0 fail** (23 new) |
| Build | 1396.2 KiB, one file, blueprint gate green |
| Blueprint in bundle | **no** — tooling only, 0 bytes |
| `blueprintProblems()` | 73 — intentionally failing, pinned by test |
| Gate regression test | exits 1 when baseline is exceeded |

## Next: P4 must do these first

1. **A second buildable archetype.** Nothing else unblocks V8. Highest value
   change in the plan.
2. **Land the shipped-adjacent families** (mirror, switch, gate, weight,
   pressure, node) — six families that turn one verb into six.
3. **A relief beat per act** (F6b).
4. **Then** the H9 bots → PAR, marks, pacing.

Order matters: each unblocks the next, and 1 and 3 are the difference between
72 courses and 6 courses wearing 72 numbers.
