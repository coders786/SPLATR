# Rooms you can SEE — the lens rule, and the design that follows from it

Status: **plan, being implemented.** Supersedes the "full-width, full-height" framing
of the room-plans rewrite (commit `f7b09b5` and after).

## 1 · What the evidence says

Three artefacts, all from production code:

| artefact | what it showed |
| --- | --- |
| `docs/level-screenshots/scene-twilight.png` | twelve consecutive rooms. **Eleven are the same picture**: two fan dials, one horizontal rail, one lamp. |
| `docs/level-select-evidence/programme.png` | 72 cells. **Six acts share one room shape**: per-letter markings move, the geometry does not. |
| `docs/level-screenshots/level-07-twilight-A3.png` | one frame, played. Floor, player, five enemies. **One horizontal beam.** The room is not in the shot. |

The last one is the important one, because it is the game. Counted:

```
visible world at 960×540    1387 × 780 px     (camera: min(w/1330, h/780), no dolly)
lane                        4440 × 3240 px            = 3.2 × 4.15 screens
rooms with NO furniture on screen at spawn   36 / 72
rooms with ≤1 piece on screen at spawn       48 / 72
furniture area on screen at spawn             3.2 %
```

So this is not a taste problem, and it is not the art. It is an arithmetic one:

> **The rooms were authored for a plan view. The game is played through a 1387 × 780 window.**

Every plan in `room-plans.js` currently spreads its furniture across the full 4440 px lane and up
to 10 hops (3200 px) — a good composition when photographed from above, and invisible at the
only distance the player ever sees. The screenshots are what that looks like: an empty stage.

## 2 · The mistakes I made, named

1. **I optimised the wrong frame.** I wrote plans that fill the arena, then measured "fillX ≈ 92–98 %".
   That metric rewards exactly the failure. *Measuring the build, not the play.*
2. **I made one plan per slot and assumed that was variety.** A slot is reused once per act, so
   "twelve rooms" is really **twelve silhouettes and six recolours** — 6 shapes is all a player
   ever learns. The programme sheet proves it in one glance.
3. **I put the FX above the fight.** Kill punctuation and imprints are authored for the room's
   middle band, which the camera can never show; at spawn you see none of it.
4. **AI-slop signals in the HUD.** Pips made of `●`/`○` glyphs at 7 px, and a `<span>` of `N` used as
   a spacer. Both are decoration standing in for information; both read as machine output.
5. **Two of the four "OPEN" rooms are the same room.** The act rules already forbid repeating a
   *beat*; they said nothing about repeating a *shape*.

## 3 · The lens rule (new, binding)

```
LENS = { w: 1387, h: 780 }   // at 960×540; camera.js pins the scale, it never dollies
```

- **E1 · the spawn frame is load-bearing.** The window centred on the spawn, floor at its bottom
  edge, must contain **≥ 4 pieces** and **≥ 3 distinct silhouettes** (deck / wall / roof / gate /
  hang / ring). A room that opens on an empty stage is a failed room, whatever the plan looks like.
- **E2 · the camera may pan across a room, never hunt for it.** The room's content extent must be
  **≤ 2.5 × 1.8 lens** (≈ 3470 × 1400). Anything taller than ~1.8 lens is never in the shot (7 slots
  are currently 2.7–4.1 lens tall).
- **E3 · no heights above 4 hops.** 4 hops = one lens above the floor. Above that you climb into a
  room you cannot see, which is where the current CLIMB rooms (10 hops) lose the player.
- **E4 · silhouette spacing.** Two solids in the same screen must differ in one of: top height,
  width, or role. Two 320 px plinths at the same height in one frame read as one wall (E1's
  "distinct silhouettes" is the count of survivors).
- **E5 · the stage is the set, the frame is the fight.** The set may be full-bleed (it is
  background); furniture stays within 2 lenses.

`roomMetrics()` gains the frame-relative numbers so the gate is measured, not asserted:

```
inFrame      pieces whose rect overlaps the spawn lens
inFrameArea  furniture area inside the lens / total furniture area
spanLensX    content extent / lens.w        (E2)
spanLensY    content extent / lens.h
shapes       distinct {role,top,width} triples inside the lens   (E1)
tiers        0 = everything ≤ 1 lens, 1 = within 1.8               (E3)
```

## 4 · The plans, rewritten around the window

Coordinates stay in modules (160 px) from the spawn. The **frame** is
`|m| ≤ 4.3` and `0..4.8 hops above the floor`; "stage 2" is the next windowful out
(`|m| 4.3..8.6`) and is only entered after the player has already moved.

Shape grammar (all new — the old grammar produced one silhouette):

| glyph | name | reads as | use |
| --- | --- | --- | --- |
| `arch` | gate | two posts, one lintel, walk through | doors, chokes |
| `table` | table | a slab on two legs, crawl under | shelter, sightline break |
| `step` | stair | one-hop bank, offset | climbing in frame |
| `pinch` | pinch | two walls, 3 modules apart, ceiling between | the funnel |
| `well` | well | floor + rim, you drop in and must climb out | the pincer |
| `tower` | tower | narrow, tall, nothing to stand on but the top | the climb |
| `aisle` | aisle | two long rails, a corridor of air between | the boss run |

Each act gets a **material** (kit) and a **shape bias**, not a copy:

