# P0 — RECON + SAFETY · STATUS

**Rule refs:** §6 P0, §4 H0, §3 (protected list)

## GATE: PASS

| Gate item | State | Evidence |
|---|---|---|
| Backup exists | ✅ | tag `pre-course-overhaul` → `979b01b` |
| Baseline recorded | ✅ | 1731 tests / 1677 pass / 0 fail; build 1396.0 KiB |
| Capability probe | ✅ | node 22.22.3, python 3.11.2, matter-js, `@napi-rs/canvas`, happy-dom |
| Numbers inventoried | ✅ | `reports/p0-numbers.json` (27 entries) |

## H0 CAPABILITY PROBE → **TIER 2**

| Tier | Available | What it buys |
|---|---|---|
| 0 simulation + data | ✅ always | determinism, physics, bot runs |
| 1 draw-call recorder | ✅ build in P0.5 | floor screen-Y, camera offset, HUD overlap |
| **2 software raster** | ✅ **`@napi-rs/canvas`** | PNG + numeric pixel analysis (contrast, coverage, IoU) |
| 3 DOM | ✅ `happy-dom` | route table, focus order, ARIA, save/load |
| 4 real browser | ❌ none | **do not depend on it** |

Tier 2 is the ceiling. "Verified visually" is therefore never claimable; every
visual claim is `[NUM]` against a raster, or `[HUMAN?]` against the preview.

## THE NUMBERS (§6 P0 → the rulers for §7, §11, §12)

Every spacing rule in §11 is a multiple of **RNG**. Measured:

```
RNG (the ruler)      896 px     = REACH.flat.maxRun
HOP / GRID           320 / 16
course box           2760 x 2240      arena 90000 x 90000
```

Real-integrator envelope `[SIM]` (a standing shot, air only):

| launch | rise | apex | reach at apex |
|---|---|---|---|
| 22 px/t (floor kick) | 946 px | 68 t | **1518 px** |
| 26 px/t (ascent) | 946 px | 68 t | 1794 px |
| 176 px/t (full pull) | 97 px | 15 t | 665 px |
| 280 px/t (hyper) | 67 px | 9 t | 418 px |

**Read this carefully, it is counter-intuitive and it matters:** a *gentle* kick
travels **further** (1518 px) than a *hard pull* (665 px), because a hard pull
spends its speed on height and comes down sooner. Any rule written as "a bigger
shot crosses a bigger gap" is backwards. The gap a player can cross is a
function of *speed choice*, and the widest legal crossing is at the gentle end —
which is why the reach envelope is authored in HOPs and not in pixels.

Derived rulers:

```
cluster near/far   538 / 851     (D1)
gap min/max        1075 / 1792   (D2)
void max           1344          (S4)
scale M / L        896 / 2688    (K5)
reaction / lead    21 / 32 ticks (M6)
```

## REUSABLE ASSET INVENTORY

- **Enemies:** fang, pulse, prism, bastion, crown, key-carrier, landlord, warden.
- **Pads:** spring (rise 1167), anchor (+6 speed, 90 t cooldown), cutter (cuttable).
- **Hooks:** particles, audio, rush/combo, time-scale (via `focusScale`).
- **Save:** `bestLevel` (deepest sector) — no per-course schema yet; PR10 needed.
- **Router:** none. All routes are UI state (§15 U7 needs building).

## NEXT

P0.5 — headless harness (H1 determinism, H2 draw recorder, H3 ASCII, H9 bots).
