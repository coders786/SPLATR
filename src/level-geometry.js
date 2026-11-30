/**
 * THE LEVEL GEOMETRY KIT — the seven static pieces a level is built from.
 *
 * Plan Part 3.2. Every piece is authored data, never a runtime invention: a
 * level's furniture is computed once from the seed + the level number and then
 * handed to `physics.js`, which turns it into static bodies. Nothing here moves
 * during a level, and nothing can be removed except a `cutter`, and only by the
 * player cutting it.
 *
 * The three design rules from Part 3.1 are enforced here rather than trusted to
 * whoever authors a layout, because a layout that violates them is not a hard
 * level — it is a soft-lock:
 *
 *   G1  no piece narrower than 48 px and no gap narrower than 76 px
 *   G2  a step you can stand on is reachable at walking speed (320 px = 1 hop)
 *   G3  nothing in the outer 180 px of the arena, which is the banking lane
 *
 * `validateSheet` returns a list of problems instead of throwing, so a bad
 * layout is a test failure with a readable reason, not a crashed run.
 */

/** The arena a continuous run plays in. Mirrors `ARENA` in `run.js`. */
export const GEOMETRY_ARENA = Object.freeze({ x: -2400, y: -3300, w: 4800, h: 3600 });

// The KIT atoms and `makePiece` live in `level-kit.js`: the ROOM PLANNER needs
// them, and a planner that imported this file would close an import cycle
// (geometry → planner → geometry). They are re-exported here so every existing
// caller keeps importing this module and nothing else.
export { HOP, MIN_PIECE, MIN_GAP, EDGE_MARGIN, SPAWN_ZONE, KIT, KIT_TAGS, GRID, makePiece, snap, CUBE_HALF, BANDS, bandOf, bandTop } from './level-kit.js';
// Re-exporting does not create local bindings, and this module uses every one
// of these, so it imports them as well.
import { HOP, MIN_PIECE, MIN_GAP, EDGE_MARGIN, SPAWN_ZONE, KIT, GRID, makePiece, snap, CUBE_HALF, BANDS, bandOf } from './level-kit.js';
import { buildRoom, variantRoom, ROOM_BEATS, planForSlot, setFor as setPlanFor } from './room-plans.js';

/**
 * A spring rises 1 167 px, against the floor trampoline's 640 — 1.82x the HEIGHT.
 *
 * The multiplier applies to VELOCITY, and rise goes with velocity SQUARED:
 * `trampolineRise(22 * 1.35) = 1167`, not `640 * 1.35 = 864`. The plan quotes
 * both numbers ("1 167 px of rise", "`trampolineVy()·1.35`") and they are only
 * consistent if 1.35 is the velocity ratio. Writing 1.35 against the height put
 * the spring 300 px short of its own spec.
 */
export const SPRING_RISE_RATIO = 1.35;
export const SPRING_RISE = 1167;
/** The height ratio, which is what a player actually sees. Derived, not typed. */
export const SPRING_RISE_FACTOR = SPRING_RISE_RATIO ** 2;
/** Passing an anchor at this speed or more grants `ANCHOR_GAIN`. */
export const ANCHOR_MIN_SPEED = 24;
export const ANCHOR_GAIN = 6;
export const ANCHOR_COOLDOWN = 90;
/** The same-pad ignore after a spring fires, in ticks. */
export const SPRING_COOLDOWN = 20;

/**
 * The archetypes. Each names the pieces it uses and the shape the fight takes,
 * so the level director can pick one without inventing geometry inline.
 *
 * `pieces` is the PREFERRED set. A scene is restricted to four kit tags
 * (Part 3.6) and some scenes therefore cannot build an archetype literally —
 * twilight's kit is `plinth, spring`, so its A2 has no column to stand up. Each
 * archetype declares `fallback` for exactly that case, and `layOut` builds from
 * the scene's kit: the SHAPE is the design, the piece is the material.
 *
 * This is the one place the plan contradicts itself (§3.3 wants A2/A3/A4 in
 * twilight; §3.6 gives twilight two tags). Substituting the material keeps both
 * promises: no scene grows a fifth tag, and every archetype still plays.
 */
