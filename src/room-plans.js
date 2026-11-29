/**
 * AUTHORED ROOM PLANS — what a level physically IS.
 *
 * WHAT WAS HERE BEFORE
 *
 * Six archetypes, each placing 1–4 pieces around `cx = lane.x + 0.72·lane.w`.
 * Measured across all 72 designed levels: 209 pieces, 2.9 per level, occupying a
 * ~1360 × 1250 box inside a 4440 × 3240 build region. The room was ten times the
 * furniture. That is why levels read as "the same room with a different enemy
 * list", and it is the single biggest reason the game did not feel designed.
 *
 * WHAT THIS IS
 *
 * TWELVE authored room plans per act — one per slot of `ACT_SHEET`, so every one
 * of the 72 designed levels is its own room rather than one of six archetypes
 * reused twelve times. Each plan is written in MODULES (160 px) and LEVELS
 * (half-hops, 160 px), across the full build region.
 *
 * The SHAPE is authored. The MATERIAL comes from the scene's kit, exactly as
 * `layOut` already did: a scene that owns `column` gets a column for a `wall`
 * role; a scene that does not gets a wide plinth with the same job. `role`
 * travels on the piece so `validateSheet` judges the JOB, not the tag.
 *
 * WHAT STILL BINDS
 *
 * `validateSheet` is unchanged and is the acceptance test:
 *   G1  no piece narrower than 48 px, no gap under 76 px between solids that
 *       overlap vertically
 *   G2  every step is within one 320 px hop of an already-reachable height
 *   G3  nothing inside the arena's 180 px edge band
 *   G4  nothing overlapping the spawn's no-build zone (640 × 640 at the origin)
 *   G5  no two solids overlapping
 *
 * `test/level-rooms.test.js` asserts those for every one of the 72 rooms, and
 * `scripts/room-evidence.mjs` MEASURES the result.
 */

import { HOP, GRID, snap, makePiece } from './level-kit.js';
import { solveIntent } from './room-solve.js';

/** The module every plan is authored in. 160 px = half a hop. */
export const MOD = 160;

/**
 * The vertical unit plans are authored in: ONE HOP. `f.deck(m, 2)` is two hops
 * above the lane floor, `0.5` is a curb, `7` is most of the room's height.
 */
export const LEVEL = HOP;

/**
 * Resolve a JOB into a real kit piece for a scene. Every substitution keeps the
 * job: a wall still splits the room, a ceiling is still passable underneath.
 */
function material(job, kit) {
  const has = (t) => kit.includes(t);
  switch (job) {
    case 'deck': return { tag: 'plinth', role: 'step' };
    case 'wall':
      return has('column')
        ? { tag: 'column', role: 'column' }
        : { tag: 'plinth', role: 'column' };
    // A lid is a CEILING: solid, and you pass under it. A scene without a roof
    // still gets one, as a floating plinth carrying `role: 'roof'` so G2 does
    // not demand that anyone mount it. Seating a substitute at one hop (as the
    // old archetypes did) put a solid inside the spawn's no-build well, because
    // one hop above the floor is BELOW the well's ceiling.
    case 'lid':
      return has('roof')
        ? { tag: 'roof', role: 'roof' }
        : { tag: 'plinth', role: 'roof' };
    case 'pad':
      return has('spring')
        ? { tag: 'spring', role: 'pad' }
        : { tag: 'plinth', role: 'step' };
    // An anchor is a vertical SPEED pad. A scene without one gets a floating
    // marker carrying `role: 'roof'`, not a step: a stand-in seated at a height
    // nobody can mount is exactly the G2 failure the archetypes used to avoid.
    case 'ring':
      return has('anchor')
        ? { tag: 'anchor', role: 'ring' }
        : { tag: 'plinth', role: 'roof' };
    case 'break':
      return has('cutter')
        ? { tag: 'cutter', role: 'cutter' }
        : { tag: 'plinth', role: 'cutter' };
    default: throw new RangeError(`unknown job: ${job}`);
  }
}

/**
 * A builder bound to one frame, one jitter and one kit.
 *
 * `m` is signed modules from the SPAWN (the lane is symmetric about it), and
 * `level` is half-hops above the lane FLOOR. Jitter is a signed grid offset
 * that nudges furniture, never the shape.
 */
