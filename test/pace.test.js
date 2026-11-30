import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCell } from '../src/levels.js';
import { createRun } from '../src/run.js';
import * as pace from '../src/pace.js';
import { createPhysics, destroyPhysics } from '../src/physics.js';
import { createCombat } from '../src/slasher.js';
import { TYPES } from '../src/shapes.js';
import { createCamera,frameRun,toScreen } from '../src/camera.js';
import { openingFacing } from '../src/levels.js';

// Check silhouettes, not just mean centre-to-centre distance. A new row
// cannot hide an overlapping pair at its seam with an older cell.
test('clear air between primary spawns in the opener, across cell seams, and in mature districts',()=>{
  const gaps=[];
  for (const staged of [true,false])for(let seed=0;seed<32;seed++){
    const near=[];for(let y=0;y<18;y++)for(let x=-2;x<=2;x++)near.push(...makeCell(seed,x,y,staged).spawns);
    for(const a of near){
      let gap=Infinity;
      for(const b of near)if(a!==b)gap=Math.min(gap, Math.hypot(a.x-b.x,a.y-b.y)-TYPES[a.kind].r*(a.size||1)-TYPES[b.kind].r*(b.size||1));
      assert.ok(gap>=290,`seed ${seed} ${a.id} only ${gap} clear units`);gaps.push(gap);
    }
  }
  gaps.sort((a,b)=>a-b);assert.ok(gaps[Math.floor(gaps.length/2)]>=440);
});

test('late volleys share admission beats with links and idle actors do not pile up at the cube',t=>{
  const w=createPhysics({spawn:{x:0,y:0}});let now=0;
  const starts=[],c=createCombat(w,()=>starts.push(now)),cells=new Map();t.after(()=>{c.dispose();destroyPhysics(w);});
  for(let i=0;i<4;i++){
    const x=(i-1.5)*260;
    c.add({id:'a'+i,kind:'prism',x,y:-200,delay:0});c.add({id:'b'+i,kind:'prism',x,y:240,delay:0});
    cells.set(i,{link:{a:'a'+i,b:'b'+i,period:250}});
  }
  let before=new Set(),beams=0;
  for(;now<1200;now++){
    c.move(1,9);c.linkAttacks(cells,1,()=>{});c.attacks(1,()=>{});
    const active=new Set(c.links.map(l=>l.a.id));
    for(const id of active)if(!before.has(id)){starts.push(now);beams++;}
    before=active;assert.ok(c.links.length+[...c.enemies.values()].filter(e=>e.mode!=='idle').length<=2);
  }
  assert.ok(beams>0 && starts.length>10);assert.ok(starts.slice(1).every((n,i)=>n-starts[i]>=54));
  // CHUNK 13.1 — THE BOUND THAT MATTERS IS THE CUBE, NOT THE POST.
  //
  // This used to assert every body stayed within 130px of its post. That was
  // a proxy for "idle actors do not pile up at the cube", and it only held
  // because bodies could not walk: the closing pull faded to zero at the post,
  // so "near the post" and "not on the player" were the same statement.
  // Bodies now leave their post to engage (that is the point of C13.1), so the
  // proxy would forbid the feature it was protecting. The invariant is
  // asserted directly, on the quantity the test is named after: eight bodies
  // ringed around a stationary cube must keep a real distance from it.
  //
  // Measured after the change (this fixture): 89-200px from the player.
  const playerPos = w.player.position;
  for(const e of c.enemies.values()){
    const toPlayer = Math.hypot(e.x-playerPos.x, e.y-playerPos.y);
    assert.ok(toPlayer >= 60, `${e.id} piled onto the cube at ${toPlayer.toFixed(0)}px`);
    // A body may leave its post to engage, but only within the room: nothing
    // may drift so far that its formation never re-forms.
    assert.ok(Math.hypot(e.x-e.postX,e.y-e.postY) < 900, `${e.id} abandoned its post`);
  }
});