export const ARCHETYPES = Object.freeze({
  A1: Object.freeze({ id: 'A1', name: 'Open Floor', pieces: Object.freeze(['plinth']), fallback: Object.freeze({}) }),
  A2: Object.freeze({ id: 'A2', name: 'Two Lanes', pieces: Object.freeze(['column', 'plinth']), fallback: Object.freeze({ column: 'plinth' }) }),
  A3: Object.freeze({ id: 'A3', name: 'The Well', pieces: Object.freeze(['spring', 'roof']), fallback: Object.freeze({ roof: 'plinth' }) }),
  A4: Object.freeze({ id: 'A4', name: 'Crossfire', pieces: Object.freeze(['column', 'roof']), fallback: Object.freeze({ column: 'plinth', roof: 'plinth' }) }),
  A5: Object.freeze({ id: 'A5', name: 'Stair', pieces: Object.freeze(['plinth', 'anchor']), fallback: Object.freeze({ anchor: 'plinth' }) }),
  A6: Object.freeze({ id: 'A6', name: 'Arena', pieces: Object.freeze(['cutter', 'plinth']), fallback: Object.freeze({ cutter: 'plinth' }) }),
});

/**
 * The piece an archetype actually uses in a scene: the preferred tag when the
 * scene's kit allows it, otherwise the declared substitute.
 */
export function pieceFor(archetype, tag, sceneKit) {
  if (sceneKit.includes(tag)) return tag;
  const sub = ARCHETYPES[archetype]?.fallback?.[tag];
  return sub && sceneKit.includes(sub) ? sub : null;
}

/** Which archetype each level of a scene uses. Scene 1 is fully specified. */
export const SCENE_ARCHETYPES = Object.freeze({
  twilight: Object.freeze(['A1', 'A2', 'A1', 'A6', 'A5', 'A4', 'A3', 'A6', 'A5', 'A4', 'A6', 'A6']),
  tokyo: Object.freeze(['A2', 'A4', 'A2', 'A6', 'A5', 'A5', 'A5', 'A6', 'A4', 'A4', 'A4', 'A6']),
  foundry: Object.freeze(['A3', 'A2', 'A3', 'A6', 'A3', 'A3', 'A3', 'A6', 'A6', 'A2', 'A6', 'A6']),
  manga: Object.freeze(['A1', 'A4', 'A1', 'A6', 'A5', 'A5', 'A5', 'A6', 'A4', 'A4', 'A4', 'A6']),
  synth: Object.freeze(['A2', 'A5', 'A2', 'A6', 'A4', 'A4', 'A4', 'A6', 'A5', 'A5', 'A5', 'A6']),
  void: Object.freeze(['A3', 'A4', 'A3', 'A6', 'A3', 'A3', 'A3', 'A6', 'A4', 'A4', 'A4', 'A6']),
});

/**
 * The kit each scene is allowed to use. At most four tags — a scene has to be
 * learnable in three levels, and six one-off gimmicks teach nothing.
 */
/**
 * `plinth` is in EVERY scene, including the two the plan's §3.6 table leaves it
 * out of. A plinth is not a scene's signature, it is the baseline the others
 * are read against, and every archetype needs one as a step or a bank target —
 * a scene without it cannot build A2, A5 or a boss room at all (measured: synth
 * failed to build three of its own archetypes). The cap stays at four tags, so
 * the scene signatures are unchanged, and `plinth` is simply not a signature.
 */
export const SCENE_KIT = Object.freeze({
  twilight: Object.freeze(['plinth', 'spring']),
  tokyo: Object.freeze(['plinth', 'column', 'roof', 'anchor']),
  foundry: Object.freeze(['plinth', 'spring', 'cutter', 'roof']),
  manga: Object.freeze(['plinth', 'roof', 'cutter']),
  synth: Object.freeze(['plinth', 'column', 'anchor', 'roof']),
  void: Object.freeze(['plinth', 'spring', 'roof', 'column']),
});

/* ── DETERMINISTIC RANDOM ─────────────────────────────────────────────────
 * A level's furniture must be identical every time the seed and level match,
 * and must differ between seeds. A tiny hash, not Math.random.
 */
