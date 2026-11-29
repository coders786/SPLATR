/**
 * LEVEL VOICE — does this room say anything?
 *
 * The silhouette instrument (`silhouette.js`) answers "are these two rooms the
 * same picture?". It is a good instrument and it caught a real problem, but it
 * cannot answer the question a player actually asks, which is:
 *
 *     what is this room ABOUT?
 *
 * A room can be perfectly unlike every other room and still be meaningless — a
 * random pile of furniture is maximally distinct and says nothing. So there is a
 * second gate, and it measures the four things the research says a room must do
 * (see `docs/chunk-10-levels-that-mean-something.md` §2.5):
 *
 *   R2 — a WEENIE: one mass that dominates the frame and can be named.
 *   R3 — a FOCAL point: the mass sits where the player is looking, not in a wing.
 *   R4 — ASYMMETRY: a room that is its own mirror defeats dead reckoning.
 *   R6 — a REST: within an act, some room must be measurably quieter than the
 *        others, or the loud ones stop being loud.
 *
 * Plus the one the user's complaint is really about:
 *
 *   R10 — an IDEA. A room that cannot be described in a phrase has no idea, and
 *         a player walking into it feels exactly that: nothing.
 *
 * Everything here is pure arithmetic over `pieces` + `frame`. No canvas, no DOM,
 * no scene knowledge. It is a design instrument, not a renderer.
 */
import { silhouette } from './silhouette.js';

/**
 * The window the player is actually shown at spawn.
 *
 * MEASURED, not assumed. The old value (`floorY 172, height 780`) came from the
 * camera's *nominal* framing and put the top of the window at -608 world px. A
 * real 960x540 run reports `view = {y: -379.6, h: 780}` at spawn — the window is
 * 228 px LOWER than the instrument believed. For a chunk that was measuring
 * "how much of the room can the player see", 228 px of imaginary sky is not a
 * detail: it made rooms that fill their real frame look empty, and it pushed the
 * redraws toward putting furniture into a part of the screen that does not exist.
 *
 * `floorY: 400` = the bottom of the measured window (player spawns at y 275 with
 * the camera looking slightly down at the ground).
 */
export const SPAWN_LENS = Object.freeze({ halfWidth: 693, height: 780, floorY: 400 });

/** A room is a room: this much of the frame must be solid. */
export const OCCUPANCY_MIN = 0.08;

/**
 * A room is its own mirror when it scores this high against a mirrored copy of
 * itself. 0.86 rather than 0.94 because a perfectly symmetric room with one
 * asymmetric detail is still a symmetric room to the eye.
 */
export const SELF_MIRROR_MAX = 0.86;

/** The middle third of the frame must hold at least this share of the room's ink. */
export const FOCAL_MIN = 0.35;

/** The weenie must be at least this share of the frame's ink. */
export const WEENIE_MIN = 0.16;

/** An act must contain a room at most this busy relative to its mean. */
export const REST_MAX = 0.75;

/**
 * A MODEL — how many kinds of thing a room asks you to do.
 *
 * This is the signal that finds "flat" rooms, and it is the one the user's
 * complaint points at most directly. A room whose every surface is a raised
 * terrace at the same height is one model used six times: there is nothing to
 * learn, nothing to re-read, and nothing to be surprised by. A room with a
 * terrace, a shelf you can walk under, a wall and a ceiling has four, and the
 * player has four things to notice.
 *
 * `VERTICAL_GAP` is what separates a shelf from a step: 76 px is the minimum gap
 * the validator will leave between solids, so anything with more air than that
 * beneath it is a room you move THROUGH rather than ON.
 */
export const MIN_MODELS = 3;
const VERTICAL_GAP = 78;
const LEVEL_BAND = 96;

export function models(pieces) {
  const solid = pieces.filter((p) => p.solid !== false);
  let terrace = 0, shelf = 0, wall = 0, ceiling = 0, ground = 0;
  for (const p of solid) {
    const reachesGround = p.y + p.h >= -60;
    const portrait = p.h > p.w * 1.4;
    const overhead = Math.abs(p.y + p.h) <= VERTICAL_GAP && !reachesGround;
    if (portrait) wall += 1;
    else if (reachesGround && p.h > 200) terrace += 1;
    else if (reachesGround) ground += 1;
    else if (overhead) ceiling += 1;
    else shelf += 1;
  }
  const set = [];
  if (terrace) set.push('terrace');
  if (ground) set.push('ledge');
  if (shelf) set.push('shelf');
  if (wall) set.push('wall');
  if (ceiling) set.push('ceiling');
  const levels = new Set(solid.map((p) => Math.round(p.y / LEVEL_BAND)));
  return Object.freeze({ kinds: Object.freeze(set), count: set.length, levels: levels.size });
}

