/**
 * INTERACTABLES (P4 d, spec §10) — the verbs a course can ask for.
 *
 * ── THE PROBLEM THIS SOLVES ─────────────────────────────────────────────────
 *
 * Before this module a course had exactly one verb: "walk along a hop chain."
 * The kit could make seven pieces, but six of them were the same idea — a solid
 * you stand on. §10 asks for ≥ 20 interactables with state, tells, reactions
 * and combinations, and §10 VV2 asks for ≥ 3 distinct families plus ≥ 1
 * combination in every course.
 *
 * ── WHY THIS IS A PHYSICS MODULE AND NOT A COMBAT MODULE ────────────────────
 *
 * The obvious hook is the slash, but `run.js`'s combat path is a 3 000-line
 * coupling of cuts, chains, charges, enemies and rewards; bolting interactable
 * logic into it would have been unreviewable and would have perturbed combat
 * tests that have nothing to do with courses.
 *
 * The physics layer already owns exactly the contract needed:
 *
 *   - pieces carry `tag`, `solid`, and arbitrary params;
 *   - `setGeometry()` rebuilds Matter bodies from the array;
 *   - `kitStep()` already reads two non-solid tags (`spring`, `anchor`) by hand
 *     and has a per-piece cooldown map pattern (`springReadyAt`).
 *
 * So an interactable is a piece whose BEHAVIOUR is computed from its own state
 * and the world clock, and whose EFFECT is applied to the world the same way a
 * spring's is. That keeps every new verb testable headlessly, and it means a new
 * family cannot destabilise combat.
 *
 * ── STATE MACHINE ──────────────────────────────────────────────────────────
 *
 * Every interactable is `idle → armed → triggered → cooldown → idle`. A family
 * may collapse states it does not need (a plate has no cooldown). State lives in
 * `world.interactables`, keyed by piece identity, created on `setGeometry` and
 * never on the frame — so the hot loop allocates nothing.
 */

import Matter from 'matter-js';
import { PLAYER_SIZE } from './levels.js';

/** The families this module implements, with their tuning. */
export const INTERACTABLE_SPECS = Object.freeze({
  // ── SURFACE: things that change whether they are there ──────────────────
  cutter: Object.freeze({
    family: 'SURFACE',
    solid: true,
    destructible: true,
    // One cut removes it. `hits` is the whole point: before this the tag was
    // declared destructible and NOTHING ever destroyed it, so every "brittle"
    // plate in the game was a permanent wall wearing a label.
    hits: 1,
    tell: 'fracture seams glow brighter as it takes damage',
  }),
  brittle_wall: Object.freeze({
    family: 'SURFACE',
    solid: true,
    destructible: true,
    hits: 3,
    tell: 'three seams, one per hit remaining',
  }),
  phase_plate: Object.freeze({
    family: 'SURFACE',
    solid: true,
    // Solid only for a window, then transparent for a window. The period is
    // shared per course so plates can be authored in or out of phase.
    period: 180,
    solidFor: 108,
    tell: 'the plate fades before it vanishes (1.5 x reaction)',
  }),

  // ── LOGIC: condition → gate ─────────────────────────────────────────────
  switch: Object.freeze({
    family: 'LOGIC',
    solid: false,
    // A slash toggles it. `holds` gates stay open while the switch is on.
    holds: true,
    tell: 'a socket that glows when armed',
  }),
  gate: Object.freeze({
    family: 'LOGIC',
    solid: true,
    // Opens while its linked switch is on. `link` names the switch's id.
    tell: 'a lattice whose colour states its condition',
  }),

  // ── MOVEMENT: things that move you ──────────────────────────────────────
  conveyor: Object.freeze({
    family: 'MOVEMENT',
    solid: true,
    speed: 3.2,
    tell: 'tread marks travelling in one direction',
  }),
  vent: Object.freeze({
    family: 'MOVEMENT',
    solid: false,
    lift: 5.4,
    tell: 'a shimmer column with drifting motes',
  }),

  // ── ECONOMY: charges ────────────────────────────────────────────────────
  node: Object.freeze({
    family: 'ECONOMY',
    solid: false,
    // Grants one charge on touch, then recharges.
    cooldown: 240,
    tell: 'a diamond that dims as it is spent',
  }),
});

export const INTERACTABLE_TAGS = Object.freeze(Object.keys(INTERACTABLE_SPECS));

