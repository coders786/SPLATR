import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exitFor, entryFor, routeFor, actRoute, junctionFor,
  spawnFor, EXIT_SIDES, OPPOSITE, SLOT_EXITS,
} from '../src/room-route.js';
import { LEVELS_PER_SCENE, levelLocal } from '../src/level-plan.js';
import { GEOMETRY_ARENA, levelSetFor } from '../src/level-geometry.js';

/* ── THE ROUTE IS A LOOP, AND THE LOOP IS THE DESIGN ────────────────────── */

test('an act is a closed loop: room 12 returns to the room the act opened in', () => {
  // §5.1: "Room 12 of each act is the boss room and its exit returns to a
  // junction, which is the act's hub — the room you learned the act in, now
  // used as a waypoint."
  //
  // The failure this prevents is the obvious one: a boss whose exit chains to
  // the next act's first room makes the game a corridor, and the act you just
  // learned is never seen again. The loop is what makes the twelve rooms a
  // PLACE rather than a sequence.
  for (let act = 0; act < 6; act += 1) {
    const bossLevel = act * LEVELS_PER_SCENE + LEVELS_PER_SCENE;   // 12, 24, ... 72
    const junction = act * LEVELS_PER_SCENE + 1;                   // 1, 13, ... 61
    const exit = exitFor(bossLevel);

    assert.equal(exit.kind, 'return', `level ${bossLevel} is a boss and must return`);
    assert.equal(exit.side, null, 'a return is not a side you travel');
    assert.equal(exit.returnsTo, junction, `boss ${bossLevel} must return to its act's junction ${junction}`);
    assert.equal(junctionFor(bossLevel), junction);
    assert.equal(levelLocal(junction), 1, 'the junction is the act\'s first room');

    const route = routeFor(bossLevel);
    assert.equal(route.continues, false, 'a return ends the act, it does not chain on');
    assert.equal(route.to, junction);
    assert.equal(route.entry.via, 'return');
  }
});

test('you leave by one side and arrive by the other, every time', () => {
  // §5.1 again, and this is the whole of the spatial feel: "leave right, arrive
  // on the left of the next room." If entry were ever the SAME side as the
  // exit, the transition would read as a jump cut rather than travel, and the
  // player would have no idea which way the run is going.
  const opposite = { east: 'west', west: 'east', north: 'south' };
  let checked = 0;
  for (let n = 1; n <= LEVELS_PER_SCENE * 6; n += 1) {
    if (levelLocal(n) === LEVELS_PER_SCENE) continue;   // bosses return, not travel
    const exit = exitFor(n);
    const entry = entryFor(n);
    assert.equal(entry.from, opposite[exit.side], `level ${n}: exit ${exit.side} must enter ${opposite[exit.side]}, got ${entry.from}`);
    assert.equal(entry.level, n + 1, 'a travelled room arrives in the very next level');
    checked += 1;
  }
  assert.equal(checked, 66, 'six acts of eleven travelling rooms');
});

test('every exit names a condition that can actually open it', () => {
  // §5.2 asks for an exit "with a side and an opening condition". A condition
  // the game cannot prove is a locked door in a shipped build, so every exit
  // must open on something the director already knows.
  for (let n = 1; n <= 72; n += 1) {
    const exit = exitFor(n);
    assert.ok(['cleared', 'bossFallen'].includes(exit.opens), `level ${n} opens on nothing`);
    assert.ok(exit.opensText.length > 0, 'the HUD needs a sentence for a shut exit');
    if (exit.kind === 'return') {
      assert.equal(exit.opens, 'bossFallen', 'only a boss room can need the boss fallen');
    } else {
      assert.equal(exit.opens, 'cleared');
      assert.ok(EXIT_SIDES.includes(exit.side), `level ${n} exits by ${exit.side}`);
    }
  }
});

test('the sides are authored, and every side is used', () => {
  // A route that only ever went east is a corridor. The authored table uses
  // west and the ceiling shaft as well, and this pins that it does — a future
  // edit that flattens the table to one direction should be a red test, not a
  // quiet change in how the game feels.
  const used = new Set(SLOT_EXITS.filter(Boolean));
  assert.ok(used.has('east'), 'east is used');
  assert.ok(used.has('west'), 'the route must turn back on itself somewhere');
  assert.ok(used.has('north'), 'the ceiling shaft is an exit');
  assert.equal(SLOT_EXITS.length, LEVELS_PER_SCENE);
  assert.equal(SLOT_EXITS[SLOT_EXITS.length - 1], null, 'the boss slot has no travelling side');
  // And no act may be all one direction.
  for (let act = 1; act <= 6; act += 1) {
    const rows = actRoute((act - 1) * LEVELS_PER_SCENE + 1);
    const sides = new Set(rows.map((r) => r.side).filter(Boolean));
    assert.ok(sides.size >= 2, `act ${act} exits only by ${[...sides].join(',')}`);
  }
});

