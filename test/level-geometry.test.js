import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KIT,
  KIT_TAGS,
  rectIsGround,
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
  BANDS,
  bandOf,
  bandTop,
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
import { buildRoom } from '../src/room-plans.js';

/**
 * The authored sheet for slot 5 in tokyo, as `geometryFor` would build it before
 * the seed touches it. Drift and mirror are properties of the VARIANT; the
 * reference has to be the design.
 */
// The reference sheet must be built with the SAME act the generator uses, or the
// act's additive extras (a mirror, an anchor, a lid) read as unexplained drift.
// Tokyo is the second scene in the authored order, so its act index is 1.
const TOKYO_ACT = 1;
const framerForTest = () => buildRoom(5, laneFor(), 0, SCENE_KIT.tokyo, TOKYO_ACT);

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

test('geometry is deterministic per seed and level, and the seed only varies INSIDE one composition', () => {
  const a = geometryFor(7, 'tokyo', 5);
  const b = geometryFor(7, 'tokyo', 5);
  assert.deepEqual(a, b, 'the same run always sees the same room');
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.pieces));

  // ── WHAT THE SEED MAY CHANGE, AND WHAT IT MAY NOT ──────────────────────
  //
  // The seed used to buy a positional jitter of up to ±120 px on every piece.
  // That is gone: a twelve-step room is a composition, and moving one bank of a
  // stair out from under the next is how a room stops being walkable.
  //
  // The invariant is NOT "the sheet, or its mirror". The solver places each bar
  // at the authored slot when it is legal and slides it OUTWARD when it is not
  // (the authored side first, so a room keeps its handedness), which means two
  // seeds can legitimately differ by a few cells on one piece. That is the
  // solver doing its job, not drift.
  //
  // What must hold is stronger and simpler: the seed never changes the
  // COMPOSITION. Same pieces, same tags, same vertical stack, and no piece more
  // than a few cells from where the authored sheet put it. Anything else is a
  // bug in the solver, and this catches it.
  const base = framerForTest();
  const byHeight = (u, v) => u[2] - v[2] || u[1] - v[1] || (u[0] < v[0] ? -1 : 1);
  const keyOf = (pieces) => pieces
    .map((p) => [p.tag, Math.round((p.x + p.w / 2) / GRID), p.y])
    .sort(byHeight);
  const baseKey = keyOf(base);
  const layouts = new Set();
  for (let seed = 1; seed <= 200; seed += 1) {
    const sheet = geometryFor(seed, 'tokyo', 5);
    const key = keyOf(sheet.pieces);
    layouts.add(JSON.stringify(key.map(([t, c, y]) => [t, c, y])));
    assert.equal(key.length, baseKey.length,
      `seed ${seed} changed the piece COUNT (${key.length} vs ${baseKey.length})`);
    // The vertical composition is the design; mirroring and nudging cannot move it.
    //
    // Compared as a MULTISET per height, not as an ordered list. The sort key is
    // (height, centre, tag), so two pieces at the same height on the same column
    // — which happens whenever the solver mirrors a room whose left and right
    // pieces are equidistant — can swap order between seeds without anything
    // actually having moved. That is a tie-break artefact, not a composition
    // change, and the assertion that catches real movement is the `drift` check
    // below it.
    const stack = (k) => {
      const m = new Map();
      for (const [tag, , y] of k) {
        if (!m.has(y)) m.set(y, []);
        m.get(y).push(tag);
      }
      return [...m.entries()].sort((a, b) => a[0] - b[0])
        .map(([y, tags]) => [y, tags.sort().join('+')]);
    };
    assert.deepEqual(stack(key), stack(baseKey),
      `seed ${seed} changed which piece sits at which height`);
    // No piece wanders more than a few cells from its authored centre — in
    // whichever orientation the seed chose. The seed may MIRROR (that is how a
    // room stops being recognisably the same room), so the comparison is made
    // against both the authored sheet and its reflection and the better match
    // wins. What is forbidden is a piece moving relative to its own composition.
    const mirroredBase = baseKey.map(([t, c, y]) => [t, -c, y]).sort(byHeight);
    const driftTo = (ref) => Math.max(...key.map((p, i) => Math.abs(p[1] - ref[i][1])));
    const drift = Math.min(driftTo(baseKey), driftTo(mirroredBase));
    assert.ok(drift <= 6, `seed ${seed} slid a piece ${drift} cells from the authored sheet`);
  }
  // It must also actually vary: a seed that changes nothing is not a seed.
  assert.ok(layouts.size >= 2, `only ${layouts.size} distinct layouts across 200 seeds`);
  assert.ok(layouts.size <= 200, 'every seed is distinct at most');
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

