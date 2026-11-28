import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KIT,
  KIT_TAGS,
  ARCHETYPES,
  SCENE_ARCHETYPES,
  SCENE_KIT,
  GEOMETRY_ARENA,
  HOP,
  MIN_PIECE,
  MIN_GAP,
  EDGE_MARGIN,
  GRID,
  SPRING_RISE,
  ANCHOR_MIN_SPEED,
  ANCHOR_GAIN,
  ANCHOR_COOLDOWN,
  SPRING_COOLDOWN,
  makePiece,
  layOut,
  laneFor,
  validateSheet,
  geometryFor,
  sweepObb,
  pieceFor,
  SPAWN_ZONE,
} from '../src/level-geometry.js';
import { sweptHit } from '../src/physics.js';

const SCENES = ['twilight', 'tokyo', 'foundry', 'manga', 'synth', 'void'];

test('the kit is seven pieces, and only one of them is destructible', () => {
  assert.deepEqual(KIT_TAGS, ['plinth', 'column', 'roof', 'ramp', 'cutter', 'spring', 'anchor']);
  const destructible = KIT_TAGS.filter((tag) => KIT[tag].destructible);
  // "The only geometry that changes mid-level — and it changes by PLAYER
  // ACTION only." A second destructible piece would break that promise.
  assert.deepEqual(destructible, ['cutter']);
  const solid = KIT_TAGS.filter((tag) => KIT[tag].solid);
  assert.deepEqual(solid, ['plinth', 'column', 'roof', 'ramp', 'cutter']);
  // A spring rises 1 167 px, which is 1.35x the floor trampoline's 640.
  assert.equal(SPRING_RISE, 1167);
  assert.equal(ANCHOR_MIN_SPEED, 24);
  assert.equal(ANCHOR_GAIN, 6);
  assert.equal(ANCHOR_COOLDOWN, 90);
  assert.equal(SPRING_COOLDOWN, 20);
});

test('every kit piece is at least the cube-plus-margin on its narrow side', () => {
  // G1: "no obstacle is narrower than 48 px (the cube is 46 px)".
  assert.equal(MIN_PIECE, 48);
  assert.equal(MIN_GAP, 76);
  assert.equal(EDGE_MARGIN, 180);
  for (const tag of KIT_TAGS) {
    const spec = KIT[tag];
    // G1 protects the cube from being walled in by an OBSTACLE. A spring is a
    // pad you land on, not something that can trap you, and 24 px is its
    // authored thickness.
    const isPad = tag === 'spring' || tag === 'anchor';
    assert.ok(spec.w[0] >= MIN_PIECE || isPad, `${tag} width floor`);
    assert.ok(spec.h[0] >= MIN_PIECE || isPad, `${tag} height floor`);
    // And the grid must never SHRINK a legal piece below the minimum, or
    // snapping turns a 48 px plinth into an illegal 40 (a real bug this caught).
    const snapped = (v) => Math.round(v / GRID) * GRID;
    assert.ok(snapped(spec.w[0]) >= (isPad ? 16 : MIN_PIECE), `${tag} width survives snapping`);
    assert.ok(snapped(spec.h[0]) >= (isPad ? 16 : MIN_PIECE), `${tag} height survives snapping`);
  }
  assert.equal(48 % GRID, 0);
  assert.equal(320 % GRID, 0, 'one hop is grid-aligned');
  assert.equal(HOP, 320);
});

test('every scene uses at most four kit tags and every one it names exists', () => {
  for (const scene of SCENES) {
    const kit = SCENE_KIT[scene];
    assert.ok(kit.length <= 4, `${scene} uses ${kit.length} tags (max 4)`);
    for (const tag of kit) assert.ok(KIT[tag], `${scene} names unknown tag ${tag}`);
    assert.equal(new Set(kit).size, kit.length, `${scene} repeats a tag`);
    // Every archetype the scene plays must be BUILDABLE from its kit alone,
    // literally or through a declared substitution. That is the contract: the
    // shape is the design, the material comes from the scene.
    for (const arch of new Set(SCENE_ARCHETYPES[scene])) {
      for (const tag of ARCHETYPES[arch].pieces) {
        assert.ok(pieceFor(arch, tag, kit), `${scene} plays ${arch} but cannot supply or substitute ${tag}`);
      }
    }
  }
});

