# Level screenshots — what each frame shows

Evidence for the level system, produced by `scripts/level-screenshots.mjs`. These
are real frames from the **production renderer**, not diagrams: the script boots
`createRenderer`, plays a real continuous run, and writes a frame of every level.

## Why this exists

Chunk 3 built the geometry kit — plinths, springs, anchors, cutters — as physics.
It was solid, it was tested, and **it was completely invisible**: nothing in the
art engine drew it. A unit test cannot see that. The screenshot of level 5 showed
an empty room, which is how the gap was found.

## The rule the art follows

[WCAG 1.4.11 Non-text Contrast](https://www.w3.org/WAI/WCAG21/Understanding/non-text-contrast.html):
the parts of a graphic you need in order to understand it must reach **3:1**
against what sits next to them. A plinth a player has to judge a bounce against
is exactly that kind of graphic, so every piece carries a dark mass **and** a
light edge — it reads against a dark floor and a pale sky, and the silhouette
survives a colour-vision deficiency because the edge differs in luminance, not
only in hue.

Readability also has a level-design warrant: a fixed camera whose play area fits
on one screen is "simple to design and easy to read", and *Super Mario Bros.*
1-1 "teaches you everything … in one screen"
([camera perspectives](https://unity.com/blog/video-game-camera-perspectives),
[GDC level-design roundtable](https://www.gamedeveloper.com/design/gdc-2018-level-design-workshop-an-expert-roundtable-q-a)).

## The pieces

| tag | reads as | state it reports |
| --- | --- | --- |
| `plinth`, `column`, `roof` | dark slab, lit top edge, rivets, ground shadow | — |
| `spring` | coil between a base plate and a cap | **armed** = acid cap, glow, taut bars; **spent** = olive, slack |
| `anchor` | ring with four ticks | **armed** = bright ring, pulsing; **on cooldown** = dim ring |
| `cutter` | dark body with rose teeth | its own removal (it is `destructible`) |

Spring and anchor state is read from the real cooldown ledgers
(`world.springReadyAt` / `world.anchorReadyAt`), so the picture cannot disagree
with the rule.

## What a frame proves

Each frame records `framed: {total, onScreen, tags}` in `manifest.json` — whether
the level's own furniture is inside the shot. The run above: **72/72 levels,
6 scenes, all 6 archetypes, 209 pieces, 192 in frame, 0 rejected rooms**.

## Known gap (carried to Chunk 4)

The furniture is laid out in a 4 800 × 3 600 room while the camera shows about
1 360 × 780 world px and follows the cube at a bounded 18 px/tick. Measured at
spawn, **29 of 72 levels had every piece outside the view** (median 651 px
beyond the edge), because the layout is anchored at 72 % of the *lane* rather
than composed inside the *frame*. These frames therefore follow the cube to the
room before shooting. Moving the room into the frame is a placement change
against `GEOMETRY_ARENA`, its validated edge bands and its seed jitter, so it
belongs with Chunk 4's level work rather than in the art commit.

## Regenerating

```sh
npm install
node scripts/level-screenshots.mjs --levels=72   # all 72; omit for 12
```

Frames land in this folder; `level-*.png` is ignored (44 MB), while the contact
sheets (`scene-<id>.png`, `all-levels.png`) and `manifest.json` are committed.
No browser is required — the script draws through `@napi-rs/canvas`.
