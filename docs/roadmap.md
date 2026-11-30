# THE CHUNK ROADMAP — what happens after all the planning

**Status: plan only. Nothing here is implemented.**
**Branch:** `arena/61896ff6-splatr` · **HEAD at writing:** `fa4fecd`
**Baseline re-measured at this commit:** `npm test` → **1771 tests, 1717 pass,
0 fail, 54 skipped.**

---

## 0. The problem this document solves

The last **four commits are all planning**: chunk 14 (art pipeline), chunk 15
(effects + levels), chunk 16 (archetypes), and the inspiration studies around
them. The last commit that changed `src/` was `347f953`, C13.1 enemy locomotion,
several commits back.

Nothing is wrong with those plans. The problem is that **four unshipped plans
are now competing for the same next step**, each individually defensible, and
that is how a project ends up doing a fifth plan. This document is the
tie-break: it puts every open item on one axis, states dependencies as
*measured facts*, and names a single next commit.

The rule that follows from the last four commits:

> **No new chunk is planned until an existing one is shipped and measured.**
> This roadmap itself is the last planning document permitted before code.

---

## 1. Every open item, on one axis

Scored on three things only. **Cost** is sessions of work. **Reach** is how many
players notice without being told. **Risk** is the chance it breaks the 1717
passing tests or the fairness budget.

| # | item | from | cost | reach | risk | verdict |
|---|---|---|---|---|---|---|
| L15.1+L15.5 | band system **+** validator, together | C15 | 2 | **very high** | medium | **do first** |
| E15.1 | depth-aware hit effects | C15 | 1 | high | low | **do second** |
| A16.1 | LANCE + homing missile + turn proof | C16 | 2 | high | **medium-high** | third |
| L15.2 | traversal vocabulary (currents, shafts, chutes) | C15 | 2 | high | medium | after L15.1 |
| A16.2 | STALKER assassin | C16 | 1 | medium | medium | fourth |
| C14.1 | icon harness + IoU gates | C14 | 1 | none (enabler) | low | **fold into E15** |
| E15.3 | self-budgeting particles | C15 | 1 | none (enabler) | low | with E15.1 |
| C14.2–C14.4 | 13 enemy icons, specimens, 40 upgrade icons | C14 | 4 | medium | low | after harness |
| A16.3–A16.6 | SPIRE, HUSK, CHOIR, HERALD | C16 | 3 | low each | low | after A16.1–2 |
| C14.5–C14.7 | animation studies, dark surfaces, shatter backdrop | C14 | 3 | low | low | last |
| C13.2 | attack outlines on every telegraph | C13 | 1 | medium | medium | **unblocker for A16** |
| C13.5 | evolved enemy variants | C13 | 2 | medium | medium | with C14.3 |

### Why this ordering and not another

**L15.1+L15.5 first, and they are one item, not two.** The band system puts
furniture up to ≥45% of arena height. The validator is what stops that from
creating unfair rooms. Shipping bands *without* the validator ships the exact
thing the validator exists to prevent — so they are legally one commit. This is
also the item with the highest reach: the levels are the thing the player
complained about, in their words, and "1.5% of the arena" is the number that
fixes it.

**E15.1 next because it is the cheapest high-reach item in the whole list.**
One session, low risk, and every player sees it on every hit. It also carries
C14.1 and E15.3 with it at almost no extra cost, which retires two enablers.

**A16.1 third, not first, and not because it is less wanted.** It is the
brief's centrepiece, but it needs C13.2 first: a homing missile whose only
telegraph is its body is unfair by construction, and the whole design rests on
the tell being readable. C13.2 (attack outlines) is what makes any tell
readable at speed, so it is scheduled *inside* A16.1, not separately — the
missile's threat line is a C13.2 outline with a steering arc.

**Everything else follows the dependency arrows in §2.**

---

## 2. Dependencies, as measured facts

Two of these were checked against the source while writing this, and one of
them changes the plan.

**FACT — C15 and C16 are independent. They do not block each other.**
`geometryFor` is imported only by `continuous-sectors.js`, `level-select.js`
and itself. `slasher.js` — every enemy's motion, aiming and collision — never
touches level geometry; enemies clamp to `ARENA`, the flat 90,000px plane
(`slasher.js:224-225`).

This matters for the A16.3 claim in chunk 16: SPIRE was described as "the
natural counter to C15's vertical bands", but **enemies cannot stand on
furniture**, so a band-aware enemy is not available without first making
enemies geometry-aware. That is a real project, not a detail, and it is *not*
in this roadmap's near term. Corrected claim: SPIRE is area denial on the flat
plane; it does not interact with bands until enemies do.

The good news is the reverse: L15 does not have to wait for C16, so the
highest-reach item is unblocked today.