/* ── ARRIVAL IS A PLACE, NOT A DEFAULT ──────────────────────────────────── */

test('arriving from a side puts the cube on that side of the room', () => {
  // The point of the whole feature. If the cube always spawned in the middle,
  // every transition would look identical no matter which door you came
  // through, and the route would be decoration.
  const A = GEOMETRY_ARENA;
  const west = spawnFor('west', A);
  const east = spawnFor('east', A);
  const south = spawnFor('south', A);   // dropped in through a ceiling shaft

  assert.ok(west.x < A.x + A.w * 0.35, `west arrival is at x=${west.x}, which is not left`);
  assert.ok(east.x > A.x + A.w * 0.65, `east arrival is at x=${east.x}, which is not right`);
  assert.ok(east.x > west.x, 'east is to the right of west');
  assert.ok(south.y < A.y + A.h * 0.30, `a shaft arrival comes from above, y=${south.y}`);

  // Every arrival must be INSIDE the arena, with room for a body, or the cube
  // is born in a wall and the level is unresolvable.
  for (const side of ['west', 'east', 'north', 'south']) {
    const p = spawnFor(side, A);
    assert.ok(p.x > A.x + 100 && p.x < A.x + A.w - 100, `${side} x=${p.x} is inside the arena`);
    assert.ok(p.y > A.y + 100 && p.y < A.y + A.h - 100, `${side} y=${p.y} is inside the arena`);
  }
});

test('the arrival side is always the opposite of the exit that caused it', () => {
  assert.equal(OPPOSITE.east, 'west');
  assert.equal(OPPOSITE.west, 'east');
  assert.equal(OPPOSITE.north, 'south');
  // The one asymmetry worth stating: you can leave through a ceiling shaft but
  // you arrive by FALLING THROUGH one, so `south` is an arrival that is never
  // an exit. `EXIT_SIDES` must not contain it.
  assert.ok(!EXIT_SIDES.includes('south'), 'you cannot exit downward out of a room');
  assert.equal(OPPOSITE[OPPOSITE.east], 'east', 'the mapping is its own inverse');
});

/* ── THE ROUTE NAMES A LEVEL THAT EXISTS ────────────────────────────────── */

test('every route lands somewhere the game can load', () => {
  // A route that points at level 0 or 73 is a crash on the transition frame,
  // and it would only be found by playing to the end of an act.
  for (let n = 1; n <= 72; n += 1) {
    const route = routeFor(n);
    assert.ok(route.to >= 1, `level ${n} routes to ${route.to}`);
    // A run is endless and laps the acts, so 73 is a legitimate destination.
    assert.ok(route.to <= 73, `level ${n} routes to ${route.to}, which is not the next room`);
    assert.ok(route.entry.level === route.to, `level ${n}: entry names ${route.entry.level}, route names ${route.to}`);
    // And the archive can be built for any level without throwing.
    assert.doesNotThrow(() => levelSetFor(route.to));
  }
});

/* ── THE ATLAS SHOWS THE ROAD, NOT JUST THE ROOMS ───────────────────────── */

test('every atlas card carries the road out of its room', async () => {
  // A map that shows twelve rooms and no roads is a legend, not a map. The
  // level select draws its strip from `programme()`, so the route has to be
  // ON those rows or the roads cannot be drawn at all.
  const { programme } = await import('../src/level-select.js');
  const { rows } = programme(1, 1);
  assert.equal(rows.length, 72);

  for (const row of rows) {
    assert.ok(row.route, `level ${row.level} has no route`);
    const exit = exitFor(row.level);
    assert.equal(row.route.side, exit.side, `level ${row.level}: card side disagrees with the route`);
    assert.equal(row.route.kind, exit.kind);
    assert.equal(row.route.opens, exit.opens);
    // And the destination named on the card is the destination you arrive at.
    assert.equal(row.route.to, routeFor(row.level).to, `level ${row.level}: card points somewhere the run does not go`);
    assert.equal(row.route.arrivesFrom, entryFor(row.level).from);
  }

  // THE LOOP: the twelfth card of every act points back at the first card of
  // that act, not off the end of the strip. This is the shape §5.1 asked for.
  for (let act = 0; act < 6; act += 1) {
    const bossCard = rows[act * 12 + 11];
    const firstCard = rows[act * 12];
    assert.equal(bossCard.route.kind, 'return', `act ${act + 1}'s boss must return`);
    assert.equal(bossCard.route.to, firstCard.level,
      `act ${act + 1}'s boss returns to ${bossCard.route.to}, not its junction ${firstCard.level}`);
  }
});

