# THE ARCHITECTURAL STUDY (chunk 18 · A18.1)

Eight generated references for six act architectures. All **inspiration only** —
nothing here ships as an image; the build stays one inline vector file. What
ships is the *architecture read out of them*.

---

## 1. Why "40% coverage" was the wrong gate

Your brief said 40% coverage. Measuring the references showed that number alone
would have **rejected the best reference in the set.**

`act-foundry.png` is a gantry scaffold: 16.7% mass, **87.4% occupancy** — the
highest in the whole study. Thin structural members occupy space without filling
it. Scaffolding, gantries, cable nets and lattice towers are all architecturally
dense at low mass, and a mass-only gate would have thrown every one of them away.

So the study measures **two** numbers, and the gates read both:

| measure | definition | what it catches |
|---|---|---|
| **mass** | fraction of the frame that is solid | blobs, and rooms that are only a floor |
| **occupancy** | fraction of the frame within 42 px of any solid | whether you are *in a place* |

Mass alone says "how much stuff"; occupancy says "how much of the room is
architecture you can touch". A room wants high occupancy and *distributed* mass.

## 2. The measurements

| reference | mass | top | bottom | left | right | centre | occ | verdict |
|---|---|---|---|---|---|---|---|---|
| `act-twilight` | 45.5 | 21 | 63 | 40 | 19 | **71** | 70 | fails: top, right, centre |
| `act-twilight-b` | 43.3 | **0** | 72 | 32 | 48 | **54** | 60 | fails: top, centre |
| `act-tokyo` | 33.2 | 35 | **35** | 31 | 32 | 32 | **86** | fails: bottom |
| `act-foundry` | **16.7** | 9 | 18 | 20 | 18 | 17 | **87** | fails: mass, top, bottom, right |
| `act-manga` | 25.7 | 17 | 25 | 25 | 27 | 29 | 55 | fails: mass, top, bottom |
| `act-synth` | 47.5 | 35 | 47 | 35 | 40 | **56** | **88** | fails: centre |
| **`act-synth-b`** | **39.1** | **50** | **49** | **39** | **40** | **20** | **64** | **PASS** |
| `act-void` | 23.7 | 37 | 26 | 11 | 11 | 11 | **47** | fails: mass, bottom, left, right, occupancy |

Targets: mass 30–50, top 25–60, bottom 40–80, left/right 20–55, centre 8–35,
occupancy ≥ 55.

**One of eight passes every gate.** That is the study working: it is cheaper to
find out here than after 72 rooms are authored.

## 3. Two measurement bugs the study caught, in the tool

**Background was sampled from the corner pixel.** That is the standard trick and
it fails precisely on the frames this tool exists for: architectural references
put mass along the edges, so `act-synth-b` had a bone-white top-left corner and
measured **0.0% mass** — every pixel compared against white found no solid at
all. Fixed by taking the **dark mode of a luminance histogram**. It now reads
39.1%.

**`centre` is the gate that matters most and I nearly missed it.** `act-twilight`
and `act-synth` both score well on mass and occupancy and both **fill the middle
(71% and 56%)**. A room at 40% everywhere has nowhere to fight. The centre must
stay the emptiest region — that is why the gate is two-sided and caps it at 35%.

## 4. What each reference is still good for

Failing a gate does not delete a reference; it limits the claim. These are kept
because they answer a different question each:

- **`act-foundry`** — the low-mass / high-occupancy archetype. Proves filigree
  architecture works and that the mass gate must be a range, not a minimum. This
  is the reference for **PIER** and **SPAN** grammar.
- **`act-tokyo`** — the cleanest stacked-gallery language in the set, at 86%
  occupancy. Its only failure is a bottom edge at 35% instead of 40%, because it
  is a *gallery* and galleries have openings in the floor. That is a design
  statement, not a defect: it is the reference for **slots 2–8** of the gallery
  act where gaps in the floor are the point.
- **`act-void`** — monumental emptiness. Fails every distribution gate because
  emptiness is the subject, and is therefore exactly the reference for the void
  act's *reading*, while contributing nothing to the coverage target.
- **`act-manga`** — the collapsed-interior angle language, usable for the
  fracture vocabulary later.
- **`act-twilight`, `act-synth`, `act-twilight-b`** — rejected as *room* plans
  (they centralise). Keep for their **object shapes**: the ziggurat's stepped
  terrace and the lattice's L-masses are both useful tiles even though neither
  frame is a usable room.

## 5. What the passing reference says to build

`act-synth-b` is the only one meeting every gate, and it is worth reading why,
because it now defines the working grammar:

- **four clusters, four edges** — top-left hanging mass, bottom-right rising
  block group, a long slab jutting from the left, a tower on the right;
- **wide streets of void between clusters** — the centre reads as a crossing,
  not a hole, and it is empty at 20%;
- **coarse, unequal masses** — about fourteen shapes, L-shaped as often as
  rectangular, so it does not read as a grid;
- **one thin connector bridging a gap** — the only diagonal in the frame, and it
  is cyan: a single accent that means "you can cross here".

That last point is the most useful thing in the study. A gap with one thin
connector across it is a **traversal invitation**; the same gap without one is a
barrier. It is a two-pixel idea that carries a whole route.

## 6. What happens next

This study is A18.1. It produces no `src/` change and no gate yet — the gates
exist in `tools/level-study.mjs` and are proven against eight references.

Still to do before authoring 72 rooms:

1. **A18.2** — the tile kit, and specifically whether `act-foundry`'s filigree
   grammar and `act-synth-b`'s mass grammar can share one collider budget.
2. **A18.4** — the region gates become `validateSheet` assertions.

`act-synth-b` is the only reference that can be decomposed into a room *today*.
The other five acts need one more generation pass each against these gates,
which is the honest next step.