function framer(frame, jitter, kit) {
  const centre = frame.x + frame.w / 2;
  // TWO DATUMS, and the eight pixels between them matter.
  //
  // `floor` is the snapped lane bottom (128): it is the grid a DECK's top is
  // measured on. `ground` is one grid step lower (112), and it is where anything
  // that RESTS on the floor puts its bottom — the arena's own floor rail is the
  // lane bottom, and G3 forbids a piece's bottom from crossing it, so a wall or
  // a pad that sat on 128 would be 8 px inside the banking band. These are the
  // numbers the old `layOut` arrived at by accident; here they are named.
  const floor = snap(frame.y + frame.h);
  const ground = floor - GRID;
  // Jitter is bound to ONE GRID STEP (±16 px). The arena's outer modules have
  // 12 px of legal slack against the 180 px band, so a three-step nudge puts a
  // terminal pad over the rail. A step is still visible room to room, and the
  // band is a playability rule, not a suggestion.
  const j = snap(Math.max(-1, Math.min(1, jitter)) * GRID);
  const at = (m) => snap(centre + m * MOD + j);
  const top = (level) => snap(floor - level * LEVEL);

  const make = (job, cx, y, w, h) => {
    const mat = material(job, kit);
    const piece = makePiece(mat.tag, cx, y + h / 2, { w, h });
    return Object.freeze({ ...piece, role: mat.role, job });
  };

  /** A walkable slab whose TOP sits exactly on `level`. */
  const deck = (m, level, w = 320) => make('deck', at(m), top(level), w, 48);

  /** A wall standing on the floor, reaching `level` hops up. */
  const wall = (m, level, w) => {
    const h = snap(level * HOP);
    return make('wall', at(m), ground - h, w, h);
  };

  /**
   * A ceiling. You pass UNDER it, so it is a roof (not a step) when the scene
   * has one; when it does not, the substitute is a step seated at ONE HOP,
   * because a standable ceiling two hops up is a step nobody can mount (G2).
   */
  const lid = (m, level, w) => {
    const mat = material('lid', kit);
    return make('lid', at(m), top(level), w, 48);
  };

  /** A spring pad, sitting ON the floor. */
  const pad = (m) => make('pad', at(m), ground - 48, 96, 48);

  /** An anchor ring, floating at `level`. */
  const ring = (m, level) => {
    const mat = material('ring', kit);
    if (mat.role === 'ring') return make('ring', at(m), top(level) + 24, 64, 64);
    return make('ring', at(m), top(level), 96, 48);
  };

  /** Destructible cover. */
  const block = (m, level, w = 160) => make('break', at(m), top(level), w, 48);

  /**
   * A staircase: `n` decks climbing one hop each, `dir` (+1/-1) outward from
   * `m0`. This is the only thing that satisfies G2 for heights above three
   * hops, so every room taller than that contains one, and the rest of the room
   * is authored AROUND its heights rather than guessed at.
   */
  const stairs = (m0, level0, n, dir, w = 320) => {
    const out = [];
    // Two modules a step: a 320 deck lands edge-to-edge with the next (no weld,
    // no gap) and a 240 deck leaves the 80 px the cube actually needs. The old
    // round((w+160)/MOD) gave three modules for both, which opened 240 px holes
    // and then demanded bridges across them.
    const stride = 2;
    for (let i = 0; i < n; i += 1) out.push(deck(m0 + dir * i * stride, level0 + i, w));
    return out;
  };

  /**
   * A gate: a wall that stands on the ground with its TOP exactly on `level`.
   * `wall` measures its height in hops, which drifts a grid step because the
   * ground datum (112) and the deck datum (128) differ by 8 px; a gate is
   * measured by where it ENDS, because that is where the player lands.
   */
  const gate = (m, level, w = 320) => {
    const t = top(level);
    return make('wall', at(m), t, w, ground - t);
  };

  /**
   * A hanging column: from `levelFrom` (its bottom) up to `levelTo` (its top).
   * Anything whose bottom is above −320 can pass over the spawn's no-build well,
   * which is how a divider splits a room without standing where you wake up.
   */
  const hang = (m, levelFrom, levelTo, w = 96) => {
    const t = top(levelTo);
    return make('wall', at(m), t, w, top(levelFrom) - t);
  };

  return { deck, wall, lid, pad, ring, block, stairs, gate, hang, frame, floor, ground, centre, top };
}

/**
 * THE TWELVE ROOMS — one per slot of `ACT_SHEET`.
 *
 * The BEAT is the family (what the room is for); the SLOT is the instance (the
 * one thing this room does that its siblings do not). Two OPEN rooms are not the
 * same room twice: slot 1 teaches the floor, slot 5 is the widest room in the
 * game.
 *
 * THE THREE SHAPES THAT KEEP A ROOM LEGAL, all measured from the real lane
 * ({x:-2220,y:-3120,w:4440,h:3240}, base y=112, spawn well x,y ∈ [-320,320]):
 *
 *   · THE SPAWN WELL. Nothing may occupy x ∈ (-320,320) and y ∈ (-320,320).
 *     The plainest way to obey it is to KEEP THE WELL CLEAR: no piece narrower
 *     than the well sits on the centre line below 1.375 hops. That is the rule
 *     every plan here follows, and it is also good design — the middle of a
 *     room is where the player starts and where a boss will stand.
 *   · A HOP IS THE UNIT. Every playable element sits on a whole hop. A 320 px
 *     cube cannot land on a 160 px curb, so half-hops are the decoration's
 *     business, not the furniture's. Sub-hop widths (160, 240) are exactly the
 *     G1 gap rule: a 240 deck one hop from a 320 deck leaves a 240 gap, which
 *     is fillable.
 *   · THE OUTER MODULES. Nothing may stand within 180 px of the rail, so the
 *     outermost legal centre is ±12.75 modules. Pads live at ±12.5.
 */