/**
 * THE ROOM'S IDEA, authored. Twelve beats and their one-line intents.
 *
 * This is the half of level design that cannot be measured into existence: a
 * designer has to decide what a room is for. The table is exported so the test
 * can prove every slot has one, that they are distinct, and that the *code's*
 * plan for the slot matches the *stated* intent (a room whose picture contradicts
 * its sentence is the failure mode this whole chunk is about).
 */
export const SLOT_IDEA = Object.freeze([
  'a floor, a middle and a sky — nothing else yet',
  'height costs a jump',
  'you can go around it',
  'you fight in a doorway',
  'nothing is happening here on purpose',
  'two ways, and the tall one is safer',
  'the ceiling is the hazard',
  'everything at once, and one way out',
  'you are on a chute and cannot stop',
  'look up',
  'the floor is the puzzle',
  'the rules change',
]);

/** The four-beat curriculum, per the kishōtenketsu research in §2.1. */
export const SLOT_BEAT = Object.freeze([
  'teach', 'develop', 'develop', 'twist',
  'rest', 'develop', 'develop', 'test',
  'twist', 'develop', 'develop', 'throw-away',
]);

/** The label a room's idea must survive: short, concrete, no adjectives. */
export function ideaOf(slot) {
  return SLOT_IDEA[((slot | 0) - 1 + 12) % 12];
}

export function beatOf(slot) {
  return SLOT_BEAT[((slot | 0) - 1 + 12) % 12];
}

const sum = (a) => a.reduce((n, v) => n + v, 0);

/**
 * Mirror a grid left-to-right. The arena is built about x = 0, so this is the
 * reflection the player's eye performs when they ask "am I supposed to go left
 * or right?".
 */
export function mirrorGrid(grid, w, h) {
  const out = new Float32Array(grid.length);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) out[y * w + x] = grid[y * w + (w - 1 - x)];
  }
  return out;
}

/** Share of the grid's ink in each horizontal third. */
export function thirdShares(grid, w, h) {
  const third = Math.max(1, Math.floor(w / 3));
  const ink = [0, 0, 0];
  let total = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const v = grid[y * w + x];
      if (!v) continue;
      total += v;
      ink[Math.min(2, Math.floor(x / third))] += v;
    }
  }
  if (!total) return Object.freeze({ left: 0, middle: 0, right: 0, total: 0 });
  return Object.freeze({
    left: ink[0] / total,
    middle: ink[1] / total,
    right: ink[2] / total,
    total,
  });
}

/**
 * THE WEENIE — the one piece that is the room.
 *
 * It is not the biggest piece by area (a floor is big and means nothing); it is
 * the piece with the largest *visible* area in the spawn window that is not the
 * ground band. A deck at the horizon is a horizon; a deck at the room's centre is
 * an object. The score is `visible area × centre-ness`, so a huge mass in a wing
 * loses to a moderate mass where the player is looking.
 */
export function weenie(pieces, lens = SPAWN_LENS) {
  const left = -lens.halfWidth;
  const right = lens.halfWidth;
  const top = lens.floorY - lens.height;
  let best = null;
  for (const p of pieces) {
    if (p.solid === false) continue;
    const x0 = Math.max(p.x, left);
    const x1 = Math.min(p.x + p.w, right);
    const y0 = Math.max(p.y, top);
    const y1 = Math.min(p.y + p.h, lens.floorY);
    if (x1 <= x0 || y1 <= y0) continue;
    const vis = (x1 - x0) * (y1 - y0);
    if (!vis) continue;
    const cx = (p.x + p.w / 2) / lens.halfWidth;          // -1..1
    const centred = Math.max(0, 1 - Math.abs(cx));        // 1 at centre, 0 at edge
    const score = vis * (0.35 + 0.65 * centred);
    if (!best || score > best.score) best = { piece: p, score, visible: vis, centred };
  }
  return best;
}

/**
 * Read one room. Returns every signal the gate needs, all normalised to 0..1
 * or a count, so a report is readable in a terminal and testable in a suite.
 */
