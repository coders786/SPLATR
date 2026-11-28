# Level select, the authored programme, and the scene-space Dimension Shatter

Three deliverables, all rendered from production code on a native canvas by
`scripts/chunk8-evidence.mjs`.

## 1. `programme.png` — the whole design, at a glance

Six acts of twelve rooms, 72 cells, every cell drawn with the same
`geometryFor()` the game builds its furniture from. Reading across a row tells
you the act's shape: two open teaching rooms, a funnel, the landlord's box, a
plateau, a pincer, a climb, the second landlord, a second funnel, a second
pincer, a second climb, the warden. Reading down a column tells you what each
scene does with the same beat.

The cells are a **zoom on the room**, not the whole arena. The first draft
projected the full 4800×3600 arena into a 240×140 cell and every level looked
like an empty grid with one white mark in it — measured, and fixed. A level
design blockout draws the room you built, not the map it sits in.

## 2. `level-select-fresh.png` / `level-select-midrun.png` — the screen

The same data objects the real dialog builds. Fresh profile: one room open,
eleven sealed, act rail showing six acts with the current one marked. Mid-run
(`reached: 27`): act 3, FOUNDRY, two rooms cleared, THE LID current, nine sealed.

The side card carries the room's plan, its beat, its one-sentence note, its
lesson, and the plan-layer facts (budget, furniture kit, motif, boss).

## 3. `shatter.png` — the Dimension Shatter, four beats of the shockwave

+4, +26, +54, +88 ticks. The ring is centred on **the point the shatter fired**,
not the arena's middle, so it says WHERE. It crosses the visible room inside its
90-tick life; the first draft expanded to 62% of the arena diagonal, which put
it off-screen by tick 4 and made four sampled frames pixel-identical.

The fissures run along the arena's own rails (the ones the cube bounces off) and
the debris falls from the ceiling line. Both are drawn under the bodies, in world
space, and never collide: the shatter is a SCENE, and no effect may change the
fight.

## Design sources

- **Titanfall 2, "Effect and Cause"**: both level states are built in one map and
  the game shifts which is active. The shatter cracks the room that is already
  there rather than tinting it.
- **Fez**: "the world doesn't change when you rotate it, but what you can reach
  absolutely does." The fissures are on the collision rails, so they read as a
  property of the place.
- **Mega Man stage select / Super Mario World map / Cuphead overworld**: the
  choice is legible before it is made, progress is spatial, and a sealed room is
  visible and named rather than hidden.

## Regenerate

```
node scripts/chunk8-evidence.mjs
```

`frames/` holds the per-beat shatter frames and is gitignored; the four sheets
above are the committed evidence.
