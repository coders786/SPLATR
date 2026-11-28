# SPLATR — Level System, Dimension Break, and Enemy Redesign

**Status: CHUNKS 1–4 IMPLEMENTED** (commit `a37ef1d`), chunks 5–7 outstanding.

This document was written as a plan only, and the body below is unchanged from that
pass — it is the specification, not a changelog. Every code reference was read at
`00a9d67` (branch `arena/61896ff6-splatr`), so line numbers have drifted.

Implementation status, against the exit tests in Part 9:

| # | Chunk | State | Evidence |
|---|---|---|---|
| 1 | Cadence | **done** | 12 pips, `sceneBreak` at 12, scene→tokyo |
| 2 | Store removal + refund | **done** | `npm test` green; no `world` in `SLOTS`/`ITEMS` |
| 3 | Geometry kit | **done** | a bot banks off a plinth and uses a spring; no soft-lock in 20 seeds × 12 levels. `docs/level-screenshots/` |
| 4 | Enemy kit v1 | **done** | `validateAttack` green ×19; F3/F4 hold over 10 seeds; 43/43 golden combat traces unchanged. `docs/enemy-kit-evidence/` |
| 5 | New roles + bosses | **done** | 29 attacks / 13 kinds; warden's 4 phases reachable; 30 min @ 20 fps, all 10 new verbs + 4 roles seen. `docs/chunk5-evidence/` |
| 6 | Dimension Break | not started | |
| 7 | Balance + QA | not started | |
| 8 | Level select + authored programme | **done** | 72 designed rooms, 5 beats; act rail + lock states; `docs/level-select-evidence/` |
| 9 | Scene-space Dimension Shatter | **done** | arena fissures, falling debris, origin-centred shockwave; reduced-motion safe |

Two deviations from the plan, both deliberate and documented in the code:

- **The turn budget is not live.** Part 5.6's `1/2/3` budget ships as data and tests
  (`turnBudget`/`turnWindow`), but the live slot count still uses the original
  `difficulty<=2?1:2` rule. Moving it changed 8 of 40 golden 360-tick traces, and that
  fixture's protocol is that gameplay-outcome changes are declared in a baseline file
  rather than absorbed. A second concurrent attack is a balance decision for chunk 7.
- **Second verbs are opt-in per scene** (`world.fullRotations`, on from a scene's fifth
  level). The tutored first sector, the ability showcase and the staged wave tests all
  assert the original cadence; the extras arrive once the base verbs are taught.

**How to read it.** Part 0 is the contract (the ten decisions everything else obeys).
Parts 1–2 are the machine (cadence, modules, state, saves). Parts 3–5 are the game (levels,
the Dimension Break, enemies). Parts 6–7 are the store and the economy. Parts 8–16 are the
work (perf/a11y, chunks, tests, acceptance, edge cases, obstacles, copy, open questions,
definition of done). Appendices hold the constant tables and the full attack sheet.

**What this replaces.** Today the game has *waves*: an endless counter in
`src/continuous-sectors.js` that spawns a formation near the player, waits for it to be
cleared, re-arms 30 ticks later, and every fifth clear opens a breach that can shatter the
arena (`src/waves.js:84,167`, `src/wave-ui.js:179`, `src/dimension-field.js`). There is no
level, no scene change, no authored obstacle, and no difficulty curve beyond
`min(30, 12 + (n-1)·3)` bodies (`src/encounters.js:12`).

**What this builds.** Twelve-level scenes — a *level* being an authored fight with its own
static geometry, enemy sheet, goal and clear reward — and a **Dimension Break** that is the
only thing that ever changes the arena's world. Scenes are no longer sold; they are earned
by reaching the 12th clear. The store loses its `world` slot and refunds it, and the
enemies are rebuilt on one readable attack contract with a testable fairness constitution.

---

## At a glance

| Question | Answer in this plan |
|---|---|
| What is a level? | An authored fight: **2–4 beats**, its own static geometry, a frozen enemy sheet, one goal, one clear reward. 18–32 s. |
| How many? | **12 per scene**, in three chapters of four. Levels 4 and 8 are the Landlord; level 12 is the warden. |
| Where does the scene change? | **Only** at the Dimension Break: the 240-tick ritual on a level-12 clear. Nothing else changes the world. |
| Are scenes still sold? | **No.** The `world` slot, its 6 items, its copy and its test pins are deleted; owned worlds are refunded once (Part 6). |
| What replaces it? | Scene identity is level data (`state.level.scene`), and a free **SCENE GALLERY** shows the six existing paintings, unlocked by play. |
| What is parkour here? | 7 static kit pieces (plinth, column, roof, ramp, spring, anchor, cutter) placed per level; geometry may **delay** a route, never **gate** a target (G4). |
| Why are the enemies better? | Every attack is one **frozen record** with tell/lock/active/recover, a printed verb, and a listed counter; every kind gets a second verb and a visible recovery. |
| How is "never unfair" proven? | 13 invariants (F1–F13) implemented in `src/fairness.js` and run over every attack record and 30 seeded bot traces. |
| How big is the work? | **7 chunks**, each independently shippable with a green suite; the store cleanup (chunk 2) does not depend on the level work. |

---

## Part 0 — Decisions this plan locks

Ten decisions the rest of the document assumes. Each one is a *change of contract*, not a
tuning value, so they are stated once here and referenced everywhere else.

| # | Decision | Why (evidence in this checkout) |
|---|---|---|
| D1 | The unit of play is the **level**. 12 levels = 1 **scene**. 6 scenes = 1 **circuit** (72 levels). Circuits repeat with a tier suffix. | The existing 5-wave "dimension" is shorter than a scene should be and forces a breach every ~75 s. 12 levels ≈ 5–7 minutes, which is one mobile arcade session. |
| D2 | **Dimension Break is the scene-change event**, fired on a level-12 clear. It is the only scene transition in the game. | User requirement. Also removes the second, competing meaning of "dimension change" currently split between `breach` (wave 5), `shatterEvent` (fracture 100%), and `createDimensionField(wave.number-1)`. |
| D3 | The store's `world` slot is **deleted**, and every owned world item is **refunded at full price, once**, with a receipt. | Removing paid cosmetics without compensation is a trust break; the wallet already tracks `owned` and drops unknown ids silently (`src/shop-wallet.js`), so a refund ledger is the only honest path. |
| D4 | Scene identity is **level data**, not equipment (`state.level.scene`), and it still drives the same six procedural backdrops. | The art already exists: `drawWorldBackdrop`/`drawEquipmentWorld` choose by id, and `drawWorldIdentity` (engine `10241`) paints all six. No new raster is allowed (`scripts/check-bundle.mjs`). |
| D5 | **Fracture splits into two counters**: `strain` (0–100, per level, drives the SHATTERED surge) and `breach` (0–12, per scene, drives the Dimension Break). The old cross-run `fracturePct` becomes a *career* stat only. | `FRACTURE_KEY='fracturePct'` persists between runs (`src/main.js`), so a stored 100 % can fire a shatter on level 1 — an unfair, unexplained event. |
| D6 | Every damaging enemy action goes through **one attack contract** (`src/enemy-kit.js`) and through `hurt()`'s existing gate order. No enemy may call `hp--` directly. | `hurt()` (`src/run.js:1316`) is the single fairness gate: portal → tutorial → cutThisTick → opening/invul → ironnerve → bumpGuard → waveShield → hp--. New attacks must inherit all of it. |
| D7 | Obstacles are **static, authored per level, placed before the entry beat**, and they collide **only with the cube**. | `createPhysics` supports `level.solids` rects with `restitution:0` and an analytic swept guard (`catchCrossing`, `src/physics.js:373`). Enemies are sensor bodies and never touch geometry — so obstacles must never be the *only* way to reach an enemy. |
| D8 | Enemy budget is a **threat-point ledger**, not a body count: every enemy has a cost and every level has a frozen budget. | Body count cannot express "one Crown" vs "nine Fangs"; the current 30-body cap is why late waves read as soup. |
| D9 | A hit is legal only if it is **readable**: ≥ 20 ticks of tell in the last 600 px of travel, the source on-screen for ≥ 12 ticks of that tell, and no third-party attack landing inside another's recovery in the same 160 px. | User requirement ("never unfair") turned into invariants a test can read (`src/fairness.js`). |
| D10 | **No rename campaign.** `state.wave` stays the runtime object; a new `state.level` *view* carries number/scene/chapter/pips. | 27 `src` files reference `wave` (≈450 occurrences). Renaming would burn the whole budget on churn. |

### 0.1 Vocabulary (disambiguation)

The codebase already uses **scene** for two unrelated things. This plan does not reuse
either.

* `guideSceneFor` (engine `5379`) / `syncScene` (`8217`) / `scene-alt` sr copy
  (`main.js:~1114`, `index.html:86,249`) = **tutorial guideboarding cards**. Never
  touched. In this document those are called *guide scenes*.
* `drawVaultScene`, `drawSwordChamber` = shop/vault stages. Never touched.

New terms, used with capitalisation:

| Term | Meaning |
|---|---|
| **Level** | One authored fight: geometry + enemy sheet + goal + clear reward. 1-based within a scene. |
| **Scene** | A world: `twilight`, `tokyo`, `foundry`, `manga`, `synth`, `void`. 12 levels long. |
| **Circuit** | Six scenes in order (72 levels), then tier `II`, `III`… |
| **Dimension Break** | The 3-beat ritual on a level-12 clear that changes the scene. |
| **Breach** | The visible seam the player launches through during a break. Keeps its current art (`drawTensionStitch`, engine `10608`). |
| **Chapter** | Levels 1–4, 5–8, 9–12 of a scene. Chapters set pacing, boss slots and the post card. |

---

## Part 1 — The cadence model

### 1.1 Pure functions (new `src/level-plan.js`)

```js
export const LEVELS_PER_SCENE = 12;
export const SCENE_ORDER = Object.freeze(['twilight','tokyo','foundry','manga','synth','void']);
export const sceneIndex = n => Math.floor((Math.max(1,n) - 1) / LEVELS_PER_SCENE);      // 0-based
export const sceneFor  = n => SCENE_ORDER[sceneIndex(n) % SCENE_ORDER.length];
export const tierFor   = n => 1 + Math.floor(sceneIndex(n) / SCENE_ORDER.length);        // I, II, III…
export const levelLocal = n => ((Math.max(1,n) - 1) % LEVELS_PER_SCENE) + 1;             // 1..12
export const chapterFor = n => 1 + Math.floor((levelLocal(n) - 1) / 4);                  // 1..3
export const isBossLevel = n => [4, 8, 12].includes(levelLocal(n));
export const isBreakLevel = n => levelLocal(n) === 12;
```

Levels 4 and 8 raise the **Landlord**; level 12 raises the **scene warden** (Part 5.7).
`landlordDue` becomes `levelLocal(n) % 4 === 0 && !isBreakLevel(n)`; the old
`LANDLORD {first:4, every:4}` constant survives as `{first:4, every:4, skipBreak:true}`.

### 1.2 How the old 5-wave cycle re-cuts

| Old | New | Where |
|---|---|---|
| `Math.floor((wave.number-1)/5)` = dimension index (`waves.js:84`, `continuous-sectors.js:41`) | `sceneIndex(level)` | `level-plan.js` |
| 5 HUD pips, cell 4 = break (`wave-ui.js:179`) | 12 pips in 3 groups of 4; group 3 is the break chapter; cell 12 is the breach | `wave-ui.js` |
| breach on wave-5 clear, `skipBreach()` | **Dimension Break** on level-12 clear, `skipBreak()` = "rest here, travel later" (still changes scene, just without the launch) | `level-director.js` |
| `FRACTURE_PER_WAVE_CLEAR = 2.5` (`fracture.js:66`) | `STRAIN_PER_LEVEL_CLEAR = 2.5` **and** `BREACH_PER_LEVEL_CLEAR = 1` | `fracture.js` |
| `createDimensionField(wave.number-1)` | `createStrainField(level, scene)` | `dimension-field.js` |
| `challenge('glass')` at wave 5 (`continuous-sectors.js:225`) | at **every level 5 and 9** (scene midpoint), once per profile | `continuous-sectors.js` |
| Monolith pinned at `p.y-520`, hp 10 | Landlord at levels 4/8 (hp 10, 3 phases); warden at 12 (hp 16, 4 phases) | `level-director.js` |