export const SLOT_PLANS = Object.freeze([
  // ══ 1 · OPEN · FIRST FLOOR ═══════════════════════════════════════════════
  // THE FIRST ROOM IN THE GAME. Teaches one thing: the floor is a wall you can
  // stand on, and standing higher is better. The bench over the spawn is the
  // first surface the player ever sees; it is on screen from frame one, it is
  // clear of their head by one cell, and they will not reach it for a while.
  //
  // The two banks are different widths and different heights' *widths* — a
  // 4-module bank on the left and a 2 on the right — so the room does not read
  // as symmetric, which is the first thing a player learns to trust.
  [
    { kind: 'deck', m: -4, hop: 1 }, { kind: 'deck', m: 4.5, hop: 1 },
    { kind: 'deck', m: 0, hop: 2, w: 5 },            // the bench, across the
    // frame's centre line: it is the first surface the player sees over their
    // own head, and it must be visible without moving. Its body sits at hop 2,
    // clear of the spawn well's ceiling by one grid step.
    { kind: 'deck', m: -7, hop: 1 }, { kind: 'deck', m: 7, hop: 2 },
    { kind: 'deck', m: -8.5, hop: 3 },
    { kind: 'post', m: -6, hop: 3 }, { kind: 'post', m: 6.5, hop: 2 },
    { kind: 'pad', m: -5 }, { kind: 'pad', m: 5.5 },
    { kind: 'ring', m: -9.5, hop: 2 }, { kind: 'ring', m: 9.5, hop: 2 },
    { kind: 'block', m: -3, hop: 1 }, { kind: 'block', m: 3, hop: 1 },
    { kind: 'deck', m: 1.5, hop: 3, w: 3 },
  ],

  // ══ 2 · OPEN · THE ARCH ══════════════════════════════════════════════════
  // The room is a DOOR. Two posts and a lintel at three hops straddle the
  // spawn; the steps run up the OUTSIDE of the left post, so the arch is a
  // shape you can walk around, over, or under. It is the second room in the
  // game: it teaches that the middle of the room is where you begin, and that
  // the room has a far side.
  [
    { kind: 'post', m: -3, hop: 3 }, { kind: 'post', m: 3, hop: 3 },
    { kind: 'deck', m: 0, hop: 3, w: 5 },               // the lintel
    { kind: 'deck', m: -5, hop: 1 }, { kind: 'deck', m: -5.5, hop: 2 },
    { kind: 'deck', m: 5, hop: 1, w: 5 },               // the porch
    { kind: 'deck', m: 8, hop: 2 },
    { kind: 'post', m: -8, hop: 2 },
    { kind: 'pad', m: -6.5 }, { kind: 'pad', m: 7 },
    { kind: 'ring', m: 0, hop: 2 }, { kind: 'ring', m: -2, hop: 1 },
    { kind: 'block', m: -7, hop: 1 }, { kind: 'block', m: 4, hop: 2 },
    { kind: 'deck', m: -1.5, hop: 1, w: 3 },
  ],

  // ══ 3 · FUNNEL · THE LID ═════════════════════════════════════════════════
  // The ceiling is the threat. A lid at three hops hangs over the whole window
  // and is the only long horizontal line in the room; the safe line is the
  // floor's shadow under it. Above the lid is where the enemies are, and the
  // way up is at the wings — visible from where you spawn, which is what makes
  // a funnel fair rather than a corridor.
  [
    { kind: 'lid', m: 0, hop: 3, w: 11 },               // the ceiling
    { kind: 'gate', m: -3, hop: 3, w: 0.6 }, { kind: 'gate', m: 3, hop: 3, w: 0.6 },
    { kind: 'deck', m: 0, hop: 2, w: 3 },               // the throat's floor
    { kind: 'deck', m: -6, hop: 1, w: 4 }, { kind: 'deck', m: 6, hop: 1, w: 4 },
    { kind: 'deck', m: -8, hop: 1 }, { kind: 'deck', m: 8, hop: 1 },
    { kind: 'deck', m: -8.5, hop: 2 }, { kind: 'deck', m: 8.5, hop: 2 },
    { kind: 'pad', m: -6.5 }, { kind: 'pad', m: 6.5 },
    { kind: 'ring', m: -4, hop: 1 }, { kind: 'ring', m: 4, hop: 1 },
    { kind: 'block', m: -1.5, hop: 2 }, { kind: 'block', m: 1.5, hop: 2 },
  ],

  // ══ 4 · ARENA · BOSS BOX ═════════════════════════════════════════════════
  // A boss is a room with no exit. The ring is inside one window and the middle
  // of it is BARE: no furniture over the spawn ever, because that is where the
  // fight happens. Four banks of four widths, a gallery on each end at two and
  // three, and a ring high up that only the boss can use.
  [
    { kind: 'deck', m: -5, hop: 1, w: 4 }, { kind: 'deck', m: 5, hop: 1, w: 3 },
    { kind: 'deck', m: -2.5, hop: 1, w: 2 }, { kind: 'deck', m: 2.5, hop: 1, w: 2.5 },
    { kind: 'deck', m: -6.5, hop: 2, w: 3 }, { kind: 'deck', m: 6.5, hop: 2, w: 4 },
    { kind: 'deck', m: -5.5, hop: 3, w: 4 }, { kind: 'deck', m: 6, hop: 3, w: 3 },
    { kind: 'post', m: -8.5, hop: 2, w: 0.6 }, { kind: 'post', m: 8.5, hop: 2, w: 0.6 },
    { kind: 'block', m: -3.5, hop: 2, w: 1 }, { kind: 'block', m: 3.5, hop: 2, w: 1 },
    { kind: 'pad', m: -7.5 }, { kind: 'pad', m: 7.5 },
    { kind: 'ring', m: 0, hop: 4 },
  ],

  // ══ 5 · OPEN · WIDE ROOM ═════════════════════════════════════════════════
  // After a boss, take the space. The flattest room in the game: long banks at
  // one hop, a horizon at four, and nothing between them. DELIBERATELY quiet —
  // the beauty here is the empty middle, where the boss died, and the room is
  // the only one in the act that does not ask a question.
  [
    { kind: 'deck', m: -6, hop: 1, w: 8 }, { kind: 'deck', m: 6, hop: 1, w: 8 },
    { kind: 'deck', m: -4.5, hop: 2, w: 5 }, { kind: 'deck', m: 4.5, hop: 2, w: 5 },
    { kind: 'lid', m: 0, hop: 4, w: 11 },               // the horizon
    { kind: 'deck', m: -7.5, hop: 3, w: 3 }, { kind: 'deck', m: 7.5, hop: 3, w: 2.5 },
    { kind: 'ring', m: -2.5, hop: 1 }, { kind: 'ring', m: 2.5, hop: 1 },
    { kind: 'deck', m: -1.5, hop: 2, w: 3 },
    { kind: 'pad', m: -8.5 }, { kind: 'pad', m: 8.5 },
    { kind: 'post', m: 9.5, hop: 2 }, { kind: 'post', m: -9.5, hop: 2 },
  ],

  // ══ 6 · PINCER · TWO WAYS ════════════════════════════════════════════════
  // Two threats, answered by moving. Two staircases climb AWAY from the spawn,
  // each under its own lintel at four hops, so the room reads as a V and the
  // well in the middle is where you are when you get it wrong. The flights are
  // NOT mirror images: the left climbs in three steps, the right in two, and
  // the taller wing is the safer one.
  [
    { kind: 'deck', m: -3, hop: 1, w: 4 }, { kind: 'deck', m: -5, hop: 2, w: 4 },
    { kind: 'deck', m: -7, hop: 3, w: 4 },
    { kind: 'deck', m: 3, hop: 1, w: 4 }, { kind: 'deck', m: 5.5, hop: 2, w: 5 },
    { kind: 'deck', m: 8, hop: 3, w: 4 },
    { kind: 'deck', m: -7.5, hop: 4, w: 5 }, { kind: 'deck', m: 8, hop: 4, w: 4 },
    { kind: 'hang', m: 0, from: 2.5, to: 4, w: 0.6 },
    { kind: 'post', m: -10, hop: 3 }, { kind: 'post', m: 10.5, hop: 2 },
    { kind: 'pad', m: -2 }, { kind: 'pad', m: 2 },
    { kind: 'ring', m: 0, hop: 3 },
    { kind: 'block', m: -4, hop: 1 }, { kind: 'block', m: 4.5, hop: 1 },
  ],

  // ══ 7 · CLIMB · THE STAIR ════════════════════════════════════════════════
  // Some rooms are travelled, not cleared. This one is a stair you can read from
  // the floor: three risers up the left, a LANDING ACROSS THE MIDDLE at two
  // hops — the frame's centre line, so it is visible without moving — then the
  // flight continues on the right to the top of the window. The landing is the
  // room's quiet centre, and the second flight is the way off it.
  [
    { kind: 'deck', m: -6.5, hop: 1, w: 3 }, { kind: 'deck', m: -6.5, hop: 2, w: 4 },
    // The landing crosses the middle: one long slab at two hops.
    { kind: 'deck', m: 0, hop: 2, w: 5 },
    // The right flight, up and away.
    { kind: 'deck', m: 6.5, hop: 3, w: 3 }, { kind: 'deck', m: 5.5, hop: 4, w: 2.5 },
    { kind: 'deck', m: 8.5, hop: 3, w: 2.5 },
    // A riser under the landing, so the middle is not a floating slab.
    { kind: 'deck', m: -3, hop: 1, w: 3 }, { kind: 'deck', m: 3, hop: 1, w: 2 },
    { kind: 'post', m: 3, hop: 2 },
    // The landing's two lips: one breakable on each side of its middle, so the
    // centre of the climb is a place with an edge rather than a slab.
    { kind: 'block', m: -2, hop: 3 }, { kind: 'block', m: 2, hop: 3 },
    { kind: 'pad', m: -9 }, { kind: 'pad', m: 9.5 },
    { kind: 'ring', m: 0, hop: 3 }, { kind: 'ring', m: -6, hop: 1 },
    { kind: 'block', m: -8.5, hop: 1 }, { kind: 'block', m: 8.5, hop: 1 },
    { kind: 'lid', m: 0, hop: 4, w: 11 },
  ],

  // ══ 8 · ARENA · SECOND BOX ═══════════════════════════════════════════════
  // The same box, and it has learned your answers. The ring is narrower, the
  // gallery is on ONE side, and a lid at four closes the top: you fight under a
  // ceiling, which is what makes the second visit a different room rather than
  // a rematch. The asymmetry is the threat.
  [
    { kind: 'deck', m: -4.5, hop: 1, w: 5 }, { kind: 'deck', m: 4.5, hop: 1, w: 4 },
    { kind: 'deck', m: -1.5, hop: 1, w: 2.5 }, { kind: 'deck', m: 1.5, hop: 1, w: 2 },
    { kind: 'deck', m: -0.5, hop: 2, w: 2 },
    { kind: 'deck', m: 0, hop: 3, w: 11 },              // the one gallery
    { kind: 'lid', m: -4, hop: 4, w: 8 }, { kind: 'lid', m: 4, hop: 4, w: 8 },
    { kind: 'deck', m: -6, hop: 2, w: 2 }, { kind: 'deck', m: -2, hop: 2, w: 3 },
    { kind: 'deck', m: 6, hop: 2, w: 3 }, { kind: 'deck', m: 9, hop: 2, w: 2 },
    { kind: 'block', m: -1, hop: 3 }, { kind: 'block', m: 1, hop: 3 },
    { kind: 'pad', m: -7 }, { kind: 'pad', m: 7.5 },
    { kind: 'post', m: -9.5, hop: 2 }, { kind: 'post', m: 9.5, hop: 2 },
    { kind: 'ring', m: 5, hop: 2 },
  ],

  // ══ 9 · FUNNEL · THE CHUTE ═══════════════════════════════════════════════
  // A vertical pinch: two walls three modules apart, a lid at two hops across
  // the throat's bottom and another at four across the room's top. The safe
  // line is the throat, and the throat is the only thing in the room that is
  // not symmetric. You read the room by its SHADOW — the upper lid casts down
  // the lower one, and the light between them is the route.
  [
    { kind: 'gate', m: -2, hop: 3.5, w: 0.6 }, { kind: 'gate', m: 2, hop: 3.5, w: 0.6 },
    { kind: 'lid', m: 0, hop: 2, w: 4 }, { kind: 'lid', m: 0, hop: 4, w: 11 },
    { kind: 'deck', m: -6, hop: 1, w: 5 }, { kind: 'deck', m: 6, hop: 1, w: 5 },
    { kind: 'deck', m: -5, hop: 2, w: 3 }, { kind: 'deck', m: -5, hop: 3, w: 4 },
    { kind: 'deck', m: 5, hop: 2, w: 4 }, { kind: 'deck', m: 5.5, hop: 3, w: 3 },
    { kind: 'deck', m: 0, hop: 3, w: 2 },
    { kind: 'pad', m: -8.5 }, { kind: 'pad', m: 8.5 },
    { kind: 'ring', m: -3.5, hop: 2.5 }, { kind: 'ring', m: 3.5, hop: 1 },
  ],

  // ══ 10 · PINCER · CROSSFIRE ══════════════════════════════════════════════
  // Two crossbars at two and three hops, from opposite wings, meeting over the
  // spawn. A cutter on each approach: the crossing is deletable, so the room
  // has a short path that can be taken away. The room's shape is an X, and an X
  // is legible in a window — which is why it is the last pincer before the
  // warden.
  [
    { kind: 'deck', m: -6, hop: 2, w: 9 },              // the left bar
    { kind: 'deck', m: 6, hop: 3, w: 9 },               // the right bar
    { kind: 'deck', m: -1.5, hop: 1, w: 3 }, { kind: 'deck', m: 2, hop: 1, w: 2.5 },
    { kind: 'deck', m: -7.5, hop: 1, w: 2.5 }, { kind: 'deck', m: -7.5, hop: 2, w: 2.5 },
    { kind: 'deck', m: 7.5, hop: 1, w: 2 }, { kind: 'deck', m: 7.5, hop: 2, w: 2.5 },
    { kind: 'deck', m: 8.5, hop: 3, w: 2.5 },
    { kind: 'lid', m: -6, hop: 4, w: 7 }, { kind: 'lid', m: 6, hop: 4, w: 7 },
    { kind: 'block', m: -1, hop: 2 }, { kind: 'block', m: 1, hop: 3 },
    { kind: 'pad', m: -9.5 }, { kind: 'pad', m: 9.5 },
    { kind: 'ring', m: 0, hop: 2 },
    { kind: 'post', m: -8.5, hop: 1 }, { kind: 'post', m: 8.5, hop: 1 },
  ],

  // ══ 11 · CLIMB · THE ASCENT ══════════════════════════════════════════════
  // A tower at one end, visible from the spawn, with four steps spiralling it.
  // Vertical, but never taller than four hops: the summit is on screen from the
  // floor, which is the difference between a climb and a guess. The second way
  // up is short and on the other side, so the room cannot be camped.
  [
    { kind: 'deck', m: 6.5, hop: 1, w: 5 }, { kind: 'deck', m: 4.5, hop: 2, w: 5 },
    { kind: 'deck', m: 6.5, hop: 3, w: 4 }, { kind: 'deck', m: 4.5, hop: 4, w: 4 },
    { kind: 'deck', m: 0, hop: 4, w: 7 },               // the bridge
    { kind: 'deck', m: 0, hop: 2, w: 4 },               // the landing under it
    { kind: 'deck', m: -7, hop: 1, w: 4 }, { kind: 'deck', m: -5, hop: 2, w: 4 },
    { kind: 'deck', m: -3, hop: 3, w: 3 },
    { kind: 'post', m: -1, hop: 3 },
    { kind: 'pad', m: -9 }, { kind: 'pad', m: 9 },
    { kind: 'ring', m: 0, hop: 3 }, { kind: 'ring', m: -8, hop: 3 },
    { kind: 'block', m: 8.5, hop: 1 }, { kind: 'block', m: -8.5, hop: 1 },
  ],

  // ══ 12 · ARENA · WARDEN BOX ══════════════════════════════════════════════
  // Everything the act taught, in one window: the bench (1), the arch (2), the
  // lid (3), the ring (4), the stair (7), the X (10), the tower (11). The
  // warden fights in the middle of all of them, and the room is a catalogue you
  // can read at a glance — the only fair way to open the act's final door.
  [
    { kind: 'deck', m: -6, hop: 1, w: 4 }, { kind: 'deck', m: 6, hop: 1, w: 3 },
    { kind: 'deck', m: -3, hop: 1, w: 2.5 }, { kind: 'deck', m: 3, hop: 1, w: 2 },
    { kind: 'deck', m: -5, hop: 2, w: 3 }, { kind: 'deck', m: 5, hop: 2, w: 4 },
    { kind: 'post', m: -2.5, hop: 4, w: 0.6 }, { kind: 'post', m: 2.5, hop: 4, w: 0.6 },
    { kind: 'deck', m: 0, hop: 4, w: 5 },               // the arch
    { kind: 'deck', m: -7, hop: 2, w: 3 }, { kind: 'deck', m: -7, hop: 3, w: 4 },
    { kind: 'lid', m: -7, hop: 3, w: 4 }, { kind: 'lid', m: 7, hop: 3, w: 4 },
    { kind: 'deck', m: 8.5, hop: 3, w: 2 }, { kind: 'deck', m: 7.5, hop: 4, w: 3 },
    { kind: 'block', m: -4, hop: 2 }, { kind: 'block', m: 4, hop: 2 },
    { kind: 'pad', m: -9.5 }, { kind: 'pad', m: 9.5 },
    { kind: 'ring', m: 0, hop: 2 }, { kind: 'ring', m: -1.5, hop: 1 },
  ],
]);

