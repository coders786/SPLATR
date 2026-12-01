import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCourse, courseProblems, courseShape, elementAt, vocabularyAt,
  ELEMENTS, REACH, hopLegal, gradeOfHop, COURSE_W, COURSE_H,
} from '../src/course.js';
import { HOP, EDGE_MARGIN } from '../src/level-kit.js';
import { laneFor, GEOMETRY_ARENA } from '../src/level-geometry.js';

const LANE = laneFor(GEOMETRY_ARENA);
const SEEDS = [1, 7, 42, 99, 1234, 7777];

// ═══════════════════════════════════════════════════════════════════════════
// THE COURSE — a level is a line, not a room.
// ═══════════════════════════════════════════════════════════════════════════
//
// WHAT THESE TESTS REPLACE.
//
// The previous theory built twelve enclosed CHAMBERS per act: every form had a
// floor, a ceiling, four walls and a decorative pier. Measured, `geometryFor`
// returned 18 pieces with no start, no goal and no route — a ladder of eight
// identical plinths up the left edge of a box. A player was dropped in the
// middle and asked to survive.
//
// These tests pin the four properties that make a course a course, so the
// theory cannot silently regress into an arena again.

test('every level of every act builds a LEGAL course, on every seed', () => {
  // Recorded, not aspirational. Before the chain solver was rewritten this was
  // 0 of 12: the builder spread nodes evenly and then could not find a legal
  // rise to fit the gaps it had already committed to.
  const failures = [];
  let built = 0;
  for (const seed of SEEDS) {
    for (let local = 1; local <= 12; local += 1) {
      const course = buildCourse(seed, LANE, local);
      const problems = courseProblems(course);
      built += 1;
      if (problems.length) failures.push(`${seed}/${local}: ${problems.join('; ')}`);
    }
  }
  assert.deepEqual(failures, [], `${failures.length} of ${built} courses are illegal`);
  assert.equal(built, 72);
});

test('a course is ORIENTED: it starts at one edge and ends at the other', () => {
  // The property the chamber theory did not have. A room with a floor, a
  // ceiling and four walls has no direction; the eye cannot see where "on" is.
  // A course's start is left, its goal is right, and the distance between them
  // is most of the lane.
  for (let local = 1; local <= 12; local += 1) {
    const c = buildCourse(7, LANE, local);
    const forward = c.goal.x - c.start.x;
    assert.ok(forward > HOP * 2, `L${local} goal is only ${Math.round(forward)}px forward of the start`);
    // A course is authored in its OWN box, centred on the spawn — not across
    // the arena. The arena is 4 440 px wide and the room lens shows ~830 of it,
    // so spreading a course across the full lane is what made the furniture
    // render as hairlines at the edge of the screen.
    assert.ok(forward > COURSE_W * 0.6,
      `L${local} crosses only ${Math.round(forward)}px of a ${COURSE_W}px course`);
    // The start is at the box's left edge and the goal at its right, within a
    // pad. The box is centred on x = 0, so the course straddles the spawn.
    assert.ok(Math.abs(c.start.x + COURSE_W / 2) < 420, `L${local} start is not at the box's left edge`);
    assert.ok(Math.abs(c.goal.x - COURSE_W / 2) < 420, `L${local} goal is not at the box's right edge`);
  }
});

test('a course is CHAINED: every hop is inside the shipped reach envelope', () => {
  // The numbers are the physics, not a preference:
  //   a climbing hop carries 512 px, a flat hop 896, a descent 960.
  // A hop outside those is a hole in the course, and this is the test that
  // caught 912 px final jumps surviving every other clamp.
  for (let local = 1; local <= 12; local += 1) {
    const c = buildCourse(7, LANE, local);
    const n = c.nodes;
    for (let i = 1; i < n.length; i += 1) {
      const rise = n[i - 1].top - n[i].top;
      const gap = n[i].x - (n[i - 1].x + n[i - 1].w);
      assert.ok(gap >= 0, `L${local} hop ${i} overlaps`);
      assert.ok(hopLegal(rise, gap),
        `L${local} hop ${i}: rise ${rise} over gap ${gap} is outside the envelope`);
    }
  }
});

test('the reach envelope agrees with the physics constants it claims to read', () => {
  // If HOP ever moves, the course tables must move with it. This is the guard
  // that keeps `REACH` from silently becoming a copy of an old number.
  assert.equal(REACH.up1.rise, HOP);
  assert.equal(REACH.up2.rise, HOP * 2);
  assert.equal(REACH.flat.rise, 0);
  // A flat hop must out-reach a climbing hop: carrying a rise always costs run.
  assert.ok(REACH.flat.maxRun > REACH.up1.maxRun);
  assert.ok(REACH.up1.maxRun > REACH.up2.maxRun);
  // And the grader must never call a climb "EASY".
  assert.equal(gradeOfHop(HOP * 2, 100), 'SOLID');
  assert.equal(gradeOfHop(HOP, 100), 'SOLID');
});

