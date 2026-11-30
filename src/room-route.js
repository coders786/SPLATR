/**
 * ── ROOM TO ROOM: THE ROUTE ────────────────────────────────────────────────
 *
 * Chunk 18 §5 asks for spatial continuation: clear a room, then TRAVEL to the
 * next one. The player should launch through an exit and arrive on the matching
 * side of the next room, with no menu and no fade.
 *
 * §5.3 is honest about the limit and this file does not pretend otherwise:
 * geometry does not persist between levels, so the two rooms are separate
 * sheets. What is continuous is the MOTION and the DIRECTION — you leave to the
 * right, so you come in on the left. That is the cheap honest version, and it
 * is what a player actually perceives as travel.
 *
 * ── THE THREE THINGS THIS FILE OWNS ─────────────────────────────────────
 *
 *   EXIT      which side of this room you leave by, and what opens it.
 *   ENTRY     which side of the next room you arrive on. ALWAYS the opposite
 *             of the exit you just used, because that is what makes the
 *             transition read as one journey instead of a cut.
 *   ROUTE     the answer to "where does this room go next", including the
 *             boss rooms' return to the act's junction.
 *
 * ── WHY THE SIDES ALTERNATE THE WAY THEY DO ─────────────────────────────
 *
 * A run that always exits right travels in a straight line and stops feeling
 * like a route; a run that picks a random side each room feels arbitrary. The
 * plan's own answer is that room 12 returns to the act's junction — the room
 * you learned the act in — so an act is a LOOP, not a corridor. This file
 * derives the sides from the slot so the loop is a property of the sheet:
 *
 *   slots 1-4   east, east, west, east    you are learning the district
 *   slots 5-8   west, east, west, east    you are crossing it
 *   slots 9-11  east, west, east          you are going deep
 *   slot 12     the boss, and its exit is the return
 *
 * Every one of those is a SIDE. Nothing here reads a clock or a seed.
 */

import { LEVELS_PER_SCENE, levelLocal } from './level-plan.js';

/**
 * The four sides a room can be left by.
 *
 * `north` is a shaft in the ceiling, which the forms already draw (`stack`,
 * `shaft`, `well` all have one) — it is the exit that reads best in a room with
 * a full floor, because it does not require a gap in a wall the mass builder
 * would have to carve.
 *
 * `return` is not a side. It is the boss's exit out of the act, and it is named
 * separately so nothing can mistake it for a direction to travel.
 */
export const EXIT_SIDES = Object.freeze(['west', 'east', 'north']);

/** The side you arrive on when you leave by `side`. */
export const OPPOSITE = Object.freeze({ west: 'east', east: 'west', north: 'south' });

/**
 * WHAT OPENS AN EXIT.
 *
 * The plan asks for an "opening condition" per room. There is exactly one
 * condition in this game that the director can already prove: the field is
 * empty. Everything else (a timer, a key, a switch) would be a new mechanic and
 * §7 says no new mechanics.
 *
 * The boss's return is the exception and it is not a second condition: a boss
 * room's field is not empty until the boss is down, so `cleared` already means
 * "the warden fell". Naming it `bossFallen` is for the HUD sentence only.
 */
export const EXIT_OPENS = Object.freeze({
  cleared: 'the field is empty',
  bossFallen: 'the boss has fallen',
});

/**
 * THE SIDE EACH SLOT LEAVES BY, indexed by slot (1..12).
 *
 * Read as: level 3 of an act exits WEST, so level 4 is entered from the EAST.
 * The pattern is authored rather than generated because a route is a design,
 * and because a generated one would have to be de-duplicated against itself to
 * stop three norths in a row.
 */
export const SLOT_EXITS = Object.freeze([
  'east',   // 1  -- the teaching room hands you on toward the door you can see
  'east',   // 2
  'west',   // 3  -- the act turns back on itself; the district is a loop
  'east',   // 4  -- the landlord room pushes you out
  'west',   // 5
  'east',   // 6
  'west',   // 7
  'east',   // 8  -- the second landlord
  'east',   // 9
  'west',   // 10
  'north',  // 11 -- up the shaft, which is the deepest room of the act
  null,     // 12 -- the boss does not exit sideways; it RETURNS
]);

/**
 * The exit a room offers, as data.
 *
 * `side`    which side you leave by, or `null` for a boss's return.
 * `opens`   the condition key (`EXIT_OPENS`), so the HUD can say why it is
 *           shut without re-deriving the rule.
 * `kind`    `door` for a wall opening, `shaft` for a ceiling one, `return` for
 *           a boss's way out of the act.
 *
 * A room's exit is a pure function of its level number, because every level is
 * a slot in an act and the sheet already knows the slot. Nothing is stored, so
 * a resumed run rebuilds the same route it left.
 */
