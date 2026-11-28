# Enemy kit evidence — what each frame proves

Produced by `scripts/enemy-kit-screenshots.mjs`: a bot plays a real continuous run
through the production renderer on a native canvas, and a frame is taken the first
time each verb winds up.

## The problem this answers

Part 5.1 of the plan, written after playing the build:

1. Six of eight kinds attacked by damaging a circle around themselves.
2. Every tell used the same dashed treatment, so at 30 bodies they read as one texture.
3. Nothing said when an enemy was safe to punish, so "hit the gap" was unlearnable.
4. Several bodies could open a wind-up on the same tick.

## What was built

**`src/enemy-kit.js`** — 19 attack records (Fang, Pulse, Prism, Fork, Bastion, Rift,
Well, Crown, Monolith), each a frozen object with `tell / lock / active / recover`,
a ≤8-character verb, a named counterplay, and one damage. `validateAttack` refuses
any record that breaks the constitution.

**`src/fairness.js`** — the part that is about bodies rather than records: F3 (no
third wind-up on the player inside 420 px — the loser waits 24 ticks, it is not
stunned), F4 (the same verb may not open twice inside 18 ticks within 520 px), the
turn budget, and a trace audit.

**The intent band** — every winding body paints its verb above itself. A damaging
verb speaks in the lethal voice (dark ground, rose border, paper text). A stance
change is pale with a cool border, so "this will not hurt you" is visible.

**The recovery tell** — a recovering body gets two open ticks and a fainter outline.

## The frames

| frame | verb | kind | what it shows |
|---|---|---|---|
| `tell-01-rush` | RUSH | fang | the charge, announced before it commits |
| `tell-02-shot` | SHOT | prism | a beam lane with the band on the body |
| `tell-03-slam` | SLAM | bastion | wedge zone + lethal band |
| `tell-04-ring` | RING | pulse | the annular tell |
| `tell-05-swipe` | SWIPE | fork | cross zone |
| `tell-06-volley` | VOLLEY | crown | elite, ten needles |
| `tell-07-regard` | REGARD | crown | a stance change, pale band |
| `tell-09-feint` | FEINT | fang | **pale band, cool border — the readable difference** |
| `tell-10-brace` | BRACE | bastion | stance change |
| `tell-11-blink` | BLINK | rift | teleport strike |
| `recover-08-bastion` | — | bastion | the punish window |

Ten verbs across seven kinds, levels 1→7. `verbs.png` and `recovery.png` are the
contact sheets; `manifest.json` has the exact tick and level of each frame.

## The measured claims

- `validateKit()` clean over all 19 records and both rotations.
- **F3/F4 hold over 10 seeds × 1 400 ticks (14 000 sampled frames):** zero pile-on
  breaches, zero duplicate-start breaches, worst pile-on 1 against a limit of 2.
- **43/43 golden combat traces unchanged.** The 40-case 360-tick simulation baseline
  is byte-identical, which is what "zero regressions in enemy-zones" means here.
- Suite 1627 tests / 1573 pass / 0 fail / 54 skip.

## Two things worth knowing

**The record lives on the attack, not the body.** Adding `verb` to the enemy object
shifted eight golden traces even though the field was inert. A per-attack record
belongs to the attack instance, so it is keyed by `attackId` and read through
`combat.verbOf(e)`. That is why the art asks the combat for the verb rather than
reading a property off the enemy.

**Second verbs are opt-in per scene.** The base rotation is what a body uses unless
`world.fullRotations` is set, which the continuous director turns on from a scene's
fifth level. The tutored first sector, the ability showcase and the staged wave
tests all assert the original cadence; the extras arrive after the base verbs are
taught, which is also better teaching.

## Regenerating

```sh
node scripts/enemy-kit-screenshots.mjs --seconds=90
```