test('every course has real elevation, and later levels reach higher', () => {
  // THIS TEST USED TO ASSERT MONOTONE GROWTH — each level climbing at least as
  // much as the one before. That invariant is gone on purpose: P4 gave the
  // builder six shape profiles, and an ARCH at level 6 legitimately reaches less
  // height than a TERRACE at level 5, because its shape is a hill rather than a
  // ramp. Pinning monotonicity would pin the one-silhouette world the shapes
  // exist to replace.
  //
  // What still has to be true:
  //   - every course goes up at least a full hop (a flat course is not a course);
  //   - the act still reaches higher at its end than its start;
  //   - and the act uses more than one silhouette.
  for (let local = 1; local <= 12; local += 1) {
    const c = buildCourse(7, LANE, local);
    const tops = c.nodes.map((n) => n.top);
    const climb = Math.max(...tops) - Math.min(...tops);
    assert.ok(climb >= HOP, `L${local} never climbs a full hop (climb ${climb}px)`);
  }

  const climbOf = (c) => Math.max(...c.nodes.map((n) => n.top)) - Math.min(...c.nodes.map((n) => n.top));
  const first = buildCourse(7, LANE, 1);
  const last = buildCourse(7, LANE, 12);
  assert.ok(climbOf(last) > climbOf(first),
    `L12 climbs ${climbOf(last)}px against L1's ${climbOf(first)}px`);

  // The silhouette really varies across the act.
  const shapes = new Set();
  for (let local = 1; local <= 12; local += 1) {
    shapes.add(buildCourse(7, LANE, local).nodes.map((n) => n.top).join(','));
  }
  assert.ok(shapes.size >= 4,
    `the act draws only ${shapes.size} distinct silhouettes; the shape profiles are not reaching the builder`);
});

test('every level GATES its goal behind the element it is about', () => {
  // The user's ask: "new elements each 2 level after". An element is only a
  // verb if the course cannot be finished without it, so every level after the
  // first two carries a gate built from its own element.
  for (let local = 3; local <= 12; local += 1) {
    const c = buildCourse(7, LANE, local);
    assert.ok(c.gate.pieces.length > 0, `L${local} (${c.element.id}) has no gate`);
    assert.notEqual(c.gate.kind, 'none', `L${local} (${c.element.id}) is ungated`);
    // The gate is built from a REAL kit tag, never a label the kit cannot make.
    for (const p of c.gate.pieces) {
      assert.ok(['roof', 'plinth', 'spring', 'cutter'].includes(p.tag),
        `L${local} gate uses tag "${p.tag}", which is not a kit piece`);
    }
  }
});

test('the element cadence is one new verb every two levels', () => {
  // Levels 1-2 spine, 3-4 rail, 5-6 launch, 7-8 shelf, 9-10 hazard, 11-12
  // crucible. Exactly two levels per element, in order, never skipping.
  const expected = ['spine', 'spine', 'rail', 'rail', 'launch', 'launch',
    'shelf', 'shelf', 'hazard', 'hazard', 'crucible', 'crucible'];
  const actual = [];
  for (let local = 1; local <= 12; local += 1) actual.push(elementAt(local).id);
  assert.deepEqual(actual, expected);
  // THE VOCABULARY ONLY EVER GROWS. A level 9 must still be allowed to use the
  // rail it learned at 3; forgetting a verb would make the act unreadable.
  for (let local = 2; local <= 12; local += 1) {
    const before = vocabularyAt(local - 1).map((e) => e.id);
    const now = vocabularyAt(local).map((e) => e.id);
    for (const id of before) assert.ok(now.includes(id), `L${local} forgot the ${id} it had learned`);
  }
  assert.equal(vocabularyAt(1).length, 1);
  assert.equal(vocabularyAt(12).length, ELEMENTS.length);
});

test('the course is deterministic: same seed, same course, and seeds differ', () => {
  // Level authoring must never call Math.random, or a level cannot be replayed,
  // screenshotted or reviewed.
  for (let local = 1; local <= 12; local += 1) {
    const a = buildCourse(7, LANE, local), b = buildCourse(7, LANE, local);
    assert.deepEqual(a.pieces.map((p) => [p.x, p.y, p.w, p.h]),
      b.pieces.map((p) => [p.x, p.y, p.w, p.h]));
  }
  // Two seeds must not produce the same line, or the seed is decorative.
  const one = buildCourse(1, LANE, 6), two = buildCourse(99, LANE, 6);
  const shapeOf = (c) => c.nodes.map((n) => `${n.w}`).join(':');
  assert.notEqual(shapeOf(one), shapeOf(two), 'two seeds built an identical course');
});

