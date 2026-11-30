# Chunk 15 shipped — L15.1 + L15.5, the vertical bands and the validator

**Status: SHIPPED and measured.** This is the first chunk since C13.1 to change
`src/`. Everything below is a read of the real code or a real measurement, not a
plan.

---

## 0. The number that started it

```
before:  72 rooms, 1,140 pieces, highest piece 4.03 hops
         UPPER empty in 72 of 72 rooms
         CROWN empty in 72 of 72 rooms
         vertical use of the lane: 39.8%
```

The complaint was "bottom-only levels". The diagnosis in the C15 plan was that
the solver was handed a frame far shorter than the arena. That was **wrong in
one detail and right in the important one**, and measuring found the real cause:

**The frame was never the problem. The SCHEMA was.**

`STAGE.topHop = 4` in `src/room-solve.js` caps every authored bar at four hops
= 1,280 px. CROWN begins at 2,430 px. No amount of authoring new floor plans
could have put a piece in the top band, because the solver would not accept one.
The rooms were not bottom-heavy; they were bottom-**only by construction**.

Two more measured facts shaped the fix:

| fact | value | consequence |
|---|---|---|
| spring rise | **1,167 px** (3.65 hops), `SPRING_RISE` matches physics to 0.2 px | springs alone can reach UPPER, not CROWN |
| springs on the sheets | **84**, every one on the floor, in **3 of 6** scenes | a spring-dependent fix would leave half the game behind |
| reachable envelope | 72% of the lane | the space existed all along; it was unused |
| spring is `solid: false` | — | it can never be a G2 "step"; it is a launcher |

---

## 1. What was built

### The band table (`src/level-kit.js`)

`BANDS` — FLOOR 0–15%, MID 15–45%, UPPER 45–75%, CROWN 75–88% — as
**fractions of the lane**, not pixels, so the same rule survives a resize. Plus
`bandOf(y, lane)` and `bandTop(lane, name)`.

CROWN stops at **88% and not 100%** for a measured reason: the lane is already
the arena minus the 180 px banking band, and G3 forbids a piece crossing it. A
piece whose top reached 100% would have its own body in the banking lane.

### The ascent (`src/room-plans.js`)

A staircase generated once per room: rungs of 320 px, one hop apart, running
inward from the wall in the room's quieter outer third, climbing **8 hops** to
put the top rung's surface at 2,560 px — inside CROWN, below its ceiling.

It is **generated, not authored**, for one reason: authoring it into each of the
12 room plans would mean satisfying the spawn court, the edge band, the carpet
rule and the similarity gates twelve times by hand. Generated once, there is one
place to be correct.

It is built from `deck` → `plinth`, which **every** scene kit contains, so it
needs no spring and no scene-specific fallback.

### G2 now models the spring (`src/level-geometry.js`)

`validateSheet`'s reachability walk understood only a **320 px mount**. That is
correct for a ledge you run at, and wrong for the whole top half of the frame,
where nothing walks. Left alone, the validator would have **rejected every room
that reaches UPPER or CROWN** — "above one hop from any reachable step" — which
would have forced a choice between relaxing G2 (licensing genuinely unreachable
furniture) or never having bands at all.

So G2 learned about the spring: a spring extends reach by `SPRING_RISE` from
anywhere the walk already reaches, and **must itself be reachable**, so a spring
cannot be used to justify a ledge floating in the dark.

`STAGE.topHop` moved 4 → 5: enough for a room's own tall mass to meet the foot
of an ascent, still far below CROWN so no authored bar can invent a ledge.

---

## 2. The three bugs the work found, and how each was caught

These are worth recording because each was invisible to inspection and each
would have shipped broken.

**1. The inverted predicate.** The ascent was kept when validation *failed*:
`return validate && !validate(climbed) ? climbed : room`. `validate` is a
predicate returning **true when legal**, so this kept exactly the rejected
sheets. Result: **0 ascents in 72 rooms.** Caught by measuring, not by reading.

**2. Skipped rungs broke the ladder.** The first repair skipped obstructed
rungs and continued climbing, so a bank across hops 2–3 produced rungs at
1, 4, 5, 6 — and G2 rejected them, correctly: **nothing climbs from hop 1 to
hop 4.** Measured, 19 of 72 rooms lost their ascent to
"above one hop from any reachable step". A staircase with a two-hop hole is not
a staircase; a column is now either complete or it is not used.