/** The authored plan for one slot (1..12). */
export function planForSlot(slot) {
  return SLOT_PLANS[Math.max(0, Math.min(11, (Number(slot) | 0) - 1))];
}

/* ── THE SET: full-screen level-design objects ──────────────────────────────
 *
 * Furniture is what you STAND ON. The set is what makes the room a PLACE: the
 * back wall, its arches, its cables, and the foreground struts that frame the
 * shot. None of it collides, all of it is authored per slot in world
 * coordinates, and the art engine draws it in two layers — behind the fight and
 * in front of it.
 *
 * BUDGET. Sixteen objects a room, and at most four on the front layer, none of
 * which reach the middle third of the frame: a foreground beam across the fight
 * is a playability bug wearing a costume.
 */
export const SET_BUDGET = Object.freeze({ objects: 16, front: 4 });

/** The authored set for one slot. Materials are chosen by the painter. */
export const SET_PLANS = Object.freeze([
  // 1 · first-floor — a low stage, two lamps, nothing above the fight.
  () => [
    { kind: 'backdrop', x: -2220, y: -3120, w: 4440, h: 3240, motif: 'plates' },
    { kind: 'arch', x: -1500, y: -2760, w: 3000, h: 2880 },
    { kind: 'lamp', x: -900, y: -2900, h: 900 },
    { kind: 'lamp', x: 900, y: -2900, h: 900 },
    { kind: 'mark', x: 0, y: 120, w: 2600 },
  ],
  // 2 · one-rail — one enormous girder along the rail, cables down from it.
  () => [
    { kind: 'backdrop', x: -2220, y: -3120, w: 4440, h: 3240, motif: 'seams' },
    { kind: 'girder', x: -2220, y: -800, w: 4440, h: 120 },
    { kind: 'cable', x: -1200, y: -680, h: 460 },
    { kind: 'cable', x: 0, y: -680, h: 380 },
    { kind: 'cable', x: 1200, y: -680, h: 460 },
    { kind: 'strut', x: 1780, y: 120, w: 420, h: 2800, side: 1 },
  ],
  // 3 · the-lid — the set closes in: two piers and a heavy lintel.
  () => [
    { kind: 'backdrop', x: -2220, y: -3120, w: 4440, h: 3240, motif: 'grid' },
    { kind: 'pier', x: -1800, y: -2900, w: 240, h: 3020 },
    { kind: 'pier', x: 1800, y: -2900, w: 240, h: 3020 },
    { kind: 'girder', x: -2000, y: -3000, w: 4000, h: 180 },
    { kind: 'strut', x: -1820, y: 120, w: 320, h: 2300, side: -1 },
    { kind: 'strut', x: 1820, y: 120, w: 320, h: 2300, side: 1 },
    { kind: 'mark', x: 0, y: 120, w: 1200 },
  ],
  // 4 · boss-box — an arena: ring marks, a chandelier, banners.
  () => [
    { kind: 'backdrop', x: -2220, y: -3120, w: 4440, h: 3240, motif: 'grid' },
    { kind: 'arch', x: -1800, y: -2900, w: 3600, h: 3020 },
    { kind: 'lamp', x: 0, y: -3000, h: 1200 },
    { kind: 'banner', x: -1100, y: -2200, w: 160, h: 900 },
    { kind: 'banner', x: 1100, y: -2200, w: 160, h: 900 },
    { kind: 'mark', x: 0, y: 120, w: 2400 },
  ],
  // 5 · wide-room — the room opens out: a horizon and nothing else.
  () => [
    { kind: 'backdrop', x: -2220, y: -3120, w: 4440, h: 3240, motif: 'horizon' },
    { kind: 'girder', x: -2220, y: -1700, w: 4440, h: 90 },
    { kind: 'lamp', x: -1400, y: -2900, h: 760 },
    { kind: 'lamp', x: 1400, y: -2900, h: 760 },
    { kind: 'mark', x: 0, y: 120, w: 3600 },
    { kind: 'strut', x: -1980, y: 120, w: 360, h: 2100, side: -1 },
  ],
  // 6 · two-ways — mirrored cranes, one per wing.
  () => [
    { kind: 'backdrop', x: -2220, y: -3120, w: 4440, h: 3240, motif: 'seams' },
    { kind: 'girder', x: -2220, y: -1300, w: 1700, h: 120 },
    { kind: 'girder', x: 520, y: -1300, w: 1700, h: 120 },
    { kind: 'cable', x: -1370, y: -1180, h: 760 },
    { kind: 'cable', x: 1370, y: -1180, h: 760 },
    { kind: 'pier', x: 0, y: -2600, w: 180, h: 1200 },
    { kind: 'mark', x: 0, y: 120, w: 900 },
  ],
  // 7 · the-stair — a shaft: cross-beams and a light at the top.
  () => [
    { kind: 'backdrop', x: -2220, y: -3120, w: 4440, h: 3240, motif: 'grid' },
    { kind: 'girder', x: -2220, y: -2000, w: 900, h: 100 },
    { kind: 'girder', x: 1320, y: -2000, w: 900, h: 100 },
    { kind: 'pier', x: -2050, y: -2900, w: 200, h: 3020 },
    { kind: 'cable', x: -600, y: -3100, h: 1500 },
    { kind: 'lamp', x: 600, y: -3100, h: 800 },
    { kind: 'mark', x: 0, y: 120, w: 700 },
  ],
  // 8 · second-box — the box again, now with a gallery above it.
  () => [
    { kind: 'backdrop', x: -2220, y: -3120, w: 4440, h: 3240, motif: 'plates' },
    { kind: 'arch', x: -1800, y: -2900, w: 3600, h: 3020 },
    { kind: 'girder', x: -1800, y: -1400, w: 3600, h: 110 },
    { kind: 'banner', x: -1200, y: -2300, w: 140, h: 700 },
    { kind: 'banner', x: 1200, y: -2300, w: 140, h: 700 },
    { kind: 'mark', x: 0, y: 120, w: 2600 },
    { kind: 'strut', x: 1680, y: 120, w: 340, h: 2600, side: 1 },
  ],
  // 9 · the-chute — a pipe: rings around the chute, darkness either side.
  () => [
    { kind: 'backdrop', x: -2220, y: -3120, w: 4440, h: 3240, motif: 'rings' },
    { kind: 'pier', x: -720, y: -2900, w: 160, h: 3020 },
    { kind: 'pier', x: 720, y: -2900, w: 160, h: 3020 },
    { kind: 'girder', x: -900, y: -2300, w: 1800, h: 100 },
    { kind: 'mark', x: 0, y: 120, w: 800 },
    { kind: 'strut', x: -1760, y: 120, w: 400, h: 2600, side: -1 },
    { kind: 'strut', x: 1760, y: 120, w: 400, h: 2600, side: 1 },
  ],
  // 10 · crossfire — two searchlights and a crossing girder.
  () => [
    { kind: 'backdrop', x: -2220, y: -3120, w: 4440, h: 3240, motif: 'seams' },
    { kind: 'girder', x: -2220, y: -1800, w: 1600, h: 100 },
    { kind: 'girder', x: 620, y: -1800, w: 1600, h: 100 },
    { kind: 'lamp', x: -1300, y: -2900, h: 620 },
    { kind: 'lamp', x: 1300, y: -2900, h: 620 },
    { kind: 'mark', x: 0, y: 120, w: 1800 },
  ],
  // 11 · the-ascent — the tallest set in the game.
  () => [
    { kind: 'backdrop', x: -2220, y: -3120, w: 4440, h: 3240, motif: 'rings' },
    { kind: 'pier', x: -1980, y: -3000, w: 220, h: 3120 },
    { kind: 'pier', x: 1980, y: -3000, w: 220, h: 3120 },
    { kind: 'girder', x: -1980, y: -1800, w: 900, h: 110 },
    { kind: 'girder', x: 1080, y: -1800, w: 900, h: 110 },
    { kind: 'lamp', x: 0, y: -3000, h: 1900 },
    { kind: 'mark', x: 0, y: 120, w: 640 },
  ],
  // 12 · warden-box — all of it: the act's whole vocabulary at once.
  () => [
    { kind: 'backdrop', x: -2220, y: -3120, w: 4440, h: 3240, motif: 'plates' },
    { kind: 'arch', x: -2050, y: -3050, w: 4100, h: 3170 },
    { kind: 'girder', x: -2050, y: -1000, w: 4100, h: 120 },
    { kind: 'lamp', x: -1200, y: -3000, h: 1000 },
    { kind: 'lamp', x: 1200, y: -3000, h: 1000 },
    { kind: 'banner', x: -1500, y: -2300, w: 150, h: 800 },
    { kind: 'banner', x: 1500, y: -2300, w: 150, h: 800 },
    { kind: 'mark', x: 0, y: 120, w: 2800 },
    { kind: 'strut', x: -1900, y: 120, w: 340, h: 2700, side: -1 },
    { kind: 'strut', x: 1900, y: 120, w: 340, h: 2700, side: 1 },
  ],
]);

