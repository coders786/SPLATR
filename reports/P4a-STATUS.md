# P4(a) — Progression save (§14)

**Status: shipped.** Additive save layer over the existing profile, per §3.

## The constraint that shaped it

§3 of `COURSE_SPEC.md` lists the save system as PROTECTED: *"additive schema
changes + migration only"*. The game already has 20 live keys behind
`createProfileStorage` (`riot.best`, `riot.bestWave`, `riot.bestLevel`, …).
Rewriting that layer was off the table. So this adds **one** new key and
leaves every old one readable and untouched.

`riot.progress.v1` holds a per-course record:

| field | why |
|---|---|
| `stars` | 0–3, permanent best (§14 PR2) |
| `par` | the PAR the stars were earned against, so a rebalance can't demote an earned star |
| `mark` | mastery mark taken, once |
| `routes` | forks found, 0–2 (PR6) |
| `seen` | first entry — drives NEW (U4) and Codex exposure |
| `clearTicks` / `slashes` / `charges` | the detail panel's rows |

## The four failure modes §14 PR10 names

Each is tested in `test/progression.test.js` (21 tests):

1. **Storage unavailable** — private mode / quota / blocked frame. Writes fall
   back to memory, `isAvailable()` reports false, and the debrief says
   `not saving` rather than pretending.
2. **Corrupt JSON** — `parseProgress` never throws. A bad course entry costs
   that course, not the profile. The document carries `notice: 'save-corrupt'`
   so the UI can offer *start fresh / paste save code* (U9).
3. **Schema drift** — an older schema migrates and says so; a *newer* one is
   read, flagged `save-newer`, and not blindly overwritten.
4. **Two tabs** — `merge` takes max(stars) / min(time), never last-write-wins,
   so a long-open tab can't roll back a star earned in the foreground tab.

## Bugs found while writing it

- **`n(doc.schema) || 1` read `schema: 0` as `1`.** The first migration this
  module was written for would never have fired. Fixed with `Number.isFinite`.
- **A lying `totalStars`.** Trusting the stored total meant an edited save could
  claim 999 stars. It is now recomputed from the courses on every parse.
- **Five debrief cells on a 320px screen.** `.result-stats` was
  `flex: space-between` with no wrap; adding stars + total made it crowd (U2).
  Now `flex-wrap` with a gap.

## Live, not just present

`record()` in `src/main.js` writes the course on every run end and reads the
result back onto the debrief (`0 / 3` stars, `0 / 216` total). Verified by
driving a real `createRun` for 240 ticks:

```
course recorded : s09
clearTicks      : 240   (240 ticks)
reload stars    : 1     | notice: null
```

and a second session replaying *worse* leaves everything intact:

```
session 1 : stars 3 ticks 300
session 2 : stars 3 (reported 0) ticks 300 slashes 12 charges 5
PASS      : nothing regressed
```

## A correctness bug in the wiring

The first version credited `reached` — the sector the player **died in**. Band is
a function of height climbed, so standing in band N is proof that band N−1 was
traversed, and dying in band 1 is proof that nothing was cleared. As written, a
player who died on the spawn platform was awarded the first course's star.

The rule is now `completed = band - 1`, and a run that completed nothing shows
`— / 3` instead of a zero. Boundaries checked:

```
band  1 -> (nothing)  |  band  2 -> s01  |  band 10 -> s09  |  band 73 -> s72
```

## Checks

- `node --test` → **1797 tests / 1743 pass / 0 fail**
- `npm run build` → one file, 1409.7 KiB, blueprint unchanged (0 violations, 19 signatures)
- `tick` is the run's own unit (`s.elapsed++`), which is why the field is
  `clearTicks` and not `clearSeconds`.

## Still open (P4 b/c)

The stars are recorded but there is no surface to *browse* them: the level
select was removed in `main.js` l.1778 and §15's atlas has to be rebuilt, not
extended. That, and the §16 level-complete card, are the next legs. `par` and
`mark` stay `null` until the H9 bots exist (P4 e).