test('every level of every scene is a valid sheet, for every seed', () => {
  for (const scene of SCENES) {
    assert.equal(SCENE_ARCHETYPES[scene].length, 12, `${scene} has twelve levels`);
    for (let seed = 1; seed <= 60; seed++) {
      for (let local = 1; local <= 12; local++) {
        const sheet = geometryFor(seed, scene, local);
        assert.deepEqual(validateSheet(sheet.pieces), [], `${scene} L${local} seed ${seed}`);
        for (const piece of sheet.pieces) {
          assert.ok(KIT[piece.tag], piece.tag);
          assert.ok(SCENE_KIT[scene].includes(piece.tag), `${scene} L${local} smuggled ${piece.tag}`);
        }
      }
    }
  }
});

test('geometry is deterministic per seed and level, and the seed spread stays bounded', () => {
  const a = geometryFor(7, 'tokyo', 5);
  const b = geometryFor(7, 'tokyo', 5);
  assert.deepEqual(a, b, 'the same run always sees the same room');
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.pieces));

  // The plan allows a <=120 px jitter per piece. What a player SEES is the
  // spread between the two extreme seeds, so that is what is measured.
  let spread = 0;
  const layouts = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const sheet = geometryFor(seed, 'tokyo', 5);
    const base = geometryFor(1, 'tokyo', 5);
    layouts.add(JSON.stringify(sheet.pieces.map((p) => [p.x, p.y])));
    sheet.pieces.forEach((p, i) => {
      spread = Math.max(spread, Math.abs(p.x - base.pieces[i].x), Math.abs(p.y - base.pieces[i].y));
    });
  }
  assert.ok(spread <= 120, `seed spread ${spread}px exceeds the 120px limit`);
  // It must also actually vary: a seed that changes nothing is not a seed.
  assert.ok(layouts.size >= 5, `only ${layouts.size} distinct layouts across 200 seeds`);
  // And the ARCHETYPE never changes with the seed — only furniture positions.
  for (let local = 1; local <= 12; local++) {
    assert.equal(geometryFor(1, 'tokyo', local).archetype, geometryFor(999, 'tokyo', local).archetype);
  }
});

test('no piece enters the 180px banking and recovery band', () => {
  const arena = GEOMETRY_ARENA;
  for (const scene of SCENES) {
    for (let local = 1; local <= 12; local++) {
      for (const p of geometryFor(3, scene, local).pieces) {
        assert.ok(p.x >= arena.x + EDGE_MARGIN, `${scene} L${local} ${p.tag} left band`);
        assert.ok(p.x + p.w <= arena.x + arena.w - EDGE_MARGIN, `${scene} L${local} ${p.tag} right band`);
        assert.ok(p.y >= arena.y + EDGE_MARGIN, `${scene} L${local} ${p.tag} top band`);
        assert.ok(p.y + p.h <= arena.y + arena.h - EDGE_MARGIN, `${scene} L${local} ${p.tag} floor band`);
      }
    }
  }
  // A piece deliberately placed in the band must FAIL, or this test proves nothing.
  const bad = makePiece('plinth', arena.x + 40, arena.y + arena.h - 40);
  assert.ok(validateSheet([bad]).some((p) => /edge band/.test(p)));
});

test('a stack of steps is walkable: no step is more than one hop above the last', () => {
  const lane = laneFor();
  const floor = lane.y + lane.h;
  // Kept to the right of the spawn zone, so this tests the hop rule and not
  // the spawn rule.
  const at = 900;
  const ok = [makePiece('plinth', at, floor - HOP / 2), makePiece('plinth', at + 400, floor - HOP * 1.5)];
  assert.deepEqual(validateSheet(ok), []);
  // Two and a half hops in one step is a wall, not a stair.
  const tooHigh = [makePiece('plinth', at, floor - HOP * 2.5, { w: 200 })];
  assert.ok(validateSheet(tooHigh).some((p) => /above one hop/.test(p)));
});