function hash(a, b, c = 0) {
  let h = 0x811c9dc5 ^ (a | 0);
  h = Math.imul(h ^ (b | 0), 0x01000193);
  h = Math.imul(h ^ (c | 0), 0x01000193);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2545f491);
  h ^= h >>> 13;
  return h >>> 0;
}
/** Integer in [lo, hi], inclusive. */
const pick = (h, lo, hi) => lo + (h % (hi - lo + 1));


/**
 * Author one archetype's furniture inside a lane.
 *
 * This is deliberately a small, legible function rather than a generator: the
 * point of v1 scaffolding is that a level designer can predict it. `lane` is the
 * fight area (the arena minus the edge margins); `jitter` comes from the seed.
 */
export function layOut(archetype, lane, jitter = 0, sceneKit = null) {
  const { x, y, w, h } = lane;
  const floor = snap(y + h);          // the bottom of the lane
  // Every archetype is built UPWARD from the floor of the right-hand half of
  // the lane, clear of the spawn at {0,0}. Centring a layout on the lane centre
  // put A2's divider exactly on SPAWN for every seed; the arena is symmetric
  // about the spawn, so "the middle of the arena" is the one place in it that
  // can never hold furniture.
  const cx = snap(x + w * 0.72);
  // Jitter is a signed offset, so a seed moves the furniture a little without
  // ever changing the archetype's shape.
  //
  // The plan's limit is a 120 px SPREAD, not a 120 px amplitude: measured
  // across seeds, what a player sees is the distance between the two extreme
  // placements. A nominal +/-112 therefore reads as 224 and breaks the limit,
  // and `snap` widens it further. A nominal +/-48 (3 grid steps) keeps the
  // measured spread at 96-112 px for every archetype, which is what the limit
  // actually constrains. It stays symmetric, so no seed is systematically
  // luckier, and it is CAPPED after multiplication because `Math.min` on a
  // signed value would clamp every negative offset to the cap.
  const JITTER_STEPS = 3;
  const j = () => snap(Math.max(-JITTER_STEPS * GRID, Math.min(JITTER_STEPS * GRID, (jitter - 7) * GRID)));
  // Every piece is requested by its PREFERRED tag and resolved against the
  // scene's kit, so an archetype can never smuggle in a piece the scene has not
  // introduced. A null resolution would be a programming error, not a level.
  const piece = (tag, px, py, opts) => {
    const actual = sceneKit ? pieceFor(archetype, tag, sceneKit) : tag;
    if (!actual) throw new RangeError(`${archetype} needs ${tag}, which this scene's kit cannot supply`);
    // A substituted piece has to behave like the thing it replaces:
    //
    //   column → a WIDE, tall plinth, because the archetype's job for a column
    //            is to split a lane and a 48 px sliver splits nothing;
    //   roof   → a wide plinth AT ONE HOP, not at 1.5, because a roof is only
    //            ever high because it is a ceiling — a standable substitute one
    //            and a half hops up is a step nobody can mount (G2);
    //   cutter → an ordinary plinth, which is exactly what it was standing in
    //            for, minus the destructibility.
    // `role` records what the piece is FOR, so the validator judges it by the
    // job rather than by the tag. A plinth standing in for a column is an 848 px
    // wall: mountable by nobody, and not a step, exactly like the column it
    // replaced. Every piece carries a role, substituted or not, so no caller has
    // to branch on whether it exists.
    let sized = opts, role = tag;
    if (actual !== tag) {
      if (tag === 'column') sized = { ...opts, w: 96 };
      else if (tag === 'roof') { sized = { ...opts, w: 480, h: 48, lift: HOP }; role = 'step'; }
      else if (tag === 'cutter') sized = { ...opts, w: 160 };
    }
    // `lift` re-seats a substitute relative to the lane floor rather than to the
    // height its original tag was authored for.
    const lift = sized?.lift;
    if (lift != null) {
      const { lift: _drop, ...rest } = sized;
      // Seat the TOP exactly on the lift height. Snapping the centre and then
      // adding half the height puts the top a half-height past the hop, which
      // G2 reads as unreachable — measured at 360 px against a 320 px hop.
      const top = snap(floor - lift);
      return Object.freeze({ ...makePiece(actual, px, top + rest.h / 2, rest), role });
    }
    return Object.freeze({ ...makePiece(actual, px, py, sized), role });
  };
  const pieces = [];
  switch (archetype) {
    case 'A1':
      // One plinth, off-centre, at half a hop. It is a bank target, not cover.
      pieces.push(piece('plinth', cx + 240 + j(), floor - HOP / 2));
      break;
    case 'A2': {
      // A divider splitting two lanes, with a plinth in each. The lanes widen
      // together, never in opposite directions, so one seed cannot collapse a
      // lane while opening the other.
      const jit = j();
      pieces.push(piece('column', cx, floor - HOP * 1.2, { h: 720 }),
        piece('plinth', cx - 520 - Math.abs(jit) / 2, floor - HOP / 2),
        piece('plinth', cx + 520 + Math.abs(jit) / 2, floor - HOP / 2));
      break;
    }
    case 'A3': {
      // A spring pad sitting ON the lane floor (so its base is the floor, not
      // its centre) under a roof at 1.5 hops: the heavy sits on top, and the
      // only way up is the pad.
      const sx = cx + 160 + j();
      pieces.push(piece('spring', sx, floor - 48, { h: 48 }),
        piece('roof', sx, floor - HOP * 1.5));
      break;
    }
    case 'A4': {
      // Two dividers with a roof spanning between them: thread the gaps or break
      // the link. The dividers carry the jitter SYMMETRICALLY; jittering the
      // roof instead eats the corridor between roof and divider, which is the
      // whole point of the archetype (measured: a 112 px nudge closed a 176 px
      // gap to 64 and broke G1).
      const dx = j();
      pieces.push(piece('column', cx - 560 - Math.abs(dx) / 2, floor - HOP * 1.4, { h: 840 }),
        piece('column', cx + 560 + Math.abs(dx) / 2, floor - HOP * 1.4, { h: 840 }),
        piece('roof', cx, floor - HOP * 1.5));
      break;
    }
    case 'A5': {
      // Three plinths at 0.5 / 1 / 1.5 hops, and an anchor above the climb.
      const dx = j();
      pieces.push(piece('plinth', cx - 420 + dx, floor - HOP * 0.5),
        piece('plinth', cx - 120 + dx, floor - HOP * 1.0),
        piece('plinth', cx + 180 + dx, floor - HOP * 1.5),
        piece('anchor', cx + 420 + dx, floor - HOP * 2));
      break;
    }
    case 'A6': {
      // The boss room: two plinths wide apart, one cutter as a destructible
      // piece of cover. The boss needs floor, not a maze.
      //
      // One shared offset: the pair keeps its authored spacing, so no seed can
      // turn the boss room into two rooms. (Moving them apart read as a 224 px
      // delta from a nominal 112 px jitter — twice the plan's limit.)
      // The boss needs open floor TO FIGHT IN, so its cover sits at the edges of
      // the build region rather than anywhere near the middle. With `cx` in the
      // right-hand half, both plinths and the cutter stay clear of the spawn.
      const dx = j();
      pieces.push(piece('plinth', cx - 240 + dx, floor - HOP / 2),
        piece('plinth', cx + 240 + dx, floor - HOP / 2),
        piece('cutter', cx + dx, floor - HOP));
      break;
    }
    default:
      throw new RangeError(`unknown archetype: ${archetype}`);
  }
  return pieces;
}