### 1.3 Time budget

Measured from the shipped director's own cadence (30-tick rest, formations of 12–34) and
`PACE.tempoTicks = 2100`:

| Beat | Target | Hard ceiling |
|---|---|---|
| Entry beat (`wave.entry`) | 30 ticks | 45 |
| Level fight | 18–32 s | 45 s |
| Clear beat + post receipt | 30 ticks (0.5 s) + 480-tick receipt | — |
| Boss level | 35–55 s | 70 s |
| Break ritual | 4.0 s (240 ticks), skippable by input after beat 2 | 5 s |
| **Scene total** | **5:30 – 7:00** | 10:00 |

If a level exceeds its ceiling, the director applies *Strain Relief* (Part 3.7), never a
silent auto-clear. `waves.js` already argues against a silent sweep; this plan keeps that
position.

---

## Part 2 — Architecture

### 2.1 Module map

| File | State | Owns | Pure? |
|---|---|---|---|
| `src/level-plan.js` | **new** | cadence functions, threat budgets, `levelSheet(seed,n)` (scene, archetype, enemy list, obstacle list, goal, boss, break flag) | yes |
| `src/scenes.js` | **new** | six scene records: name, landmark painter key, palette, obstacle weights, hazard palette, sky, ambient | yes |
| `src/level-geometry.js` | **new** | obstacle kit → `{solids, pads, anchors, tags}`; no Matter | yes |
| `src/level-director.js` | **new** (replaces the body of `continuous-sectors.js`) | level state machine, spawns, obstacle lifecycle, break ritual, `skipBreak` | no |
| `src/enemy-kit.js` | **new** (attack tables extracted from `slasher.js`) | `ATTACKS`, `attackBudget`, `canAttack`, `resolveAttack`, `attackZone` | yes |
| `src/fairness.js` | **new** | `validateAttack`, `validateSheet`, `auditTrace` — used by tests **and** by the builder in dev | yes |
| `src/scene-migration.js` | **new** | refund owned `world` items, scrub equipment, one-time receipt | yes |
| `src/dimension-field.js` | edit | `createStrainField(level, scene)`; keeps scars/wakes/impulses | yes-ish |
| `src/fracture.js` | edit | strain + breach split, career stat | yes |
| `src/waves.js` | **freeze** | legacy finite director kept for tests only (`waveMode && !continuous`) | no |
| `src/flow.js` | edit | landlord cadence, post cadence, goal deck re-timed to chapters | yes |
| `src/encounters.js` | edit | `planEncounter` → threat ledger input, scene-aware role pool | yes |
| `src/wave-ui.js` | edit | 12 pips, scene chip, break banner, level receipt | no |
| `src/main.js` | edit | event router: `levelStart`, `levelClear`, `sceneBreak`, `sceneArrive` | no |
| `src/customize.js`, `shop-catalog.js`, `shop-language.js`, `world-guide.js`, `cosmetic-slots.js`, `part-perks.js`, `power-readout.js` | edit | world slot removal (Part 6) | no |
| `src/art/splatr-art-engine.js` | edit | `drawSceneIdentity`, level obstacle art, attack art per Part 5 | no |

`src/run.js` gains **no new responsibility** except: (a) accepting `level.solids` from the
director, (b) exposing `state.level`, (c) stamping `lastDamage.attackId`. Everything else
stays behind `hurt()`.

**Staging note.** `level-director.js` does not exist until chunk 6. Chunk 1 puts the cadence
functions and the 12-pip/break-flag behaviour *inside* `continuous-sectors.js`, where the
live director already is; chunk 6 moves that body into `level-director.js` when the ritual
needs its own state machine. Nothing in chunks 2–5 depends on the move.

### 2.2 The retry contract (a level system changes what a death means)

Today a death ends the run and `retry-btn` calls `start({learningGround:false})`
(`main.js:1350`), i.e. back to level 1. With 12-level scenes that is a 7-minute loss to a
single mistake, which is exactly where a level system turns unfair. The rule:

* A run is one **scene**. Dying offers **CONTINUE FROM LEVEL (LOCAL)** once per scene at
  the last passed level boundary (levels 1, 5, 9 or the chapter marker), or **NEW SCENE**.
* Continuing restores: hull max, edge max, `strain` 0, the scene's post cards already
  earned, and the *score banked at that boundary* — never score earned in the failed
  attempt. Chain, kills and clean banks reset to 0. That makes a retry a replay, not a
  farm: `killLedger`, `roundReward` and `settle` run once per *ended run*, so a retry
  cannot pay the same credits twice.
* Continuing is **free** and unlimited (no ad, no currency). A level game that charges for
  its own difficulty spikes is the failure mode this plan exists to avoid.
* The result page reports both: `SCENE II · LEVEL 07` and `RUN SCORE`.
* `bestLevel` counts the highest level *reached*, not cleared, so the record always matches
  what the player saw (`main.js:164` `reached` already does this with `band`).
* The break ritual is never replayed on a continue: if the player died at level 12's boss,
  continuing starts at level 9 (chapter boundary), never mid-ritual.

### 2.3 Save schema and the one-time migration

Nothing in the plan changes the schema until chunk 6. The full set of persisted keys after
all seven chunks:

| Key | Today | After | Migration |
|---|---|---|---|
| `shop-wallet` | `{credits, owned, equipped, discovered, presets}` | same, `owned`/`equipped` lose `world` | refund ledger (Part 6.3) |
| `equipment` | 11 slots incl `world` | 10 slots | `normalizeEquipment` drops the key per slot |
| `best` | score | score | — |
| `bestWave` | sector number | **aliased to `bestLevel`** | write both, read `bestLevel` first |
| `fracturePct` | run-persistent 0–100 that gates a shatter | career `bestStrain` only | copied once, never written again by the run |
| `sceneRefund` | — | `{version, ids, amount, seen}` | write-ahead (Part 6.3) |
| `sceneSeen` | — | `["twilight","tokyo",…]` for the gallery | default `["twilight"]` |
| `deeds`/`deedBoard` | quest progress | unchanged | the `band`/`wave` metric keep advancing |

`storage` here is the same tiny wrapper `main.js` already uses (`get(key, fallback)` /
`set(key, value)`), and every migration runs inside the existing try/catch so a corrupt
save opens the game rather than a wall.

### 2.4 Runtime state shape

```js
state.level = {
  number, scene, local, chapter, tier,          // 12, 'twilight', 12, 3, 1
  kind: 'fight' | 'boss' | 'break',             // what this level is
  phase: 'entry' | 'fight' | 'clear' | 'break' | 'arrive',
  age, entry,
  sheet,                                        // frozen levelSheet()
  obstacles: [{tag,x,y,w,h,...}],               // copy of the sheet's geometry
  budget, spent,                                // threat ledger
  report: null,                                 // per-level receipt
};
state.levelView = { pips: 12, pip: 1, breakPip: 12, scene, sceneName, chapter };
```

`state.wave` keeps working (spawns, `remaining`, `pace`, `goal`, `cleanBanks`, `brief`,
`report`) so `sword-desk.js`, `garage-combat.js`, `teaching.js`, `visual-tutorial.js` and
the 81 `createRun(..., {waveMode:true})` call sites across 52 test files keep compiling. `state.level.number ===
state.wave.number` always; a test asserts it.

### 2.5 Director protocol

```
enter(level)            — freeze input 30–45 ticks, paint level card, place geometry,
                          pre-spawn sheet enemies with delay 30 + slot*8
fight                   — budget enforcement, goal tracking, strain accumulation
clear                   — all enemies dead AND no live hazard belonging to the sheet
                          (hazards are cleared, not waited on)
  ├─ level < 12         → settle reward → 30-tick clear beat → enter(level+1)
  └─ level == 12        → Dimension Break ritual → scene++ → enter(level+1)
```

`settleLevelReward()` is the old `settleSectorReward()` with two changes:
post cadence (chapter-end only), and the breach pip (Part 4).

**Failure modes handled explicitly**

| Failure | Guard |
|---|---|
| Enemy stuck out of reach | 900-tick hunt cue → after 1 200 ticks the body is *pulled* to 420 px from the player, never killed |
| Player stuck behind a block | every obstacle kit ships with ≥ 2 open lanes; `validateSheet` asserts a 220 px-wide path from spawn to the farthest spawn cell |
| Level spawns nothing | `planEncounter` throwing is a test failure, never a runtime throw; director falls back to the previous sheet's counts |
| Break fires mid-dialog | ritual pauses while `#panel` is open (same guard `wave-ui` uses) |
| Save from a pre-level build | `scene-migration.js` maps `bestWave` → `bestLevel`, keeps `fracturePct` as a career stat |

---

## Part 3 — Level design: the parkour grammar

### 3.1 The movement envelope (measured, not assumed)

From `src/movement-model.js` and `src/physics.js`:

| Quantity | Value | Consequence for level design |
|---|---|---|
| `maxSpeed` | 42 px/tick | 2 520 px/s horizontal ceiling |
| Gravity | `GRAVITY_PX = 0.378` px/tick² | — |
| Floor kick | 22 px/tick → `trampolineRise(22) ≈ 640 px` | The floor launch reaches ~0.8 of a 780 px view |
| Apex of a full-power up-shot | `42²/(2·0.378) ≈ 2 333 px` | One shot clears three screens vertically |
| `maxTravel` / launch grace | 5 substeps / 8 ticks | A 45 px-tall block is never "unreactable" |
| `wallKeep` | 0.85 | A bank loses 15 %; chains must be *built*, not assumed |
| `recharge` | 60 ticks | 1 dash/s; a 20 s level has ~18 dashes |
| `PINBALL` speed | ≤ 320 | Shattered sections allow 7.6× normal speed — geometry must be *sparse* there |

**Design rule G1.** No obstacle is narrower than **48 px** (the cube is 46 px) and no gap
is narrower than **76 px** (1.65 cube widths). Anything tighter is a pixel-perfect wall,
which this game's own aim assist (`PACE.snap 150–260`) is not built for.

**Design rule G2.** Vertical geometry is measured in **hops**, not in the floor trampoline's
full rise. One hop = **320 px** — the height a plinth can be mounted from the floor at
ordinary launch speed. Kits use 0.5 / 1 / 1.5 hop steps (160 / 320 / 480 px of *rise*), and
a stack of plinths never exceeds 3 hops above the floor without a `spring`. The floor
trampoline reaches 640 px (`trampolineRise(22) = 640`), which is why 640 px reads as "one
full launch" in the art, but a *step you stand on* must be reachable at walking speed —
otherwise the geometry is decoration, not a route.

**Design rule G3.** Geometry never touches the outer 180 px of the arena (`ARENA` rails at
`x:-2400…2400, y:-3300…300` for continuous play). That band is the banking lane and the
recovery lane.

### 3.2 The obstacle kit (7 pieces, static in v1)

