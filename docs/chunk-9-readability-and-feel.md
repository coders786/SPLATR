# CHUNK 9 — READABILITY, FEEL, AND THE STORE

**Status:** planned, in execution
**Branch:** `arena/61896ff6-splatr`
**Judge:** game-jam judge + "would a player pay money for this" judge

---

## 0 · THE VERDICT (before any work)

I pulled the twelve-up contact sheets for all six scenes and looked at them the
way a jam judge looks at a submission: *can I tell what this game is, what I do,
and where I go, in three seconds per screen?*

**No. On every screen. And the cause is measurable, not a matter of taste.**

### 0.1 The numbers

Sampled pixels from `docs/level-screenshots/level-01-twilight-A1.png` and the
`PIECE_MATERIAL` table:

| Pair | Ratio |
| --- | --- |
| furniture `#343541` vs floor `#2c2d38` | **1.12 : 1** |
| furniture `#343541` vs backdrop `#2c2e39` | **1.11 : 1** |
| twilight mass `#2a3247` vs backdrop `#2e3039` | **1.03 : 1** |
| synth mass `#2c2140` vs backdrop `#2a2338` | **1.00 : 1** |

For reference: 1.0 is *literally the same colour*. 3.0 is a readable shape.
**Every playable surface in the game sits between 1.00 and 1.19.** The geometry
is not "subtle" — it is mathematically invisible. That is the single largest
defect in the project and it explains the user's reaction completely.

### 0.2 The specific failures, as a judge would list them

1. **THE FLOOR IS UNDER THE CUBE, NOT UNDER ITS FEET.**
   In every frame the cube's silhouette ends a full slab *above* the lit walk
   line it is supposed to stand on. It reads as clipped into the ground. This is
   the first thing the eye catches and it never stops being wrong.

2. **NO SILHOUETTE HIERARCHY.** Furniture, backdrop rails, enemy outlines and
   the HUD's 11 px tags are all within ~10 % of the same value. There is no
   "2–3 objects rule": nothing dominates, so nothing reads. The eye has no
   entry point and slides off the frame.

3. **THE BACKDROP IS LOUDER THAN THE LEVEL.** Twilight's fans, gantries and
   pipes carry more contrast than the platforms you stand on. The scenery is
   competing with — and winning against — the thing you interact with.

4. **TWELVE ROOMS, ONE PICTURE.** Across twilight the composition is
   *identical*: a horizontal slab top-left, a fan right, a small deck centre.
   Room 1 and room 12 are the same photograph with different clutter. The
   plans differ; the *views* do not. A silhouette test (blur the image, look at
   the black shapes) returns the same read for all twelve.

5. **NO TEACHING ORDER.** There is no evidence anywhere on screen that room 1
   introduces a verb, room 4 develops it, room 7 twists it. Kishōtenketsu is
   documented in the plan and absent from the pixels. Every room is
   simultaneously "a room with some stuff in it".

6. **NO FOCAL POINT, NO GOLDEN PATH.** Nothing on any screen says *go here*.
   No light pool, no depth leading-line, no landmark. A player who looked away
   for a second could not resume.

7. **CLUTTER AS DIFFICULTY.** Room 9's chute was authored as two gates three
   modules apart — a real idea — and my own solver shoved them to ±6.5 modules
   to satisfy a chain rule, deleting the room's only identity. (Reverted this
   session; documented so it does not recur.)

8. **THE HUD IS NOISE.** `L01 twilight A1`, eleven 11 px labels, and two
   different pill rows, all at the same weight as gameplay. It competes with
   the thing it is labelling.

**Blunt version, as requested:** the level design is at "first greybox" level,
dressed in final art. The art is doing work the layout never did. No amount of
material tuning fixes that — the *composition* has to be designed.

---

## 1 · WHAT THE RESEARCH SAYS (and what it changes here)

Twenty sources were consulted; the load-bearing ones and the concrete decision
each forces:

