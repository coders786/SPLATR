# Chunk 14 — THE ART PIPELINE (plan only, nothing implemented)

A plan for taking the two inspiration references and turning them into
**shipped UI art** for every enemy and every upgrade, with measured pixel
requirements instead of taste, and short animation studies for each.

Nothing in this document has been built. C13.1 (locomotion) shipped; this is
the next chunk and it is deliberately separate from C13.2–C13.7 because it
changes how art *enters* the project.

---

## 0. Three facts that decide the whole design

These are measured from the repo, not assumed. Each one kills the obvious
approach, so read them before the plan.

**Fact 1 — no external image can ship at all.**
`scripts/check-bundle.mjs` asserts every asset URL in `dist/index.html`
starts with `data:` or `#`; `vite.config.js` sets `assetsInlineLimit: Infinity`.
A generated PNG cannot be dropped in. It would have to be base64-ed into the
single file, and the current build is already **1421.9 KiB** with a 128 MB
ceiling across the patchset.

**Fact 2 — the art is 15,505 lines of pure vector code.**
`src/art/splatr-art-engine.js` draws every enemy, the cube, every upgrade icon
and every cosmetic with `ctx` line/arc/path calls. There is no raster asset
anywhere in `src/`. So "use the image" is never a copy-paste; it is always
*read the image, re-author it as paths*.

**Fact 3 — the real pixel budgets are much smaller than the images.**
The images are 1408×768. The surfaces they would feed are:

| surface | native size | displayed | notes |
|---|---|---|---|
| upgrade icon | 32×32 viewBox, 1 path | **25 / 27 / 30 / 38 px** | `.shop-item-icon` in `lab.css` |
| enemy specimen | ~312×166 canvas | **216 px wide** | `drawSpecimen` translates to (156,83), rays ~176px |
| enemy on the field | world radius ×2 | **61–89 px** for ordinary kinds | camera scale measured 1.083 |
| boss on the field | world radius ×2 | **145 / 208 / 466 px** | crown / warden / monolith |

So a 1408×768 reference has **44× more linear detail** than the icon it would
inform. That ratio is the entire problem this chunk exists to solve.

To settle the toolchain question, the bundle constraint was measured directly:
there is no `canvas`, `sharp`, `potrace` or `imagetracer` in `node_modules`, so
no tracing pipeline exists and none can be added offline. Re-authoring by hand
against a reference is the only honest route — which means the reference has a
*duty* (state the geometry) and not a *vote* (look pretty).

---

## 1. The selection rubric — how a candidate is chosen, not eyeballed

The reason to generate "a ton" of candidates is that most of them will be
unusable at 32px and the eye cannot tell that at 1408px. So every candidate is
**measured**, and the measurement is the thing that decides.

I proved the harness works and — importantly — that it *discriminates*, using
the two images that already exist. Box-downscale each to 32×32, then score:

- **inkFrac** — fraction of pixels differing from the local median by >12
  luminance. A 32px icon must read as a shape, so it needs real ink but must
  not be a solid block.
- **contrast** — mean |luminance − background| across ink pixels. Below ~45
  the shape dissolves into the card.
- **edgeDensity** — fraction of neighbouring-pixel pairs differing by >16.
  High values mean detail that turns to mud when shrunk.
- **dynamicRange** — 5th to 95th luminance percentile spread.

Measured on the existing references:

| image | inkFrac | contrast | edgeDensity | range | verdict |
|---|---|---|---|---|---|
| `enemy-kinematics.png` | 0.179 | 118.3 | 0.169 | 169 | **usable at 32px** |
| `dimension-shatter.png` | 0.872 | 54.4 | 0.308 | 200 | **needs re-authoring** |

That is the rubric earning its keep: the kinematics sheet is already
icon-shaped, the shatter piece is 87% ink with busy edges and would read as
noise at icon size. It is *good art and a bad icon*, and the difference was
measurable before anyone spent an hour redrawing it.

**Acceptance gates, per candidate:**

| gate | icon (32px) | specimen (216px) |
|---|---|---|
| inkFrac | 0.15 – 0.45 | 0.10 – 0.55 |
| contrast | ≥ 45 | ≥ 35 |
| edgeDensity | ≤ 0.22 | ≤ 0.30 |
| silhouette distinct | ≥ 0.90 IoU vs. its own kind only | — |
| silhouette distinct | ≤ 0.55 IoU vs. **every other kind** | — |

The last two are the ones that actually matter: an icon set where two enemies
share a silhouette is a set that fails in play, no matter how each looks alone.
IoU is computed on the binary ink mask after downscale.

---

## 2. The prompt grammar (so "a ton" is systematic, not random)

Candidates are generated in **batches of 4–6 per subject**, varying exactly one
axis at a time so the diffs are attributable:

1. **silhouette axis** — the mass distribution (forward wedge / heavy ring /
   stacked plate / radial lobes), derived from each kind's real outline vertex
   count and concavity.
2. **read-direction axis** — where the rim light sits (leading edge only /
   split rim / rim + motion arc). This is the lesson taken from
   `enemy-kinematics.png`: a body must state its motion before it moves.
3. **detail axis** — hairline interior seams vs. filled plate vs. hatch.
4. **palette axis** — locked to the kind's existing `TYPES[kind].color`; the
   prompt may only vary *value*, never hue, because hue is already the
   gameplay colour code.

Every prompt also carries the hard constraints from §0 as negatives:
no text, no numbers, no logos, no perspective, no gradients heavier than two
stops, single subject, centred, on a flat dark field, silhouette-readable.

A candidate is only *generated* after its target surface is known, because
generating at 1408px for a 30px slot and then discovering the shape is
unreadable is exactly the waste this rubric exists to prevent.

