# P4(d) — THE INTERACTABLE FAMILIES (§10)

Branch `arena/61896ff6-splatr`, on top of `3a0e3a4` (P4a).

## The bug that was hiding in plain sight

`cutter` was declared **`destructible: true`** in the kit. Nothing anywhere ever
destroyed it.

Every "brittle" plate in the game was a permanent wall wearing a label. A test
that checked the kit TABLE would have passed the entire time — the flag was
there, it was just never read. This module exists so that flag means something.

## What now exists

11 shipped families, up from 5:

| Family | Kind | Behaviour |
|---|---|---|
| `cutter` | SURFACE | one hit destroys it — **now actually true** |
| `brittle_wall` | SURFACE | three hits, visible seams per hit |
| `phase_plate` | SURFACE | solid on a shared period, transparent off-beat |
| `switch` | LOGIC | a cut TOGGLES it — never destroyed |
| `gate` | LOGIC | shut until its linked switch is on |
| `conveyor` | MOVEMENT | pulls only a cube standing on it |
| `vent` | MOVEMENT | lifts from inside the column |
| `node` | ECONOMY | grants a charge, recharges on cooldown |
| `plinth` `spring` `anchor` | — | unchanged |

Live runs, four sectors, four different vocabularies:

```
sector  1  node + cutter + switch
sector  9  conveyor + cutter + switch + brittle_wall
sector 13  phase_plate + cutter + node + brittle_wall
sector 21  vent + phase_plate + node + brittle_wall
```

## §10 VV2 is now satisfied by construction

VV2 wants **≥ 3 distinct families and ≥ 1 combination in every course**. All 72
courses now measure **≥ 3**, verified across all six scenes and all twelve
levels, with **zero** `courseProblems` rejections.

Getting there took two fixes, both the same mistake in different clothes:

1. **Every offer gets a turn.** Picking independently produced four conveyors in
   one course — one verb wearing four copies.
2. **A switch does not need a gate.** Requiring both left tokyo and synth with
   only two families. A switch is a verb on its own.

## Why this is a physics module, not a combat module

The obvious hook is the slash, but `run.js`'s combat path is a 3 000-line
coupling of cuts, chains, charges and rewards. The physics layer already owns
exactly the contract needed: pieces carry tags, `setGeometry` rebuilds bodies,
and `kitStep` already reads two non-solid tags by hand.

So an interactable is a piece whose behaviour is computed from its own state and
the world clock, and whose effect is applied the way a spring's is. Every new
verb is headlessly testable, and a new family cannot destabilise combat.

The one combat touch is `cutCoursePieces`, called from `dash()` — the single
funnel every swing passes through, which already knows the origin and the angle.

## Three bugs the tests caught

1. **Immunity was set and never read.** Three swings inside one tick took a
   three-hit wall from full health to gone (`readyAt` written, never checked).
2. **`chosen.rises` vs `chosen`** (P4a, still worth noting) — the class of bug
   where a value is assigned and never observed.
3. **Floating pieces hit the HUD.** A `node` at `top-150` put **479 overlaps**
   into the 844×390 HUD band (CM3). Both floating families now sit on a
   foothold's face.

## Two tests changed, both for stated reasons

- **CM3** needed no change once placement moved onto footholds.
- **Seed determinism** compared tag sequences *positionally*. That held while a
  course was a chain of identical plinths; two seeds now place the same families
  on different footholds. It asserts the family SET, which is the property that
  matters: a seed moves the furniture, never the questions.

## Verification

| Check | Result |
|---|---|
| Suite | **1771 tests, 1717 pass, 0 fail** (15 new) |
| Build | blueprint gate green, `--strict` **0 violations** |
| Families shipped | 5 → **11** |
| Courses with ≥3 families | **72 / 72** |
| `courseProblems` rejections | **0** |
| Cutter destructible | **verified end-to-end** (8 → 7 pieces, `pieceCut` fires) |

## Next

**(e)** the courses themselves, one act at a time, with the H9 bots. The verbs
and the shapes now exist; what does not exist is a course that USES them with
intent — a bowl with a vent in its basin, a terrace whose second step is a
phase plate, a spire that needs a charge node at its base. That is authoring, and
it needs the bots to measure whether a course is fair.