test('overlapping solids and sub-minimum gaps are both rejected', () => {
  const lane = laneFor();
  const floor = lane.y + lane.h;
  const a = makePiece('plinth', -200, floor - HOP / 2, { w: 240 });
  const b = makePiece('plinth', -200, floor - HOP / 2, { w: 240 });
  assert.ok(validateSheet([a, b]).some((p) => /overlaps another solid/.test(p)), 'two solids cannot weld');

  // A 48 px corridor is narrower than G1 allows: the cube is 46 px and the aim
  // assist is not built for pixel-perfect threading.
  const left = makePiece('plinth', -400, floor - HOP / 2, { w: 240 });
  const right = makePiece('plinth', -400 + 240 + 48, floor - HOP / 2, { w: 240 });
  const gaps = validateSheet([left, right]);
  assert.ok(gaps.some((p) => /gap/.test(p)), `expected a gap problem, got ${JSON.stringify(gaps)}`);
});

test('the designer-facing helpers describe the arena honestly', () => {
  assert.deepEqual(GEOMETRY_ARENA, { x: -2400, y: -3300, w: 4800, h: 3600 });
  const lane = laneFor();
  assert.deepEqual(lane, {
    x: GEOMETRY_ARENA.x + EDGE_MARGIN,
    y: GEOMETRY_ARENA.y + EDGE_MARGIN,
    w: GEOMETRY_ARENA.w - EDGE_MARGIN * 2,
    h: GEOMETRY_ARENA.h - EDGE_MARGIN * 2,
  });
  assert.equal(Object.keys(ARCHETYPES).length, 6);
  for (const arch of Object.values(ARCHETYPES)) {
    assert.ok(arch.name.length > 3);
    assert.ok(arch.pieces.length >= 1);
  }
  // An unknown tag is a programming error, not a missing piece: throw loudly.
  assert.throws(() => makePiece('trampoline', 0, 0), RangeError);
  assert.throws(() => layOut('A9', lane), RangeError);
  assert.throws(() => geometryFor(1, 'atlantis', 1), RangeError);
});

test('makePiece returns a top-left rect with a usable surface point', () => {
  const plinth = makePiece('plinth', 0, 0);
  // `x`/`y` are top-left because that is what physics and the sweep expect, and
  // they are snapped AFTER the half-size is subtracted: a 48 px piece centred
  // at 0 lands on -16 (the grid rounds -24), not on -24.
  assert.equal(plinth.x, Math.round(-plinth.w / 2 / GRID) * GRID);
  assert.equal(plinth.y, Math.round(-plinth.h / 2 / GRID) * GRID);
  assert.equal(plinth.y, -16, 'a 48px piece centred at 0 snaps to -16');

  assert.equal(plinth.top, plinth.y, 'a solid is used by its top surface');
  assert.equal(plinth.solid, true);

  const ring = makePiece('anchor', 0, 0);
  assert.equal(ring.solid, false);
  assert.equal(ring.cx, ring.x + ring.w / 2, 'a ring is used by its centre');
  assert.equal(ring.cy, ring.y + ring.h / 2);
  assert.equal(ring.r, ring.w / 2);
  assert.equal(ring.top, undefined);
});

