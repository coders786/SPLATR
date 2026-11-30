import test from 'node:test';
import assert from 'node:assert/strict';
import { assemble, compileFrame, FLOOR_FRACTION } from '../src/room-frame.js';
import { ROOM_FORMS } from '../src/room-forms.js';
import { laneFor, validateSheet, GEOMETRY_ARENA, EDGE_MARGIN, GRID, HOP, MIN_GAP, MIN_PIECE } from '../src/level-geometry.js';
import { rasterScene } from '../tools/room-sketch.mjs';
import { measureLevel, gateLevel, gateRegions, longestSpan, MIN_SPAN } from '../tools/level-study.mjs';

const lane = laneFor(GEOMETRY_ARENA);
const datum = lane.y + lane.h;

/* ── THE DATUM ──────────────────────────────────────────────────────────── */

test('the walk datum is the validator\'s, and it is where the player stands', () => {
  // THE BUG THIS PINS. `laneFor()` has already removed EDGE_MARGIN from every
  // side, so the lane's bottom IS the validator's floor. The compiler once
  // subtracted the margin a second time, putting every hop line 180 px above
  // the surface anyone stands on; no ladder could ever start, and all twelve
  // forms failed with "above one hop from any reachable step". Three rounds of
  // hop arithmetic were spent before anyone checked the datum itself.
  assert.equal(datum, GEOMETRY_ARENA.y + GEOMETRY_ARENA.h - EDGE_MARGIN);

  // A lone tread one hop above the datum must be legal: that is the first step
  // of every climb in the game.
  const tread = { tag: 'plinth', x: -160, y: datum - HOP, w: 320, h: 64, solid: true, role: 'step' };
  const problems = validateSheet([tread], GEOMETRY_ARENA);
  assert.ok(!problems.some((p) => /one hop/.test(p)), `unexpected reach failure: ${problems.join('; ')}`);
});

/* ── THE COMPILER KEEPS THE PICTURE ─────────────────────────────────────── */

test('a drawn mass compiles to a mass, not to a line', () => {
  // THE BUG THIS PINS, AND IT IS THE IMPORTANT ONE. The first compiler emitted a
  // fixed 64 px slab for every rect and threw the drawn height away. The forms
  // are pictures of buildings -- walls, piers, bulkheads -- and flattening each
  // to a line produced twelve rooms of floating horizontal streaks that passed
  // every numeric gate and looked like nothing at all. The gates were measuring
  // the picture; the engine was given a thinner room.
  //
  // So: one deep drawn mass must compile to something whose depth is a real
  // fraction of the drawn depth, not to the shelf floor.
  const drawn = 0.30;                       // a third of the frame, in frame units
  const rects = [
    { x: 0.00, y: 0.08, w: 1.00, h: 0.06 },  // roof
    { x: 0.10, y: 0.20, w: 0.20, h: drawn }, // a wall
    { x: 0.00, y: FLOOR_FRACTION, w: 1.00, h: 1 - FLOOR_FRACTION }, // floor
  ];
  // The wall is the piece whose left edge sits at the drawn x=0.10.
  const pieces = compileFrame(rects, lane);
  const wall = pieces.filter((p) => p.h > 200);
  assert.ok(wall.length > 0, `drawn depth ${drawn} must survive as depth; got heights ${pieces.map((p) => p.h).join(',')}`);
});

test('a drawn top surface still lands on the hop lattice', () => {
  // Depth is kept, but the TOP has to be reachable: the climb reads tops, so
  // every shelf surface must sit on a hop line from the datum. A compiler that
  // keeps the picture by ignoring the climb produces a room nobody can enter.
  for (const [name, rects] of Object.entries(ROOM_FORMS)) {
    for (const p of compileFrame(rects, lane)) {
      if ((p.hops || 0) === 0) continue;
      // The floor is the ground plane (its top is y=0, the world floor) and is
      // deliberately not on a hop line. Everything the climb stands on is.
      if (p.job === 'floor') continue;
      const off = Math.abs(p.y - (datum - p.hops * HOP));
      assert.ok(off <= GRID, `${name}: shelf top is ${off}px off hop ${p.hops}`);
    }
  }
});

/* ── THE CLIMB ──────────────────────────────────────────────────────────── */

test('a climb never jumps more than one hop without a landing in between', () => {
  // A CLIMB IS NOT NECESSARILY A LADDER. Where the room's own architecture puts
  // a shelf on a hop line, that shelf IS the landing and no rung is emitted --
  // the stair and the building meet at that storey, as in a real stairwell. So
  // the invariant is not "every rung is one hop above the previous rung"; it is
  // "there is always something to stand on, at most one hop up, all the way to
  // the top". That is precisely what G2 checks, and it is what makes a room
  // enterable.
  for (const [name, rects] of Object.entries(ROOM_FORMS)) {
    const pieces = assemble(rects, lane);
    const steps = pieces
      .filter((p) => p.role === 'step')
      .sort((a, b) => b.y - a.y);
    let reach = datum;
    for (const step of steps) {
      assert.ok(reach - step.y <= HOP + 1,
        `${name}: nothing to stand on between ${reach} and ${step.y}`);
      reach = Math.min(reach, step.y);
    }
    // And the climb must actually get somewhere: a room whose highest standable
    // surface is the ground is a flat room with furniture on it.
    assert.ok(datum - reach >= 2 * HOP, `${name}: the climb only reaches ${reach}`);
  }
});