/** The authored set for one slot (1..12). */
export function setFor(slot) {
  const plan = SET_PLANS[Math.max(0, Math.min(11, (Number(slot) | 0) - 1))];
  return plan ? plan().map((o) => Object.freeze({ ...o })) : [];
}

/**
 * THE BEAT each slot plays. This is the same twelve-beat programme as
 * `level-design.js`'s `ACT_SHEET`, restated here because the ROOM has to know
 * its own shape and `level-geometry.js` must not import the design module.
 * `test/level-rooms.test.js` asserts the two lists agree, so they cannot drift.
 */
export const ROOM_BEATS = Object.freeze([
  'OPEN', 'OPEN', 'FUNNEL', 'ARENA', 'OPEN', 'PINCER',
  'CLIMB', 'ARENA', 'FUNNEL', 'PINCER', 'CLIMB', 'ARENA',
]);

/**
 * Build one room.
 *
 * @param {number} slot    1..12 — the slot of `ACT_SHEET`
 * @param {object} frame   the buildable rect (the lane)
 * @param {number} jitter  -3..+3 grid steps
 * @param {string[]} kit   the scene's allowed tags
 */
export function buildRoom(slot, frame, jitter = 0, kit = ['plinth'], act = 0) {
  // The KIT is what turns an authored JOB into a real piece: a `pad` is a
  // spring in twilight and a plinth with a step's role in a scene that has no
  // springs. The solver owns that resolution because it is also the thing that
  // has to know whether the result is solid.
  //
  // The ACT is the room's DIMENSION: the same authored shape, changed in one
  // consistent way, so slot 7 in act 4 is a different room from slot 7 in act 1
  // without being a different idea.
  return solveIntent(actVariant(planForSlot(slot), act), frame, { kit });
}