**3. The seed changed the piece COUNT.** The ascent's height was derived from
whichever sheet the seed picked, so two seeds produced 28 pieces and 20.
`test/level-geometry.test.js` pins that two seeds must agree on the piece count
and the vertical stack — a composition that moves with the seed is not a
composition. Fixed by appending the ascent in **`buildRoom`**, the authored
base, so both entry points agree, and by making the column search use a fixed
order rather than the room's own geometry.

Each of these was found by a measurement or a test, and none by reading the
diff.

---

## 3. Measured result

| measurement | before | after |
|---|---|---|
| pieces in the game | 1,140 | **1,703** |
| highest piece | 4.03 hops | **8.00 hops** |
| vertical use of the lane | 39.8% | **78.8%** |
| UPPER band | empty in 72/72 | **populated 216 pieces** |
| CROWN band | empty in 72/72 | **populated 72 pieces** |
| rooms with an empty band | 72 of 72 | **0 of 72** |
| validate failures, 504 generations | — | **0** |
| pieces visible from the spawn camera | — | **54.4%** (926 of 1,703) |

**Acceptance, all met:**

- furniture reaches **≥45%** of arena height — measured **78.8%**, in **504 of
  504** generations;
- **no band empty in >20% of rooms** — measured **0 of 72**;
- **504 generations, 0 failures** — measured **0**.

---

## 4. Regression status

| gate | result |
|---|---|
| test suite | **1776 tests, 1722 pass, 0 fail, 54 skipped** (baseline was 1771/1717/0/54) |
| new tests | **5**, all in `test/level-geometry.test.js` |
| build | `dist/index.html` **1423.2 KiB**, one file, vector only (was 1421.9, +1.3 KiB) |
| bundle cap | 1460 KiB — inside |
| browser smoke | **not run**: this sandbox cannot reach `googlechromelabs.github.io`, so no Chrome. Geometry verified numerically instead (see below). |

The five new tests assert **properties, never a screenshot**: the band table is
contiguous and its ceiling keeps the edge band legal; every one of the 72 rooms
reaches CROWN and leaves no band empty; every ascent rises exactly one `HOP`
per rung and ends in CROWN; the ascent does not depend on the seed; and 504
generations validate with zero problems.

**One honest limitation recorded in the tests.** A room whose floor near the
ascent column is fully built over cannot start its staircase at hop 1; there the
climb begins above the obstruction (measured: `twilight` slot 12 starts 1,092 px
up, 3.4 hops). That is legal — the foot must land somewhere the player can
stand, which is what G2 proves — so the test asserts the ladder's integrity and
that it **ends** in CROWN, rather than asserting the foot is on the floor.

---

## 4b. The defect the RENDER found, which 1,776 tests did not

After the first ship, the level atlas was drawn straight from `geometryFor` —
not an AI image, the real output — and the picture showed something no
assertion had caught: **72 rooms contained only 5 distinct ascent shapes**, and
a single column carried **46%** of them. Thirty-three rooms climbed the same
vertical bar in the same place. The schema had stopped being bottom-only and
become bottom-plus-a-ladder, which reads as wallpaper.

The fix keeps the invariant that forced the flatness and removes the flatness:
the search order is derived from the **slot** (a property of the level) instead
of being fixed, so slot 1 starts at the left wall, slot 2 at the right, slot 3
one column in, and the twelve rooms of an act get twelve different staircases —
while every seed of a given room still gets exactly the same one.

| | before fix | after fix |
|---|---|---|
| distinct ascent shapes | 5 | **10** |
| most common column | 46% of rooms | **25%** |
| validate failures, 504 gens | 0 | 0 |
| empty-band instances | 0 | 0 |
| rooms reaching ≥45% | 504 of 504 | **504 of 504** |

This is the argument for drawing the thing. Every number was green on the day
the ladder was uniform.

## 5. What this chunk did NOT do

- **L15.2** — cross-currents, drop shafts, bank chutes. Not started.
- **L15.3** — per-act structural identity. Not started.
- **L15.4** — backdrops as reads. Not started.
- **No hand-redraw of the 72 rooms.** The authored plans are untouched; the
  ascent is added around them.
- **No relaxed fairness rule.** G2 got *stricter* (it now proves a spring is
  reachable) rather than weaker.
- **Enemies still cannot stand on furniture** — they clamp to `ARENA`. The
  bands are for the player's traversal and the room's read; making enemies
  geometry-aware remains its own project, as the roadmap records.