export function readRoom(pieces, frame, slot = 1, lens = SPAWN_LENS) {
  const grid = silhouette(pieces, lens);
  const occupancy = sum(grid) / grid.length;
  const thirds = thirdShares(grid, 64, 36);
  const mirrored = mirrorGrid(grid, 64, 36);
  // Similarity against one's own mirror needs the same soft-Dice the silhouette
  // instrument uses, so the two numbers are comparable.
  let inter = 0;
  for (let i = 0; i < grid.length; i += 1) inter += Math.min(grid[i], mirrored[i]);
  const total = sum(grid);
  const selfMirror = total ? (2 * inter) / (2 * total) : 0;
  const king = weenie(pieces, lens);
  const weenieShare = king && total ? (king.visible / (sum(grid) || 1)) : 0;
  // The silhouette grid is area-weighted per cell, so compare the weenie's
  // visible area to the room's total piece area rather than to cell sums.
  const roomArea = pieces.filter((p) => p.solid !== false)
    .reduce((n, p) => n + p.w * p.h, 0) || 1;
  const weenieArea = king ? Math.min(1, king.visible / roomArea) : 0;
  const asymmetry = 1 - selfMirror;
  const centredEnough = thirds.middle >= FOCAL_MIN;
  const shape = models(pieces);
  return Object.freeze({
    slot,
    idea: ideaOf(slot),
    beat: beatOf(slot),
    grid,
    occupancy,
    thirds,
    selfMirror,
    asymmetry,
    weenie: king ? Object.freeze({
      tag: king.piece.tag,
      job: king.piece.job,
      x: king.piece.x,
      y: king.piece.y,
      w: king.piece.w,
      h: king.piece.h,
      cx: king.piece.x + king.piece.w / 2,
      share: weenieArea,
      centred: king.centred,
    }) : null,
    weenieShare: weenieArea,
    // The three verdicts, as booleans, so a failure names itself.
    models: shape,
    readable: occupancy >= OCCUPANCY_MIN,
    focal: centredEnough,
    asymmetric: selfMirror <= SELF_MIRROR_MAX,
    hasWeenie: weenieArea >= WEENIE_MIN && (king?.centred ?? 0) >= 0.2,
    varied: shape.count >= MIN_MODELS,
  });
}

/**
 * Read a whole sheet of rooms at once and return the act-level verdicts.
 *
 * `rest` is an act property, not a room property: it asks whether *some* room is
 * quieter than the rest. An act where every room is equally busy has no rhythm,
 * and the research is unambiguous that a peak with no valley beside it is not
 * experienced as a peak (`thegaming.space`, §2.3).
 */
export function readSheet(rooms) {
  const readings = rooms.map((r, i) => readRoom(r.pieces, r.frame || {}, r.slot ?? i + 1));
  const occ = readings.map((r) => r.occupancy);
  const mean = occ.length ? sum(occ) / occ.length : 0;
  const quietest = occ.length ? Math.min(...occ) : 0;
  const loudest = occ.length ? Math.max(...occ) : 0;
  const rest = mean > 0 ? quietest / mean <= REST_MAX : false;
  const ideas = readings.map((r) => r.idea);
  return Object.freeze({
    readings: Object.freeze(readings),
    mean,
    quietest,
    loudest,
    rest,
    distinctIdeas: new Set(ideas).size,
    failures: Object.freeze(readings.flatMap((r) => {
      const out = [];
      if (!r.readable) out.push(`slot ${r.slot}: fills ${(r.occupancy * 100).toFixed(1)}% (needs ${(OCCUPANCY_MIN * 100).toFixed(0)}%)`);
      if (!r.focal) out.push(`slot ${r.slot}: middle third holds ${(r.thirds.middle * 100).toFixed(0)}% (needs ${(FOCAL_MIN * 100).toFixed(0)}%)`);
      if (!r.asymmetric) out.push(`slot ${r.slot}: self-mirror ${r.selfMirror.toFixed(3)} (max ${SELF_MIRROR_MAX})`);
      if (!r.hasWeenie) out.push(`slot ${r.slot}: no weenie (${(r.weenieShare * 100).toFixed(0)}%, tag ${r.weenie?.tag ?? 'none'})`);
      if (!r.varied) out.push(`slot ${r.slot}: only ${r.models.count} model(s) — [${r.models.kinds.join(',')}]`);
      return out;
    })),
  });
}

/** A compact one-line verdict, for the evidence scripts and for review. */
export function voiceLine(reading) {
  const marks = [
    reading.readable ? 'FILL' : 'fill',
    reading.focal ? 'FOCUS' : 'focus',
    reading.asymmetric ? 'ASYM' : 'asym',
    reading.hasWeenie ? 'WEENIE' : 'weenie',
    reading.varied ? 'VARIED' : 'varied',
  ];
  return `slot ${String(reading.slot).padStart(2)} [${marks.join(' ')}] `
    + `occ ${(reading.occupancy * 100).toFixed(1)}% `
    + `mid ${(reading.thirds.middle * 100).toFixed(0)}% `
    + `mirror ${reading.selfMirror.toFixed(2)} `
    + `weenie ${reading.weenie?.tag ?? '-'}@${Math.round(reading.weenie?.cx ?? 0)} `
    + `"${reading.idea}"`;
}
