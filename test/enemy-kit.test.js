import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ATTACKS, ROTATION, FULL_ROTATION, COUNTERPLAYS, VERB_MAX, MIN_TELL, ENTERING_TELL,
  FULL_SCREEN_TELL, MAX_DAMAGE, validateAttack, validateKit, attacksFor,
  nextAttack, warningOf, durationOf, intentBand, recoveryTell, verbsFor,
} from '../src/enemy-kit.js';
import {
  canOpenWindUp, isDuplicateStart, turnBudget, turnWindow, surgeAllowed,
  auditTrace, PILE_LIMIT, PILE_RADIUS, DUPLICATE_TICKS, DUPLICATE_RADIUS, ENTRY_GRACE,
} from '../src/fairness.js';

const body = (over = {}) => ({
  id: 'e1', kind: 'fang', mode: 'tell', attackId: 'rush', x: 0, y: 0, r: 33, ...over,
});

test('the kit is well formed: every record passes the constitution', () => {
  const problems = validateKit();
  assert.deepEqual(problems, [], problems.join('\n'));
  // The table must cover the roster, or the validator is proving nothing:
  // CHUNK 5: thirteen kinds (the 9 originals + lobber, snare, mirror, warden),
  // at least two verbs each (the warden has four), 29 records.
  const kinds = Object.keys(ROTATION).length;
  assert.equal(kinds, 13, 'the roster is thirteen kinds');
  assert.equal(Object.keys(ATTACKS).length, 29, 'the kit is 29 records');
  assert.ok(Object.keys(ATTACKS).length >= kinds * 2, `only ${Object.keys(ATTACKS).length} attacks`);
  // Every kind must have a second verb available, even where the base rotation
  // does not use it yet.
  for (const kind of Object.keys(ROTATION)) {
    assert.ok(FULL_ROTATION[kind].length >= 2, `${kind} has no second verb`);
  }
});

test('F1: a damaging attack is announced for its whole minimum, by sighting', () => {
  for (const a of Object.values(ATTACKS)) {
    if (!a.damaging) continue;
    const floor = a.fullScreen ? FULL_SCREEN_TELL : a.entering ? ENTERING_TELL : MIN_TELL;
    assert.ok(a.tell >= floor, `${a.id}: tell ${a.tell} < ${floor}`);
    assert.ok(a.active >= 1, `${a.id}: no active window`);
  }
  // The rule has teeth: a one-tick tell is refused.
  const bad = { ...ATTACKS.slam, id: 'cheap', tell: 1, counter: ['dodge'] };
  assert.ok(validateAttack(bad).some((p) => /tell 1 < 20/.test(p)));
});

test('F6: no attack deals more than one damage, and a rejected one says so', () => {
  for (const a of Object.values(ATTACKS)) assert.ok(a.damage <= MAX_DAMAGE, `${a.id} deals ${a.damage}`);
  const greedy = { ...ATTACKS.slam, damage: 2 };
  assert.ok(validateAttack(greedy).some((p) => /exceeds 1/.test(p)));
});

test('F10: every attack names a counterplay the player can actually perform', () => {
  for (const a of Object.values(ATTACKS)) {
    assert.ok(a.counter.length, `${a.id} names no counterplay`);
    for (const c of a.counter) assert.ok(COUNTERPLAYS[c], `${a.id}: ${c} is not a real answer`);
  }
  const mute = { ...ATTACKS.slam, counter: [] };
  assert.ok(validateAttack(mute).some((p) => /no counterplay/.test(p)));
  const nonsense = { ...ATTACKS.slam, counter: ['wish'] };
  assert.ok(validateAttack(nonsense).some((p) => /unknown counterplay/.test(p)));
});

test('the full rotation gives every kind two verbs (three for the boss) and never repeats', () => {
  for (const [kind, row] of Object.entries(FULL_ROTATION)) {
    assert.ok(row.length >= 2, `${kind} has only ${row.length} verb(s)`);
    assert.equal(new Set(row).size, row.length, `${kind} repeats a verb`);
    const walked = [];
    let last = null;
    for (let i = 0; i < row.length; i++) {
      const a = nextAttack(kind, last, true);
      walked.push(a.verb);
      last = a.id;
    }
    assert.deepEqual(walked, verbsFor(kind, true), `${kind} rotation walks ${walked}`);
    // The boss's three verbs must cycle, not alternate.
    if (kind === 'monolith') assert.equal(new Set(walked).size, 3);
  }
  assert.equal(nextAttack('fang', 'feint', true).id, 'rush', 'the rotation wraps');
  // The base rotation is a prefix: a scene that turns the extras on must not
  // change which verb a kind OPENS with.
  for (const kind of Object.keys(ROTATION)) {
    assert.deepEqual(ROTATION[kind], FULL_ROTATION[kind].slice(0, ROTATION[kind].length), kind);
  }
});

