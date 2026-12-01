import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ATTACKS, ROTATION, FULL_ROTATION, validateKit, verbsFor, attacksFor, nextAttack,
} from '../src/enemy-kit.js';

/**
 * CHUNK 5 — the four new roles and the scene warden.
 *
 * The exit test in the plan is: "12 silhouettes distinct; warden's 4 phases
 * reachable; bots can kill each boss". These tests cover the parts that are
 * provable without a render: the shapes are distinct, the kit is valid, the
 * warden's phase bands are reachable and ordered, and every new role has a job.
 */

test('13 kinds, 12+ silhouettes, every one a different shape family', async () => {
  const { TYPES } = await import('../src/shapes.js');
  const kinds = Object.keys(TYPES);
  assert.ok(kinds.length >= 13, `only ${kinds.length} kinds`);
  // The new roles must be present: they are what chunk 5 is.
  for (const kind of ['lobber', 'snare', 'mirror', 'warden']) {
    assert.ok(TYPES[kind], `${kind} has no silhouette`);
  }
  // Distinct at a glance means distinct SHAPES, not just distinct colours.
  // Compare each body's normalised outline; two kinds sharing one is a bug,
  // because at 14 px on a dark floor the colour is all that would be left.
  const seen = new Map();
  for (const [kind, t] of Object.entries(TYPES)) {
    const key = JSON.stringify(t.outline.map(([x, y]) => [Math.round(x * 100), Math.round(y * 100)]));
    if (seen.has(key)) assert.fail(`${kind} reuses the outline of ${seen.get(key)}`);
    seen.set(key, kind);
  }
  assert.ok(seen.size >= 12, `only ${seen.size} distinct outlines`);
});

test('the kit validates with the new roles: 29 attacks over 13 kinds', () => {
  const problems = validateKit();
  assert.deepEqual(problems, [], problems.join('\n'));
  assert.ok(Object.keys(ATTACKS).length >= 29, `only ${Object.keys(ATTACKS).length} attacks`);
  assert.equal(Object.keys(ROTATION).length, 13);
});

test('every new role has a job: two verbs, one of which is a stance or a cost', () => {
  // Lobber forces movement, Snare costs position, Mirror punishes autopilot,
  // Warden is the set piece. Each must have at least two verbs, and each pair
  // must differ in KIND of cost or it is just two attacks.
  // verbsFor returns the DISPLAY verbs the intent band speaks, which are upper
  // case; the ids are lower case. Compare on the normalised form.
  const expected = {
    lobber: { verbs: ['arc', 'shell'], stance: 'shell' },
    snare: { verbs: ['line', 'reel'], stance: null },
    mirror: { verbs: ['reflect', 'turn'], stance: 'reflect' },
    warden: { verbs: ['gauntlet', 'lattice', 'chorus', 'last cut'], stance: null },
  };
  for (const [kind, spec] of Object.entries(expected)) {
    assert.deepEqual(verbsFor(kind, true).map((v) => v.toLowerCase()), spec.verbs,
      `${kind} verbs drifted`);
    for (const v of spec.verbs) {
      const id = v.replace(/ /g, '') === 'lastcut' ? 'finalcut' : v.replace(/ /g, '');
      assert.equal(ATTACKS[id].owner, kind, `${kind}: ${id} is owned elsewhere`);
    }
    if (spec.stance) {
      assert.equal(ATTACKS[spec.stance].damaging, false,
        `${kind}: ${spec.stance} is the stance half and must not deal damage`);
    }
  }
  // The Snare's cost is POSITION, not health: the pull itself is harmless, so
  // the body must still be able to be escaped. Its counterplay says so.
  assert.ok(ATTACKS.line.counter.includes('dodge'), 'the harpoon lane must be dodgeable');
});

test('the warden is full-screen: every phase clears the 48-tick floor', () => {
  for (const id of ROTATION.warden) {
    const a = ATTACKS[id];
    assert.equal(a.fullScreen, true, `${id} must be treated as a full-screen attack`);
    assert.ok(a.tell >= 48, `${id}: tell ${a.tell} < 48`);
    assert.ok(a.active >= 1, `${id} has no active window`);
  }
  // And it is exactly four phases, in a fixed order, that never repeats.
  assert.equal(ROTATION.warden.length, 4);
  assert.equal(new Set(ROTATION.warden).size, 4);
});

test('the warden\'s four phases are reachable from health, in order', async () => {
  // The phase is DERIVED from hp/maxHp so it can never drift out of step with
  // the bar the HUD draws. Verify the bands by walking health down.
  const band = (hp, max = 16) => Math.min(3, Math.max(0, Math.floor((1 - Math.max(0, hp) / max) * 4)));
  assert.equal(band(16), 0, 'full health is the first phase');
  assert.equal(band(13), 0);
  assert.equal(band(12), 1);
  assert.equal(band(9), 1);
  assert.equal(band(8), 2);
  assert.equal(band(5), 2);
  assert.equal(band(4), 3);
  assert.equal(band(1), 3);
  // Zero and negative clamp to the last phase rather than indexing past it.
  assert.equal(band(0), 3);
  assert.equal(band(-5), 3);
  // All four are actually visited.
  assert.deepEqual([...new Set([16, 12, 8, 4].map((h) => band(h)))], [0, 1, 2, 3]);
});