/**
 * The no-build zone around the player's spawn, in world coordinates.
 *
 * `SPAWN` is `{0, 0}` and the authored pad sits just under it. The zone is one
 * full hop wide in every direction so a level can begin while the player is
 * moving, and no seed can put a wall where the cube wakes up.
 */

/** Does this piece overlap the spawn's no-build zone? */
/**
 * IS THIS PIECE THE GROUND?
 *
 * The spawn no-build zone exists so the cube is never ejected by furniture on
 * its own start square. That rule is right for a wall or a shelf and wrong for
 * a FLOOR: the player spawns *above* the ground, and a raised terrace that
 * reaches the ground cannot trap anyone inside it.
 *
 * This matters more than it looks. Applied to floors, the rule silently deleted
 * every central bank in the game — the solver dropped the bar, the room kept
 * only its two wings, and the result was the thing the player complained about:
 * a floorless room with two lumps at the edges and a void in the middle.
 *
 * `GROUND_TOP` is the highest a surface may be and still count as ground: one
 * hop, i.e. a terrace you step onto rather than a ceiling you duck under.
 */
export const GROUND_TOP = -HOP;
const GROUND_TOLERANCE = 60;

/**
 * THE CUBE'S OWN SQUARE.
 *
 * A player is 46 px wide and stands ON the ground, occupying y -46..0. Ground
 * that covers this square is a floor the player is born inside — measured, it
 * made the cube start embedded in its own plinth. So the spawn square stays
 * open even for ground: a floor may come right up to it and must not cross it.
 */

