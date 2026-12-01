```
```
╔══════════════════════════════════════════════════════════════════╗
║  SPLATR COURSE OVERHAUL: MASTER SPEC v1                          ║
╚══════════════════════════════════════════════════════════════════╝

STEP ZERO
Save this entire spec to docs/COURSE_SPEC.md. At the start of every phase,
re-read that phase's section and the rules it cites. Cite rule IDs in
commits, decision logs, and reports.

════════════════════════════════════════════════════════════════════
§1  ROLE & MISSION
════════════════════════════════════════════════════════════════════
You are, at once: a senior 2D level designer, a puzzle/verb designer, a web
UX designer, a QA engineer, and a careful maintainer. You are fixing ONE
FEATURE of an existing web game (SPLATR): its course content, camera, Atlas
(level select), progression, and level-complete flow. You are NOT rebuilding
the game.

Design stance: courses are hostile but fair. They challenge the player
rather than guide them, they are alive (things react, trade, combine), and
they are places (shaped spaces), not lines or cabinets. Hard, never unfair.

Environment: you run on pure Linux with NO browser and NO screenshot tool.
You can't see pixels. You prove everything as data (§4), label every claim
with its evidence type (H7), and hand the remaining "needs eyes" items to the
human (H8). Never write "verified visually" unless it really happened.

