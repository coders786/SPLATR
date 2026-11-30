# Inspiration art — reference only

These are **not** shipped assets and are not wired into the game in any form.
They exist to point at a visual direction for later chunks in
`docs/chunk-13-plan.md`. Nothing here is loaded by `src/`, the build, or any
test. If a later chunk wants any of this, it gets re-authored in the vector
art engine so it matches the rest of the game; a raster reference is not an
asset.

Do not delete these to "clean up" — they are the brief.

## `dimension-shatter.png` — direction for C13.7

Slabs of pale ice-blue panel geometry breaking apart at varying depths, thin
warm gold seam-lines cracking the surface, a soft cold cyan bloom from the
deepest tear and a warmer ember glow seeping through a lower gap.

What to take: the *hierarchy of the tear*, not the picture. Distance is read
from haze and scale (big flat slabs near, small floating chips far), the seams
are hairlines rather than thick borders, and the bloom is broad and soft rather
than a hotspot. That maps onto the existing fracture tiers — the bloom grows
with `state.fracture.tier` and the seams are what a hit writes into the field.

The one thing NOT to take: the fully-3D perspective. This game reads as a flat
2D plane with depth implied by layering and atmosphere, so any of this must be
re-projected flat before it is drawn.

## `enemy-kinematics.png` — direction for C13.1 / C13.5

Four hostile silhouettes with directional rim light and a small motion cue
beside each.

What to take: a body should *state its motion before it moves*. The accent rim
on one edge plus the arc-and-dot cue is the read C13.1's locomotion needs —
a player must be able to tell that a shape is closing before it is on top of
them, which is exactly why the engagement ring and the speed table ship as
code rather than as speed alone. The stacked-plate form is also the honest
shape for the monolith's C13.5 variant.

The one thing NOT to take: the bone-white fill. This game's hostiles are
already colour-coded against the world by kind, and a uniform fill would erase
that.