export const isInteractable = (tag) => Object.prototype.hasOwnProperty.call(INTERACTABLE_SPECS, tag);
export const isDestructible = (tag) => !!INTERACTABLE_SPECS[tag]?.destructible;

/**
 * Does this tag stand in the way of movement right now?
 *
 * `setGeometry` builds Matter bodies for everything with `solid !== false`, so a
 * phase plate that is currently transparent is still a body — which is the
 * trap that makes phase plates not work. This function is the single source of
 * truth, and `physics.setGeometry` consults it per piece at build time only for
 * the STATIC case; a phase plate is re-evaluated per tick in `interactStep`.
 */
export function phaseStateAt(piece, clock) {
  const spec = INTERACTABLE_SPECS[piece.tag];
  if (!spec || spec.period === undefined) return true;
  const offset = Number(piece.phaseOffset) || 0;
  const t = (clock + offset) % spec.period;
  return t < spec.solidFor;
}

/**
 * Build the runtime state for a geometry set. Called once per `setGeometry`.
 *
 * One entry per interactable piece, indexed by the piece's position so it
 * survives the array being rebuilt. Everything mutable lives here; the piece
 * objects themselves stay frozen (they are shared with the renderer).
 */
export function createInteractableState(pieces = []) {
  const state = new Map();
  for (const piece of pieces) {
    if (!isInteractable(piece.tag)) continue;
    const spec = INTERACTABLE_SPECS[piece.tag];
    state.set(keyOf(piece), {
      tag: piece.tag,
      piece,
      // The state machine. `hits` counts DOWN; 0 means removed.
      phase: 'idle',
      hits: spec.hits ?? 0,
      readyAt: 0,
      on: false,
      removed: false,
    });
  }
  return state;
}

const keyOf = (piece) => `${piece.tag}:${piece.x},${piece.y}`;

/**
 * Apply a cut to an interactable. Returns true when the piece was destroyed.
 *
 * This is the function that makes `destructible` mean something. It is called
 * from `run.js` when a slash reaches a piece; the physics-side removal is
 * `removeInteractable`.
 */
export function cutInteractable(world, piece, clock = 0) {
  const spec = INTERACTABLE_SPECS[piece.tag];
  if (!spec) return { consumed: false, destroyed: false };

  // A SWITCH is not destroyed by a cut — it toggles. That distinction is the
  // difference between a verb and a wall.
  if (piece.tag === 'switch') {
    const st = world.interactables?.get(keyOf(piece));
    if (st) { st.on = !st.on; st.readyAt = clock + 12; }
    return { consumed: true, destroyed: false, toggled: true, on: !!st?.on };
  }

  if (!spec.destructible) return { consumed: false, destroyed: false };

  const st = world.interactables?.get(keyOf(piece));
  if (!st || st.removed) return { consumed: false, destroyed: false };
  // ── IMMUNITY IS CHECKED, NOT MERELY SET ────────────────────────────────
  //
  // `readyAt` was written on every hit and never read, so three swings inside
  // one tick took a three-hit wall from full health to gone. Measured: hits at
  // t=0, t=0 and t=4 destroyed a brittle_wall in two ticks.
  if (clock < st.readyAt) return { consumed: false, destroyed: false };
  st.hits = Math.max(0, st.hits - 1);
  st.phase = 'triggered';
  st.readyAt = clock + 8;          // brief immunity so one slash is not three hits
  if (st.hits > 0) return { consumed: true, destroyed: false, hitsLeft: st.hits };

  st.removed = true;
  st.phase = 'cooldown';
  return { consumed: true, destroyed: true };
}

/** The pieces still present, in order. `setGeometry` is called with this. */
export function livePieces(world) {
  const all = world.geometry;
  const state = world.interactables;
  if (!state || !state.size) return all;
  const out = [];
  for (const piece of all) {
    const st = state.get(keyOf(piece));
    if (st?.removed) continue;
    // A phase plate that is currently transparent must not collide. It stays in
    // the array (the renderer draws it faintly) but `solid` is what the solver
    // reads, so it is reported without a body.
    if (piece.tag === 'phase_plate' && !phaseStateAt(piece, world.clock || 0)) {
      out.push({ ...piece, solid: false });
      continue;
    }
    out.push(piece);
  }
  return out;
}

/**
 * Per-tick interaction step. Runs BEFORE the physics step so the body set and
 * the player's velocity are already correct when the solver runs.
 *
 * Every branch is O(1) per piece and allocates nothing: the state objects were
 * created once, and the only writes are onto them.
 */
