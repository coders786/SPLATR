# 100-frame pixel audit

Frames: `tools/shots/` (1440x810, real renderer output, continuous level director).
Measured by `tools/px-judge.mjs` + `tools/px-judge2.mjs`; regenerate with `node tools/px-shots.mjs tools/shots 100`.

## Frame table

| # | frame | luma | sd | ink% | edge% | mud% | light% | chroma% |
|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 001 | ready | 0.253 | 0.204 | 25.8 | 2.1 | 69.4 | 5.2 | 88.0 |
| 002 | title | 0.253 | 0.204 | 25.8 | 2.1 | 69.4 | 5.2 | 88.0 |
| 003 | menu | 0.253 | 0.204 | 25.8 | 2.1 | 69.4 | 5.2 | 88.0 |
| 004 | menu | 0.253 | 0.204 | 25.8 | 2.1 | 69.4 | 5.2 | 88.0 |
| 005 | menu | 0.253 | 0.204 | 25.8 | 2.1 | 69.4 | 5.2 | 88.0 |
| 006 | launch | 0.235 | 0.202 | 25.7 | 2.5 | 61.4 | 5.3 | 89.1 |
| 007 | launch | 0.256 | 0.209 | 27.5 | 2.6 | 66.6 | 5.5 | 87.7 |
| 008 | flight | 0.257 | 0.191 | 26.7 | 3.0 | 72.4 | 5.6 | 84.7 |
| 009 | flight | 0.232 | 0.202 | 23.0 | 1.8 | 65.3 | 5.1 | 88.9 |
| 010 | flight | 0.231 | 0.196 | 21.9 | 2.5 | 70.0 | 4.5 | 83.7 |
| 011 | flight | 0.243 | 0.187 | 19.4 | 2.7 | 80.1 | 4.8 | 75.6 |
| 012 | combat | 0.226 | 0.196 | 18.9 | 2.5 | 74.7 | 5.1 | 82.4 |
| 013 | combat | 0.242 | 0.188 | 18.9 | 2.4 | 80.5 | 5.1 | 76.8 |
| 014 | combat | 0.242 | 0.188 | 18.8 | 2.4 | 80.7 | 5.0 | 77.4 |
| 015 | combat | 0.242 | 0.186 | 19.0 | 2.3 | 80.5 | 4.8 | 77.3 |
| 016 | combat | 0.247 | 0.189 | 21.6 | 2.1 | 76.8 | 4.3 | 79.8 |
| 017 | combat | 0.234 | 0.190 | 20.4 | 2.1 | 75.4 | 4.4 | 83.2 |
| 018 | combat | 0.220 | 0.198 | 20.3 | 2.2 | 69.7 | 4.5 | 88.4 |
| 019 | combat | 0.231 | 0.192 | 20.3 | 2.0 | 74.5 | 4.5 | 84.8 |
| 020 | combat | 0.236 | 0.190 | 20.4 | 2.0 | 75.5 | 4.5 | 82.4 |
| 021 | combat | 0.243 | 0.189 | 21.3 | 1.9 | 75.7 | 4.4 | 79.7 |
| 022 | combat | 0.245 | 0.188 | 21.6 | 2.0 | 75.9 | 4.3 | 78.7 |
| 023 | combat | 0.245 | 0.188 | 21.5 | 2.0 | 76.0 | 4.3 | 78.4 |
| 024 | combat | 0.231 | 0.196 | 21.6 | 2.1 | 70.8 | 4.4 | 84.0 |
| 025 | combat | 0.247 | 0.188 | 21.9 | 2.1 | 76.0 | 4.4 | 77.7 |
| 026 | combat | 0.247 | 0.188 | 21.4 | 1.9 | 77.2 | 4.4 | 79.3 |
| 027 | combat | 0.247 | 0.188 | 21.3 | 1.9 | 77.2 | 4.3 | 79.2 |
| 028 | combat | 0.247 | 0.188 | 21.3 | 1.8 | 77.2 | 4.3 | 79.3 |
| 029 | combat | 0.240 | 0.190 | 20.9 | 1.8 | 75.5 | 4.5 | 81.3 |
| 030 | combat | 0.222 | 0.198 | 20.3 | 1.9 | 70.4 | 4.5 | 86.8 |
| 031 | combat | 0.234 | 0.191 | 20.2 | 1.9 | 75.4 | 4.5 | 83.2 |
| 032 | combat | 0.237 | 0.191 | 20.5 | 1.8 | 75.5 | 4.4 | 82.6 |
| 033 | combat | 0.240 | 0.190 | 21.0 | 1.8 | 75.6 | 4.4 | 82.0 |
| 034 | combat | 0.240 | 0.189 | 21.2 | 1.7 | 75.5 | 4.4 | 81.7 |
| 035 | combat | 0.241 | 0.189 | 21.2 | 1.8 | 75.5 | 4.4 | 82.0 |
| 036 | combat | 0.227 | 0.197 | 21.2 | 1.9 | 70.2 | 4.5 | 86.2 |
| 037 | combat | 0.241 | 0.190 | 21.3 | 2.0 | 75.4 | 4.4 | 81.9 |
| 038 | combat | 0.241 | 0.190 | 21.2 | 2.0 | 75.4 | 4.4 | 82.0 |
| 039 | combat | 0.241 | 0.189 | 21.2 | 1.8 | 75.5 | 4.4 | 81.9 |
| 040 | combat | 0.241 | 0.189 | 21.2 | 1.7 | 75.5 | 4.4 | 81.6 |
| 041 | combat | 0.236 | 0.190 | 20.4 | 1.8 | 75.7 | 4.4 | 82.6 |
| 042 | combat | 0.220 | 0.198 | 20.2 | 1.9 | 70.0 | 4.5 | 88.3 |
| 043 | combat | 0.232 | 0.192 | 20.2 | 1.9 | 75.0 | 4.4 | 84.8 |
| 044 | combat | 0.234 | 0.191 | 20.2 | 1.8 | 75.7 | 4.4 | 83.2 |
| 045 | combat | 0.238 | 0.190 | 20.6 | 1.7 | 75.7 | 4.5 | 81.7 |
| 046 | combat | 0.239 | 0.190 | 20.6 | 1.7 | 75.6 | 4.4 | 81.6 |
| 047 | combat | 0.239 | 0.190 | 20.6 | 1.9 | 75.5 | 4.4 | 81.0 |
| 048 | combat | 0.225 | 0.197 | 20.7 | 1.7 | 70.4 | 4.5 | 85.8 |
| 049 | combat | 0.239 | 0.190 | 20.8 | 1.8 | 75.4 | 4.5 | 80.7 |
| 050 | combat | 0.239 | 0.190 | 20.9 | 1.9 | 75.5 | 4.5 | 82.4 |
| 051 | combat | 0.239 | 0.190 | 20.8 | 1.7 | 75.5 | 4.5 | 81.9 |
| 052 | combat | 0.239 | 0.190 | 20.8 | 1.7 | 75.6 | 4.5 | 82.2 |
| 053 | combat | 0.234 | 0.191 | 20.1 | 1.7 | 75.6 | 4.4 | 83.6 |
| 054 | combat | 0.219 | 0.197 | 20.1 | 1.7 | 69.9 | 4.5 | 89.0 |
| 055 | combat | 0.230 | 0.193 | 20.1 | 1.7 | 74.6 | 4.5 | 85.4 |
| 056 | combat | 0.233 | 0.191 | 20.3 | 1.8 | 75.3 | 4.4 | 83.4 |
| 057 | combat | 0.237 | 0.190 | 20.4 | 1.7 | 75.8 | 4.4 | 81.3 |
| 058 | combat | 0.238 | 0.189 | 20.6 | 1.8 | 75.6 | 4.4 | 80.7 |
| 059 | combat | 0.238 | 0.189 | 20.6 | 1.9 | 75.6 | 4.4 | 80.4 |
| 060 | combat | 0.226 | 0.196 | 20.6 | 1.8 | 70.8 | 4.5 | 84.4 |
| 061 | combat | 0.240 | 0.190 | 20.6 | 1.9 | 75.5 | 4.5 | 79.7 |
| 062 | combat | 0.243 | 0.189 | 21.3 | 1.8 | 75.7 | 4.4 | 80.5 |
| 063 | combat | 0.243 | 0.189 | 21.3 | 1.7 | 75.7 | 4.4 | 80.6 |
| 064 | combat | 0.223 | 0.196 | 20.4 | 1.8 | 70.6 | 4.5 | 86.0 |
| 065 | combat | 0.236 | 0.190 | 20.4 | 1.7 | 75.8 | 4.5 | 82.5 |
| 066 | combat | 0.236 | 0.190 | 20.3 | 1.8 | 75.9 | 4.5 | 82.5 |
| 067 | combat | 0.236 | 0.190 | 20.3 | 1.8 | 75.8 | 4.5 | 82.3 |
| 068 | combat | 0.221 | 0.197 | 20.2 | 1.9 | 70.1 | 4.5 | 88.2 |
| 069 | combat | 0.235 | 0.191 | 20.4 | 1.7 | 75.5 | 4.5 | 83.4 |
| 070 | combat | 0.239 | 0.189 | 20.8 | 1.8 | 75.5 | 4.4 | 82.2 |
| 071 | combat | 0.239 | 0.190 | 20.8 | 1.9 | 75.5 | 4.4 | 82.1 |
| 072 | combat | 0.239 | 0.190 | 20.9 | 1.9 | 75.4 | 4.4 | 81.9 |
| 073 | combat | 0.240 | 0.190 | 21.0 | 1.8 | 75.3 | 4.4 | 82.1 |
| 074 | combat | 0.239 | 0.190 | 20.9 | 1.7 | 75.4 | 4.4 | 81.9 |
| 075 | combat | 0.221 | 0.197 | 20.3 | 1.9 | 70.1 | 4.5 | 88.6 |
| 076 | combat | 0.231 | 0.192 | 20.3 | 1.9 | 74.7 | 4.4 | 84.9 |
| 077 | combat | 0.238 | 0.190 | 20.3 | 1.8 | 76.0 | 4.5 | 81.0 |
| 078 | combat | 0.239 | 0.189 | 20.6 | 1.9 | 75.5 | 4.4 | 79.8 |
| 079 | combat | 0.219 | 0.190 | 20.5 | 1.8 | 67.4 | 4.5 | 84.2 |
| 080 | combat | 0.240 | 0.190 | 20.8 | 1.8 | 75.6 | 4.4 | 80.3 |
| 081 | combat | 0.240 | 0.190 | 20.7 | 1.8 | 75.7 | 4.4 | 80.5 |
| 082 | combat | 0.239 | 0.189 | 20.6 | 1.8 | 75.7 | 4.4 | 80.9 |
| 083 | combat | 0.221 | 0.198 | 20.5 | 1.9 | 70.1 | 4.5 | 87.8 |
| 084 | combat | 0.234 | 0.191 | 20.3 | 1.9 | 75.4 | 4.5 | 83.4 |
| 085 | combat | 0.236 | 0.190 | 20.3 | 1.7 | 75.8 | 4.5 | 81.8 |
| 086 | combat | 0.237 | 0.189 | 20.3 | 1.7 | 75.8 | 4.5 | 81.0 |
| 087 | combat | 0.238 | 0.191 | 20.5 | 2.0 | 75.4 | 4.5 | 80.5 |
| 088 | combat | 0.240 | 0.189 | 21.0 | 1.9 | 75.5 | 4.4 | 81.3 |
| 089 | combat | 0.241 | 0.189 | 21.1 | 1.7 | 75.5 | 4.4 | 81.5 |
| 090 | combat | 0.223 | 0.197 | 20.4 | 2.0 | 70.6 | 4.5 | 86.5 |
| 091 | combat | 0.237 | 0.191 | 20.5 | 1.7 | 75.6 | 4.4 | 82.5 |
| 092 | combat | 0.237 | 0.190 | 20.4 | 1.7 | 75.8 | 4.4 | 82.6 |
| 093 | combat | 0.237 | 0.190 | 20.4 | 1.8 | 75.9 | 4.4 | 82.4 |
| 094 | combat | 0.220 | 0.198 | 20.2 | 1.8 | 70.2 | 4.5 | 87.5 |
| 095 | combat | 0.234 | 0.191 | 20.3 | 1.7 | 75.4 | 4.5 | 83.6 |
| 096 | combat | 0.239 | 0.190 | 20.7 | 1.8 | 75.6 | 4.4 | 82.2 |
| 097 | combat | 0.239 | 0.190 | 20.7 | 1.7 | 75.6 | 4.5 | 82.1 |
| 098 | combat | 0.226 | 0.197 | 20.8 | 1.9 | 70.4 | 4.5 | 86.7 |
| 099 | combat | 0.239 | 0.190 | 21.0 | 2.0 | 75.3 | 4.4 | 82.6 |
| 100 | combat | 0.239 | 0.190 | 20.9 | 1.8 | 75.4 | 4.4 | 82.2 |

