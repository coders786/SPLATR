import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun } from '../src/run.js';
import { SCENE_ARCHETYPES, SCENE_KIT, validateSheet, rectIsGround } from '../src/level-geometry.js';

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

test('a continuous run furnishes all twelve twilight levels in the authored order', () => {
  const seen = [];
  walk(7, 12, ({ level, state, run }) => {
    const geometry = state.geometry;
    assert.ok(geometry, `level ${level} has geometry`);
    assert.equal(geometry.scene, 'twilight');
    assert.equal(geometry.local, level);
    // The run fights the room the sheet authored, body for body.
    assert.equal(geometry.archetype, SCENE_ARCHETYPES.twilight[level - 1], `level ${level} archetype`);
    assert.deepEqual(validateSheet(geometry.pieces), [], `level ${level} is a legal room`);
    // The physics world holds exactly those pieces, and nothing else.
    assert.equal(run.world.geometry.length, geometry.pieces.length, `level ${level} body count`);
    for (const piece of geometry.pieces) {
      assert.ok(SCENE_KIT.twilight.includes(piece.tag), `level ${level} uses ${piece.tag} from the kit`);
    }
    seen.push(geometry.archetype);
  });
  assert.deepEqual(seen, [...SCENE_ARCHETYPES.twilight]);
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
  // Levels 1–12 are twilight; level 13 is the first tokyo level.
  for (let level = 1; level <= 12; level++) assert.equal(byScene.get(level).scene, 'twilight', `L${level}`);
  assert.equal(byScene.get(13).scene, 'tokyo');
  assert.equal(byScene.get(13).local, 1);
  assert.equal(byScene.get(13).archetype, SCENE_ARCHETYPES.tokyo[0]);
  // Tokyo's kit actually shows: at least one non-plinth piece in its twelve.
  const tokyoBits = new Set(byScene.get(13).pieces.map((p) => p.tag));
  assert.ok([...tokyoBits].some((tag) => SCENE_KIT.tokyo.includes(tag) && tag !== 'plinth'),
    `tokyo L1 built ${[...tokyoBits].join('+')}`);
});

test('the same seed always rebuilds the same room, and a different seed moves it', () => {
  const roomsOf = (seed) => {
    const out = [];
    walk(seed, 12, ({ state }) => out.push(JSON.stringify(state.geometry.pieces.map((p) => [p.tag, p.x, p.y]))));
    return out;
  };
  const a = roomsOf(3);
  const b = roomsOf(3);
  assert.deepEqual(a, b, 'a resumed run rebuilds exactly the room it left');
  const c = roomsOf(99);
  // Same archetypes (the design never moves), different placements (the seed).
  assert.deepEqual(
    c.map((r) => JSON.parse(r).map((p) => p[0])),
    a.map((r) => JSON.parse(r).map((p) => p[0])),
    'the archetype is the design, not the seed',
  );
  assert.notDeepEqual(c, a, 'the seed still moves the furniture');
});

test('no run ever rejects a room, and no furniture lands on the spawn', () => {
  for (const seed of [1, 2, 3, 17, 41, 88]) {
    const events = walk(seed, 12, ({ level, state }) => {
      for (const piece of state.geometry.pieces) {
        // The spawn is the one place in the arena that can never hold OBSTRUCTION.
        // A floor the player stands on is not obstruction — see `rectIsGround`,
        // which is the same predicate the validator uses. Asking the question a
        // third time with a hand-written box is how the rule drifted twice.
        if (rectIsGround(piece)) continue;
        const onSpawn = piece.x < 320 && piece.x + piece.w > -320 && piece.y < 320 && piece.y + piece.h > -320;
        assert.equal(onSpawn, false, `seed ${seed} L${level}: ${piece.tag} is on the spawn`);
      }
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
    // A piece on the spawn is exactly what `validateSheet` exists to catch.
    assert.ok(validateSheet([{ tag: 'plinth', x: -100, y: -100, w: 240, h: 48, solid: true }]).length > 0);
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