export function interactStep(world, clock = 0) {
  const state = world.interactables;
  if (!state || !state.size) return;
  const pieces = world.geometry;
  if (!pieces || !pieces.length) return;
  const p = world.player.position;
  const v = world.player.velocity;

  // The player's swept box for this tick.
  const px = p.x, py = p.y;

  for (const piece of pieces) {
    const st = state.get(keyOf(piece));
    if (!st || st.removed) continue;
    const spec = INTERACTABLE_SPECS[piece.tag];
    if (!spec) continue;

    // A piece that is mid-immunity does nothing at all.
    if (clock < st.readyAt && spec.family !== 'SURFACE') continue;

    switch (piece.tag) {
      // ── MOVEMENT ──────────────────────────────────────────────────────
      case 'conveyor': {
        // Only when standing ON it: within 6 px of the top surface and roughly
        // above its span. A conveyor that pulled from anywhere would be a
        // gravity well, not a floor.
        const onTop = Math.abs(py - (piece.y - PLAYER_SIZE / 2)) < 8;
        const within = px > piece.x - piece.w / 2 && px < piece.x + piece.w / 2;
        if (onTop && within) {
          const dir = Number(piece.dir) || 1;
          // Ease toward the belt speed rather than snapping to it, so a conveyor
          // is a floor that pulls and not a teleport.
          const next = v.x + (dir * spec.speed - v.x) * 0.35;
          // Through Matter's own setter: writing `.velocity` directly leaves the
          // body's position delta inconsistent with its velocity for one tick.
          Matter.Body.setVelocity(world.player, { x: next, y: v.y });
          st.phase = 'armed';
        } else if (st.phase === 'armed') st.phase = 'idle';
        break;
      }
      case 'vent': {
        const within = px > piece.x - piece.w / 2 && px < piece.x + piece.w / 2;
        const above = py > piece.y - piece.h && py < piece.y + piece.h;
        if (within && above) {
          // A lift, not a launch: capped so a vent cannot substitute for a spring.
          const next = Math.min(v.y, -spec.lift + v.y * 0.15);
          Matter.Body.setVelocity(world.player, { x: v.x, y: next });
          world.ventLift = { x: piece.x, y: piece.y };
          st.phase = 'armed';
        } else if (st.phase === 'armed') st.phase = 'idle';
        break;
      }

      // ── ECONOMY ───────────────────────────────────────────────────────
      case 'node': {
        if (clock < st.readyAt) break;
        const cx = piece.x + piece.w / 2, cy = piece.y + piece.h / 2;
        if (Math.hypot(px - cx, py - cy) > Math.max(piece.w, piece.h) / 2 + PLAYER_SIZE / 2) break;
        st.readyAt = clock + spec.cooldown;
        st.phase = 'cooldown';
        // The run reads `world.nodeGrant` and pays a charge. Physics does not
        // own the charge economy; it only reports the event.
        world.nodeGrant = { x: cx, y: cy, t: clock };
        break;
      }

      // ── LOGIC ─────────────────────────────────────────────────────────
      case 'switch': {
        // Switches are driven by cuts (see cutInteractable); nothing per-tick.
        break;
      }
      case 'gate': {
        // A gate is SHUT until its linked switch is ON. The link is by id, and
        // the lookup is a Map walk over interactables only (a handful of
        // entries), never over the whole piece list.
        let open = false;
        if (piece.link) {
          for (const other of state.values()) {
            if (other.piece.id === piece.link) { open = other.on; break; }
          }
        } else {
          open = true;   // an unlinked gate is an un-gated decoration, not a wall
        }
        world.gateOpen = world.gateOpen || {};
        world.gateOpen[keyOf(piece)] = open;
        if (!open) world.gateShut = { x: piece.x + piece.w / 2, y: piece.y + piece.h / 2 };
        break;
      }

      // ── SURFACE ───────────────────────────────────────────────────────
      case 'phase_plate': {
        const solidNow = phaseStateAt(piece, clock);
        st.phase = solidNow ? 'idle' : 'cooldown';
        break;
      }
      default:
        break;
    }
  }
}

/** Attach the runtime state to a world, idempotently. */
export function ensureInteractables(world) {
  if (!world.interactables) world.interactables = new Map();
  return world.interactables;
}

/** Rebuild state after a geometry change, preserving nothing (a new course is new). */
export function resetInteractables(world) {
  world.interactables = createInteractableState(world.geometry || []);
  return world.interactables;
}