| Tag | Shape | Behaviour | Fairness note |
|---|---|---|---|
| `plinth` | 120–320 × 48 rect | solid, restitution 0 | the workhorse; a bank target and a step |
| `column` | 48–96 × 320–900 rect | solid | splits a lane; enemies ignore it, so it must never *hide* a spawn |
| `roof` | 480–900 × 48, at 1–1.5 hops | solid ceiling | forces flat play; pairs with `spring` |
| `ramp` | 220 × 48, angle ±15–30° | solid, angled | angle support is a `Bodies.rectangle` + `angle`; `catchCrossing` must be extended to OBB (Part 9, chunk 3) |
| `spring` | 96 × 24 pad | on contact: fixed upward kick equal to `trampolineVy()·1.35` → **1 167 px** rise (vs the floor's 640), 20-tick same-pad ignore | never damages; identical to the floor trampoline contract, only taller |
| `anchor` | 64 px ring, non-solid | passing through at speed ≥ 24 grants +6 speed along travel (cap `MAX_PINBALL_SPEED`), 90-tick cooldown | pays a *route*, never a hit; render as a ring with a heading tick so the direction is honest |
| `cutter` | 160 × 48 plinth, destructible | one direct cut removes it for the rest of the level | the only geometry that changes mid-level — and it changes by *player action* only |

Explicitly **out of scope for v1**: moving blocks, pistons, one-way gates, elevators,
destructible floors. They need continuous geometry updates and a "crush" fairness story;
they are backlog items (Part 11.2). A level must be fully playable standing still on the
ground, because a player with zero dashes left must never be soft-locked.

### 3.3 Six level archetypes

Each level in a scene is one archetype. The archetype sets the *shape* of the fight; the
enemy ledger sets the *content*.

| # | Archetype | Geometry | Enemy grammar | Reads as |
|---|---|---|---|---|
| A1 | **Open Floor** | none, or 1 plinth | 2–3 light kinds, all frontal | "learn the verb" |
| A2 | **Two Lanes** | 1 column + 2 plinths | a shooter + a rusher, one per lane | "pick a side" |
| A3 | **The Well** | spring + roof | 1 heavy + 3 light, the heavy out of reach until you spring | "use the room" |
| A4 | **Crossfire** | 2 columns + 1 roof, 3 gaps | 2 Prisms linked, 1 Bastion | "break the link or thread it" |
| A5 | **Stair** | 3 plinths at 0.5/1/1.5 hops + 1 anchor | 2 Rifts + 2 Fangs, vertical | "chase upward" |
| A6 | **Arena** (boss) | wardens add 1 `cutter` + 2 plinths | boss + escorts | "survive the verb list" |

Scene-specific override weights (`src/scenes.js`):

| Scene | Favourite archetypes | Kit signature | Enemy pool bias |
|---|---|---|---|
| twilight | A1, A2, A3 | plinth, spring | fang, pulse, bastion |
| tokyo | A2, A4, A5 | column, anchor, roof | prism, rift, snare |
| foundry | A3, A6, A2 | spring, cutter, roof | bastion, lobber, fang |
| manga | A1, A4, A5 | roof, cutter | fork, mirror, pulse |
| synth | A2, A5, A4 | anchor, column | rift, well, prism |
| void | A3, A6, A4 | spring, roof, column | crown, mirror, warden |

### 3.4 The 12-level sheet — scene 1 (twilight) fully specified

Threat costs (D8): `fang 1`, `pulse 1.5`, `prism 2`, `fork 2.5`, `bastion 3`, `rift 3`,
`well 3.5`, `lobber 2`, `snare 2.5`, `mirror 3`, `crown 6`, `landlord 8`, `warden 10`.
Costs are *threat* (how much attention the body demands), not health; a Crown costs six
Fangs because it must be read, not because it has six times the HP.

| L | Chapter | Kind | Archetype | Enemies (cost) | Budget | Goal | Post |
|---|---|---|---|---|---|---|---|
| 1 | 1 | fight | A1 | 5 Fang + 1 Pulse (6.5) | 7 | firstblood | — |
| 2 | 1 | fight | A2 | 5 Fang + 1 Prism + 1 Pulse (8.5) | 10 | banks | — |
| 3 | 1 | fight | A1 | 5 Fang + 1 Bastion + 1 Pulse (9.5) | 10 | pace | — |
| 4 | 1 | **boss** | A6-lite | Landlord (8) + 4 Fang (4) | 12 | none | ✔ post |
| 5 | 2 | fight | A5 | 3 Fang + 1 Fork + 1 Rift (8.5) | 12 | firstblood | — |
| 6 | 2 | fight | A4 | 3 Prism + 1 Bastion + 3 Fang (12) | 14 | banks | — |
| 7 | 2 | fight | A3 | 1 Well + 5 Fang + 1 Pulse (10) | 12 | pace | — |
| 8 | 2 | **boss** | A6 | Landlord (8) + 2 Bastion (6) + 2 Fang | 17 | none | ✔ post |
| 9 | 3 | fight | A5 | 3 Fork + 2 Rift + 3 Fang (16.5) | 17 | overdrive | — |
| 10 | 3 | fight | A4 | 4 Prism + 2 Bastion + 4 Fang (18) | 18 | banks | — |
| 11 | 3 | fight | A6-lite | 1 Crown (6) + 2 Well (7) + 2 Fork (5) + 3 Fang (21) | 22 | pace | — |
| 12 | 3 | **break** | A6 | Warden (10) + 1 Crown (6) + 2 Well (7) + 4 Fang (4) = 27 (ceiling 34) | 34 | none | ✔ break |

Budgets rise ≈ +1.6 per level with deliberate **plateaus at levels 5 and 9** — the level
after each boss holds the boss's budget instead of climbing out of it — and a spike at 11
(the "prove it" level before the break). A budget is a **ceiling, not a quota**: L7's cost
(10) sits well under its 15, because a level that spends its whole budget treats the player
to four extra bodies for no design reason. Every budget is a frozen constant in
`level-plan.js` (Appendix A) and `validateSheet` fails a build when `cost > budget`.

Enemy **counts** stay 5–10 for fights and 9–11 for the bosses (including escorts). The current game
fields 12–34 bodies per wave; that density is a large part of why the user reads the
enemies as "shit" — with 30 bodies on a 4 800×3 600 field, no single silhouette or tell
can be read. Halving density and doubling per-enemy craft is the single biggest change in
this plan.

### 3.5 Scenes 2–6: the shape of the ladder (compact matrix)

| Scene | L1–3 | L4 | L5–7 | L8 | L9–11 | L12 |
|---|---|---|---|---|---|---|
| tokyo (II) | A2/A4, prism+snare | Landlord + 2 Prism | A5 stair, rift+anchor | Landlord + 2 Snare | A4 crossfire, 3 linked prisms | Warden "Conductor" + 2 Mirror |
| foundry (III) | A3/A2, bastion+lobber | Landlord + 2 Lobber | A3 well, spring+roof | Landlord + 2 Bastion | A6-lite, cutter corridors | Warden "Crucible" + 2 Lobber |
| manga (IV) | A1/A4, fork+mirror | Landlord + 2 Mirror | A5, cutter stair | Landlord + 2 Fork | A4, 4 Prism + 2 Mirror | Warden "Inkhand" + 2 Fork |
| synth (V) | A2/A5, rift+well | Landlord + 2 Rift | A4, anchor rings | Landlord + 2 Well | A5, 3 Stacked roofs | Warden "Metronome" + 2 Rift |
| void (VI) | A3/A4, crown+mirror | Landlord + 2 Crown | A6-lite | Landlord + 2 Crown | A4, 4 Mirror + 2 Well | Warden "Hollow" + 3 Crown |

Circuit II reuses the six scenes with `tier` multipliers (Part 3.8) and one extra new
enemy role per circuit, so the 72-level loop is not a repeat.

### 3.6 Per-scene kit and hazard palette

A single table so the level designer (or a future level editor) does not have to reason from
six different archetype rows:

| Scene | Kit pieces allowed | New role introduced | Hazard tint | Ambient |
|---|---|---|---|---|
| twilight | plinth, spring | — (the baseline) | `#ff6b86` ring red | slow dust, 1 layer |
| tokyo | plinth, column, roof, anchor | Snare (L5) | `#ff6b86`, needle red | diagonal rain, 2 layers (existing live weather) |
| foundry | plinth, spring, cutter, roof | Lobber (L2) | `#ff8f72` ember | heat shimmer, 1 layer |
| manga | plinth, roof, cutter | Mirror (L4) | `#ff6b86` ink red | paper grain, static |
| synth | column, anchor, roof | — (recombines Snare/Mirror) | `#ff6b86` | grid pulse, 1 layer |
| void | spring, roof, column, anchor | Warden variant (L12) | `#ff6b86` | eclipse drift, 1 layer |

The tint column is the only place a scene is allowed to touch the hazard colour, and it
stays inside the lethal band's hue warp (±8°) so "red = hurts" survives every scene. That
is why the existing `drawEnemyZone` colour table (`fork/bastion/rift/well`) is *not* made
scene-dependent: the lethal voice is global, the scenery is local.

Every scene uses **at most four** kit tags. That is a deliberate constraint: a scene should
be learnable in three levels, and six new obstacle types across twelve levels would make
each one a one-off gimmick.

### 3.7 Strain Relief (anti-stall, replaces the 85 % auto-clear idea)

`waves.js`'s own argument stands: a body that vanishes without being cut changes what
"clear" means. So the relief is *positional and visible*:

1. **900 ticks with no kill** → a hunt arrow appears on the HUD pointing at the nearest
   live body (distance only, no direction cheat).
2. **1 200 ticks** → the body is *relocated* to 420 px in front of the player, with a
   30-tick "re-entry" tell and full invulnerability for the player. Nothing dies.
3. **1 800 ticks** → the level's remaining bodies are reduced to 3 (the rest are marked
   `retired`, not killed) so the level can end. Report marks `relief:true` and pays no
   flawless bonus.