**Averages:** luma 0.237 · contrast sd 0.192 · ink 21.1% · edges 1.9% · mud band 74.2% · light 4.5%


---

## What 100 frames say

Four failures, each measured rather than asserted. Every number below is
reproducible from `tools/px-judge*.mjs` against `tools/shots/`.

### F1 — The value ladder is inverted: scenery is the brightest thing on screen

The level's solid pieces are painted from `PIECE_MATERIAL.twilight`:

| plane | colour | contrast vs backdrop `#14161c` |
|---|---|---:|
| `top`  | `#c3d0ee` | **11.69 : 1** |
| `mass` | `#7789b3` | **5.18 : 1** |

The player's cube is near-white `#e8e4d8`. Against the piece `top` it measures
**1.22 : 1** — the player camouflages into the platform they are standing on.
Against the piece `mass`, **2.75 : 1** — below the 3 : 1 floor for a shape the
eye has to track at speed.

So the three largest, flattest, whitest areas in every frame are *furniture*, and
the actor the player controls is the least separated object in the scene. This is
the inverse of the intended reading. `PIECE_MATERIAL`'s own header says the
*masses* were lifted to separate from the backdrop — and they were, at the cost of
swallowing the player.

**Prescription.** Pieces are the ground, so they take ground values: `top` becomes
a narrow lit edge (a 3–5 px chamfer, not a 46 px plane), `mass` drops to a mid-dark
slab, and the *player* becomes the single brightest pixel cluster on screen. The
value ladder becomes scenery < pieces < enemies < effects < player.

