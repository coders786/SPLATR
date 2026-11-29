# CHUNK 13 — the plan for everything chunk 12 did not do

Written after measuring the current build, not from memory. Every number
below is a read of the shipped code or of `dist/index.html` in headless
Chromium at this commit (`dda5834`).

## Where the game actually stands

Measured on the live build:

| thing | state | number |
|---|---|---|
| rooms | 72 authored, 6 acts × 12 | all distinct |
| level selector | reachable from the main menu | 13 canvases, 0 errors |
| threat ladder | escalates per act | 7→34, 8→39 … 12→60 |
| bodies per room | reads the sheet | 7 (L1) → 60 (L72) |
| formation ranks | broken | L6 3→7, L72 3→18 heights |
| enemy **locomotion** | **none. zero.** | `speed = 0` |
| player top speed | 42 px/tick | `movement-model.js:6` |
| telegraph length | generous | 26 of 29 attacks ≥ 24 ticks |
| shortest damaging telegraph | **20 ticks = 0.33 s** | `reverse`, `reel`, `well` |
| shop | 60+ items, 10 slots, all purchasable | 0 fresh-profile blockers |

**The single biggest gap is that enemies do not move.** There is no `chase`,
`pursue` or `seek` in the codebase — only a comment on Fang that *calls* RUSH
"pressure / chase". Enemies are static spawn points with an attack clock. That
is the mechanical root of "the enemies are slow, make them chase or be rapid
so I can dodge": a player sprinting at 42 px/tick can outrun a stationary
threat trivially, and a 66-tick telegraph has no spatial consequence because
nothing is closing.

---

## C13.1 — Enemy locomotion (the headline)

**Why first:** every other combat complaint in the request — dodging, trails,
ricochet, "strategise in real time" — is downstream of enemies having
positions that change.

**Design constraint.** The existing tests pin fair-play invariants that must
not be broken: enemies stand on decks (`deck.top-52 < y < deck.top+10`), a
135 px separation between bodies, and attack tells of ≥ 20 ticks. A chase
must live *inside* those rules.

**Shape:**
- A per-owner `locomotion` spec on the enemy kit — `{ gait, speed, range, y }`
  — where `gait` is one of `stalk`, `hover`, `orbit`, `lunge`.
- Speeds are authored as a fraction of the player's 42 px/tick, never above
  it: `fang 0.55`, `bastion 0.30`, `pincer 0.45`, `lobber 0.35`,
  `monolith 0.18`. A body slower than the player is a body you can always
  disengage from, which is the counterplay the brief asks for.
- Movement is applied in the same tick loop as the attack clock, and **stops
  during `tell` and `active`** for tells above 40 ticks — the animation is
  the contract, and an enemy that slides while winding up is unreadable.
- Enemies obey gravity-on-decks: a stalker walks the ledge it was placed on
  and steps down, never through geometry.

**Acceptance (measured, not asserted):**
1. Over a 600-tick run, ≥ 70% of enemies move ≥ 80 px from spawn.
2. No enemy exceeds 0.62 × player top speed.
3. Zero bodies off their deck across 72 rooms × 7 seeds (the existing test).
4. Zero pairs closer than 135 px at any tick.
5. A scripted dodge input survives 100% of `fang` RUSH sequences — i.e. the
   chase never closes faster than a dash can clear.

**Risk:** catching an enemy mid-`tell` is the existing counterplay. If
locomotion moves a target out of the player's swing mid-tell, `cut` counters
break. Mitigation: telegraph-frozen movement above a 40-tick tell.

## C13.2 — Attack and proximity outlines (the "hard to see" complaint)

The tells are long enough (0.33 s minimum). The problem is that they are long
*and quiet*: `projectCombatLens` already ranks hazards by priority
(`rush` 4, `tell` 3) but nothing outlines the launched attack itself.

**Shape:** a dedicated outline pass for anything that can hurt you:
- **Launched attacks** get a 2 px high-contrast rim in an accent that is not
  used by any enemy body (`#ff5470` at full alpha), sized by `geometry.reach`.
  This is the "inverted particle" finding: bright core, dark rim reads on any
  background.
- **Proximity outline**: any enemy within `reach × 1.25` of the player gains a
  pulsing rim at 2 Hz, amplitude 0.35 — a *rate* cue, not a colour change, so
  it survives colour-blindness and the scene palettes.
- **Threat direction**: a rim arc on the screen edge pointing at the nearest
  off-screen attacker, so a `reach: 900` Warden (measured) cannot hit you from
  outside the frame unannounced.

**Acceptance:** a screenshot at 1440×900 with three enemies winding up must
show three distinct outlines; measured mean luminance delta between outline
and background ≥ 4.5:1 contrast at every scene palette (the same ratio test
used in the shop work).

## C13.3 — Trails and smoke on moving enemies

Depends on C13.1 shipping (a trail needs motion). Reuses the existing
`DIMENSION_FIELD` impulse budget, which is already capped (`impulses: 8`,
`wakes: 18`) so this cannot blow the particle budget.

- `stalk`/`lunge` → 3-pip dust trail, ≤ 0.5 s life, 40% alpha.
- `hover` → a slow smoke puff on direction change only (2 per change).
- `monolith` → no trail; it is meant to feel geological.