| # | Source | The finding | Decision for SPLATR |
| --- | --- | --- | --- |
| R1 | egmatic, *2D Platformer Level Design* | Four rules: teach safely first, space to the real jump arc, build rhythm, signpost without text | Rooms get an explicit teaching role; gap rules already exist in G1–G5 and stay |
| R2 | Egmatic / GDC, *4-step structure* (Kishōtenketsu, Hayashida) | Introduce → develop → twist → pay off, one mechanic per level | The 12 slots map 3 rooms per beat: 1–3 introduce, 4–6 develop, 7–9 twist, 10–12 pay off |
| R3 | egmatic, *Visual Language in Levels* | The "2–3 objects rule": pick 2–3 elements per view, make only those pop | Per-room **focal element** declared in the plan; everything else drops a tier |
| R4 | game-designers.net, *Visual Language* | Design language in **blockout**; if the blockout is unreadable, art cannot fix it | A **value-contrast gate** runs on geometry, before art (new L-gate) |
| R5 | Same | Landmarks need a **unique silhouette** visible from multiple angles | Each slot declares a `silhouette` string; the lens checks the frame reads as that shape |
| R6 | thoseus thesis, *3D platformer level design* | Composed views at **observation spots**; every player passes the spawn view | The spawn window (0.35 s of play) is the composed view — already the lens's window |
| R7 | Sandboxr, *Level Design Techniques* | Difficulty curve: gentle onboarding, readable spikes, fair recovery, celebratory plateaus | Slot intensity curve `1,1,2,2,3,3,4,4,5,5,6,7` becomes a tested property |
| R8 | Same | Escalate **one variable at a time** | Act modifiers stay single-axis; no two-axis rooms |
| R9 | hmcdgamers / genrodot, *core loops* | Micro (seconds) → meso (minutes) → macro (session). A short-term win every few minutes | Room = micro, slot-beat = meso, act = macro. A room must resolve in <25 s |
| R10 | G2A, *"one more turn"* | Short goals, visible progress, variety, unfinished business | Every room ends with a *visible* next thing (a locked shelf, a lit exit) |
| R11 | loopplay, *loop psychology* | Failure must read as *loading*, not losing | Death message names the room and the verb, not the score |
| R12 | thegaming.space, *theme-park pacing* | Contrast, not intensity. Build, peak, recovery window | Slot pairs: challenge slot followed by a breath slot |
| R13 | tandfonline, *virtual storefronts* | Shop **entanglement** — variety + urgency → decision fatigue; obscures comparison | The Garage gets one grid, one compare panel, zero timers |
| R14 | gamedeveloper.com, *store UI/UX audit* | Users forced to do **unnecessary arithmetic**; benefits must be shown, not computed | Show the delta ("+12 % focus") not the two numbers |
| R15 | webdesignerdepot, *pricing UX* | Anchoring; ≤ 4–5 options per comparison; highlight differences not similarities | Slot grids cap at 6 visible cards; comparison highlights only the difference |
| R16 | uichallenges.design, *Game UI* | Store must show balance, owned state, contents, no countdown pressure | Wallet is always visible; owned/equipped are distinct states (already are — keep) |
| R17 | dev.to, *object pooling in canvas* | Pooling: 36 000 allocs → 347; swap-remove instead of `splice` | Particle system gets a fixed typed-array pool, no per-frame allocation |
| R18 | playgama, *canvas optimisation* | Layering, offscreen caching, batching, DPR scaling | Particles draw in **one path per colour**, capped at DPR 2 |
| R19 | egmatic, *game feel/juice* | Scale feedback to importance; hit-stop 40–80 ms; shake proportional | A 5-tier feedback budget, documented, with a reduce-motion path |
| R20 | fishfolk.org, *juice* | Over-juicing hides readability; shake never on the simulated transform | Camera shake only; particles never obscure the player's read |

Two findings are worth calling out because they name this project's exact bug:

> "a beautiful environment becomes a poor obstacle course when the floor and
> wallpaper enter witness protection together" — R4/R6

> "If the blockout is not readable without art, adding art will not fix it." — R4

---

## 2 · THE PLAN

Four workstreams, in dependency order. Each has a *machine-checkable* gate, so
"did it work" is never an opinion.

