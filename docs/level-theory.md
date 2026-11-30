# Level theory: chambers → courses

## The complaint, in the user's words

> "parkour and like course full style course, with new elements each 2 level after. full redesign of level theory."

The measured evidence agrees. `geometryFor(7, 'twilight', 1)` returns:

```
plinth  x   208  y  -192  w 560 h 256
plinth  x  -768  y  -192  w 560 h 256
plinth  x   640  y  -512  w 320 h 160
plinth  x   640  y  -832  w 320 h 160
...
plinth  x -2048  y -2432  w 320 h 160   ← 8th identical rung
```

Eighteen blocks in a big box: two wide banks, a vertical ladder of eight
identical 320x160 rungs, two springs, a 64x64 speck. **No start, no goal, no
route.** A player is put in the middle and asked to survive. That is an arena
with debris in it, and it is why 100 screenshots read as "the same room".

## What a course is

A course is a **line through space with a beginning, a goal, and a verb
attached to each jump**. Four properties, each of which is testable:

| property | meaning | why it matters |
|---|---|---|
| **ORIENTED** | start edge → goal edge | a course is *travelled*; an arena is *survived* |
| **CHAINED** | node N's exit surface is in node N+1's reach envelope | the line is literally possible |
| **METERED** | each hop is labelled EASY / SOLID / LONG / SPRING | difficulty is authored, not emergent |
| **GATED** | an element locks the exit until it is used | the element is a *verb*, not decoration |

## The reach envelope (the physics that authors the course)

Everything below is measured from `physics.js` constants, not guessed:

| move | rise | run |
|---|---|---|
| walk hop | `HOP` = 320 | ~320 |
| dash | `MAX_SPEED` = 42/ticks | long, decays |
| spring | 1,167 | vertical only |

So a legal chain-of-hops uses rises of 320 (one hop), 640 (two hop), or 1167
(spring). A rise between those numbers is a hole in the course.

## Element cadence: one new verb every 2 levels

The user asked for "new elements each 2 level after". Six verbs over twelve
levels, then the scene loops with the verbs combined:

| levels | element | the verb it adds | locked by |
|---|---|---|---|
| 1–2 | `spine` | the hop chain itself | — |
| 3–4 | `rail` | traverse without landing | rail at exit |
| 5–6 | `launch` | the spring takes you up | spring at goal |
| 7–8 | `shelf` | bank off a wall, keep speed | shelf between nodes |
| 9–10 | `hazard` | the course bites back | hazard over the line |
| 11–12 | `crucible` | everything, one line | all of the above |

Levels 1–2 use only hops. Level 3 adds rails *and still uses hops*. Nothing is
ever removed, so the vocabulary monotonically grows — which is what makes a
course teachable.

## What this replaces

`ACT_SHEET`'s five beats (OPEN / FUNNEL / PINCER / ARENA / CLIMB) and
`ROOM_FORMS`' twelve enclosed chambers. Both describe *a room to fight in*.
Neither describes a line to travel. The twelve chamber forms stay on disk and
keep passing their gates — they become the art of the act's **set**, not its
playfield. The playfield becomes a course.

## Scope discipline (what I will not break)

- **G1–G5 geometry gates** stay. A course is still measured with
  `validateSheet`, and every course must pass or be rejected.
- **The spacing gates** (`mass .30–.50`, `centre .08–.35`, occupancy ≥ .55)
  stay for *chamber* sheets. A course is a different object with its own gates;
  it does not get to silently relax theirs.
- **The distinctness bar** (IoU ≤ .80) stays.
- **No enemy behaviour change.** The course changes where the fight happens,
  not what the enemies do.
- **Vector art only.** Courses are rectangles in the existing `PIECE_MATERIAL`
  vocabulary.

---

# Measured, second pass: what the numbers forced

Everything below was found by measuring the shipped builder, not by reasoning
about it. Each entry is a defect that passed every legality gate and still made
the level read wrong on screen.

## The course box is 2760 × 2240

`COURSE_W = 2760`, `COURSE_H = 2240`, centred on spawn. Interior width is
**2152 px** after the 320 px start pad and the 288 px goal pad.

Two earlier boxes were wrong and both were caught by measurement:

- **1880 px** could not carry five hops at a usable minimum. Every gap collapsed
  to 48 px and the route read as a row of touching blocks.
- **1760 px tall** capped `maxClimb` at 4, so levels 5–12 all shared one summit.
  2240 gives six climbing hops of headroom.

## Hop count is level-scaled

```
k = clamp(round(2152 / 550) + floor((local - 1) / 4), 3, 7)
```

4 hops at levels 1–4, 5 at 5–8, 6 at 9–12. Climb by level: **L1 640 →
L5 1280 → L9–12 1920**.

## A gap is a JUMPS, not a distance

This is the finding the first pass missed. Legality says a hop is possible; it
says nothing about whether the chain reads as *designed*.

Measured on seed 11 level 1: gaps of `304, 224, 224, 592` — every hop legal, and
the level still looked like floating debris. The 2.6× spread means the long jump
is not a harder version of the short one, it is an unrelated distance.

**The gate: adjacent hops stay within 1.8× of each other.** Three mechanisms
enforce it:

1. **Foothold budget solves for k.** Fixed 200–344 px footholds are right at
   k=4 and impossible at k=6: five footholds plus the goal came to 1568 px,
   leaving 584 px for six gaps that each need a 176 px minimum — a 472 px
   over-run. Widths now derive from the gap budget.
2. **Local relaxation** pulls outliers toward their neighbours while preserving
   the sum, so the climbs stay short and the runs stay long.
3. **The goal pad's width IS its distance from the last foothold.** Not an
   independent variable. Treating them as independent is what produced the
   592 px last jump twice.

Result: spreads of **1.27–1.40** at every level, against 2.6–3.5 before.

## Three separate bugs all looked like "the camera is wrong"

Worth recording because two of them were invisible in the code.

- **The lens fitted the whole course.** At 1440 px that is a 0.44 scale: the
  46 px player cube drew 20 px and read as a speck. Floor of **0.72**.
- **`ay = 0.78` pinned the player to the bottom of the frame.** Correct for an
  arena; wrong for a course, which climbs. The route's vertical centre now
  drives the frame.
- **The camera's net pulled the top edge to `player - 16%`**, so standing on the
  start pad put the summit at screen y −433 — the route was *above the screen*.
  The net now allows the top edge to run ahead until the course's own bottom
  edge fits.

## What the audit's F1 could not fix

The value contract asks for surface-vs-ground ≥ 4.5 and player-vs-piece ≥ 4.5.
Sweeping every luminance between a near-black ground (`#080b13`) and a near-white
player (`#e8e4d8`), **the best achievable minimum is 3.90 : 1**. The two targets
are mutually exclusive at this exposure.

Pieces therefore take the 4.5-vs-ground gate (twilight `#6d7fa6` = 4.91) and the
player is separated by **hue and contour**, which is what the cube's `#1b1624`
body edge is for. The measurement is recorded rather than the number relaxed.

## F2 is a backdrop problem, still open

After the piece repalette the mud band moved 90.8% → 83.8% and the district
planes were stepped (sky/haze/far/mid/edge/near). It did not reach the gate, and
the reason is now established: **49% of a frame is two flat backdrop tones**
(`#222233` at 32.1%, `#111122` at 16.9%). The remaining mud is the city, not the
platforms. No amount of piece palette reaches it.