/** Mirror a sheet left-to-right about the arena's centre line. */
function mirrorSheet(pieces) {
  return pieces.map((p) => {
    const cx = (p.x + p.w / 2);
    return Object.freeze({
      ...p,
      x: Math.round(-cx - p.w / 2),
      ...(p.role === 'ring' || p.tag === 'anchor' || p.tag === 'spring'
        ? {}
        : {}),
    });
  });
}

/**
 * A room as a SEED sees it: the authored shape, plus the one kind of variation
 * that cannot break it.
 *
 * The shape is the design and never moves — but two runs of the same level
 * should not be pixel-identical, or the second run reads as a replay. So the
 * seed picks between two MIRRORS of the room (the arena is symmetric about the
 * spawn, so a mirror is always legal) and, when it fits, one grid step of
 * drift applied to the WHOLE sheet at once. Drift moves every piece together,
 * so no gap or overlap can open up; it is tried and rejected if the shifted
 * room would touch the rail or the spawn well.
 */
export function variantRoom(slot, frame, seed = 1, kit = ['plinth'], validate = null, act = 0) {
  const base = buildRoom(slot, frame, 0, kit, act);
  const h = hash(seed | 0, slot | 0);
  const mirror = (h & 1) === 1;
  const drift = ((h >>> 1) % 3) - 1;      // -1, 0, +1 grid steps
  const turn = (sheet, m) => (m ? mirrorSheet(sheet) : sheet);
  const slide = (sheet, d) => sheet.map((p) => {
    const x = snap(p.x + d * GRID);
    return Object.freeze({ ...p, x, ...(p.cx != null ? { cx: x + p.w / 2 } : {}) });
  });
  // ── THE SEED MAY ONLY OFFER LEGAL ROOMS ────────────────────────────────
  // A MIRROR is not free: the arena is symmetric about the spawn, but a given
  // room need not be, and a room that was walkable one way can leave a landing
  // out of reach the other. (`twilight` L9 seed 1 did exactly that: four
  // platforms at −832 with no reachable step.) The same goes for the drift.
  //
  // So the seed PREFERS a variant but never insists: the preferred candidate is
  // validated first, then its mirror, then the same order without the drift, and
  // finally the authored sheet. The seed buys variety when variety is legal and
  // silently gives it up when it is not — which is what "the solver drops any
  // bar it cannot place" promised for the ACT dimensions, applied to the seed.
  if (!validate) return turn(base, mirror);
  const candidates = [
    slide(turn(base, mirror), drift),
    turn(base, mirror),
    slide(turn(base, !mirror), drift),
    turn(base, !mirror),
  ].filter((sheet, i) => i % 2 === 1 || drift !== 0);
  for (const sheet of candidates) if (validate(sheet)) return sheet;
  return base;
}

