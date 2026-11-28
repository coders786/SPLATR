# SPLATR — Ricochet Combat & Level Design
## A Game Design Document

**Status: design only.** No code, no implementation, no file in `src/` was touched.

**Relationship to the build plan.** `docs/level-system-dimension-break-plan.md` answers
*how to build* a 12-level system: modules, state, chunks, tests, migrations. This document
answers the harder question — **what the game should actually be** once the levels exist.
It is the design companion, and where the two disagree this one wins, because it is
arguing from the physics rather than from the existing code.

**Three places this document revises the build plan** (called out again where they appear):

1. **Gap width.** The build plan said a fair corridor gap is 76 px. That was derived from
   the cube's width (46 px) and ignored how the player *aims*. Measured against the aim
   cone, 76 px is only fair at close range. §2.4 replaces it with a distance-scaled rule.
2. **Vertical units.** The build plan mixed "1 ku = 640 px" with hand-placeable steps.
   §2.2 replaces both with a single unit derived from the floor kick.
3. **Level 12 is not a boss with a cutscene after it.** §5.2 makes the break itself
   playable — a third act the player flies, not watches.

---

## At a glance — the eight design positions

| # | Position | Where |
|---|---|---|
| 1 | The four boundaries are **four different verbs**. Design is the art of choosing which to spend. | §1.2 |
| 2 | Only the **floor adds height**. Therefore verticality is a *resource*, not a direction. | §1.3 |
| 3 | Geometry only ever **redirects**. Amplification is the rally's job, and belongs to the player. | §1.4 |
| 4 | The player is always in one of three states — **Grounded, Committed, Banking** — and each state can only answer certain attacks. | §1.6 |
| 5 | A fair level is one you can fly through **without a new input**, or one that only asks for input when you are grounded. | §3.4 |
| 6 | Every enemy attack must leave a **wall affordance**: a surface close enough that banking is a real escape. | §3.5 |
| 7 | Enemies should raise **one axis at a time**. Two new ideas in one level is the definition of a difficulty spike. | §2.7 |
| 8 | The Dimension Break is the **tutorial for the scene you are entering**, not a curtain between two scenes. | §5.2 |

---

# Part 1 — The Fantasy, and the Truth Under It

## 1.1 The loop, stated as a verb chain

The pitch is "a blazing-fast 2D arcade ricochet geometric game where you slash through
enemies and every wall bounces you". That is the fantasy. Reduced to the loop the player
actually performs, it is:

```
AIM → COMMIT → TRAVEL → (CUT | MISS) → ARRIVE AT A SURFACE → CHOOSE → AIM ...
```

Every design decision in this document is about the two words in the middle:

* **ARRIVE** — the moment you touch a surface and its law is applied to you.
* **CHOOSE** — the moment you decide which surface to spend on the next leg.

The game is good when ARRIVE is legible (you know what the surface will do) and CHOOSE is
meaningful (the surfaces offer genuinely different outcomes). The game feels random when
ARRIVE is a surprise. The current build feels random because **the four surfaces behave
completely differently and nothing tells the player that.**

## 1.2 The surface law — four rails, four verbs

This is the most important table in the document. Every number is the shipped behaviour
(`src/physics.js`, `src/rebound-response.js`); the right-hand column is the *design
reading* of it, which is new.

| Surface | Shipped law | Loss | What it does to your vector | Design name |
|---|---|---|---|---|
| **Floor** | Fixed kick `vy = −22`, **regardless of how fast you arrived** (`trampolineVy()` returns `MOVEMENT.floorKick`); rise = `22² / (2 × 0.378)` = **640 px** | Total vertical reset | Any descent becomes exactly 640 px of climb. A 60 px/tick slam and a 9 px/tick dribble leave the floor identically. | **The Reset** |
| **Ceiling** | `vy = −vy × 0.9` (`RESTITUTION = 0.9`), no hop | **10%** | A straight mirror. Direction preserved, magnitude nearly preserved. | **The Mirror** |
| **Side walls** | `vx = abs(vx) × 0.85 × inward`; vertical kept (`vy × 0.96 − 4` if falling, `min(vy, −4)` if rising) | **15% horizontal** | Pure lateral redirect. **Cannot lift you**; a fall stays a fall. | **The Turn** |
| **Solids** (plinths, columns, roofs) | `restitution 0` + `catchCrossing` swept brake | **100% of the normal component** | A plinth *stops* you and drops you. It is a brake, not a spring. | **The Brake** |

Three consequences fall out immediately, and they are not tuning choices — they are
structural:

**Consequence A — the floor is the only lift.** Nothing else in the game converts a fall
into climb. Ceiling preserves, walls preserve, solids destroy. So *height must be bought
from the floor, or from a spring/anchor, or not at all.* Any level that expects the player
to gain altitude must give them a floor line, a spring, or a 45° wall (§2.5).

**Consequence B — the sides are a *descent* instrument.** Because a side wall keeps your
`vy`, banking sideways never saves you from falling. The side wall is a *steering* verb,
not a *saving* verb. This is why the current game reads as "skating": the player banks,
banking does not lift, so the only thing that restores altitude is the floor, so the
player spends the run going down. The 640 px floor kick is doing *all* the vertical work in
the game.

**Consequence C — solids are the only *slow* verb.** A solid removes the normal component
entirely. That makes a plinth the one piece of geometry that can turn a 42 px/tick shot
into a slow one. Which makes plinths **defensive** (they stop you somewhere safe) and
**offensive** (they set you up behind a shield), and it is why the level kit leans on them
so hard.

### 1.2.1 The asymmetry is a feature, but it must be *named*

A player who is told "all walls bounce you" will expect all four to behave alike, and will
feel cheated when a plinth swallows their speed. The fix is not to normalise the physics —
normalising would delete the vertical grammar above. The fix is to **make the four laws
visibly different**:

* The floor is painted as **trampoline**: a lit band, a pulse on every kick.
* The ceiling is painted as **mirror**: a chrome/specular strip, a 1.0× flash on contact.
* The sides are painted as **rails**: a directional chevron pair pointing inward, and the
  15% loss is shown as a tiny speed tick on the HUD.
* Solids are painted as **brake**: matte, hatched, and they *flash flat* on contact.

Four materials, four behaviours, one glance. This is cheap art and it is worth more than
any new enemy.

## 1.3 The height economy

Because only the floor lifts, **altitude is a currency the player spends**, and the whole
arena should be read as a vertical budget:

| Altitude | Reached by | What lives there |
|---|---|---|
| **0 – 640 px** | one floor kick | everything. This is the "ground floor" of the game and 80% of every fight should happen here. |
| **640 – 1 280 px** | kick → ceiling mirror → kick, or a spring (1 167 px) | elites, roofs, the top of a stair. |
| **1 280 – 2 333 px** | a full-power launch (`42²/(2×0.378) = 2 333`) | the max-shot ceiling. Nothing should *require* this band; it is for showoffs. |
| **> 2 333 px** | nothing | unreachable on purpose. |

Camera note: the view is ~780 px tall at desktop framing. **One floor kick (640 px) is
0.82 of a screen.** That is not a coincidence — the camera is tuned around the kick. So
"one screen up" *is* the game's unit of height, and a level that wants a second storey
must give the player a second purchase.

**Design rule H1.** Any platform whose top surface is more than **640 px above the nearest
floor line** is unreachable on the first attempt and must be treated as a *second-visit*
target (you see it, you plan it, you come back). Anything more than **1 167 px** (one
spring) above the floor must not be required at all.

**Design rule H2.** Never place a *required* target above the reachable band. Optional
targets above it are excellent — they are the level's "secret".

## 1.4 Geometry redirects; only the rally amplifies

A trap worth naming before it shapes any level: **no surface in this game can make you
faster.** The ceiling loses 10%, the sides lose 15%, the floor *normalises* (a fixed kick
from a 60 px/tick slam is *slower* than the slam was). The only amplification in the
system is:

* **bank reward** — an *intentional* bank (one made after a dash, not one you fell into)
  multiplies your rebound by `1.14×` and raises your speed ceiling by `+1.6` per bank,
  capped at `RALLY_CEIL = 58` and bleeding back down at ~`0.22`/tick (`src/run.js`);
* **hyper boom** — a single violent throw on entry to hyper, `≤ 1.35×`, spent on the first
  contact;