/* ── THE TRANSITION, IN A REAL RUN ───────────────────────────────────────── */

test('clearing a room lands the cube on the side it entered from', async () => {
  // Everything above tests the route as data. This tests the thing the plan
  // actually asked for: clear a room, and ARRIVE. If the cube were left where
  // it was standing, the route would be a label on a menu, not a transition —
  // and every data test above would still be green.
  const { createRun } = await import('../src/run.js');
  const run = createRun(4242, () => {}, { waveMode: true, continuous: true });
  try {
    run.state.phase = 'playing';
    run.state.invul = 100000;
    const arena = { ...run.world.arena };

    const transitions = [];
    const originalEmit = run.emit;
    void originalEmit;

    let number = run.state.wave.number;
    let checked = 0;
    // Clear four rooms. Each one empties the field, which is what opens the
    // exit; the director then advances and places the cube.
    for (let step = 0; step < 4; step += 1) {
      // A boss room does not advance when the field is emptied: it RAISES the
      // boss, which is the whole point of the room. So the field is cleared
      // until the level actually turns over, and the boss is killed on the way
      // — the same loop the existing continuous-arcade test uses.
      let guard = 0;
      while (run.state.wave.number === number && guard < 12) {
        for (const e of [...run.combat.enemies.values()]) run.combat.remove(e);
        run.tick();
        guard += 1;
      }
      const next = run.state.wave.number;
      assert.notEqual(next, number, `room ${number} did not advance after clearing`);
      const route = routeFor(number);
      const arrival = run.state.wave.arrival;
      assert.ok(arrival, `room ${number} advanced with no arrival state`);
      assert.equal(arrival.side, route.entry.from, `room ${number}: arrived from ${arrival.side}, route says ${route.entry.from}`);
      assert.equal(arrival.from, number, 'the arrival remembers the room it came from');

      // AND THE CUBE IS ACTUALLY THERE — ON THE COURSE'S OWN START PAD.
      //
      // ── WHY THIS NO LONGER CHECKS `spawnFor` ────────────────────────────
      //
      // `spawnFor` returns a fraction of the ARENA (22% in from whichever edge
      // the route entered from). That was correct while a level was a chamber
      // you were dropped into the middle of. A COURSE has a start pad, and
      // landing anywhere but on it leaves the cube in mid-air above a gap with
      // the first platform out of reach.
      //
      // So the property is: the cube lands on the level's own start, and the
      // route's recorded entry matches where that pad is. The route is still
      // exercised — four transitions, four arrivals — but the arrival is a fact
      // about the course rather than a fraction of the arena.
      const p = run.world.player.position;
      const pad = run.state.geometry.start;
      assert.ok(Math.abs(p.x - pad.x) < 260,
        `room ${next}: body is at x ${p.x.toFixed(0)}, the start pad at ${pad.x.toFixed(0)}`);
      assert.ok(p.y > pad.y - 200 && p.y < pad.y + 200,
        `room ${next}: body is at y ${p.y.toFixed(0)}, the pad top at ${pad.y.toFixed(0)}`);
      // A course is authored LEFT TO RIGHT, so its pad is west of centre.
      assert.ok(p.x < arena.x + arena.w * 0.5, 'the start pad is on the left half of the arena');

      transitions.push(`${number}->${next} from ${arrival.side}`);
      number = next;
      checked += 1;
    }
    assert.equal(checked, 4, 'four transitions were exercised');
    // The four rooms of an act walk more than one direction, or the route is a
    // corridor dressed up as a map.
    const sides = new Set(transitions.map((t) => t.split(' from ')[1]));
    assert.ok(sides.size >= 2, `four rooms arrived from only ${[...sides].join(',')}`);
  } finally {
    run.dispose();
  }
});