```
L15.1 (bands) ──> L15.5 (validator) ──> L15.2 (traversal) ──> L15.3 (per-act)
        [one commit]

C13.2 (outlines) ──> A16.1 (LANCE + homing) ──> A16.2 (STALKER) ──> A16.3-6

C14.1 (harness) ──> C14.2/C14.3/C14.4 (icons, specimens) ──> C14.5 (animation)

E15.1 (depth effects) + E15.3 (budget) ── independent, ships with C14.1
```

**FACT — `field-guide.js` has zero importers.** The specimen path (C14.3) has
no consumer. Either C14.3 wires it into the Art book, or drawings ship that
nobody can see. C14.6 ("wire the dark surfaces") is therefore not cosmetic; it
is the only thing that makes C14.3 observable.

**FACT — the hazard pool is shared and capped at 72.** A16.1 reserves ≤6 of it.
That reservation has to land in the same commit as the missile, or the pool is
silently over-subscribed by later enemies.

---

## 3. The next five commits, named

Deliberately concrete, because "the next step" is what has been missing.

**Commit 1 — `levels: bands up to 45% of the arena, and a validator that
refuses unfair rooms` (L15.1+L15.5).**
Deliverable: `GEOMETRY_ARENA` frame height raised so the solver can place
furniture in FLOOR/MID/UPPER/CROWN; `validateSheet` extended with band coverage
and reachability across bands. Acceptance, unchanged from C15: furniture reaches
**≥45%** of arena height; **no band empty in >20% of rooms**; **504 generations,
0 failures**. Ships with the `G2` reachability rule extended, not relaxed.

**Commit 2 — `fx: hits read by depth, and the particle pool budgets itself`
(E15.1+E15.3+C14.1).**
Deliverable: the 640-particle cap stays; T3/T4 bursts reserve against it instead
of racing it; C14.1's IoU harness lands here because it is the same instrument
that gates the icon work. Acceptance: severed-plate ≤8 particles from T3, pixel
stable under reduced motion; harness proves IoU ≥.90 own / ≤.55 cross-kind on
the first worked example.

**Commit 3 — `enemies: a missile that can only turn 176 degrees`
(A16.1+C13.2).**
Deliverable: homing as new projectile physics with the proved turn bound; LANCE
as its owner; threat line as the first real C13.2 outline. Acceptance: worst-case
simulation proves the player is never tracked past **176°**; ≤6 of 72 slots;
expiry ≤110 ticks; killing the launcher clears its missiles.

**Commit 4 — `enemies: an assassin that waits until you are airborne` (A16.2).**
Acceptance: 60-second soak, never double-tells inside `PILE_RADIUS 420`, kill
rate inside the existing roster's band.

**Commit 5 — `levels: currents, shafts and chutes` (L15.2).**
Acceptance: ≥60% of rooms contain a cross-current, shaft or chute; each is
traversable within `HOP 320`.

---

## 4. What this roadmap will NOT do

- **It will not plan chunk 17.** Explicitly. The next document in `docs/` will be
  a *status update on a shipped commit*, not another plan.
- **It will not re-open closed decisions.** Act 1 stays 1.00×, rooms stay
  `plateau`, `BOSS_LEVELS [4,8,12]`, `BREAK_LEVEL 12`, every kill stays a launch
  the player chose.
- **It will not make enemies furniture-aware.** The `FACT` in §2 rules it out of
  the near term; doing it would be its own chunk with its own plan.
- **It will not relax a fairness constant to make a new enemy fit.** `PILE_LIMIT`
  2, `DEFER_TICKS` 24, `ENTRY_GRACE` 30 and the 20-tick tell floor are the
  contract. If a new archetype does not fit inside them, the archetype changes.
- **It will not ship any generated image.** Unchanged from C14/C15/C16.

---

## 5. The one number that says this worked

**2 of 4 shipped.**

- **Chunk 15 · L15.1+L15.5** — `6c759c5` (+`d77fc57`). Bands reach 78.8% of the
  lane, 0 empty bands in 72 rooms, 504 generations with 0 failures.
- **Chunk 15 · E15.1+E15.3** — depth-aware effects and a self-budgeting pool.
  Same T3 in two bands now differs by **2.1x** in particle lifetime, and a T4
  burst at a full pool reclaims 30 slots where it used to be granted **0**.

- **Chunk 14 · C14.1+C14.2** — the measurement harness (`tools/art-score.mjs`)
  reproduces both C14 reference scores to the digit, and the first enemy icon is
  shipped as a measured path (ink 0.153, edges 0.111, IoU ≤ 0.20). **1 of 13**
  enemy icons done, 0 of 40 upgrade icons.

C16 archetypes are still a plan, as are C15's L15.2–L15.4 and E15.2/E15.4.

The roadmap is a success when that reads **4 of 4 shipped and measured**, and it
should be judged on `git log --oneline -- src/` — not on how many documents are
in `docs/`.

Next commit: **C14.2 continued** — the remaining twelve enemy icons, one at a
time against the fixed instrument. This is repetition rather than research now,
which is exactly the state C14.1 was built to reach.