test('the OBB sweep agrees with the AABB sweep in that piece\'s own frame', () => {
  // The honest equivalence: rotating the WORLD by -angle and running the known
  // AABB helper must give the same t and the same normal (rotated back). This
  // is checkable at every angle, not just 0, so it pins the rotation maths
  // rather than restating it.
  const piece = { x: -100, y: -24, w: 200, h: 48, angle: Math.PI / 6 };
  const cos = Math.cos(piece.angle), sin = Math.sin(piece.angle);
  const rotate = (vx, vy) => ({ x: vx * cos + vy * sin, y: -vx * sin + vy * cos });
  const cx = piece.x + piece.w / 2, cy = piece.y + piece.h / 2;
  for (const [x, y, dx, dy] of [[-400, 0, 700, 0], [0, -300, 0, 500], [-300, -260, 600, 400]]) {
    const obb = sweepObb(x, y, dx, dy, piece, 16);
    // Same query with the start and motion expressed in the piece's frame.
    const s = rotate(x - cx, y - cy);
    const d = rotate(dx, dy);
    const local = sweptHit(s.x, s.y, d.x, d.y, { x: -piece.w / 2, y: -piece.h / 2, w: piece.w, h: piece.h }, 16);
    if (!local) { assert.equal(obb, null, 'both must miss'); continue; }
    assert.ok(obb, 'the OBB path must hit where the rotated AABB does');
    assert.ok(Math.abs(obb.t - local.t) < 1e-9, `t ${obb.t} vs ${local.t}`);
    // Rotate the local normal back by +angle.
    const nx = local.nx * cos - local.ny * sin;
    const ny = local.nx * sin + local.ny * cos;
    assert.ok(Math.abs(obb.nx - nx) < 1e-9 && Math.abs(obb.ny - ny) < 1e-9,
      `normal ${obb.nx},${obb.ny} vs ${nx},${ny}`);
  }
});

test('a rotated ramp always resolves to an outward unit normal against the motion', () => {
  // The property that actually matters: whatever face the sweep enters, the
  // normal must point OUT of the ramp and OPPOSE the incoming motion. A sign
  // error here is invisible at 0 degrees and pushes the cube through the
  // surface everywhere else, so it is checked across angles and directions.
  let hits = 0;
  for (const deg of [5, 15, 30, 45, 60, -20, -35]) {
    const angle = deg * Math.PI / 180;
    const piece = { x: -160, y: -24, w: 320, h: 48, angle };
    const cx = piece.x + piece.w / 2, cy = piece.y + piece.h / 2;
    for (const [x, y, dx, dy] of [
      [-600, 0, 900, 0], [-600, -200, 900, 300], [600, 0, -900, 0],
      [0, -300, 0, 400], [0, 300, 0, -400], [-500, 180, 800, -200],
    ]) {
      const hit = sweepObb(x, y, dx, dy, piece, 0);
      if (!hit) continue;
      hits++;
      assert.ok(Math.abs(Math.hypot(hit.nx, hit.ny) - 1) < 1e-9, 'the normal is a unit vector');
      // Outward: the contact point is on the far side of the centre along n.
      const px = x + dx * hit.t, py = y + dy * hit.t;
      assert.ok((px - cx) * hit.nx + (py - cy) * hit.ny > 1e-9, 'the normal points out of the ramp');
      // Opposing: the closing speed along the normal is negative.
      assert.ok(hit.nx * dx + hit.ny * dy < 0, 'the normal opposes the motion');
    }
  }
  assert.ok(hits >= 30, `only ${hits} hits were checked`);

  // And the whole point of OBB: a tilted body reaches where its axis-aligned
  // rect does not. Sweeping horizontally above the rect must still HIT the
  // rotated ramp, and MISS the unrotated one — the opposite direction of the
  // naive check, because a 30-degree rect's AABB is SMALLER in y than the body
  // it bounds. Testing the naive direction would have "passed" by accident.
  const ramp = { x: -160, y: -24, w: 320, h: 48, angle: Math.PI / 6 };
  assert.ok(sweepObb(-600, -98, 900, 0, ramp, 0) !== null, 'the tilted ramp reaches y=-98');
  assert.equal(sweptHit(-600, -98, 900, 0, { ...ramp, angle: 0 }, 0), null,
    'its unrotated rect does not — that is why the ramp needs OBB');
});

