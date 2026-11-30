# Chunk 15 — EFFECTS, GRAPHICS AND SMART LEVEL DESIGN (plan only)

A plan for the three things still outstanding from the brief: better effects,
better graphics, and a level design that is genuinely redesigned rather than
decorated. Nothing here is implemented.

The C14 plan covers how art *enters* the project. This one covers what the
level space and the effects layer should become, and then the single-item
image study that answers "generate 5, pick the best."

---

## 0. The measurement that justifies the whole level section

The user said the levels are "bottom-only" and that they want them "completely
redesigned". That is not an impression; it is measurable, and the numbers are
worse than the complaint.

| measurement | value |
|---|---|
| play arena (`ARENA` in `levels.js`) | **y −78,000 → +12,000** (90,000px tall) |
| furniture arena (`GEOMETRY_ARENA`) | **y −3,300 → +300** (3,600px tall) |
| every piece, all 6 scenes × 12 slots | y **−1,168 → +64** |
| playable interior actually used | **1.5%** of the vertical space |
| horizontal extent of furniture | −1,808 → +1,840 (arena is 4,800 wide) |
| room top / median / max | −1,168 / −1,168 / **−832** |
| room height: median / max | **1,280 / 1,280** |

So every one of the 72 rooms is a 1,280px-tall band of furniture sitting at the
bottom of a 90,000px shaft. The rooms do not *look* bottom-only because of
styling — they are bottom-only **structurally**, because the furniture solver
is given a 3,600px frame and authors into the bottom 1,200px of it.

That is the root cause, and it is one constant, not 72 hand-authored rooms.

### Three more findings the redesign must respect

1. **The solid surface is smaller than the art.** The `specimen` canvas is
   sized to a 312×166 composition (`drawSpecimen` translates to 156,83 with
   ~176px rays), but its CSS box is **min(61%, 216px) wide × auto height** —
   roughly 216×130. Art drawn near the canvas edges is scaled down and
   partially lost.
2. **Smart is already defined by code, and must stay satisfied.** `validateSheet`
   enforces: spawn well (±320) is a no-build zone; nothing solid inside the
   cube's 92px square; `MIN_PIECE = 48`; `MIN_GAP = 76`; a 180px `EDGE_MARGIN`
   band where banking happens stays empty; solids never overlap; and **G2** —
   every mountable step must be within `HOP = 320` of an already-reachable
   height. Any new vertical design is legal only if it passes all of these.
3. **Effects have hard ceilings, not guidelines.** `MAX_PARTICLES = 640` in
   typed arrays; `DIMENSION_FIELD` caps wakes 18 / impulses 8 / scars 14;
   `MAX_RENDER_PIXELS = 921,600`; WebGL post is gated by memory and cores
   (`postFXAllowed`). New effects spend from these budgets or they do not ship.

---

## 1. The item chosen from the 5 candidates

**Item:** a *severed plate* — the visual that says "this cut broke through
armour". Presentational only; no gameplay change.

Five candidates were generated from one prompt family, varying a single axis
each time, then measured by the C14 rubric (box-downscale to 32px, score ink /
contrast / edge density / dynamic range / centring).

| # | subject | full-frame | subject-box | verdict |
|---|---|---|---|---|
| 01 | plate torn on a diagonal seam | ink 0.084 | ink 0.974, edges 0.271 | fail — solid blob |
| 02 | side-on blade edge with severed chips | **range 2** | edges 0.232 | fail — flat, read failed |
| 03 | hexagonal lattice, one gold cell cracked | ink 0.090 | ink 0.862, edges 0.328 | fail — too busy |
| 04 | cogwheel with a snapped tooth | ink 0.117 | ink 0.424, edges 0.307 | fail — too busy |
| **05** | **slab splitting, gold seam between halves** | **0.170 — PASS** | **0.345 / 0.111 — PASS** | **SELECTED** |

**Candidate 05 is the only one that passes on both measurements, independently
computed.** That matters: the first pass (whole frame) and the second (subject
bounding box only) use different crops and different normalisation, and 05 is
the only image both agree on. 01 and 03 are the traps — in the subject box they
are 86–97% ink with the worst edge densities of the set, which is exactly the
"reads as a solid blob or as noise at 32px" failure the rubric exists to catch.

Why 05 is also the right *idea*, not just the right score:

- **It sits on the game's own axis system.** The seam is vertical, the split is
  horizontal — the same two axes the cube is locked to, which is why it reads
  as this game rather than as generic fantasy armour.
- **Its silhouette is two rectangles**, so it survives being drawn as a single
  32px path. Candidates 01, 03 and 04 all need curves or notches that cannot
  survive a `stroke-width 1.65` single path without turning to mud.
- **The gold seam is a value accent, not a hue change**, so it can sit on any
  kind's existing colour without breaking the colour code.
- **The floating slabs behind it give it a depth cue in one flat plane**, which
  reuses the accepted reading from `dimension-shatter.png` (level) without
  inheriting its rejected density.

Rejected on intent as well as score: 02's blade points off-axis and reads as a
weapon icon, not an impact; 04's cogwheel implies clockwork, a different game's
language; 01's torn diagonal is the most generic of the five.

**Acceptance for the shipped version:** re-authored as one `<path>` in
`shop-item-icons.js` house style (`viewBox 0 0 32 32`, `stroke-width 1.65`,
`fill="none"`, `stroke-linecap round`), scoring inside the icon gates as a
*path* (not as the reference), and legible in greyscale.

