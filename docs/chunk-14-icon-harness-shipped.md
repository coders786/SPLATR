# Chunk 14 · C14.1 + C14.2 shipped — the harness, and one measured icon

**Status: SHIPPED.** One harness, one worked icon, ten new tests.

---

## 1. C14.1 — the harness reproduces the table it replaces

`tools/art-score.mjs`: a dependency-free PNG decoder (zlib + per-scanline
filters), a box downscaler, the four §1 metrics, IoU on ink masks, and — the
part that matters — an **SVG path rasteriser**, so a candidate drawn as a
reference and the path that actually ships are scored with the same instrument.

**Acceptance met, exactly.** Both reference scores reproduce to the digit:

| reference | ink | contrast | edges | range | verdict |
|---|---|---|---|---|---|
| `enemy-kinematics` | 0.179 | 118.3 | 0.169 | 169 | **PASS** ✓ documented |
| `dimension-shatter` | 0.872 | 54.4 | 0.308 | 200 | **FAIL** ✓ documented |

### Finding 1 — the table's mode had to be *discovered*, not assumed

Four measurement modes were possible (frame/subject × squash/aspect-preserving)
and only one reproduced the documented numbers: **frame + squash**. The harness
now states the mode explicitly, because it was previously an accident of how the
scorer walked its box.

Frame mode **must pass an explicit full-frame box**, not `null`: `greyNxN` treats
a null box as "use the subject box", so handing it null silently measured the
subject-with-padding and reported 0.354 for a reference documented at 0.179.

### Finding 2 — the edge gate needs the right signal

The same fang reference scores **0.288** edge density on the greyscale grid and
**0.116** on its binary ink mask. Same image, same size, same box. The gap is
antialiasing: at 4.8× downscale every stroke edge smears across a cell or two,
and the greyscale metric counts that smear as texture.

A shipped icon has no antialiasing to be fooled by — `fill="none"`,
`stroke:currentColor`, one path. So **icon candidates are gated on the binary
mask**; the greyscale metrics still gate specimens (216px, where the
antialiasing is part of the art) and still reproduce the C14 table. Two signals,
two jobs, both now stated in the module.

## 2. C14.2 — the fang, as one measured path

Three candidates generated as inspiration references (`docs/inspiration/
enemy-icon-fang*.png`), measured, then **re-authored** — not traced.

The reference's six-point crown measured 0.330 edge density at 32px, over the
0.22 gate: too many direction changes to survive being small. The shipped path
has five corners, one dominant hook up-and-left, a swept prong right, a blunt
underside.

```
fang: 'M6 4 14 12 24 6 26 18 20 28 8 27 12 16 5 19Z'
```

| measurement | value | gate |
|---|---|---|
| ink | **0.153** | 0.15 – 0.45 |
| edge density | **0.111** | ≤ 0.22 |
| IoU vs shop `halo` | 0.204 | ≤ 0.55 |
| IoU vs shop `prism` | 0.193 | ≤ 0.55 |
| IoU vs shop `iron` | 0.118 | ≤ 0.55 |

Rendered: `docs/level-screenshots/icon-fang.png` (12× zoom of the real mask).

### Finding 3 — a single 1.65 stroke has a hard ink ceiling

Five candidates all measured ink ~0.12–0.14, under the 0.15 floor, while edge
density passed comfortably. The constraint is arithmetic: the stroke covers
about `1.65 × pathLength` units, so a sparse outline cannot reach 15% of a
1024-cell grid. It takes ~85+ units of path to clear the floor. **The ink gate
therefore rewards stroke length, not corner count** — which is the opposite of
what intuition suggests, and it is why the fang has a long hooked perimeter
rather than a compact emblem.

### Finding 4 — the path parser was wrong twice, and it looked plausible

The first parser treated each command as consuming its arguments exactly once,
so `M8 4 22 16 26 12 … Z` moved to (8,4), swallowed (22,16) as a second moveto
pair, and **dropped every remaining coordinate**. The path collapsed to its last
point and scored ink 0.004. SVG's implicit-continuation rule (`M` and `L` accept
any number of further pairs) is not an edge case — it is how the house icons are
written.

It was caught by a sanity check, not by review: a filled shape reporting 0.4%
ink is not subtly wrong, it is measuring one pixel.

## 3. Regression status

| gate | result |
|---|---|
| suite | **1791 tests, 1737 pass, 0 fail, 54 skipped** (was 1781/1727/0/54) |
| new tests | **10** in `test/enemy-icons.test.js` |
| build | **1423.9 KiB**, one file, vector only — unchanged, the module is not yet imported by the app |
| browser smoke | still unavailable (no Chrome in this sandbox) |

## 4. Status of the set, stated honestly

**1 of 13 enemy icons authored.** `src/enemy-icons.js` exports only what has been
measured; the other twelve are absent rather than guessed, and
`test/enemy-icons.test.js` asserts the count so finishing the set is visible
progress rather than a silent gap. The 40 upgrade icons are untouched.

The pipeline is now proven end to end on one kind:
**inspiration → measured reference → re-authored path → measured path →
silhouette gate → shipped table.** Committing to 52 more is now a matter of
repetition against a fixed instrument, which is what C14.1 existed to make
possible.