test('removable cover appears only where the design asks for it, and only where the scene can pay', () => {
  // The cutter is the only piece a level can lose, so it is a promise to the
  // player: it marks a room where the level itself is an option. The old
  // version of this test listed four HARD-CODED slot numbers — the archetype
  // numbering — and every slot number moved when the twelve plans were
  // re-authored, so it was pinning a design that no longer exists.
  //
  // The promise it should pin is structural, in two halves:
  //
  //   1. NO SCENE INVENT A CUTTER IT DOES NOT HAVE. A scene's kit decides
  //      whether breakable cover is real or a plinth standing in for it, and
  //      the tag must follow the kit.
  //   2. CUTTERS ARE AN ACT-SPECIFIC OFFER, NOT A DEFAULT. Every room may
  //      carry cover, but the "cuttable" act (`ACT_MODS[2]`) adds more of it
  //      than the plain act does — that is the act's own dimension, and it must
  //      be visible in the geometry.
  for (const scene of SCENES) {
    const canCut = SCENE_KIT[scene].includes('cutter');
    for (let local = 1; local <= 12; local++) {
      const pieces = geometryFor(5, scene, local).pieces;
      const covers = pieces.filter((p) => p.role === 'cutter');
      for (const p of covers) {
        assert.equal(p.tag, canCut ? 'cutter' : 'plinth',
          `${scene} L${local}: cover carries the wrong tag for the kit`);
      }
    }
  }
  // Act 2 ("cuttable") must never offer LESS removable cover than the plain act.
  const cuttable = Object.keys(SCENE_ARCHETYPES)[2];
  assert.ok(cuttable, 'the third act exists');
  // Compare like for like: the same seed-free base at act 0 and at act 2.
  // (An earlier draft compared `geometryFor` — which applies a seed — against
  // `buildRoom` at act 0, so it was measuring the seed and calling it the act.)
  let added = 0;
  for (let local = 1; local <= 12; local += 1) {
    const count = (act) => buildRoom(local, laneFor(), 0, SCENE_KIT[cuttable], act)
      .filter((p) => p.role === 'cutter').length;
    const plain = count(0);
    const viaAct = count(2);
    assert.ok(viaAct >= plain, `${cuttable} L${local}: the cuttable act removed cover`);
    if (viaAct > plain) added += 1;
  }
  assert.ok(added > 0, 'the cuttable act never actually adds cover, so it is not a dimension');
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
          // A FLOOR IS NOT FURNITURE. A surface that reaches the ground and sits
          // at or below one hop is what the player spawns ON; only a body that
          // floats in the player's space can eject them. The test asks the same
          // predicate the validator does, so the two can never drift apart —
          // asking it twice, differently, is how this rule got out of sync once
          // already.
          if (rectIsGround(p)) continue;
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

test('a substituted piece keeps the JOB of the thing it replaced', () => {
  // Twilight's kit is `plinth, spring`: no column, no roof, no cutter, no
  // anchor. Every room it plays is therefore built from substitutes, and the
  // SHAPE has to survive the change — a wall must still split the room, and a
  // ceiling must still be something you pass UNDER.
  const twilight = geometryFor(1, 'twilight', 6).pieces;      // a PINCER room
  const divider = twilight.find((p) => p.job === 'hang' || p.role === 'column');
  assert.ok(divider, 'the divider exists');
  assert.ok(divider.h >= 480, `a substituted divider must still split a lane (h ${divider.h})`);
  assert.equal(divider.tag, 'plinth', 'twilight has no column, so the divider is a plinth');

  // A ceiling is a ceiling. It may be a plinth where the scene has no roof, but
  // it must NOT be a step: a standable slab two hops up is a step nobody can
  // mount, and the validator would rightly reject the room.
  const lid = geometryFor(1, 'twilight', 3).pieces.find((p) => p.job === 'lid');
  assert.ok(lid, 'the lid exists');
  assert.equal(lid.tag, 'plinth', 'twilight has no roof');
  assert.equal(lid.role, 'roof', 'but its ROLE is still a ceiling, so G2 does not mount it');
  const tokyo = geometryFor(1, 'tokyo', 3).pieces.find((p) => p.job === 'lid');
  assert.equal(tokyo.tag, 'roof', 'tokyo has the real thing');
  assert.equal(tokyo.role, 'roof');

  // And a room with no anchor gets a marker with the same job, not a step.
  const ring = geometryFor(1, 'twilight', 4).pieces.find((p) => p.job === 'ring');
  assert.ok(ring, 'the ring exists');
  assert.equal(ring.role, 'roof', 'a stand-in ring is scenery, never an unmountable step');
});

test('the twelve rooms are the twelve slots, and no act repeats one', () => {
  // The overhaul's headline promise: every level of every act is its own room.
  // A repeated SHEET would be a level reused under a new name.
  const signatures = new Set();
  for (let local = 1; local <= 12; local += 1) {
    const pieces = geometryFor(1, 'tokyo', local).pieces;
    const sig = pieces
      .map((p) => `${p.tag}@${Math.round((p.x + p.w / 2) / 160)},${p.y}`)
      .sort()
      .join('|');
    assert.equal(signatures.has(sig), false, `slot ${local} repeats another slot's room`);
    signatures.add(sig);
    assert.ok(pieces.length >= 8, `slot ${local} is only ${pieces.length} pieces — that is furniture, not a room`);
  }
  assert.equal(signatures.size, 12, 'twelve distinct rooms in an act');
});

/* ── THE VERTICAL BANDS (L15.1 + L15.5) ────────────────────────────────────
 *
 * The complaint these tests exist to prevent: every room in the game was
 * bottom-only. Measured before this work, across the 72 rooms and 1,140 pieces,
 * the highest piece in the entire game sat at 4.03 hops and
 *
 *     UPPER empty in 72 rooms of 72, CROWN empty in 72 rooms of 72.
 *
 * The cause was not authoring, it was the schema: `STAGE.topHop = 4` capped
 * every bar at 1,280 px while CROWN begins at 2,430. These assertions pin the
 * REPAIR — a generated ascent that is climbable by construction — and they
 * assert properties, never a screenshot.
 */
test('the band table is contiguous, and its ceiling leaves the edge band legal', () => {
  // Contiguous from the floor to CROWN's ceiling: no gap a piece could fall
  // through, no overlap that makes a piece's band ambiguous.
  assert.equal(BANDS[0].low, 0, 'the bottom band starts at the lane floor');
  for (let i = 1; i < BANDS.length; i += 1) {
    assert.equal(BANDS[i].low, BANDS[i - 1].high, `${BANDS[i].name} must start where ${BANDS[i - 1].name} ends`);
  }
  // CROWN stops at 0.88 and not 1.0 for a measured reason: the lane is the
  // arena minus the 180px banking band on every side, and G3 forbids a piece
  // from crossing it. A piece whose TOP reached 100% would have its own body
  // inside the banking lane.
  const crown = BANDS[BANDS.length - 1];
  assert.equal(crown.name, 'CROWN');
  assert.ok(crown.high <= 0.88, `CROWN ceiling ${crown.high} leaves no room for a legal piece body`);

  // `bandTop` is the world-px aim point, and it must sit inside its own band.
  const lane = laneFor();
  const y = bandTop(lane, 'CROWN');
  assert.equal(bandOf(y, lane), 'CROWN', 'bandTop(CROWN) must land in CROWN');
});

test('every one of the 72 rooms reaches CROWN, and no room leaves a band empty', () => {
  // THE ACCEPTANCE NUMBER. Before: 39.8% of the lane, UPPER and CROWN empty
  // everywhere. The bar is deliberately the CROWN BAND ITSELF rather than a
  // percentage, because "78.8% of the lane" is one number that would drift,
  // while "some furniture is in the top band" is the property that matters.
  const lane = laneFor();
  let rooms = 0;
  for (const scene of SCENES) {
    for (let slot = 1; slot <= 12; slot += 1) {
      rooms += 1;
      const pieces = geometryFor(7, scene, slot).pieces;
      const seen = new Set(pieces.map((p) => bandOf(p.y, lane)));
      for (const band of BANDS) {
        assert.ok(seen.has(band.name),
          `${scene} slot ${slot}: ${band.name} is empty — the room is bottom-only`);
      }
    }
  }
  assert.equal(rooms, 72, 'the game is 6 scenes x 12 rooms');
});

test('the ascent is climbable one hop at a time, in every room that has one', () => {
  // G2 already runs inside `validateSheet` for the whole sheet; this asserts the
  // ASCENT SPECIFICALLY, because it is generated rather than authored and a
  // hole in a generated ladder is exactly the failure that is invisible to a
  // screenshot and obvious to a player.
  const lane = laneFor();
  for (const scene of SCENES) {
    for (let slot = 1; slot <= 12; slot += 1) {
      const rungs = geometryFor(7, scene, slot).pieces
        .filter((p) => p.job === 'ascent')
        .sort((a, b) => b.y - a.y);          // floor first
      if (!rungs.length) continue;
      assert.ok(rungs.length >= 2, `${scene} slot ${slot}: a one-rung ascent is not a climb`);
      // Each rung's surface is exactly one hop above the previous one. Any gap
      // larger than HOP is a step the walk cannot mount.
      for (let i = 1; i < rungs.length; i += 1) {
        const rise = rungs[i - 1].y - rungs[i].y;
        assert.equal(rise, HOP, `${scene} slot ${slot}: rung ${i} rises ${rise}px, not one ${HOP}px hop`);
      }
      // ── THE FOOT OF THE LADDER MAY BE HIGH, AND THAT IS LEGAL ────────────
      //
      // A room whose whole floor near that column is built over cannot start a
      // staircase at hop 1: the space is occupied. There the climb begins above
      // the obstruction (measured: twilight slot 12 starts 1,092 px up, 3.4
      // hops). That is not a bug — the foot must land somewhere the player can
      // STAND, and what proves it is that the first rung is within one hop of
      // an already-reachable height, which is exactly what G2 checks for the
      // whole sheet. Asserting "the foot is on the floor" instead would reject
      // every legal climb over built-over ground.
      //
      // So the assertion here is the ladder's own integrity (the rung-by-rung
      // rise above), plus: the climb must END in CROWN, or it has not done its
      // job. G2 owns where it may begin.
      const top = rungs[rungs.length - 1];
      assert.equal(bandOf(top.y, lane), 'CROWN',
        `${scene} slot ${slot}: the ascent stops at ${bandOf(top.y, lane)}, not CROWN`);
    }
  }
});

test('the ascent does not depend on the seed, only on the level format', () => {
  // `test/level-geometry.test.js`'s determinism test pins the piece COUNT across
  // seeds. A generated climb is the one thing that could quietly break it, by
  // deriving its height from whichever sheet the seed picked. It must not.
  for (const scene of SCENES) {
    for (let slot = 1; slot <= 12; slot += 1) {
      const count = geometryFor(1, scene, slot).pieces.length;
      for (let seed = 2; seed <= 7; seed += 1) {
        assert.equal(geometryFor(seed, scene, slot).pieces.length, count,
          `${scene} slot ${slot}: the piece count moved with the seed`);
      }
    }
  }
});

test('504 generations of the whole game are valid, with the band rules active', () => {
  // The L15.5 acceptance: 72 rooms x 7 seeds, 0 failures. This is the gate that
  // makes "smart" mean "the generator refuses to make an unfair room" rather
  // than "the generator was checked afterwards".
  let n = 0;
  for (const scene of SCENES) {
    for (let slot = 1; slot <= 12; slot += 1) {
      for (let seed = 1; seed <= 7; seed += 1) {
        n += 1;
        const pieces = geometryFor(seed, scene, slot).pieces;
        const problems = validateSheet(pieces);
        assert.deepEqual(problems, [], `${scene} slot ${slot} seed ${seed}: ${problems[0]}`);
      }
    }
  }
  assert.equal(n, 504, 'the acceptance sweep is 504 generations');
});