### F2 — Everything sits in the mud band

| band | share of frame |
|---|---:|
| dark (< .08) | 4.7% |
| **mud (.08–.30)** | **74.2%** |
| mid (.30–.65) | 16.5% |
| light (> .65) | 4.5% |

A frame that is 74% one narrow value band has no room to signal anything, because
a signal costs contrast. There is nowhere for a new element to *be* brighter
without becoming the F1 problem.

**Prescription.** Deepen the backdrop floor (more true-blacks under the district),
keep the mud band for architecture only, and reserve `.55–1.0` luma for actors and
effects. Move the mass, then the signals have space.

### F3 — Fixed scenery owns the saliency, in every act

Gradient energy per 90x90 tile, ranked across all 100 frames:

| tile | top-6 in |
|---|---:|
| (10,3) | 92/100 |
| (10,2) | 78/100 |
| (8,6) | 75/100 |
| (10,4) | 52/100 |
| (6,3) | 48/100 |
| (8,7) | 44/100 |

**4 of the 6 top-saliency tiles are the same scenery in >50% of frames.** The
turbine (`drawWorldIdentity`, `ring(710,225,145,'#83acb7',10)` on a `#101b25`
sky — roughly **8 : 1**) is the highest-contrast object in the game. It is not
interactive, not a target, and never changes. The source comment beside it reads
*"The lockworks' giant turbine is a place, not a second target reticle"* — the
intent was right, the measurement says the value does not honour it.