All three are tested as timers, and the HUD announces each one in words ("HUNTING", "IN
BOUND", "CLEARING THE FIELD").

### 3.8 Balance model

Player power grows along three curves that must stay below the budget curve:

* **Post cards** — one per chapter (3/scene) instead of one per wave. At 12 levels that
  is 3 upgrades per scene, versus 12 today, so a scene is *not* a treadmill. `upgrades.js`
  has 40 cards; a scene now sees ~3, a circuit ~18.
* **Credits** — kills + goal + level clear; median per level ≈ 8–14 CR (Part 7).
* **Hull** — 3, repaired only by Crown kills (`run.js:1773`) and by the break ritual (+1,
  capped at max). Never above max.

Budget curve `B(tier, local)`:

```
base[local] = 7,10,10,12, 12,14,15,17, 17,18,22,34      // scene 1, frozen table
B = round(base[local] * (1 + 0.28*(tier-1)) * (1 + 0.04*(local-1)))
```

The 4 % per-level term is the *felt* curve; the scene-to-scene 28 % is the *step*. Both
are tested for monotonicity except at the intentional dips (5, 12→next 1).

---

### 3.9 Worked layouts (authored, not generated)

Two layouts drawn to the continuous arena (`x:-2400…2400`, `y:-3300…300`; the camera
frames ~1330×780 world units). Both are hand-authored templates; `levelSheet` picks a
template per archetype and rotates/jitters it by ≤ 120 px from the seed, so a level
looks the same within a run and differs between seeds.

**L5 — Stair (A5), Tokyo, "the climb"**

```
y=+300   ┌─────────────────────────────────────────────┐  arena floor rail
         │                                             │
y=0      │        ▲ spawn pad (PAD)                    │
y=-260   │     ○fang            ○fang                  │
y=-420   │  ════════ plinth A: top surface at -160     │  mount from the floor (0.5 hop)
y=-760   │           ○fang                             │
y=-900   │      ════════ plinth B: top at -320 (1 hop) │
y=-1380  │  ════════ plinth C: top at -480 (1.5 hops) │
y=-1700  │                        ○ RIFT               │
y=-2100  │     ○ RIFT                                  │
y=-2500  │            [anchor ◇]  +6 speed             │
y=-3300  └─────────────────────────────────────────────┘  arena top rail
```

Intended line: mount plinth A (top at -160) → plinth B (-320) → plinth C (-480) → cut the
mid Fang on the way past → anchor at the apex → Rift strike down. The *optional* line is
the anchor route: 1.4 s faster, +6 speed, no extra damage. A player who never touches the geometry
still reaches every body with two straight launches (G4) — the stair is a *route*, not a
requirement.

**L10 — Crossfire (A4), Foundry, "thread the line"**

```
y=+300   ┌──────────────────────────────────────────────┐  arena floor rail
         │            ▲ spawn pad (PAD)                 │
y=-300   │   ○bastion        ○fang      ○fang           │
         │                        ▮ cutter              │  one cut opens the right lane
y=-900   │        ██████ roof ── gap 76 px ── ██████    │  the only ceiling (720 wide, split)
y=-1300  │        ███ column            ███ column      │  (240 × 900, reach the roof)
y=-2400  │   PRISM ────────── beam ──────────  PRISM    │  linked pair, 940 px apart
y=-3300  └──────────────────────────────────────────────┘  arena top rail
```

Intended line: straight launch through the 76 px gap (G1's floor) cuts the beam's base,
then bank off the roof's underside to reach Bastion from behind (its `BRACE` only faces
the last cut side). Removing the `cutter` opens a 2-launch route to the right Prism with
no ceiling read at all — the level teaches its own shortcut.

### 3.10 Camera and the vertical level

The camera is no-dolly by contract (`src/pace.js` header: "the camera NEVER dolly-zooms"),
`setFieldScale` clamps 0.75–1.1, and `frameRun` targets the nearest body while looking.
That is fine for the current 5-wave arena, but a stair level is *taller* than the view:

| Concern | Answer in this plan |
|---|---|
| A body 2 600 px above the cube is off-screen while it winds up | F5 (no attack spawns off-screen) applies to the *attack*, not the body: a body that is not on-screen cannot begin a `tell` (it can idle, drift, and `wakeAt`). `slasher.js` already has `wakeAt`; the director sets `wakeAt` to the view height for stair levels. |
| The player cannot see the top of the stair | The anchor and plinths emit a 2 px `light` seam visible at 0.6 opacity through the vignette; the HUD's hunt arrow points at the *goal* body, not the nearest one, on A5. |
| A launch takes the cube above the view | `frameRun` leads along velocity by `CAMERA.lead = 0.1344` of the view, and `camera.tick` caps the follow at `maxCamStepY = 30` / `maxStepXPx = 18` px per tick with a `0.2` follow rate. A 2 300 px apex is ~3 view heights, so the climb is followed but the *next* body can leave the frame. The plan adds no camera mode: it adds only the F5 rule that an off-screen body cannot start a tell, and `wakeAt` (already in `slasher.js:551`) keeps distant bodies asleep. |
| Portrait 390×844 (world 792 wide) | A5 is the archetype that suffers most; portrait levels 5/9 use the *short* stair (two plinths, 1 hop total) chosen by `levelSheet` on the view aspect. This is decided at sheet time, not at render time. |
| Reduced motion | `camera.tick` already forces `zoom = 1` and drops the velocity lead when `motion=false`; the level system adds nothing to that path. |

This is the one place where the level system touches presentation, and it is deliberately
limited to one constant (the wake radius) plus a portrait variant of one archetype — the
camera itself is untouched, because `CAMERA`'s measured tuning (`follow 0.2`, `maxStepPx
30`, `lead 0.1344`) is the result of three failed rewrites and is not worth re-deriving for
a level layout.

## Part 4 — Dimension Break

### 4.1 What it is

A 240-tick ritual on the level-12 clear. It is **not** a run reset: score, chain, edge,
hull, credits and upgrades carry. It **is** a scene change: backdrop, landmark, palettes,
obstacle vocabulary, hazard tints, ambient, and the music's procedural bass all swap
before the next level's entry beat.

### 4.2 The ritual, beat by beat

| Beat | Ticks (length) | What happens | Input |
|---|---|---|---|
| B0 — Warden falls | 0 (**1**) | 6-tick hitstop of the warden's collapse; the warden's body is removed from the field | locked |
| B1 — Seam opens | 1–59 (**59**) | `drawTensionStitch` at 0.5 view width, camera holds (no dolly: zoom ≡ 1), three gate notches fill left→right | locked |
| B2 — Choice | 60–119 (**60**) | HUD offers **CUT THROUGH** (launch through the breach: +12 breach score, sonic skin) or **REST** (skip the launch, keep every reward) | free |
| B3 — Travel | 120–199 (**80**) | Screen-space wipe along the launch axis; the old backdrop cross-dissolves into the new one; the landmark slides in on the run camera's parallax | locked |
| B4 — Arrive | 200–239 (**40**) | New scene card (name, district, one rule). Player is placed on the next level's spawn pad with velocity 0 and edge refilled | locked |

Total: **240 ticks** (4.0 s). The lengths are constants in `level-plan.js`
(`BREAK_BEATS`) so a test can assert the sum rather than a magic number.

* Skipping the *ritual* (accessibility) keeps the scene change and shrinks B1–B4 to 40
  ticks with a single card. Skipping *the launch* (B2 REST) is the ordinary path and is
  what `skipBreach()` becomes.
* The ritual never occurs while `#panel` is open; it queues until the panel closes.
* Reduced-motion: no wipe travel, a 2-frame cross-dissolve at 0.35 opacity, same timings.
* The scene is `sceneFor(level.number+1)`; the break cannot be "failed" or missed.

### 4.3 Why a *seam* and not a shatter

The current game has three events that read as "the world breaks": the wave-5 breach,
the 100 % fracture `SHATTERED` arena, and the dimension field's sky stages. A player
cannot tell which is which — which is part of why the level system feels arbitrary.
This plan gives each one exactly one job:

| Event | Trigger | Duration | Changes |
|---|---|---|---|
| **Strain surge** | `strain` reaches 100 within a level | 90 ticks of `SHATTERED` physics (rails 1.3×, floor min 8, speed ≤ 320) | nothing but physics + sky within the level; strain resets to 40 |
| **Breach pip** | +1 per level clear | — | the HUD's 12th pip lights; no arena change |
| **Dimension Break** | level 12 clear | 240 ticks | scene, palette, geometry vocabulary, music |

`state.arenaMode === 'SHATTERED'` therefore stays what it is (`physics.js:698`,
`run.js` gates) but no longer *means* a dimension change, and `shatterEvent()`'s
`dimensionBreak` event name is retired (replaced by `sceneBreak`), so the event router in
`main.js` stops conflating input-reset with scene travel.

### 4.4 HUD

```
◈ THE LOCKWORKS · II            [▮▮▮▮][▮▮▮▮][▮▮▮▯]
LEVEL 11 / 12        BOSS CHARGE ▮▮▮▮▮▯▯▯▯▯  (only on 4/8/12)
```

* 12 pips in 3 groups of 4. Group 3's last pip is drawn as the breach glyph.
* On a boss level the group is replaced by the boss rail (5 cells for wardens, 5 for the
  Landlord — same component, `wave-ui.js:60` `updateBossbar`).
* The old `aria-label` "Dimension N. Wave M of 5" becomes "Scene 2, Rain District. Level
  9 of 12. Level 12 is the Dimension Break."
* A 1.4 s chip on transition (`main.js:~990` `sectorKey`) already exists; it now prints
  `SCENE 02 · LEVEL 09`.

---

## Part 5 — Enemies

### 5.1 The diagnosis (why the current roster reads as "shit")

1. **One verb each, and the verb is a circle.** Six of eight kinds attack by damaging a
   region around themselves (`pulse` ring, `rift` circle, `well` circle, `bastion` wedge,
   `fork` cross). Only `prism`, `crown` and the `monolith` attack *at a distance*, and all
   three do it by drawing straight lines.
2. **Tells are the same colour and the same dash pattern.** `drawEnemyZone` already
   learned this lesson for zones (engine `7434`: "every strike zone speaks in the LETHAL
   voice"), but the *pre-zone* tells (engine `7680+`) still use per-kind geometry with a
   single dashed treatment, so at 30 bodies they read as one texture.
3. **No enemy has a job.** `planEncounter` shuffles roles into a grid; there is no pair
   that means something (a shooter pinning you while a rusher closes), so the fight is a
   bag of verbs, not a plan.
4. **No spacing budget.** `takeTurn` has a threat radius of 1 120 px and a cadence of
   54–76 ticks; several enemies can fire the same tick. `ATTACK` slots go 1→2 with no
   constraint that the two attacks are *different*, so double Fangs double-charge.
5. **Armor is a health bar, not a mechanic.** `bastion`/`crown` plates only gate damage;
   nothing about the fight changes when a plate falls, except the art.
6. **Recovery is invisible.** After a strike the enemy is harmless for a while, but
   nothing says so, so the player cannot learn "punish the gap".

### 5.2 The attack contract (new `src/enemy-kit.js`)

Every attack is a frozen record. No attack may exist outside this table; `validateAttack`
throws on unknown keys, a missing verb, or a *damaging* attack with `tell < 20`.

```js
ATTACKS.slam = Object.freeze({
  id: 'slam', owner: 'bastion',
  verb: 'SLAM',                    // ≤ 8 chars, printed on the intent band
  tell: 84,                        // wind-up ticks, zone already drawn
  lock: 8,                         // zone frozen; the last dodge window
  active: 14,                      // damaging ticks
  recover: 36,                     // punish window (weaker armour for 12 of these)
  geometry: {kind:'wedge', reach:136, half:69},
  damage: 1, source: 'slam',
  interruptible: true, interrupt: {at: 0.45, by: 'cut'},   // cut the zone's owner
  knock: 220, stun: 0.35,
  refs: ['body dips 6 px + wedge narrows 8%', 'gate notches fill 3/3', 'low thud at 0.6 gain'],
});
```

**Universal timing law.** `tell + lock ≥ 20` for a body already on-screen, `≥ 36` for a
body entering the screen, `≥ 48` for a full-screen attack (`crown`, `warden`). Active
never ticks during the player's own hitstop (the simulation already stops, `run.js` hitstop).

**Intent band.** Every enemy in `tell` or `lock` paints a 44 px band above the body with
the verb (`SLAM`, `SWIPE`, `BLINK`), inverted for the player's colour-blindness setting
(PACE ship dark on light). This is one DOM-free canvas draw shared by all enemies; it does
not add a per-kind ornament.

**Recovery is readable.** During `recover` the body loses 25 % of its outline weight and
shows two parallel "open" ticks on the side the player last cut from. This is the single
change that turns the roster from "things that hit you" into "things you punish".

### 5.3 The roster, redesigned (8)

Kept kinds keep their silhouette and their ids so `test/enemy-redesign.test.js`,
`TYPES`, and every art call site survive. Each gains a **job**, a **second verb**, and a
**recovery identity**.

| Kind | Job | Verb 1 | Verb 2 (new) | Recovery tell | Interrupt |
|---|---|---|---|---|---|
| **Fang** | pressure / chase | `RUSH` (66/0/24/40, lane tell) | `FEINT` — a half-charge that cancels at 70 % and re-aims (12-tick tell) | body lies flat, 30 ticks | cut during wind-up |
| **Pulse** | area denial | `RING` (76/6/87 growth, annular) | `DRUM` — three concentric rings at 0/22/44 ticks, gaps on 2 axes | ring stops, 28 ticks | cut the body before ring 2 |
| **Prism** | lane control | `SHOT` (76, 840 px beam, breaks on cut) | `REFOCUS` — swaps aim ±30° after a 20-tick tell if the player camps the line | lens dims, 26 ticks | cut the beam or the body |
| **Fork** | split / punish greed | `SWIPE` (78, cross zone) | `SHED` — splits early at 50 % hp with 1 Fang instead of 2 if cut during `lock` | halves drift apart, 34 ticks | cut during `lock` |
| **Bastion** | wall / tempo | `SLAM` (84, wedge 136) | `BRACE` — absorbs one cut from the front, turns to face the last cut side over 30 ticks | plates hang open, 36 ticks | cut from behind |
| **Rift** | verticality | `BLINK` (90, 88 px circle to a telegraphed point) | `ECHO` — a second strike at the previous point after 36 ticks, half radius | body re-forms 2 px low, 40 ticks | cut at the destination |
| **Well** | control | `PULL / CRUSH` (90, 112 px) | `REVERSE` — a 20-tick outward shove instead of a pull, no damage | rim still, 32 ticks | cut the rim |
| **Crown** | elite | `VOLLEY` (84, 10 needles at 230 px) | `REGARD` — one plate re-forms if not cut within 200 ticks of it falling | crown opens, 44 ticks | cut a plate |

The Monolith keeps all three verbs (`LASH 360/54`, `SLAM 270/30`, `LENS 540/45/90`) and
gains a **phase readout**: its three verbs are now ordered (LASH → SLAM → LENS, never the
same verb twice), which makes the 360-tick LASH loop learnable instead of periodic noise.

### 5.4 New roles (4, in scope)

| Kind | Cost | Job | Verbs | Why it earns its slot |
|---|---|---|---|---|
| **Lobber** | 2 | forces movement | `ARC` — a 40-tick lobbed mortar with a ground disc (72 px) that lands after 48 ticks; `SHELL` — retreats 180 px when cut | The roster has no "leave this spot" attack that isn't a circle around a body. |
| **Snare** | 2.5 | punishes passivity | `LINE` — a 44-tick harpoon lane that *pulls* the player 160 px toward the snare (no damage on the pull itself); `REEL` — a 20-tick retract that can be cut | Adds a positional loss that is not health, so a hit feels like a cost without being a death spiral. |
| **Mirror** | 3 | punishes autopilot | `REFLECT` — a 30-tick front shield that bounces a cut back as a 1-damage ray if the cut lands inside it; `TURN` — 24-tick turn toward the last cut side | The only enemy that can hurt the player *without attacking*, and it is fully readable (shield is a solid 8 px arc). |
| **Warden** | 10 | scene boss | 4 verbs, one per 25 %: `GAUNTLET` (wall of 3 lanes), `LATTICE` (grid of safe tiles), `CHORUS` (mirror fan), `FINAL CUT` (arena-wide ring with 3 gaps) | Level 12 needs a set piece that is *not* a Landlord reskin. |

Backlog (not in scope): **Siphon** (drains edge), **Wisp** (phases through geometry).
They are listed so the kit's schema is proven to extend without a new module.

### 5.5 The fairness constitution (F1–F13)

These are testable statements, not aspirations. `src/fairness.js` implements each as a
predicate and `test/fairness.test.js` runs them over **every** attack record and over
recorded bot traces.

| # | Rule | Test |
|---|---|---|
| F1 | Every **damaging** attack has `tell ≥ 20` on-screen, `≥ 36` entering, `≥ 48` full-screen. Non-damaging stance changes (`FEINT`, `SHED`, `BRACE`, `REVERSE`, `REGARD`) are exempt but must still be drawn before they resolve. | `validateAttack` |
| F2 | A tell is drawn for its whole duration; no attack's first damaging tick precedes its tell by even 1 tick. | `attackTimeline` |
| F3 | At most **2** enemies in `tell`/`lock` within 420 px of the player at once; a third is deferred by 24 ticks. | director test over 10 seeds |
| F4 | No two enemies may begin the *same* attack within 18 ticks of each other while within 520 px. | `canAttack` + test |
| F5 | No attack may spawn off-screen; `spawn` must be inside the view padded by 120 px. | `validateSheet` |
| F6 | Damage is 1 per hit. No attack may deal ≥ 2. (Wardens deal 1 plus a 30-tick stagger.) | `validateAttack` |
| F7 | A hit may not occur within 24 ticks of the player's own hitstop end, nor during invul (`PACE.invulTicks = 132`). | uses `hurt()` order, trace test |
| F8 | Knockback never pushes the player into a live hazard: a 40 px look-ahead rejects the shove and applies it sideways instead. | `knockSafe` |
| F9 | Hazards clear on level clear; a hazard cannot outlive its owner by > 12 ticks. | director test |
| F10 | Every attack has a counterplay *listed in the record* and reachable in ≤ 12 ticks of input (`dodge`, `cut`, `parry`, `leave`). | `validateAttack` |
| F11 | A `SHATTERED` surge may not start within 30 ticks of a new level's entry. | director test |
| F12 | In a 60-second bot run at level 1–3, no hit may occur whose source was off-screen for the whole tell. Zero tolerance. | `auditTrace` |
| F13 | A kind's **first sighting** is placed in its own pocket: no other body within 400 px, it cannot attack for 60 ticks, its first tell is +24 ticks (`gentle`, `slasher.js:275`), and a level debuts **at most two** kinds. | `validateSheet` + the debut table (5.9) |

**Why this is not "easy mode".** F3/F4 throttle pile-on, not individual skill. The player
still meets 3–14 bodies at once; they just cannot be hit by two independent wind-ups in the
same 18-tick window, which is the specific thing that makes the current game feel random.

### 5.6 Spacing and the director

`takeTurn()` today: cadence 76 (easy) / 54, slots 1→2, radius 1 120. Replace with:

```js
turnBudget(state) = 1 + (level.local >= 5 ? 1 : 0) + (level.local >= 9 ? 1 : 0)   // max 3
window           = level.local <= 4 ? 96 : level.local <= 8 ? 72 : 60              // ticks
```

and a **role rotation**: the director prefers the attack whose job is currently unserved
(no lane-denial live → prefer Prism/Lobber; player grounded 60+ ticks → prefer Lobber/Well;
player airborne 120+ ticks → prefer Rift/Snare). Deterministic from seed + level, so a
replay of a level is identical. That rotation is what makes a formation feel authored
without hand-placing bodies.

### 5.7 Boss slots

| Level | Boss | HP | Phases | Escorts | Bar |
|---|---|---|---|---|---|
| 4 | Landlord | 10 | 2 (LASH/SLAM → +LENS) | 3 Fang | 5 cells |
| 8 | Landlord | 12 | 3 (adds `GAUNTLET` wall) | 2 Bastion + 2 Fang | 5 cells |
| 12 | Warden | 16 | 4 (one verb each) | 3 Crown + 4 Fang | 5 cells + phase pips |

Boss-level geometry is authored, not generated: one `cutter` + two `plinth` in the arena's
lower third, so the fight has a piece of cover that the player can also remove.

### 5.8 "Never unfair" — the failure audit

The following are the ways a fair-looking level becomes unfair, each with the guard:

| Failure | Guard |
|---|---|
| Two wind-ups overlap under the player | F3, F4 |
| A needle arrives from behind at 42 px/tick with 20-tick tell | needles travel at 9 px/tick; a 20-tick tell always leaves ≥ 180 px of travel |
| The player is knocked into a ring | F8 `knockSafe` |
| A ring spawns where the player stands | rings always spawn with `radius 0` at the body and grow at 3.45 px/tick (existing) |
| The player is stunned, then hit again | stun 0.35 s < recovery 36 ticks; a stun immune window of 90 ticks after any hit rides on `PACE.invulTicks` |
| A shield (Mirror) makes a cut hurt you with no tell | the shield is drawn 30 ticks before it becomes reflective and its arc is 8 px wide |
| The level geometry traps the cube | G1/G2 + `validateSheet` path check + no moving geometry in v1 |
| A boss attack is faster than a blink | all boss verbs ≥ 48-tick tell, and `GAUNTLET`/`LATTICE` are *safe-tile* patterns, not reaction tests |
| Difficulty spikes at a boss | the level after each boss holds the boss's budget (plateaus at L5, L9); budget never drops mid-scene |
| The scene break robs a good run | score/chain/edge/hull carry; break pays +12 breach score |

### 5.9 Teaching schedule: where each verb is allowed to appear

`slasher.js:275` already has a `gentle` flag that adds 24 ticks to a wind-up, and
`teaching.js` has 11 rehearsal scenarios (`TEACHING_SCENARIOS`) that each run in the real
simulation with `controlPractice:true`. The level system gives that machinery a *schedule*
instead of leaving the first encounter of every verb to chance.

**Debut rule.** Fang and Pulse are *pre-taught* — they are the cutting room's own bodies and
the first two teaching scenarios — so they never "debut" in a level. Every other kind does,
and the rules are:

1. a debut body is alone in its pocket (F13): no other body within 400 px;
2. it cannot attack for 60 ticks after the entry beat, and its first wind-up is +24 ticks;
3. a level debuts **at most two** kinds, in separate pockets (≥ 500 px apart);
4. a debut never shares a level with a boss;
5. the level card names the newcomer in its roster line (Part 14.1), so the player is told
   before it acts.

| Kind (verb) | Debuts | Taught by (existing rehearsal) |
|---|---|---|
| Prism (`SHOT`) | Scene 1, L2 | `prism` + `link` |
| Bastion (`SLAM`) | Scene 1, L3 | `bastion` |
| Fork (`SWIPE`) | Scene 1, L5 | `fork` |
| Rift (`BLINK`) | Scene 1, L5 (separate pocket) | `rift` |
| Well (`PULL`) | Scene 1, L7 | `well` |
| Crown (`VOLLEY`) | Scene 1, L11 | `crown` |
| Landlord (`LASH/SLAM/LENS`) | Scene 1, L4 | `monolith` |
| Lobber (`ARC`) | Scene 2, L2 | **new scenario** |
| Snare (`LINE`) | Scene 2, L5 | **new scenario** |
| Mirror (`REFLECT`) | Scene 4, L2 | **new scenario** |
| Warden (`GAUNTLET…FINAL CUT`) | Scene 1, L12 | the HUD's phase rail + practice |

L5 is the one level with two debuts, and it is deliberate: Fork and Rift are both "leave the
shape on the floor" enemies, they sit at opposite ends of the A5 stair, and meeting them
together is what that level is *for*. Everywhere else, one at a time.

Four new rehearsal scenarios join `TEACHING_SCENARIOS` (`lobber`, `snare`, `mirror`,
`warden`), each with the same three-step shape every existing one uses (watch the tell →
watch the strike → try it). The practice arena is fixed (`TUTORIAL_ARENA`,
`visual-tutorial.js:153`), so the new lessons need no new geometry.

**Practice is not a level.** `controlPractice:true` runs must bypass `levelSheet`
entirely: `practice` state pins the director to a single practice sheet and never advances
levels or settles rewards. `teaching.js:144` already creates a run with
`catalogRewards:false`; the level director must read the same flag so a lesson cannot
accidentally clear "level 1" and hand out credits. That is one guard and one test
(`test/teaching.test.js` asserts `state.level.number === 1` and `state.level.kind ===
'practice'` after a full lesson).

## Part 6 — Removing scenes from the store

### 6.1 What disappears

| Surface | File | Change |
|---|---|---|
| Slot list | `src/art/splatr-art-engine.js:10012` | `SLOTS` loses `"world"` (11 → 10) |
| Catalogue | engine `ITEMS` | 6 world items removed (`twilight, tokyo, foundry, synth, manga, void`); `ITEMS` count 73 → 67 |
| Cosmetic slots | `src/cosmetic-slots.js` | `['eyes','dash','world']` → `['eyes','dash']` |
| Store group | `src/shop-catalog.js` | `STYLE/SKINS` slots lose `'world'`; `SLOT_LABELS` loses `Arena` |
| Store copy | `src/shop-language.js` | six world entries in `entries` removed; the generic cosmetic branch already handles the rest |
| Store panels | `src/customize.js` | `worldIntro`, `'world'` demo mode, the `'WORLD PANORAMA'` option, `worldBake`, `worldActive` a11y string |
| Guide | `src/world-guide.js` | `WORLD_GUIDES` becomes `SCENES` in `src/scenes.js` (same six records, plus `landmark`, `kit`, `enemies`, `sky`) — copied, not edited in place |
| Equipment | `src/equipment.js` | `DEFAULT_EQUIPMENT` loses `world`; `normalizeEquipment` drops the slot; presets ignore it |
| Perks/readouts | `src/part-perks.js`, `src/power-readout.js`, `src/swords.js` | already slot-generic via `isCosmeticSlot`; only tests change |
| Renderer | engine ~`8717` | backdrop id comes from `state.level.scene ?? 'twilight'`, never `equipment.world` |
| Index copy | `index.html` | **zero** edits needed: `grep -c world index.html` is `0`. The scene-tour `aria-label`s are generated in `customize.js:259`, so they die with the store panel |

### 6.2 Migration (`src/scene-migration.js`)

```js
const SCENE_ITEMS = { twilight:0, tokyo:450, foundry:300, synth:550, manga:700, void:1000 };

export function migrateScenes({ equipment, owned, wallet, receipt = true }) {
  const refund = owned.reduce((sum,id) => sum + (SCENE_ITEMS[id] ?? 0), 0);
  const nextOwned = owned.filter(id => !(id in SCENE_ITEMS));
  const eq = { ...equipment };
  delete eq.world;                            // normalizeEquipment no longer knows the slot
  return { equipment: eq, owned: nextOwned, wallet: wallet + refund,
           refund, receipt: receipt && refund > 0 ? { kind:'scene-refund', amount: refund } : null };
}
```

* **Full refund, once.** `shop-wallet.js` writes a `refunds` ledger key so a second load
  cannot pay twice (the same idempotence shape as `settle` on `'over'`).
* A free `twilight` (price 0) refunds nothing and simply disappears from `owned`.
* The Garage shows one receipt on the first open after migration:
  `SCENE PASSES CLOSED / +2 000 CREDITS / Worlds are now earned, not bought.` — the amount
  is that player's own refund (2 000 in the worked example below), never a fixed number
* Legacy `quests` saves already migrate once (`shop-wallet.js`); this migration runs
  *after* that read, on the normalized shape.
* Presets that referenced a world are rewritten in place (slot deleted), and a preset
  that consisted only of a world becomes `{}` rather than being dropped.

**Worked example.** A player who bought `tokyo` (450), `synth` (550) and `void` (1 000)
after starting on the free `twilight`:
`owned: ['tokyo','synth','void', …parts]` → refund `2 000`, `owned` loses three ids,
`equipped.world` is deleted, wallet `+2 000`, one receipt reading
`SCENE PASSES CLOSED / +2 000 CREDITS`. A player who only ever used `twilight` sees no
receipt at all, because nothing was taken from them.

### 6.3 The wallet and the refund ledger

`src/shop-wallet.js` is the only writer of credits, and the migration must go through it,
not around it. Two invariants:

1. **Refund is one-way and idempotent.** A `sceneRefund` record is written *before* the
   wallet is credited (write-ahead), containing `{version, ids:[...], amount}`. On every
   load, if the record exists and the wallet's `refundSeen` does not match it, the credit is
   applied once and `refundSeen` is set. A crash between the two leaves an unapplied
   refund that the next load applies — never a double credit.
2. **Refunds do not count as earnings.** `roundReward`/`killLedger` never see them, so the
   debrief's "this run earned N" stays honest, and `settle`'s once-per-run guard is
   unaffected.

Edge cases the implementation test must cover:

| Case | Expected |
|---|---|
| Owned `twilight` (price 0) | removed from `owned`, refund 0, no receipt |
| Owned `tokyo` only (450) | refund 450, one receipt, `owned` loses exactly that id |
| Owned all six | refund 3 000 CR (450 + 300 + 550 + 700 + 1 000; `twilight` is free) | one receipt for 3 000 |
| Owned id that is not in `SCENE_ITEMS` | untouched (silently dropped by the existing ITEMS filter, as today for any retired id) |
| `owned` contains duplicates | refund once per distinct id |
| Equipment preset with `world` only | preset becomes `{}`, not deleted |
| Legacy `quests` save (pre-wallet) | wallet migration runs first, then the refund; order is asserted |
| Save written by a *newer* build (has `sceneRefund`) then opened by an older build | older build ignores the unknown key; nothing double-pays |

### 6.4 What replaces the purchase

A **SCENE GALLERY** in the menu (new, cosmetic-only):

* Six cards, each showing the scene's landmark (`drawWorldIdentity`, engine `10241`),
  district name, its signature kit, and the level it debuts at.
* Locked cards show the truth: `UNLOCKED BY PLAY · SCENE 3, LEVEL 12`.
* One action per card: **STUDY** (a 4-second still/looping backdrop preview, no combat) —
  the current `'world'` demo mode reused, minus pricing and equipping.
* No currency, no ownership, no persistence beyond `seen`.

This preserves the 6 world paintings the art pass built, gives the store a beautiful
showcase, and stops advertising a 1 000-credit product that changes nothing mechanical.

### 6.5 Tests to rewrite or retire (world cosmetics)

| Test | Today | Change |
|---|---|---|
| `test/cosmetic-isolation.test.js` | `slots=['eyes','dash','world']`; legacy `world:'manga'` migration; live-sim runs three style combos that all carry `world` | `['eyes','dash']`; the migration case becomes "a legacy `world` key is *dropped* and no perk/rules/sword profile changes"; the live-sim combos drop `world` and **the simulation baseline must not move** (a world was never a mechanic — if the baseline moves, the slot was leaking) |
| `test/art-direction.test.js` | `ITEMS` 73, world 6, `HYBRIDS` 17; the card-art loop at line 12 iterates `['head','eyes','body','core','tail','slash','world']` | 67; that loop loses `'world'` (or iterates `SLOTS`); the six-world assertion becomes a six-`SCENES` assertion |
| `test/catalog-complete.test.js` | slot counts `[9,7,10,7,7,7,8,4,4,4,6]`; line 76 iterates `['eyes','slash','world']`; line 56 draws every `world` item | 10 slots `[9,7,10,7,7,7,8,4,4,4]`, sum 67; the cosmetic-isolation loop drops `'world'`; the backdrop loop iterates `SCENES` |
| `test/world-redesign.test.js` | iterates `ITEMS.filter(slot==='world')` | iterates `Object.keys(SCENES)` |
| `test/five-pass-visual.test.js` | `WORLD_GUIDES` six identities | `SCENES` six identities + gallery still/frozen checks |
| `test/live-object-overhaul.test.js` | 6 weathers keyed by world id | 6 weathers keyed by scene; unchanged count |
| `test/enemy-redesign.test.js` | 8 silhouettes (`kinds` array at line 5), `TYPES` hp, per-kind wind-up art differs | 12 kinds, plus per-attack tell assertions (Part 5); the four new kinds need silhouettes in the same `image()` harness at 14/30/48 px |
| `test/enemy-zones.test.js` | pins sourceId/attackId/interrupt/budget | extended to `ATTACKS` records and F3/F4 |

---

## Part 7 — Economy and progression

### 7.1 What a level pays

| Source | Amount | Where |
|---|---|---|
| Kills | ledger rows, 2 CR per kill (`kill-rewards.js`) | unchanged |
| Goal | 2 CR + 2 strain (`GOAL_REWARD`) | unchanged, now once per level |
| Level clear | +2 CR flat (new `LEVEL_REWARD.credits`) | `level-director.js` |
| Chapter clear | post card | levels 4, 8, 12 |
| Scene break | +12 breach score, +1 hull (cap), +10 CR | break ritual |

So a scene pays roughly **300–340 CR**: 12 levels × ~6 kills × 2 CR, plus 12 goals × 2 CR,
plus 12 clears × 2 CR, plus the break's 10. The shop's meaningful items are 150–600 CR, so
one scene buys one item and change — the same cadence the README's "a run earns a part"
promises, now with a visible 12-level beat. (The current game pays a similar total but
delivers it in an undifferentiated drip; the plan changes the *shape*, not the rate.)
Kills are the only unbounded term, so a skilled player still out-earns the table, and
`roundReward`'s existing caps (`round-rewards.js:9-11`: cuts 10 000, score 150, sectors
`min(60,(band-1)*5)`) bound the session without a new ceiling — but note the sectors term
reads `state.band`, which the level director must keep equal to the level number or the
end-of-run bonus silently stops growing.

### 7.2 What changes for the fracture economy

`fracturePct` (career) still exists but is now a **statistic**: `BEST STRAIN`, shown on
the result page beside `BEST LEVEL`. It no longer gates the break, so a saved 100 % cannot
cause a scene change, and `FRACTURE_KEY` is only read for display. `FRACTURE_PER_DIMENSION_BREAK`
(6) becomes `BREACH_PER_SCENE = 12` (a count, not a percentage) and is derived from levels
cleared rather than accumulated — one fewer number to drift.

### 7.3 Result page

`Best wave` → `BEST LEVEL 27` plus `SCENE IV · LEVEL 03`. `bestWave` is migrated to
`bestLevel` on first read (`main.js:166`); both keys are written for one release so a
downgrade does not lose the record.

---

## Part 8 — Accessibility, performance, and build guard

* **Reduced motion.** The break's wipe becomes a cross-dissolve; obstacle `anchor`
  pulsing becomes a static ring; the intent band's fill animation becomes a stepped
  3-state fill. All existing `motion()` gates are reused.
* **Colour.** Hazard reds stay in the reserved lethal band (`LAW.lethal`); scene palettes
  never borrow it (the six scene palettes are already constrained, engine `10249`).
  Mirror's reflect ray is drawn in the *player* cut colour with a white core, not in
  hazard red, so "red = hurts" survives.
* **Screen readers.** Level changes announce `Scene X, level Y of 12` with
  `role=status`, not an `aria-live` torrent; the pip row stays `aria-hidden` and the
  label is a single sentence (same pattern as `wave-ui.js:179`).
* **Performance.** Obstacle art is drawn into the existing backdrop bake
  (`createBackdrop`, engine `6286`, 24 entries / 2 M px) keyed by `scene:level`, because
  geometry is static per level. Budget: ≤ 6 new baked entries per level, evicted with the
  existing LRU. Enemy art adds one band per wind-up (≤ 14 bodies), which is cheaper than
  the current per-kind dashed tells it replaces.
* **Bundle.** No new asset files. All scene and obstacle art is procedural. `dist` stays
  one `index.html` with exactly 4 woff2 subsets (`scripts/check-bundle.mjs`); the only
  size risk is the attack table, which is ~6 KB of literals and replaces per-kind
  drawing branches.

---

## Part 9 — Implementation chunks

Each chunk is independently shippable and leaves the game playable and green.

| # | Chunk | Files | Exit test |
|---|---|---|---|
| 1 | **Cadence**: level functions, 12 pips, level-clear rewards, break flag, HUD labels. No new enemies or geometry. | `level-plan.js` (new), `continuous-sectors.js`, `wave-ui.js`, `flow.js` | 12 pips light in order; level 12 clear emits `sceneBreak`; scene changes to `tokyo` |
| 2 | **Store removal + refund**: slot deletion, catalogue, copy, migration, gallery, tests. | Part 6 list | full `npm test` green; migration refunds exactly once; no `world` in `SLOTS`/`ITEMS` |
| 3 | **Geometry kit**: plinth/column/roof/spring/anchor/cutter, `level.solids` plumbing, OBB support for `ramp`, `validateSheet` path check. | `level-geometry.js` (new), `physics.js`, `run.js`, `level-plan.js` | a bot can bank off a plinth and use a spring; no soft-lock in 20 seeds × 12 levels |
| 4 | **Enemy kit v1**: attack records for the 8 existing kinds, verb bands, recovery states, budget/rotation, F1–F6. | `enemy-kit.js` (new), `slasher.js`, `fairness.js` (new), `art` | `validateAttack` green ×N; F3/F4 hold over 10 seeds; zero regressions in `enemy-zones` |
| 5 | **New roles + bosses**: Lobber, Snare, Mirror, Warden; boss slots 4/8/12. | `enemy-kit.js`, `slasher.js`, `art`, `level-plan.js` | 12 silhouettes distinct; warden's 4 phases reachable; bots can kill each boss |
| 6 | **Dimension Break**: strain/breach split, ritual state machine, scene travel, arrival, reduced-motion, skip. | `fracture.js`, `level-director.js` (new), `main.js`, `art` | ritual 240 ticks; scene swaps mid-run; score/hull/edge carry; skip path pays identically |
| 7 | **Balance + QA**: budgets, strain relief, post cadence, bot sweeps, docs. | `level-plan.js`, `flow.js`, `post.js`, `scripts/` | Part 11 acceptance table |

Rollback: chunks 1–2 are independent of 3–6; reverting 6 restores the 5-wave cycle while
leaving the store clean. No save-schema version bump is needed until chunk 6 (which adds
`bestLevel`, `refunds`, `level`), and chunk 6 must write both keys for one release.

---

## Part 10 — Tests

### 10.1 New test files

| File | Pins |
|---|---|
| `test/level-plan.test.js` | cadence math (scene/local/chapter/tier for 1…150), budget monotonicity, frozen sheets, `sceneFor(13)==='tokyo'`, `levelLocal(12)===12` |
| `test/level-director.test.js` | entry→fight→clear→next; boss levels; break at 12; hazards cleared; hunting timers; no double-settle |
| `test/level-geometry.test.js` | kit rects respect G1/G2/G3; spring kick = 1.35× trampoline; anchor speed cap; cutter removed only by a cut; path check over 20 seeds |
| `test/enemy-kit.test.js` | every attack passes `validateAttack`; F1/F2/F5/F6/F10; `TYPES` hp unchanged for kept kinds |
| `test/fairness.test.js` | F3, F4, F7–F9, F11, F12 over 10 seeds × 3 levels with the deterministic bot |
| `test/dimension-break.test.js` | 240-tick ritual, both B2 paths, carry-over invariants, `#panel` guard, reduced motion |
| `test/scene-migration.test.js` | refund once, wrong/negative/unknown ids, presets, `bestWave`→`bestLevel`, legacy `quests` read order |
| `test/scene-gallery.test.js` | six cards, locked copy, no purchase path, no wallet write |

### 10.2 Migrations in existing tests

| File | Change |
|---|---|
| `test/continuous-sectors.test.js` | 30-tick rest expectations → set-piece cadence; wave numbers still 1,2,3… (levels) |
| `test/waves.test.js` | legacy finite director frozen; explicitly `skip` if `waves.js` is later deleted |
| `test/breakthrough.test.js` | wave-5 breach → level-12 break; `skipBreach` → `skipBreak` |
| `test/dimension-field.test.js` | `cycle` now scene index; `wave.number=5` fixture → `12` |
| `test/chunk1/4/6b.test.js` | `state.wave.number = 5` fixtures → `levelLocal` fixtures, unchanged assertions |
| `test/platform-magnet.test.js` | rest-platform assertion still valid (B2 REST path) |
| `test/enemy-*.test.js` | Part 6.5 + Part 5 tables |
| `test/verification.test.js` | `test_no_spawner_drought_past_sector_32` uses `bandAt`; must be reconciled with a finite 12-level scene (assert instead that level 12 ≠ empty and that the *next* scene carries the stream) |

### 10.3 Browser QA scripts (`scripts/`, puppeteer-core + happy-dom)

* `scripts/level-cadence-browser-qa.mjs` — walk levels 1→13 by bot, assert pips, HUD copy,
  break ritual, post receipt, no page errors, at 1280×720 / 390×844 / 844×390.
* `scripts/scene-break-capture.mjs` — capture the 5 ritual frames (seam, choice, travel,
  arrival) at two motion settings for the docs gallery.
* `scripts/fairness-trace.mjs` — runs 30 seeded levels with the bot and dumps
  `combatTrace` → `auditTrace`. The repo's established pattern for this is a baseline JSON
  in `test/support/` (there are already seven: `combat-source-simulation-baseline.json`,
  `armor-shell-source-baseline.json`, `source-boundary-baseline.json`, …), so the trace
  baseline becomes `test/support/fairness-trace-baseline.json` and a tell change that moves
  a hit tick fails loudly rather than silently.
* `scripts/store-migration-browser-qa.mjs` — seeded legacy save with all six worlds owned →
  refund receipt, wallet delta, no `world` slot, reload persistence.

---

## Part 11 — Acceptance

### 11.1 Measured gates (not estimates)

| Gate | Target | Instrument |
|---|---|---|
| Level length | median 18–32 s, p90 ≤ 45 s | bot, 20 seeds |
| Scene length | 5:30–7:00 | bot |
| Unfair hits (F12) | **0** in 30 seeded scenes | `auditTrace` |
| Same-attack collisions (F4) | 0 | director trace |
| Three simultaneous wind-ups (F3) | 0 | director trace |
| Soft-locks | 0 over 20 seeds × 12 levels | geometry path bot |
| Store | `world` absent from every slot item; refund exact once | unit + browser |
| Bundle | dist = 1 `index.html`, 4 woff2, no raster | `check-bundle.mjs` |
| Suite | all existing tests migrated; 0 skipped except the frozen `waves.js` contract; 188 files still run | `node --test` |

### 11.2 Backlog (explicitly not in this plan)

Moving geometry (pistons, elevators), Siphon/Wisp, co-op, daily circuits, boss-rush mode,
scene-specific music themes beyond the existing procedural bass, and a level editor.
The kit schema supports them; the fairness work does not, yet.

---

## Part 12 — Failure, accessibility and edge cases the plan must answer

A level system fails in boring places. These are the ones this plan has an answer for;
each becomes an item in chunk 7's checklist.

### 12.1 Player-facing failures

| Situation | Behaviour | Copy |
|---|---|---|
| Died on level 1 | Continue is offered at the scene start (level 1) — no score banked | `SCENE II · START` |
| Died on a boss | Continue at the chapter start (1/5/9), boss markers kept | `SCENE II · LEVEL 05` |
| Quit mid-level | The run ends normally; the boundary is the last *cleared* level | `BEST LEVEL 07` |
| Paused during the break ritual | Ritual freezes; input stays locked; panel wins | — |
| App backgrounded during the ritual | Ritual resumes on the next visible tick from beat B1 | — |
| A save from before this plan | `bestWave` → `bestLevel`, `fracturePct` kept as a career stat, `equipment.world` dropped, `owned` worlds refunded | one receipt (Part 6.3) |
| A save from a *newer* build | Unknown keys ignored; no schema throw | — |
| Reduced motion | Ritual keeps its timings, loses travel/wipe; obstacle chevrons static | — |
| Colour-blind mode | Intent bands use shape (3 gates) plus text, not colour | — |
| Sound off | Every tell has a visual equivalent; no attack is audio-only | — |
| Very small screen (390 × 680) | 12 pips collapse to 3 chapter pips + a `09/12` numeral; boss rail shrinks to 5 cells | — |

### 12.2 What the plan deliberately does *not* promise

* **Balance certainty.** The budget table is a designed starting point, not a measured
  optimum. `scripts/fairness-trace.mjs` and the bot sweeps exist so the numbers can be
  corrected by evidence; the plan's own acceptance gates are about *fairness invariants*
  (F1–F13), not about a specific death rate.
* **Retention.** Nothing here claims a retention effect. It claims: a scene has a shape,
  a break has a meaning, a store no longer sells a lie, and a hit has a reason.
* **Art approval.** All art is procedural and reviewed by the same gates as today; the
  scene gallery reuses existing painters, so the only genuinely new art is 4 enemy
  silhouettes and 7 obstacle pieces.

### 12.3 Telemetry and privacy

No new analytics. The existing `combatTrace` (opt-in, `combat-trace.js`) gains the
`attackId` field needed for F12; it remains a local debug capture and is never uploaded.
Poki's `gameplayStart`/`gameplayStop` pairing already exists and must treat the break
ritual as one continuous gameplay block (no stop/start mid-ritual).

## Part 13 — Obstacles: art, physics and the collision contract

### 13.1 What the code already supports (and what it does not)

| Capability | State | Evidence |
|---|---|---|
| Static rects from level data | **works** | `physics.js:98` `const geometry = level.pad ? [level.pad] : level.solids || []` |
| No rail double-bounce | **works** | `restitution: 0` on every generated body, with the long comment at `physics.js:105` |
| Swept guard at speed | **works** | `catchCrossing(world, startX, startY, incoming)` at `physics.js:373`; `sweptHit` per rect |
| Contact pose / sound | **works** | `noteContact` → `world.contact`; run.js reads `struck.surface` |
| Static body from the director | **missing** | the director never passes `level.solids`; `run.js:427` always uses `PAD` |
| Add/remove mid-run | **missing** | only `waves.js` platform path removes bodies (`removePlatform`, `waves.js:82`) |
| Rotated rects (ramps) | **missing** | `catchCrossing`/`sweptHit` assume axis-aligned |
| Enemies vs geometry | **by design none** | enemies are sensor bodies (cat 2 / mask 1) |

So chunk 3 is smaller than it looks: it is *plumbing*, one OBB extension, and one
lifecycle function. Concretely:

```js
// src/physics.js (new exports)
export function addSolid(world, rect)   // pushes a Matter body + world.geometry entry
export function removeSolid(world, rect)
export function sweptHitObb(ax, ay, dx, dy, rect, inset)  // used when rect.angle ≠ 0
```

`addSolid` must reuse the exact `Bodies.rectangle` options from `physics.js:99`
(`isStatic`, `friction 0.48`, `restitution 0`, plus `angle` when present) so a plinth
behaves like a rail cushion and never like a trampoline.

### 13.2 Geometry lifecycle

```
enter(level)      → addSolid × obstacles
level clear       → removeSolid × obstacles  (the arena is bare for the break ritual)
Dimension Break   → nothing added; the scene swap replaces the level's sheet
retry/continue    → removeSolid all, then enter(boundary level)
dispose           → removeSolid all
```

Rules:
* Geometry is **rebuilt per level**, never accumulated. A test asserts
  `world.geometry.length === sheet.obstacles.length` after every level entry.
* No obstacle may overlap the spawn pad (`PAD`), the arena rails (±180 band, G3), or
  another obstacle (minimum 76 px gap, G1).
* A `cutter` is removed by a cut the same way a body is: it enters the existing cut path
  and emits `struck` with `surface:'cutter'`, so the art and the sound already exist.
* The director must **never** remove a solid while the cube overlaps it. The
  `catchCrossing` guard resolves overlap on the *next* substep, but a solid deleted under
  the cube leaves the cube inside nothing, which is safe; a solid *added* under the cube
  is not. `enter()` places geometry before the entry unlock and while velocity is zero.

### 13.3 Art (procedural, no assets)

The six scene palettes already exist (`drawWorldIdentity`, engine `10249`). Obstacles reuse
the same band/palette rules so a plinth in Tokyo and a plinth in Foundry are the same
*shape* and different *material*:

| Tag | Silhouette | Material rule |
|---|---|---|
| plinth | flat slab, 6 px rim, 2 px shadow | scene `edge` hue, 18 % darker in the underside third |
| column | tall slab, vertical seam every 96 px | scene `mass` fill, `edge` rim |
| roof | slab + two hanging tie-rods | `light` rim only on the underside (so it reads as a ceiling) |
| ramp | slab, 15–30°, one hatched face | hatch lines at 14 px, never in hazard red |
| spring | 24 px pad, three chevrons | `light` chevrons that compress on contact |
| anchor | 64 px ring + heading tick | `light` ring; the tick turns toward travel |
| cutter | slab with a fault line | the fault line is the *cuttable* mark, drawn in the cuttable gold (`LAW.cut`) |

Nothing in the obstacle vocabulary may use `LAW.lethal` (the reserved hazard red), and the
`cutter`'s gold must not be mistaken for an enemy plate — plates are `metal`, cutters are
`cut`. A pixel test compares the two hue families.

### 13.4 Geometry + enemies: the one interaction that matters

Enemies ignore geometry (sensor bodies). That is deliberate — a shooter behind a plinth
would be either invulnerable or a cheat. The consequence is a hard design rule:

**G4.** Geometry may **delay** a route, never **gate** a target. Every enemy must be
reachable within 2 launches from the spawn pad *without* using a spring or an anchor, and
`validateSheet` proves it with the flight-envelope integrator (a cheap 60-step ballistic
sim at `maxSpeed`). Springs and anchors exist to *shorten* a route, and their payoff is
speed, not access.

That single rule is why the kits in 3.3 always pair a `roof`/`column` with a `spring` and
never with a sealed pocket. It also means a player who never learns the parkour kit can
still finish every level — the kit is a skill ceiling, not a skill gate.

## Part 14 — Communications: what the player is told, and when

A level system that is not explained is a wave counter with extra steps. The plan spends
this section on the *words*, because the existing HUD is already copy-disciplined
(`hud-copy.js`: one bar, one word; `wave-ui.js` announcements only when a brief exists).

### 14.1 The level card (entry beat, ≤ 45 ticks)

```
     SCENE II · RAIN DISTRICT
     LEVEL 05 / 12            ◂ CROSSFIRE ▸
     2 PRISM · 1 BASTION · 3 FANG
```

* Line 1 is the scene (fixed for 12 levels, so it fades to 0.45 opacity after level 2).
* Line 2 is the countdown.
* Line 3 is the archetype name, which also names the geometry ("CROSSFIRE" ⇒ columns).
* Line 4 is the threat roster, using the same vocabulary as the current brief
  (`encounterBrief.threat`).
* Boss levels replace line 3–4 with the boss name and its three verbs.
* The card never covers the play field (top 22 %, left gutter on portrait).

### 14.2 The clear receipt (one line, 4 items)

```
CLEAR  ·  18s  ·  8 CUTS  ·  +14 CR  ·  +2 BREACH
```

and on a chapter clear, the post card name replaces `+2 BREACH`.
No adjectives, no "great job". The existing `post` receipt (`POST.showTicks 480`) already
has this shape; the plan only changes its denominator from "sector" to "chapter".

### 14.3 The break card (B4)

```
     SCENE III · THE EMBER WORKS
     INSIDE THE FURNACE
     Heat is scenery. Furnaces do not burn.
```

The third line is the scene's *one rule*, taken from `SCENES[id].rule`. It is the only
place a scene is explained in flavour terms, and it is always a negation of a mechanic the
player might fear (lava, weather, gravity). This preserves the existing honesty rule from
`shop-language.js`: never advertise a modifier that is not real.

### 14.4 What is deleted from the copy surface

| Copy | Where | Why it goes |
|---|---|---|
| "Dimension N · Wave M of 5" | `wave-ui.js:179` aria label | replaced by the scene/level sentence |
| "NEXT BOSS EVENT" / "BOSS CHARGE" | `index.html:135,157` | the fracture meter is now strain, not a boss clock; label becomes `STRAIN` with the strain tiers |
| "Shatter the dimension" | `wave-ui.js` breach line | becomes `CUT THROUGH` / `OPEN THE BREAK` |
| The world-item perks ("8 % more kill score at speed 18+") | `shop-language.js` | deleted with the slot (Part 6) |
| `WORLD PANORAMA` demo option | `customize.js` | moves to the scene gallery as `STUDY` |

### 14.5 Screen-reader and status text

* Level entry: `role="status"`, one sentence: `Scene 2, Rain District. Level 5 of 12.
  Crossfire. Two Prisms, one Bastion, three Fangs.` (The existing announcement element is
  reused; `wave-ui.js` already builds it conditionally on a brief.)
* Clear: one sentence with the four receipt items.
* Break: at B1 `A seam is opening.`; at B2 `Launch through the seam, or rest and travel
  without the bonus.`; at B4 `Scene 3, The Ember Works.`
* No live region ever updates per-tick. The pip row stays `aria-hidden` and is described
  by the entry sentence.

---

## Part 15 — Open decisions for the user

1. **Refund policy.** Full refund (this plan), 50 %, or a cosmetic "scene token"? Full is
   the honest default; it costs ≤ 3 000 CR per long-time player.
2. **Scene length.** 12 levels (this plan) or 10? Twelve matches "every 12 levels" and
   gives three clean chapters of four; ten would give 2.5 chapters.
3. **Levels 4/8 boss or mini-boss.** This plan keeps the Landlord twice; the alternative
   is one Landlord + one "elite pair" to save boss art.
4. **Density.** This plan halves bodies per fight. If the game feels empty in playtest,
   the lever is `budget × 1.25` at levels 9–11, not a return to 30.
5. **Warden art.** Four phases need four silhouettes (procedural). If that is too much
   art, one silhouette with four plate phases is acceptable and testable.

---

## Part 16 — What "done" looks like (definition of done per chunk)

The acceptance table in Part 11 is the *outcome*. This is the *process* gate for each of
the seven chunks, so nobody has to guess whether a chunk is finished.

| Chunk | Done when |
|---|---|
| 1 | `npm test` green; a bot walks levels 1→13 in one run and the HUD prints `SCENE 02 · LEVEL 01` on 13; `sceneBreak` fires once; no `world` references added |
| 2 | `ITEMS.length === 67`, `SLOTS.length === 10`, no `world` string in `src/` outside comments; migration test + browser QA pass; gallery renders six stills; bundle guard passes |
| 3 | every kit piece has a unit test; 20 seeds × 12 levels with no soft-lock and no obstacle outside G1/G2/G3; `world.geometry.length` equals the sheet's obstacles after every entry; ramp OBB passes `catchCrossing` at 42 px/tick |
| 4 | `validateAttack` on all 8 kept kinds; F1–F6 + F13 green; `enemy-zones.test.js` migrated (not deleted); the four "shit" diagnoses in 5.1 each have a test that would fail on the old build |
| 5 | 12 distinct silhouettes; four new lesson scenarios pass in the real sim; each boss killable by the bot in ≤ 3 attempts; warden phases each reachable |
| 6 | ritual at 240 ticks with both B2 paths; score/hull/edge/chain carried; reduced motion path; `#panel` guard; `gameplayStart/Stop` pairing; mid-ritual quit is safe |
| 7 | Part 11 gates measured and recorded in this file's successor (`docs/level-system-as-built.md`), with before/after numbers, the way `docs/mastery-plan.md` records its three chunks |

**Docs deliverable.** When implementation lands, this plan is not edited into a status
report. A second document, `docs/level-system-as-built.md`, records what was actually built,
which numbers moved, and which of the five open questions in Part 15 were answered how —
the same split the repo already uses between `docs/mastery.md` (design) and
`docs/mastery-plan.md` (execution + measured results).

**One thing that must not regress.** `test/verification.test.js`'s
`test_no_spawner_drought_past_sector_32` exists because an earlier build let the player fly
past the last row of cells and left the field permanently empty. The level system makes the
field *finite by design*, so that specific guarantee no longer applies as written — but its
lesson does, and chunk 7 must keep an equivalent test: **no level may ever be un-completable
and no field may ever be permanently empty.** The hunt/relocate/release timers in Part 3.7
are that test's subject.

---

## Appendix A — Constant tables

```
LEVELS_PER_SCENE        12        SCENE_ORDER        twilight,tokyo,foundry,manga,synth,void
BUDGETS[1..12]          7,10,10,12,12,14,15,17,17,18,22,34
BOSS_LEVELS             [4,8,12]  POST_LEVELS        [4,8,12]
STRAIN_PER_KILL         0.4       STRAIN_PER_LEVEL_CLEAR   2.5
STRAIN_SURGE_TICKS      90        STRAIN_SURGE_RESET       40
BREACH_PER_LEVEL_CLEAR  1         BREACH_MAX               12
BREAK_TICKS             240       BREAK_SKIP_TICKS         40
LEVEL_REWARD            {credits:2}
SCENE_BREAK_REWARD      {credits:10, hull:1, score:12}
THREAT                  fang1 pulse1.5 prism2 fork2.5 bastion3 rift3 well3.5
                        lobber2 snare2.5 mirror3 crown6 landlord8 warden10
KIT_MIN_WIDTH           48        KIT_MIN_GAP              76
KIT_EDGE_BAND           180       KIT_HOP                  320       // mountable step
KIT_MAX_STACK_HOPS      3         KIT_FULL_RISE            640       // floor trampoline
SPRING_KICK             1.35×trampolineVy()     ANCHOR_MIN_SPEED 24
ANCHOR_GAIN             +6        ANCHOR_COOLDOWN          90
TURN_WINDOW             96/72/60  TURN_BUDGET_MAX          3
WINDUP_MIN              20 (on-screen) / 36 (entering) / 48 (full-screen)
MIRROR_SHIELD_TELL      30        MIRROR_RAY_DAMAGE        1
HUNT_TICKS              900       RELOCATE_TICKS           1200      RELEASE_TICKS 1800
PILE_ON_RADIUS          420       MAX_SIMULTANEOUS_TELLS   2
SAME_ATTACK_GAP         18        SAME_ATTACK_RADIUS       520
DEBUT_POCKET            400       DEBUT_GRACE_TICKS        60
LEVEL_SECONDS           18–32     LEVEL_CEILING_SECONDS    45
BOSS_SECONDS            35–55     BOSS_CEILING_SECONDS     70
KICK_PER_LEVEL          1.6       BOSS_PLATEAU             [5,9]
BREAK_BEATS             [1,59,60,80,40]   // B0..B4, sums to 240
```

## Appendix B — `levelSheet` schema

```js
{
  number, scene, local, chapter, tier, kind: 'fight'|'boss'|'break',
  archetype: 'A1'..'A6',
  budget, cost,                         // threat ledger, cost <= budget
  enemies: [{kind, slot, x, y, delay, size, elite}],
  obstacles: [{tag, x, y, w, h, angle, meta}],
  goal: 'firstblood'|'banks'|'pace'|'overdrive'|'gold'|null,
  boss: null|{kind:'landlord'|'warden', hp, phases, escorts},
  seed,                                 // derived, frozen
}
```

`validateSheet` asserts: budget, G1–G3, ≥ 2 lanes, path from spawn to farthest cell,
enemies inside the arena minus 200 px, no obstacle occluding a spawn's telegraph lane
(a 240 px corridor from body to player), and that every `cutter` is reachable from the
spawn pad.

## Appendix C — Attack reference sheet (abridged)

Tell / Lock / Active / Recover are ticks. **F1's minimums apply to damaging attacks only**;
the five rows with `Damage 0` (`FEINT`, `SHED`, `BRACE`, `REVERSE`, `REGARD`) are stance
changes, and their short tells are deliberate — they must be *fast* so they read as
reactions, and they cannot hurt the player.

| Attack | Owner | Tell/Lock/Active/Recover | Geometry | Damage | Counter |
|---|---|---|---|---|---|
| RUSH | fang | 66/0/24/40 | lane seg + body | 1 | leave lane / cut wind-up |
| FEINT | fang | 12/0/0/18 | none | 0 | ignore; it re-aims |
| RING | pulse | 76/6/87/28 | annulus 3.45/t | 1 | cross only while it passes |
| DRUM | pulse | 76/6/66/30 | 3 rings, 2 axes safe | 1 | stand on an axis |
| SHOT | prism | 76/4/8/26 | 840 × 18 beam | 1 | cut the beam |
| REFOCUS | prism | 20/0/0/12 | none | 0 | move after the swap |
| SWIPE | fork | 78/8/14/34 | cross 252 × 50 | 1 | leave the cross |
| SHED | fork | 0/0/0/20 | split children | 0 | cut during lock |
| SLAM | bastion | 84/8/14/36 | wedge 136/69 | 1 | step out / cut wind-up |
| BRACE | bastion | 30/0/0/0 | front absorb | 0 | cut from behind |
| BLINK | rift | 90/0/14/40 | circle 88 | 1 | leave the marker |
| ECHO | rift | 36/0/14/30 | circle 44 at last point | 1 | leave the old marker |
| PULL | well | 90/8/40/32 | 112 px radial | 1 | cut the rim / fly out |
| REVERSE | well | 20/0/20/26 | outward 160 px | 0 | brace, no damage |
| VOLLEY | crown | 84/6/20/44 | 10 rays, 230 px | 1 | break a plate / hide behind a plinth |
| REGARD | crown | 0/0/0/0 | plate regrow | 0 | keep cutting |
| ARC | lobber | 40/0/1/48 | disc 72 at landing | 1 | move 80 px |
| LINE | snare | 44/0/10/30 | 640 × 16 lane | 0 (+160 px pull) | cut the tether |
| REFLECT | mirror | 30/0/24/30 | 8 px front arc | 1 (reflected cut) | do not cut the shield |
| GAUNTLET | warden | 60/10/24/40 | 3 gaps of 120 | 1 | use a gap |
| LATTICE | warden | 72/8/20/44 | 4×3 safe tiles | 1 | stand on a lit tile |
| CHORUS | warden | 66/6/18/36 | 6-ray fan | 1 | stand between rays |
| FINAL CUT | warden | 96/12/30/60 | arena ring, 3 gaps | 1 (+stagger) | reach a gap |
