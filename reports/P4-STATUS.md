# P4(a) — THE SHAPE PROFILES

Branch `arena/61896ff6-splatr`, on top of `e0ab53e` (P3).

## What changed for the player

**Every room used to have the same silhouette. Now there are six.**

The builder climbed a monotone ramp on every course, which is why the Atlas
showed one staircase 72 times and why P3's blueprint reported only 6 distinct
signatures for 72 courses. The rise ramp is now one of six named profiles:

| Profile | Shape | Arrives |
|---|---|---|
| STAIRCASE | monotone ramp | at the summit |
| ARCH | up over an apex | **low** — the goal is the descent |
| TERRACE | two flats, one step | at the top flat |
| DESCENT | starts high, steps down | at the bottom |
| BOWL | down into a basin, back up | on high ground |
| SPIRE | long flat run, one climb | at the summit |

ASCII, from the real builder (`L1..L11`, `[ASCII]`, 64×9 pane):

```
L1 STAIRCASE          L3 ARCH               L7 DESCENT
        #####                     ####                   ####
                                ######          #####          #####
     #####                                                   ####
###     ######        ###     ####     ###    ###   ####            ####
```
*(full panes in `reports/P4-ascii.txt`)*

Verified in a **live run**, not just in the builder — six sectors, six
silhouettes:

```
sector  1 pieces 5  silhouette 48,48,-272,-592,-592
sector  3 pieces 6  silhouette 48,48,-592,-592,48        <- arch
sector  7 pieces 7  silhouette 48,48,-592,-912,-592,48   <- descent
sector  9 pieces 8  silhouette 48,48,-592,-592,-592,-1232,-1872
sector 11 pieces 10 silhouette 48,48,48,48,48,-592,-1872  <- spire
sector 13 pieces 8  silhouette ...-1872,-1872            <- new act
```

The renderer needed **no change**: it draws `geometry.pieces`, so whatever
shape the builder makes is what the player sees.

## The blueprint went from 73 violations to 0

| Measure | Before P4 | After |
|---|---|---|
| Signature violations | 66 | **0** |
| Acts with no relief beat | 6 | **0** |
| Distinct signatures / 72 | 6 | **19** |
| `blueprintProblems()` | 73 | **0** |
| `check-blueprint --strict` | FAIL | **PASS** |

The relief beat is real, not a label: each act's tier curve now dips at least
once and peaks at its finale.

```
act1 1 1 2 1 1 1 2 1 4 3 3 4
act3 2 2 3 3 4 4 2 4 3 5 4 7
act6 2 2 3 3 4 4 2 4 3 5 4 7
```

## Four bugs this work surfaced, all caught by tests

1. **`chosen.rises` vs `chosen`.** I spliced the profile's raw array where the
   profile object belonged, so `interiorRises.arrival` was `undefined` and every
   goal node's `top` was `null` → `climb NaNpx`. The climb test caught it.
2. **ARCH at two nodes was a flat line.** `sin` samples 0 and 0 at C=2. Fixed by
   placing the apex explicitly at the middle index, so an arch is an arch at any
   node count. BOWL had the mirror bug.
3. **A three-way tuning fight.** Ten hand-tuned difficulty curves each failed on
   a different act — because three constraints (no 3 consecutive rises, a relief
   step, a finale peak) must hold across *all six* acts at once, after shape
   modulation. Hand-tuning could not satisfy them, so the curve comes from a
   500k-sample search scored on those constraints plus smoothness and range.
4. **L6 dropped to 54.5% air** against a 55% floor, because a low-arriving arch
   leaves slack the goal pad absorbs. Foothold ceiling 232 → 208 fixes it; min
   across twelve levels is now 56.1%.

## Tests changed, and why

Three tests asserted **monotone height growth** — the exact assumption the six
profiles invalidate. An ARCH at L6 legitimately reaches less height than a
TERRACE at L5. They now assert what still matters: every course has real
elevation, the act reaches higher at its end, and the act draws several
silhouettes. No threshold was loosened; the assertion was replaced with the
property that survived the design change.

## Verification

| Check | Result |
|---|---|
| Suite | **1756 tests, 1702 pass, 0 fail** |
| Build | 1398.2 KiB, one file, blueprint gate green |
| `--strict` blueprint | **0 violations** |
| Live-run silhouettes | 6 across 6 sectors |
| Shapes measured | all 72 courses build, 0 `courseProblems` |

## Files

- `src/course.js` — `SHAPE_PROFILES`, `profileAt`, `shapeProfiles`; rise ramp
  generalised; foothold ceiling.
- `src/blueprint.js` — archetype read back from the builder; beat-curve tier;
  per-act signature check with the act-1 teaching exemption.
- `test/blueprint.test.js` — +7 tests (30 total).
- `test/course.test.js`, `test/level-geometry-run.test.js` — monotone assumptions
  replaced.
- `docs/BLUEPRINT.md`, `reports/p3-baseline.json` — regenerated at 0 violations.

## Next in P4

P4 has four more legs, in this order:
**(b)** Atlas UI — surface the six shapes and the act stepper · **(c)** level-
complete sequence · **(d)** the six unshipped interactable families (mirror,
switch, gate, weight, pressure, node) — these turn the one verb into six ·
**(e)** the courses themselves, one act at a time, with the H9 bots.

`descent` is the archetype worth building next: it needs a blind-drop tell, and
the camera already has the CM drop rule to measure it against.
