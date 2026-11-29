import test from 'node:test';
import assert from 'node:assert/strict';
import {hijackLink,stepHijackedLinks,HIJACKED_LINK} from '../src/hijacked-link.js';
import {createRun} from '../src/run.js';
import {placePlayer,stopPlayer} from '../src/physics.js';
import Matter from 'matter-js';

test('a severed node turns its line friendly, warns first, hits each enemy once, and ends with its partner',()=>{
 const links=[],first={id:'a',kind:'prism',x:0,y:0},partner={id:'b',kind:'prism',x:200,y:0,hp:1},target={id:'c',kind:'fang',x:100,y:3,r:10,hp:1};
 const enemies=new Map([[partner.id,partner],[target.id,target]]),cells=new Map([['one',{link:{a:'a',b:'b'}}]]);const events=[];
 assert.ok(hijackLink(links,cells,enemies,first,1));
 for(let i=0;i<HIJACKED_LINK.warmup-1;i++)stepHijackedLinks(links,{enemies,onHit:e=>events.push(e.id)});assert.deepEqual(events,[]);
 for(let i=0;i<5;i++)stepHijackedLinks(links,{enemies,onHit:e=>events.push(e.id)});assert.deepEqual(events,['c']);
 enemies.delete('b');stepHijackedLinks(links,{enemies});assert.equal(links.length,0);
});

test('an actual continuous-wave Prism kill hijacks its real partner link',()=>{
 const events=[],r=createRun(2,(type,data)=>events.push({type,data}),{waveMode:true,continuous:true});
 try{
  // THE ROOM MUST NOT DECIDE THIS TEST. It places the cube beside a prism and
  // dashes into it; with real floors in the arena (this chunk) a bank can sit
  // between the two and the dash never lands. The rule under test is the LINK,
  // so the arena is cleared.
  r.state.phase='playing';r.state.invul=99999;r.world.setGeometry([]);
  for(const e of [...r.combat.enemies.values()])r.combat.remove(e);r.tick();
  const prisms=[...r.combat.enemies.values()].filter(e=>e.kind==='prism');assert.ok(prisms.length>=2);
  for(const e of [...r.combat.enemies.values()])if(!prisms.includes(e))r.combat.remove(e);
  // THE PAIR MUST BE IN THE DASH'S REACH.
  //
  // This test asks one question: does killing one prism of a linked pair hijack
  // the other's link? It used to rely on wherever the formation put the two, and
  // that happened to work while the spawn grid was 577 px above the room. With
  // formations now inside the rooms (this chunk) the pair can be 300 px apart,
  // and the 40 px dash reaches only one — so the test failed for a reason that
  // is not about links. The pair is placed together, below the cube, and the
  // cube is put under them.
  // THE LINK IS THE DIRECTOR'S, SO MOVE THE CUBE, NOT THE PAIR.
  //
  // `cells` pairs the first two prisms in spawn order and each link remembers a
  // specific id. Reordering the pair (an earlier version of this fix) silently
  // broke the pairing, so nothing hijacked. Both prisms are already in the same
  // formation band; the cube is placed just under the lower one and dashes up,
  // which is the geometry the rule is actually about.
  // ── PLACE THE PAIR WITH THE API THE GAME USES ──────────────────────────
  //
  // Two things had to be true for this test to be about LINKS rather than
  // about geometry, and only the first was true before.
  //
  // 1. The bodies have to move. A kill comes from `combat.contacts`, which is
  //    filled by Matter COLLISIONS against `enemy.body` -- a diamond sensor.
  //    Assigning `e.x`/`e.y` moves the sprite and leaves the sensor at its
  //    spawn point, so the test was only passing while the formation happened
  //    to put a body exactly where the dash went. That changed when formations
  //    moved onto room decks, and the failure had nothing to do with links.
  //
  // 2. `Body.setPosition` is the only thing that moves the polygon. Writing
  //    `body.position.x` updates the centre and leaves `bounds`/`vertices`
  //    behind, so the sensor stays where it was born -- which is why a
  //    hand-written sync still saw no contact at all.
  //
  // The pair is now stacked on the dash's own axis, one above the other, with
  // the cube starting just beneath the lower one. The dash reaches the lower
  // prism and not the upper, so exactly one dies and the link is hijacked --
  // which is the rule under test.
  prisms[0].pinned=prisms[1].pinned=true;
  const [a,b]=prisms;
  a.x=90; b.x=90; a.y=-300; b.y=-760;
  for (const e of [a,b]) if (e.body) {
    Matter.Body.setPosition(e.body,{x:e.x,y:e.y});
    e.postX=e.x; e.postY=e.y; e.tx=e.x; e.ty=e.y;
  }
  r.state.wave.entry=0;r.state.edge=r.state.edgeMax;
  placePlayer(r.world,{x:90,y:-190});stopPlayer(r.world);assert.ok(r.dash({x:0,y:-42,power:1}));
  for(let i=0;i<30&&!r.state.friendlyLinks.length;i++)r.tick();
  assert.equal(r.state.friendlyLinks.length,1);assert.equal(r.state.friendlyLinks[0].partner,prisms.find(p=>p.hp>0).id);assert.ok(events.some(e=>e.type==='linkHijack'));
 }finally{r.dispose();}
});