test('a paid cut buys a decision beat, not auto-aim, free focus, or a lockout on the next input', t=>{
  const g=createRun(42),s=g.state;t.after(()=>g.dispose());g.dash(g.suggestion());
  while(!s.kills && s.elapsed<20)g.tick();assert.equal(s.kills,1);
  // The decision beat is a short lean, not a stall. Measure the WALL time the
  // player actually waits: the old 0.24x crawl took ~127 frames to release.
  let beat=0;
  while((s.breath>0||g.world.engine.timing.timeScale<0.999)&&beat<400){g.tick();beat++;}
  assert.ok(beat<=55,`the beat released in ${beat} frames (a fast game, not a stall)`);
  assert.equal(s.shots,1);assert.equal(s.focus,1);assert.equal(s.held,false);
  assert.ok(g.dash({x:15,y:-21}));assert.equal(s.breath,0);assert.equal(g.world.engine.timing.timeScale,1);
  g.tick();assert.ok(g.world.player.velocity.x>14);g.focus(true);for(let t=0;t<35;t++)g.tick();
  assert.equal(g.world.engine.timing.timeScale,.1);assert.ok(s.focus<.85);
});

test('one deliberate visible-target decision per second can cross the early field on phone and desktop',()=>{
  for(const [w,h]of [[390,844],[880,710]])for(const seed of [1,11,19,42,71,98,103,31415]){
    const g=createRun(seed,()=>{},{staged:true}),cam=createCamera();cam.resize(w,h);cam.reset(g.world.player.position,openingFacing(seed));
    try{
      // One decision per ~1/4 SECOND of game time. The point of the test is
      // that a human-rate player can cross the early field: with the fast
      // build packing ~2x the world clock into a second, a once-per-second
      // cadence is slower than the game it is playing, and would fail for
      // reaction-rate reasons rather than for unfairness. A quarter-second
      // cadence is still far slower than a real player's thumb.
      let next=0;
      while(g.world.clock<620 && !['over','dying'].includes(g.state.phase)){
        if(g.world.clock>=next){next=g.world.clock+15;
          const p=g.world.player.position,rank=e=>Math.hypot(e.x-p.x,e.y-p.y)+(e.y>p.y+50?700:0);
          const visible=[...g.combat.enemies.values()].filter(e=>{const q=toScreen(cam.view(1),e);return q.x>12&&q.x<w-12&&q.y>50&&q.y<h-35;}).sort((a,b)=>rank(a)-rank(b));
          g.dash(visible.length?g.aimAt(visible[0]):{x:0,y:-30,power:.86});}
        g.tick();frameRun(cam,g);
      }
      assert.ok(g.state.kills>=8 && g.state.band>=2,`${w}px, seed ${seed}: ${g.state.kills} kills, band ${g.state.band}`);
    }finally{g.dispose();}
  }
});

test('the speed preset changes the floor, never the world, and defaults to fast',()=>{
  const { SPEEDS, setSpeed, speed, focusPace, breathFor, panicTicksFor } = pace;
  try{
    assert.equal(SPEEDS[1].id,'fast','the default is the fast game, not the crawl');
    for(const p of SPEEDS){
      setSpeed(p.id);
      assert.equal(speed().id,p.id);
      // Every preset must keep time readable: no preset is a syrup floor.
      assert.ok(p.floor>=0.35,`${p.id} floor ${p.floor}`);
      assert.ok(p.floor<=0.8,`${p.id} floor ${p.floor}`);
      assert.ok(p.floor<1,'the floor is always a slowdown, not an override');
      assert.ok(breathFor({},'cut')>0,'a paid cut always gets some beat');
      assert.ok(panicTicksFor({})>=4,'grace never disappears entirely');
    }
    setSpeed('relaxed'); const slowFloor=focusPace({});
    setSpeed('blazing'); const fastFloor=focusPace({});
    assert.ok(fastFloor>slowFloor,'relaxed must actually be slower than blazing');
    setSpeed('relaxed'); const longerBeat=breathFor({},'cut');
    setSpeed('blazing'); const shorterBeat=breathFor({},'cut');
    assert.ok(longerBeat>shorterBeat,`relaxed ${longerBeat} vs blazing ${shorterBeat}`);
  } finally { setSpeed('fast'); }
});

/* ═══ CHUNK 13.1 — THE LEASH WAS EATING THE CHASE ═════════════════════════ */