test('a rung never sits in a slot the cube cannot fit through', () => {
  // G1 is three-way, not two: solids sharing a vertical band must either TOUCH
  // or leave MIN_GAP. A rung 16 px from a shelf is a slot -- too narrow to walk,
  // too wide to weld -- and it is the commonest way a compiled room fails.
  for (const [name, rects] of Object.entries(ROOM_FORMS)) {
    const pieces = assemble(rects, lane);
    for (let i = 0; i < pieces.length; i += 1) {
      for (let k = i + 1; k < pieces.length; k += 1) {
        const a = pieces[i], b = pieces[k];
        const v = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (v <= 0) continue;
        const gap = a.x < b.x ? b.x - (a.x + a.w) : a.x - (b.x + b.w);
        assert.ok(gap <= 0 || gap >= MIN_GAP, `${name}: ${gap}px slot between two solids`);
      }
    }
  }
});

/* ── THE RESULT ─────────────────────────────────────────────────────────── */

test('every form compiles into a legal room', () => {
  for (const [name, rects] of Object.entries(ROOM_FORMS)) {
    const problems = validateSheet(assemble(rects, lane), GEOMETRY_ARENA);
    assert.deepEqual(problems, [], `${name}: ${problems.slice(0, 2).join('; ')}`);
  }
});

test('every form still looks like the picture it was measured from', () => {
  // THE TEST THE USER ASKED FOR. Arithmetic-only acceptance was rejected three
  // times, because a room can satisfy every gate and still not be architecture.
  // This measures the compiled ROOM's own raster -- not the source drawing --
  // and requires it to pass the same visual gates the references were held to.
  for (const [name, rects] of Object.entries(ROOM_FORMS)) {
    // The room that SHIPS, not the picture it came from. Measuring the drawing
    // was the mistake the user caught three times: the gates passed and the
    // thing in the game was different.
    const img = rasterScene(assemble(rects, lane).map((p) => ({
      x: (p.x - lane.x) / lane.w, y: (p.y - lane.y) / lane.h,
      w: p.w / lane.w, h: p.h / lane.h,
    })));
    const m = measureLevel(img);
    const gate = gateLevel(m);
    assert.ok(gate.pass, `${name}: ${JSON.stringify(gate.failures ?? gate).slice(0, 160)}`);
    assert.ok(longestSpan(img) >= MIN_SPAN, `${name}: no span (${longestSpan(img).toFixed(2)})`);
  }
});

test('a compiled room fits the collider ceiling', () => {
  // 48 is the budget from the physics study: `catchCrossing` sweeps every piece
  // linearly, so 40% coverage as ~300x160 tiles would cost 8.6x today's physics.
  // Two-tier colliders are the answer, and a compiled room must stay well under.
  for (const [name, rects] of Object.entries(ROOM_FORMS)) {
    const n = assemble(rects, lane).length;
    assert.ok(n <= 48, `${name} emits ${n} colliders`);
  }
});

test('pieces never overlap and stay inside the legal band', () => {
  for (const [name, rects] of Object.entries(ROOM_FORMS)) {
    for (const p of assemble(rects, lane)) {
      assert.ok(p.w >= MIN_PIECE && p.h >= MIN_PIECE, `${name}: ${p.w}x${p.h} is below the minimum piece`);
      assert.ok(p.y >= lane.y - 1, `${name}: piece breaks the ceiling`);
      assert.ok(p.x >= lane.x - 1, `${name}: piece breaks the left bank`);
      assert.ok(p.x + p.w <= lane.x + lane.w + 1, `${name}: piece breaks the right bank`);
    }
  }
});

/* ── THE DISTRIBUTION (A18.4) ───────────────────────────────────────────── */

test('every compiled room is distributed like a chamber, not weighted to one edge', () => {
  // A18.4. The five edge means in `LEVEL_GATES` can all be healthy while a room
  // puts its entire ceiling in one corner. The 4x4 grid is the real question:
  // solid all the way ACROSS the top, all the way DOWN both sides, and a
  // clearing in the middle you can fight in.
  for (const [name, rects] of Object.entries(ROOM_FORMS)) {
    const pieces = assemble(rects, lane);
    const img = rasterScene(pieces.map((p) => ({
      x: (p.x - lane.x) / lane.w, y: (p.y - lane.y) / lane.h,
      w: p.w / lane.w, h: p.h / lane.h,
    })));
    const problems = gateRegions(measureLevel(img));
    assert.deepEqual(problems, [], `${name}: ${problems.slice(0, 2).join('; ')}`);
  }
});