/* ── THE ACT'S OWN DIMENSION ────────────────────────────────────────────────
 *
 * A slot is a SHAPE; the act is the MATERIAL and the EXTRA. "Twelve rooms for the
 * whole game" was the third failure of the previous rewrite, and the programme
 * sheet showed it in one glance: six acts, one silhouette.
 *
 * So `buildRoom` takes an ACT (0..5 by scene order) and applies that act's
 * dimension to the authored shape BEFORE the solver runs. The dimension is
 * ADDITIVE on purpose — it adds bars the SOLVER can place, or mirrors the whole
 * shape — because the previous attempt moved bars that were already in place and
 * the collisions dropped pieces the room needed.
 *
 *   MIRROR  flip the shape. The arena is symmetric about the spawn, so this is
 *           always legal, and the room stops being recognisably "the same".
 *   ADD     author extra bars: an anchor high in the frame, a cutter on the
 *           floor, a lid over a wing. The solver finds their slots.
 *
 * Every addition is window-safe by construction: it is either inside the frame
 * (|m| ≤ 5) or a ceiling (which E3 does not count), and the solver drops any bar
 * it cannot place legal, so an act can never make a room invalid.
 */
export const ACT_MODS = Object.freeze([
  { id: 'plain', mirror: false, add: [] },
  {
    id: 'flip-and-anchor', mirror: true,
    // Extras are CORRIDOR-SAFE by construction: an anchor and a pad are both
    // non-solid (you pass through them), and nothing here stands in the lane a
    // chain has to fly down. A post added here would wall the corridor off.
    add: [{ kind: 'ring', m: -3, hop: 3 }, { kind: 'pad', m: 3 }],
  },
  {
    id: 'cuttable', mirror: false,
    add: [{ kind: 'block', m: -3, hop: 1 }, { kind: 'block', m: 3, hop: 1 }, { kind: 'ring', m: 0, hop: 2 }],
  },
  {
    id: 'lidded', mirror: true,
    add: [{ kind: 'lid', m: 0, hop: 4, w: 11 }, { kind: 'deck', m: -2, hop: 2, w: 3 }],
  },
  {
    id: 'vertical', mirror: false,
    add: [{ kind: 'ring', m: -4, hop: 3 }, { kind: 'ring', m: 4, hop: 3 }, { kind: 'deck', m: 0, hop: 2, w: 4 }],
  },
  {
    id: 'voided', mirror: true,
    add: [{ kind: 'hang', m: -1.5, from: 2, to: 4, w: 0.6 }, { kind: 'block', m: 3, hop: 1 }, { kind: 'pad', m: -4 }],
  },
]);