test('every verb fits the intent band, which is 8 characters wide', () => {
  for (const a of Object.values(ATTACKS)) {
    assert.ok(a.verb.length <= VERB_MAX, `${a.id}: "${a.verb}"`);
    assert.equal(a.verb, a.verb.toUpperCase(), `${a.id}: the band prints uppercase`);
  }
});

test('the timing law is honest about what the player gets', () => {
  // A stance change is announced but harmless, and it is labelled as such.
  for (const id of ['feint', 'shed', 'brace', 'reverse', 'regard']) {
    assert.equal(ATTACKS[id].damaging, false, `${id} must not be able to hurt`);
  }
  // Warning is tell+lock, and it is never shorter than the tell alone.
  for (const a of Object.values(ATTACKS)) assert.ok(warningOf(a) >= a.tell);
  // Duration is the sum of the four phases.
  const slam = ATTACKS.slam;
  assert.equal(durationOf(slam), slam.tell + slam.lock + slam.active + slam.recover);
});

test('F3: a third wind-up on the player is refused, and a distant one is not counted', () => {
  const player = { x: 0, y: 0 };
  const two = [{ ...body({ id: 'a' }), x: 100 }, { ...body({ id: 'b' }), x: -100 }];
  // Two already on the player: the third is deferred.
  assert.equal(canOpenWindUp(body({ id: 'c' }), two, player), false);
  // One of them is far away: it is not part of this dodge, so the wind-up is fine.
  assert.equal(canOpenWindUp(body({ id: 'c' }), [{ ...body({ id: 'a' }), x: 100 }, { ...body({ id: 'b' }), x: 9000 }], player), true);
  // An idle body never counts, however close it stands.
  assert.equal(canOpenWindUp(body({ id: 'c' }), [{ ...body({ id: 'a' }), mode: 'idle', x: 10 }, { ...body({ id: 'b' }), mode: 'idle', x: 20 }], player), true);
  // The limit is 2 and the radius is 420, by definition.
  assert.equal(PILE_LIMIT, 2);
  assert.equal(PILE_RADIUS, 420);
});

test('F4: the same attack cannot open twice in the same 18-tick window nearby', () => {
  const clock = 100;
  const first = body({ id: 'a', x: 0, startedAt: clock });
  const second = body({ id: 'b', x: 120 });
  assert.equal(isDuplicateStart(second, [first], clock), true);
  // A different verb is a different read, so it is allowed.
  assert.equal(isDuplicateStart({ ...second, attackId: 'feint' }, [first], clock + 4), false);
  // Far apart, the two are separate fights.
  assert.equal(isDuplicateStart({ ...second, x: 900 }, [first], clock + 4), false);
  // Long enough apart, the second is a new wave.
  assert.equal(isDuplicateStart(second, [first], clock + DUPLICATE_TICKS), false);
  assert.equal(DUPLICATE_RADIUS, 520);
});

test('the turn budget grows with the level instead of a cadence that shrinks', () => {
  assert.equal(turnBudget(1), 1);
  assert.equal(turnBudget(4), 1);
  assert.equal(turnBudget(5), 2);
  assert.equal(turnBudget(9), 3);
  assert.equal(turnBudget(12), 3);
  assert.ok(turnWindow(1) > turnWindow(12), 'the window tightens, it never vanishes');
  assert.equal(turnWindow(12), 60);
  // F11
  assert.equal(surgeAllowed(100, 100 + ENTRY_GRACE - 1), false);
  assert.equal(surgeAllowed(100, 100 + ENTRY_GRACE), true);
  assert.equal(surgeAllowed(null, 5), true);
});

test('the intent band exists only while a body is winding up, and carries the verb', () => {
  const band = intentBand(body({ x: 40, y: 60, r: 30 }));
  assert.equal(band.text, 'RUSH');
  assert.equal(band.attackId, 'rush');
  assert.equal(band.lethal, true);
  assert.ok(band.y < 60, 'the band sits above the body');
  // Lock is the frozen end of the same tell, so it also shows.
  assert.ok(intentBand(body({ mode: 'lock' })));
  // Idle and recovery do not: there is nothing to announce.
  assert.equal(intentBand(body({ mode: 'idle' })), null);
  assert.equal(intentBand(body({ mode: 'recover' })), null);
  // A stance change speaks in a non-lethal voice, which is the readable
  // difference between "this will hurt you" and "watch me".
  assert.equal(intentBand(body({ attackId: 'feint' })).lethal, false);
});

test('recovery is readable: a punish window reports how much of it is left', () => {
  assert.equal(recoveryTell(body({ mode: 'tell' })), null);
  assert.equal(recoveryTell(body({ mode: 'recover', clock: 0 })), null);
  const slam = ATTACKS.slam;
  const half = recoveryTell(body({ mode: 'recover', attackId: 'slam', clock: slam.recover / 2 }));
  assert.equal(half, 0.5);
  assert.equal(recoveryTell(body({ mode: 'recover', attackId: 'slam', clock: slam.recover })), 1);
});