/* ── SEVENTY-TWO ROOMS, NOT ONE ROOM SEVENTY-TWO TIMES ──────────────────── */

test('the sheet is 72 rooms, and no two of them are the same room', async () => {
  // A18.5 asks for 72 distinct rooms. The danger is obvious once stated: the
  // sheet is built by walking twelve forms through twelve axis variations, so a
  // lazy axis leaves several rooms identical while every numeric gate still
  // passes -- the gates describe ONE room well and say nothing about whether
  // there are seventy-two of them.
  //
  // This test found that and it was not a small thing. With one form per act
  // and axes that only ADDED structure, fifty-five of the seventy-two rooms
  // were byte-identical after compilation, and the twelve `pierce` openings the
  // axes drew were being swallowed whole by the walls they sat on. Distinctness
  // is measured here on the COMPILED ROOM, because that is what ships.
  const { compileSheet, ROOM_SHEET } = await import('../src/room-sheet.js');
  const { iou } = await import('../tools/art-score.mjs');

  const rooms = compileSheet(lane);
  assert.equal(rooms.length, 72, 'the sheet must hold 72 rooms');
  assert.equal(ROOM_SHEET.length, 72);

  // 1. NO TWO ROOMS ARE THE SAME GEOMETRY. This is the strict form of the
  //    requirement and it is exact: rounding to the pixel, every room's piece
  //    list must be unique.
  const signatures = rooms.map((room) => JSON.stringify(
    room.pieces.map((p) => [Math.round(p.x), Math.round(p.y), Math.round(p.w), Math.round(p.h)]).sort(),
  ));
  const seen = new Map();
  const duplicates = [];
  signatures.forEach((sig, i) => {
    if (seen.has(sig)) duplicates.push(`${rooms[seen.get(sig)].act} ${rooms[seen.get(sig)].slot} = ${rooms[i].act} ${rooms[i].slot}`);
    else seen.set(sig, i);
  });
  assert.deepEqual(duplicates, [], `${duplicates.length} rooms compile to identical geometry: ${duplicates.slice(0, 6).join(', ')}`);

  // 2. AND THEY LOOK DIFFERENT. Sameness of geometry is necessary, not
  //    sufficient -- two rooms can differ by a 16px sliver and read as the same
  //    place. Each room is rasterised and reduced to a 32x32 ink mask, and no
  //    two rooms may be more than 80% the same picture.
  //
  //    The 16-cell DISTRIBUTION the plan names alongside the mask is reported
  //    but not asserted, and the reason is measured rather than assumed: every
  //    cell of every room is over 10% full, so quantising the distribution to a
  //    binary cell signature makes all seventy-two rooms "1111/1111/1111/1111"
  //    and the metric collapses to 1.000 for every pair. A gate that cannot
  //    distinguish anything is not a gate, and asserting it would have been a
  //    green tick over a measurement that never ran.
  const toFrame = (p) => ({
    x: (p.x - lane.x) / lane.w, y: (p.y - lane.y) / lane.h,
    w: p.w / lane.w, h: p.h / lane.h,
  });
  const N = 32;
  const masks = rooms.map((room) => {
    const scene = rasterScene(room.pieces.map(toFrame));
    const BW = scene.width / N, BH = scene.height / N;
    const mask = new Uint8Array(N * N);
    for (let gy = 0; gy < N; gy += 1) {
      for (let gx = 0; gx < N; gx += 1) {
        let ink = 0, total = 0;
        for (let y = Math.floor(gy * BH); y < Math.floor((gy + 1) * BH); y += 1) {
          for (let x = Math.floor(gx * BW); x < Math.floor((gx + 1) * BW); x += 1) {
            const i = (y * scene.width + x) * scene.channels;
            if (scene.data[i] > 120) ink += 1;
            total += 1;
          }
        }
        mask[gy * N + gx] = ink * 2 > total ? 1 : 0;
      }
    }
    return mask;
  });

  const same = [];
  let worst = { v: 0, a: '', b: '' };
  for (let i = 0; i < masks.length; i += 1) {
    for (let k = i + 1; k < masks.length; k += 1) {
      const v = iou(masks[i], masks[k]);
      if (v > worst.v) worst = { v, a: `${rooms[i].act} ${rooms[i].slot}`, b: `${rooms[k].act} ${rooms[k].slot}` };
      if (v > 0.80) same.push(`${rooms[i].act} ${rooms[i].slot}/${rooms[k].act} ${rooms[k].slot} ${v.toFixed(2)}`);
    }
  }
  assert.deepEqual(
    same, [],
    `${same.length} room pairs exceed 0.80 ink IoU; worst ${worst.a} vs ${worst.b} at ${worst.v.toFixed(3)}`,
  );
});