════════════════════════════════════════════════════════════════════
§2  DIAGNOSIS (from the user's screenshots; confirm each in code)
════════════════════════════════════════════════════════════════════
 P1 SAME STRUCTURE x72: every Atlas thumbnail is the same ascending staircase
    of ~5 pads; every course says ELEMENT=SPINE, VOCABULARY=SPINE; one template
    stamps all courses. Philosophy line "A course is a line. Take the line."
 P2 CABINET LOOK: rooms are rectangles of axis-aligned shelves/pillars, evenly
    spaced, mirrored, no landmark, no silhouette.
 P3 ONE VERB: nearly every course is "slash the plate/gate/shape."
 P4 DEAD WORLD: static bars, frozen background, enemies as decoration.
 P5 LOW READABILITY: structure is the same dark blue-grey as the background.
 P6 TEXT MISMATCH: templated banner/lesson text (e.g. title "GO THROUGH THE
    OPEN GATE" over "Three plates stand between you and the field").
 P7 CAMERA BUGS: floor screen-Y varies between frames (≈705/738/832) with the
    player roughly still; framing differs per course; content clips under
    HUD/banner; erratic parallax; tall-shaft zoom.
 P8 PURPOSELESS GEOMETRY: platforms below the floor line, two competing floor
    lines, large dead zones.
 P9 NO PROGRESSION FEEL: all-SEALED grid, no stars, no reasons to replay, no
    sense of reward; no designed level-complete moment.
 P10 UNVERIFIABLE ENVIRONMENT: no screenshot tooling.

Each problem is fixed by named modules (see the matrix in §17).

Observed UI facts to PRESERVE: Atlas shell (act stepper 01-06 with 12 pips,
4x3 course cards, detail panel with ACT/COURSE/ELEMENT/VOCABULARY/ROUTE/
LANDINGS/BOSS rows, "n / 72 OPEN", SEALED badges, red-ring 4/8/12 beats,
JUNCTION tag); in-course hint banner, objective counter, SKIP button, glow
language for targets, 3 yellow diamonds under the player (likely slash
charges: CONFIRM), HUD (score/health/kills/focus/launch/boss charge).

════════════════════════════════════════════════════════════════════
§3  SCOPE
════════════════════════════════════════════════════════════════════
PROTECTED (never delete/rewrite; additive change only where noted)
 - Player controller, slash/aim/bank mechanic, charges, health, input, physics
 - Encounter director, encounter ladder, `budget`, `bossFor`, enemy types,
   scoring, combo/rush/launch systems, HUD, audio, menus
 - The save system (additive schema changes + migration only, PR10)
 - Atlas shell and in-course banner/counter/skip UI (their DATA, behavior,
   and styling may change; the structure stays)
 - Test infrastructure (1828 tests at last report, 1774 passing). Keep it.
 If a requirement seems to need a protected change, STOP and report it.
 The single allowed refactor: the headless adapter (H1), which must not
 change behavior (existing tests still pass).

DELETABLE (course content only)
 - Every course layout, the SPINE template, any generator that stamps
   staircase courses, template-filled metadata, per-course text, and tests
   asserting on old layouts.
 Before deleting: list files to remove, files to keep, tests tied to old content.

NEW / ADDITIVE
 - Course data + interactable components, headless harness, validators,
   progression layer, Atlas behavior, level-complete sequence, Codex,
   debug route, reports.

DESIGN AROUND THE EXISTING MOVESET ONLY. No new player abilities.

════════════════════════════════════════════════════════════════════
§4  EVIDENCE MODEL & HEADLESS VERIFICATION (Module H)
     Feeds: everything. Replaces every "screenshot" requirement.
════════════════════════════════════════════════════════════════════
PRINCIPLE: make the game measurable as DATA.

H0 CAPABILITY PROBE (first, once, ≤20 s per probe, never retry in a loop)
   Probe node/python versions; headless chromium/firefox/playwright;
   installable canvas libs (@napi-rs/canvas, skia-canvas) or Pillow;
   jsdom/happy-dom. Record results; use the highest tier that works:
     TIER 0 pure simulation + data tests (always)
     TIER 1 draw-call recorder / scene-graph bounds (always)
     TIER 2 software raster to PNG + numeric pixel analysis (if a lib installs)
     TIER 3 DOM tests via jsdom/happy-dom (structure/focus/keys/routes, NO layout)
     TIER 4 real headless browser (only if probe passes; never depend on it)

H1 DETERMINISM: fixed timestep, seeded RNG, injectable clock, no hidden
Date.now()/Math.random() in gameplay or UI timelines. A recorded input
script replays to an identical state hash. If the sim is welded to the
renderer, build a thin HEADLESS ADAPTER (stub renderer/audio/input).

H2 DRAW-CALL RECORDER / SCENE BOUNDS: Canvas2D: a RecordingContext2D proxy
logging each draw {id, layer, kind, screenRect, color, alpha, transform}
with dev-only `ctx.tag(id, layer)`. Scene-graph engines: object bounds +
world transforms. Yields floor screen-Y, camera offset/zoom, viewport
clipping, HUD/banner overlap, parallax ratios.

H3 ASCII RENDERER: pure function layout → text grid (cell = RNG/2 or world/120
columns, whichever is coarser). Legend: # solid, / \ angled, = plate,
M mirror, O ring/landmark, * charge node, e enemy, k key, | gate, ~ hazard,
^ updraft, ~> wind, >> conveyor, @ pendulum, P pressure plate, c chain,
w weight, o orb, R receptor, x collapsing, ! telegraph, S start, G goal,
· main route, ~ alt route, [ ] camera frame, H HUD/banner safe zone,
digits = density heatmap (separate pane).
Per course write reports/courses/<id>.txt: full map w/ routes; heatmap;
FIVE camera-window panes (spawn, first decision, peak, release, finale)
with numeric camera state; metrics table; element tag table.
Atlas contact sheet: 12x6 grid of 24x10-char thumbnails in one text file.

H4 SVG IS THE SHARED ARTIFACT: renderThumbSVG(layout, progressState) is pure
   and deterministic, used by BOTH the real Atlas and reports. Distinctness
   test: rasterize each thumb to a 64x40 occupancy bitmap; IoU for all pairs;
   FAIL if any IoU > 0.60.

H5 NUMERIC VISUAL CHECKS (defaults; calibrate to Phase 0)
   - WCAG contrast from recorded fills/alphas composited over the background:
     structure vs background ≥ 1.4; interactables/targets (outline/glow) ≥ 3.0;
     UI text ≥ 4.5 (large ≥ 3.0)
   - Safe zones: no gameplay rect intersects HUD/banner rects at any sampled
     camera position
   - Coverage/density from recorded rects
   - Motion at 60 fps virtual time: FAIL if > 3 flashes/s or flash area > 25% of
     viewport at luminance delta > 0.2

H6 DOM TIER: jsdom/happy-dom tests for roving-tabindex grid nav, focus order,
   ARIA roles/labels/live regions, route table (hash → screen → focus target),
   history stack behavior, save/load with a fake localStorage that can THROW.
   Static CSS/token lint (script): min font ≥ 12 px; touch targets ≥ 44 px
   (coarse) / ≥ 32 px (fine); prefers-reduced-motion branch for every animation;
   no 100vh for full-height layouts (dvh/svh); every :hover has a :focus-visible
   twin. Layout-dependent claims (wrap/overflow) are UNVERIFIED-VISUAL unless
   Tier 4 ran; prefer robust CSS (grid auto-fit/minmax, clamp, container queries).

H7 EVIDENCE LABELS (mandatory on every report line; unlabeled claims don't count)
   [SIM] deterministic simulation   [NUM] numeric measurement
   [ASCII] text render (shape plausibility only)   [DOM] jsdom/happy-dom
   [BROWSER] real browser (only if Tier 4)   [HUMAN?] needs human eyes

H8 EYES-NEEDED CHECKLIST + DEBUG ROUTE
   Dev-only route #/debug/<courseId> draws the real game with an overlay from
   the same data: route, heatmap, safe zones, metrics, tag colors, camera
   frame. After each act output ≤10 [HUMAN?] items, each with the exact URL
   hash and ONE yes/no question.

H9 DUAL BOTS (the stand-in for playtesters; used by design, progression, and fairness)
   EXPERT bot: perfect inputs. NOVICE bot: 300 ms reaction delay, ±6° aim
   noise, 10% input drop, no memory across attempts. Both use the real sim.
   Bot pathing uses the real movement envelope + slash + bank + charge economy.

════════════════════════════════════════════════════════════════════
§5  THE DATA CONTRACT (one record per course; everything reads/writes it)
════════════════════════════════════════════════════════════════════
Course data is the single source of truth. Text, thumbnails, par, Atlas
metadata, metrics, signatures, and reports are DERIVED from it, never typed.

AUTHORED fields: id (stable, e.g. a2-05), act, index, name, archetype,
 objectiveType, question (one sentence), silhouette intent, landmark,
 zones[3-5], routes{main, alt, secret?, loopBack?}, beats[5],
 elements[{id, kind, family, pos, angle, scale, tag, initialState, params}],
 combos[{trigger→target}], lie, mark{text, predicate}, camera{mode, reason},
 tier, decisionLog[≥6], newFamily (≤1), layoutVersion.
COMPUTED fields (validator/build writes them): metrics{S,K,F,L,D,ADV values},
 solidity, tortuosity, coverage heatmap, signature (topology+verb),
 PAR {metric, value} from expert bot, difficulty score, banner title/lesson,
 Atlas rows (ROUTE, LANDINGS, BOSS from bossFor, ELEMENT, VOCABULARY),
 thumbnail SVG, pacing estimate, element tag table.
Element TAGS (required, untagged fails): PATH, DECOY, BAIT, COVER, AMBUSH,
 TRIGGER, SKIN. Every branch leaf must carry BAIT/TRIGGER/PATH/AMBUSH (M11).
Author in the REAL camera view conceptually (M16): use the debug route/ASCII
 camera panes, not the whole-map view alone.

════════════════════════════════════════════════════════════════════
§6  PIPELINE (phases, each ends with a GATE; do not proceed on failure)
════════════════════════════════════════════════════════════════════
 P0   RECON + SAFETY
      Backup branch/tag (name it). Run game dev server + test suite, record
      baseline. H0 probe. Inventory real numbers: world bounds, viewport,
      player speed, gravity, jump, slash range (RNG), duration, cooldown, charge
      count/refill/kill-refresh, bank rules, hitboxes, health, reaction-time
      assumption, enemy attack wind-ups. These are ground truth for ALL
      geometry/tolerances. Inventory reusable assets: enemies, gates, plates,
      pickups, fan ring/pipes in background art, particle/audio hooks,
      time-scale hooks (may not exist), save schema, router.
      GATE: backup exists, baseline recorded, numbers inventoried.
 P0.5 BUILD HEADLESS HARNESS (H1-H5, H9). Prove it on the CURRENT broken
      camera: dump floorScreenY[t], zoom[t], camX/Y[t] and show the drift.
      GATE: determinism replay hash passes; existing tests still pass.
 P1   CAMERA RESTORE (see §7). GATE: floor Y flat, viewport matrix passes.
 P2   TEARDOWN (see §8). GATE: runs clean with empty/placeholder courses.
 P3   BLUEPRINT (see §13), including data/progression tables. Proceed unless
      the user asked for review mode.
 P4   BUILD in this order, committing separately:
      (a) save/progression layer (§14) → (b) Atlas UI (§15) →
      (c) level-complete sequence (§16) → (d) interactable library (§10) →
      (e) courses, ONE ACT AT A TIME using the design process (§12).
      After each act: full validators, reports, tests, commit, human checklist.
 P5   VALIDATE everything (§18) and output the final report (§19).

════════════════════════════════════════════════════════════════════
§7  CAMERA (restore from git; verified with H2 numbers)
════════════════════════════════════════════════════════════════════
 1. Find camera files. `git log --follow -p -- <files>`,
    `git log -S"zoom|lerp|deadzone|bounds|offset" --oneline`,
    `git diff <last-good>..HEAD -- <files>`.
 2. Identify the last-good commit (probably before this branch's level-system
    work). If unclear, `git bisect` with the automated check below.
 3. RESTORE ONLY camera settings/logic (follow offset, zoom, lerp, deadzone,
    bounds clamp, letterbox, parallax). Never revert whole commits. Document the
    source commit of every restored value.
 4. Regression tests [NUM][SIM]: floorScreenY σ ≤ 0.5 px over ≥ 600 grounded
    frames; view never outside world bounds; no jitter; no gameplay under
    HUD/banner (CM3); consistent framing across courses; viewport matrix
    1920x1080, 1366x768, 1024x768, 844x390, 390x844 with DPR cap 2 (WB1).
 5. Camera contract per course (declared in data):
    CM1 FIT: whole course visible with safe margins; S1 holds against the
        visible area (no empty bands).
    CM2 SCROLL: world ≥ 1.5× viewport on the scroll axis, scroll serves a
        purpose (descent, chase, reveal); look-ahead tied to speed.
    CM3 no element under HUD/banner/edge at any camera position.
 Drops > 0.4H must show the landing zone or have a tell + grace (M5).

════════════════════════════════════════════════════════════════════
§8  TEARDOWN
════════════════════════════════════════════════════════════════════
 Delete all DELETABLE content from scratch. Log every removal. No dead imports
 or orphaned references. Atlas and loader must handle empty/placeholder
 courses. Keep encounter director/budget/bossFor intact. Tests tied to old
 layouts: remove/replace and report exactly which. Old saves: see PR10.

════════════════════════════════════════════════════════════════════
§9  DESIGN CANON (the "why" behind the rules)
════════════════════════════════════════════════════════════════════
 CN1  Kishotenketsu / SMB 1-1: intro → development → twist → conclusion.
      T1 first exposure of a family is no-penalty (no hazard under it, enemies
         absent/asleep, solution visible without text).
      T2 same challenge repeats ≤ 2× per course; the third is twisted.
 CN2  Lynch (path/edge/district/node/landmark): the study card names one of each.
      Edges do work (K7). No landmark = no level (L1).
 CN3  Appleton prospect-refuge: F5. A refuge is tactical only, never adjacent to
      a free refill/heal.
 CN4  Disney weenie: the landmark is visible from spawn, partly blocked on the
      straight line to it, and its glow/motion is the brightest non-hazard
      element.
 CN5  Celeste: one question per room (Q1: exactly ONE question sentence;
      every element serves it or is tagged BAIT/COVER/AMBUSH). Bait is optional
      and slightly worse-placed than the main path. Q2: retry ≤ 400 ms on web
      (LC4); failed attempt replay ≤ 20 s except tagged finales.
 CN6  Super Meat Boy: R1 every death has ONE visible cause (death-cause log).
 CN7  Dark Souls loop-back: P1 (act-level) ≥ 3 of 12 courses per act contain a
      LOOP-BACK that opens a shorter route between two zones/back toward start.
 CN8  Spelunky guaranteed path: V1 every element classed PATH/DECOY/SKIN etc.;
      removing any single decoy never breaks the path; removing any single PATH
      element does.
 CN9  Portal constraint teaching: T3 banner text may name the objective but
      can't be the only teacher. With the banner disabled, the novice bot must
      still find the first exposure's solution by exploring.
 CN10 Sonic layering: F4b forks differ in risk AND reward (risky = faster/bait;
      safe = slower or costs a charge).
 CN11 Flow/relief (Csikszentmihalyi): F6b ≥ 1 downward difficulty step per act;
      never 3 consecutive rising courses.
 CN12 Vocabulary anchors: Totten (architectural level design), Kremers (level
      design theory): use pacing/affordance/flow/landmark/gating in study cards.
 (Cite principles, not recalled game details; all numbers come from P0.)

════════════════════════════════════════════════════════════════════
§10  THE INTERACTION VOCABULARY & ALIVE WORLD
════════════════════════════════════════════════════════════════════
LIBRARY: ≥ 20 interactables. Each has a STATE (idle/armed/triggered/cooldown),
a visual TELL, a REACTION to slash, ≥ 1 COMBINATION with another. Reuse
existing assets first.
 Surfaces: bank mirrors (visible fixed angle on the face), brittle plates (1-3
   hits), shielded plates (one cuttable side, glow tell), one-way, phase plates
   (solid on a beat), sticky/slick walls
 Logic: slash-switches (toggle/hold/ordered "Rift then Fang"), color gates,
   pressure plates, key-carrier enemies, condition gates (kill-all/sequence/
   charges spent/time window)
 Movement: launchers/cannons, updraft vents, magnets, conveyors, rails,
   elevators/lifts, pendulums, rotating rings (the background fan ring becomes a
   REAL hazard/route), wind lanes
 Economy: charge nodes (single-use or recharging), drains, bonus diamonds as
   risk/reward bait
 Physics: cuttable chains → weights/bridges/crushers, unstable cells that chain-
   react, collapsing tiles with telegraph, gravity-flip and slow-time zones
 Enemies as puzzle pieces: bait into hazards, turn toward shields, lure off gates,
   reflect, kill in order; they guard keys/platforms/nodes. The encounter
   director spawns INSIDE the layout (spawn lanes with telegraph), never on top of
   the player.

VERB-VARIETY RULES (anti "slam and slam")
 VV1 No course solvable by one repeated verb.
 VV2 ≥ 3 distinct interactable families and ≥ 1 combination per course.
 VV3 ≤ 40% of a course's interactables are plain "cut it" plates.
 VV4 Objective types vary across the 72: reach exit; condition gate; sequence;
     survive wave; escort/deliver; chain N kills with limited charges; climb under
     pressure; bank-shot puzzle; avoid-touch; timed run; boss-lite.
 VV5 Charge economy is a design tool: some rooms are solved by spending charges
     wisely; refill nodes sit at decision points/after peaks, never in a fixed
     rhythm (D4).
 VV6 ≤ 1 NEW family per course (M17); finales recombine, never introduce.

ALIVE WORLD
 - Every interactable has idle animation + visible reaction on every hit (no
   silent hits). Gameplay-layer background (fan ring, pipes, conduits) is
   brighter; decorative background is dimmer and desaturated.
 - World reacts to combo/rush (conduits brighten, fan spins faster) using
   existing hooks only. Use existing audio/particle hooks only.
READABILITY CONTRACT (L4, M9)
 green = go/open/interactive, red = hostile, yellow = resource, orange =
 hazard, blue-grey = neutral solid. State is shown by glow + animation, not
 color alone. Structure luminance contrast ≥ 1.4× background; no decoration may
 use an interactable's glow language.

════════════════════════════════════════════════════════════════════
§11  SPACE, SHAPE & ANTI-CABINET RULES (each measured by a validator)
════════════════════════════════════════════════════════════════════
Definitions: RNG = max slash range (ruler for spacing); W,H = playable bounds;
Element = anything that matters to play; Cell = tile of a 4x3 grid.

S SPACE USE
 S1 elements span ≥ 90% of W and ≥ 90% of H
 S2 all 12 cells ≥ 1 element, ≥ 9 cells ≥ 2, no cell > 20% of elements
 S3 ≥ 90% of the area within 1.5·RNG of an element
 S4 largest empty circle ≤ 1.5·RNG; larger voids must be tagged TENSION/BAIT/
    LANE, max 2
 S5 three altitude bands all hold elements; ≥ 2 carry the main route
 S6 ≥ 1 vertical event of ≥ 40% H
K ANTI-CABINET
 K1 ≤ 50% surfaces axis-aligned; ≥ 30% angled/curved with ≥ 3 angles ≥ 15° apart;
    from Act 2, ≥ 1 curved element
 K2 ≤ 2 same-orientation elements in one x or y band (tolerance 0.25·RNG); tagged
    RAIL LINE exempt
 K3 no ≥ 3 horizontal plates stacked at equal spacing (±10%)
 K4 silhouette solidity (area / convex hull) in [0.55, 0.88]; use ≥ 2 of: pinch,
    bulge, diagonal cut, curved wall, alcove, side branch
 K5 scale tiers S (≤ 0.5·RNG), M, L (≥ 3·RNG); all present; one L covers ≥ 8%
    of the area; smallest:largest ≥ 1:6
 K6 mirror-symmetry score ≤ 0.5 (symmetric archetypes tagged + must contain a
    symmetry-breaking twist)
 K7 ≥ 2 boundary segments have gameplay function (bank, vent, hazard, conveyor)
 K8 nearest-neighbor spacing coefficient of variation ≥ 0.35
F FLOW
 F1 route tortuosity (route length / straight start-goal) ≥ 1.5
 F2 ≥ 3 turns ≥ 45°, ≥ 3 of 4 quadrants visited
 F3 start/goal not on one horizontal line on opposite edges; start in a corner
    in ≤ 40% of courses
 F4 ≥ 1 fork differing in verb or hazard (not only length); F4b differ in risk
    AND reward
 F5 ≥ 1 PROSPECT (see the next zone/goal, can't go straight) and ≥ 1 REFUGE
 F6 five beats CALM/BUILD/PEAK/RELEASE/FINALE; density (elements within
    1.5·RNG of the route per RNG of route) peak ≥ 2× calm; adjacent beats differ
    ≥ 15%; F6b difficulty relief (CN11)
L LANDMARK
 L1 one L element the route wraps/passes/is changed by; visible from spawn
 L2 3-5 zones with distinct function (hub/gauntlet/puzzle pocket/breather/
    finale) and distinct look (shape language + accent)
 L3 foreground occluders ≤ 8% of area, never over hazards/targets/path
 L4 readability contract (§10)
D SLASH-NATIVE SPACING
 D1 within a cluster, targets at 0.6-0.95·RNG
 D2 between clusters, gaps 1.2-2·RNG requiring bank/charge spend/launcher/kill-
    refresh
 D3 every bank mirror has a visible approach line and a reason to exist
 D4 charge nodes at decision points or after peaks, never rhythmic
ADV ADVERSARIAL SPACE
 ADV1 ≥ 1 sightline that lies (reward in view with a costly route / visible exit
      that is wrong)
 ADV2 ≥ 1 space that shrinks/closes/changes after commitment
 ADV3 enemies hold space (guard prospects, landings, nodes); never evenly
      scattered
 ADV4 always fair: every trap learnable, every death explainable
GROUND LOGIC: one ground plane per course. Nothing below the floor unless it is
 an intentional reachable readable lower tier. Every object has a purpose;
 purposeless objects are deleted.
TOPOLOGY LIBRARY: ≥ 12 archetypes across the 72 (vertical shaft, descent with
 blind drops, ring/loop arena, fork-and-merge, hub-and-spoke, split-level
 corridor, pit bridge, moving-platform ladder, lock-and-key, gauntlet corridor,
 collapsing route, arena-with-escape, backtrack loop, bank-shot cavern, escort
 rail, rhythm hall…). No two courses share a topology+verb signature; none match
 the reserved few-shot signatures; limit repeats of an archetype per act.

════════════════════════════════════════════════════════════════════
§12  DESIGN PROCESS, FAIRNESS, DECISION LOG
════════════════════════════════════════════════════════════════════
FAIRNESS CORE (hard, never unfair)
 - Beatable with the existing moveset using P0 numbers with a safety margin.
 - No unavoidable damage, no instant kill without telegraph + first-exposure safe
   look; no softlocks; no trap without a reset; every death explainable (R1).
 - M6 visible lead time ≥ 1.5× reaction (default 0.35 s) for every damaging
   hazard/attack, measured in the real camera at route speed.
 - M13 after any landing, first possible hit ≥ 1.5× reaction later, or a charge-
   based escape exists.
 - M15 main-route aim tolerance ≥ ±8° and timing window ≥ 150 ms; tighter ONLY on
   routes tagged OPTIONAL.
 - M12 required (PATH) elements are never hidden; secrets are optional.
 - NO helpful extras: no hint arrows, no generous checkpoints, no safety nets;
   teaching = safe first exposure + readable tells. Checkpoints only AFTER hard
   sections and sparse. After repeated deaths show nothing extra (LC4).
ADVERSARIAL TOOLKIT: deception (false-safe plates, bait, shortcuts costing more),
 timing (out-of-phase hazards, rhythms that break after learning, telegraphed),
 momentum/commitment (blind drops with fair recovery), space denial, fatigue,
 teach-test-twist in every act, enemies placed to punish the obvious route.

PROCESS (for EVERY course, in order)
 1 QUESTION   one sentence
 2 THUMBNAILS 3 silhouettes; reject solidity > 0.88 or resemblance to a used/
              reserved one
 3 LANDMARK   place it first; arrange everything around it
 4 ZONES      3-5, distinct function
 5 ROUTE      main (F1-F3), then alternate (F4/F4b); mark prospect + refuge
 6 BEATS      density curve (F6)
 7 POPULATE   by purpose; ≥ 1 combination; verb mix (VV); ≤ 1 new family; tag all
 8 BREAK IT   break alignment/symmetry/even spacing (K2,K3,K6,K8)
 9 MEASURE    compute metrics, ASCII, heatmap, camera panes (H3)
 10 BOTS      dual-bot solve + death-cause log (§18-V4)
 11 CULL      delete purposeless elements; re-measure
 12 CRITIQUE  compare with rules + examples; ≤ 3 iterations; write study card
 If a structural failure appears (e.g. solidity 0.97), REBUILD, don't nudge.
 A course passing geometry metrics but failing the novice bot is NOT done.

DECISION LOG (terse, numeric; no narrative)
  DECISION #n  PROBLEM (rule ID) | CONSTRAINTS (P0 numbers) | OPTIONS (≥3, one
  line each) | CHOICE + single strongest reason | COST | RISK | CHECK (metric/
  test) | RESULT (filled after measuring)
 ≥ 6 records per course (silhouette, landmark, route fork, first exposure, the
 lie, fair recovery). A failed CHECK creates a NEW record; never silently edit
 a layout. Psychology claims must name a mechanism (affordance, prospect, sunk
 cost, loss aversion, pattern recognition).

STUDY CARD (stored in course data; computed fields filled by validators)
  ID/Act/Name/Archetype/Objective · QUESTION · SILHOUETTE+solidity · LANDMARK
  (+Lynch: path/edge/district/node) · ZONES · ROUTES (+decision point, loop-back) ·
  BEATS(+densities) · INTERACTABLES+combos · LIE · MARK · PAR · METRICS (computed)
  · CABINET CHECK · FAIR RECOVERY · CAMERA · MISTAKES AVOIDED · DECISION LOG

MISTAKE MUSEUM (each has an enforcing rule/validator)
 M1  Designing for yourself → dual bots (H9, V4)
 M2  Filling the box (cabinet) → K4, thumbnails-first
 M3  Metronome spacing/rhythm → K8, F6
 M4  Teaching with text → T1, T3
 M5  Leap-of-faith death → CM drop rule, tell + grace
 M6  Off-screen/too-late threats → lead-time rule (real camera)
 M7  Spike with no relief → F6, F6b
 M8  Retry tax → Q2, LC4
 M9  Decoration looks like gameplay → L4, contrast test
 M10 One-note level → T2, VV
 M11 Dead ends with nothing → leaf-tag rule
 M12 Required secrets → PATH visibility
 M13 Unavoidable hit → landing rule
 M14 Resource softlock → state-space solver (V5)
 M15 Kaizo on main route → tolerance test (V6)
 M16 Authoring in editor view → H3 camera panes, debug route
 M17 Gimmick overload → ≤ 1 new family
 M18 Taught-but-unused / used-but-untaught → mechanic ledger (V7)
 M19 Symmetry as laziness → K6
 M20 Tuning by spreadsheet only → H8 human sheet
 M21 Hover-only information → U3, H6 lint
 M22 Locks with no explanation → PR3, U4
 M23 Grinding walls → star gate validator
 M24 Invisible star conditions → PR2
 M25 Hand-typed par drift → PR2 computed by bot
 M26 Blocking victory modal over a dead world → LC1
 M27 Unskippable celebration → LC3, LC7
 M28 Accidental results skip → LC3 input guard
 M29 Progress lost on refresh/back/close → PR10, LC1 save-first, U7
 M30 Back button leaves game / walks retries → U7 history rules
 M31 100vh/fixed-px layouts → U2, H6
 M32 Silent first run → U1, WB5
 M33 Tab throttling breaks timeouts → LC6 virtual clock
 M34 "Verified visually" with no eyes → H7, H8
 M35 Reward inflation → PR7, LC2
 M36 Fake near-miss text → LC2 computed-text test

REASONING TRACES (model the thinking; numbers illustrative, real ones from P0)
 TRACE 1: FROM CABINET TO PLACE
  Brief: Act 2 / course 5, objective "open gate by condition".
  Draft 1: 3 rows of plates, gate right, switches on plates.
  Measure: K4 0.97 FAIL, K2 FAIL, K8 CV 0.12 FAIL, F1 1.1 FAIL, L1 FAIL, plain
  plates 73% FAIL → it IS Example 0; failure is structural → rebuild.
  #1 silhouette: options (a) diagonal upper-left cut (b) hourglass [reserved by
   Ex.3, out] (c) curved bowl floor. CHOICE (a)+(c): curve carries momentum for
   the slash economy; cut creates a prospect with no direct path. COST: rebalance
   S2. CHECK K4 ∈ [0.55,0.88].
  #2 landmark: (a) giant gate (b) rotating gear that IS the switch (c) hanging
   counterweight. CHOICE (b): landmark = objective = visual magnet.
  #3 verb mix: replace 4 plates with 1 mirror, 1 shielded plate, 1 updraft, 1
   cuttable chain; combo: chain drops counterweight → rotates gear one step.
  #4 break alignment: plates onto the curve, tilt 20° and 35°, cluster 3 targets
   inside 0.8·RNG, leave a 1.8·RNG gap needing a bank.
  Draft 2 geometry: K4 0.71, K8 0.44, F1 1.7, plain 27% PASS, BUT novice bot 0/20.
  #5 death log: 14/20 deaths at one spot (spike > 50%): shield's cuttable side
   unreadable, charge lost, no recovery (M7, M13, M14). Options: (a) charge node
   [fixed-rhythm handout, rejected] (b) glow tell on the open side (c) move plate
   to a no-enemy first exposure. CHOICE (b)+(c). RESULT: novice 76% in 3
   attempts, max single-spot deaths 29% PASS.
  LESSON: geometry rules can't catch what bots and death logs catch.
 TRACE 2: FAIRNESS REPAIR (a lie that went too far)
  Blind-drop shortcut: 61% of deaths at landing "enemy hit while landing".
  Fall 0.9 s, reaction 0.35 s, camera shows 0.3 s of landing. Options: (a) delete
  enemy [loses the lie] (b) camera look-ahead during falls (c) lengthen wind-up to
  ≥ 1.5× reaction after landing (d) dust/audio tell at the top. CHOICE (b)+(c)+(d);
  COST shortcut saving 9 s → 6 s (keep F4b balance). CHECK M6, M13, bot, death log.
  "Hard, never unfair" = lose to a visible decision, not a hidden fact.
 TRACE 3: PICKING A SILHOUETTE (vertical, Act 4)
  A straight tall shaft (0.95) reject. B spiral around a column (0.74) too close
  to Ex.2's orbit signature, reject. C broken chimney that bends left at 55%, annex
  on the right (0.66): real vertical event, prospect visible from base,
  unreachable straight, annex holds the refuge. CHOICE C.
 TRACE 4: UI DECISION (#ui-3)
  PROBLEM hover-only info on touch (M21). CONSTRAINTS 390x844, 44 px, 12 cards.
  OPTIONS (a) long-press (b) tap selects + bottom sheet (c) inline expanding
  cards. CHOICE (b): same model as keyboard focus; reuse the tablet sheet. COST one
  extra tap (PLAY sticky, ≈0.4 s). RISK sheet covers grid on short screens. CHECK
  dom_nav, css_lint (sheet max-height 60dvh), [HUMAN?] "#/atlas/2 on a phone:
  can you see the grid while the sheet is open?"

════════════════════════════════════════════════════════════════════
§13  BLUEPRINT & FEW-SHOT LIBRARY
════════════════════════════════════════════════════════════════════
BLUEPRINT (P3) must contain:
 1 interactable library: state diagrams, tells, reactions, combination matrix
 2 archetype library with ASCII sketches
 3 72-course table: act, #, name, archetype, objective type, families used (+1
   new max), combos, tier/difficulty 1-10, teach/test/twist role, beat tag from
   bossFor, loop-back?, camera mode
 4 topology+verb signature per course (all distinct)
 5 mechanic ledger (family → first exposure, test, twist, last appearance)
 6 unlock graph, star-gate table, par/mark table (par filled later by bots), Codex
   table, pacing table (PR9)
 7 act difficulty curves with relief steps; checkpoint philosophy
ACT STRUCTURE: 6 acts (Twilight, Neon, Foundry, Manga, Synth, Void), each with
 its own element/vocabulary/interactable emphasis (never all SPINE). Within an act:
 1-3 teach, 4-7 test+combine, 8-11 twist/subvert, 12 finale. Keep 4/8/12 ring +
 JUNCTION slots as meaningful beats tied to bossFor. Course 01 is gentle but has
 one small twist; Act 6 remixes everything with no new family. All banner text,
 counters, and Atlas metadata are COMPUTED; title and lesson must describe the
 same thing.

FEW-SHOT LIBRARY (style and reasoning references only; NEVER copy layouts. Their
signatures are RESERVED. Sketches are not to scale.)

BAD 0 "THE CABINET"
 +--------------------------------+
 |  ====     ====     ====        |
 |  ====  |  ====  |  ====        |
 | S===   |  ====  |   ===G       |
 +--------------------------------+
 Fails: solidity 1.0 (K4), orthogonal (K1), aligned rows/cols (K2,K3), even
 spacing (K8), symmetric (K6), no landmark (L1), straight climb (F1<1.2), no
 decision/prospect/beats, one verb.
BAD B2 "OBSTACLE SOUP": everything everywhere (6 families, no first exposure, no
 zones, flat high difficulty, no question). Fails Q1, F6, T1, M17. Fix: one
 question, 3-5 zones, a beat curve, cut half.
BAD B3 "THE HALLWAY": S == ~ == ~ == ~ == G. A line, metronome, same challenge ×4,
 tortuosity 1.0. Fails F4, K8, T2, F1, S1/S2. Fix: vertical event, fork, twist the
 third hazard.

GOOD 1 "THE BOWL" (Act 1, teaches slash then bank)
                                         G
  \\                                 ._/==|
   \\\\                              /  e
    \\\\\\          M          ___/
     \\\\\\\\    /==          /     *
  S   \\\\\\\\\\ /     ~~~~   /
  ==\   \\\\\\\\\\\\____.....__/
     \___                   ___
         \_________________/   \___
 QUESTION "Can I turn one slash into a bank shot?" · SILHOUETTE tilted bowl,
 diagonal-cut upper right, solidity ~0.66 · LANDMARK the bowl curve (~15% area) ·
 ZONES launch ledge / basin with gentle hazard / mirror shelf / lip climb to gate
 alcove · ROUTES main: ride curve, bank off M to hit the switch behind the lip;
 alt: slow low route fighting the lip enemy · BEATS calm→basin→mirror+enemy→node→
 gate · INTERACT. brittle plate, mirror, switch+gate, 1 enemy; COMBO banked slash
 triggers the switch · LIE direct line to G visible but blocked by the lip ·
 RECOVERY falling = short safe slide to mirror zone · CAMERA FIT.

GOOD 2 "RING GARDEN" (Act 2, ring-arena, time your entry)
     ####\             .   *             /####
     ####/    e   ___.-''''''-.___    e   \####
     ###/   ,-'''     .-''''-.     '''-.   \###
     ##|  ,'  M      /  .--.  \         '.  |##
     ##| /           | (  O )|   ^^       \ |##
     ##| \     k     \  '--'  /           / |##
     ###\  '.         '-....-'         .-'  /###
  S  ####/\=      ''''-.....-''''      =/\####  G|
     ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
 Octagon with dark wedge corners, solidity ~0.7 · LANDMARK the fan ring (~12%),
 rotating gap, route orbits it · ROUTES fast: through the ring gap for the key
 (crush risk); safe: outer orbit + updraft, bank M to key · COMBO slash the top
 conduit to slow the ring (widens gap, costs a charge) · LIE key visible through
 the ring; direct line crosses crush zone twice · ASYMMETRY mirror/updraft lane
 only on the right · RECOVERY telegraphed floor pulse, 1 damage, never instant
 death · FIT.

GOOD 3 "THE HOURGLASS" (Act 3, fork-and-merge + lock-and-key)
  ######\                          /######
  #######\    k      e       .    /#######
  ########\    =====   M           /########
  ##########\_____  .  ______ /###########
  ################ \__/ ###############
  ############  /  ^^^^ \  ############
  ########  /   e    *    k  \  ########
  ######  S==/     ....    \==|G  ######
 QUESTION "Which chamber first, and what does it cost?" · pinch silhouette ~0.6 ·
 LANDMARK the neck valve · two keys, either order; upper chain cut speeds the lower
 conveyor; lower key shuts the updraft serving the upper chamber · LIE lower key
 looks closest but disables the updraft (hard way still solvable) · RECOVERY both
 orders proven by the state-space solver · FIT.

GOOD 4 "THE WELL" (Act 4, descent with blind drops, SCROLL)
  ####S==\                     ####
  ####    \___        e       ####
  ###           \====          ###
  ###    ^^^^^         \       ###     <- wind lane
  ##  M          e      \___   ##
  ##        |chain|          \  ##
  #         weight           /  #
  ###  /    *     .-----'     ###
  #####\__/   ~~~~~~          ####
  ######  G|                ######
 QUESTION "Can I commit to a drop I can't fully see?" · snaking shaft ~0.62 ·
 LANDMARK hanging weight+chain · shortcut: cut chain → weight breaks floor → direct
 drop, but lands in an ambush unless a charge was saved · RECOVERY dust/audio tell,
 slow first-exposure fall reveals floor, 1-hit grace; look-ahead camera · SCROLL down.

GOOD 5 "THE CHIMNEY" (Act 1-2, vertical shaft + rising pressure)
  QUESTION "Can I keep climbing when standing still gets expensive?" · broken chimney
  bending right at 55% ~0.66 · LANDMARK the rising slag line with a glowing crest (a
  moving L) · fast: chain two banks off the bend; safe: left ledges + one ambush ·
  LIE first obvious ledge is a dead end with a charge node that drains time ·
  COMBO wind lane pushes banked slashes (mirror angle learnable) · SCROLL up.
GOOD 6 "SPLIT BRIDGE" (Act 2, collapsing route + pit)
  QUESTION "Do I trust the bridge or the long way under it?" · sagging bridge, two
  pockets ~0.58 · first 3 tiles hold, 4th collapses on a different beat (T2 twist) ·
  COMBO killing the left enemy on a tile drops it as a bridge below · collapse window
  400 ms (> 150) · FIT.
GOOD 7 "HUB & SPOKES" (Act 3, hub + logic gate)
  QUESTION "Which spoke first, and what does each change in the hub?" · three-lobed
  cave ~0.6 · LANDMARK rotating hub with 3 sockets · spokes = 3 families (chain drop,
  pendulum→pressure plate, key-carrier); any 2 sockets open the gate · LIE nearest spoke
  needs hub rotation which closes the right spoke 8 s (all orders solvable) · only new
  family: hub.
GOOD 8 "THE LOOP" (Act 3-4, backtrack + map-rewriting shortcut)
  QUESTION "Can I make the way back the way forward?" · figure-8 ~0.63 · LANDMARK lift
  shaft seen from both arms · first pass lower arm to lift controls; then lift links
  spawn zone to goal zone; alt: cut chain to power lift early but weight crushes the
  node · LIE goal seen first (prospect), access later · FIT + 1 s camera pan on reveal.
GOOD 9 "SIEGE" (Act 4, survive-wave + arena with escape)
  QUESTION "Can I hold ground and manage charges as enemies press in?" · pinched
  octagon with two refuges ~0.7 · LANDMARK the CORE (glow fills as you slash it; gate
  at 100%) · direct slash (fast, exposed) or bank from refuge (slow, safe); pressure
  plates slow waves 6 s · LIE refuges draw waves after 5 s (refuge is time-limited) ·
  spawn lanes via the director INSIDE the layout, with telegraphs.
GOOD 10 "CARRIER" (Act 4-5, escort/deliver + rail)
  QUESTION "Can I steer something instead of killing it?" · S-curve rail with shallow
  pit ~0.64 · slash the orb along the rail to receptor R; direct = hazard-lined, safe =
  bank off M + 2 more slashes · LIE wind lane quietly pushes the orb left (wait one
  beat) · first 2 slashes safe (Portal-style) · orb tolerance wide.
GOOD 11 "PENDULUM HALL" (Act 2-3, rhythm that breaks)
  QUESTION "Can I read a rhythm and adapt when it changes?" · arched hall, sunken pit
  ~0.6 · LANDMARK big center pendulum (4× others) · first two in a 1.2 s rhythm, third
  phase-shifts half a beat after you cross the second, telegraphed by a sparking
  motor 1 s ahead (> 1.5×0.35) · COMBO slash the motor to freeze pendulum 3 for 2 s
  (costs a charge) · pit route = relief valve · SCROLL horizontal.
GOOD 12 "CRYSTAL BANK" (Act 5, bank-shot puzzle)
  QUESTION "Which order of three targets makes one bank chain work?" · irregular crystal
  cavern, no parallel walls ~0.6 · targets in order T1,T2,T3 with 3 charges; mirror
  faces show their fixed angle; two valid solutions of different cost · LIE shortest
  line to T3 hits a shielded facet (wastes a charge; a glowing reset facet recovers) ·
  aim tolerance ±10°.
GOOD 13 "THE REACTOR" (Act 6 finale, remix)
  QUESTION "Can I use everything I learned, in order, under pressure?" · fractured ring
  chamber with wedge cuts ~0.68 · LANDMARK damaged fan ring · four zones, each one an
  earlier act's verb; any 3 of 4 partial keys open the core; the skipped zone changes
  the core's enemy mix · NO new family · release room before the core · camera shake cap.

════════════════════════════════════════════════════════════════════
§14  PROGRESSION (Module PR, additive to the existing save system)
════════════════════════════════════════════════════════════════════
GOAL: after each session the player can say what they unlocked, learned, and
what's next. Rewards MASTERY and DISCOVERY, never grinding.
PR1 LAYERS: moment (combo/rush/score, unchanged) · course (0-3 stars, routes found,
    bests) · act (seal pieces, rank letter, vocabulary) · Atlas (total stars → rank,
    Codex, 72-course map) · mastery (optional marks, ghost of personal best only if
    H1 determinism holds, optional challenge variants if cheap).
PR2 STARS (each has a visible computed reason)
    ★ CLEAR: objective complete (always).
    ★★ PAR: within PAR on the primary metric (slashes, charges, or time). PAR =
       ceil(expertBotMedian × 1.25) for slashes/charges, ×1.6 for time; COMPUTED,
       stored in data, never hand-typed (M25).
    ★★★ MARK: one course-specific mastery mark taken from the study card's LIE/BAIT
       (take the risky fork, collect bait, clear untouched, finish with ≥ N charges).
       Hidden as "???" until first clear. CLEAR and PAR always visible.
    Stars are permanent bests; replays can't lose stars.
    Validator: expert bot earns 3★ on 100%; novice earns ≥ 2★ on ≥ 25% of attempts
    within 5 tries for tiers 1-6.
PR3 UNLOCK GRAPH (no walls, no grind)
    Courses 1-3 per act: linear. Courses 4-11: open when ANY 2 of the previous 3 are
    cleared. SKIP counts as "passed" for unlocking only, gives 0★, and is disabled
    on 4/8/12 beats. Course 12 (finale): clears of the 4 and 8 beats + act star
    GATE = 14 of 36 stars by default (reachable with ~2 par runs). Validator: a bot
    with only 1★ per course (12) can't pass, one with par on 3 courses can. Act N+1
    opens when act N's finale is cleared. No currency/timer/login streak gates
    content. Every lock shows its exact requirement + live progress ("clear 2-06 or
    2-07 · 12 of 14★"). A lock with no explanation is a bug.
PR4 ACT SEAL: 12 pieces; each course clear cracks one (visible in stepper pips +
    act header). Finale breaks the seal → skippable ceremony (LC7), next act opens
    with its first course auto-selected. Act rank letter C/B/A/S (S = 34+/36).
PR5 CODEX ("VOCABULARY"): one entry per interactable family. UNSEEN → SEEN (first
    exposure; shows tell + reaction) → USED (solved with it N times) → MASTERED
    (used in a combo within a starred run). Discovered by playing; unlock chip
    "NEW VOCABULARY: BANK MIRROR" is non-blocking. It's the visible mechanic ledger
    (M18); first-exposure courses must match exactly.
PR6 KNOWLEDGE-FOG THUMBNAILS (via H4 renderThumbSVG(layout, progress)):
    LOCKED silhouette dimmed · OPEN silhouette + landmark · CLEARED + your route
    line · 3★ + all interactables + alt route. "Routes found n/2" pips reward trying
    the other fork.
PR7 RANK + ONE NEXT GOAL: ranks by total stars of 216 (defaults): 0 Initiate, 12
    Runner, 36 Cutter, 72 Banker, 120 Weaver, 170 Master, 205 SPLATR. Exactly ONE
    "NEXT GOAL" line, computed from state ("3 stars to break the Twilight seal").
PR8 RETURN LOOP: first-screen primary action = CONTINUE (U1); a secondary "nearest
    upgrade" = the cleared course closest to its next star. Optional CHALLENGE variant
    only if cheap from existing parts.
PR9 PACING TARGETS (bot-estimated, defaults): first clear ≤ 90 s from first input;
    first unlock reveal ≤ 3 min; first Codex discovery ≤ 2 min; first 3★ ≤ 10 min of
    average-player time; act length 35-60 min (novice attempts × expert clear time ×
    1.5); new family every 2-3 courses, ≤ 1 per course. Report the table; FAIL outside range.
PR10 SAVE (web-safe, additive, non-destructive)
    Key by stable course id + layoutVersion. Versioned schema + migration; old keys
    stay readable. Keep score/credits/settings; the old 72-course bests can't map to
    redesigned courses, so reset ONLY course bests, state it in the report, and show a
    one-time friendly in-UI notice. Writes: debounce 250 ms + immediate flush on course
    complete, visibilitychange(hidden), pagehide. try/catch storage (private mode/
    quota) with in-memory fallback + visible "progress not being saved" notice.
    Cross-tab: `storage` event, merge max(stars)/min(time). COPY/PASTE SAVE CODE
    (compressed base64 + checksum). Tests: throwing storage, corrupt JSON, old schema,
    two tabs.

════════════════════════════════════════════════════════════════════
§15  ATLAS UI/UX FOR THE WEB (Module U; keep act stepper + 4x3 grid + detail panel)
════════════════════════════════════════════════════════════════════
U1 FIRST SCREEN: page load → Atlas with one dominant "CONTINUE · 2-05" selecting
   the recommended course. Load → playing ≤ 2 inputs. The first tap/click also
   resumes the AudioContext (same gesture; a "click to start" splash, if present,
   is that same gesture, once per session, never blocking deep-linked returners).
U2 LAYOUT (CSS only, mobile-first, container queries + clamp; dvh/svh;
   env(safe-area-inset-*); min-height:0 on scrollers; no fixed px heights)
   ≥1100px: header (stepper, ★ total, CONTINUE, NEXT GOAL) over [4x3 grid | detail
            panel: thumb, name, question, vocab chips, stars, bests, PLAY]
   700-1099: grid on top, detail as bottom sheet
   <700:     act stepper = horizontal scroll-snap strip; grid 2 columns; detail =
             bottom sheet with sticky PLAY in the thumb zone; landscape phones: 4-col
             grid + one-line bar + PLAY; <320px single column.
   The Atlas page scrolls normally; the play canvas locks scroll (WB3).
U3 INTERACTION (hover is a bonus, never required): click/tap SELECTS (detail updates);
   PLAY, second tap, or Enter launches; hover previews only on (hover:hover).
   Keyboard: grid = ONE tab stop (roving tabindex); arrows move; [ ] / PageUp/PageDown
   change act; Enter plays; Esc closes sheet/back; Home/End jump; visible
   :focus-visible; never trap focus. Optional gamepad (d-pad + A/B). Touch: swipe on
   the act strip only; no gesture is ever the sole path; no long-press function.
U4 CARD STATES (never color alone): LOCKED (lock glyph + "SEALED" + silhouette;
   requirement on focus/tap) · NEW (pulse tag until first entered) · OPEN · CLEARED
   (★ pips, check glyph, route pips) · MASTERED (3 filled, gold frame, notched corner) ·
   CURRENT (chevron on the continue target) · BEAT TAG 4/8/12 keeps the red ring/
   JUNCTION and gains text ("MINI-BOSS"/"JUNCTION"/"FINALE") from bossFor.
   Computed SR label: "Course 2-05, The Bowl, open, 2 of 3 stars, routes found 1 of
   2"; locked: "..., sealed, requires clearing 2-06 or 2-07".
U5 DETAIL PANEL (all computed): ① SVG thumbnail with fog-of-knowledge (route line
   draws in 400 ms, instant under reduced motion) ② name + QUESTION ③ objective type +
   vocab chips (NEW highlighted; chip opens its Codex entry) ④ stars block: CLEAR,
   PAR value, MARK ("???" until first clear) ⑤ bests: time/slashes/charges/routes
   found ⑥ PLAY or lock requirement + progress bar. ACT/COURSE/ELEMENT/VOCABULARY/
   ROUTE/LANDINGS/BOSS rows stay but come from data; identical ELEMENT/VOCABULARY across
   an act = test failure.
U6 ACT STEPPER: 6 nodes × 12 state-shaped pips; active act "21/36★"; locked acts show
   requirement on focus/tap. Switching: 180 ms slide (reduced motion: crossfade/none);
   focus goes to the first (or CURRENT) card. Act theme color accents the header only,
   never the in-game structure colors (L4).
U7 ROUTES (hash, any static host): #/atlas · #/atlas/3 · #/play/3-07 · #/results/3-07
   (only from play; refresh redirects to #/atlas/3 with the course selected, never a
   blank page) · #/codex · #/codex/bank-mirror · #/debug/<id> (dev only).
   Entering play = pushState; retry/next = replaceState (Back never walks 40 retries).
   Back from play returns to the same act, selection, scroll. Deep link to a locked
   course → Atlas with that card focused + requirement toast. Bad hash → Atlas. No
   dead ends. document.title: "SPLATR · Atlas", "SPLATR · 2-05 The Bowl", "★★☆ 2-05 cleared".
U8 LOADING: code-split course data per act; prefetch the selected course and next act
   on idle (rIC fallback setTimeout; respect saveData); thumbnails generated lazily
   (IntersectionObserver) as cached strings, no image downloads. PLAY → playable ≤ 600 ms
   on a mid-range phone, else a skeleton of the course frame, not a spinner. Initial JS/CSS
   gzip growth ≤ 10% vs the P0 baseline (build-output script enforces).
U9 EDGES: corrupt save → "start fresh / paste save code" (never white screen); storage
   unavailable → banner; course JS error → "This course failed to load [RETRY][ATLAS]"
   and log id.

════════════════════════════════════════════════════════════════════
§16  LEVEL COMPLETE (Module LC) and WEB PLATFORM (Module WB)
════════════════════════════════════════════════════════════════════
FEEL: satisfying in 100 ms, informative in 1 s, gone the moment the player wants to
leave; says what you earned, unlocked, and what's next; never a blocking modal over
a dead world.
LC1 TIMELINE (T = frame the objective's final condition is met; defaults, driven by
    ONE rAF-based virtual clock)
    T+0       SAVE (flush) FIRST. Then hit-stop 90 ms on the sim (UI keeps running; only
              if a time-scale hook exists, else skip + report), gate/target burst, slash
              sound.
    T+0-120   white flash ≤ 2 frames, ≤ 25% alpha (H5)
    T+100     counter flips to CLEARED, banner collapses
    T+150-700 world responds: conduits/gates pulse along the route in sequence (existing
              rush/combo hooks); camera eases to frame the landmark (≤ 500 ms, in bounds)
    T+300-900 your actual route trail draws over the geometry (the same trail appears in the
              cleared thumbnail, PR6)
    T+700     RESULTS CARD slides in from side/bottom (transform+opacity, 250 ms); the world
              stays visible and alive behind it
    T+900-1700 stars stamp one by one, 300 ms apart, rising pitch (existing audio only);
              rows read "PAR 5 slashes / par 6 ✓" or "PAR 8 / 6 ✗ (2 over)"; unearned rows
              stay dim
    T+900-1500 score/credits count up ≤ 600 ms
    T+1200    NEXT enabled + focused. Objective met → NEXT pressable ≤ 1.2 s; NEXT → next
              course playable ≤ 600 ms.
LC2 CARD (computed, one screen, no scroll): header (id, name, CLEARED/MASTERED); star rows
    + NEW BEST tags; stats (time, slashes, charges, combo, routes n/2); unlock strip
    ("UNLOCKED 2-06" with a seal-crack + "NEW VOCABULARY" chip → Codex); the NEXT GOAL line;
    near-miss line only when a star was missed by ≤ 2 units ("ONE SLASH OVER PAR", RETRY
    emphasized), never fake; buttons [NEXT ▸ Enter] [RETRY ↻ R] [ATLAS Esc] [COPY RESULT].
LC3 INPUT: ignore confirm input for 500 ms after the card appears; the first press during
    animation FINISHES it, the second activates; hotkeys on buttons; touch buttons in the
    bottom thumb zone ≥ 48 px inside safe-area insets; focus → NEXT (or RETRY if not 3★
    and failed > 2×); focus trapped in the card until dismissed (Esc = Atlas).
LC4 RETRY: R or button restarts ≤ 400 ms (web override of any longer figure); fade-to-black
    ≤ 120 ms; no modal; no extra hints after repeated deaths.
LC5 SHARE: COPY RESULT "SPLATR 2-05 The Bowl ★★☆ · 5 slashes · 0:42" + deep link;
    navigator.share → clipboard.writeText → select-all field; confirm by toast, not alert.
LC6 ROBUSTNESS: one virtual clock, never raw setTimeout chains; hidden tab mid-sequence →
    jump to the final state on return; progress saved at T+0; reduced motion → no shake/
    slow-mo/slide, card by opacity ≤ 150 ms with identical information; flash caps (H5);
    suspended audio = silent but complete sequence, nothing waits on audio; no physics
    changes for hit-stop.
LC7 ACT CEREMONY (after the normal card, ≤ 3.5 s, skippable by any key/tap): seal shatters
    (12 pieces fly from the stepper dots), rank letter stamps, next act name slides in; skip
    → Atlas with the next act selected and its first course focused; plays once per act unlock;
    the final act ends with an Atlas-complete card (total stars, rank, Codex %, missing MARKs).

WB1 resize/orientation/DPR/visualViewport handled; DPR ≤ 2; camera framing stable (viewport
    matrix, §7).
WB2 pause on visibilitychange(hidden)/blur; resume via "tap to resume" overlay that doubles as
    audio unlock.
WB3 in play: touch-action:none on canvas, overscroll-behavior:contain, no text selection/
    long-press menu on canvas, Pointer Events with capture. Atlas scrolls normally.
WB4 preventDefault on arrows/space ONLY while the canvas is focused in play; never hijack browser
    shortcuts; Esc pauses.
WB5 no audio before a gesture; Web Audio created/resumed inside the gesture handler.
WB6 no alert/confirm/prompt/beforeunload.
WB7 fullscreen optional via button only.
WB8 perf: 60 fps on mid-range phones (30 on low-power/saveData); transform/opacity animation
    only; capped particles; headless budgets [NUM]: sim step ≤ 4 ms, ≤ 1500 draw calls/frame.
WB9 a11y: everything keyboard-reachable; live region "Course cleared, 2 stars"; text ≥ 12 px; no
    info by color alone; reduced motion honored everywhere.
WB10 no PWA/offline work unless it exists.

════════════════════════════════════════════════════════════════════
§17  TRACEABILITY MATRIX (how the modules correlate)
════════════════════════════════════════════════════════════════════
 PROBLEM → FIXED BY → ENFORCED BY (validators in §18)
 P1 same structure → §11 topology/signature, §5 computed fields, §13 table → V8 signature, V9 thumb IoU, text test
 P2 cabinet → §11 S/K/F/L, §12 process → V1 space, V2 anti-cabinet, V3 flow, V10 landmark
 P3 one verb → §10 VV + library → V11 verb variety, V7 ledger
 P4 dead world → §10 alive world → V12 reaction coverage (every interactable has idle+hit reaction)
 P5 readability → §10 contract, L4 → V13 contrast, V14 safe zones
 P6 text mismatch → §5 computed text, U5 → V15 text test
 P7 camera → §7 restore + H2 → V16 camera, V17 viewport matrix
 P8 purposeless → §5 tags, §11 ground logic → V18 element classification
 P9 no progression feel → §14, §15, §16 → V19-V24
 P10 no screenshots → §4 → H-tier, H7 labels, H8 checklist
 DATA FLOW: authored course data → [H3 ASCII, H4 SVG, H2 camera panes] → metrics →
  bots (H9) → PAR/difficulty/pacing → Atlas rows/banners/thumbs/Codex → save schema → LC card.
 Rule dependencies: PAR (PR2) needs expert bot (H9) which needs determinism (H1); Atlas thumbs
  (U5) need renderThumbSVG (H4) + route trails (LC1) + fog states (PR6); Codex (PR5) needs the
  mechanic ledger (V7/M18); star gate (PR3) needs PAR; level-complete card (LC2) needs PAR/MARK/
  unlocks/save; camera tests need H2; safe zones need H2+H5; fairness needs H9 + death log.
 Conflict resolutions: retry time = LC4 (≤ 400 ms) overrides Q2's older 1.5 s; "no generous
  checkpoints" + SKIN/SKIP: SKIP exists but gives 0★; slash range is RNG; rule namespaces: S K F L
  D ADV CM VV T Q R P V M H PR U LC WB CN.

════════════════════════════════════════════════════════════════════
§18  VALIDATORS (build FAILS on any violation; never loosen thresholds)
════════════════════════════════════════════════════════════════════
 V0  headless_probe, determinism_replay (H0,H1)
 V1  space_use S1-S6   V2 anti_cabinet K1-K8   V3 flow F1-F6b   V10 landmark L1-L4
 V4  dual_bot_solve + death_cause_log:
     EXPERT clears every course. NOVICE targets by tier (defaults; calibrate):
       tier 1-3 ≥ 70% within 3 attempts · tier 4-6 ≥ 40% within 5 · tier 7-9 ≥ 15%
       within 10 · finales: novice may fail but reaches the finale beat in ≥ 50%.
     Too hard if novice can't clear tier 1-3; too easy if > 95% on tier 7+ (fix the design,
     not the bots). Death log (position, cause, beat, visible telegraph): FAIL if > 35% of
     deaths at one spot, any "unknown" cause, any death with no visible cause; deaths cluster
     at ≤ 3 designed peaks.
 V5  state_space_solver: explore charges × switch states × enemy states × collapsed tiles;
     FAIL on any reachable state with no route to goal and no reset; all gate orders solvable.
 V6  tolerance (M15) · first_exposure (T1,T3 with the banner disabled) · lead_time (M6,M13)
 V7  mechanic_ledger (M17, M18, family unused > 6 courses, use-before-teach)
 V8  signature_unique (+ reserved few-shot signatures; per-act archetype cap)
 V9  thumb_distinct (IoU ≤ 0.60) + contact sheet
 V11 verb_variety (VV1-VV6)   V12 reaction_coverage   V13 contrast_tokens
 V14 safe_zone_overlap + flash_budget   V15 text_computed (title/lesson match; ELEMENT/
     VOCABULARY differ within acts; computed near-miss/par/unlock strings match run data in
     20 randomized runs)
 V16 camera_stability (floor σ, bounds, jitter)   V17 camera_matrix (5 viewports)
 V18 element_classification (tags, leaf rule, decoy-removal, path-necessity)
 V19 par_computed + mark_achievable (expert earns 3★ everywhere) + star_gate_fairness
 V20 unlock_graph (no dead ends/cycles, every course reachable by a rule-following bot,
     lock requirement text present)
 V21 save_roundtrip (throwing storage, corrupt JSON, old schema, 2 tabs, kill at T+1 ms)
 V22 route_table + dom_nav + css_lint (hash → screen, back stack, locked deep link, roving
     tabindex, focus after act switch, font floor, targets, hover/focus twins,
     reduced-motion, dvh)
 V23 complete_timeline (card ≤ T+900, NEXT ≤ T+1200, guard blocks < 500 ms, first press
     completes, final state same with/without skip, reduced-motion DOM in ≤ 150 ms, hidden-tab
     resume, flash budget)
 V24 pacing_table (PR9), difficulty_curve (CN11, F6b), loop_back_count (P1 per act),
     bundle_size_budget, sim_cost_budget, full existing test suite green (change/remove only
     tests tied to deleted layouts and list them)

════════════════════════════════════════════════════════════════════
§19  REPORTING, HUMAN LOOP, OPERATING RULES
════════════════════════════════════════════════════════════════════
REPORT SECTIONS (every line evidence-labeled)
 1 Capability probe + tier used  2 Baseline + camera diagnosis (numbers)
 3 Camera fix (commits restored from)  4 Teardown log (removed/kept/tests changed)
 5 Blueprint: library, archetypes, 72-course table, ledger, unlock/par/Codex/pacing tables
 6 Per-act implementation summary + per-course ASCII/metrics files
 7 Validator results (rule → measured value per course)
 8 Atlas-level report: ledger, difficulty curves, loop-back counts, contact sheet, list of
   thresholds changed (must be EMPTY)
 9 [HUMAN?] checklist per act (exact #/debug URLs, yes/no questions)
 10 Known risks, tuning knobs, assumptions
SAMPLE LINES
 COURSE a1-03 "The Bowl" tier 2
 [NUM]  S1 .94/.92 PASS | S2 12/12 max 17% PASS | K4 .66 PASS | K8 CV .47 PASS | F1 1.8 PASS
 [NUM]  contrast struct/bg 1.9 PASS | floorScreenY σ 0.0 px / 600 grounded frames PASS
 [SIM]  expert 5/5 | novice 71% in 3 attempts | PAR 6 slashes (expert median 5) PASS
 [ASCII] map pane … [HUMAN?] #/debug/a1-03: is the straight line to G visibly blocked by the lip?
HUMAN PLAYTEST SHEET (after each act; the agent cannot self-certify feel; findings become new
 DECISION records; don't argue): which level made you stop and think / rage? where did you die and
 why in your words? which interactable did you not understand? which levels looked alike? which room
 felt empty or like a cabinet? which lock/star condition felt unclear?
OPERATING RULES
 - Work autonomously. Ask only if a blocker can't be resolved from the codebase. Protected-system
   conflict → STOP and report.
 - Commit per phase and per act, referencing rule IDs. Never batch 72 courses into one commit.
 - Time-box commands; never loop on a failing probe. Prefer deterministic scripts to ad-hoc checks.
 - Never loosen a threshold to pass; change the design. A threshold change requires a DECISION
   record and goes in the report list (target: empty).
 - Never claim visual verification without [BROWSER] or actual image viewing.
 - Reuse existing assets/hooks; do not add new player abilities, new systems, or generous aids.
 - Always hand-author each course with intent via the §12 process; no template stamping.
 - Output an updated STATUS after each phase: done / failing validators / next step.
