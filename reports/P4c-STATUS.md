# P4(c) — Level-complete (§16)

**Status: shipped.** The debrief now plays LC1's timeline instead of snapping
every number into place at once.

## The decision LC6 forced

LC1 names eight beats between T+0 and T+1700. LC6 then forbids the obvious
implementation twice over:

> "ONE rAF-based virtual clock, never raw setTimeout chains"
> "hidden tab mid-sequence → jump to the final state on return"

A chain of timers cannot do the second one. Leave the tab for three seconds and
either every beat fires at once on return, or they fire while hidden and the
player comes back to a finished card with no idea what happened.

So the sequence is a **function of elapsed milliseconds**. `stateAt(t)` returns
the complete state of the card at time t and every beat is answered by
comparison. That makes it deterministic (same t, same frame), resumable (a
hidden tab only advances the clock) and testable (no fake timers, no waiting,
no browser).

## The timeline, pinned to the spec

| beat | ms | asserted by test |
|---|---|---|
| SAVE (flush) | 0 | fires **first**, before anything else |
| flash | 0-120 | peak exactly 25%, over by 120 (H5) |
| counter → CLEARED | 100 | false at 99, true at 100 |
| world responds | 150-700 | — |
| route trail | 300-900 | — |
| card slides in | 700 | invisible at 699, settled at 950 |
| stars stamp | 900, 1200, 1500 | 300 ms apart, never 4 |
| score count-up | 900-1500 | stops at 1500, not 1.0 before |
| NEXT enabled | 1200 | false at 1199 |

## Two kinds of "skip" that are not the same

A press and a hidden tab both cut the animation short, and conflating them is a
bug the tests now catch:

- **`skipToEnd()`** — a hidden tab, or a returning one. Beats are emitted with
  `skipped: true`, because the player never saw them.
- **`finish()`** — a press during the animation (LC3: "the first press during
  animation FINISHES it"). Beats emit normally: the player is watching, the
  stars should still land, just immediately.

The press guard runs on the **capture** phase, so a press mid-animation cannot
also activate the button under the finger — which would invert LC3's
"second activates" rule.

## Honesty: what is not measured

LC2 wants `"PAR 5 slashes / par 6 ✓"` and a near-miss line. PAR comes from the
H9 bots, which do not exist (P4 e). Rather than print a plausible number:

- `parRow()` takes a `source` argument and reports `source: 'unset'` with
  `par: null` unless the caller says `'bot'`.
- `nearMiss()` returns `null` without bots — there is no distance to a par star
  to be near. "never fake" is in the spec, and a fabricated near-miss is worse
  than no near-miss because it invites a retry that cannot succeed.
- The star rows show PAR and MARK as **pending**, in italics, saying "measured
  by bots — not yet live". Not failed. Not earned.

## Bugs found while wiring it

1. **Four ids referenced that did not exist.** `next-course`,
   `result-star-rows`, `result-focus-target`, `result-share-line` were all
   written by `record()` into markup that had none of them — silent no-ops, the
   same defect class as the P4(d) `readyAt` write-never-read. A check now
   asserts every `$('id')` in `main.js` resolves in `index.html` (86 ids, 0
   missing).
2. **`continueTargetFromSave` was called before it was defined** — another
   ReferenceError waiting for the first NEXT press.
3. **Focus landed on RETRY unconditionally.** LC3 says focus goes to NEXT, or
   RETRY *only* for a player who has bounced off the course more than twice.
   The old `open()` put every player in front of the button that repeats their
   failure.
4. **Two CSS transitions would have fought the sequence.** `#result-page` has
   `transition: none` deliberately: the timeline drives every frame, and a
   browser transition on the same property would double-animate.

## Checks

- `node --test` → **1843 tests / 1789 pass / 0 fail**
- `npm run build` → one file, 1435.1 KiB, blueprint unchanged (0 violations, 19 signatures)
- gzip **+0.42%** (U8 budget 10%)
- Every `$('id')` in `main.js` resolves: 86 ids, 0 missing

## Not done, and why

- **LC7 act ceremony** — the seal-shatter and rank stamp are a separate 3.5 s
  sequence after the card. It needs the rank system, which needs stars, which
  needs bots to be ernable. Deferred rather than faked.
- **LC1 hit-stop** — "only if a time-scale hook exists, else skip + report".
  There is no time-scale hook; the spec's own fallback is to skip it.
- **LC2 "NEW VOCABULARY" chip → Codex** — the Codex does not exist yet.
- **LC1 star pitch** — "existing audio only", and the existing audio module has
  no rising-pitch primitive; calling it once per star is what exists.
