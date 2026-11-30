# Chunk 18 — 72 ARCHITECTURAL ROOMS, ROOM-TO-ROOM

**Plan only. Nothing implemented.** Branch `arena/61896ff6-splatr`, HEAD `97b1064`.

Decided by you:

1. **40% coverage**, spread across **top, bottom, left and right** — frames, not
   floors. **Tilemaps**, many different objects, a real architectural study.
2. **72 hyper-distinct rooms**, one per level, **and you navigate from room to
   room** instead of transitioning straight into level 2.
3. The ascent ladder becomes **earned** — it stays only where a room genuinely
   needs it, never as a universal patch.

This supersedes §3–§4 of chunk 17. The diagnosis in chunk 17 §1 stands and is
not repeated here.

---

## 1. The engineering finding that shapes everything

`catchCrossing` in `src/physics.js:408` linearly sweeps **every piece in
`world.geometry`** on every move the player makes:

```js
for (const r of world.geometry) { ... sweptHit(...) ... }
```

There is no spatial index. So piece COUNT is not a cosmetic detail — it is the
per-move cost, and 40% coverage has two very different prices:

| built as | pieces for 40% of the lane | relative physics cost |
|---|---|---|
| 320 × 160 tiles | **112** | 8.6× today |
| 480 × 480 mass blocks | **25** | 1.9× today |
| today (4.6% coverage) | 13 | 1.0× |

**The design consequence, stated plainly:** you asked for tilemaps *and* 40%
coverage, and those pull against each other. The resolution is a **two-tier
system**:

- **60–70 large mass colliders** that own the physics — terraces, towers, walls,
  slabs. Their union IS the 40%.
- **Unlimited visual tiles** drawn *inside* those masses — the architectural
  detail, at zero physics cost, because a detail tile is not a collider.

That gives a room that looks like a dense architectural place while the sim
sweeps a number close to today's. It is also how real tilemap platformers are
built: collider geometry is coarser than the art.