**Prescription.** Landmark contrast drops to ~3 : 1 (it is background: it should
be *found*, not *seen first*), and it gains depth haze. Live actors then own the
top saliency slots by construction, which is testable — see F3's gate below.

### F4 — Enemy AI state is present in the data and absent in the frame

The bot clears 12–75 kills per run, so `mode: 'rush'`, `'tell'`, hp and aim
all exist in state. In the frames the fang is a flat pink-red triangle. Its tell
state changes nothing the eye can separate at 1440x810: no scale, no value, no
silhouette change — the states differ by a few pixels of interior detail.

**Prescription.** Enemy state must be carried by *silhouette and value*, not
interior trim: idle (dim, small), tell (bright, expanding, high-contrast ring),
rush (elongated along its own velocity vector, saturated). That is the same
grammar the reference screenshot uses for its shard burst, applied to the enemy.

---

## The reference, correctly scoped

The user's instruction was **"copy only the effects and shattering and dash"**.
Read literally, the reference contributes exactly four things:

1. **A hard white core with a coloured bloom around it.** The saber is white in
   the middle and cyan at the edge — the glow is *behind* a solid core, never a
   diffuse haze. Current game slashes are a single flat crescent band.
2. **Shards as filled, angular solids.** The burst is dozens of *closed triangular
   plates* with distinct fill and edge, at wildly different scales, with a few
   long thin spikes. They read as broken pieces of a solid, not as particles.
3. **A chained, segmented beam.** The link beam is literal square segments in a
   row with visible gaps — a chain, not a gradient line.
4. **A radial fracture with irregular branches.** The meter's fracture is
   lightning, not a ring.

What is **explicitly not** copied: its black void background, its grid, its
monospace HUD, its cyan/orange/red palette, its neon saturation. The user's own
words: *"don't make it so much neon."* So every one of the four is re-expressed in
`corePalette(id)` hues at low saturation with a dark core — which is also what
makes them survive on this game's mid-value backdrop instead of a black void.

---

## Gates this audit proposes (so regressions are caught, not argued about)

| gate | measure | target |
|---|---|---|
| G-PLAYER | contrast(player, piece it stands on) | **≥ 4.5 : 1** |
| G-GROUND | share of frame in `.08–.30` mud band | **≤ 55%** |
| G-SCENERY | top-6 saliency tiles that are static scenery | **≤ 2 of 6** |
| G-ENEMY | saliency rank of nearest live enemy | top 10% of tiles |
| G-NEON | pixels with sat > .45 and luma > .55 | **≤ 0.5%** (currently 1.0% peak) |

These are measurable from the same harness, so they can live in the test suite
rather than in a review comment.
