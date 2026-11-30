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
