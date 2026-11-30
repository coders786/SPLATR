# Chunk 17 — FULL LEVEL DESIGNS, INSPIRED BY IMAGE GENERATION

**Plan only. Nothing implemented.** Branch `arena/61896ff6-splatr`, HEAD `27c1a25`.

You said the level design still isn't good. You are right, and §1 is the receipt.
This chunk throws out the approach, not just the numbers.

---

## 1. Why it still looks bad — the diagnosis

Every claim below is a measurement of the shipped code at `27c1a25`.

| what I claimed | what is actually true |
|---|---|
| "rooms reach **78.8%** of the lane" | **without the generated ascent, rooms reach 39.8%** — exactly where they were before my chunk. The 78.8% is the ladder's top rung. |
| "1,703 pieces, up from 1,140" | **35% of all the geometry I added is the ladder.** The rooms themselves barely changed. |
| rooms are "full" | **solid coverage is 3.5–11.1% of the lane, median 4.6%.** The lane is 4,440 × 3,240 px of which a room occupies under a twentieth. It is not full — it is *sparse*. |
| rooms are shaped | median piece is **240 px wide and 160 px tall**; **627 of 1,145 pieces are under 300 px**. The palette is planks. |
| the space is connected | **37% of solid pieces float, connected to nothing.** |
| six acts of levels | the six scenes share **THE SAME twelve rooms**. Only the mirror, the drift and the material tag differ. Six rows of the atlas above are near-identical. |

### The one sentence that explains the complaint

**I shipped a staircase, not a level design.** The previous chunk satisfied its
own acceptance criteria by building a ladder to the top band and calling the
band "reached". The room underneath was untouched — the same low planks in the
same arrangement, with a gold ladder bolted to one wall.

That is why it still reads badly, and no amount of tuning the ladder fixes it,
because the ladder was never the design.

### And the process failure behind it

The bands were **authored in a schema, never seen as a picture.** Twelve room
plans written as `{kind:'deck', m:-1, hop:1, w:7}` arrays and validated by
arithmetic. A room authored as a coordinate list is a room authored *blind* — you
cannot tell whether it has a silhouette until you look at it, and I only looked
after shipping, in a 140px-wide atlas cell.

**So this chunk inverts the order: the image comes first, and the schema is
derived from the image.**

---

## 2. The method: image-first, then schema

The pipeline I have been using backwards.

```
  NOW (failed)                        CHUNK 17
  ─────────────                       ─────────
  schema -> validate -> render        generate 6 readable designs
          -> look -> "still bad"              ↓
                                       measure & pick (art-score)
                                              ↓
                                       read the ARCHITECTURE out of each
                                       (masses, levels, voids, circulation)
                                              ↓
                                       author the room as DATA that
                                       reproduces the architecture
                                              ↓
                                       validate (G1-G5) + measure
                                       coverage/hollowness/float
                                              ↓
                                       render the SHIPPED geometry and
                                       compare it to the reference
```

The last step is the one that was missing and it is not optional: **the shipped
room is rendered and put next to its reference.** If they do not look like the
same place, the room is wrong, regardless of what the validator says.

**Inspiration only.** Nothing generated ships. Every reference is re-authored as
kit pieces; the C14 rule is unchanged and the bundle stays vector-only.

---

## 3. What "good level design" means here, stated as numbers first

Before generating anything, the target has to be a thing that can be measured,
or the same complaint returns in a different costume. Proposed gates, all
measurable on the shipped geometry:

| property | today | target | why |
|---|---|---|---|
| solid coverage of the lane | 4.6% median | **18–30%** | a room should occupy a real share of its own volume |
| pieces under 300 px wide | 55% | **≤ 25%** | masses, not planks |
| floating pieces | 37% | **≤ 10%** | geometry should connect or hang deliberately |
| room top without the ascent | 39.8% | **≥ 70%** | the ROOM reaches the top band, not the ladder |
| shared rooms across scenes | 12 of 12 | **0 of 12** | each act is its own twelve rooms |
| bands occupied per room | 4 (by ladder) | **4 (by the room)** | the band claim must survive deleting the ascent |
| silhouette distinctness | unmeasured | IoU **≤ 0.80** between rooms | twelve different pictures, not twelve variants |

**The test that matters most:** the existing `validateSheet` band assertions must
pass **with every `job:'ascent'` piece deleted**. That single change turns "the
ladder reaches CROWN" into "the room reaches CROWN", and it is the difference
between this chunk and the last one.

---

## 4. The image generation plan — what gets generated, and why

### 4.1 Six act archetypes, three references each (18 images)

Each scene needs a **structural identity**, not a tint. The reference has a duty:
state the *architecture*, not the mood.