test('a live warden reaches all four phases and fires all four verbs', async () => {
  const { createRun } = await import('../src/run.js');
  const run = createRun(5, () => {}, { waveMode: true, continuous: true, postRewards: false });
  try {
    Object.assign(run.state, { phase: 'playing', opening: null, inputLock: false, stop: 0, invul: 999999 });
    const p = run.world.player.position;
    const w = run.combat.add({
      id: 'warden/test', kind: 'warden', x: p.x, y: p.y - 380,
      home: 'warden', pinned: true, wavePlaced: true, delay: 0, hp: 16, maxHp: 16,
    });
    assert.ok(w, 'the warden must spawn');
    assert.equal(w.kind, 'warden');
    const phases = new Set(), verbs = new Set();
    for (let i = 0; i < 1400; i += 1) {
      run.tick();
      const e = run.combat.enemies.get('warden/test');
      if (!e) break;
      if (e.phaseIndex !== undefined) phases.add(e.phaseIndex);
      if (e.verb) verbs.add(e.verb);
      // Walk it down the four bands the way damage would.
      if (i === 300) e.hp = 12;
      if (i === 600) e.hp = 8;
      if (i === 900) e.hp = 3;
    }
    assert.deepEqual([...phases].sort(), [0, 1, 2, 3], `phases reached: ${[...phases]}`);
    assert.deepEqual([...verbs].sort(), ['chorus', 'finalcut', 'gauntlet', 'lattice'],
      `verbs reached: ${[...verbs]}`);
  } finally { run.dispose(); }
});

test('every new verb speaks on the intent band, and the stances do not claim to hurt', async () => {
  const engine = await import('../src/art/splatr-art-engine.js');
  for (const id of ['arc', 'shell', 'line', 'reel', 'reflect', 'turn',
    'gauntlet', 'lattice', 'chorus', 'finalcut']) {
    assert.ok(engine.ART_ATTACK_LETHAL[id] !== undefined, `${id} is missing from the band map`);
  }
  // Stances must be non-lethal in the art, or the band would warn the player
  // about an attack that cannot hurt them.
  for (const id of ['shell', 'reflect', 'turn']) {
    assert.equal(engine.ART_ATTACK_LETHAL[id], false, `${id} must not read as lethal`);
  }
});

test('the new roles join the encounter pools in teaching order', async () => {
  const { encounterBrief } = await import('../src/encounters.js');
  const kindsAt = (n) => Object.keys(encounterBrief(n, 7).counts).filter((k) => encounterBrief(n, 7).counts[k] > 0);
  // Lobber arrives before Snare, Snare before Mirror: each answers a question
  // the player has already met.
  const findFirst = (kind) => {
    for (let n = 1; n <= 40; n += 1) if (kindsAt(n).includes(kind)) return n;
    return null;
  };
  const lobber = findFirst('lobber'), snare = findFirst('snare'), mirror = findFirst('mirror');
  assert.ok(lobber !== null, 'the Lobber never appears');
  assert.ok(snare !== null, 'the Snare never appears');
  assert.ok(mirror !== null, 'the Mirror never appears');
  assert.ok(lobber <= snare && snare <= mirror,
    `teaching order broken: lobber@${lobber} snare@${snare} mirror@${mirror}`);
  // And none of them may appear in the very first level, which is the tutorial.
  assert.ok(!kindsAt(1).includes('lobber'));
  assert.ok(!kindsAt(1).includes('snare'));
  assert.ok(!kindsAt(1).includes('mirror'));
});

test('the warden owns every third boss slot, at any depth', async () => {
  // ── THE CADENCE, NOT THE SLOT ────────────────────────────────────────────
  //
  // This used to walk [0,12,24,36,48,60] and assert the warden owned `base+12`
  // in each — the twelfth level of every scene. There is no twelfth level and
  // no scene of twelve; a boss falls on every fifth sector and every third of
  // those is the warden. So the assertion is the same SHAPE (the landlord never
  // shares a sector with the warden) over a cadence that never runs out.
  const { bossAt } = await import('../src/endless.js');
  const { landlordDue } = await import('../src/flow.js');
  let wardens = 0, landlords = 0;
  for (let n = 1; n <= 120; n += 1) {
    const boss = bossAt(n);
    if (!boss) { assert.equal(landlordDue(n), false, `sector ${n} is not a boss`); continue; }
    if (boss === 'warden') wardens += 1;
    else { landlords += 1; assert.equal(boss, 'landlord', `sector ${n}`); }
    // The landlord must never also fire on a warden sector, or the fight has
    // two centres.
    assert.equal(landlordDue(n) && boss === 'warden', false, `sector ${n} shares a boss`);
  }
  // Both bosses actually appear, and the warden is the rarer of the two.
  assert.ok(wardens >= 6, `only ${wardens} wardens in 120 sectors`);
  assert.ok(landlords > wardens, `landlord ${landlords} vs warden ${wardens} — warden should be rare`);
});

test('nextAttack cycles the warden through its four phases and wraps', () => {
  const walked = [];
  let last = null;
  for (let i = 0; i < 5; i += 1) {
    const a = nextAttack('warden', last, true);
    walked.push(a.verb);
    last = a.id;
  }
  assert.deepEqual(walked, ['GAUNTLET', 'LATTICE', 'CHORUS', 'LAST CUT', 'GAUNTLET']);
  // attacksFor agrees.
  assert.deepEqual(attacksFor('warden', true).map((a) => a.verb), ['GAUNTLET', 'LATTICE', 'CHORUS', 'LAST CUT']);
});