**Acceptance:** `MAX_PARTICLES` (640) never exceeded across a 72-room sweep;
per-actor budget ≤ 6 live particles.

## C13.4 — Scene variation: backgrounds, blocks, platforms

The request says "not just bottom, use different backgrounds and slightly
changed blocks". Rooms already vary by geometry (72 distinct). What does not
vary enough is the **material vocabulary per act**.

**Shape:** a `MATERIALS` table keyed by scene — 6 entries, each with a deck
palette, an edge treatment (chamfer / bevel / fracture), and one mechanical
prop (`moving rail`, `blinking rail`, `travel floor`, `speed lines`,
`no floor`, `gravity well`). The prop already exists as a concept in the scene
blurbs in `level-plan.js`; this makes the *art* match the promise.

**Acceptance:** measured per-scene mean colour delta between acts (≥ 18 in
CIELAB), and every act's mechanics demonstrated in a scripted room.

## C13.5 — New enemy archetypes per act

Currently 13 owners / 29 attacks, all reachable from act 1's rotation. Two new
owners per act (12 total) would double the roster; that is too much for one
chunk. **Scope for this chunk: one evolved variant per act (6 total)**, reusing
an existing owner's geometry with a changed tell length and one new verb.

- Act 1 unchanged (teaches).
- Act 2 `prise`: a fork that splits on death into two half-size prisms.
- Act 3 `bellows`: a bastion whose shell travels with the floor.
- Act 4 `kite`: a lobber with a 0.55 s hang, longer than any current tell.
- Act 5 `lattice`: a well that moves its hazard with the rail period.
- Act 6 `warden`: already there; adds a second phase at 50% HP.

**Acceptance:** `validateKit` passes for all; each variant's tell ≥ 24 ticks;
each variant appears only in its act or later.

## C13.6 — Ricochet / flying / physics verbs

The cube already has `MAX_PINBALL_SPEED = 320` and bank chains
(`deeds.js:336`). What is missing is a *player-visible* ricochet payoff.

- Samurai Crest's `CUT WIDTH +20%` is the natural hook: a cut that overlaps a
  bank within 6 ticks becomes a **ricochet cut**, and the arena shows the
  reflected arc.
- Flying enemies: reuse the `hover` gait with `gravity = 0` and a bobbing
  offset; they cannot be reached from the floor, which forces a launch — the
  level kits already place ceilings for this.

## C13.7 — Dimension shatter art

`dimension-field.js` exists and simulates wakes/impulses/scars already
(capped at 18/8/14). The complaint is that it is not *legible*. Plan: promote
`strain` to a full-screen post pass with a bloom ramp, and give the break
ritual its own 1.2 s sequence rather than a colour shift.

---

## Order of work, and why

1. **C13.1 locomotion** — unblocks 2, 3 and most of the feel complaints.
2. **C13.2 outlines** — highest ratio of perceived quality to risk; pure
   render, no simulation change.
3. **C13.3 trails** — depends on 1, cheap after it.
4. **C13.7 dimension art** — pure look, no gameplay risk.
5. **C13.4 materials** — art pass, testable per scene.
6. **C13.5 variants** — the largest logic change; done last so it lands on a
   stable base.
7. **C13.6 ricochet/flying** — depends on 1 (flying) and 4 (materials).

## What this chunk will NOT do

Stated plainly so the plan is honest:

- **No ground-up rewrite of the 72 rooms.** They are distinct, tested and
  measured. Replacing them risks the one part of this game that currently
  works without a defect.
- **No superpowers per ancestor.** That is a prestige/class system and needs
  its own design pass; "according to their ancestor" is not yet a specification.
- **No new mechanics beyond the six evolved variants.** Twelve new owners with
  new verbs cannot be balanced and proven in one pass.
- **No change to the taught ladder of act 1**, the shop, or the atlas.

## How each item will be proven

The standard from chunk 12 holds: a claim without a measured number is not
done. Every item above ships with (a) a browser measurement in
`dist/index.html`, (b) a Node measurement over all 72 rooms where applicable,
and (c) a test in `test/` carrying the measured number in its failure message.

## Appendix: the 1 fps anomaly was the harness (settled)

Before starting C13.1, the open question from the end of chunk 12 was why a
live run appeared to service about one rAF per second while the menu held
62. It was investigated to a conclusion and it is **not a shipped defect**:

| test | result |
|---|---|
| native rAF probe injected into the same page (`__probe`) | 3.5 fps in run, 49–62 fps on menu |
| every canvas hidden | 9.3 fps |
| `#game` hidden | 60.7 fps |
| any one `#game` child hidden (19 ablated) | no single culprit; 0.8–40 fps, pure noise |
| ScriptDuration over 3 s | ~0 ms — no game work is slow |
| `--disable-gpu` | **run 0.7 → 44.7 fps**, menu unchanged |

Because the untouched native probe was throttled too, and hiding elements
never isolated one, the cost is rasterisation, not the game's frame chain:
with `--disable-gpu` the run reaches 45 fps and 23.5 fps under active combat,
frames differ, the HUD advances (`SCORE 001300`, `KILLS 4`), and there are
zero page errors. The default headless GPU path in this container rasterises
the 1440×900 canvas on a path far slower than its software rasteriser.

**Rule for all future browser measurements:** launch headless Chromium with
`--disable-gpu`. Measured fps without that flag says nothing about the game.