test('F12: the trace audit names any hit whose source was never on screen', () => {
  const frame = (over) => ({ tick: 1, bodies: [], ...over });
  const clean = auditTrace([
    frame({ hit: { sourceId: 'a' }, bodies: [{ id: 'a', kind: 'fang' }] }),
  ], { onScreen: () => true });
  assert.deepEqual(clean, []);
  const blind = auditTrace([
    frame({ tick: 40, hit: { sourceId: 'a' }, bodies: [{ id: 'a', kind: 'fang' }] }),
  ], { onScreen: () => false });
  assert.equal(blind.length, 1);
  assert.match(blind[0], /fang hit while off-screen/);
  // An unidentifiable source is also a failure: the player can never learn it.
  const orphan = auditTrace([frame({ hit: { sourceId: 'ghost' }, bodies: [] })]);
  assert.match(orphan[0], /unknown source ghost/);
});

test('attacksFor returns records in rotation order with the right owner', () => {
  for (const kind of Object.keys(ROTATION)) {
    const row = attacksFor(kind);
    assert.equal(row.length, ROTATION[kind].length);
    for (const a of row) assert.equal(a.owner, kind);
  }
  assert.deepEqual(attacksFor('nonexistent'), []);
});

test('the existing roster is covered: every TYPES kind owns attacks', async () => {
  const { TYPES } = await import('../src/shapes.js');
  for (const kind of Object.keys(TYPES)) {
    assert.ok(ROTATION[kind], `${kind} has no verbs in the kit`);
    assert.ok(attacksFor(kind, true).length >= 2, `${kind} has fewer than two verbs`);
  }
});

test('the intent band cannot lie: the art\'s lethality map is the kit\'s', async () => {
  const engine = await import('../src/art/splatr-art-engine.js');
  // The art engine keeps a frozen map of which verbs can hurt, because it must
  // not take a runtime dependency on the simulation. If that map disagreed with
  // the kit, a `feint` could be painted as lethal (or worse, a real attack
  // painted as harmless), so the two are compared here.
  const map = engine.ART_ATTACK_LETHAL;
  assert.ok(map, 'the art engine exposes its lethality map');
  assert.deepEqual(Object.keys(map).sort(), Object.keys(ATTACKS).sort());
  for (const [id, a] of Object.entries(ATTACKS)) {
    assert.equal(map[id], a.damaging, `${id}: art says ${map[id]}, kit says ${a.damaging}`);
  }
});

test('F3/F4 hold in the live simulation over 10 seeds (the chunk 4 exit test)', async () => {
  const { createRun } = await import('../src/run.js');
  let samples = 0, worstPile = 0, pileBreaches = 0, duplicateBreaches = 0;
  for (let seed = 1; seed <= 10; seed += 1) {
    const run = createRun(seed, () => {}, { waveMode: true, continuous: true, postRewards: false });
    try {
      Object.assign(run.state, { phase: 'playing', opening: null, inputLock: false, stop: 0, invul: 999999 });
      for (let tick = 0; tick < 1400; tick += 1) {
        run.tick();
        // A passive player is the harshest fair-read case: standing still is
        // exactly who pile-on punishes.
        const p = run.world.player.position;
        const winding = [...run.combat.enemies.values()].filter((e) => e.mode === 'tell' || e.mode === 'lock');
        samples += 1;
        const onPlayer = winding.filter((e) => Math.hypot(e.x - p.x, e.y - p.y) <= PILE_RADIUS).length;
        worstPile = Math.max(worstPile, onPlayer);
        if (onPlayer > PILE_LIMIT) pileBreaches += 1;
        const byVerb = new Map();
        for (const e of winding) {
          if (!e.verb) continue;
          if (!byVerb.has(e.verb)) byVerb.set(e.verb, []);
          byVerb.get(e.verb).push(e);
        }
        for (const list of byVerb.values()) {
          for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) {
            const a = list[i], b = list[j];
            if (Math.hypot(a.x - b.x, a.y - b.y) > DUPLICATE_RADIUS) continue;
            if (Math.abs((a.startedAt ?? -1e9) - (b.startedAt ?? 1e9)) < DUPLICATE_TICKS) duplicateBreaches += 1;
          }
        }
      }
    } finally { run.dispose(); }
  }
  assert.ok(samples > 10000, `only ${samples} sampled ticks`);
  assert.equal(pileBreaches, 0, `F3 broken on ${pileBreaches} ticks: ${worstPile} wind-ups on the player`);
  assert.equal(duplicateBreaches, 0, `F4 broken on ${duplicateBreaches} tick-pairs`);
});
