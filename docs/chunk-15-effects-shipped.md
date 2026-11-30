# Chunk 15 · E15.1 + E15.3 shipped — depth, and a pool that budgets itself

**Status: SHIPPED and measured.**

---

## 1. Why depth, and why now

Chunk 15's L15.1 raised the furniture from 39.8% to 78.8% of the lane and gave
every room a staircase into the top band. The effect system did not know: a kill
on the floor and a kill eight hops up drew the identical burst. New vertical
space with no feedback of its own is space the player learns to ignore.

## 2. The depth model is derived, not picked

```
a mote thrown into the air falls for   t = sqrt(2h / GRAVITY_PX)
```

At the CROWN's foot (2,430 px) that is **113 ticks**; on the floor, zero. So
high debris genuinely *hangs* — and the ratio is not a style choice, it is the
game's own gravity. `depthAt(y)` normalises that relationship to 0..1, and
everything downstream reads it.

| cue | floor | CROWN | why this and not more |
|---|---|---|---|
| lifetime | x1.0 | **x2.2** | the strongest cue; read without looking at it |
| size | x1.0 | **x0.72** | gentle — a 2 px mote cannot lose much before it vanishes |

Deliberately **not** changed: palette and shape. Colour is already the danger
language and shape is already box-vs-streak; a third axis would stop a sky kill
from reading as a kill at all.

## 3. The bug the self-budget fix was written for

`live >= N` dropped the burst. Honest at 640 slots, and **backwards**: fired into
a pool holding 600-odd ambient motes, a T4 boss kill was granted **0 particles**
while a footstep a moment earlier had produced all of its own two. The most
important event on screen got the least feedback, purely from arrival order.

The fix lets importance *displace* unimportance:

```
RECLAIM = { T0: 0, T1: 0, T2: 0, T3: 0.25, T4: 0.5 }
```

A T4 may evict the oldest live motes to make up to 30 slots of room. T0/T1 may
never evict, so ambient dust is never shoved aside by a footstep. The rule is
one-directional on purpose.

Measured: **T4 at 636 live → 30 particles granted** (was 0). **T0 at a full pool
→ 0** (may not evict).

## 4. Measured result

Figure: `docs/level-screenshots/fx-depth.png` — rendered from the real
`createFX`, not drawn by hand. Its numbers reproduce in the console:

| | step 0 | step 26 | step 52 |
|---|---|---|---|
| FLOOR T3, live | 18 | 17 | **0** |
| FLOOR mean life | 33.8 | 34.4 | — |
| CROWN T3, live | 18 | 18 | **17** |
| CROWN mean life | 68.5 | 68.5 | 69.6 |

The floor burst is **completely gone** by step 52 while the crown burst still has
17 of its 18 motes. Same tier, same count, same 640 budget.

## 5. Regression status

| gate | result |
|---|---|
| suite | **1781 tests, 1727 pass, 0 fail, 54 skipped** (was 1776/1722/0/54) |
| new tests | **6** — depth derivation, band statistics, 900-tick cap soak, T4 starvation, one-directional eviction, and the pool-capacity rule |
| build | **1423.9 KiB**, one file, vector only (was 1423.2) |
| browser smoke | still not run (no Chrome in this sandbox); verified numerically |

**One test was rewritten, and the reason matters.** `fx.test.js` asserted
`dropped > 0` as a proxy for "the pool did not grow". Eviction made that proxy
false while the rule it stood for stayed true, so the assertion now pins the
rule directly: fixed capacity, no growth, emission really happening. A test
whose *reason* survives a change but whose *expression* does not should be
rewritten, not deleted.

**One precedence bug found while writing it:** `want * RECLAIM[tier] ?? 0`
parses as `(want * RECLAIM[tier]) ?? 0`, and `want * undefined` is `NaN`, which
`??` does not catch — so an unknown tier silently evicted nothing. Now defaulted
before the multiply.

## 6. Not done

- **E15.2** traversal effects (cross-currents, shafts, chutes) — needs L15.2 first.
- **E15.4** — not started.
- **C14.1** icon harness — still outstanding; the roadmap's next commit.
- No palette, shape or tier change. The tier ladder is untouched.
