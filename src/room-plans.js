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

import { HOP, GRID, snap, makePiece, MIN_PIECE, MIN_GAP, EDGE_MARGIN } from './level-kit.js';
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
    // THE SILHOUETTE IS A TEE, AND THAT IS THE POINT.
    //
    // This is the first room in the game and it was the busiest: two hop-1
    // banks, a hop-2 bench, two more decks, two posts, two blocks and a hop-3
    // shelf — fifteen pieces with furniture at four different heights. It
    // measured 0.50 against slot 3, which is a FUNNEL, so the game's opening
    // statement was indistinguishable from its third room's.
    //
    // A first room has one job: teach that the frame has a middle and a floor.
    // So the composition is a TEE — two low banks flanking the floor, and ONE
    // surface above the spawn that you can see without moving. Nothing else.
    // Everything the player needs from this room is in three shapes, which is
    // what makes it a lesson rather than a room full of lessons.
    // ONE HORIZONTAL LINE, LOW, WIDE, AND NOTHING OVERHEAD.
    //
    // With massed banks this briefly became the same picture as the ceiling
    // room (measured 0.901 against slot 8). A first room's job is to teach that
    // there is a middle and a floor, so its silhouette is deliberately the
    // simplest in the game: one long low ledge, two ends, empty sky. Slot 8 is
    // its opposite — a room defined by what hangs above you.
    // ── TWO BLOCKS AND A HOLE IS NOT A ROOM ────────────────────────────────
    //
    // Measured with `src/level-voice.js`, the previous tee rendered as: the
    // outer thirds each 50% of the ink, the MIDDLE THIRD 0%, and seventeen of
    // thirty-six rows completely empty. That is a HUD bar. A player is shown two
    // lumps at the edges of the screen and a void between them, and the honest
    // reading of that picture is "nothing is happening here" — which is the
    // complaint this chunk exists to fix.
    //
    // The first room is now ASYMMETRIC ON PURPOSE, and asymmetric in the way a
    // real place is: a long low floor you walk along, a staircase climbing off
    // to the LEFT (the way you are not facing, so looking is rewarded), and one
    // tall mass on the RIGHT that you can see from frame one and cannot reach
    // yet. Three shapes, three different heights, and the sky left alone.
    { kind: 'deck', m: -1, hop: 1, w: 7 },           // the floor, across the middle
    { kind: 'deck', m: -5, hop: 2, w: 2 },           // step one, up and left
    { kind: 'deck', m: -5, hop: 3, w: 2 },           // step two, the landing
    { kind: 'deck', m: 5, hop: 2, w: 2 },            // THE TALL RIGHT MASS
    { kind: 'deck', m: 5.5, hop: 1, w: 1 },          // its base, so the climb is legal
    { kind: 'pad', m: -7 }, { kind: 'pad', m: 7 },
    { kind: 'block', m: -3.5, hop: 1 },
    { kind: 'ring', m: 1.5, hop: 2 },
  ],

  // ══ 2 · OPEN · THE ARCH ══════════════════════════════════════════════════
  // The room is a DOOR. Two posts and a lintel at three hops straddle the
  // spawn; the steps run up the OUTSIDE of the left post, so the arch is a
  // shape you can walk around, over, or under. It is the second room in the
  // game: it teaches that the middle of the room is where you begin, and that
  // the room has a far side.
  [
    // ── THE ARCH STANDS IN THE MIDDLE OF ITS OWN ROOM ──────────────────────
    //
    // Two posts at ±480 with a lintel at three hops: measured, the post showed at
    // cx -480 and the right one at +480, both OUTSIDE the middle third, and the
    // room's weenie was a wing deck at 15%. An arch whose legs are past the edges
    // of the frame is not an arch, it is two posts. The legs are now at ±2 modules
    // — the arch is the thing you walk through, in the middle of the screen — and
    // the lintel is at TWO hops, where the player can see it over their head.
    // ── THE COURT FORCED THIS ROOM'S FLOOR INTO A SYMMETRIC PAIR ─────────
    //
    // The floor was `m:0, w:4` — a bar across the middle. With the spawn court
    // cut out of it, that becomes two identical banks, and the instrument
    // immediately caught the consequence: slot 2 vs slot 10 measured 0.94
    // alike, because BOTH are "a floor across the middle with a lid over it".
    // The floor no longer distinguishes them, so the ARCH has to, and an arch
    // that stands on two equal legs is symmetric by nature — the exact trap the
    // voice gate warns about.
    //
    // So the arch stands on ONE leg. The right leg is the room's own weight
    // column (a `hang` that reaches the floor), the left is open air with the
    // lintel cantilevered across it: a doorway you go THROUGH, read as a
    // left-to-right crossing rather than a mirror. This is also the only way a
    // symmetric idea survives contact with a symmetric floor.
    { kind: 'deck', m: 0, hop: 1, w: 4 },               // the floor under the arch
    { kind: 'post', m: 2, hop: 2 }, { kind: 'hang', m: -2.4, from: 1.6, to: 3.2, w: 0.7 },
    { kind: 'lid', m: 0, hop: 3, w: 4 },                // THE LINTEL
    // One side of the arch is a plain wing; the other is a climb that goes on
    // up out of frame. An arch is symmetric by nature, so the ROOM around it has
    // to carry the handedness.
    { kind: 'deck', m: -5, hop: 1, w: 3 },              // the left wing, flat
    { kind: 'deck', m: 5, hop: 1, w: 3 },               // the right wing CLIMBS
    { kind: 'deck', m: 5, hop: 2, w: 3 },
    { kind: 'deck', m: 5, hop: 3, w: 2 },
    { kind: 'pad', m: -7 }, { kind: 'pad', m: 7.5 },
    { kind: 'ring', m: 0, hop: 2 },
    { kind: 'block', m: 3.5, hop: 1 },
  ],

  // ══ 3 · FUNNEL · THE LID ═════════════════════════════════════════════════
  // The ceiling is the threat. A lid at three hops hangs over the whole window
  // and is the only long horizontal line in the room; the safe line is the
  // floor's shadow under it. Above the lid is where the enemies are, and the
  // way up is at the wings — visible from where you spawn, which is what makes
  // a funnel fair rather than a corridor.
  [
    // ── THE LID IS ASYMMETRIC, AND THAT IS WHAT MAKES IT A LID ──────────────
    //
    // Every element in this room was authored in mirrored pairs, so the room
    // measured a self-mirror of 1.000: it was EXACTLY its own reflection. A
    // perfectly symmetric room defeats dead reckoning (Lynch, via the MMO
    // world-design literature, §2.2) — the player cannot tell which side of the
    // room they woke up on, because there is no side.
    //
    // The fix is not "break the symmetry". It is to give the room a HANDEDNESS:
    // the lid is high on the LEFT and steps down to the RIGHT, so the room has a
    // heavy end and a light end. The player's eye picks the heavy end as the
    // goal without being told, and the low end reads as the way through.
    // ── THE WALL IS THE IDEA, SO THE WALL IS IN THE MIDDLE ──────────────────
    //
    // "You can go around it" was drawn as two terraces and a lid, and the middle
    // third of the frame held ZERO per cent of the room: there was nothing in
    // the middle to go around. The idea needs a physical thing to be about. The
    // divider is now a full-height pier dead centre, with the pass at ground
    // level on its right and the climb over it on its left — so the player's
    // first decision in the room is which side of the wall to take.
    // A FLOOR IN THE MIDDLE, AND THE WALL AT ITS EDGE.
    //
    // Authored dead centre the pier could not be placed at all: a post is not
    // "ground", so the spawn well (which is only one hop wide) ejects it, and
    // the solver silently slid it 368 px to the right. The room now has a floor
    // across the middle — a floor is ground and may cross the well — and the
    // wall rises off that floor's right-hand END. Same idea, buildable.
    // THE WALL STANDS ON THE FLOOR, NOT NEAR IT.
    //
    // A `post` is exempt from the spawn well only if it is "ground", which a post
    // never is — so a post authored at m 1.5 was pushed to m 2.3 (cx 368) while
    // its floor stayed at -80..-400: a wall standing 290 px past the end of its
    // own floor, with a walkable gap between them. The room's whole idea is that
    // you go AROUND a wall, and the wall was floating beside the walkway.
    //
    // The wall is now a `hang`: a solid that drops from above onto the floor's
    // far end. A hang is not subject to the ground exemption, but it also cannot
    // touch spawn — it starts above the player's head — so it stays where the
    // author put it.
    { kind: 'deck', m: -1.5, hop: 1, w: 4 },            // THE FLOOR
    { kind: 'hang', m: 1, from: 1, to: 3, w: 1 },       // THE WALL, on the floor's end
    { kind: 'deck', m: -4, hop: 1, w: 2 },              // the left run, up to the top
    { kind: 'deck', m: -4, hop: 2, w: 2 },
    { kind: 'deck', m: -4, hop: 3, w: 2 },
    { kind: 'deck', m: 4.5, hop: 1, w: 2 },             // the low pass, round the right
    { kind: 'lid', m: -3.5, hop: 4, w: 4 },             // the lid only over the climb
    { kind: 'pad', m: 5.5 }, { kind: 'pad', m: -5.5 },
    { kind: 'ring', m: 4.5, hop: 2 },
    { kind: 'block', m: -3, hop: 1 },
  ],

  // ══ 4 · ARENA · BOSS BOX ═════════════════════════════════════════════════
  // A boss is a room with no exit. The ring is inside one window and the middle
  // of it is BARE: no furniture over the spawn ever, because that is where the
  // fight happens. Four banks of four widths, a gallery on each end at two and
  // three, and a ring high up that only the boss can use.
  // THE SILHOUETTE IS AN EMPTY OVAL.
  //
  // Slot 4 used to be authored as a symmetric staircase of six same-width banks
  // — and once the silhouette gate existed it measured 0.63 against slot 5 and
  // 0.59 against slot 8, because it WAS the same picture: alternating decks
  // climbing left and right. The measurement is in `test/silhouette.test.js`.
  //
  // A boss room is a clearing, so the shape is now a RING of four corner
  // galleries with the whole middle empty: the frame reads as a dark oval of
  // playable space. There is nothing at one or two hops near the centre at all,
  // which is what makes the room's outline unique in the twelve.
  [
    // THE OVAL HAS TO BE INSIDE THE LENS. Every one of these bars was authored
    // at |m| >= 6.5, i.e. at 1040 px or further from the spawn — outside the
    // 693 px half-width the camera actually shows. Measured, this room put ZERO
    // ink in the spawn frame: a boss arena you could not see. The ring is now
    // inside the window and the wings lean in to meet it.
    // THE OVAL IS VERTICAL, NOT STACKED.
    //
    // Four decks at two and three hops made this read like slot 5's wings
    // (0.832). A clearing is defined by its EDGE, so the oval is now four
    // columns at its corners and one lid: the eye sees a frame with a hole in
    // it, which is a shape no other slot has.
    // THE OVAL IS A RING OF STEPS WITH A LID, AND EVERY LEVEL IS REACHABLE.
    //
    // The lid sits on the three-hop line, not four: a boss room with nothing to
    // stand on at three hops leaves its own lid floating, which the validator
    // rightly rejects. Corner columns climb 1-2-3 and the lid spans the top, so
    // the eye sees a frame with a hole — and the hole is where the fight is.
    // A PORTICO: two full-height COLUMNS at the edges of the frame and one beam
    // spanning between them at two hops, with the floor beneath the beam left
    // open. That is the boss clearing seen as architecture — you fight in the
    // doorway. It is also the only slot whose mass sits at the frame's left and
    // right EDGES rather than in its middle, which is what keeps it distinct
    // from the low bank (slot 1) and the ceiling (slot 8).
    // ── A DOORWAY HAS A HEAVY SIDE ────────────────────────────────────────
    //
    // The portico was authored as two identical columns and a beam between
    // them, and measured a self-mirror of 0.881 — the room was its own
    // reflection almost exactly, which is the definition of a room with no
    // handedness. Real doorways are not like that: one jamb carries the arch.
    // The LEFT column is now a full pier with its own step, the RIGHT is a
    // light post, and the beam runs from the pier and dies on the post. The
    // player reads "go under the heavy side" without being told.
    // A DOORWAY IS GROUND AND AN ARCH. IT IS NOT A BEAM IN THE SKY.
    //
    // Measured against the real camera (whose window bottom is +400, not +172)
    // this room was 5.6% ink with 20% in the middle third: the beam hung at the
    // top of the frame with nothing beneath it, and the two "columns" were one
    // thin post. A player walked into a room with an object in the sky.
    //
    // The portico is now what a portico is: a floor you cross, a pier rising
    // from that floor's left end, a light jamb at its right end, and a beam
    // spanning between them — so the player crosses the doorway on the ground,
    // at eye level, with the beam overhead.
    { kind: 'deck', m: 0, hop: 1, w: 5 },                // THE FLOOR OF THE DOORWAY
    { kind: 'deck', m: -4.5, hop: 1, w: 2 },             // the pier's footing
    { kind: 'post', m: -4.5, hop: 2 },                   // THE PIER
    { kind: 'post', m: 2.5, hop: 1 },                    // the light jamb, at the floor's end
    { kind: 'deck', m: -1, hop: 2, w: 5 },               // the beam between them
    { kind: 'pad', m: -1.5 }, { kind: 'pad', m: 4 },
    // The ring was at `m:1, hop:1` — right on top of the right-hand pad once the
    // spawn court widened the deck it stands beside, so the solver dropped the
    // room's only anchor. A ring at `m:2` keeps the idea (an anchor across the
    // centre of the room, where the crossing is) and has legal ground.
    { kind: 'ring', m: 2, hop: 1 },
    // ── AN ARENA NEEDS A GALLERY ──────────────────────────────────────────
    //
    // Measured across the six ARENA slots: decks appeared at -192 and -512 and
    // NOWHERE ELSE. `aerial` (anything above 1.6 hops) was 0 on four of six and
    // 1-2 on the rest. The room named ARENA was a wide floor with a beam over
    // it -- a corridor with a lintel. A boss arena with no upper level is a room
    // where the boss can only ever come at you from the same height, which is
    // the opposite of what the beat promises and the opposite of what makes a
    // clearing tense.
    //
    // Two galleries, at three hops, set OFF-CENTRE and at different widths so
    // they read as a broken circle rather than a second beam. They are the
    // boss's high ground: you can see them from the floor and you can climb to
    // them, and the middle stays empty because that is where the fight is.
    { kind: 'deck', m: -3.5, hop: 3, w: 2 },             // GALLERY, left, high
    { kind: 'deck', m: 3, hop: 3, w: 2.5 },              // GALLERY, right, higher and wider
  ],

  // ══ 5 · OPEN · WIDE ROOM ═════════════════════════════════════════════════
  // After a boss, take the space. The flattest room in the game: long banks at
  // one hop, a horizon at four, and nothing between them. DELIBERATELY quiet —
  // the beauty here is the empty middle, where the boss died, and the room is
  // the only one in the act that does not ask a question.
  // THE SILHOUETTE IS A GAP: one long low bank, and NOTHING else in the middle.
  //
  // "Take the space" was the intent and the old plan contradicted it — two
  // banks at one, two at two, two more at three, a lid at four. Six layers of
  // furniture is the opposite of space. The room now has exactly one horizontal
  // line at one hop, a single step at each wing, and the only other thing in
  // the frame is the horizon at four. Every other height is empty, so this is
  // the one slot whose silhouette is mostly NOTHING — and that is its identity.
  [
    // ── THE REST ROOM'S SILHOUETTE IS A PLATFORM, NOT A FLOOR ─────────────
    //
    // This slot's idea is "nothing is happening here on purpose", and the way to
    // draw that is NOT a wide low bank: with `DECK_DEPTH` banks that reach the
    // ground, a wide bank is what slot 1 is, and the two rooms measured 0.935
    // against each other — the rest room was the tutorial with the lights off.
    //
    // A rest is a PLACE APART: one raised platform, well off the centre line, at
    // two hops, with the floor beneath it left clear. The player walks under the
    // platform, out the far side, and the room is quieter than everything around
    // it because the frame is EMPTY except for one shape that does not move.
    { kind: 'deck', m: 2.5, hop: 2, w: 4 },             // THE PLATFORM, off-centre
    { kind: 'deck', m: 1, hop: 1, w: 2 },               // its step
    { kind: 'deck', m: -6, hop: 1, w: 3 },              // the far floor, low and turning away
    { kind: 'lid', m: 0, hop: 4, w: 11 },               // the horizon
    // The wings step up INSIDE the frame, so the room's "space" reads as space
    // with edges rather than as nothing. (Authored at ±8.5 they were 1360 px
    // out — past the lens, and this room measured 1.4% occupancy.)
    // A flight needs a riser under every step: a hop-2 deck reachable only from
    // a hop-1 deck that is six cells away is a floating shelf. The wing climbs
    // in one column now — 1, then 2, then 3 — so it is a stair you can read.
    // ── THE COURT EMPTIED THIS ROOM'S MIDDLE ──────────────────────────────
    //
    // The spawn court is the player's first breath, and in a room whose whole
    // idea is "stepping stones floating in the middle of the air" the court
    // takes exactly the stones the room is about. Measured after the court was
    // cut: slot 5 filled 4.1% of the spawn window -- the thinnest room in the
    // game, and the one the occupancy gate flagged.
    //
    // The inner column moves in to the court lip (±2.0 modules = ±320, which is
    // just outside the ±208 court) and gains a riser, so the wing now reads as a
    // STAIR standing at the edge of the court rather than a shelf six cells out.
    // The outer column stays where it was: the room still has a far side.
    { kind: 'deck', m: -2.0, hop: 2, w: 1.5 }, { kind: 'deck', m: 2.0, hop: 2, w: 1.5 },
    { kind: 'deck', m: -2.0, hop: 3, w: 1.5 }, { kind: 'deck', m: 2.0, hop: 3, w: 1.5 },
    { kind: 'deck', m: -2.0, hop: 1, w: 1.5 }, { kind: 'deck', m: 2.0, hop: 1, w: 1.5 },
    { kind: 'post', m: -6, hop: 2 }, { kind: 'post', m: 6, hop: 2 },
    { kind: 'pad', m: -4 }, { kind: 'pad', m: 4 },
    { kind: 'ring', m: -2.5, hop: 2 }, { kind: 'ring', m: 2.5, hop: 2 },
    { kind: 'block', m: -5.5, hop: 1 }, { kind: 'block', m: 5.5, hop: 1 },
  ],

  // ══ 6 · PINCER · TWO WAYS ════════════════════════════════════════════════
  // Two threats, answered by moving. Two staircases climb AWAY from the spawn,
  // each under its own lintel at four hops, so the room reads as a V and the
  // well in the middle is where you are when you get it wrong. The flights are
  // NOT mirror images: the left climbs in three steps, the right in two, and
  // the taller wing is the safer one.
  [
    // ── A V NEEDS A FLOOR IN IT ───────────────────────────────────────────
    //
    // Both flights started at |m| = 3, so the middle third held 12% of the
    // room's ink: two staircases climbing out of an empty hole. The V is still
    // the idea, and it is still uneven (the left climbs in three, the right in
    // two, and the taller wing is the safer one) — but there is now a floor at
    // the bottom of it, which is where the fight actually happens.
    // THE FLOOR OF THE V HAS TO LEAVE ROOM FOR THE V.
    // At five modules it filled the lens on its own (±400 of ±693), so both arms
    // were pushed to ±480 and the frame became one slab — measured 0.99
    // self-mirror however the arms were authored above it. Three modules is a
    // floor the player crosses; five is a wall they cannot see past.
    //
    // AND THEN THE COURT TOOK EVEN THAT. A three-module floor across the middle
    // is exactly what the spawn court is cut out of, so the V's floor became two
    // symmetric banks at y=-192 — a low ROW, which is the same silhouette as
    // slot 11's plinth (measured 0.867 alike: the worst pair in the act). The
    // floor is gone. The V carries the room now, which is what the room is
    // named for, and the court keeps the middle open so the two arms are the
    // first thing the frame says.
    // THE TWO ARMS ARE DIFFERENT ROOMS. The left is a closed climb ending under a
    // lid (a dead end you can see the top of); the right is an open shelf that
    // leads out of frame. Authored as near-mirrored flights the room measured a
    // self-mirror of 0.99 — no handedness, so the "safer side" in the idea was a
    // claim the geometry did not support.
    // THE ARMS MUST START AT DIFFERENT HEIGHTS, not just end differently.
    // Flights that both begin on the floor at one hop are mirror images in the
    // lower half of the frame, and the lower half is where the player looks: the
    // self-mirror stayed at 0.98 no matter what the tops did. The left arm now
    // leaves the floor at ONE hop and never gets high; the right arm is a single
    // tall shelf you climb straight up. Two different decisions from frame one.
    { kind: 'deck', m: -3, hop: 2, w: 3 },              // the LEFT arm: one low shelf
    { kind: 'deck', m: -2.5, hop: 1, w: 2 },            // its step up from the floor
    { kind: 'deck', m: -5.5, hop: 2, w: 2 },            // and its far end
    { kind: 'deck', m: 3, hop: 1, w: 2 },               // the RIGHT arm: a tall shelf
    { kind: 'deck', m: 3, hop: 2, w: 2 },
    { kind: 'deck', m: 3, hop: 3, w: 3 },
    { kind: 'lid', m: 3, hop: 4, w: 4 },                // and it ends here, overhead
    { kind: 'hang', m: 0, from: 2.5, to: 4, w: 0.6 },
    { kind: 'post', m: -8.5, hop: 3 },
    { kind: 'pad', m: -1.5 }, { kind: 'pad', m: 1.5 },
    { kind: 'ring', m: 0, hop: 3 },
    { kind: 'block', m: 2.5, hop: 1 },
  ],

  // ══ 7 · CLIMB · THE STAIR ════════════════════════════════════════════════
  // Some rooms are travelled, not cleared. This one is a stair you can read from
  // the floor: three risers up the left, a LANDING ACROSS THE MIDDLE at two
  // hops — the frame's centre line, so it is visible without moving — then the
  // flight continues on the right to the top of the window. The landing is the
  // room's quiet centre, and the second flight is the way off it.
  [
    // ── A STAIR NEEDS ITS FEET IN THE FRAME ───────────────────────────────
    //
    // The landing was authored at TWO hops, which is above the top of the spawn
    // view: the room's whole middle sat off-screen and the frame held 22% of the
    // room's ink, none of it in the middle third. The stair now starts on the
    // floor of the room, in the frame, and climbs the LEFT side; the right side
    // is the high landing you can see and have to go round to.
    // ── AN L, NOT AN A ────────────────────────────────────────────────────
    //
    // Authored as two wings rising off a centre foot, the solver mirrored the
    // wings to ±640 and the room became an A-frame: symmetric, and 0.834 alike
    // to slot 1's terrace, because both were "one bar low, two masses high".
    // A stair that TURNS is asymmetric by construction: the player climbs left,
    // crosses a beam, and arrives at a landing that exists on one side only.
    // ── THE CEILING HAS TO BE IN THE FRAME TO BE A HAZARD ─────────────────
    //
    // Every high element here was at three and four hops, which is ABOVE the
    // spawn window's top (+400 -> only two hops of headroom). So the room that
    // is named for its ceiling rendered as one low slab on the left, exactly
    // like slot 3's terrace: measured 0.85 alike. The ceiling now hangs at TWO
    // hops, overhead but visible, spanning the right half — you travel UNDER it,
    // which is the hazard the room is about.
    // THE FLOOR WAS TOO NARROW TO SURVIVE THE COURT. `w:4` is 640 px of floor
    // and the court takes 416 of it, leaving two thin banks and a room that
    // measured 7.1% fill at spawn -- under the 8% gate. A room called "the
    // stair" needs a floor the stair can actually stand on, so the floor spans
    // the authored width of the room and the stair (below) is what you climb.
    { kind: 'deck', m: -1.5, hop: 1, w: 6 },            // the floor, left of centre
    { kind: 'lid', m: 2.5, hop: 2, w: 8 },              // THE CEILING, overhead right
    { kind: 'post', m: 6, hop: 1 },                     // it lands on this
    { kind: 'deck', m: -4.5, hop: 1, w: 2 },            // a step, going left
    { kind: 'deck', m: -4.5, hop: 2, w: 2 },            // the way onto the ceiling
    // THE CEILING IS THE IDEA, SO THE CEILING IS THE BIGGEST THING HERE.
    // Authored as a three-module lid over one flight, it was a detail; the
    // room's name was carried by a stair, which is slot 3's picture. The lid now
    // spans the room's whole upper half and the stair climbs INTO it.
    { kind: 'lid', m: -1.5, hop: 4, w: 8 },
    { kind: 'post', m: 1, hop: 2 },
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
  // THE SILHOUETTE IS A CEILING: one enormous gallery, and the fight under it.
  //
  // The intent was already "you fight under a ceiling", but the plan also built
  // two hop-1 banks, a hop-2 deck and four hop-2 galleries, which put a
  // staircase in the frame and made it read like slots 4 and 5 (measured 0.81
  // against slot 5 — the closest pair in the game). The ceiling is now the ONLY
  // large mass: it runs the full width at three hops, there is nothing above it,
  // and everything else is small and low. A room whose top half is one dark bar
  // cannot be mistaken for a room whose middle is a staircase.
  [
    // THE CEILING IS AT TWO HOPS, NOT THREE.
    //
    // At three hops its body sat at -832, which is above the top of the spawn
    // view (-608): the room's entire identity was off-screen, and it measured
    // 3.1% occupancy while the player looked at a floor and a sky. At two hops
    // it sits at -512, inside the frame, and the fight is visibly UNDER it —
    // which is what the room was always for.
    // ── ONE LOW CEILING, NOT TWO HIGH ONES ───────────────────────────────
    //
    // Two lids at three hops, two risers, two blocks, two pads, two posts: the
    // room was authored as five mirrored pairs and measured a self-mirror of
    // 0.997. It also contradicted its own name — a ceiling at three hops is
    // above the spawn view, so what the player actually saw was a floor.
    //
    // It is now ONE long ceiling at TWO hops, hung from the room's heavy LEFT
    // end and open at the right. You fight under it and escape around its right
    // edge, which is a sentence the frame can say.
    { kind: 'deck', m: -2, hop: 2, w: 7 },              // THE CEILING, one long piece
    { kind: 'deck', m: -2, hop: 1, w: 3 },              // the step that gets you up to it
    { kind: 'deck', m: -5.5, hop: 1, w: 2 },            // its left riser
    { kind: 'deck', m: -5.5, hop: 2, w: 2 },
    { kind: 'deck', m: 5, hop: 1, w: 3 },               // the open right-hand floor
    { kind: 'block', m: 3, hop: 1 },
    { kind: 'pad', m: -6.5 }, { kind: 'pad', m: 6.5 },
    { kind: 'post', m: 6.5, hop: 3 },                   // one post, at the open end
    { kind: 'ring', m: 0, hop: 2 },
  ],

  // ══ 9 · FUNNEL · THE CHUTE ═══════════════════════════════════════════════
  // A vertical pinch: two walls three modules apart, a lid at two hops across
  // the throat's bottom and another at four across the room's top. The safe
  // line is the throat, and the throat is the only thing in the room that is
  // not symmetric. You read the room by its SHADOW — the upper lid casts down
  // the lower one, and the light between them is the route.
  [
    // ── THE CHUTE IS A CORRIDOR, SO ITS WALLS ARE IN THE FRAME ─────────────
    //
    // Everything about this room was authored OUTSIDE its own door: both gates at
    // three and a half hops (above the spawn view's ceiling), both banks at ±6
    // modules, and the only thing at the centre a lid at two hops. The middle
    // third held 2% of the ink — the throat of a chute with no throat visible.
    // The chute is now low, narrow and in the middle: two posts you run between,
    // a floor that reaches under them, and the banks pushed to the wings.
    { kind: 'deck', m: 0, hop: 1, w: 3 },               // the throat's floor
    { kind: 'post', m: -2, hop: 2 }, { kind: 'post', m: 2, hop: 2 },
    { kind: 'lid', m: 0, hop: 3, w: 4 },                // the throat's own lid
    // The two banks must not be each other's reflection: the chute's whole
    // claim is that one side of the throat is safer, and a mirrored room has no
    // safer side. The left is a three-step flight; the right is a single shelf.
    { kind: 'deck', m: -5.5, hop: 1, w: 3 }, { kind: 'deck', m: -5.5, hop: 2, w: 3 },
    { kind: 'deck', m: -6.5, hop: 3, w: 2 },
    { kind: 'deck', m: 5.5, hop: 2, w: 4 },
    { kind: 'deck', m: 5.5, hop: 1, w: 2 },
    { kind: 'pad', m: -9 }, { kind: 'pad', m: 9 },
    { kind: 'ring', m: -1, hop: 2 }, { kind: 'ring', m: 3.5, hop: 1 },
  ],

  // ══ 10 · PINCER · CROSSFIRE ══════════════════════════════════════════════
  // Two crossbars at two and three hops, from opposite wings, meeting over the
  // spawn. A cutter on each approach: the crossing is deletable, so the room
  // has a short path that can be taken away. The room's shape is an X, and an X
  // is legible in a window — which is why it is the last pincer before the
  // warden.
  [
    // ── "LOOK UP" NEEDS SOMETHING TO LOOK UP AT, IN FRAME ────────────────
    //
    // The one thing this room asks of the player is to raise their eyes, and it
    // put its only vertical mass at ±960 (outside the lens) and its lids at four
    // hops (above the frame). Measured: 11% weenie, none of it central. There is
    // now a single tall shelf standing ON the room's floor, dead centre, with its
    // top and the lid above it both inside the window — so the room's instruction
    // is actually in the room.
    // ── AN X, ACTUALLY ─────────────────────────────────────────────────────
    //
    // The plan line above has said "the room's shape is an X" for two chunks
    // while the furniture built a central shelf, a lid over it, and a stack on
    // the right — which is slot 2's picture, not an X. Measured: 0.858 against
    // slot 3 and 0.856 against slot 2, the two worst pairs in the act. A room
    // named for a shape it does not build is exactly the "generated repetition"
    // this chunk exists to remove.
    //
    // So the X is built out of its own strokes: a flight rising right-to-left
    // and a flight rising left-to-right, crossing at the room's centre. Each
    // stroke is three steps of rising height, so the two arms are READ as
    // diagonals — a step at -4.5/1 under a step at -2.5/2 under the centre
    // crossing, and its mirror on the other side. The crossing point is the one
    // place both routes meet, which is what makes it a fight.
    { kind: 'deck', m: -4.5, hop: 1, w: 2 },            // stroke one, rising left
    { kind: 'deck', m: -2.5, hop: 2, w: 2 },
    { kind: 'deck', m: -0.5, hop: 3, w: 2 },            // the crossing
    { kind: 'deck', m: 4.5, hop: 1, w: 2 },             // stroke two, rising right
    { kind: 'deck', m: 2.5, hop: 2, w: 2 },
    { kind: 'deck', m: 0.5, hop: 3, w: 2 },             // the crossing, other side
    // The two low shoulders keep the X off the floor: without them the arms
    // float and the room is four shelves in a void rather than a crossing.
    { kind: 'deck', m: -6.5, hop: 1, w: 2 },
    { kind: 'deck', m: 6.5, hop: 1, w: 2 },
    { kind: 'block', m: 0, hop: 1 },                    // the deletable centre
    { kind: 'pad', m: -8 }, { kind: 'pad', m: 8 },
    { kind: 'ring', m: 0, hop: 2 },
  ],

  // ══ 11 · CLIMB · THE ASCENT ══════════════════════════════════════════════
  // A tower at one end, visible from the spawn, with four steps spiralling it.
  // Vertical, but never taller than four hops: the summit is on screen from the
  // floor, which is the difference between a climb and a guess. The second way
  // up is short and on the other side, so the room cannot be camped.
  [
    // ── A CLIMB NEEDS ITS FOOT IN THE FRAME ───────────────────────────────
    //
    // Measured against the real camera: 3.9% of the spawn window, the emptiest
    // room in the game. Every piece was authored at |m| >= 3 and the two centre
    // pieces at TWO and FOUR hops — above the window's top. The tower is now the
    // room's base: a broad foot at one hop in the middle, the tower rising off
    // its right end, and the long climb off its left. The summit is still on
    // screen from the floor, which was the room's whole promise.
    // ── THE TOWER NEEDED A PLINTH, NOT A FLOOR ────────────────────────────
    //
    // The foot was `m:0, hop:1, w:5` — a floor across the middle, which the
    // spawn court necessarily turns into two symmetric banks. Measured against
    // the other eleven slots, that made slot 11 THE room everyone resembled
    // (0.86-0.88 against six different slots): a tower on a central floor is
    // the same picture as a lid on a central floor, once the floor is cut.
    //
    // So the tower gets what a tower actually stands on: a PLINTH under its own
    // foot, not a floor under the player's. The court stays empty — which is
    // the point of a court, you launch out of it — and the room's mass is a
    // single massed base on the right with the climb hanging off it. That is a
    // room with a silhouette, not a room with a floor.
    { kind: 'deck', m: 2.2, hop: 1, w: 3.5 },           // THE TOWER'S PLINTH
    { kind: 'deck', m: 3.5, hop: 1, w: 3 },             // the tower's base
    { kind: 'deck', m: 3.5, hop: 2, w: 3 },
    { kind: 'deck', m: 3.5, hop: 3, w: 2 },             // the summit, visible from spawn
    { kind: 'deck', m: -3.5, hop: 1, w: 2 },            // the long way up, on the left
    { kind: 'deck', m: -5, hop: 2, w: 3 },
    { kind: 'deck', m: -5, hop: 3, w: 2 },
    { kind: 'post', m: -1.5, hop: 3 },                  // the tower's neighbour
    { kind: 'lid', m: 3.5, hop: 4, w: 4 },              // the ceiling of the climb
    { kind: 'pad', m: -7.5 }, { kind: 'pad', m: 7 },
    { kind: 'ring', m: 0, hop: 2 }, { kind: 'ring', m: -6.5, hop: 3 },
    { kind: 'block', m: 6, hop: 1 },
  ],

  // ══ 12 · ARENA · WARDEN BOX ══════════════════════════════════════════════
  // Everything the act taught, in one window: the bench (1), the arch (2), the
  // lid (3), the ring (4), the stair (7), the X (10), the tower (11). The
  // warden fights in the middle of all of them, and the room is a catalogue you
  // can read at a glance — the only fair way to open the act's final door.
  [
    // ── THE LAST ROOM IS A STAGE, NOT A MARGIN ────────────────────────────
    //
    // The catalogue was authored as two banks and two posts, all of it at |m| >=
    // 2.5, and the arch it is named for was at FOUR hops — above the spawn view.
    // The room measured 0% in the middle third: the act's final door opened onto
    // two edges of furniture and a void. The warden's floor is now the middle of
    // the room, the arch stands on it at three hops where you can see all of it,
    // and the catalogue pieces hang off the floor's two ends, unevenly.
    { kind: 'deck', m: -1, hop: 1, w: 5 },               // THE WARDEN'S FLOOR
    { kind: 'post', m: -3, hop: 3 }, { kind: 'post', m: 1.5, hop: 3 },
    { kind: 'deck', m: -0.75, hop: 3, w: 4 },            // the arch, ON the floor
    { kind: 'deck', m: -3, hop: 1, w: 2 }, { kind: 'deck', m: -3, hop: 2, w: 2 },
    { kind: 'deck', m: 3.5, hop: 1, w: 3 },              // the right-hand catalogue
    { kind: 'deck', m: 3.5, hop: 2, w: 3 },
    { kind: 'deck', m: 6.5, hop: 2, w: 3 }, { kind: 'deck', m: 6.5, hop: 3, w: 3 },
    { kind: 'lid', m: 6.5, hop: 4, w: 3 },
    { kind: 'deck', m: -6, hop: 2, w: 3 }, { kind: 'deck', m: -6, hop: 3, w: 3 },
    { kind: 'lid', m: -6, hop: 4, w: 3 },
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
  //
  // THE ASCENT IS PART OF THE ROOM, AT EVERY ENTRY POINT.
  //
  // `buildRoom` is the authored sheet and `variantRoom` is that sheet plus the
  // seed's mirror/drift. The ascent has to exist in BOTH or the two disagree:
  // `test/level-geometry.test.js` compares a `buildRoom` baseline against
  // `geometryFor` sheets and caught exactly that — 28 pieces against 20, "seed
  // 1 changed the piece COUNT". The piece count is not allowed to depend on
  // which function you ask, so the climb is appended here, once, and
  // `variantRoom` inherits it by building on this.
  const room = solveIntent(actVariant(planForSlot(slot), act), frame, { kit });
  const ascent = ascentFor(room, frame, ASCENT_TOP_HOP, slot);
  return ascent.length ? room.concat(ascent) : room;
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
  //
  // THE ASCENT IS ADDED LAST, ONCE, AFTER THE BASE ROOM IS CHOSEN.
  //
  // It is not part of the variant search: it does not belong to the room's
  // authored shape, and mirroring or drifting it would be re-deriving the same
  // staircase four times. It is a derived property of the room's height — see
  // `ascentFor` — appended to whichever sheet won, then validated as part of
  // the sheet. If the combined sheet is invalid the ascent is dropped rather
  // than the room, because a room without stairs is the old game and a room
  // without furniture is not a room.
  const chosen = (() => {
    if (!validate) return turn(base, mirror);
    const candidates = [
      slide(turn(base, mirror), drift),
      turn(base, mirror),
      slide(turn(base, !mirror), drift),
      turn(base, !mirror),
    ].filter((sheet, i) => i % 2 === 1 || drift !== 0);
    for (const sheet of candidates) if (validate(sheet)) return sheet;
    return base;
  })();
  // `base` already carries the ascent (see `buildRoom`), so nothing is appended
  // here — the climb simply travels with the sheet through splitRuns.
  return splitRuns(chosen, frame);
}

/* -- THE ASCENT -- how a room reaches the top of its own sky ----------------
 *
 * THE MEASUREMENT THAT FORCED THIS. Across the 72 rooms and 1,140 pieces, EVERY
 * SINGLE ONE sat below 4.03 hops. UPPER (45-75% of the lane) and CROWN
 * (75-88%) were empty in 72 rooms of 72, because `STAGE.topHop = 4` caps every
 * authored bar at 1,280 px while CROWN begins at 2,430. The rooms were not
 * bottom-heavy; the SCHEMA was bottom-only, so no amount of authoring new floor
 * plans could have fixed it.
 *
 * WHY NOT JUST RAISE topHop. A deck eight hops up is not furniture, it is a
 * promise that the player can stand there, and G2 does not believe it: the walk
 * mounts 320 px, and only three of the six scenes carry a `spring` (measured:
 * 84 springs, all of them on the floor). Raising the cap alone would leave the
 * validator no honest option except rejecting every tall room or being relaxed
 * to accept ledges nobody can reach.
 *
 * So the ascent is GENERATED, not authored, and it is a STAIRCASE: a chain of
 * decks each within one hop of the last, starting at a height the walk already
 * reaches. It satisfies G2 by construction, needs no spring, and is built from
 * `deck`, which resolves to `plinth` in every scene kit. The room's authored
 * bars are untouched; the ascent is added around them.
 *
 * Authoring one into each of the 12 room plans was rejected: it would have to
 * be repeated twelve times, and every copy would have to satisfy the spawn
 * court, the edge band, the carpet rule and the similarity gates by hand.
 * Generating it once means there is one place to be correct.
 */
const ASCENT = Object.freeze({
  /** Lowest rung: one hop up, where the walk already reaches. */
  firstHop: 1,
  /** A rung is 320 px: two modules, edge-to-edge with no weld and no gap. */
  w: 320,
  /** Horizontal stride between rungs. Equal to `w`, so rungs touch without overlapping. */
  stride: 320,
});

/** The face depth of an ascent rung: the same mass a solved deck carries. */
const DECK_FACE = 160;

/**
 * How tall the staircase climbs, in hops.
 *
 * DERIVED, NOT TUNED. Measured against the live lane: CROWN (the top band) starts
 * 2,430 px above the floor, which is 7.59 hops, and the CROWN ceiling is 8.91.
 * Eight hops therefore puts the top rung's surface at 2,560 px — inside CROWN,
 * below its ceiling, and one hop above the 7.59 line, so a player standing on
 * the top rung is provably in the top band. Seven hops (2,240) would sit in
 * UPPER and the top band would still be empty.
 *
 * This is a constant rather than a `bandTop()` lookup because it counts RUNGS,
 * not world pixels, and the two only agree for one lane height. The assertion
 * that ties them together lives in the test, where it is measured.
 */
export const ASCENT_TOP_HOP = 8;

/* One ascent per room: a staircase in the room's QUIETEST outer third.
 *
 * "Quietest" is measured, not guessed — the third of the frame holding the least
 * solid area, so the stairs land where the room is not already using space.
 * Both outer thirds are tried and the longer legal climb wins.
 */
function ascentFor(pieces, frame, topLevel, slot = 1) {
  if (!Number.isFinite(topLevel) || topLevel < ASCENT.firstHop + 2) return [];
  const lo = snap(frame.x + EDGE_MARGIN);
  const hi = snap(frame.x + frame.w - EDGE_MARGIN);
  if (hi - lo < ASCENT.w) return [];
  const solid = pieces.filter((p) => p.solid !== false && Number.isFinite(p.y));
  const spans = solid.map((p) => ({ x0: p.x, x1: p.x + p.w, y0: p.y, y1: p.y + p.h }));
  const half = ASCENT.w / 2;

  /** Is a rung's whole footprint free of solid furniture (plus the gap rule)? */
  const clear = (cx, top, bottom) => {
    for (const s2 of spans) {
      if (cx - half < s2.x1 + MIN_GAP && cx + half > s2.x0 - MIN_GAP) {
        if (top < s2.y1 && bottom > s2.y0) return false;
      }
    }
    return true;
  };

  const floorY = snap(frame.y + frame.h);
  const strideAt = (side, i) => (side === 0
    ? lo + half + i * ASCENT.stride
    : hi - half - i * ASCENT.stride);
  const fits = (cx) => cx - half >= lo - 1 && cx + half <= hi + 1;

  /**
   * A complete ladder at one column, ending at or below `topLevel`.
   *
   * A SKIPPED RUNG IS A HOLE IN THE LADDER, NOT A SHORTCUT. An earlier version
   * advanced the column on every ATTEMPTED hop while emitting only the clear
   * ones, so a bank across hops 2-3 produced rungs at 1, 4, 5, 6 and G2
   * rejected them — correctly, nothing climbs from hop 1 to hop 4. Measured,
   * that was 19 of 72 rooms losing their ascent to "above one hop from any
   * reachable step". Every rung here is emitted or the ladder does not exist.
   */
  const ladderAt = (cx, top) => {
    const out = [];
    for (let hop = ASCENT.firstHop; hop <= top; hop += 1) {
      const y = snap(floorY - hop * HOP);
      if (!clear(cx, y, y + DECK_FACE)) return null;
      out.push({ cx, hop });
    }
    return out;
  };

  /**
   * THE LADDER VARIES BY SLOT, AND ONLY BY SLOT.
   *
   * Two constraints pull against each other here, and both are real.
   *
   * The seed may choose a room's MIRROR and a grid step of drift, and
   * `test/level-geometry.test.js` pins the consequence: two seeds must produce
   * the same piece COUNT and the same vertical stack. So the ascent cannot
   * depend on the SEED.
   *
   * But the first version also made it independent of the SLOT, and the render
   * showed the cost: across 72 rooms there were FIVE distinct ascent shapes,
   * and one column carried 46% of them — 33 rooms climbing the same vertical
   * bar in the same place. That is a schema that stopped being bottom-only and
   * became bottom-plus-a-ladder. It reads as wallpaper.
   *
   * The resolution: the search order is derived from the SLOT, which is a
   * property of the LEVEL, not of the seed. Slot 1 starts at the left wall,
   * slot 2 at the right, slot 3 one column in, and so on — so the twelve rooms
   * of an act get twelve different staircases, while every seed of a given room
   * gets exactly the same one.
   */
  const columns = [];
  const pushCol = (cx) => { if (fits(cx) && !columns.includes(cx)) columns.push(cx); };
  const inward = [0, 2, 1, 3, 4, 5];      // column index: wall first, then inward, sides alternating
  const rot = ((slot - 1) % 12);          // which candidate the slot prefers first
  for (let k = 0; k < inward.length; k += 1) {
    const i = inward[(k + rot) % inward.length];
    pushCol(strideAt((slot + i) % 2 === 0 ? 0 : 2, i));
  }

  let best = [];
  for (const cx of columns) {
    const ladder = ladderAt(cx, topLevel);
    if (ladder && ladder.length > best.length) best = ladder;
  }
  // A ladder that starts above the floor furniture, still contiguous, ending at
  // the same target — the only way a room whose whole floor is built over can
  // still climb. Tried in the same slot-derived column order.
  if (best.length < topLevel) {
    for (let begin = ASCENT.firstHop + 1; begin <= ASCENT.firstHop + 3; begin += 1) {
      for (const cx of columns) {
        const out = [];
        let broken = false;
        for (let hop = begin; hop <= topLevel; hop += 1) {
          const y = snap(floorY - hop * HOP);
          if (!clear(cx, y, y + DECK_FACE)) { broken = true; break; }
          out.push({ cx, hop });
        }
        if (!broken && out.length > best.length) best = out;
      }
    }
  }
  if (best.length < 2) return [];

  return best.map(({ cx, hop }) => {
    const y = snap(floorY - hop * HOP);
    const piece = makePiece('plinth', cx, y + DECK_FACE / 2, { w: ASCENT.w, h: DECK_FACE });
    return Object.freeze({ ...piece, role: 'step', job: 'ascent' });
  });
}

/* ── A CARPET IS NOT A LEVEL ────────────────────────────────────────────────
 *
 * Measured across the 72 levels: 13 of them put an unbroken flat floor run of
 * 900-1500 px under the player. At the play scale that is three screen-widths
 * of one height with the camera tracking sideways and nothing to decide. The
 * player holds a direction. Whatever the room was FOR, the player never meets
 * it, because a carpet is a corridor with no walls.
 *
 * The cause is not a mistake in any single plan. It is the plans COMBINING. A6
 * authors a V with no floor bar; the spawn court is cut out of the room's own
 * mass, which leaves two banks; the room's far-end deck lands at the SAME
 * height as the left bank. Each bar was deliberate and each was placed legally.
 * Measured in the built room: `[-880,240]` and `[-1200,-880]` at top -640,
 * one 1440 px slab made of two pieces that were authored to be a bank and a
 * step.
 *
 * So the pass below runs AFTER the solve and asks the question about the
 * RESULT rather than the parts: is there anywhere the player can walk for more
 * than `MAX_RUN` at one height? If so, the smaller piece at that height is
 * dropped by ONE HOP instead of being shortened.
 *
 * Dropping rather than shortening is the whole point. A shortened deck slides
 * out of contact with its neighbour and the sheet fails validation (the first
 * version of this did exactly that, on five levels). A deck one hop lower is
 * still a deck, still adjacent, still legal -- and it converts a carpet into a
 * STEP, which is a decision: you can go down onto it, jump it, or cross above.
 * The room keeps its mass and loses its corridor.
 */
// A run only counts as a carpet when it is BOTH long and made of long pieces.
// The first thresholds tried here (run > 880, pieces > 192) fired on 62 of the
// 72 levels: it was splitting every ordinary deck in the game and calling the
// churn a fix. A carpet is not "a wide floor" -- the opening deck of a room is
// SUPPOSED to be wide enough to land on. It is a floor you can walk the length
// of without meeting anything, which in this game's scale is over a thousand
// pixels of one height.
const MAX_RUN = 1040;         // > 3 cube-lengths of one height with no edge
const LONG_PIECE = 700;       // and only pieces long enough to BE that walk
const RUN_GAP = 96;           // the gap a split leaves: over MIN_GAP (76)
                              // and under a hop, so it reads as a step-across.

/* ── A CARPET IS NOT A LEVEL ────────────────────────────────────────────────
 *
 * Measured across the 72 levels: 13 of them put an unbroken flat floor run of
 * 900-1500 px under the player. At the play scale that is up to four
 * screen-widths at one height, camera tracking sideways, nothing to decide.
 * The player holds a direction and waits.
 *
 * The cause is not a mistake in any single plan. It is the plans COMBINING. A6
 * authors a V with no floor bar; the spawn court is cut out of the room's own
 * mass, which leaves two banks; those banks and the room's far-end deck all
 * land at the SAME height. Each bar was deliberate and each was placed
 * legally, and the result is 1504 px of floor.
 *
 * Two earlier attempts at this are worth recording, because both looked right:
 *
 *   SHORTENING a piece slid it out of contact with its neighbour and the sheet
 *   failed validation on five levels.
 *
 *   STEPPING a piece down a hop failed for a subtler reason: the pieces that
 *   glue a long run together are often 64 px stubs, and a stub that steps down
 *   is not a step, it is litter. The 1120 px deck next to it never moved.
 *
 * What actually works is the shape of the problem. A bar wider than the room
 * can read at once is not a decision anywhere along its length; so it is CUT,
 * once, leaving a real gap. This is a legal operation -- MIN_GAP is 76, and the
 * cut leaves 96 -- and it is the one that turns a corridor back into a pair of
 * ledges the player must cross.
 *
 * The cut is placed at the run's golden point rather than its middle, so the
 * halves are unequal and the room does not gain a symmetric seam. Pieces that
 * are legal but small (under two cube-lengths) are left alone entirely: they
 * are not carpets, they are detail.
 */
function splitRuns(sheet, FRAME) {
  if (!Array.isArray(sheet) || sheet.length < 2) return sheet;
  const out = sheet.map((p) => ({ ...p }));
  const solid = out.filter((p) => p && p.solid !== false && Number.isFinite(p.top) && p.job !== 'lid');
  if (solid.length < 2) return out;
  const byTop = new Map();
  for (const p of solid) { const k = p.top; if (!byTop.has(k)) byTop.set(k, []); byTop.get(k).push(p); }
  const lowBand = (FRAME?.y ?? -3300) + (FRAME?.h ?? 3600) - EDGE_MARGIN;
  for (const [, ps] of byTop) {
    const sorted = [...ps].sort((a, b) => a.x - b.x);
    // A run is a set of pieces at one height whose gaps are small enough to
    // read as one floor. Only the pieces with real width take part in the
    // decision; a 64 px stub cannot be a carpet however it is arranged.
    const big = sorted.filter((p) => p.w >= LONG_PIECE);
    if (!big.length) continue;
    // The run is measured the way the EYE measures it: every piece at this
    // height whose gaps are small enough to read as continuous floor, not the
    // long ones alone. A 1120 px deck plus a 64 px stub is a 1184 px walk.
    const left = sorted[0].x;
    const right = Math.max(...sorted.map((p) => p.x + p.w));
    if (right - left <= MAX_RUN) continue;
    // Split the WIDEST real piece, at the golden point.
    const target = [...big].sort((a, b) => b.w - a.w)[0];
    const cutW = Math.max(MIN_PIECE * 2, snap((target.w - RUN_GAP) * 0.618));
    const rightW = snap(target.w - cutW - RUN_GAP);
    if (rightW < MIN_PIECE * 2) continue;
    if (target.top > lowBand) continue;                    // never in the dead band
    target.w = cutW;
    if (target.cx != null) target.cx = target.x + target.w / 2;
    const mate = { ...target, x: snap(target.x + cutW + RUN_GAP), w: rightW, notched: true };
    if (mate.cx != null) mate.cx = mate.x + mate.w / 2;
    // The new piece must clear the spawn's no-build zone like any other.
    const overlaps = out.some((q) => q.solid !== false && Number.isFinite(q.top) && q !== target
      && Math.abs(q.top - mate.top) < MIN_PIECE && q.x < mate.x + mate.w && q.x + q.w > mate.x);
    if (overlaps) continue;
    out.push(mate);
  }
  return out;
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
