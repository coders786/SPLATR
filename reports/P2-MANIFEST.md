# P2 — TEARDOWN MANIFEST (§8)

Run before any deletion, per §8: "list files to remove, files to keep, tests tied
to old content."

## KEEP — live course machinery

| File | Why it stays |
|---|---|
| `course.js` | the course builder + `courseProblems` (its own validator) |
| `endless.js` | depth → scene/element/shape/threat/boss; total at any depth |
| `continuous-sectors.js` | the director that furnishes each sector |
| `level-geometry.js` (143 lines) | physics consts, `sweepObb`, `SCENE_KIT`, `laneFor` |
| `level-kit.js` | the seven kit pieces `course.js` builds from |
| `piece-value.js` | WCAG `contrast`/`luminance` + the L4 readability thresholds |
| `slice-safe.js` | live: 3 src imports |

## REMOVE — dead course-era code

| File | Lines | Evidence of death |
|---|---|---|
| `src/silhouette.js` | 157 | imports nothing, imports nothing, 0 refs anywhere |
| `src/build-home.js` | 45 | 0 src imports, 0 test refs, 0 html refs |
| `src/enemy-icons.js` | 70 | 0 src imports; only its own test reads it |
| `test/silhouette.test.js` | — | exercises `buildRoom`, deleted in `979b01b` |
| `test/enemy-icons.test.js` | — | exercises a module nothing renders |

## REMOVE — dead exports inside live files (55 total)

Largest clusters:
- `silhouette.js` 9 (whole file goes)
- `run.js` 7 — `MISS_CAP`, `RALLY_CEIL`, `MAX_ASCENT_VY`, `RAIL_SETTLE_VY`, `MOVE_WINDOW`
- `upgrades.js` 4 — `UPGRADES`/`UPGRADE_POOL` are aliases of `UPGRADE_CATALOG` that nothing reads

## P2 GATE (§8) — must pass BEFORE deletion

"Runs clean with empty/placeholder courses."

Measured:
- empty world, 180 ticks → **survives**, no error, player alive
- director's own reject path (geometry stripped mid-run), 240 ticks → **survives**,
  reaches sector 134, geometry restored

Gate: **PASS**.