**Measured budget for the plan:** ≤ 48 colliders per room (1.6× today's 28),
and any room that needs more must justify it against a frame-time test.

---

## 2. The frame: what 40% across four edges means

Coverage is not one number, it is a *distribution*. `validateSheet` currently
never checks where solid sits horizontally or how it is distributed vertically —
so a room can hit 40% and still be a floor.

New measure, per room, over the lane split into a 4 × 4 grid of 16 cells:

| region | today (median) | target |
|---|---|---|
| bottom row | ~all solid sits here | **50–70% solid** |
| top row | **0%** | **30–50% solid** |
| left column | < 10% | **25–45% solid** |
| right column | < 10% | **25–45% solid** |
| centre 2 × 2 | ~5% | **10–25% solid** (kept open to fight in) |
| whole room | 4.6% | **35–45%** |

The **centre stays the emptiest region on purpose.** 40% everywhere would make
the fight unplayable; 40% weighted to the edges makes a room that reads as a
chamber with a floor, a ceiling, two walls and a clearing — which is what an
architectural interior *is*.

**Ceiling is the big one.** Every room today is open at the top. A top row at
30–50% means the HUD lives over architecture instead of over nothing, and it is
the single change that will make the game stop looking bottom-only — more than
any band rule.

---

## 3. The architectural study (this is the part that was missing)

You asked for "a good architectural study". That is a **generated reference set**
with duties, before any room is authored.

### 3.1 The tilemap kit — six object families

Generated as references, then authored as vector tiles. Each family exists
because it solves a different architectural problem:

| family | what it is | why it must exist |
|---|---|---|
| **TERRACE** | stacked horizontal masses, stepped | floors that read as ground, not rafts |
| **PIER** | vertical shafts, columns, buttresses | something to climb and to hide behind |
| **SPAN** | bridges, lintels, arches, beams | horizontals that are not floors — the top/left/right coverage |
| **CAVITY** | cut-outs, doorways, windows, voids | the openings that make a mass read as a building |
| **FIXTURE** | small heavy props: vats, machinery, statues, debris | the "many different objects" you asked for |
| **TRIM** | edges, cornices, rails, panel lines | visual tiles that carry no collider, at zero physics cost |

`TERRACE`, `PIER`, `SPAN` and `CAVITY` are **collider-bearing**. `FIXTURE` is
mostly visual with a few collider props. `TRIM` is never a collider.

### 3.2 Generated references: 6 families × 3 candidates = 18 images

Each candidate must prove one thing, and is measured with `tools/art-score.mjs`
at specimen gates before it is used:

1. **the object reads as itself** at 216px (ink 0.10–0.55, edges ≤ 0.30);
2. **it tiles** — the reference must show the piece repeating without a visible
   seam.

### 3.3 Six act architectures × 3 candidates = 18 images

Same six acts from chunk 17 (terraced ziggurat, stacked gallery, gantry
scaffold, collapsed interior, circuit lattice, negative space), but now each is
generated **as a full room frame at 16:9**, not an emblem — so the 16-cell
distribution in §2 can be *read off the reference* and then measured on the
shipped room.

**Total generated for this chunk: 36 references.** All inspiration only; nothing
ships as an image.

---

## 4. 72 rooms, and how they stay distinct

Twelve rooms per act, each derived from the act's architecture and each varying
one deliberate axis:

| slots | the axis that changes |
|---|---|
| 1 | the archetype at its simplest — the act's teaching room |
| 2–4 | the act's characteristic move, in three strengths |
| 5–8 | the move combined with the previous act's idea |
| 9–11 | the act's hardest rooms: maximum coverage, minimum clearing |
| 12 | the boss room: the archetype at full frame |

**Distinctness is a gate, not an intention:** IoU ≤ 0.80 between any two rooms,
computed on the 16-cell distribution plus the ink mask of the rendered room. The
instrument already exists (`iou`, `rasterisePath` in `tools/art-score.mjs`).

---

## 5. Room-to-room navigation (the new game structure)

Today a level ends and the next begins. You want **spatial continuation**: clear
a room, then *travel* to the next.

### 5.1 The design

Each room has an **EXIT** — a gap in an outer wall, a door in a mass, or a shaft
in the ceiling. When the wave is cleared, the exit opens and the player launches
through it. The next room is entered **from the matching side**: leave right,
arrive on the left of the next room.

Room 12 of each act is the **boss room** and its exit returns to a **junction**,
which is the act's hub — the room you learned the act in, now used as a
waypoint.

### 5.2 The four things that must exist

| piece | state |
|---|---|
| an `exit` on every room sheet, with a side and an opening condition | **new data, must be added** |
| a navigation state that survives between levels | `run.js` currently advances levels; needs a route |
| entry placement per side: arrive from left ⇒ spawn at left | **new** |
| the level select / atlas updated to show rooms as a map, not a list | **existing UI, needs a mode** |

### 5.3 The honest constraint

**Level geometry does not persist between levels.** `continuous-sectors.js:95`
rebuilds the furniture from `geometryFor(...)` for each level. Room-to-room
navigation as *continuous space* would mean streaming geometry and keeping the
camera outside — that is a much larger change than a level redesign.

So this plan proposes the **cheap honest version**: rooms are separate sheets,
but the *transition between them is spatial* — the camera holds, the player
launches through the exit and arrives at the matching side of the next sheet,
with no menu and no fade. It will feel like travelling; it will not be one
continuous world. Making it truly continuous is a separate chunk with its own
memory budget, and this plan says so rather than pretending otherwise.

---

## 6. Work order, with acceptance

| step | deliverable | acceptance |
|---|---|---|
| **A18.1** | 36 references generated + measured + selected | a table of scores per reference; every selection justified by number |
| **A18.2** | the tile kit as data: 6 families, ~24 authored tiles | each tile measured as a path; tiles seam correctly |
| **A18.3** | the mass builder: colliders from tile runs | ≤ 48 colliders/room; two-tier (colliders vs visual tiles) proven by count |
| **A18.4** | the 16-cell distribution validator | the seven region gates in §2 are assertions |
| **A18.5** | 72 rooms authored | 72/72 pass `validateSheet`; bands occupied with ascents deleted; IoU ≤ 0.80 pairwise |
| **A18.6** | exits + room-to-room transition | clear a room, launch through the exit, arrive at the matching side; 12/12 per act |
| **A18.7** | render every shipped room beside its reference | by eye, and by the 16-cell numbers |

**A18.5 cannot start before A18.4.** Authoring 72 rooms against no distribution
gate is exactly how the last attempt produced planks.

---

## 7. What this plan will NOT do

- **No more "the ladder reaches the top".** Every band assertion runs with
  `job:'ascent'` pieces deleted. A room that cannot reach CROWN without a ladder
  is redesigned, not laddered.
- **No unbounded collider counts.** 48 is the ceiling and the two-tier rule is
  what keeps it reachable.
- **No truly continuous world.** Stated in §5.3 rather than implied.
- **No generated image in the build.** 36 references, all inspiration; the
  bundle stays one inline vector file.
- **No enemy changes.** Enemies still clamp to `ARENA` and do not stand on
  furniture.
- **No relaxing G1–G5.** 40% coverage is bought with lawful geometry.

---

## 8. The first thing to build

**A18.1**, because it is the step that was skipped twice. Eighteen family
references and eighteen act references, generated, measured and selected — and
the selection written down with numbers, the way the fang icon was.

Nothing in `src/` changes until A18.1 exists and has been looked at.