export function exitFor(levelNumber) {
  const local = levelLocal(levelNumber);
  const side = SLOT_EXITS[local - 1] ?? 'east';
  const isBoss = local === LEVELS_PER_SCENE;
  if (isBoss) {
    return Object.freeze({
      level: levelNumber,
      local,
      side: null,
      kind: 'return',
      opens: 'bossFallen',
      opensText: EXIT_OPENS.bossFallen,
      // The boss does not go to level 13 — it returns to the act's junction.
      returnsTo: junctionFor(levelNumber),
    });
  }
  return Object.freeze({
    level: levelNumber,
    local,
    side,
    kind: side === 'north' ? 'shaft' : 'door',
    opens: 'cleared',
    opensText: EXIT_OPENS.cleared,
    returnsTo: null,
  });
}

/**
 * THE JUNCTION: the act's own first room, which the boss returns you to.
 *
 * §5.1: "Room 12 of each act is the boss room and its exit returns to a
 * junction, which is the act's hub — the room you learned the act in, now used
 * as a waypoint." That is level `1`, `13`, `25`... — the first local slot of
 * the act the boss belongs to.
 */
export function junctionFor(levelNumber) {
  const local = levelLocal(levelNumber);
  const actStart = levelNumber - (local - 1);
  return actStart;
}

/**
 * WHERE YOU ARRIVE. The one rule the plan states outright (§5.1): "leave right,
 * arrive on the left of the next room."
 *
 * A boss's return arrives at the junction from the side the boss's own act
 * would have exited by — i.e. the junction is entered as if you had walked back
 * into it. `north` has no horizontal opposite, so a shaft exit arrives from the
 * CEILING side (`south`, meaning you drop in from above).
 */
export function entryFor(levelNumber) {
  const exit = exitFor(levelNumber);
  if (exit.kind === 'return') {
    // The return is not a side you travel; you come back into the junction from
    // the direction the act's own first exit points, which reads as closing the
    // loop rather than opening a new one.
    const junctionSide = exitFor(exit.returnsTo).side || 'east';
    return Object.freeze({
      level: exit.returnsTo,
      from: OPPOSITE[junctionSide] ?? 'west',
      via: 'return',
    });
  }
  return Object.freeze({
    level: levelNumber + 1,
    from: OPPOSITE[exit.side] ?? 'west',
    via: exit.kind,
  });
}

/**
 * THE ROUTE, as one object the director can hold.
 *
 * `exit`  the room you are in, and how you leave it
 * `entry` the room you arrive in, and which side you arrive on
 *
 * `continues` is false when the exit is a return, because a return ends the
 * act rather than chaining to the next room in it.
 */
export function routeFor(levelNumber) {
  const exit = exitFor(levelNumber);
  const entry = entryFor(levelNumber);
  return Object.freeze({
    from: levelNumber,
    exit,
    entry,
    continues: exit.kind !== 'return',
    // The level the route actually lands in — the boss's is the junction.
    to: exit.kind === 'return' ? exit.returnsTo : levelNumber + 1,
  });
}

/**
 * The whole route across one act, for the atlas.
 *
 * Returns twelve `{ level, local, exit, entry, to }` rows in play order. The
 * last row's `to` points back at the first, which is the loop.
 */
export function actRoute(levelNumber) {
  const local = levelLocal(levelNumber);
  const actStart = levelNumber - (local - 1);
  const rows = [];
  for (let i = 0; i < LEVELS_PER_SCENE; i += 1) {
    const n = actStart + i;
    const exit = exitFor(n);
    rows.push(Object.freeze({
      level: n,
      local: i + 1,
      side: exit.side,
      kind: exit.kind,
      opens: exit.opens,
      to: exit.kind === 'return' ? exit.returnsTo : n + 1,
    }));
  }
  return Object.freeze(rows);
}

/**
 * ── PLACEMENT: WHERE THE CUBE GOES DOWN ────────────────────────────────────
 *
 * Arriving on the left means the body lands at the left of the room, not in the
 * middle. `spawnFor` gives a point inside the arena's walkable band, inset far
 * enough that a cube cannot clip a wall on its first frame, and pushed toward
 * the side it entered from.
 *
 * The arena is a giant field and the room is a sheet inside it, so the arrival
 * point is a fraction of the arena rather than a piece of the geometry — the
 * furniture is rebuilt per level and the cube must not appear inside it.
 *
 * `inset` is deliberately generous: the walkable band is 0.62 of the arena and
 * a cube is ~46px, so 0.22 in from the edge is far outside any wall the forms
 * draw (the deepest is 0.22 of the frame, and the frame is inset again).
 */
export function spawnFor(side, arena) {
  const { x, y, w, h } = arena;
  // Vertical arrival band: a little above the middle, so an arrival reads as
  // falling into the room rather than standing at its base.
  const cy = y + h * 0.42;
  const inset = 0.22;
  switch (side) {
    case 'east':
      return { x: x + w * (1 - inset), y: cy };
    case 'west':
      return { x: x + w * inset, y: cy };
    case 'south':
      // Dropped in from a ceiling shaft: high, and centred.
      return { x: x + w * 0.5, y: y + h * 0.16 };
    case 'north':
      return { x: x + w * 0.5, y: y + h * 0.84 };
    default:
      return { x: x + w * 0.5, y: cy };
  }
}