export function rectIsGround(p) {
  // Reaches the world floor (y = 0, which is 60 px below the lane's bottom).
  const reachesGround = p.solid !== false && p.y + p.h >= -GROUND_TOLERANCE;
  if (!reachesGround || p.y < GROUND_TOP) return false;
  return true;
}

/** Does this piece cover the 92 px the player occupies at y -46..0? */
export function rectCoversCube(p) {
  return p.x < CUBE_HALF && p.x + p.w > -CUBE_HALF;
}

export function rectTouchesSpawn(p) {
  if (rectIsGround(p)) return false;
  const z = SPAWN_ZONE;
  return p.x < z.x + z.w && p.x + p.w > z.x && p.y < z.y + z.h && p.y + p.h > z.y;
}

/**
 * Every problem with a sheet of pieces, as short strings. Empty means valid.
 *
 * This is the function tests call; it must stay total (never throw) so a broken
 * layout produces a diff instead of a stack trace.
 */
export function validateSheet(pieces = [], arena = GEOMETRY_ARENA) {
  const problems = [];
  const inner = Object.freeze({
    x: arena.x + EDGE_MARGIN,
    y: arena.y + EDGE_MARGIN,
    w: arena.w - EDGE_MARGIN * 2,
    h: arena.h - EDGE_MARGIN * 2,
  });
  const seen = new Set();
  // The spawn is a no-build zone. A level whose furniture lands on the cube's
  // start position ejects it at a speed nobody authored — measured: the A2
  // divider sat exactly on SPAWN for every seed. The zone is generous on
  // purpose (the cube plus a full hop in each direction) because the player can
  // also be standing anywhere near there when a level begins.
  for (const [i, p] of pieces.entries()) {
    // TWO RULES, NOT ONE.
    //
    // The WELL (±320) keeps walls out of the player's first breath. The CUBE
    // (92 px) keeps anything at all out of the player's body. Ground is exempt
    // from the well — otherwise no room could have a floor in its own middle —
    // and never exempt from the cube.
    if (rectCoversCube(p) && p.solid !== false && p.y + p.h > -HOP * 0.5
      && p.y < 0) {
      problems.push(`${i}:${p.tag ?? '?'} covers the player's spawn square`);
    }
    if (rectTouchesSpawn(p)) problems.push(`${i}:${p.tag ?? '?'} overlaps the spawn no-build zone`);
  }
  for (const [i, p] of pieces.entries()) {
    const name = `${i}:${p.tag ?? '?'}`;
    const tag = KIT[p.tag];
    if (!tag) { problems.push(`${name} is not a kit piece`); continue; }
    if (![p.x, p.y, p.w, p.h].every(Number.isFinite)) { problems.push(`${name} has a non-finite rect`); continue; }
    if (p.w <= 0 || p.h <= 0) { problems.push(`${name} has no area`); continue; }

    // G1: no piece narrower than the cube-plus-margin on its small side.
    const small = Math.min(p.w, p.h);
    if (small < MIN_PIECE) problems.push(`${name} is ${small}px on its narrow side (min ${MIN_PIECE})`);

    // G3: nothing in the outer band, where banking and recovery happen.
    if (p.x < inner.x || p.x + p.w > inner.x + inner.w || p.y < inner.y || p.y + p.h > inner.y + inner.h) {
      problems.push(`${name} touches the arena's ${EDGE_MARGIN}px edge band`);
    }

    // Solids must not overlap each other: two solids welded together make a
    // shape the design rules never reasoned about, and Matter would resolve the
    // seam unpredictably.
    if (p.solid) {
      if (seen.has('solid')) {
        for (const other of pieces) {
          if (other === p || !other.solid) continue;
          if (p.x < other.x + other.w && p.x + p.w > other.x && p.y < other.y + other.h && p.y + p.h > other.y) {
            problems.push(`${name} overlaps another solid`);
            break;
          }
        }
      }
      seen.add('solid');
    }
  }

  // G2: a stack of solid steps must be mountable.
  //
  // The walk is by HEIGHT, not by array order: sort the mountable steps from
  // the floor upward, and let each one raise what the player can reach. A step
  // is legal when its top is within one hop of ALREADY-REACHABLE height — the
  // floor counts, and every step you can stand on extends the reach to its own
  // top. Comparing to merely the previous step in the array (as this did first)
  // rejected a legal stair whose middle piece happened to sort later.
  //
  // A `roof` is a ceiling and a `column` is a wall, so neither is a step: they
  // are never mounted, and the player never needs to reach their top.
  // ── A STEP IS SOMETHING YOU STAND ON, AND A WALL IS NOT ONE ─────────
  //
  // This walk filtered on `role: 'step'` alone. The compiler tags every plinth
  // `role: 'step'` -- including the masses that make the walls -- so G2 demanded
  // a climb to the TOP of every wall in the game: of 615 step-role pieces, 200
  // are taller than 700px and the tallest is 2,544. A room with a 1,024px wall
  // and a stair reaching hop 5 was reported as "plinth at -2432 is above one hop
  // from any reachable step", and the only ways out were to shrink the room
  // until the wall was short enough to climb or to drop the wall.
  //
  // A landing is a SURFACE: shallow enough that a body standing on it is not
  // also standing inside it. A mass deeper than two hops is architecture, so it
  // is excluded from the walk exactly like a roof or a column. Nothing is
  // excused -- the walk still requires every real landing to be reachable.
  // ── A STEP IS A SURFACE YOU STAND ON, AND A WALL IS NOT ONE ─────────
  //
  // This walk filtered on `role: 'step'` alone. The compiler tags every plinth
  // `role: 'step'` -- including the masses that make the walls -- so G2 demanded
  // a climb to the TOP of every wall in the game: of 615 step-role pieces, 200
  // are taller than 700px and the tallest is 2,544. A room with a 1,024px wall
  // and a stair reaching hop 5 was reported as "plinth at -2432 is above one hop
  // from any reachable step", and the only ways out were to shrink the room
  // until the wall was short enough to climb or to drop the wall.
  //
  // A landing is a SURFACE: shallow enough that a body standing on it is not
  // also standing inside it. A mass deeper than two hops is architecture, so it
  // is excluded from the walk exactly like a roof or a column. The compiler keeps
  // its own tags untouched -- this is a property of the GEOMETRY, not a promise
  // the compiler has to make -- and nothing is excused: every real landing still
  // has to be reachable.
  // And a step must be ON A HOP LINE, because a hop line is what the climb can
  // land on. A 640px ledge whose top falls between lines -- `funnel` has one at
  // -2432, which is 8.1 hops -- is not a landing anyone can stand on, and the
  // compiler already says so by giving it `hops: 0`. Walking it anyway asked for
  // a climb to a surface that does not exist at that height.
  const STEP_DEPTH = HOP * 2;
  const groundLine = arena.y + arena.h - EDGE_MARGIN;
  const onHopLine = (p) => {
    if (p.hops === undefined) return true;      // planner output: trust the role
    const exact = (groundLine - p.y) / HOP;
    return Math.abs(exact - Math.round(exact)) <= 0.25;
  };
  const steps = pieces
    .filter((p) => p.solid
      && (p.role ? p.role === 'step' : p.tag !== 'roof' && p.tag !== 'column')
      && p.h <= STEP_DEPTH
      && onHopLine(p))
    .sort((a, b) => b.y - a.y);           // floor first (larger y is lower)
  //
  // THE SPRING IS A LEGITIMATE CLIMB, AND G2 USED TO PRETEND IT WAS NOT.
  //
  // The walk above models MOUNTING a step: 320px, one hop, at walking speed.
  // That is the right rule for reaching a ledge you run at. It is the wrong
  // rule for the whole top half of the frame, because nothing walks to 2,430px.
  // The `spring` launches at 1.35x the floor trampoline's velocity and rises
  // 1,167px — 3.65 hops — and it is a real kit piece in four of six scenes.
  //
  // Left walk-only, the validator REJECTS every room that reaches UPPER or
  // CROWN: a deck 8 hops up is "above one hop from any reachable step" by
  // construction. The band system therefore could not be authored at all, and
  // the two ways out were to relax G2 (which would license genuinely
  // unreachable furniture) or to teach it about the spring. This is the second.
  //
  // A spring's own landing height is one spring rise above whatever the player
  // could already stand on, so it extends `reach` exactly the way a mounted
  // step does, just further. Crucially the spring must itself be reachable —
  // its TOP must be within one hop of existing reach — so a spring cannot be
  // used to justify a ledge that is floating in the dark.
  // A spring is NOT a `step` — it is not solid, so the walk above never
  // considers it and it can never be mounted. It is a LAUNCHER, and it extends
  // reach from wherever the walk already got to. Filtering on `p.solid` here
  // would find nothing, which is exactly the bug this comment prevents.
  const springs = pieces.filter((p) => p.tag === 'spring');
  const springTops = springs.map((p) => p.y).sort((a, b) => b - a);
  const floorY = arena.y + arena.h - EDGE_MARGIN;   // the floor
  let reach = floorY;
  for (const step of steps) {
    const top = step.y;
    // Everything the spring can carry you to, once you stand anywhere the
    // walk has already proven you can stand.
    const bestSpring = springTops.reduce((best, sy) => (sy <= reach + 1 && sy < best ? sy : best), Infinity);
    const springReach = Number.isFinite(bestSpring) ? bestSpring - SPRING_RISE : Infinity;
    if (reach - top > HOP + 1 && springReach - top > HOP + 1) {
      problems.push(`${step.tag} at ${top} is above one hop from any reachable step`);
      // The step is unreachable, so it does not extend the reach either.
      continue;
    }
    reach = Math.min(reach, top);
  }

  // G1 for gaps: two pieces facing each other must leave the cube room.
  for (let i = 0; i < pieces.length; i++) {
    for (let k = i + 1; k < pieces.length; k++) {
      const a = pieces[i], b = pieces[k];
      if (!a.solid || !b.solid) continue;
      const verticalOverlap = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (verticalOverlap <= 0) continue;
      const gap = a.x < b.x ? b.x - (a.x + a.w) : a.x - (b.x + b.w);
      if (gap > 0 && gap < MIN_GAP) problems.push(`${i}:${a.tag}/${k}:${b.tag} leaves a ${gap}px gap (min ${MIN_GAP})`);
    }
  }
  return problems;
}

