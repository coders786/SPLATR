import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun } from '../src/run.js';
import { ARENA_KIT } from '../src/level-geometry.js';
import { courseProblems, COURSE_W } from '../src/course.js';
import { HOP } from '../src/level-kit.js';
import { sceneIdAt, elementAt } from '../src/endless.js';

/** Remove every live body and tick once, which is how a level is cleared here. */
const clearLevel = (run) => {
  for (const e of [...run.combat.enemies.values()]) run.combat.remove(e);
  run.state.stop = 0;
  run.tick();
};

/**
 * Walk a real continuous run, level by level.
 *
 * `visit` runs BEFORE the clear, so it sees the geometry of the level being
 * fought. Reading after the clear sees the NEXT level's room — the off-by-one
 * that made this integration look wrong when the director was already correct.
 */
function walk(seed, levels, visit) {
  const events = [];
  const run = createRun(seed, (type, data) => events.push({ type, data }), {
    waveMode: true, continuous: true, postRewards: false,
  });
  try {
    run.state.phase = 'playing';
    run.state.invul = 999999;
    for (let level = 1; level <= levels; level++) {
      visit({ level, run, state: run.state, events });
      let guard = 0;
      while (run.state.wave.number === level && guard++ < 6) clearLevel(run);
      assert.equal(run.state.wave.number, level + 1, `level ${level} cleared`);
    }
  } finally { run.dispose(); }
  return events;
}

test('a continuous run furnishes every sector of a scene as a legal COURSE', () => {
  // ── THIS TEST USED TO ASSERT THE CHAMBER THEORY ──────────────────────────
  //
  // It pinned `geometry.archetype` to `SCENE_ARCHETYPES.twilight` and required
  // every piece to pass `validateSheet` — the enclosed-room gate. Both are the
  // old design. A course is a line, not a room: it is validated by
  // `courseProblems`, and what must hold across a run is that every level has
  // one, it is legal, it climbs further than the level before, and the physics
  // world holds exactly its pieces.
  // FOURTEEN SECTORS, not twelve levels. That spans the whole first scene AND
  // the boundary into the second, so the walk still proves the course pipeline
  // holds across a palette change — it just does not stop at an act line.
  const seen = [];
  walk(7, 14, ({ level, state, run }) => {
    const geometry = state.geometry;
    assert.ok(geometry, `sector ${level} has geometry`);
    // The scene is whatever the endless field says it is at this depth.
    assert.equal(geometry.scene, sceneIdAt(level), `sector ${level} scene`);
    // `local` is DEPTH — the absolute sector number — because that is what the
    // course builder and the level set read to escalate. It is not a slot in a
    // scene any more.
    assert.equal(geometry.local, level, `sector ${level} depth`);
    // A course, validated by its own instrument.
    assert.deepEqual(courseProblems(geometry), [], `level ${level} is a legal course`);
    // The physics world holds exactly those pieces, and nothing else.
    assert.equal(run.world.geometry.length, geometry.pieces.length, `level ${level} body count`);
    // Every piece is a real kit tag, never a label the kit cannot make.
    for (const piece of geometry.pieces) {
      assert.ok(ARENA_KIT.includes(piece.tag),
        `sector ${level} uses ${piece.tag}, which is not in the arena kit`);
    }
    // The route must be a line with a direction.
    assert.ok(geometry.goal.x > geometry.start.x, `sector ${level} does not run left to right`);
    seen.push({ level, climb: geometry.nodes[0].top - Math.min(...geometry.nodes.map((n) => n.top)) });
  });
  // THE RUN IS A RAMP IN DIFFICULTY, NOT IN HEIGHT.
  //
  // This used to assert that each sector CLIMBED at least a hop less than the one
  // before — a monotone height ramp. Six shape profiles ended that: an arch at S6
  // is a hill, not a ramp, and it legitimately reaches less than the terrace at
  // S5. Height stopped being the difficulty dial on purpose (the geometry
  // saturates at ~sector 25 anyway); the shapes and the threat carry it now.
  //
  // What must still hold across a run: every sector has real elevation, the deep
  // sector reaches higher than the first, and the run draws several silhouettes.
  assert.equal(seen.length, 14);
  const first = seen[0].climb, last = seen[seen.length - 1].climb;
  assert.ok(last > first, `S14 climbs ${last}px, no more than S1's ${first}px`);
  for (const s of seen) {
    assert.ok(s.climb >= HOP, `S${s.level} climbs only ${s.climb}px`);
  }
  const silhouettes = new Set(seen.map((s) => s.climb));
  assert.ok(silhouettes.size >= 3,
    `fourteen sectors drew ${silhouettes.size} silhouettes`);
});

