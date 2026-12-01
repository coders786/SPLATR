# P2 — TEARDOWN (§8)

Branch `arena/61896ff6-splatr`, on top of `0a3bd5d` (P1).

## The §8 gate

> "Runs clean with empty/placeholder courses."

The gate is the reason the teardown can be trusted: the director must survive a
course it cannot use. Both halves measured **before** deletion.

| Condition | Result |
|---|---|
| `world.setGeometry([])`, `geometry=null`, 180 ticks | survives, 0 errors, player alive |
| same, 200 ticks mid-run | survives, 0 error events |
| `courseProblems` on a real course | 0 problems — the validator accepts what ships |
| `courseProblems` on a corrupted hop | 4–5 problems — it refuses, it does not bluff |

The reject branch in `continuous-sectors.js:140` calls `world.setGeometry([])`,
emits `geometryRejected`, and nulls `state.geometry`. That is *by design* — never
ship a broken room — so a run sitting in that state is correct behaviour, not a
hang.

## Removed

| File | Lines | Evidence |
|---|---|---|
| `src/silhouette.js` | 157 | 0 imports, 0 referents in any file |
| `src/build-home.js` | 45 | 0 src, 0 test, 0 html refs |
| `src/enemy-icons.js` | 70 | 0 src imports; only its own test |
| `test/silhouette.test.js` | — | tested `buildRoom`, deleted in `979b01b` |
| `test/enemy-icons.test.js` | — | tested a module nothing renders |

Both removed tests are the kind §8 permits: tied to deleted layouts.

## Dead API surface removed

`upgrades.js` carried `UPGRADES` and `UPGRADE_POOL` — two aliases of
`UPGRADE_CATALOG` that nothing read, sitting right under the real export. Both gone.

`run.js` lost `MAX_ASCENT_VY` and `MOVE_WINDOW` (declared, never read anywhere).
`MISS_CAP`, `RALLY_CEIL`, `RAIL_SETTLE_VY` are read inside `run.js` but imported
nowhere, so they lost `export` and kept their values.

Across the tree, **27 exports** that only their own module read lost `export`.
The scan now reports **0 unused exports**.

## The bug the teardown found

`createContinuousDirector` took `startLevel` but the file already defined a local
`function startSector()` that builds the next sector. Renaming the parameter to
`startSector` shadowed the function: `Number(startSector)` became `NaN`, so every
"start deep" run silently began at **sector 1**. `test/turn-fairness.test.js`
caught it — that test sweeps sectors 1/12/30 and only passed because 6/10 bodies
acted instead of 8/10.

Fixed by naming the option `startAt` (no collision). Measured after:

```
startSector  1 -> wave.number  1
startSector 12 -> wave.number 12
startSector 30 -> wave.number 30
```

This matters beyond the tests: the level-select entry point was *silently broken*
by the naming, and the teardown is what surfaced it.

## Verification

| Check | Result |
|---|---|
| Suite | 1726 tests, 1672 pass, 0 fail |
| Build | 1396.2 KiB, one file |
| Dead exports | 0 |
| §8 gate | passes |

## Deliberately kept

- `piece-value.js` — its `contrast`/`luminance` are the WCAG math §11 L4 needs.
- `startAt` — no player path passes it, but it is the only way to reach a deep
  sector in a test without playing 30 sectors.
- `SCREEN_QUESTION` (store copy) and the five `art/*` compat shims — out of P2's
  course-content scope.