test('the cutter is the only piece a level can lose, and only it is marked so', () => {
  for (const scene of SCENES) {
    for (let local = 1; local <= 12; local++) {
      for (const p of geometryFor(11, scene, local).pieces) {
        assert.equal(p.destructible, p.tag === 'cutter', `${scene} L${local} ${p.tag}`);
      }
    }
  }
});

test('the boss rooms are the only ones that carry a cutter', () => {
  for (const scene of SCENES) {
    for (let local = 1; local <= 12; local++) {
      const sheet = geometryFor(5, scene, local);
      const hasCutter = sheet.pieces.some((p) => p.tag === 'cutter');
      if (hasCutter) assert.equal(sheet.archetype, 'A6', `${scene} L${local} is ${sheet.archetype}`);
    }
  }
});

test('no level can spawn furniture on the player', () => {
  // SPAWN is {0,0}; a level that builds on top of it ejects the cube at a speed
  // nobody authored. Measured before this rule existed: A2's divider sat exactly
  // on SPAWN for every seed of every scene.
  assert.deepEqual(SPAWN_ZONE, { x: -HOP, y: -HOP, w: HOP * 2, h: HOP * 2 });
  for (const scene of SCENES) {
    for (let local = 1; local <= 12; local++) {
      for (let seed = 1; seed <= 40; seed++) {
        for (const p of geometryFor(seed, scene, local).pieces) {
          const overlaps = p.x < SPAWN_ZONE.x + SPAWN_ZONE.w && p.x + p.w > SPAWN_ZONE.x
            && p.y < SPAWN_ZONE.y + SPAWN_ZONE.h && p.y + p.h > SPAWN_ZONE.y;
          assert.equal(overlaps, false, `${scene} L${local} seed ${seed}: ${p.tag} is on the spawn`);
        }
      }
    }
  }
  // And a piece deliberately placed there must FAIL.
  const onSpawn = makePiece('plinth', 0, -HOP / 2, { w: 240 });
  assert.ok(validateSheet([onSpawn]).some((p) => /spawn no-build zone/.test(p)));
});

test('a substituted piece keeps the job of the thing it replaced', () => {
  // Twilight's kit is `plinth, spring` — it has no column and no roof, so its
  // A2/A3/A4 are built from substitutes. The SHAPE must survive the change.
  const twilightKit = SCENE_KIT.twilight;
  assert.equal(pieceFor('A2', 'column', twilightKit), 'plinth');
  assert.equal(pieceFor('A3', 'roof', twilightKit), 'plinth');
  assert.equal(pieceFor('A4', 'column', twilightKit), 'plinth');
  // Tokyo has the real thing, so no substitution happens there.
  assert.equal(pieceFor('A2', 'column', SCENE_KIT.tokyo), 'column');
  // A piece a scene could never supply resolves to null rather than silently
  // vanishing, so `layOut` throws instead of building a hole.
  assert.equal(pieceFor('A5', 'anchor', ['spring']), null, 'a spring cannot be an anchor');
  assert.equal(pieceFor('A3', 'roof', ['spring']), null, 'a spring cannot be a roof');
  // A5's declared fallback is a plinth, which a plinth-only scene can supply.
  assert.equal(pieceFor('A5', 'anchor', ['plinth']), 'plinth');

  // A substituted column is still a WALL (tall, not a step); a substituted roof
  // is still a CEILING height step within one hop.
  const a2 = geometryFor(1, 'twilight', 2).pieces;
  const wall = a2.find((p) => p.role === 'column');
  assert.ok(wall, 'the divider exists');
  assert.ok(wall.h >= 480, `a substituted divider must still split a lane (h ${wall.h})`);

  const a3 = geometryFor(1, 'twilight', 7).pieces;
  const ceiling = a3.find((p) => p.role === 'step');
  assert.ok(ceiling, 'the ceiling substitute exists');
  // Its TOP must be within one hop of the floor, or G2 rejects the level.
  const floor = laneFor().y + laneFor().h;
  assert.ok(floor - ceiling.y <= HOP + GRID, `substitute top is ${floor - ceiling.y}px above the floor`);
});