* **springs and anchors** (this document's additions), which are *authored* amplification
  and therefore belong to the level designer, not to chance.

Consequence for design: **a level must be completable at base speed (42).** Routing is
never *required* to be fast; it is only *rewarded* for being fast. A level that needs a
rally to finish is a level that can be lost to a single mistimed bank — which is the
definition of unfair in a game with no brakes.

Corollary, and it is the progression's spine: **the score of a level is how fast you cleared
it, and the mastery route is the rally route.** Two players can finish the same level; only
one of them gets the ceiling. That is the skill conversation the current game lacks.

## 1.5 Speed, and the three things it costs

At `MAX_SPEED = 42` px/tick the cube crosses a 1 330 px view in **32 ticks** horizontally
and a 780 px view in **19 ticks** vertically. Hyper reaches 280, which crosses the desktop
view in **4.7 ticks**. That is the whole reason telegraphing is hard in this game, and it
is worth stating plainly:

* at 42 px/tick, a **20-tick** window is 840 px of travel — the player cannot use it to
  *react*; they can only have already chosen correctly;
* human reaction time ≈ 250 ms ≈ **15 ticks**. So a 20-tick tell is a *bare* reaction
  window, and only for a player who is free to change direction;
* at 280 px/tick in hyper, a 20-tick tell is **5 600 px** — most of the arena. Hyper is not
  a state you can be threatened in fairly by timing. It must be threatened *positionally*.

Which leads directly to the single most useful design idea in this document.

## 1.6 The commitment triangle

At any instant the player is in exactly one of three states, and **each state can only
answer a different kind of threat**. Every enemy attack in Part 3 is gated by this table.

| State | Duration | Can the player change direction? | Can they dodge? | What may fairly threaten them |
|---|---|---|---|---|
| **Grounded** | until launch; also 12 ticks after a floor kick (`floorIgnore`) | Yes — full aim | Yes, by choosing a new line | **Anything.** Tells may be short (≥ 12 ticks) because the player has agency. |
| **Committed** | from launch until first surface contact | **No.** Ballistic. `flightEnvelope` only clamps; it does not steer. | Only by *already* being on a safe line, or by arriving at a surface | **Positional threats only**: zones with a real gap, lanes they are not on, bodies they will not touch. Never a "react now" attack. |
| **Banking** | the 8–24 ticks around a surface arrival (`wallIgnore 8`, `bankCool 24`) | Partly — the rebound is chosen by *where* they hit | Yes, by hitting a different part of the wall | **Anything with a tell ≥ 16 ticks**, because the exit direction is still being decided. |

Three rules fall out, and they are testable:

**Rule C1.** An attack that can reach a *Committed* player must be escapable **by
continuing their current trajectory** — i.e. there must be a gap of at least 2 cube widths
(92 px) somewhere on every line they can physically be on. If no such gap exists, the
attack may only fire at a Grounded or Banking player.

**Rule C2.** No attack may be *strictly* better against a Committed player than against a
Grounded one. (Otherwise the game teaches "never commit", which kills the whole fantasy.)

**Rule C3.** A Committed player at hyper speed may only be threatened by attacks anchored
to *static geometry* (a sight line, a zone around a body). Nothing that tracks.

That is the foundation of "never unfair", and it is a much stronger statement than a list
of telegraph lengths, because it is about the *state* the player is in when the attack
resolves — not the clock.

---

# Part 2 — Ricochet-Parkour Level Design

## 2.1 Why the current levels cannot be courses

The shipped director places a formation in a **grid near the player** and waits
(`planEncounter`, a 6×6 lattice offset by the player's position). There is no geometry, no
route, and no relationship between where the enemies are and where the walls are. Every
fight therefore happens in an *open field*, and an open field has exactly one tactic:
launch at the nearest body.

A course is the opposite: **geometry that makes a specific route better than the straight
line.** For that to exist, three things must be true:

1. the route must be **shorter** than the straight line, or
2. the route must be **faster** (a bank raises the ceiling; a straight line does not), or
3. the straight line must be **blocked** (a brake you must spend).

The kit in the build plan (plinth, column, roof, spring, anchor, cutter, + ramps) supports
(1) and (2). The rest of this part is about making those routes *readable*.

## 2.2 The units

Design units, all derived from shipped numbers. **These replace the build plan's "ku" and
"hop" language**, which mixed two scales.

| Unit | Value | Derivation | Used for |
|---|---|---|---|
| **K** (kick) | **640 px** | `trampolineRise(22)` | the fundamental height. "One screen" for design purposes. |
| **S** (spring) | **1 167 px** | `trampolineRise(22 × 1.35)` | one storey above a kick. |
| **W** (width) | **46 px** | `PLAYER_SIZE` | the cube. All clearance is measured in W. |
| **T** (time-slice) | **19 ticks** | cube crossing a 780 px view at 42 | one "beat" of readable action. Use it to budget a fight. |

So a level's vertical ladder is **0, ¼K, ½K, K, S** — 0 / 160 / 320 / 640 / 1 167 px of
rise above the floor line. Nothing in between, because nothing in between is a different
decision for the player.

## 2.3 The nine course motifs

A motif is a **word**. A level is a **sentence** of two to four words. Nine is enough to
write twelve levels without repeating a sentence.

### M1 — The Trampoline
```
                    ═══════════════ CRYSTAL CEILING (mirror)
                        ○
                        ○                    ← two bodies, one floor
  ──────────────────────────────────────────  TRAMPOLINE FLOOR (kick)
                        ▲
```
Bare floor, one to three bodies at 0–1 K. **Teaches:** the floor kick, its 640 px rise, and
that a kick is free and repeatable. **Never put a wall in this motif** — the point is the
floor alone.

### M2 — The Carom
```
  │═══                                        ═══│  rails (turn, −15%)
  │                        ▭                     │
  │                     plinth                   │
  │                                              │
  ────────────────────────────────────────────────
```
Two side walls, one mid plinth, bodies offset. **Teaches:** the lateral redirect and the
15% tax. The plinth is the *evidence* that solids brake — a player who hits it discovers
the brake for free.

### M3 — The Lid
```
  ══════════════════════════════════════════  mirror (0.9×, lossless-ish)
        ╱             ╱             ╱
      ○             ○             ○           ← three bodies along the ceiling
  ──────────────────────────────────────────────
```
A roof or the arena ceiling, with bodies between the ceiling and ½K. **Teaches:** the
ceiling is the *only* lossless mirror, so a ceiling chain is the cheapest way to travel.
**This is the motif that makes "ceiling running" a skill.**

### M4 — The Post
```
  │                                             │
  │          ███                        ○       │
  │          ███  column                        │
  │          ███                                │
  ────────────────────────────────────────────────
```
A full-height column splitting the level. **Teaches:** a solid *stops* you (100% normal
loss), so a column is not a wall you bounce off — it is a wall you must *route around*.
Enemies on the far side must be reached by going over or under, which costs a floor kick.
**This is the first motif where the level asks a question the straight line cannot answer.**

### M5 — The Gate
```
  │                                             │
  │        ▭▭▭▭▭     gap     ▭▭▭▭▭              │
  │                                   ○         │
  ────────────────────────────────────────────────
```
Two plinths forming a gap, with the body *behind* the gap. **Teaches:** threading — and,
more importantly, teaches that **a gap is entered from a rebound, not from a long aim**
(§2.4). The gate is always paired with a wall within 250 px of its mouth.

### M6 — The Stair
```
  │                                    ▭▭▭  (1 K)
  │                          ▭▭▭  (½ K)
  │              ▭▭▭  (¼ K)
  ────────────────────────────────────────────────
```
Three plinths at ¼ K / ½ K / K, each reachable from the previous one and from the floor.
**Teaches:** altitude as a staircase, and that each step is a *decision* (the higher you
go, the fewer surfaces are left).

### M7 — The Well
```
  ══════════════════════════════  roof
        ╲                    ╱
         ╲    ▣ spring    ╱        ← body above the roof, unreachable without it
          ╲              ╱
  ────────────────────────────────
```
A spring under a roof. **Teaches:** authored amplification. The spring (1 167 px) is the
only thing in the game that lifts you higher than the floor, so **anything above 1 K is
gated behind a spring, and the spring must be visible before it is needed.**

### M8 — The Chute
```
  │                                             │
  │                    ╱▭▭▭▭▭▭                  │  ← 45° face (the converter)
  │                  ╱                           │
  │                ╱            ○                │
  ────────────────────────────────────────────────
```
An angled face that turns horizontal speed into vertical. **Teaches:** the missing verb
(§2.5). This is the level-9 reveal and it must be introduced *alone*, on a flat floor,
with a single body to chase.

### M9 — The Racket
```
  │                                             │
  │  ◎ anchor                    ◎ anchor       │
  │                                             │
  ────────────────────────────────────────────────
        long floor, nothing to hit
```
Two anchors on a long floor with no geometry. **Teaches:** the rally. Each pass through an
anchor adds speed, and each intentional bank raises the ceiling, so this motif is the only
place in the game where "be faster" is the literal objective. It is the **mastery**
motif, and it should be rare (twice per scene at most).

## 2.4 Corridors, precision, and the rule the build plan got wrong

The build plan said a fair gap is **76 px** (1.65 cube widths). That number came from the
cube and ignored the player. Here is the honest derivation.

The player does not steer in flight. Every line is chosen **before launch**, by an aim whose
resolution is the assist cone:

* the assist cone is `cos 0.9945 ⇒ ±6.0°` (`src/run.js`, `adjust`);
* at range `d`, that is a lateral uncertainty of `d × tan 6° = 0.105 d`;
* add the cube's half-width (23 px) and roughly 20 px of input slop.

So the minimum *fair* gap at range `d` is about `2 × (0.105 d + 43)`:

| Approach distance | Minimum fair gap | In cube widths |
|---|---|---|
| 150 px | 117 px | 2.5 W |
| 250 px | 138 px | 3.0 W |
| 400 px | 170 px | 3.7 W |
| 600 px | 212 px | 4.6 W |
| 900 px | 275 px | 6.0 W |

Read that table again: **a 76 px gap is fair only from ~110 px away** — point blank, off a
wall. At a normal 400 px approach it is half the width the player's own aim can resolve;
at 600 px it is a third. That is the "random bouncing" feeling, quantified. Threading a long corridor is
not a skill test — it is a coin flip dressed as one. That is exactly the "random bouncing"
feeling the brief complains about.

**Design rule G1′ (replaces G1).** A required gap must satisfy
`width ≥ 2 × (0.105 × approachDistance + 43)`. Levels may still *contain* tight gaps; they
may not *require* them.

**Design rule G2′ (the rebound entry).** The fix for tight geometry is not a wider hole,
it is a **shorter aim**. A gap whose mouth sits within **250 px of a side wall or plinth**
can be entered *from a rebound*, which sets the player's lateral position by **where they
hit the wall**, not by their thumb. This is the single most important level-design rule in
the document, because it is the thing this game can do that no other game can:

```
    │                                     │
    │  ▭▭▭      ▭▭▭▭▭▭                   │
    │  ▭▭▭  ↑   ▭▭▭▭▭▭   ○               │
    │       │                              │
    ────────┴──────────────────────────────
         the plinth face is the aim
```

The player does not aim at the gap. They aim at a *plinth*, bank off it, and the gap is
where the plinth put them. Aim becomes route-planning; precision becomes geometry
literacy. **Every tight corridor in the game must be reachable this way or be optional.**

**Design rule G3′ (corner safety).** A gap must never be immediately followed by a brake
in the same line (a plinth back-to-back with a gate), because the player arrives at speed
and a solid removes 100% of the normal component — landing them stopped in the middle of
whatever is behind it. Leave at least **1.5 K** of open space behind every required gap.

## 2.5 The missing verb: angled surfaces

Everything in the shipped game is axis-aligned. Rails reflect `vx` (sides) or `vy` (floor,
ceiling); solids delete the normal component. **Nothing converts horizontal speed into
vertical speed.** That is why the game has no vertical play: the only way up is to fall
onto the floor and be thrown.

A **45° face** does exactly that conversion:

```
   incoming →→→→→→→→╲
                    ╲  face
                     ╲
                      ↓  outgoing (horizontal became vertical)
```

One face turns a horizontal shot into a climb. It is the verb the movement system is
missing, and it is worth an entire chapter of the game. Three things follow:

1. **It must be normal-reflected, not axis-flipped.** For a face at angle `θ`, reflect the
   velocity about the face normal with retention `r`:
   `v' = v − (1 + r)(v · n) n`. A 45° face with `r ≈ 0.9` preserves magnitude better than
   the 0.85 side wall, which makes **angles the fastest way to climb** and gives them a
   reason to exist beyond novelty.
2. **It must sweep-test properly.** The existing swept guard (`catchCrossing`) assumes
   axis-aligned rects; an angled face needs an oriented-box sweep, or a fast player will
   pass through it. This is a real engineering cost and the only one in the design that is
   not cheap.
3. **It must be taught alone.** Levels 1–8 are axis-aligned. The first angled face appears
   at **level 9, on a flat floor, with one body and no other geometry**, so the player can
   spend a whole level learning a single new law. That is the "twist" of the 12-level arc,
   and it is deliberately late.

**Face inventory** (design spec, not code): `45°` (full converter), `30°` (shallow — adds
height slowly, good for long ramps), `60°` (steep — turns a fast flat shot almost straight
up). Nothing shallower than 30° or steeper than 60°: below 30° the conversion is too weak
to read, above 60° the face is functionally a wall.

## 2.6 Speed lines: intended route vs mastery route

Every level ships with **two routes**, and they are different *kinds* of route, not a
shortcut and a long way round:

| Route | Definition | Reward | Failure |
|---|---|---|---|
| **Intended** | the route a first-time player will find; uses one new idea; completable at base speed | you finish | you are slow |
| **Mastery** | the route that uses the rally (≥ 3 intentional banks) or an angled face to reach a higher lane | +speed ceiling, +score, +access to a hidden body | you overshoot and hit a brake |

The mastery route must be **visible from the intended route** — a body you can see but not
reach, a lane above the fight — so the player knows it exists before they can fly it. A
mastery route that is invisible is just a rumour.

**This is the answer to "how do we make it skill, not random bouncing."** Random bouncing
happens when there is one route and it is wide. Skill happens when there are two routes and
one is *strictly harder but strictly better*, and both are legible.

## 2.7 The 12-level curve

Three rules govern the curve. They are the whole of the difficulty design.

**Rule D1 — the see-saw.** A level raises **one axis**: either a movement/geometry axis
(a new surface, a new motif, a new unit) **or** a combat axis (a new enemy, a new attack).
Never both. Two new ideas in one level is a spike, and spikes are what make players quit.

**Rule D2 — teach / test / twist / master.** Every mechanic gets a four-level life:
introduced in isolation (*teach*), reused in combination (*test*), inverted or combined
(*twist*), then demanded at speed (*master*). A mechanic introduced and never twisted is
decoration.

**Rule D3 — the retreat.** Every boss level is followed by a level whose budget is *lower*
than the boss's. The player has just spent three minutes at maximum attention; the level
after must be a place to breathe, or the scene's difficulty reads as a wall rather than a
slope.

### The arc

| L | Chapter | New axis | Motifs | Enemy debut | What the level is *for* | Mastery route |
|---|---|---|---|---|---|---|
| 1 | I | **Floor kick** | M1 | (Fang, Pulse — pre-taught) | Learn that the floor is free. No walls at all. | chain two kicks without touching a body |
| 2 | I | **Side rail** | M2 | — | Learn the lateral redirect and its 15% tax | three-bank carom around the plinth |
| 3 | I | **Ceiling mirror** | M3 | — | Learn that the ceiling is the only lossless surface | a full ceiling run: 3 banks, no floor |
| 4 | I | *(none — boss)* | M1 | **The Warden, Act I** | Prove you can reach a 1 K target under pressure | cut the upper plates without landing |
| 5 | II | **The brake** | M4, M2 | **Facet** | A solid is not a wall. A shield is not a wall either. | bank around the column to hit Facet's back |
| 6 | II | **Threading** | M5, M1 | — | Gates, entered from rebounds (§2.4 G2′) | enter the gate off the plinth, at speed |
| 7 | II | **Height** | M6, M7 | **Spindle** | Altitude is a staircase; a spring is a storey | spring → ceiling → spring, kill Spindle from above |
| 8 | II | *(none — boss)* | M5, M7 | **The Warden, Act II** | The boss *removes a surface*; you must have a plan B | kill it without using the floor |
| 9 | III | **Angles** | M8 | **Anvil** | The converter. One face, one body, no other geometry. | a 45° face turns a flat shot into a 2 K climb |
| 10 | III | **The living table** | M4, M8, M9 | **Tether, Piston** | Geometry that changes while you are in the air | thread the moving gap |
| 11 | III | *(none — mastery)* | M3, M8, M9 | **Bloom, elite pair** | Everything, at speed, with a route you must invent | no floor contact for 400 ticks |
| 12 | III | *(none — break)* | all | **The Warden, Act III** | The table becomes the boss | finish it inside the seam |

**The four-level life of the floor kick** (an example of D2, so the pattern is explicit):

* **Teach (L1):** floor only. The kick is the whole level.
* **Test (L2):** the kick now competes with the side rail — which one do you spend?
* **Twist (L3):** the ceiling makes the kick *unnecessary* for travel, so the kick becomes
  a tool for *height* only. The player's mental model must update.
* **Master (L11):** the "no floor contact for 400 ticks" route means deliberately *not*
  using the kick — the most reliable surface in the game becomes the thing you avoid.

That is how a single verb stays interesting for twelve levels without adding a mechanic.

## 2.8 Anti-patterns

The following are the ways a ricochet course becomes random. Each is a review checklist
item, and each is testable from a bot trace.

| Anti-pattern | Why it feels random | Rule |
|---|---|---|
| **Wide-field scatter** — bodies spread across an open field with no geometry | every launch is equally good, so no launch is a decision | geometry must make at least one route *better* |
| **Blind arrival** — geometry that hides the surface you are about to hit | the player cannot predict the law they are about to be subject to | never place a brake within 1.5 K behind a gate |
| **Bounce tax** — a route that needs more banks than the rally allows before the ceiling bleeds out | the route is only possible at high skill, with no safe fallback | every route must exist at base speed |
| **Floor denial** — sustained floor hazard | removes the only universal escape | no attack may hold the floor line for more than **20 consecutive ticks** (§3.5) |
| **Ceiling elite** — an early enemy above 640 px | the player cannot reach it, so it is a turret with no counter | above 1 K only from L7, and only with a spring in the level |
| **Pocket** — a narrow space bounded by brakes | arriving at speed = stopped, in a corner, with no exit | pockets must be ≥ 3 W wide with one open side |
| **Speed wall** — a level that requires hyper | the player must gamble the ceiling to progress | hyper is never required, only rewarded |
| **Tell soup** — more than two simultaneous tells | the player cannot parse which mark is theirs | max 2 concurrent tells within 420 px (§3.3) |
| **Cheap third dimension** — a level whose only novelty is a new colour | reads as filler | every level must raise an *axis*, not a palette |

---

# Part 3 — The Enemy Overhaul

## 3.1 What is wrong with the current roster

Shipped enemies are one archetype wearing different colours. Every one of them:

* **stations** — it holds a position and fires a radial burst on a timer;
* **ignores your vector** — it does not care whether you are grounded, committed, or
  banking, so the same attack is equally correct against all three states;
* **telecasts a colour, not an intent** — the tell says "something is happening", not
  "something is happening *there*, and *this answer* works".

The result is that enemies are **obstacles with timers**, and the fight is a DPS check
against a stopwatch. That is why the combat does not read as "slashing" — you are not
solving bodies, you are waiting out clocks.

The overhaul is therefore not "more enemies". It is **six legible archetypes, each of which
occupies one cell of the commitment triangle** (Part 1.6), so that the answer to a body is
always a *state* choice rather than a timing check.

## 3.2 The seven archetypes

Seven is the right number: it fits in one HUD legend, it maps to the seven level-debut slots
in the 12-level arc (L5–L11 plus the boss), and each one owns a distinct verb.

| # | Archetype | Verb it owns | The question it asks | Threat class |
|---|---|---|---|---|
| 1 | **Fang** | *Charge* | "Can you cut a moving target?" | Chaser |
| 2 | **Facet** | *Deny a direction* | "Can you get behind it?" | Shield |
| 3 | **Spindle** | *Occupy space* | "Can you leave a zone and come back?" | Zoner |
| 4 | **Tether** | *Track* | "Can you break a line that follows you?" | Hunter |
| 5 | **Piston** | *Commit* | "Can you punish a commitment?" | Heavy |
| 6 | **Bloom** | *Saturate* | "Can you route through a lattice?" | Spawner |
| 7 | **The Warden** | *Remove a surface* | "Can you fight without the floor?" | Boss |

Every archetype below gets the same six-part specification: **silhouette, movement,
attacks, physics contract, kill window, and what it teaches.** The physics contract is the
part that matters most — it is the sentence that says how the enemy respects the surface
laws from Part 1.

## 3.3 The telegraph vocabulary

Before the roster: the shared language. All seven archetypes are built from **five marks**,
and nothing else. A player who learns five marks can read every enemy in the game.

### T1 — The Tell (pre-commitment)
A **shape** appears at the *origin of the attack*, in the enemy's accent colour, for the
tell duration. It is not a flash; it is a *diagram* of what will happen: a wedge for a
cone, a line for a lane, a ring for a zone. It holds, then *closes* (fills inward) as the
lock completes. **The fill is the timer.** No countdown bars anywhere in the game.

### T2 — The Lock (commitment)
The attack commits and the mark **snaps to full opacity and stops animating**. This is the
exact tick after which the enemy cannot re-aim. The gap between Tell and Lock is the
player's entire window, and it is the number the fairness tests measure.

### T3 — The Sight (laser)
A **hairline** (2 px) in the enemy's accent, tracing the actual vector the attack will take,
swept from the enemy to first collision. It terminates in a **dot** on the surface it will
hit. Sights are used by **Tether** and **Piston**, and by nothing else — sights are the
expensive mark, and they only exist where the attack is *directional and long*.

### T4 — The Zone (AoE)
A **filled region** at 18% opacity plus a **thick border** at 55%. The border is the true
edge; the fill is only there to make the region legible over busy backgrounds. Zones are
used by **Spindle**, **Piston**, and the boss. A zone always shows its **ground footprint**
even when the attack is airborne, so the player reads it as "the floor there is not mine".

### T5 — The Shield (directional denial)
A **plate** with an explicit front and back: the front is a bright edge with a thick stroke,
the back is a dull hashed edge. A shield is not a wall — it is a **directional rule**:
*attacks from the front are nullified, attacks from the back deal double.* The player's
correct answer is never "wait", it is "get behind", which in this game means *bank*.

**Mark budget.** At most **two concurrent marks** may exist within 420 px of the player.
Beyond that the screen becomes tell soup (anti-pattern, §2.8). This is enforced by the
director, not by the enemy AI — enemies request a mark and are refused if the budget is full.

### 3.3.1 Mark timing by enemy visibility

| Situation | Tell | Lock | Total window |
|---|---|---|---|
| Enemy on screen, player Grounded | 12 | 8 | 20 ticks |
| Enemy on screen, player Committed | — (positional only) | — | see Rule C1 |
| Enemy entering from off-screen | 24 | 12 | 36 ticks |
| Debut encounter (first ever) | 24 | 12 | 36 (plus 60 quiet ticks before it) |
| Boss phase transition | 48 | 16 | 64 ticks |

These are the numbers the fairness harness asserts. The current build's `gentle` field gives
a flat **+24 ticks** on the very first encounter of a body (`src/slasher.js`), which is the
right instinct — this document keeps it, and extends it to *every* new mark type, not only
new bodies.

## 3.4 The physics contract — how enemies must respect the rails

This is the section the brief asked for and the one the build plan does not have. Five
laws, and every archetype must satisfy all five.

**Contract 1 — the wall affordance.** Every damaging attack must have a surface within
**280 px** of the player's likely position that is *not* part of the attack. If an enemy's
telegraph would resolve in a space with no nearby surface, the enemy is invalid and the
placement is rejected by the level validator. *Rationale:* banking is this game's only dodge.
An attack in open space with no wall is an attack with no answer.

**Contract 2 — the floor is sacred.** No attack may occupy the floor line for more than
**20 consecutive ticks**, and no two attacks may overlap their floor denial. The floor is
the only universal lift (Consequence A) and the only universal escape; denying it for long
enough turns the game into a top-down shooter with gravity. Zones may brush the floor, but
the *union* of all active floor denial must leave a ≥ 3 W gap at all times.

**Contract 3 — nothing tracks a Committed player.** Once a player has launched, their line
is fixed. Any attack that resolves while they are airborne must have committed (Locked) on
a *line*, not on a *body*. Concretely: sights and lanes lock to the geometry and stay; they
never re-sweep toward the player. Tracking stops at Lock, always.

**Contract 4 — one hit per exchange.** A player may take **at most one** damage tick between
two surface arrivals. If two attacks would land in the same flight leg, the second is
cancelled and the enemy's cooldown is refunded. *Rationale:* with invulnerability at 132
ticks (`src/pace.js`), a multi-hit exchange is invisible to the player — they get hit once
and are immune anyway, so the second hit is pure noise that happens to also nullify the
first tell they learned. One hit, one lesson.

**Contract 5 — the counter must exist.** Every attack must have a **state-native answer**:
Ground: choose another line. Committed: be on a gap. Banking: bank outward. If the designer
cannot name the state and the answer, the attack does not ship. This is the "never unfair"
criterion reduced to a sentence a designer can be held to.

## 3.5 The roster

### 1 · FANG — *the charge*

```
        ╱▔▔╲
       ╱ ●● ╲        ← two eyes, forward; the wedge points where it will go
      ╱▁▁▁▁▁▁╲
      ╲▁▁▁▁▁▁╱
```
**Silhouette.** A forward-pointing wedge with a flat trailing edge. The point is the weapon
and it never turns without the body turning, so the player reads intent from the *angle*,
not a reticle. Single accent (a hot line down the spine).

**Movement.** Patrols the floor at 6 px/tick; commits to a charge when the player is within
a 40° forward cone at any range. Charging speed **18 px/tick** on a straight line, sliding
**one banked turn** (`0.35 ×` speed) before it must recover. It does **not** fly: Fang is
floor-bound, which makes it the one enemy that *shares the player's floor economy*.

**Attacks.**
| Attack | Tell | Lock | Active | Recover | Shape |
|---|---|---|---|---|---|
| **Gore** (lunge) | 20 | 10 | 26 | 30 | 60 px wide body, no zone — the contact is the hitbox |
| **Skid** (second verb, from L10) | 16 | 6 | 20 | 24 | leaves a 90 px scorch zone for 40 ticks behind it |

**Physics contract.** Contract 1 is satisfied trivially — Fang is on the floor, so the near
floor *is* the affordance. Contract 3 is the interesting one: a charging Fang is a
*Committed-friendly* enemy, because a player already in flight cannot be caught by a
ground-based charge. **Fang is the archetype that teaches "stay in the air".**

**Kill window.** Enraged recovery (30 ticks) after a miss, during which it is stationary for
the first 12. Two hits from full speed; a hit during **Gore** active trades instead (both
take one) — that trade is the only intentional trade in the game and it is *always*
available, which makes it the beginner's answer.

**Teaches.** The floor kick as an *escape*, not just locomotion. And the very first lesson:
enemies move, so aim is a prediction.

**Debut.** Pre-taught (scene 0). Present in every scene thereafter as the "line infantry".

---

### 2 · FACET — *the shield*

```
          ▕▔▔▔▔▔▏      ← bright front edge, thick stroke (3× base)
        ╱ ░░░░░ ╲      ← hashed back edge (dull, thin)
       │  ░ S ░  │
        ╲ ░░░░░ ╱
          ▕▁▁▁▁▁▏
```
**Silhouette.** A **shield-plate first, body second.** The plate is the biggest shape on
screen and its front edge is the single thickest line in the enemy palette. From behind it
is a small dark hexagon with a hashed rim. The silhouette *changes shape* front-to-back —
this is important, because it means the player reads which side they are on from the
contour alone, at any zoom.

**Movement.** *Keeps* the player on its shield side. It strafes at 4 px/tick and rotates its
plate to face the player, at a **maximum slew of 6°/tick**. That slew limit is the whole
mechanic: a fast player can get around it, a slow player cannot. It never chases.

**Attacks.**
| Attack | Tell | Lock | Active | Recover | Shape |
|---|---|---|---|---|---|
| **Brace** (passive) | — | — | — | — | frontal attacks nullified; rear attacks ×2 |
| **Slam** (riposte) | 18 | 10 | 22 | 36 | a 120 px cone off the *front* face — punishing a player who attacks the front |
| **Turn** (from L8) | 14 | 6 | 12 | 18 | a fast slew burst (12°/tick) covering the flank |

**Physics contract.** Facet is **the archetype built on the side-rail law**. Its frontal cone
is a *directional* answer: the player must bank to get behind. Contract 1 is satisfied
because a Facet is *itself* a surface — its plate is a bankable wall for the purposes of
arrival (not damage). Contract 2 is satisfied by the fact that Facet never touches the floor.

**Kill window.** The back. A rear hit does double and *stuns its slew for 40 ticks*, which
means **the correct play is a two-bank chain**: bank off the plate, land behind, cut, and its
40-tick stun gives the player the exit. Facet is the archetype that *requires* the rally to
master and permits it to none.

**Teaches.** Directional shields exist, and the answer to a shield is geometry, not force.

**Debut.** L5 — the level that also debuts the brake (M4). Deliberate pairing: the player
learns two kinds of "surface that denies you" in one level, one neutral, one hostile.

---

### 3 · SPINDLE — *the zone*

```
        ╱▁▁▁▁▁╲
        │ ◜◝ │        ← iris rotates; the gap in the ring is the only safe side
        │ ◟◞ │
        ╲▁▁▁▁▁╱
     ┄┄┄┄┄┄┄┄┄┄┄┄┄┄     ← rotating ring, drawn as a broken annulus
```
**Silhouette.** A **vertical spindle** — a tall lozenge with a rotating annular ring around
it. The ring is drawn as a *broken* circle with one or two gaps, and the gaps are the safe
lines. Reading a Spindle is reading where the breaks will be, not where the ring is.

**Movement.** Stationary. It does not chase, it does not flee. Its only movement is the
ring's rotation (**9°/tick**, constant) and a slow vertical bob (± 30 px, 120-tick period)
that shifts the ring's coverage. It is the game's *clock* — a Spindle is a metronome the
player must route around.

**Attacks.**
| Attack | Tell | Lock | Active | Recover | Shape |
|---|---|---|---|---|---|
| **Ring** (continuous) | — | — | continuous | — | annulus, 140–190 px radius, damaging on the band |
| **Bloom** (pulse) | 20 | 10 | 14 | 44 | the ring *expands* to 260 px and shrinks back |
| **Lance** (from L7) | 24 | 12 | 18 | 40 | a 40 px beam from the iris along its facing |

**Physics contract.** Contract 2 is the binding one: a Spindle's ring is *zone on the floor*
when its bottom arc is low. Spindles are therefore **budgeted** — never two within 400 px,
and a level validator rejects any placement whose ring leaves a floor gap < 3 W. Contract 3
is satisfied because the ring is static geometry (it rotates on a fixed period); a player can
*see* the gap a full rotation ahead.

**Kill window.** The iris. The body is 26 px and takes damage only when the ring's gap faces
the approach — so the player must arrive *through the gap* and cut inside. This makes
Spindle the archetype that trains **timing a launch**, which is the one pure-timing skill the
game can ask fairly because it is a *periodic* rhythm, not a reaction.

**Teaches.** Some enemies are terrain. You route around them, and the route is on a clock.

**Debut.** L7, paired with the spring (M7): the first level with a second storey, and the
first level where the obvious path is a timed one.

---

### 4 · TETHER — *the hunter*

```
              ╱▔▔╲
             │ ◎ │      ← single eye, tracks; the tail is the threat
        ╲____╱▁▁▁▁╲
          ╲▁▁▁▁▁▁╱
        ⇢ ⇢ ⇢ ⇢ ⇢ ⇢    ← the sight: hairline, terminating in a dot on the surface
```
**Silhouette.** A compact head with a **long, articulated tail** that trails behind it. The
tail is drawn as 6–8 segments with decreasing width, and **it is the telegraph carrier** —
the sight emerges from the tail tip, not the head, so the enemy's body tells you where the
threat is aimed independently of where it is looking.

**Movement.** The only **true flier** in the roster. It drifts toward the player at 5 px/tick
with a 90-tick lag (it chases where you *were*), and it keeps a **220–300 px orbit** — close
enough to threaten, far enough to be a target. It cannot be outrun on the ground and cannot
be out-turned in the air, so it is the archetype that punishes *idling*.

**Attacks.**
| Attack | Tell | Lock | Active | Recover | Shape |
|---|---|---|---|---|---|
| **Lash** (sight) | 24 | 12 | 16 | 34 | sight from tail to first surface; the *line itself* is damaging while active, 8 px wide |
| **Reel** (from L10) | 18 | 10 | 90 | 30 | a slow tether that drags the player 60 px — no damage, but it interrupts a line |
| **Shed** (from L11) | 12 | 6 | 20 | 46 | drops the tail as a temporary 3-segment hazard when killed |

**Physics contract.** Contract 3 is *written for Tether and it must obey it exactly*: the
Lash sight locks to a line in world space, and if the player moves out of it, **the Lash
still fires down that line and hits nothing.** This is critical — a lash that re-aims is a
tracking attack, and a tracking attack against a Committed player is a guaranteed unfair hit.
The sight's *dot on the wall* is the promise: "this line, here, now."

**Kill window.** In flight, any side. It dies in two hits and its tail segments break off one
per hit — so its silhouette **degrades visibly** as it weakens. That is the health bar, and
it is the first time the game shows damage on a body rather than in a HUD.

**Teaches.** You can read a threat's *line* and step off it. This is the single most
transferable skill in the game, and it is the reason Tether debuts in the same act as the
angled face (L10): both are about *vectors* rather than *positions*.

**Debut.** L10.

---

### 5 · PISTON — *the commitment*

```
     ▕█████████▏      ← flat, wide, heavy; the heaviest contour in the game
     ▕█  ▁▁▁  █▏
     ▕█████████▏
        ┃ ┃ ┃         ← three legs; it settles before it rises
```
**Silhouette.** A **rectangular slab** with a horizontal top edge — the only enemy with a
flat top, which reads as "you can stand on me" and is a lie. Its legs are thin vertical lines
that *compress* during the tell, so the tell is legible as a *squash*, not a colour.

**Movement.** Slow (3 px/tick), ground-bound, and it **walks rather than strafes** — it
picks a floor lane and commits to it, so its path is predictable and its *body* is a hazard,
not its attacks. It is the roster's only area-denial-by-mass enemy.

**Attacks.**
| Attack | Tell | Lock | Active | Recover | Shape |
|---|---|---|---|---|---|
| **Slam** | 26 | 12 | 18 | 50 | shockwave zone, 200 px radius, on the floor, for 26 ticks |
| **Seam** (from L10) | 20 | 10 | 60 | 40 | a vertical 60 px column at the player's *locked* x — a wall you must not be behind |
| **Crush** (boss support, L12) | 32 | 14 | 24 | 60 | two slabs closing; the gap is the door |

**Physics contract.** Piston is the archetype that **tests Rule C1**. Its Slam zone sits on
the floor and covers 200 px, which on a 1 330 px view is 15% of the width — so the escape is
*always* a launch, and the launch must be possible from where the player is standing. The
level validator therefore requires: **any Piston placement must leave ≥ 3 W of open floor
within 280 px of every floor point inside its zone.** In practice this means Pistons live
near walls, and their zones push the player *toward* the wall — which is the setup for a
bank. That is the whole design: **Piston's attack is a bank prompt.**

**Kill window.** While *settling* (50-tick recover), its top face is open and its legs are
extended: three hits from above. From the side, it is armored (1 damage, no stun). So the
answer is height — and height costs a floor kick, which is exactly the resource its zone is
trying to deny. This is the tightest resource loop in the roster.

**Teaches.** Committing to an attack has a cost. And: the way to beat a floor enemy is to
leave the floor.

**Debut.** L10, in the "living table" level, as the moving piece.

---

### 6 · BLOOM — *the saturation*

```
          ╱╲  ╱╲
        ╱  ╲╱  ╲
       │   ◆◆   │     ← a lattice of small nodes; each node is a projectile source
        ╲  ╱╲  ╱
          ╲╱  ╲╱
```
**Silhouette.** A **radial lattice** — a hexagon of small nodes with a hollow centre. The
hollow centre is the tell that it is fragile; the nodes are what shoot. It is the busiest
silhouette in the roster, deliberately, because it is the only enemy that fills the screen
with *projectiles* rather than zones.

**Movement.** Drifts on a slow lissajous around a home point (± 200 px, 300-tick period),
never approaching. Its position is *decorative*; its **lattice pattern** is the content.

**Attacks.**
| Attack | Tell | Lock | Active | Recover | Shape |
|---|---|---|---|---|---|
| **Spore** (burst) | 18 | 8 | 40 | 60 | 6 nodes fire sequentially, 90 px apart on the floor — a *staircase of gaps* |
| **Weave** (from L11) | 22 | 10 | 3 × 40 | 50 | three staggered lattice passes; the gaps move sideways |

**Physics contract.** Bloom is the archetype most at risk of violating Rule C1, because
projectiles can fill a corridor. The contract is therefore arithmetic: **the union of all
spore trajectories must leave a ≥ 92 px (2 W) gap on every floor line and every reachable
air line**, and spores may not spawn within 60 px of the player. Its burst is *sequenced* —
never simultaneous — so the gap is always moving rather than closing.

**Kill window.** The hollow centre. Any approach angle, one hit — it is the roster's glass
cannon. But its node ring intercepts: a hit that passes *through* a node is eaten. So the
kill window is a 26 px hole, and thread-ability matters more than damage.

**Teaches.** Precision threading at range, and that a *sequence* of gaps is a route.

**Debut.** L11 — the mastery level — because it is the only enemy that is purely about
reading a route, with no timing and no shield.

---

### 7 · THE WARDEN — *the boss*

The Warden is not one body. It is **three acts of one machine**, and its identity is the
brief's most demanding ask: an enemy that changes the *level* rather than the fight.

**Silhouette.** A tall **monolith** — a 120 × 240 px slab with a vertical seam down the
middle, and a single large lens at the top third. The seam is the damage channel: **the
Warden only takes damage when the seam is open**, and the seam opens as its acts progress.
Act I: a hairline. Act II: a 40 px gap. Act III: the two halves separate and the fight
becomes two bodies. Its outline is the **thickest in the game (2× the boss base)**, and it is
the only enemy allowed to draw a second inner outline — the inner line is the "seam" and it
thickens as the fight proceeds. **The player's sense of progress is the seam opening.**

**Act I — the Gate (L4).** The Warden stands on a 1 K pillar and *denies the top half of the
level* with a slow horizontal sweep. Attacks: **Sweep** (28/14/30/60 — a beam across the
roof), **Drop** (24/12/18/70 — a single falling slab, 140 px, telegraphed by the seam
flashing). Teaches: reach a high target while a low threat is running. HP 10.

**Act II — the Lid (L8).** The Warden *removes a surface*: it drops a plinth ceiling that
seals the level's roof for 200 ticks. Attacks: **Seal** (32/16/200/90), **Piston call**
(summon a Piston in the pit), **Sweep** (as Act I, faster). Teaches: the floor is not
always there, so the escape must exist above. HP 12.

**Act III — the Table (L12).** The two halves separate and become **two independent 60 × 240
bodies** that orbit each other with a 220 px gap. Attacks: **Chorus** (both halves fire a
crossing pair of sights — the safe lane is the one that is *not* swept), **Crush** (the gap
closes to 92 px on a 40-tick period — the only moment the seam is cuttable), **Seal**
(no floor for 60 ticks, twice). HP 16, then a 30-tick **finale** in which the arena floor is
*replaced by the break seam* and the player must hold a line while it closes (§5.2).

**Physics contract.** The boss is where the game is allowed to be *hard* but not *unfair*,
and the guarantee is structural rather than arithmetic:

* **Every Warden attack is a surface denial, never a body denial.** It never chases. It
  removes a region and waits. That means every attack is readable from the *level*, not from
  the boss's animation, and a player who has learned the level can predict it.
* **The seam-opening is a guaranteed window.** Each act transition leaves the seam open for
  80 ticks with no attacks. This is *grandfathered*: no attack may overlap it.
* **No phase may start while the player is airborn** — the transition waits for a floor
  touch, so the player always enters each act with full agency.

**Teaches.** That the final exam is not reflexes. It is the whole language of the game:
surfaces, lines, denial, and the decision of where to stand when nowhere is safe.

## 3.6 Enemy ↔ level: the placement grammar

Enemies are not sprinkled onto levels. Each archetype has a **habitat**, and the level's
geometry is built *around* its habitat. This table is the actual level-editing rulebook.

| Archetype | Lives | Needs | Forbidden |
|---|---|---|---|
| Fang | floor, near walls | a straight charge lane ≥ 300 px | open centre of a Motif 1 (it must be avoidable by kicking) |
| Facet | ½ K – 1 K, near a wall | a wall within 250 px on its *back* side | the middle of open air (no wall to bank off) |
| Spindle | ½ K, floor ring | ≥ 3 W of floor gap in its ring at all times | within 400 px of another Spindle |
| Tether | 1 K – 2 K, open air | a line of sight to ≥ 2 surfaces | inside a pocket (no escape) |
| Piston | floor, near a wall | ≥ 3 W open floor within 280 px of its zone | under a roof < 1 K (no launch room) |
| Bloom | 1 K, off-axis | a clear arc of ≥ 400 px | inside a Motif 5 gate (fills the gap) |
| Warden | the level's top band | the level's geometry to be *about* it | always the last thing placed |

**Composition rule (the "band" rule).** A level's bodies occupy **at most two altitude
bands**, and the bands must be adjacent (0–½ K and ½ K–1 K, or ½ K–1 K and 1 K–2 K). A level
with enemies in all three bands reads as noise, because the player can only look at one
altitude at a time. This is the composition equivalent of Rule D1 (one axis per level).

**Composition rule (the "anchor" rule).** Every level must contain **one static, non-hostile
landmark** the player can orient from: a distinctive plinth, a spring, a column. Orientation
in a wall-rebound game is hard; a fixed landmark is worth more than a minimap.

## 3.7 Art direction — thick outlines and the shape language

The brief asks for detailed visuals with thick outlines. Thickness is not decoration in this
game; it is **the primary readability channel**, because at 42 px/tick the player's eye has
~30 ms of dwell on any body. Colour is unreliable (six scenes, six palettes, one of them
screen-filling). **Contour survives every palette.** So the art rules are written as
*contour rules*.

### 3.7.1 The weight ladder

Nine strokes, and every stroke in the game is one of them. Weights are in *design px at 1×
camera zoom* — i.e. at the default framing, an on-screen pixel.

| Token | Weight | Used by |
|---|---|---|
| `hairline` | 1.0 | sights (T3), HUD ticks |
| `detail` | 1.5 | interior facets, eye sockets, plate hatching |
| `zone-edge` | 2.0 | AoE borders (T4) |
| `body` | 3.0 | **all normal enemy silhouettes** |
| `hit` | 3.5 | the same body on the tick it deals damage |
| `shield` | 4.5 | shield fronts (T5) — the only stroke above body weight on a non-boss |
| `elite` | 5.0 | elite/boss silhouettes |
| `boss` | 7.0 | the Warden's outer contour |
| `frame` | 8.0 | the playfield edge only |

Two rules govern the ladder:

**Rule O1 — weight is a threat class, and it never changes at runtime.** A body's outline
weight is decided at spawn by its *class*, and never animates. If the outline thickened on
attack, weight would become a tell and the ladder would stop being a *map* of danger. Damage
is signalled by **`hit` weight + a 2-tick flat flash**, not by the base weight.

**Rule O2 — the ladder must survive the worst case.** At hyper speed the camera pulls out
(§3.7.3), which scales everything down. The lightest *functional* stroke (`body`, 3.0) must
remain ≥ 1.4 screen px at maximum pull-out, so bodies still read as outlined rather than as
blobs. This is a hard constraint on the pull-out factor: **camera scale ≥ 0.47.**

### 3.7.2 The shape language — four contours, four promises

| Contour | Promise | Archetypes |
|---|---|---|
| **Wedge** (one point) | *it will move at you* | Fang |
| **Plate** (flat, wide) | *it will deny a direction* | Facet, Piston |
| **Ring** (enclosed void) | *it owns space* | Spindle, Bloom |
| **Seam** (a line through a mass) | *it is a door* | Tether, Warden |

A player who has learned four shapes knows what every body will do before it moves, in a
scene they have never seen, in a palette they have never seen. That is the entire value of
committing to a shape language, and it is why **the roster may not grow past seven without
adding a fifth promise** — a rule worth writing down so content does not drift.

### 3.7.3 Making thickness survive motion

Thick outlines are easy to author and easy to lose. Three mitigations, all cheap:

1. **Constant screen-space weight.** Stroke weights are converted at draw time to screen
   space (`weight / cameraScale`), so pull-out does not thin them. This is the single most
   important line of the art implementation, and it directly contradicts the shipped
   approach — the current enemy stroke is `lineWidth = 0.29 × size`
   (`src/art/splatr-art-engine.js`), i.e. *size-relative*, which means a pulled-out camera
   thins every body. It must become a screen-space constant per class.
2. **Silhouette-first motion smear.** During a body's active window, draw a ghost of its
   silhouette at the `hit` weight, offset along its velocity by 6 px, at 30% opacity. This
   makes fast bodies read as *fast* without ever thickening the outline they'll hit you with.
3. **Two-tone fills, never gradients.** Each body is a flat mid-tone plus one dark facet.
   Gradients collapse at speed; two-tone reads at any scale. Reserve the accent colour for
   **eyes, seams, and tells only** — so "accent" always means "danger or intent", never
   "decoration".

### 3.7.4 The damage channel

One rule, applied everywhere:

> **Damage is the only thing in the game that is allowed to be pure, saturated, and outside
> the scene palette.**

The scene palettes (twilight/neon/ember/manga/synth/void) share a muted base. Damage — and
only damage — uses a single reserved hue that no scene may use. That makes "did I get hit"
unambiguous across all six scenes, and it makes the reserved hue itself a *warning* when it
appears in a telegraph.

## 3.8 Combat balance — the numbers that make it fair

Three currencies and their invariants. These are asserted by the fairness harness in Part 4.

| Currency | Shipped value | Design intent |
|---|---|---|
| **Player invulnerability** | 132 ticks (`src/pace.js`) | generous, and it *defines* Contract 4 (one hit per exchange). Keep. |
| **Enemy hit points** | 2 (grunt) to 16 (boss) | two hits means "one mistake is survivable". Never 1 for a non-projectile body. |
| **Exchange length** | ~19 ticks per flight leg | one T. A fight should be 6–12 exchanges, so a level's combat is **110–230 ticks** of attention, well under a 3-minute level. |

**The balance laws.**

*B1 — the two-hit rule.* Every non-boss body dies in exactly **two** clean hits with the
starter weapon. Three would make the fight a chore; one would make it a coin flip.

*B2 — the no-trade rule for elites.* Elites must never be killable by trading. A player at
1 hull must be able to beat any elite without taking a hit — which means every elite needs at
least one **nullified** attack (something the player can *stand through*: a shield front, a
closed seam). Nullification is the escape valve that makes "never unfair" true for a player
on their last hull.

*B3 — the escalating cost, not the escalating count.* Difficulty rises by making the
*answer* harder to execute (narrower bank angle, shorter window), never by adding bodies.
The body budget is capped at 12 for the whole 12-level scene; the count curve in the build
plan (7→34 threat budget) should be read as **answer complexity**, not crowd size.

*B4 — one new thing dies in the level that taught it.* Every time a mechanic is taught, the
level ends with the player killing a body *with* that mechanic. L3 ends on a ceiling kill.
L7 ends on a spring kill. L9 ends on an angled-face kill. The last act of a teaching level is
its exam, and the exam is a kill.

---

# Part 4 — Fairness, Defined Operationally

"Never unfair" is the acceptance criterion, so it needs a definition that can *fail*. This
part gives one, plus the instrument that measures it.

## 4.1 The three unfairnesses

There are exactly three ways a ricochet game can cheat a player, and every real bug is one of
them.

| Unfairness | What it is | Test |
|---|---|---|
| **U1 — The Unanswerable** | an attack that resolves against a Committed player on a line with no ≥ 2 W gap | trace every flight leg; assert a gap exists on the resolution line |
| **U2 — The Unreadable** | an attack whose tell began while the player could not see it (off-screen, occluded, or during a screen-wide flash) | assert every damaging attack's tell start is on-screen and un-occluded, or ≥ 36 ticks |
| **U3 — The Unrecoverable** | a state from which no exit exists (a pocket, a floor-denial overlap, a shield facing every side) | assert reachability: from every reachable cell, an escape exists within 40 ticks |

Those three map one-to-one onto the commitment triangle's failure modes: Unanswerable breaks
Commit, Unreadable breaks Ground, Unrecoverable breaks Bank.

## 4.2 The fairness rubric — a level fails if any row fails

Each row is a *gate*, not a score. A level is shippable or it is not.

| # | Gate | Threshold | Measured by |
|---|---|---|---|
| F1 | concurrent wind-ups near the player | ≤ 2 within 420 px | mark ledger |
| F2 | same attack repeated | ≥ 18 ticks **and** ≥ 520 px apart | attack log |
| F3 | damage ticks per exchange | ≤ 1 | hull log vs arrival log |
| F4 | off-screen spawns | 0 | spawn log vs camera rect |
| F5 | hazard lifetime after owner dies | ≤ 12 ticks | entity log |
| F6 | floor denial, continuous | ≤ 20 ticks; union gap ≥ 3 W | zone raster |
| F7 | debut clearances | 400 px clear, 60 quiet ticks, +24 tell | debut script |
| F8 | turn budget per exchange | ≤ 3 direction changes forced | path analysis |
| F9 | escape reachability | 100% of reachable cells, ≤ 40 ticks | flood fill on the collision map |
| F10 | tell ≥ lock by visibility class (§3.3.1) | exact | mark ledger |
| F11 | boss phase transitions while airborne | 0 | state log |
| F12 | required gap vs approach distance (§2.4 G1′) | `w ≥ 2(0.105d + 43)` | geometry validator |
| F13 | any attack with no named state-native answer | 0 | design review, then asserted via F9 |

Thirteen gates. The build plan's F1–F13 overlap but are *enemy*-focused; these are
*level*-focused. The union of both sets is the fairness contract, and where they conflict,
**F9 and F12 win** — geometry beats behaviour, because a bad layout can make a fair enemy
unfair and a good layout can rescue a clumsy one.

## 4.3 The trace harness (design spec)

A level is "fair" if a **bot** can clear it. The harness, described as design rather than
code:

1. **The bot has human limits.** 250 ms reaction, aim resolution ±6° (the assist cone),
   no lookahead beyond the current screen.
2. **The bot plays 20 seeds per level**, three policies: *greedy* (always attack),
   *cautious* (only grounded attacks), *expert* (rally route).
3. **Pass conditions:** greedy clears within p50 of the level's target time; cautious never
   takes more than 1 hit per level; expert finishes under the level's par.
4. **The trace is the artefact.** Every failure is a timestamped frame where the bot was hit
   by something it could not have seen, or trapped in a state it could not leave. Failures
   are reviewed as *design* bugs even when the code is correct.

The important claim: **the bots encode the fairness argument, not the balance.** A level
that passes three policies of bot is fair; a level that only the expert clears is not hard,
it is unfair with a high ceiling.

## 4.4 What is allowed to be hard

Fairness does not mean gentle. The following may be brutal, and *should* be:

* **Rhythm.** Spindle's ring is a metronome; missing the gap is the player's timing, and the
  rhythm is visible a full rotation ahead.
* **Length.** A long rally route is allowed to require 8 perfect banks — the player can *see*
  the whole route before starting it, and can bail to the intended route at any bank.
* **Speed.** Hyper is dangerous by design and never required.
* **Precision.** Optional mastery routes may demand sub-2 W threading (§2.4) — being
  optional is the license.

The line is: **harsh consequences for a visible risk are fair; harsh consequences for an
invisible one are not.** A player who dies to a seen Spindle ring says "I mistimed it." A
player who dies to a plinth in the dark says the game is broken. The whole document is
oriented toward moving deaths from the second sentence to the first.

---

# Part 5 — The Dimension Break, Playable

The brief is explicit: the break must be a *playable* transition, and it is the thing that
carries the player into a new scene with new mechanics. The build plan's break is 240 ticks
of choreography with one input (a choice beat). That is **too passive for the brief**. Here
is the revision.

## 5.1 What the break must accomplish

Six jobs, and a cutscene can only do the first:

1. **Celebrate** — the 12th level must feel *finished*.
2. **Reset** — the player must be given back their resources in a legible way.
3. **Teach** — the new scene's signature mechanics must be *felt*, not read in a tooltip.
4. **Reward** — the performance across the whole scene should pay out here.
5. **Pace** — a breath between two scenes, because a 12-level scene is long.
6. **Narrate** — the world must change in a way the player caused.

## 5.2 The break as three movements

The break stays **240 ticks** (matching the build plan's `BREAK_BEATS [1,59,60,80,40]`) but
the beats are re-authored so the player is *flying* for 120 of them.

| Beat | Ticks | Mode | What happens |
|---|---|---|---|
| **B0 — The Land** | 1 | auto | The killing blow on the Warden lands in slow-motion, the cube stays planted. The scene's palette drains to two tones. **First and only time the cube is still.** |
| **B1 — The Seam** | 58 | **playable** | The arena **cracks along its geometry**: the level's own walls become the seam. The cube is thrown into hyper (`280`) and the player banks off the *breaking* pieces, which are arranged in a forced one-way corridor. **The player is flying the seam.** No enemies. The surface laws still apply — this is a parkour corridor made of the level they just beat. |
| **B2 — The Choice** | 60 | **playable, optional input** | The corridor forks: **CUT THROUGH** (a tight, bright line — +12 score, +1 hull) or **REST** (a wide, slow line — no bonus). Both are flyable; the choice is a *risk statement*, and it is the only mid-break input. |
| **B3 — The Wipe** | 80 | **playable** | The old scene tears away in bands. The player is still flying, but now the *new* scene's signature element is already present in the corridor — the foundry's piston, the manga's speed lines, the void's absence of floor. **This is the teaching beat: the new mechanic is in the break before it is in the level.** |
| **B4 — The Arrival** | 40 | auto | The cube falls into the new arena, lands, and the camera pulls to the scene's establishing shot. New HUD tint, new palette, level 1 of the new scene. |

**The skip.** Any input during B1–B3 skips to B4. The skip is *not* a fail — the bonuses are
kept if the beat was already touched. Accessibility: the break is fully skippable, and the
new scene's mechanic is re-taught in the level that follows anyway (B3 is a bonus, not the
only teacher — this keeps the "must be playable" requirement from becoming a trap for
players who cannot fly it).

## 5.3 Why this is the right shape

* **It is the tutorial for the new scene.** B3 places the new mechanic in a place where
  failure costs nothing (no enemies, no score loss) — the same reason good games put a new
  verb in a safe corridor before the first fight. This is the *single highest-value design
  idea in this document*, because it solves the "each scene brings new mechanics" problem
  without a text box or a wall of tooltips.
* **It uses the surface laws as story.** The seam is made of the level's own walls because
  the walls are the game's language. The player's last act in a scene is to *bounce through
  it*.
* **It is the reward.** +12 score for CUT THROUGH is small; the real reward is that the
  whole break is a *free* parkour corridor with no fail state — the only place in the game
  where the player can take risks with zero cost. That is why it works as celebration.
* **It is short.** 4 seconds of choreography plus 2 seconds of flying. A scene transition
  that takes 20 seconds is a scene transition the player resents on the third scene.

## 5.4 Scene identity — new mechanics per scene

Each scene's signature must be a **new interaction with the surface laws**, not a new
colour. Six scenes, and the six laws are exactly enough:

| Scene | Signature | Which law it extends |
|---|---|---|
| **Twilight** (1) | the masters: floor, rail, ceiling, brake. No gimmick — it is the tutorial scene. | foundation |
| **Tokyo/Neon** (2) | **moving rails** — neon signage that slides horizontally; the bank vector is now relative to a moving surface | The Turn (sides) |
| **Foundry** (3) | **the floor moves** — conveyor grates and pistons; the kick still gives 640 px, but the *floor line itself* travels | The Reset (floor) |
| **Manga** (4) | **speed lines** — authored one-way accelerators drawn as panel gutters; the level *pushes* you along a legal line | The Mirror (ceiling) |
| **Synth** (5) | **removable rails** — walls that flicker out on a period; routing must account for a surface that is not there | The Brake (solids) |
| **Void** (6) | **no floor** — the final scene removes the universal escape; the cube must be kept alive by springs and anchors alone | all four, inverted |

That is a genuinely escalating curriculum: each scene takes one law and makes it *unreliable*.
And it culminates exactly where it should — the void removes the floor, which Consequence A
says is the only lift, so the final scene is the only one where the player must survive
without the thing the whole game is built on.

## 5.5 Scene 6 and beyond

After the void, the loop does not end — it **wraps**. Scene 7 is "Twilight, fractured": the
same six signatures, remixed, with the enemies' second verbs active from level 1. That is the
endless tail, and it is cheap to build because it is the same kit with a new composition
grammar. **The 12-level arc is the promise; the remix scene is the reason to keep playing
after it.**

---

# Part 6 — What This Changes in the Build Plan

The build plan is not wrong; it is *thinner* where this document is specific. Six deltas,
each measurable.

| # | Build plan said | This document says | Why |
|---|---|---|---|
| 1 | fair gap = 76 px, flat | `w ≥ 2(0.105d + 43)`, distance-scaled, and gaps enter from rebounds | §2.4 — 76 px is fair only from ~110 px of approach |
| 2 | unit "ku" = 640 px + "hops" of 320 px | one ladder: 0 / ¼K / ½K / K / S (0/160/320/640/1 167) | §2.2 — two units invited drift; the build plan had to be patched three times |
| 3 | no angled surfaces | 45°/30°/60° faces as the L9 twist | §2.5 — without them the game has no converter, and "verticality" stays a lie |
| 4 | Dimension Break = 240 ticks of choreography + 1 choice input | 120 of those ticks are flown; the new scene's mechanic appears in B3 | §5.2 — the brief requires a *playable* transition |
| 5 | enemies: 8 kinds from the existing palette + new roles | 7 archetypes, each owning one cell of the commitment triangle | §3.2 — a taxonomy, so the roster cannot drift into "more of the same" |
| 6 | art: thick outlines as a parameter | a nine-step **weight ladder** that encodes threat class, in screen space | §3.7 — a parameter gets lost at 3× pull-out; a ladder is a rule |

Three things the build plan got *right* and this document keeps verbatim: the **12-level
cadence with two plateaus**, the **store-world removal with a refund ledger**, and the
**13-gate fairness discipline**. The rest of the build plan (save migration, chunks, tests)
is engineering and stands unchanged.

---

# Part 6b — Appendix: verified constants

Every number this document reasons from, with where it lives. Anything not in this table was
derived *from* these, and the derivation is shown.

## 6b.1 Motion

| Constant | Value | Source | Derivation / note |
|---|---|---|---|
| `MAX_SPEED` | 42 px/tick | `src/movement-model.js` | |
| `MOVEMENT.floorKick` | 22 px/tick | `src/physics.js:491` (`trampolineVy`) | **fixed** — ignores arrival speed |
| gravity | ≈ 0.378 px/tick² | `src/physics.js` | gives rise = `v² / (2g)` |
| kick rise **K** | **640 px** | `22² / (2 × 0.378)` = 640.2 | the game's unit of height |
| spring rise **S** | **1 167 px** | `(22 × 1.35)² / (2 × 0.378)` | the only thing above a kick |
| full-launch apex | **2 333 px** | `42² / (2 × 0.378)` | nothing may require it |
| `RESTITUTION` (ceiling) | **0.9** | `src/physics.js` | 10% loss, direction kept |
| `wallKeep` (sides) | **0.85** | `src/rebound-response.js` | 15% horizontal loss |
| side vertical law | `y > 0 ? 0.96y − 4 : min(y, −4)` | `src/rebound-response.js` | **a fall stays a fall** |
| `wallHop` | 4 px/tick | `src/rebound-response.js` | |
| side vector cap | **320** | `src/rebound-response.js` | = `MAX_PINBALL_SPEED` |
| `ARRIVE` dead band | **8** px/tick | `src/physics.js` | below this, nothing registers |
| `wallIgnore` | **8** ticks | `src/physics.js` | stops a double-bank on one surface |
| `bankCool` | **24** ticks | `src/run.js:2604` | 0.4 s — an entry has to cost time |
| `floorIgnore` | ~12 ticks | `src/physics.js` | the floor's own dead band |
| solids restitution | **0** | `src/levels.js` / `catchCrossing` | the Brake |

## 6b.2 Rally, hyper, and the ceiling

| Constant | Value | Source | Note |
|---|---|---|---|
| `RALLY_CEIL` | **58** | `src/run.js:118` | bounds the ordinary ratchet |
| `MAX_PINBALL_SPEED` | **320** | `src/physics.js:26` | SHATTERED / vector cap |
| bank reward | **1.14×** | `src/run.js:2593` | **only** amplifier in ordinary play |
| rally ratchet | **+1.6** / bank | `src/run.js:2626` | |
| rally bleed | **−0.22** / tick | `src/run.js:2814` | ≈ 7.3 s to fall 58 → 42 |
| hyper speed | **280** | `src/run.js` `HYPER` | ≈ 4.7 ticks across a view |
| hyper `reboundCap` | **1.35** | `src/run.js` | boom ceiling, one use |
| hyper boom | spent on first contact | `src/run.js:2579` | |
| hyper bank multiplier | **1.0** | `src/run.js:2591` | "a turn, not a motor" |
| hyper ceiling bleed | **0.6** / tick | `src/run.js:2800` | back to 280 |

## 6b.3 Player, combat, camera

| Constant | Value | Source | Note |
|---|---|---|---|
| `PLAYER_SIZE` | 46 px → **W** | `src/levels.js` | all clearance in W |
| assist cone | `cos 0.9945` ⇒ **±6.0°** | `src/run.js:841` | the aim resolution behind G1′ |
| assist range | 740 px | `src/run.js:844` | |
| invulnerability | **132** ticks | `src/pace.js:29` | defines "one hit per exchange" |
| camera scale, worst case | must be **≥ 0.47** | §3.7.1 Rule O2 | keeps `body` 3.0 ≥ 1.4 screen px |
| view (desktop) | ≈ 1 330 × 780 px | measured at default framing | 640 px kick = 0.82 screens |
| `gentle` (debut) | **+24** ticks | `src/slasher.js:275` | kept, and generalised to new *marks* |

## 6b.4 The two places the arithmetic bites

**The aim-cone table (§2.4)** is not a guess, it is `tan 6° = 0.105`:

| d | `0.105 d` | `2(0.105d + 43)` | W |
|---|---|---|---|
| 150 | 15.8 | 117 | 2.5 |
| 250 | 26.3 | 138 | 3.0 |
| 400 | 42.0 | 170 | 3.7 |
| 600 | 63.0 | 212 | 4.6 |
| 900 | 94.5 | 275 | 6.0 |

*(This corrects the body table in §2.4, where the 150 px row read 92 px. 92 px is the
**2 W floor** — the absolute minimum, which is only fair at ~110 px of approach. Use the
column above; the 92 px figure survives as the anti-pattern floor, not as a fair-gap value.)*

**The 15% tax, compounded.** A player who banks off the same side wall repeatedly loses
`0.85ⁿ` of their horizontal speed. Four banks = **52%**. Six = **38%**. This is why the
sides are a *steering* instrument and not a travel instrument, and why a "bounce forever"
route along one wall dies on its own without any designer intervention.

---

# Part 7 — Appendix: review checklists

Short, and meant to be used on every level before it ships.

## 7.1 Level review (10 questions)

1. Which single axis does this level raise? (If two, split it.)
2. What is the intended route, and can I fly it at base speed?
3. What is the mastery route, and can I *see* it from the intended route?
4. Does every required gap satisfy F12 (§2.4)?
5. Does every required gap have a bankable surface within 250 px of its mouth?
6. Are the bodies in at most two adjacent altitude bands?
7. Is there one static landmark I can orient from?
8. Which archetype's *habitat* is this level built around (§3.6)?
9. Does the level end on a kill that uses the level's own new idea (§3.8 B4)?
10. If I remove the floor for 20 ticks, does the player still have an out?

## 7.2 Enemy review (8 questions)

1. Which cell of the commitment triangle does it own?
2. Which of the five marks does it use, and does it use no more than two?
3. What is its state-native answer, in one sentence?
4. Does it satisfy all five physics contracts (§3.4)?
5. Is its contour one of the four promises (§3.7.2)?
6. What is its outline weight class, and does it stay constant?
7. How does it die — and does the silhouette *show* it losing?
8. What is the trade, and is it always available (B2)?

## 7.3 The one-sentence test

If a level cannot answer this, it is not ready:

> **"Describe the moment this level is trying to produce, in one sentence, in terms of a
> surface, a line, and a decision."**

Examples that pass:

* *"You bank off the inside of the column to clear a 2 W gate you could never aim into."*
* *"You spend the last of your floor on a kick that puts you above a Piston's zone, and kill
  it on the way down."*
* *"You run the ceiling for six banks because the floor is sealed and the seam is closing."*

An example that fails: *"There are four enemies in a room."* That is a level that has not
been designed, only populated — and it is, precisely, what the game ships today.

---

*End of design document. Part 1 (surface laws) is the foundation; Parts 2 and 3 are the two
halves of the brief; Part 5 is the revision the brief demands; Part 4 is how any of it can be
proven. Nothing here is implemented.*
