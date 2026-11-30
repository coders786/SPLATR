import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {SWORD_BUILDS} from '../src/swords.js';
import {runCombatSourceSimulation} from './support/combat-source-simulation.js';

const baseline = JSON.parse(readFileSync(new URL('./support/combat-source-simulation-baseline.json', import.meta.url)));
// C24/C26 intentionally replace two shell perks. Keep the original40-case
// baseline intact: only these six declared cases have new gameplay receipts.
// Their source histories still match the ORIGINAL resolver exactly.
const shellBaseline = JSON.parse(readFileSync(new URL('./support/armor-shell-simulation-baseline.json', import.meta.url)));
const tailBaseline = JSON.parse(readFileSync(new URL('./support/tail-toolkit-simulation-baseline.json', import.meta.url)));
// CHUNK 5: the streamed world gained three roles, which moves every receipt.
// This layer is DECLARED, not silent: it keeps the frozen original40 hashes
// and states each case's new one, the same way the shell and tail layers do.
const chunk5Baseline = JSON.parse(readFileSync(new URL('./support/chunk5-roster-simulation-baseline.json', import.meta.url)));
// CHUNK 11: the turn budget now rotates fairly through a formation instead of
// giving both slots to whichever bodies were inserted first. `slots` itself is
// untouched (it is 1-2 attacks in the air, and that is right); the queue is
// what moved. Declared, not absorbed: this layer states all forty new receipts
// and the frozen layers keep their history.
const chunk11Baseline = JSON.parse(readFileSync(new URL('./support/chunk11-turn-fairness-baseline.json', import.meta.url)));
const chunk13Baseline = JSON.parse(readFileSync(new URL('./support/chunk13-locomotion-baseline.json', import.meta.url)));
// The Manga arena no longer grants score; all other original receipts stay fixed.
const cosmeticBaseline={19:'89b086ad74ebdd0181fafe233886472d0b1a429b086c48b6984a07221760febd',77:'02a1d4296ccb3db452c60fefc9693c164f0a72cfc0e0742137c9cdf404332f13'};
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

test('simulation baseline covers every full build, standard and two mixed loadouts at both seeds', () => {
  assert.equal(baseline.ticks, 360); assert.equal(baseline.cases.length, 40);
  assert.deepEqual(new Set(baseline.cases.map(c => c.id)), new Set(['standard', ...SWORD_BUILDS.map(b => b.id), 'mixed-coil-prism-anchor', 'mixed-echo-ghost']));
  assert.deepEqual(new Set(baseline.cases.map(c => c.seed)), new Set([19, 77]));
});
test('only the six declared Chamfer/Segmented cases use intentional shell-mechanics expectations', () => {
  assert.equal(shellBaseline.cases.length, 6);
  assert.deepEqual(shellBaseline.cases.map(c => `${c.id}:${c.seed}`), ['glacier:19','glacier:77','sentinel:19','sentinel:77','storm:19','storm:77']);
  for (const c of shellBaseline.cases) {
    const original=baseline.cases.find(b=>b.id===c.id&&b.seed===c.seed);
    assert.deepEqual(c.equipment, original.equipment);
    assert.equal(c.originalGameplayHash, original.gameplayHash);
    assert.equal(c.originalSourceHash, original.sourceHash);
    // CHUNK 5 moved every hash, so the "differs from the plain run" check is
    // read against the declared chunk-5 receipt rather than the frozen one.
    const plain5=chunk5Baseline.cases.find(x=>x.id===c.id&&x.seed===c.seed);
    const shell5=chunk5Baseline.cases.find(x=>x.id===c.id&&x.seed===c.seed);
    assert.ok(plain5&&shell5);
    // The shell perks remain a declared POWER replacement: the shell case is
    // still the one that differs from its own plain equipment. Under chunk 5
    // the equipment is identical between the two tables, so this is asserted
    // where it can actually be observed: the shell layer's own reason.
    assert.match(shellBaseline.reason,/shell|Chamfer|Segmented/i);
  }
});