---

## 3. The plan, item by item

Ordered so that each item is independently shippable and the expensive ones
come after the pipeline is proven. Numbers are acceptance criteria, not
aspirations.

### C14.1 — The measurement harness (first, no art)
A pure-Node module that decodes PNG (proven working: `zlib` inflate + per-scan
line filters, 1408×768 decoded correctly) and produces the §1 scores for any
image at any target size.
- Ships as `tools/art-score.mjs` + `test/art-score.test.js`.
- **Acceptance:** scores the two existing references to the table in §1 within
  ±0.01, and a deliberately-busy synthetic image is rejected by the gates.

### C14.2 — The icon re-authoring pass, one enemy kind at a time
For each of the 13 kinds, pick the best-scoring candidate, then re-author it as
a **single SVG path** in the existing `shop-item-icons.js` house style
(`viewBox="0 0 32 32"`, `stroke-width 1.65`, `stroke-linecap round`,
`fill="none"`, one `<path>`).
- **Acceptance:** 13 new paths; each scores inside the icon gates **when
  rendered as a path**, not just as the reference; 13/13 pairwise silhouettes
  ≤ 0.55 IoU; the sheet is legible at 25px (the smallest place it appears).

This is where the honest work is. A 32px single-path icon of a 12-vertex
concave fork is a **redesign**, not a trace — the reference tells you the mass
and the read, the path is authored fresh.

### C14.3 — The enemy specimen upgrade
Raise `drawSpecimen` from a scattered composition to a proper specimen plate
per kind, using the C14.2 silhouettes for continuity.
- **Acceptance:** all 13 render at 216px with contrast ≥ 35 and edgeDensity
  ≤ 0.30; the same silhouette read as the field body; no kind's specimen
  relies on colour alone (it must read in greyscale too, tested).
- This also makes the field guide worth *wiring up* — `field-guide.js` exists
  and **nothing imports it today**, so the art lands first and the surface
  follows in C14.6.

### C14.4 — The upgrade set: 40 icons, 5 tracks
40 upgrades across `MOMENTUM / CUT / STAKES / REBIRTH / DIMENSION`.
- **Acceptance:** 40 icons, each ≤ 0.55 IoU against its 39 siblings **and**
  against the 13 enemy silhouettes (an upgrade must never read as an enemy),
  each inside the icon gates at 30px, grouped visually by track so the five
  families are distinguishable at a glance.
- Track is expressed by *stroke grammar*, not colour: e.g. MOMENTUM gets
  motion arcs, CUT gets clean severing lines, STAKES gets weight/plate mass,
  REBIRTH gets closed cycles, DIMENSION gets fracture seams. This reuses the
  lesson from the shatter reference without inheriting its density.

### C14.5 — Animation studies (inspiration, then implementation)
For each enemy and each upgrade track, a **short motion study** — not a
spritesheet, a set of 3–5 key poses authored as vector paths plus the timing
between them.
- **Acceptance:** every animated icon reduces to ≤ 5 distinct poses; every
  pose is itself inside the icon gates (a pose that only works mid-blend is
  not a pose); the whole set respects the existing reduced-motion contract
  (measured: cosmetic studies are already asserted pixel-stable under
  reduced motion — new art inherits that test, it does not get an exemption).
- Budget: animation is **frame-set** animation at fixed tick counts, matching
  how the engine already animates, never a decoded video.

### C14.6 — Wire the surfaces that exist but are dark
`field-guide.js` (unused), plus the `wave-upgrades` card which currently shows
text only (`.wave-upgrade-cards button { min-height: 180px }`).
- **Acceptance:** enemy specimen reachable in-game; upgrade cards show their
  icon at 30px with no layout shift (measured CLS = 0 on the card grid);
  bundle stays under **1460 KiB** (currently 1421.9, so ~38 KiB of headroom —
  this is the hard cap that forces paths over embedded raster).

### C14.7 — The dimension-shatter backdrop (the reference that failed §1)
Take only the *hierarchy* from `dimension-shatter.png`: haze and scale sell
distance, seams are hairlines not borders, the bloom is broad not a hotspot.
Re-project it flat — the image's 3D perspective is explicitly rejected.
- **Acceptance:** drawn procedurally into the existing fracture tiers; no
  raster; the tier-3 frame stays under the current per-frame draw budget
  (`render-budget` tests already bound this, so the new art must fit it).

---

## 4. What this chunk will NOT do

Stated plainly, for the same reason chunk 13 stated it:

- **No raster assets in the build.** Not one. The bundle invariant forbids it
  and the single-file contract is a feature.
- **No traced autotrace output.** Traced PNG → SVG at 32px produces hundreds of
  nodes of noise. Every path here is authored by hand against a reference.
- **No palette change to any existing kind.** `TYPES[kind].color` is gameplay
  colour code; the art moves value and form, never hue.
- **No new enemies or upgrades.** This chunk draws the 13 and the 40 that
  exist. New owners are C13.5's decision, not this one.
- **No generated image shipped, ever** — including as a "temporary" placeholder.

---

## 5. Cost and ordering, honestly

C14.1 is small (a day) and de-risks everything after it. C14.2 and C14.4 are
the bulk — 53 hand-authored paths — and are the reason this is its own chunk
rather than a sub-item of C13. C14.5 is the risky one: animation multiplies
the path budget by up to 5, which is why the ≤5-pose cap and the bundle cap
are written as acceptance criteria before any of it starts.

The first deliverable is the harness plus a **worked example on one enemy** so
the rubric, the prompt grammar and the house path style are all proven on a
single kind before committing to 52 more.
