# P1 — CAMERA §7 · STATUS

**Rule refs:** §7 CM1/CM2/CM3, §2 P7, M34

## GATE: PASS

| Contract | Result | Measured |
|---|---|---|
| CM1 FIT | ✅ PASS | 1920×1080: **100%** of the route visible (was 81.4%) |
| CM2 SCROLL | ✅ PASS | 390×844: scroll ratio 3.25 ≥ 1.5 |
| CM3 SAFE ZONES | ✅ PASS | 0 overlaps at 5 viewports, 480 frames each |
| Floor stability | ✅ PASS | σ = 0.052 px over 579 grounded frames (gate 0.5) |
| Determinism | ✅ PASS | first divergence `-1` |

Suite: **1731 tests, 1677 pass, 0 fail** (+5 new camera-contract tests).

## WHAT WAS ACTUALLY BROKEN

P7 was reported as "floor screen-Y varies 705/738/832" — that does **not**
reproduce (σ 0.052 px). But the same P7 entry also complained about "framing
differs per course / content clips under HUD", and **that was real**, three
separate defects deep:

### 1. `pad` was shadowed — the fix was dead code [NUM]
```js
const pad = 120;                       // local, inside courseScale
if (frameW >= courseSpan.w + pad * 2)  // but `pad` resolves to function pad(c)
```
This file has a module-level `function pad(c)`. A local `const pad` loses to it,
so `pad * 2` was `NaN`, `fits` was permanently `false`, and the held-course
branch never ran. **The code read as if it handled a case it could not reach.**
Renamed to `coursePad` and hoisted so both `courseScale` and `desired` see it.

### 2. The deadzone stopped the lens short [NUM]
The camera eases at `follow: 0.2` per tick but only accumulates error beyond a
5%-of-frame deadzone. On a *held composition* that converges to a stable point
**inside the band** — measured 631 px left of the route centre, permanently, from
a 2992 px frame. A held shot has nothing to follow, so its deadzone is now zero.

### 3. The safety net reframed the course [NUM]
`p.x < x + mx → drag the frame` exists to catch a runaway player. On a course
whose whole route is in frame, the cube starts at the route's left edge — outside
a 16% margin — so the net fired immediately and pulled the frame 751 px left,
cropping the goal end. It now stands down when the route is fully held.

### 4. The HUD band was not reserved [NUM]
`courseScale` fitted the route to the **full** screen height, and `desired`
centred it on the **full** height. The top 7.5% (26% on a short landscape phone)
belongs to the HUD overlay. Course geometry landed on screen y=22 against a HUD
band of y=18–99 — the §2 P7 "content clips under HUD" complaint, reproduced at
1920×1080, 1366×768 and 844×390. Both the scale and the position now reserve it.

## THE HARNESS BUGS I HAD TO FIX FIRST

Three of my own, each of which produced a confident wrong answer:

1. **It measured the arena lens, not the course lens.** `main.js` calls
   `renderer.setCourseSpan()` every frame; the harness did not. Every early
   reading was of a camera the player never sees.
2. **It judged the lens mid-flight.** `courseFraming` sampled at tick 3 while the
   camera eases at 0.2/tick. Five consecutive source patches "changed nothing"
   because the harness kept measuring the same unresolved moment.
3. **It audited a pre-snap frame.** Tick 0 is sampled before the cube is placed;
   the camera is still on its previous anchor. Reported a 390×844 overlap that
   did not exist on any of the following 599 frames. Now skipped **and reported**,
   so it cannot hide a real one.

## HONEST STATUS OF P7

| P7 claim | Verdict |
|---|---|
| floor screen-Y drifts 705/738/832 | ❌ does not reproduce (σ 0.052) |
| tall-shaft zoom | ❌ does not reproduce (scale constant) |
| content clips under HUD | ✅ **real, fixed** |
| framing differs per course | ✅ **real, fixed** (was cropping the goal end) |
| erratic parallax | not yet measured — needs H2 on the backdrop layer |

## NEXT

P2 — teardown (§8), then P3 — blueprint (§13).
