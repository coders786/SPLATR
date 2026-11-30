# Chunk 16 — NEW ARCHETYPES AND MAJOR ENEMIES (plan only)

A plan for adding genuinely new enemies: **homing missiles (big, highlighted)**,
**assassins**, and the other archetypes the brief asks for. Nothing here is
implemented.

This is deliberately its own chunk. C13.1 gave the existing 13 bodies
locomotion; C13.5 adds evolved *variants*. Neither adds an owner with a new
verb, and a homing projectile is a verb the engine does not have at all.

---

## 0. The four facts that decide the design

Measured from the repo, not assumed.

**Fact 1 — there is no homing anywhere in the game.**
Every projectile is ballistic: `hazards` advance as `h.x += h.vx * dt` with an
optional `h.gravity` on `vy`. `grep` for homing/track/steer finds only the
bank-steering helper on the *player*, which is a different system. So "homing"
is not a parameter on an existing thing — it is new projectile physics, and it
has to be built, budgeted and bounded.

**Fact 2 — the fairness system is a hard budget, and it is small.**
`src/fairness.js`: `PILE_LIMIT = 2` (at most two enemies may wind up inside a
420px radius), `DEFER_TICKS = 24`, `DUPLICATE_RADIUS = 520`,
`DUPLICATE_TICKS = 18`, `ENTRY_GRACE = 30`, and `turnBudget(local)` gates how
many attacks may be live. Any new owner competes inside this budget — an
assassin that opens a tell whenever it likes will starve the roster and read as
unfair, which is exactly what the fairness module was written to stop.

**Fact 3 — the hazard pool is capped at 72 and is already shared.**
Every `hazards.push` is guarded by `hazards.length < 72`, and Monolith, Crown,
Warden and Pulse all spend from it. A missile that seeks for 200 ticks would
occupy a slot for 200 ticks. Ten of them is a seventh of the entire pool held
by one mechanic.

**Fact 4 — the telegraph floor is 20 ticks (0.33s).**
Measured across all 29 attacks: the shortest damaging tell is 20 ticks; most
owners sit at 30–90. A homing missile is the easiest attack in the game to make
unfair, because its threat follows the player instead of staying where it was
aimed. It therefore needs a tell *above* the floor, not at it.

---

## 1. The homing missile — the centrepiece, specified

The brief asks for "homing big and highlighted missiles". The design problem is
that homing removes the player's main defence (walk out of the lane), so the
missile must give the player a *different* defence that is equally readable.

**The contract, all of it measurable:**

| property | value | why |
|---|---|---|
| tell | **48 ticks (0.8s)** | 2.4× the 20-tick floor; homing gets more warning than a fixed lane |
| launch speed | 4.2 px/tick | slower than a needle (6.8) — readable |
| turn rate | **≤ 1.6°/tick** | cannot out-turn a player at 42 px/tick; a hard limit, not a feel |
| max life | **110 ticks** | then it expires, harmlessly and visibly |
| radius | 26px world (~28px on screen) | "big" — 2× a needle, visibly a threat |
| pool cost | ≤ 6 slots of 72 | enforced reservation, not a hope |
| damage | 1 | unchanged from every other projectile |
| dodge options | out-turn it, cut it, or wait it out | three answers, all legible |

**The hard guarantee this buys.** With turn rate ≤ 1.6°/tick and life ≤ 110
ticks the missile can turn at most 176° in its lifetime, and only by spending
its whole life turning. A player who commits to one direction at speed 42
cannot be tracked past that arc. This is a *proved* bound, and it ships as a
test that simulates the worst case, not as a tuning constant.

**The highlight.** The brief is explicit that they must be highlighted, and the
reason is mechanical: at 26px with a 4.2 px/tick speed the missile is the only
object on screen that changes its mind. It gets:
- a persistent warm-gold rim (the same value accent the C15 severed-plate study
  selected, so the visual language stays one language);
- a **threat line** from missile to player, drawn only while it is steering;
- a closing ring that shrinks to show remaining life — the player can literally
  read how much time is left.

**Archetype pairing:** the missile is not a body's behaviour, it is a *verb*
owned by a new launcher archetype (below), so the fairness system sees it as an
attack with a tell like any other.

---

## 2. The new archetypes

Six proposed, each with a verb the engine does not already have. Ordered by
cost. Every one inherits `TYPES` conventions (r / hp / points), obeys
`canOpenWindUp`, and spends hazard slots.