| act | kit | bias |
| --- | --- | --- |
| twilight | plinth, spring | low, wide, all in frame; the pads are the only height |
| tokyo | + column, roof, anchor | arches and lids; columns become the arch posts |
| foundry | + spring, cutter, roof | gates and breakables: the room is edited by cutting |
| manga | + roof, cutter | tables and lids: read the ceiling before you cross |
| synth | + column, anchor, roof | aisles and towers: speed routes, vertical |
| void | + spring, roof, column | wells and pins: negative space, few pieces |

## 5 · The twelve slots (each now announces itself inside one window)

The beat stays what the act sheet says; the SHAPE is what makes the slot itself.
All twelve are authored to E1–E5. `f` = framer (`at`, `top`, `ground`).

1. **OPEN · first-floor** — two one-hop banks and a table over the middle; nothing above 2 hops.
   *In frame: 5 pieces, 3 shapes.*
2. **OPEN · the-arch** — an arch straddling the spawn, its lintel at 3 hops; the room is a door
   you walk through. *4 pieces.*
3. **FUNNEL · the-lid** — gate · throat · gate, lid at 3; the safe line is one module wide and
   the whole thing is **inside the frame**. *5 pieces, 4 shapes.*
4. **ARENA · boss-box** — a low ring inside the frame, two breakable lips, no lid: the boss's
   floor is the frame.
5. **OPEN · wide-room** — the flattest room in the game: four banks, one long low table, the
   horizon is the set. Deliberately, the only "quiet" screen.
6. **PINCER · two-ways** — two staircases climbing AWAY from the spawn, each with its own lintel;
   the well between them drops you back to the middle.
7. **CLIMB · the-stair** — a real staircase in frame: four one-hop steps to a 4-hop landing;
   stage 2 is the reward, never the route.
8. **ARENA · second-box** — boss-box plus a gallery at 3 hops over one side: the box has learned.
9. **FUNNEL · the-chute** — a `pinch` whose throat is vertical: two walls 3 modules apart, a
   lid at 2 and another at 3. You read it by its shadow.
10. **PINCER · crossfire** — two crossbars at 2 and 3 hops from opposite wings, meeting over the
    spawn, with a cutter on each approach: the crossing is deletable.
11. **CLIMB · the-ascent** — a `tower` at one end, visible from the spawn, with four steps spiralling
    it; the room is vertical but never taller than 4 hops.
12. **ARENA · warden-box** — the ring, the two lips, plus one arch per side at 4 hops: everything
    the act taught inside one window.

## 6 · Order of work

1. `lens.js` — the constant and the six new metrics. **Measure first, so the rest is checkable.**
2. `room-plans.js` — the twelve rewritten plans above, authored in frame coordinates.
3. Fix E1–E5 gate tests in `test/level-rooms.test.js`; re-run the 72-room sweep.
4. Set: re-author the twelve sets so the frame's edges are framed and its middle is clear.
5. HUD: remove the glyph pips and the `N` spacer; the atlas node becomes a progress ARC.
6. Evidence: `level-screenshots` (the camera is the test) + `programme.png`.


---

## 7 · Where this stands (honest status)

**Done and measured**

- `src/lens.js` — the lens constant and E1–E6; `lensProblems()` is the gate.
- `src/room-solve.js` — bars → legal pieces. Enforces the spawn well, the build
  band, G1's gap rule, and prefers slots clear of the rush corridor.
- The twelve plans rewritten as shape intents; `ACT_MODS` gives each act an
  additive dimension (mirror / extra anchors / cutters / lid / vertical / void).
- **72/72 rooms pass E1–E5; 2880 (seed × scene × slot) rooms: 0 invalid.**
- **72 distinct rooms; every slot is 6/6 distinct across the six acts.** The
  programme sheet's "six acts, one silhouette" is fixed — measured, not asserted.
- The floor exists now: `drawLevelFloor` paints the walk line at the arena floor
  datum, so the cube stands on something in every frame.
- Furniture has a per-scene MATERIAL (`PIECE_MATERIAL`) with grain, a lit top
  edge, and a contact shadow. The scene reaches the painter, so Tokyo no longer
  reads as twilight.

**Not done — the one real blocker**

`test/unified-rush.test.js` chains nine enemies along y = −200 and expects seven
kills. It now gets six. A one-hop deck whose body sits at y −192..−144 reaches
into the chain's line, and `chainSight()` still counts it. I changed that model
five times (full ray → height filter → body band → body cone → post push-out)
and each time another piece became the blocker, because the band the test chains
in is *inside* the geometry band my rooms use for one-hop steps.

The honest fix is one of:
1. **Move the chain's own line.** The test chains at y = −200, which is 200 px
   above the floor — inside a one-hop bank's body. A chain that runs at the
   floor (y ≈ −60) is clear of every one-hop step by construction.
2. **Give the corridor its own hop.** Make one-hop banks 1.5 hops up (their body
   at −432..−384), which is still reachable (G2 allows 320 px of rise from the
   floor... 432 is not, so this needs a 2-hop chain of steps).
3. **Accept low cover as chain-blocking** and change the test's expectation to
   six — a design decision, not a bug fix.

Option 1 is the smallest and the most honest: the test is describing a chain that
flies *through* a step's body, which no arc should be expected to do.

**Two geometry tests still pin the old design** and are expected to fail until
they are rewritten against `lensProblems` (the old ones assert whole-sheet drift
and a fixed cutter set; the design now varies material and shape by act).