/** Mix a shape with its act's dimension. Bars in, bars out. */
export function actVariant(bars, act = 0) {
  const mod = ACT_MODS[Math.abs(act | 0) % ACT_MODS.length];
  const shaped = mod.mirror ? bars.map((bar) => ({ ...bar, m: -(bar.m ?? 0) })) : bars.map((bar) => ({ ...bar }));
  // Extras go FIRST so the authored shape gets the authored slots, and a
  // dropped extra can never take a slot the shape needed.
  return [...shaped, ...mod.add.map((bar) => ({ ...bar }))];
}

/** A tiny hash, not Math.random: the same (seed, slot) is the same room. */
function hash(a, b) {
  let h = 0x811c9dc5 ^ (a | 0);
  h = Math.imul(h ^ (b | 0), 0x01000193);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2545f491);
  h ^= h >>> 13;
  return h >>> 0;
}

/**
 * Room metrics a designer actually uses: how much of the room is occupied, how
 * many mountable steps there are, and how tall the furniture reaches.
 * `scripts/room-evidence.mjs` prints these, so the overhaul is MEASURED.
 */
export function roomMetrics(pieces, frame) {
  if (!pieces.length) {
    return Object.freeze({ count: 0, area: 0, coverage: 0, steps: 0, walls: 0, lids: 0, pads: 0, reach: 0, spanX: 0, spanY: 0, fillX: 0, fillY: 0 });
  }
  const area = pieces.reduce((n, p) => n + p.w * p.h, 0);
  const count = (job) => pieces.filter((p) => p.job === job).length;
  const top = Math.min(...pieces.map((p) => p.y));
  const bottom = Math.max(...pieces.map((p) => p.y + p.h));
  let minX = Infinity, maxX = -Infinity;
  for (const p of pieces) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x + p.w); }
  return Object.freeze({
    count: pieces.length,
    area: Math.round(area),
    coverage: +(area / (frame.w * frame.h) * 100).toFixed(1),
    steps: pieces.filter((p) => p.role === 'step').length,
    walls: count('wall'),
    lids: count('lid'),
    pads: count('pad') + count('ring'),
    reach: Math.round(frame.y + frame.h - top),
    spanX: Math.round(maxX - minX),
    spanY: Math.round(bottom - top),
    fillX: +((maxX - minX) / frame.w * 100).toFixed(0),
    fillY: +((bottom - top) / frame.h * 100).toFixed(0),
  });
}