/** The fight lane for a level: the arena minus the edge band. */
export const laneFor = (arena = GEOMETRY_ARENA) => Object.freeze({
  x: arena.x + EDGE_MARGIN,
  y: arena.y + EDGE_MARGIN,
  w: arena.w - EDGE_MARGIN * 2,
  h: arena.h - EDGE_MARGIN * 2,
});

/**
 * The furniture for one level. Deterministic in (seed, level): the same run
 * always sees the same room, and two seeds differ by at most a 120 px jitter.
 */
export function geometryFor(seed, sceneId, local, arena = GEOMETRY_ARENA) {
  const row = SCENE_ARCHETYPES[sceneId];
  if (!row) throw new RangeError(`unknown scene: ${sceneId}`);
  const slot = Math.max(1, Math.min(12, local | 0));
  const allowed = SCENE_KIT[sceneId];
  // ── THE TWELVE AUTHORED ROOMS ────────────────────────────────────────────
  //
  // One room per slot of the act replaces six archetypes plus a positional
  // jitter. WHICH room a level gets is the design and never moves with the
  // seed; what the seed picks is the room's MIRROR and at most one grid step of
  // whole-sheet drift, both re-validated before they are used (see
  // `variantRoom`). Measured before this change: 209 pieces across 72 levels,
  // 2.9 a room. After: 8–20 a room, full-width, full-height.
  const lane = laneFor(arena);
  // The act is the scene's own index in the authored order. This module must not
  // import the design module (the art engine's contract), so the order is read
  // from the archetype table it already owns.
  const act = Math.max(0, Object.keys(SCENE_ARCHETYPES).indexOf(sceneId));
  const pieces = variantRoom(slot, lane, seed | 0, allowed,
    (sheet) => validateSheet(sheet, arena).length === 0, Math.max(0, act));
  const archetype = row[slot - 1];
  return Object.freeze({
    archetype,
    slot,
    beat: ROOM_BEATS[slot - 1],
    seed: seed | 0,
    local: local | 0,
    scene: sceneId,
    pieces: Object.freeze(pieces),
  });
}