### W1 · READABILITY (the reason the levels "make no sense")

**W1.1 Value contract.** Add `src/piece-value.js`: every scene declares three
tiers with a minimum separation.

```
tier   role                     target L*    use
P1     playable surface         bright       plinth/column/roof faces
P2     mid structure            mid          backdrop gantries, half the scenery
P3     ground / void            dark         floor mass, far background
```

Gate: `contrast(P1, P3) >= 4.5`, `contrast(P1, P2) >= 2.6`, `contrast(P2, P3) >= 1.8`.
Fails loudly at build time, for all six scenes.

**W1.2 The floor fix.** The walk line must pass *through the lowest 3 px of the
cube's silhouette*. Concretely: the floor's lit line is drawn at `groundY`, and
the cube's render bottom must also be `groundY`. The 1440-px and 12 000-px
guesses are dead; the datum is 0. **Gate:** a new test renders one frame at
spawn and asserts the cube's bottom pixel row sits within 3 px of the brightest
row in the floor band.

**W1.3 Silhouette-first backdrop.** Invert the current relationship: the level's
silhouette must be the *strongest* dark shape in the frame. Backdrop scenery
gets a global 0.55 multiplier and loses all edge highlights that touch the
play band.

**W1.4 Two-three rule.** Each of the twelve slots declares `focal: 'bank' |
'chute' | 'arch' | ...`. The lens asserts the focal element is the largest
well-separated mass inside the lens (a cheap area+contrast measure over the
piece list is enough for a gate).

**W1.5 The silhouette test.** Add a debug render mode `?silhouette=1` that
paints the play band as pure black on white. A contact sheet in that mode should
show twelve *distinguishable* shapes. Manual gate, but the evidence is a PNG
and it is the single most honest test of "is this level design".

### W2 · ENGAGEMENT (the reason it is "not fun")

**W2.1 Teaching order.** `SLOT_BEATS` in `room-plans.js` gains a `lesson`
field: slot 1–3 introduce (safe failure), 4–6 develop (required), 7–9 twist
(combined), 10–12 pay off (mastery). The lens asserts the *intensity curve* is
monotone across the twelve, and the level select orders rooms by it.

**W2.2 Rhythm, not density.** The intensity curve is `1,1,2,2,3,3,4,4,5,5,6,7`.
Slots 4, 7, 10 are **breath rooms**: fewer solids, a longer sightline, a lit
shelf. A breath room directly after every spike is what makes a spike read.

**W2.3 Room resolution under 25 s.** The lens estimates a clear time from the
piece count and distance to the exit; over 25 s fails. (Cheap proxy: `pieces ×
1.4 s + span/240`.) Not perfect, but it kills the 22-piece mazes.

**W2.4 Visible next thing.** Every room has exactly one shelf, door or exit
marker that reads as *not yet*. That is R10's "unfinished business" and it is
the entire reason a player presses retry.

**W2.5 Failure copy.** `R2`'s objection to cheap deaths is a *naming* problem.
On death the run emits `{verb, room, why}` and the shell prints "The chute — you
were caught by the wall." Naming the verb turns a loss into a lesson (R11).

### W3 · PARTICLES (asked for directly)

The current system is real but fragmented: `dustPool` (90), `sparkPool`
(`MOTION.maxSparks`), plus a 96-slot dash-stage pool, plus ad-hoc shard arrays —
three pools, three update paths, per-frame `{...}` allocation in the shard paths,
and `Array.shift()` in the hot loop.

**W3.1 One system.** `src/fx.js` — a single fixed-capacity system:

```js
const N = 640;
const x = new Float32Array(N), y = new Float32Array(N), vx, vy, life, age, size, hue;
// active count + swap-remove on death: zero allocation, zero splice
```

**W3.2 Batching.** Particles are bucketed by colour into at most 6 batches and
each batch draws as **one `beginPath()`/`fill()`**. Fill-rate is the cost, not
the object count, so this is where the win actually is.

**W3.3 Five tiers of juice** (R19/R20), each a named preset so nothing is
hand-tuned twice:

| tier | event | budget |
| --- | --- | --- |
| T0 | footstep, idle | 0–2 particles |
| T1 | jump, land | 5, squash 3 frames |
| T2 | cut, hit | 8 + 2-frame hit-stop + flash |
| T3 | kill, rush hop | 18 + 4-frame stop + 3 px shake |
| T4 | boss, act clear | 60 + 0.3 s slow + 8 px shake + bloom |

**W3.4 Never obscure.** Particles are clipped out of a 90 px disc around the
player (R20). The hero is never hidden by his own feedback.

**W3.5 Reduce motion.** `prefers-reduced-motion` scales the whole system by 0.25
and disables shake — a real accessibility gate, not a checkbox.

### W4 · THE STORE (asked for directly)

Read: `customize.js` (304 lines, 54 KB), `shop-catalog`, `shop-decision`,
`shop-exhibit`, `shop-feedback`, `shop-language`, `shop-wallet`.

**What is already good** and must not be regressed: owned / equipped / trying
are distinct states; nothing is bought by browsing; challenge-locked items are
tryable; a live playable sandbox exists; feedback is bounded and cancellable.

**What is wrong, in judge language:**

1. **The Garage is a spreadsheet plus a sandbox.** Two panes, both dense, equal
   weight. There is no single answer to "what should I do here?" (R13, R16)
2. **Slots are 10 and cards are many**, with a filter row, a search box, a
   view switch, a preset row, a recipe button, a demo-mode selector and two
   toolbars. That is decision fatigue by construction (R13, R15).
3. **Power is described, not shown as a delta.** `powerReadout().chips` lists
   absolute values; the player must do subtraction in their head — the exact
   complaint R14 names.
4. **No budget context.** Credits appear in the header, but no item says "this
   is 3 runs of saving" or "you are 2 kills from it".
5. **The wallet shape is invisible at decision time.** The player picks a part
   without knowing what it costs in the currency they actually earn.

**W4.1 One screen, one question.** Header answers *"what do I have?"*; grid
answers *"what can I get for this slot?"*; the detail panel answers *"what
changes if I take it?"*; the sandbox is **opt-in**, not a second permanent pane.

**W4.2 Delta-first comparison.** The detail panel leads with the changed line
only: `FOCUS REGEN  +12%` in green, `MAX EDGE  −1` in red, and `NO CHANGE` for
everything else, collapsed. Never both numbers side by side (R15: highlight
differences, not similarities).

**W4.3 Ten slots → four shelves.** `BLADE · SHELL · SIGHT · STYLE`. Within a
shelf, six cards maximum visible, sorted by *affordable first, then price*.
Search stays behind a toggle.

**W4.4 Wallet honesty.** Each card shows `120` and, underneath, `= 2 runs`.
No timers, no bundles, no fake scarcity (R13/R16).

**W4.5 Buy → equip → try, in one gesture.** The primary button reads
`BUY 120 · EQUIP` when affordable, `PLAY 2 MORE RUNS` when not (and it is a
button that starts a run, not a disabled stub).

**Gate:** a store test asserting (a) every slot renders ≤ 6 cards, (b) every
card with a price shows a runs-equivalent, (c) the detail panel's first line is
a delta, (d) no `setInterval`/`setTimeout` exists in the store modules.

---

## 3 · EXECUTION ORDER

| step | what | gate |
| --- | --- | --- |
| 1 | W1.1 value contract + all six palettes | `test/piece-value.test.js` |
| 2 | W1.2 floor datum through the cube's feet | screenshot + pixel test |
| 3 | W1.3 backdrop demotion | contrast table |
| 4 | W2.1/2 beats, breath rooms, curve | lens gate |
| 5 | W1.5 silhouette contact sheet | PNG evidence |
| 6 | W3.1–5 particle rewrite | `test/fx.test.js` (pool, cap, zero-alloc) |
| 7 | W4.1–5 store rebuild | `test/store-ux.test.js` |
| 8 | full sweep: 2880 rooms, 72 lens-clean, `npm test`, build, screenshots | all green |

