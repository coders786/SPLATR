import test from 'node:test';import assert from 'node:assert/strict';import {createCanvas} from '@napi-rs/canvas';import {createHash} from 'node:crypto';
import {ITEMS,normalizeEquipment,equipmentRules} from '../src/equipment.js';import {UPGRADE_CATALOG} from '../src/upgrades.js';import {TYPES} from '../src/shapes.js';
import {LIVE_OBJECT_IDENTITIES,drawLiveObjectSignature,createLiveObjectJuice,drawLiveEnemyMaterial,drawLiveWorldWeather} from '../src/art/splatr-art-engine.js';
const hash=cv=>createHash('sha256').update(cv.toBuffer('image/png')).digest('hex');const paint=fn=>{const cv=createCanvas(360,280);fn(cv.getContext('2d'));return hash(cv);};const blank=paint(()=>{});
test('full audited coverage: 67 equipment + 6 scenes + 40 run cards + 13 enemy species, with 126 immutable unique shapes',()=>{
 // Scenes are no longer gear, but their six signatures still exist under a
 // `scene:` namespace, so the audited total is unchanged: 67 items + 6 scenes
 // where 73 items used to be.
 const SCENES=['twilight','tokyo','foundry','manga','synth','void'];
 const expected=[...ITEMS.map(x=>'gear:'+x.id),...SCENES.map(x=>'scene:'+x),...UPGRADE_CATALOG.map(x=>'upgrade:'+x.id),...Object.keys(TYPES).map(x=>'enemy:'+x)];
 // CHUNK 5 pins the census at 126: 67 gear + 6 scenes + 40 upgrades + 13 species.
 assert.equal(expected.length,126,'identity census moved');assert.deepEqual(Object.keys(LIVE_OBJECT_IDENTITIES).sort(),expected.sort());const paths=new Set();for(const d of Object.values(LIVE_OBJECT_IDENTITIES)){assert.ok(Object.isFrozen(d)&&Object.isFrozen(d.path)&&d.path.every(Object.isFrozen));assert.ok(d.life>=90);paths.add(JSON.stringify(d.path));}assert.equal(paths.size,126,'two identities share a shape');
});
test('all 126 object signatures animate, remain visible after one second, and expire at their finite lifetime',()=>{
 for(const d of Object.values(LIVE_OBJECT_IDENTITIES)){const image=age=>paint(c=>drawLiveObjectSignature(c,{key:d.key,x:180,y:140,age,scale:.6}));assert.notEqual(image(10),image(50),d.key+' moves');assert.notEqual(image(80),blank,d.key+' visible beyond 1s');assert.equal(image(d.life),blank,d.key+' expires');assert.equal(paint(c=>drawLiveObjectSignature(c,{key:d.key,x:180,y:140,age:10,motion:false})),paint(c=>drawLiveObjectSignature(c,{key:d.key,x:180,y:140,age:10,motion:false})),d.key+' deterministic');}
});
const fake=(equipment=normalizeEquipment(),upgrades=[])=>({state:{phase:'playing',equipment,upgrades,shots:1},world:{player:{position:{x:180,y:140},velocity:{x:25,y:0}}}});
test('126 identities are reachable from production state/event projections, not just an unused table',()=>{
 for(const it of ITEMS){const j=createLiveObjectJuice();j.tick(fake(normalizeEquipment({[it.slot]:it.id})),true);j.event('dash',{},true);assert.ok(j.snapshot().gear.includes('gear:'+it.id));assert.notEqual(paint(c=>j.drawPlayer(c,{x:180,y:140,scale:1,motion:true})),blank,it.id);}
 for(const it of UPGRADE_CATALOG){const j=createLiveObjectJuice();j.tick(fake(normalizeEquipment(),[it]),true);j.event('upgradeApplied',{id:it.id,x:180,y:140},true);assert.ok(j.snapshot().upgrades.includes(it.id));assert.equal(j.snapshot().echoes[0].key,'upgrade:'+it.id);assert.notEqual(paint(c=>j.drawUnder(c,{scale:1,motion:true})),blank,it.id);}
 for(const id of Object.keys(TYPES)){const j=createLiveObjectJuice();j.event('cut',{kind:id,x:180,y:140,r:25},true);assert.equal(j.snapshot().echoes[0].key,'enemy:'+id);assert.notEqual(paint(c=>j.drawUnder(c,{scale:1,motion:true})),blank,id);}
});
test('bounded afterglow ages only on ticks, respects reduced motion, resets, and never grants stats',()=>{
 const j=createLiveObjectJuice(),run=fake(normalizeEquipment(),UPGRADE_CATALOG),before=JSON.stringify(run),rules=equipmentRules(run.state.equipment);j.tick(run,true);
 for(let i=0;i<100;i++)j.event('cut',{kind:'fang',x:180,y:140},true);for(let i=0;i<120;i++)j.tick(run,true);
 assert.ok(j.snapshot().echoes.length<=24);assert.ok(j.snapshot().tracks<=28);assert.equal(j.snapshot().maxPlayerUpgrades,6);
 const snap=j.snapshot(),image=()=>paint(c=>{j.drawUnder(c,{scale:.5});j.drawPlayer(c,{x:180,y:140,scale:.5});});assert.equal(image(),image());assert.deepEqual(j.snapshot(),snap,'draws never age or spawn particles');assert.equal(JSON.stringify(run),before);assert.deepEqual(equipmentRules(run.state.equipment),rules);
 j.tick(run,false);assert.equal(j.snapshot().tracks,0);assert.equal(j.snapshot().echoes.length,0);assert.equal(paint(c=>{j.drawUnder(c,{motion:false});j.drawPlayer(c,{motion:false});}),blank);j.reset();assert.equal(j.snapshot().gear.length,0);assert.equal(j.snapshot().echoes.length,0);
});
test('enemy material and six world climates paint unique live layers without canvas leakage',()=>{
 for(const [id,d]of Object.entries(TYPES)){const c=createCanvas(360,280).getContext('2d');c.globalAlpha=.42;c.lineWidth=7;c.setLineDash([2,6]);const tx=c.getTransform();drawLiveEnemyMaterial(c,{kind:id,r:d.r||25,mode:'tell'},{x:180,y:140},50,.6,true);assert.equal(c.globalAlpha,.42);assert.equal(c.lineWidth,7);assert.deepEqual(c.getLineDash(),[2,6]);assert.deepEqual(c.getTransform(),tx);}
 // The six climates are still painted, but they are no longer CATALOGUE items —
 // scenes are earned, not bought — so the ids are listed directly rather than
 // filtered out of ITEMS. Every one must still render uniquely and stay still
 // under reduced motion.
 const worlds=['twilight','tokyo','foundry','manga','synth','void'];
 const images=worlds.map(id=>paint(c=>drawLiveWorldWeather(c,360,280,{world:id,time:45})));assert.equal(new Set(images).size,6);
 for(const id of worlds)assert.equal(paint(c=>drawLiveWorldWeather(c,360,280,{world:id,time:45,motion:false})),blank);
});
test('native run -> real dash and cut -> production renderer retains distinct gear and enemy afterglow',async()=>{
 const [{createRenderer},{createRun},{installDom,createDisplay}]=await Promise.all([import('../src/renderer.js'),import('../src/run.js'),import('./support/display.js')]);const dom=installDom(),{canvas}=createDisplay(960,540);let renderer;const run=createRun(81,(type,data)=>renderer?.event(type,data,true),{waveMode:true,equipment:{core:'riot',dash:'dash-lightning',head:'coil'}});renderer=createRenderer(canvas);
 try{Object.assign(run.state,{phase:'playing',opening:null,inputLock:false,stop:1});for(const e of [...run.combat.enemies.values()])run.combat.remove(e);renderer.tick(run,true);assert.ok(run.dash({x:25,y:0,power:.6}));renderer.tick(run,true);assert.ok(renderer.effectState().objectJuice.echoes.some(e=>e.key==='gear:dash-lightning'));assert.ok(renderer.effectState().objectJuice.echoes.some(e=>e.key==='gear:riot'));const p=run.world.player.position,e=run.combat.add({id:'object-cut-proof',kind:'fang',x:p.x+20,y:p.y,hp:1,pinned:true,delay:99999});run.combat.contacts.add(e);run.state.stop=1;run.tick();renderer.tick(run,true);assert.ok(run.state.kills>=1);assert.ok(renderer.effectState().objectJuice.echoes.some(e=>e.key==='enemy:fang'));for(let i=0;i<80;i++)renderer.tick(run,true);assert.ok(renderer.effectState().objectJuice.echoes.some(e=>e.key==='enemy:fang'));const state=JSON.stringify(renderer.effectState().objectJuice);for(let i=0;i<3;i++)renderer.draw(run,1,null,true);assert.equal(JSON.stringify(renderer.effectState().objectJuice),state);renderer.reset(81);assert.equal(renderer.effectState().objectJuice.echoes.length,0);}finally{renderer.dispose();run.dispose();dom.uninstall();}
});