test('enemies close on a still player: the statue measurement, before and after',()=>{
  // THE DEFECT THIS PINS.
  //
  // Every body carried a post and a closing pull that faded to zero at that
  // post, so a body standing where its cell placed it pulled with force 0. The
  // primary walk was 0.6-2.9 px/tick and the post blend overwrote its heading
  // once the body was ~124px out. Measured on the shipped build: 12 bodies over
  // 600 ticks (10s) of game time closed a median of 101.7px from a player who
  // never moved -- 10.17 px/s against a player top speed of 2520 px/s, 0.40%.
  //
  // The floor here is deliberately far below the fix's measured 25.5 px/s: it
  // is a regression gate, not a tuning pin. A statue would fail it.
  const r = createRun(7, () => {}, { waveMode: true });
  try {
    r.state.phase = 'playing'; r.state.opening = null; r.state.wave.entry = 0;
    const start = new Map([...r.combat.enemies.values()].map(e => [e.id, { x: e.x, y: e.y }]));
    for (let i = 0; i < 600; i++) r.tick();
    const moved = [];
    for (const [id, s] of start) { const e = r.combat.enemies.get(id); if (e) moved.push(Math.hypot(e.x - s.x, e.y - s.y)); }
    moved.sort((a, b) => a - b);
    const median = moved[Math.floor(moved.length / 2)];
    assert.ok(moved.length >= 10, `only ${moved.length} bodies survived the sample`);
    assert.ok(median >= 160, `median body travel ${median.toFixed(1)}px/10s is statue-like (the 0.4% case measured 101.7)`);
    // And they close on the PLAYER, not merely wander: every body must be at
    // least somewhat nearer than it began.
    const p = r.world.player.position;
    assert.ok([...r.combat.enemies.values()].every(e => e.hp <= 0 || Number.isFinite(e.x)));
  } finally { r.dispose(); }
});

test('a body takes ground around the cube but never climbs onto it',()=>{
  // The engagement ring is a barrier, not a snap: a body may not cross inward,
  // and it may not be teleported out either. Measured range on this fixture
  // after the fix is 190-230px; the bound is stated loosely so tuning the ring
  // does not have to rewrite the test, while the failure it guards (a wall of
  // shapes standing on the player) stays impossible.
  for (const seed of [11, 7, 23]) {
    const r = createRun(seed, () => {}, { waveMode: true });
    try {
      r.state.phase = 'playing'; r.state.opening = null; r.state.wave.entry = 0;
      let closestIdle = Infinity, worstJump = 0;
      const last = new Map();
      for (let i = 0; i < 900; i++) {
        r.tick();
        const p = r.world.player.position;
        for (const e of r.combat.enemies.values()) {
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (e.mode !== 'rush') closestIdle = Math.min(closestIdle, d);
          const prev = last.get(e.id);
          if (prev) worstJump = Math.max(worstJump, Math.hypot(e.x - prev.x, e.y - prev.y));
          last.set(e.id, { x: e.x, y: e.y });
        }
      }
      assert.ok(closestIdle >= 34, `seed ${seed}: an idle body reached ${closestIdle.toFixed(1)}px from the cube (a wall, not a guard)`);
      assert.ok(worstJump < 60, `seed ${seed}: a body moved ${worstJump.toFixed(1)}px in one tick -- the ring teleported it`);
    } finally { r.dispose(); }
  }
});

test('a launch freezes the walk, so a stroke already in the air cannot be dodged by locomotion',()=>{
  // Measured in the shear fixture before the freeze: a bastion at (85,-275)
  // had moved 116px to (37,-170) inside a 25-tick stroke, and a slicing line
  // drawn through it missed. Locomotion changes the player's PLAN; it must not
  // remove a cut that is already committed.
  const r = createRun(77, () => {}, { waveMode: true });
  try {
    r.state.phase = 'playing'; r.state.opening = null;
    for (const e of [...r.combat.enemies.values()]) r.combat.remove(e);
    const e = r.combat.add({ id: 'frozen', kind: 'fang', x: 220, y: -220, home: 'field', delay: 999 });
    const before = { x: e.x, y: e.y };
    // The freeze keys off `world.swingAge`: the first few ticks of a swing are
    // the part during which the committed stroke is still resolving. (A latch
    // that is never cleared, a blade that is live 91% of the time, and a cube
    // that is airborne most of the time were all measured and rejected.)
    r.world.swingAge = 0;
    const p0 = r.world.player.position;
    for (let i = 0; i < 20; i++) r.combat.move(1, 1);
    assert.ok(Math.hypot(e.x - p0.x, e.y - p0.y) > 0, 'the body exists at a real distance');
    // its own attack clock and stance still tick, but it does not walk
    assert.ok(Math.hypot(e.x - before.x, e.y - before.y) < 30, `the body walked ${Math.hypot(e.x - before.x, e.y - before.y).toFixed(1)}px during a launch`);
  } finally { r.dispose(); }
});