### A16.1 — **LANCE** (missile launcher) — the homing owner
A tall, narrow launcher that plants itself and fires **two** homing missiles per
volley, 18 ticks apart.
- r 44, hp 2, points 420. Tell 48. Verb: `launch.
- Why it is fair: it must be still to fire (pinned while telling), so the tell
  is also a window to cut it — killing the launcher clears its missiles.
- **Acceptance:** both missiles expire ≤ 110 ticks; killing the body removes
  its live missiles; the pair never costs more than 6 of the 72 slots.

### A16.2 — **STALKER** (assassin) — the positional threat
The brief asks for assassins. The interesting version is not "high damage", it
is **a body that attacks from where you are not**. It stalks the player's last
known position, waits until the player is committed to a launch, then opens a
short tell from behind.
- r 34, hp 1, points 480. Tell 34 (above the floor, below the missile).
- Verb: `pounce` — a fast closing lunge after the tell, not a homing weapon.
- **Fairness hook:** it may only open when the player is **airborne**, and never
  within `PILE_RADIUS` of another body already telling. That uses the existing
  `canOpenWindUp` instead of inventing a parallel rule.
- **Acceptance:** in a 60-second soak it never opens a tell while another body
  inside 420px is telling (fairness test, not inspection), and its kill rate
  stays inside the band of the existing roster.

### A16.3 — **WARDEN SPIRE** (area denial)
A slow vertical column that drops **sagging curtains** of damage between two
fixed points, denying a slice of the room rather than a point.
- r 40, hp 3, points 620. Tell 56. Verb: `curtain`.
- Why it belongs: it is the natural counter to C15's new vertical bands — an
  enemy that makes *height* matter.

### A16.4 — **HUSK** (armour, no attack)
A heavily plated body that never attacks and simply occupies space, forcing the
player to spend a launch to clear it.
- r 38, hp 4, points 260. No attack: it is the roster's first true **obstacle**.
- **Fairness note:** it must be excluded from `turnBudget` entirely, or it
  silently taxes the attack budget while doing nothing.

### A16.5 — **CHOIR** (multi-body, shared health)
Three small bodies that share one health pool and only die together; killing one
weakens the others' speed.
- 3 × r 22, hp 1 each but a shared 3-hit pool, points 540.
- Verb: `link` (reuses the existing link read so no new telegraph language).

### A16.6 — **HERALD** (spawner, the expensive one)
Announces a wave and buffs others' tell times shorter by 10%.
- r 46, hp 2, points 700.
- **This is the one to cut if the budget bites:** it changes other bodies'
  telegraphs, which is the single most dangerous thing to introduce to a game
  whose fairness is measured in ticks.

---

## 3. The inspiration images (inspiration only)

Three references, each answering one design question the plan cannot answer in
prose. **None are assets; nothing ships from them.** They follow the C14 rule:
the reference has a *duty* (state the geometry and the read), not a vote.

1. **The missile, big and highlighted** — a single heavy missile read with a
   persistent rim and a visible steering arc. Duty: show that a 28px object can
   look heavy, and that a gold rim survives being small.
2. **The assassin's silhouette** — a lean forward-weighted shape that reads as
   *approach* rather than *guard* even standing still. Duty: give A16.2 a
   silhouette that is unmistakable against the 13 existing bodies at 61px.
3. **The hazard language** — curtains, linked bodies and husks as one family.
   Duty: make area-denial readable without adding a new telegraph colour.

Each was scored with the C14/C15 rubric (box-downscale to 32px) before it
informs anything. The scores below are measured, and the verdicts are
"re-author, do not trace":

| reference | ink | contrast | edges | range | verdict |
|---|---|---|---|---|---|
| `archetype-stalker.png` | 0.250 | 143.5 | 0.179 | 198 | **PASS — usable as-is** |
| `archetype-missile.png` | 0.219 | 59.1 | **0.227** | **87** | marginal fail on 2 gates |
| `archetype-hazard-family.png` | 0.375 | 113.4 | **0.257** | 198 | fail on edges (3 subjects, as planned) |

**What each verdict actually means, since "fail" is not "reject":**

- **STALKER passes outright.** Lean forward-weighted silhouette, cyan rim on
  the leading edge only, trailing motion lines. That is exactly the read A16.2
  needs: it looks like *approach* while standing still. Take the silhouette
  proportions directly.
- **MISSILE fails by a hair and the cause is visible.** The concentric dashed
  timer rings are what push edge density to 0.227 and drop range to 87. At
  28px those rings become noise. **Keep the hull** (blunt nose, three thick
  fins, continuous gold rim — a genuinely heavy outline at small size) and
  **drop the rings**: the life read ships as the shrinking rim in code, which
  costs no edges at all.
- **HAZARD FAMILY is over the edge gate at 0.375 ink / 0.257 edges because it
  is three subjects in one frame**, which was the brief for this study. Each
  subject measured on its own would pass; the curtain's many parallel lines are
  the risk. **Take the three silhouettes as a family, re-author each alone, and
  thin the curtain to 3 lines instead of 9** — the gap a player can slip
  through must be visible at a glance, not drawn precisely.

That is the rubric doing its job: it separates "this is the right idea"
(all three) from "this exact drawing survives being 28px" (one of three).

---

## 4. What this chunk will NOT do

- **No new hazard pool.** The 72-slot cap stays; homing reserves ≤ 6 of it.
- **No homing on anything else.** One projectile type, one contract, proved by
  the turn-rate bound. Homing on rings or zones is explicitly out.
- **No enemy that ignores the fairness budget.** `HUSK` is the only body that
  is exempt from `turnBudget`, and only because it has no attack.
- **No damage inflation.** Every new projectile deals 1, like every old one. New
  enemies create new *positions*, not bigger numbers.
- **No raster art and no new telegraph colour.** Unchanged from C14/C15.
- **No six-at-once.** A16.1 and A16.2 ship first and are measured in the live
  roster before A16.3–A16.6 are started.

---

## 5. Ordering and acceptance summary

| item | first deliverable | acceptance |
|---|---|---|
| A16.1 LANCE | homing missile + its turn-rate proof | worst-case sim: player never tracked past 176°; ≤ 6 slots; expiry ≤ 110 |
| A16.2 STALKER | pounce + airborne gate | 60s soak: never double-tells inside 420px; kill-rate in roster band |
| A16.3 SPIRE | curtain denial | each curtain has a tell ≥ 56 and a gap to escape |
| A16.4 HUSK | armour obstacle | lives outside `turnBudget`; budget math unchanged |
| A16.5 CHOIR | shared pool | one kill never removes a sibling |
| A16.6 HERALD | tell compression | the -10% is measurable and revertible per body |

The first two are the brief's actual ask; the rest are the archetype library
that makes the roster's *shape* varied rather than its colours.