test('platforms are small and the air between them is most of the level', () => {
  // THE NUMBER THAT MADE THE SOLVER REWRITE NECESSARY. With 252-336 px
  // platforms, a 5-hop chain spent 1440 px of the 4080 px lane on solid ground,
  // and there was not enough room left to place legal gaps at all.
  //
  // A parkour course is mostly AIR. This test pins that, so a later "make the
  // platforms friendlier" change cannot quietly eat the course.
  for (let local = 1; local <= 12; local += 1) {
    const c = buildCourse(7, LANE, local);
    const solid = c.nodes.reduce((sum, n) => sum + n.w, 0);
    const usable = LANE.w - EDGE_MARGIN * 2;
    const airShare = (usable - solid) / usable;
    assert.ok(airShare > 0.55,
      `L${local} is only ${(airShare * 100).toFixed(0)}% air; a course needs more than 55%`);
    for (const n of c.nodes) {
      assert.ok(n.w <= 720, `L${local} has a ${n.w}px platform, wider than the goal pad is allowed`);
    }
  }
});

test('no course piece cross the lane edge margin', () => {
  // G3's dead band, applied to the course. A landing that touches the edge is
  // a body the cube can pin itself against and climb out of the arena.
  for (const seed of SEEDS) {
    for (let local = 1; local <= 12; local += 1) {
      const c = buildCourse(seed, LANE, local);
      for (const p of c.pieces) {
        assert.ok(p.x >= -COURSE_W / 2 - 1,
          `seed ${seed} L${local}: ${p.tag} at x ${p.x} is left of the course box`);
        assert.ok(p.x + p.w <= COURSE_W / 2 + 1,
          `seed ${seed} L${local}: ${p.tag} ends at ${p.x + p.w}, past the course box`);
      }
    }
  }
});

test('the twelve levels are twelve different courses', () => {
  // The whole point of the redesign. The chamber theory produced rooms that
  // were 95% one value band and visually identical at IoU 0.80 (measured:
  // only 32 visually distinct rooms were reachable from 12 forms). A course
  // differs by its LINE, so this compares node positions directly.
  const signatures = new Set();
  for (let local = 1; local <= 12; local += 1) {
    const c = buildCourse(7, LANE, local);
    signatures.add(c.nodes.map((n) => `${n.x}:${n.top}:${n.w}`).join('|'));
  }
  assert.equal(signatures.size, 12, 'two levels of the act are the same course');
});

test('a course is a RHYTHM: no hop is a stray outlier beside its neighbours', () => {
  // ── WHY THIS IS A GATE AND NOT A PREFERENCE ─────────────────────────────
  //
  // Measured on the shipped builder before this check existed, seed 11 level 1:
  // gaps of 304, 224, 224, 592. Every hop was legal — inside its reach
  // envelope, no overlap, inside the lane — and the route still read as a
  // scatter of floating blocks rather than a course.
  //
  // The reason is that a player judges a gap by comparison. A 2.6x spread means
  // the long jump is not a HARDER version of the short one, it is an unrelated
  // distance with no step-up, and the eye reads the chain as arbitrary.
  //
  // A fence at 1.8x is loose enough for a course to have a personality (climbs
  // shorter than runs) and tight enough that the chain reads as designed.
  const LANE = { x: -1400, y: -1200, w: 2800, h: 2000 };
  const offenders = [];
  for (const seed of [1, 7, 42, 99, 1234, 7777]) {
    for (let local = 1; local <= 12; local += 1) {
      const course = buildCourse(seed, LANE, local, {});
      const gaps = course.nodes.slice(1).map((n, i) => n.x - (course.nodes[i].x + course.nodes[i].w));
      const spread = Math.max(...gaps) / Math.min(...gaps);
      if (!(spread <= 1.8)) offenders.push(`seed ${seed} level ${local}: ${gaps.join(',')} = ${spread.toFixed(2)}x`);
    }
  }
  assert.deepEqual(offenders, [], `hops with no relationship to their neighbours:\n${offenders.join('\n')}`);
});

test('every course ends on a landing, and the goal pad still fits the box', () => {
  // The goal pad is anchored to the box edge, so it is the piece most likely to
  // be silently squeezed to nothing or pushed outside the lane by a change to
  // the gap budget. Both failure modes are invisible in a legality check that
  // only looks at hops.
  for (const seed of [1, 7, 42, 99]) {
    for (let local = 1; local <= 12; local += 1) {
      const course = buildCourse(seed, { x: -1400, y: -1200, w: 2800, h: 2000 }, local, {});
      const goal = course.nodes[course.nodes.length - 1];
      assert.ok(goal.w >= 288, `seed ${seed} level ${local}: goal pad is ${goal.w}px, too small to land on`);
      assert.ok(goal.x + goal.w <= 1400, `seed ${seed} level ${local}: goal pad ends at ${goal.x + goal.w}, past the box`);
    }
  }
});