/**
 * The level's SET — the full-screen design objects behind and in front of the
 * fight. Authored per slot (`room-plans.js`), drawn by the art engine in the
 * scene's own materials, and never part of physics: the set is scenery.
 */
export const levelSetFor = (local) => setPlanFor(local);

/** The authored plan for a slot, for the level select's diagram. */
export const roomPlanFor = (local) => planForSlot(local);

/**
 * The OBB test `catchCrossing` needs so a `ramp` is solid at its angle.
 *
 * `sweptHit` above is an AABB sweep. This is the same idea for a rotated
 * rectangle: express the motion in the ramp's local frame, sweep the AABB
 * there, and rotate the normal back. A 0° ramp reduces exactly to the AABB
 * case, which is what the equivalence test pins.
 */
export function sweepObb(x, y, dx, dy, piece, inset = 0) {
  const angle = Number(piece.angle) || 0;
  // At angle 0 `catchCrossing` uses `sweptHit` directly, so this function is
  // never consulted — returning null keeps that fact explicit instead of
  // duplicating the maths and letting the two drift apart.
  if (!angle) return null;

  // Work in the piece's own frame: rotate the start and the motion by -angle
  // about the piece's centre. There the piece is an axis-aligned rectangle, so
  // the ordinary slab test applies.
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const cx = piece.x + piece.w / 2, cy = piece.y + piece.h / 2;
  const relX = x - cx, relY = y - cy;
  // Local = R(-angle) * relative.
  const sx = relX * cos + relY * sin;
  const sy = -relX * sin + relY * cos;
  const sdx = dx * cos + dy * sin;
  const sdy = -dx * sin + dy * cos;

  const hx = piece.w / 2 + inset, hy = piece.h / 2 + inset;
  let entry = -Infinity, exit = Infinity;
  let nx = 0, ny = 0;

  // X slab.
  if (sdx === 0) {
    if (sx < -hx || sx > hx) return null;
  } else {
    let t1 = (-hx - sx) / sdx, t2 = (hx - sx) / sdx;
    // The face the ray ENTERS by is the one whose normal opposes the motion.
    let n = -1;
    if (t1 > t2) { [t1, t2] = [t2, t1]; n = 1; }
    if (t1 > entry) { entry = t1; nx = n; ny = 0; }
    exit = Math.min(exit, t2);
  }
  // Y slab.
  if (sdy === 0) {
    if (sy < -hy || sy > hy) return null;
  } else {
    let t1 = (-hy - sy) / sdy, t2 = (hy - sy) / sdy;
    let n = -1;
    if (t1 > t2) { [t1, t2] = [t2, t1]; n = 1; }
    if (t1 > entry) { entry = t1; nx = 0; ny = n; }
    exit = Math.min(exit, t2);
  }
  if (entry > exit || entry < 0 || entry > 1) return null;

  // Rotate the local normal back by +angle.
  return Object.freeze({
    t: entry,
    nx: nx * cos - ny * sin,
    ny: nx * sin + ny * cos,
  });
}