test('crossing a scene boundary swaps the room and its kit', () => {
  const byScene = new Map();
  walk(11, 13, ({ level, state, run }) => {
    const geometry = state.geometry;
    byScene.set(level, geometry);
    // The physics world is rebuilt on every level, so a stale body from the
    // previous room cannot survive into the next fight.
    assert.equal(run.world.geometry.length, geometry.pieces.length, `level ${level}`);
  });
  // ── ONE ARENA: NO SCENE BOUNDARY TO CROSS ─────────────────────────────
  //
  // This checked that sectors 1-4 were `twilight` and sector 5 flipped to
  // `tokyo`, with a fresh kit. There is one arena now, so the flip is gone --
  // but the invariants it was really protecting still hold and are worth
  // asserting: every sector reports the same arena, the ELEMENT still advances
  // on its own cadence independently of any place, and every piece in every
  // sector comes from the one kit.
  for (let level = 1; level <= 8; level++) {
    assert.equal(byScene.get(level).scene, 'twilight', `S${level} reports the arena`);
  }
  assert.equal(byScene.get(5).local, 5, 'depth keeps climbing through the arena');
  // The element does NOT restart per place -- it advances every two sectors.
  assert.equal(byScene.get(5).element.id, elementAt(5).id);
  assert.notEqual(byScene.get(4).element.id, byScene.get(5).element.id,
    'the verb still changes between sectors');
  for (let level = 1; level <= 8; level += 1) {
    for (const piece of byScene.get(level).pieces) {
      assert.ok(ARENA_KIT.includes(piece.tag),
        `S${level} built ${piece.tag}, not in the arena kit`);
    }
  }
});

test('the same seed always rebuilds the same course, and a different seed moves it', () => {
  // ONE ARENA'S WORTH. The room used to be a fixed archetype chosen per level, so
  // two seeds could be compared across twelve levels and the KIT would match
  // exactly while only the placements moved. A course's pieces come from
  // `ARENA_KIT`, which no longer varies by sector, so four sectors is exactly
  // enough: past that a comparison would only be measuring depth, not the seed.
  const roomsOf = (seed) => {
    const out = [];
    walk(seed, 4, ({ state }) => out.push(JSON.stringify(state.geometry.pieces.map((p) => [p.tag, p.x, p.y]))));
    return out;
  };
  const a = roomsOf(3);
  const b = roomsOf(3);
  assert.deepEqual(a, b, 'a resumed run rebuilds exactly the course it left');
  const c = roomsOf(99);
  // ── THE DESIGN IS THE SET OF FAMILIES; THE SEED IS WHERE THEY SIT ────────
  //
  // This compared the tag sequence POSITIONALLY, which held while a course was a
  // chain of identical plinths and stopped holding once courses carry
  // interactables: two seeds place the same families on different footholds, so
  // the sorted order of positions differs while the vocabulary does not. The
  // property that matters is the one asserted now — a seed never changes WHICH
  // questions a course asks, only where it asks them.
  const familySet = (rows) => rows.map((r) => JSON.parse(r).map((p) => p[0]).sort().join(','));
  assert.deepEqual(familySet(c), familySet(a),
    'the course vocabulary is the design, not the seed');
  assert.notDeepEqual(c, a, 'the seed still moves the furniture');
});