| act | the structural idea to be generated | what the reference must prove |
|---|---|---|
| twilight | a **terraced ziggurat** — stepped masses climbing the whole frame | that a room can read as one rising solid |
| tokyo | **stacked gallery** — long horizontal floors, open between them, vertical cores | that repeated horizontals still read as a place |
| foundry | **gantry scaffold** — thin diagonal structure, heavy machinery clumps | that thin members can carry the silhouette |
| manga | **collapsed interior** — big broken walls at angles, voids between | that asymmetry reads without being noise |
| synth | **circuit lattice** — orthographic grid of cells, some filled some void | that a grid is not wallpaper |
| void | **negative space** — a few enormous floating masses, vast dark | that emptiness can be designed |

**Three candidates per act**, generated independently, measured with
`tools/art-score.mjs` at **specimen gates** (216 px: ink 0.10–0.55, edges ≤ 0.30,
range ≥ 90), and the highest-scoring one whose *architecture* is actually
readable is selected. Selection is recorded with its numbers, the way the
severed-plate and fang studies were.

### 4.2 Twelve rooms per act, from one archetype

The chosen reference per act is then **decomposed into twelve distinct rooms** —
not twelve copies. Each room keeps the archetype's language and varies one axis:

- **slot 1** teaches the archetype in its simplest form (the first room of an act);
- **slots 2–4** introduce the archetype's characteristic move;
- **slots 5–8** combine it with the act's previous ideas;
- **slots 9–11** are the act's hardest rooms;
- **slot 12** is the boss room: the archetype at maximum scale.

Twelve per act × six acts = **72 rooms, none shared, each with a reference
lineage.**

### 4.3 What is generated vs what is authored

| generated (inspiration) | authored (shipped) |
|---|---|
| 18 act references | the 72 room definitions |
| optionally 1 hero render per selected act | the kit pieces that build them |
| — | the tests that gate them |

**No generated image is ever drawn in the game.** The build stays one file,
vector-only, `fill="none"` kit pieces.

---

## 5. The work, in order

| step | deliverable | acceptance |
|---|---|---|
| **L17.1** | 18 act references generated + measured + one selected per act | each selection reproduced in a table with its scores |
| **L17.2** | the architecture reader: masses, levels, voids, circulation out of a reference | a written decomposition per act, checked against the image |
| **L17.3** | the mass vocabulary — big kit primitives (terraces, towers, walls, spans) | coverage 18–30%, planks ≤ 25%, floating ≤ 10% |
| **L17.4** | 72 rooms re-authored from the six archetypes | all 72 pass `validateSheet`; bands occupied **with ascents deleted** |
| **L17.5** | distinctness + the render comparison | IoU ≤ 0.80 between rooms; each shipped room rendered beside its reference |
| **L17.6** | the new gates become tests | the seven numbers in §3 are assertions, not a table in a doc |

**L17.3 is the load-bearing one.** Every room so far has been built from seven
kit tags whose largest piece is a 10 × 3 module deck. If the vocabulary cannot
express a mass, no amount of authoring will produce one — and that is the real
reason the rooms are sparse, which the numbers in §1 state plainly.

---

## 6. What this chunk will NOT do

- **It will not add a seventh kit tag casually.** New primitives are masses built
  from the existing `plinth`/`column`/`roof` grammar wherever possible; a genuinely
  new tag needs its own justification, physics check and G1–G5 coverage.
- **It will not relax a single validator rule.** Coverage is bought with lawful
  geometry or not at all.
- **It will not ship a generated image**, and the bundle stays inline + vector.
- **It will not touch enemies.** Enemies still clamp to `ARENA` and do not stand
  on furniture; making them geometry-aware is its own chunk and is not smuggled
  in here.
- **It will not keep the ascent as a substitute for design.** If a room needs a
  ladder to satisfy the band rules, the room is not finished.

---

## 7. The one question, before any image is generated

The gates in §3 are the thing you would be approving, because they are what
"good" will mean from here. The specific open choices:

1. **Coverage target** — 18–30% of the lane is a lot of solid. A crowded room is
   harder to fight in and may fight the fairness rules. Alternative: 12–20%.
2. **Same twelve rooms per act, or twelve *different* rooms per act?** Today all
   six acts share twelve rooms. Truly per-act rooms is 72 designs; it is the
   honest reading of "full level designs" but it is also the bulk of the work.
3. **Does the ladder stay at all?** If rooms reach CROWN by their own geometry,
   the generated ascent may be redundant — and deleting it would make the
   coverage numbers honest immediately.

Everything above is a plan. No image has been generated for this chunk yet, and
no `src/` file has changed.