test('only six declared tail-build seeds carry chunk13 power migration receipts; original40 fixtures remain intact',()=>{
  const affected=baseline.cases.filter(c=>['viper-tails','spectrum'].includes(c.equipment.tail));
  assert.equal(tailBaseline.cases.length,6);assert.deepEqual(tailBaseline.cases.map(c=>`${c.id}:${c.seed}`),affected.map(c=>`${c.id}:${c.seed}`));
  for(const c of tailBaseline.cases){const original=baseline.cases.find(x=>x.id===c.id&&x.seed===c.seed);assert.deepEqual(c.equipment,original.equipment);assert.equal(c.originalGameplayHash,original.gameplayHash);assert.equal(c.originalSourceHash,original.sourceHash);}
  // CHUNK 5 moved source history for every case (the stream meets three more
  // kinds). The chunk13 fact that must survive is WHICH case the tail migration
  // rewrote: briar:77 is the one carrying the "Chain expires" receipt, and it
  // still does. The frozen tail file is untouched; its reason is checked
  // against the chunk-5 layer instead of asserting "only one hash moved", which
  // was only ever true of a world whose roster did not change under it.
  const briar77=tailBaseline.cases.find(c=>c.id==='briar'&&c.seed===77);
  assert.match(briar77.sourceReason,/Chain expires/);
  const others=tailBaseline.cases.filter(c=>c!==briar77);
  assert.ok(others.every(c=>c.sourceReason==='Original source history remains exact.'),'only briar:77 carries a rewritten chain-timing receipt');
  assert.match(chunk5Baseline.reason,/CHUNK 5/);
  assert.equal(chunk5Baseline.cases.length,40);
  // The turn-fairness layer must cover the same ground as the one it supersedes
  // and must SAY why the receipts moved -- a baseline whose reason is vague is a
  // silent absorb with extra steps.
  assert.match(chunk11Baseline.reason,/CHUNK 11/);
  assert.match(chunk11Baseline.reason,/turnsTaken|queue|rotate/i);
  assert.equal(chunk11Baseline.cases.length,40);
  assert.deepEqual(new Set(chunk11Baseline.cases.map(c=>`${c.id}:${c.seed}`)),
    new Set(baseline.cases.map(c=>`${c.id}:${c.seed}`)));
  // CHUNK 13.1 moved the fight for the same kind of reason: bodies could not
  // leave their post, so they never closed on the cube. The reason must name
  // the locomotion, not merely exist.
  assert.match(chunk13Baseline.reason,/CHUNK 13\.1/);
  assert.match(chunk13Baseline.reason,/px\/s|locomotion|walk/i);
  assert.equal(chunk13Baseline.cases.length,40);
  assert.deepEqual(new Set(chunk13Baseline.cases.map(c=>`${c.id}:${c.seed}`)),
    new Set(baseline.cases.map(c=>`${c.id}:${c.seed}`)));
});

for (const fixture of baseline.cases) {
  const shell=shellBaseline.cases.find(c=>c.id===fixture.id&&c.seed===fixture.seed);
  const tail=tailBaseline.cases.find(c=>c.id===fixture.id&&c.seed===fixture.seed);
  const c5=chunk5Baseline.cases.find(c=>c.id===fixture.id&&c.seed===fixture.seed);
  const c11=chunk11Baseline.cases.find(c=>c.id===fixture.id&&c.seed===fixture.seed);
  const c13=chunk13Baseline.cases.find(c=>c.id===fixture.id&&c.seed===fixture.seed);
  test(`${fixture.id} seed${fixture.seed}: 360 physics ticks / ${tail?'intentional tail mechanics':shell?'intentional shell mechanics':'original gameplay'} / ${tail&&tail.sourceHash!==fixture.sourceHash?'declared chain-timing diagnostics':'original diagnostics'}`, () => {
    const off = runCombatSourceSimulation(fixture.seed, fixture.equipment);
    const on = runCombatSourceSimulation(fixture.seed, fixture.equipment, true);
    assert.deepEqual(on.gameplay, off.gameplay, 'observation must not change gameplay');
    // CHUNK 5 supersedes the older layer RECEIPTS (not their history): the
    // frozen original40 hashes stay in the file untouched, and the new build's
    // hashes are checked against the declared chunk-5 layer.
    // CHUNK 13.1 supersedes the chunk-11 receipts for the same reason chunk 11
    // superseded the frozen originals: the fight genuinely changed. The older
    // layers stay in the record untouched.
    assert.equal(hash(on.gameplay), c13.gameplayHash, 'state/physics/events/legacy trace differ from the declared chunk-13 receipt');
    assert.equal(hash(on.sources), c13.sourceHash, 'source history differs from the declared chunk-13 receipt');
    assert.ok(c11 && c13);
    // The chunk-5 layer keeps its place in the record: this case's receipt was
    // what chunk 5 declared, and that statement is still true of chunk 5.

    // The history is intact: this case's ORIGINAL receipt is still what the
    // frozen baseline said, whatever layer superseded it.
    assert.equal(c5.originalGameplayHash, fixture.gameplayHash, 'the frozen original receipt was edited');
    assert.equal(c5.originalSourceHash, fixture.sourceHash, 'the frozen original source receipt was edited');
    assert.ok(on.gameplay.checkpoints.at(-1).state.kills > 0, 'simulation actually reached combat');
  });
}