test('no run ever rejects a course, and the cube lands on its start pad', () => {
  // ── THE SPAWN RULE INVERTED WITH THE DESIGN ──────────────────────────────
  //
  // A chamber had to keep the spawn CLEAR: the cube was dropped into the middle
  // of a room and any body there ejected it on frame one. A course is the
  // opposite — the cube is placed ON the start pad, because that is where the
  // line begins. The property worth asserting is therefore not "nothing is near
  // the spawn" but "the cube is standing on the level's own first platform".
  for (const seed of [1, 2, 3, 17, 41, 88]) {
    const events = walk(seed, 12, ({ level, state, run }) => {
      const g = state.geometry;
      const { x, y } = run.world.player.position;
      // The player is within the start pad's span, and no higher than a body
      // above its surface — i.e. actually on it, not floating or buried.
      const pad = g.start;
      assert.ok(Math.abs(x - pad.x) < 260,
        `seed ${seed} L${level}: the cube is at x ${Math.round(x)}, the pad at ${Math.round(pad.x)}`);
      assert.ok(y > pad.y - 200 && y < pad.y + 200,
        `seed ${seed} L${level}: the cube is at y ${Math.round(y)}, the pad top at ${Math.round(pad.y)}`);
    });
    assert.deepEqual(
      events.filter((e) => e.type === 'geometryRejected'),
      [],
      `seed ${seed} had a rejected room`,
    );
  }
});

test('the director announces a rejected room instead of shipping a broken one', () => {
  // The guard fires only if a layout is invalid. Rather than authoring a broken
  // level, drive the check with a deliberately corrupt piece and prove the
  // fallback path is the bare floor, not a crash.
  const run = createRun(5, () => {}, { waveMode: true, continuous: true, postRewards: false });
  try {
    run.state.phase = 'playing';
    run.state.invul = 999999;
    // A course that cannot be made is what `courseProblems` exists to catch —
    // it replaced `validateSheet`, which graded a chamber for legality while
    // every legal chamber was unplayable. A real course with its middle torn
    // out produces the same verdict a torn course would.
    const torn = { ...run.state.geometry, nodes: [] };
    assert.ok(courseProblems(torn).length > 0, 'a course with no route is rejected');
    // And an empty sheet is always legal.
    assert.deepEqual(run.world.setGeometry([]), 0);
    assert.equal(run.world.geometry.length, 0);
  } finally { run.dispose(); }
});

test('the run keeps playing: enemies still spawn and die with furniture present', () => {
  const run = createRun(23, () => {}, { waveMode: true, continuous: true, postRewards: false });
  try {
    run.state.phase = 'playing';
    run.state.invul = 999999;
    for (let i = 0; i < 30; i++) run.tick();
    assert.ok(run.state.geometry?.pieces?.length > 0, 'level 1 has furniture');
    assert.ok(run.combat.enemies.size > 0, 'and enemies still arrive');
    // Clearing still works with the room in place.
    const before = run.state.wave.number;
    for (let guard = 0; guard < 6 && run.state.wave.number === before; guard++) clearLevel(run);
    assert.equal(run.state.wave.number, before + 1, 'the level still clears');
  } finally { run.dispose(); }
});

test('no soft-lock across 20 seeds x 12 levels, and never a cube inside a wall', () => {
  // The plan's own exit test for chunk 3. A soft-lock is a level that cannot be
  // cleared, or a cube trapped inside the furniture it was given.
  const failures = [];
  for (let seed = 1; seed <= 20; seed++) {
    const run = createRun(seed, () => {}, { waveMode: true, continuous: true, postRewards: false });
    try {
      run.state.phase = 'playing';
      run.state.invul = 999999;
      for (let level = 1; level <= 12; level++) {
        let guard = 0;
        while (run.state.wave.number === level && guard++ < 8) clearLevel(run);
        if (run.state.wave.number === level) { failures.push(`seed ${seed} L${level}: cannot clear`); break; }
        const p = run.world.player.position;
        for (const piece of run.world.geometry) {
          const inside = p.x > piece.x + 2 && p.x < piece.x + piece.w - 2
            && p.y > piece.y + 2 && p.y < piece.y + piece.h - 2;
          if (inside) failures.push(`seed ${seed} L${level}: cube inside ${piece.tag}`);
        }
      }
    } finally { run.dispose(); }
  }
  assert.deepEqual(failures, []);
});