---

## 2. The level redesign — what "completely" has to mean

The instruction was explicit: not a cosmetic pass, not bottom-only. The
measured root cause is a 3,600px furniture frame inside a 90,000px arena, so
the redesign is framed as *giving the solver more room and better constraints*,
not hand-drawing 72 rooms again.

### L15.1 — The vertical band system
Give each room a **vertical extent that is a fraction of the arena**, with the
solver placing furniture in named bands rather than one floor cluster.
- Bands authored as percentages of the play space, so the same rule survives a
  resize: FLOOR (bottom 15%), MID (15–45%), UPPER (45–75%), CROWN (75–88%).
- **Acceptance:** across all 72 rooms, furniture reaches **≥ 45% of the arena
  height** (today: 1.5%), and **no band is empty in more than 20%** of rooms.
- Hard constraint: still passes `validateSheet` including G2 reachability, so
  every band is actually climbable.

### L15.2 — Traversal that is not "bottom only"
Add the traversal vocabulary the space implies but never uses: **cross-current
lanes** (a horizontal corridor at height), **drop shafts** (vertical gaps that
force a fall decision), and **bank chutes** (rails that redirect a launch).
- **Acceptance:** ≥ 60% of rooms contain at least one of the three; every
  traversal element is reachable and escapable (asserted by simulating a
  worst-case player path, not by inspection).

### L15.3 — Per-act identity, not per-act tint
Six acts currently differ by `ACT_MODS` scaling. Give each act a **structural
rule** (act 1: floor furniture only, the taught space; act 3: cross-currents;
act 5: shafts; act 6: all three interleaved).
- **Acceptance:** a blind 6-way classification of room plans by act beats
  chance by a measured margin, computed by the validator itself.

### L15.4 — Backdrops that carry the design
The 12 `backdrop` pieces exist but are decoration. Backdrops become **reads**:
a backdrop motif tells the player which act structure they are in before they
move.
- **Acceptance:** motif is derivable from the plan (not random), and the six
  motifs are distinguishable at 216px in greyscale.

### L15.5 — The validator as the design tool
"Smart" in this plan means **the generator refuses to make an unfair room**.
Extend `validateSheet` with the new rules (band coverage, traversal presence,
per-act structure) so a bad room cannot be generated at all, and the tests
assert the *properties*, never a screenshot.
- **Acceptance:** 72 rooms × 7 seeds = 504 generations, 0 failures, with the
  new rules active.

---

## 3. The effects plan

Effects already have a strong skeleton: T0–T4 tiers, 640-particle typed-array
pool, dimension field with caps, post-processing behind a capability gate. The
gap is not *more* effects — it is that effects do not yet **say anything about
the new level structure**.

### E15.1 — Depth-aware effects
Particles and impacts currently behave identically wherever they happen. Give
them a depth term so a hit in the CROWN band reads differently from one on the
FLOOR: parallax on spawn velocity, size by band, and dust only in the lower
bands.
- **Acceptance:** the same tier event in two bands produces measurably
  different particle statistics (mean size, spread) from one shared budget;
  total live particles never exceeds 640 (asserted continuously in a soak).

### E15.2 — Traversal effects
Cross-currents, shafts and chutes need a read: a directional flow field, a sag
curve, a rail glow. These are the "graphics" half of the request — the level
should look like it does what it does.
- **Acceptance:** each traversal element has a visible cue within one tick of
  entering it, and cues are capped by `DIMENSION_FIELD` when in fractured
  space.

### E15.3 — Effects that budget themselves
Wire the particle pool so a burst **reserves** from the 640 rather than
competing: T4 (60) cannot starve the ambient dust, and the ambient layer has a
guaranteed floor.
- **Acceptance:** a soak with continuous T4 bursts never drops the ambient
  layer below its floor, and never exceeds 640.

### E15.4 — The severed-plate effect (the item above)
The chosen candidate becomes the **armour-break** effect, drawn as vectors, at
the moment a plate is removed — reusing the two-rectangle silhouette so it
holds up at the smallest on-screen size (~61px) as well as at icon size.
- **Acceptance:** the effect reads as "plate, split, gold seam" at 61px;
  it costs ≤ 8 particles from the T3 band; it is pixel-stable under reduced
  motion.

---

## 4. What this chunk will NOT do

- **No hand-drawn replacement of the 72 rooms.** The measured defect is the
  frame the solver authors into; the fix is structural. Redrawing 72 rooms
  spends the budget on the thing a test cannot protect.
- **No raster art, no external assets.** Unchanged from C14: the bundle
  asserts every URL is `data:` or `#`.
- **No new particle system.** 640 slots in typed arrays is the contract;
  everything proposed here budgets against it.
- **No post-processing by default.** WebGL post stays behind
  `postFXAllowed`; nothing here may require it for the game to read.
- **No change to `validateSheet`'s existing rules.** They are added to, never
  relaxed — the spawn well and the cube square are why the game is fair.

---

## 5. Ordering

L15.1 and L15.5 come first and together: enlarging the vertical band without
the validator would ship unfair rooms. E15.3 (self-budgeting) is small and
unblocks everything else in §3. The severed-plate effect (E15.4) is first among
equal because the art is already chosen and measured.