**Non-goals for this chunk:** new enemies, new acts, audio, netcode. This chunk
is legibility and feel only.

---

## 4 · WHAT WOULD MAKE ME WRONG

- If the value contract lands and the contact sheet still reads as twelve
  identical rooms, then W1.5 is the real problem and the *plans* need redrawing,
  not the values. I will say so rather than tune contrast forever.
- If the particle rewrite does not improve frame time on the 4× CPU throttle, it
  stays as a code-quality fix, not a performance claim.
- If the store rebuild tests pass but the flow still takes more than three
  clicks from "I want more focus" to "bought and equipped", W4 is not done.


---

## 5 · EXECUTED — WHAT SHIPPED IN THIS CHUNK

| # | Item | Evidence |
| --- | --- | --- |
| W1.1 | Value contract, six scenes | `test/piece-value.test.js` — 6/6. Surface/ground went from **1.00–1.19 : 1 to 5.26–16.13 : 1** |
| W1.2 | Floor datum at the feet | `groundY = PLAYER_SIZE / 2`. The cube now stands ON the lit walk line in every frame. |
| W1.3 | Floor is GROUND, not surface | dark gradient mass + a 4 px lit rule, so the surface reads against darkness |
| W1.4 | Art-engine palette mirror pinned | the engine stays import-free; a test fails the build if the two palettes diverge |
| W2.1 | Rush corridor respected by the solver | 0/72 rooms break a nine-enemy chain (was 32/72) |
| W3.1–5 | One pooled particle system | `src/fx.js` + `test/fx.test.js` (10/10): typed-array pool, O(1) swap-remove, **≤ 6 fills/frame**, tiered budgets, hero-clear radius, reduced-motion |
| W3.wire | Particles live in the run | `run.fx`, burst on dash (T2) and kill (T3/T4), one `step` per tick, painted by the engine |
| W4.1–5 | Store decision layer | `src/store-ux.js` + `test/store-ux.test.js` (11/11): four shelves, delta-first panel, price-as-effort, primary action that is never a dead end |
| W4.wire | Delta panel in the Garage | the Wearing/Trying pair is gone; it leads with the change and collapses what did not move |
| — | Full suite | **1695 tests, 1641 pass, 0 fail** |

**The one thing this chunk did NOT fix, and it is the biggest one.**

The twelve-up contact sheet still reads as *twelve variations of one photograph*:
a wide slab at the top, a fan on the right, a lintel across the middle, a small
deck at the bottom. Ten of twelve twilight rooms share it. The value fix made
each of them **legible**; it did not make them **different**. W1.5's silhouette
test is the gate that would have caught this and it is not written yet.

That is a PLAN problem, not an art problem, and it needs the next chunk: the
twelve slots must be redrawn so that each one's *composition* — the arrangement
of mass in the frame — is distinct, and the silhouette test must be the gate
that proves it, in black and white, before any art.

## 6 · NEXT CHUNK (chunk 10), in dependency order

1. **W1.5 first, as a failing gate.** Render each of the twelve slots in
   `?silhouette=1` (play band black on white), downscale to 64×36, and assert
   no two slots are more than 80% similar. It will fail on 10/12 immediately —
   that is the point, and it is the honest number to start from.
2. **Redraw the twelve compositions** against that gate. The shapes are already
   named in `room-lens-plan.md` (arch, chute, funnel, pincer, span…); what is
   missing is that the *solver* keeps re-deriving the same three-bar stack. The
   fix is to make the authored bars dominate: the plan should place 2–3 large
   masses that define the silhouette, and the solver should fill only in the
   gaps, never add a slab across the top of every room.
3. **Kill the anonymous lintel.** A full-width horizontal bar at the top of
   every room is the single strongest cause of the sameness. It is not in any
   named design; it is the solver's fallback. Remove the fallback, and make a
   room with no legal lid simply have no lid.
4. **Then the beat/curve work (W2)** — teaching order, breath rooms, the
   intensity curve — on top of compositions that are actually distinct.

Until (1) and (2) are done, no claim about "better level design" is honest.
