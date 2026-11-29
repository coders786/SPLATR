/** Pure finite encounter plans. No renderer, physics, persistence or runtime mutation. */
const themes=Object.freeze([
 {id:'breach',name:'OPENING CUT',lesson:'Fangs rush; Pulse sends a ring.',color:'#dfed94'},
 {id:'crossfire',name:'CROSSFIRE',lesson:'Break either Prism to cancel its link.',color:'#c5a5ed'},
 {id:'bastion',name:'IRON LINE',lesson:'Crack armor; leave room for a second pass.',color:'#f2bf81'},
 {id:'fracture',name:'FRACTURE',lesson:'Forks split. Keep an edge for their children.',color:'#f1a191'},
 {id:'regent',name:'REGENT GUARD',lesson:'Separate the Crown from its escorts.',color:'#f59bb2'},
].map(Object.freeze));
const mixSeed=value=>{let n=value>>>0;n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return (n^(n>>>16))>>>0;};
const normalize=n=>Math.max(1,Number.isFinite(n)?Math.floor(n):1);
export function encounterBrief(number,seed){
 number=normalize(number);const theme=themes[(number-1)%5],cycle=Math.floor((number-1)/5),total=Math.min(30,12+(number-1)*3);
 const counts={fang:total};
 const add=(kind,n)=>{counts[kind]=n;counts.fang-=n;};
 if(number===1)add('pulse',1);
 if(theme.id==='crossfire'){add('prism',cycle>=1?4:2);}
 if(theme.id==='bastion'){add('bastion',Math.min(5,3+cycle));add('prism',2);}
 if(theme.id==='fracture'){add('fork',Math.min(4,2+cycle));add('pulse',1);add('prism',2);}
 if(theme.id==='regent'){add('crown',1);add('bastion',3);add('prism',2);add('pulse',1);}
 if(cycle>=1&&theme.id!=='regent')add('rift',Math.min(2,cycle));
 if(cycle>=2&&theme.id!=='crossfire')add('well',1);
 // Keep the teaching spine and fifth-wave Crown, but draft extra roles
 // from the unlocked roster. Replace light bodies, never grow the budget.
 if(Number.isFinite(seed)&&number>1){
  let draft=mixSeed((seed>>>0)^Math.imul(number,2246822519));
  const roll=()=>{draft=(Math.imul(draft,1664525)+1013904223)>>>0;return draft/4294967296;};
  // CHUNK 5: the four new roles join the draft in the order their jobs are
  // needed. Lobber first (it teaches "leave this spot"), then Snare (positional
  // loss), then Mirror (punishes autopilot). Each appears a couple of levels
  // after the base verb it answers, so a player meets the counter-question
  // only once the question is familiar.
  const roster=number<4?['bastion','pulse']
    :number<6?['bastion','pulse','fork']
    :number<8?['bastion','pulse','fork','rift','lobber']
    :number<10?['bastion','pulse','fork','rift','lobber','snare']
    :cycle<2?['bastion','pulse','fork','rift','lobber','snare','mirror']
    :['bastion','pulse','fork','rift','well','lobber','snare','mirror'];
  const budget=1+Math.floor(roll()*Math.min(4,1+cycle+Math.floor(number/3)));
  for(let i=0;i<budget&&counts.fang>5;i++){const kind=roster[Math.floor(roll()*roster.length)];if((counts[kind]||0)>=4)continue;counts[kind]=(counts[kind]||0)+1;counts.fang--;}
 }
 const threat=Object.entries(counts).filter(([kind,n])=>kind!=='fang'&&n>0).map(([kind,n])=>`${n} ${kind.toUpperCase()}`).join(' / ')||'LIGHT TARGETS';
 return Object.freeze({...theme,number,total,cycle,milestone:theme.id==='regent',counts:Object.freeze(counts),threat});
}
/**
 * CHUNK 2: `intensity` is the Dimension Fracture tier (0-3). Higher cracks
 * mean angrier formations: bonus light Fangs are drafted into the same grid,
 * so the escalation never moves a spawn outside the arena and never touches
 * the teaching spine. STABLE fields exactly what it fielded before.
 */
export function planEncounter(seed,number,player={x:0,y:0},intensity=0){
 player={x:Number.isFinite(player?.x)?player.x:0,y:Number.isFinite(player?.y)?player.y:0};
 const brief=encounterBrief(number,seed);
 const bonus=Math.min(6,Math.max(0,Math.floor(Number(intensity)||0))*2);
 // Total fields this wave: the base budget plus the fracture escalation,
 // still under the 36-cell grid minus player-clearance slack.
 const budget=Math.min(34,brief.total+bonus);
 let n=((seed>>>0)^Math.imul(brief.number,2654435761))>>>0;
 const random=()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};
 const formation=['ladder','chevron','split'][Math.floor(random()*3)],positions=[];
 // ── THE FORMATION MUST FIT THE ROOM, NOT THE ARENA ──────────────────────
 //
 // CHUNK 1 scaled this grid up 1.3x when the ARENA grew. That was the wrong
 // axis to scale: the arena is 3600 px tall, but a room's furniture only reaches
 // about 950 px above the floor (the four-hop ceiling is -1168). Measured in a
 // real run, enemies were spawning at y -1425 while the room's highest piece was
 // at -848 — 577 px of empty sky — so two thirds of every wave arrived from
 // nowhere and the ones that did land stood on nothing.
 //
 // The fix is not to shrink the arena. It is to generate the formation in the
 // band the rooms actually occupy: five rows of 150 px starting ONE row above
 // the floor (-260), which is visible, reachable, and inside the spawn frame.
 // The last row (-1100) is at the room's top hop, so a wave can still be above
 // you — it just cannot be beyond the ceiling.
 const ARENA_SCALE=1;
 const ROW_Y=-260, ROW_STEP=150, ROWS=6, COL_X=-650, COL_STEP=260, COLS=6;
 // 36 cells leave slack for a player-clearance exclusion even at the 30-body cap.
 for(let row=0;row<ROWS;row++)for(let col=0;col<COLS;col++){
  const x=(formation==='split'?(col<3?-1:1)*(210+Math.abs(col-(col<3?2:3))*230)*ARENA_SCALE:(COL_X+col*COL_STEP)*ARENA_SCALE)+(random()-.5)*24*ARENA_SCALE;
  const y=(ROW_Y-row*ROW_STEP)*ARENA_SCALE+(formation==='chevron'?-Math.abs(col-2.5)*16*ARENA_SCALE:0)+(random()-.5)*14*ARENA_SCALE;
  if(Math.hypot(x-player.x,y-player.y)>=205)positions.push({x,y});
 }
 // Candidate slack is deterministic, not a random retry loop. This fallback is
 // only relevant to injected non-finite player coordinates, handled below.
 if(positions.length<budget)throw new RangeError('Encounter has insufficient safe spawn cells');
 // Shuffle safe cells too: runs no longer fill the same front rows first.
 for(let i=positions.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[positions[i],positions[j]]=[positions[j],positions[i]];}
 const kinds=[];for(const [kind,count]of Object.entries(brief.counts))if(kind!=='fang')for(let i=0;i<count;i++)kinds.push(kind);
 while(kinds.length<budget)kinds.push('fang');
 // Mix the enemy roles through the formation instead of hiding all hard targets
 // in the last row. Seed changes placement, never increases the budget.
 for(let i=kinds.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[kinds[i],kinds[j]]=[kinds[j],kinds[i]];}
 if(brief.number===1){
  // Put the nearest safe Fang first, so its full wind-up is actually in reach.
  // Place the single Pulse next closest, with a later cooldown for a second verb.
  for(let i=0;i<2;i++){
   let best=i;for(let j=i+1;j<positions.length;j++)if(Math.hypot(positions[j].x-player.x,positions[j].y-player.y)<Math.hypot(positions[best].x-player.x,positions[best].y-player.y))best=j;
   [positions[i],positions[best]]=[positions[best],positions[i]];
   const kind=i?'pulse':'fang',at=kinds.indexOf(kind,i);[kinds[i],kinds[at]]=[kinds[at],kinds[i]];
  }
 }
 const specs=kinds.map((kind,i)=>Object.freeze({id:`wave/${brief.number}/${i}`,kind,...positions[i],home:'wave',slot:i,wave:true,wavePlaced:true,delay:brief.number===1&&i===0?25:brief.number===1&&i===1?120:70+(i%6)*16,phase:random()*Math.PI*2}));
 const prismIds=specs.filter(e=>e.kind==='prism').map(e=>e.id),links=[];
 for(let i=0;i+1<prismIds.length;i+=2)links.push(Object.freeze({a:prismIds[i],b:prismIds[i+1],period:300+i*30,age:0}));
 return Object.freeze({...brief,total:budget,fractureIntensity:Math.max(0,Math.floor(Number(intensity)||0)),formation,specs:Object.freeze(specs),links:Object.freeze(links)});
}
export function recommendWaveOffer(offers,{next,sword,hp=3,previous}={}){
 const ranked=offers.map((buff,index)=>{
  let score=0,reason='A different approach for one wave.';
  if(buff.id==='barrier'){score=hp<=1?12:hp===2?5:1;reason=hp<=1?'One health left. Block one otherwise damaging hit.':'Insurance against the next wave’s first hit.';}
  if(buff.id==='breaker'&&((next?.counts?.bastion||0)+(next?.counts?.crown||0))>0){score=8;reason='Armored targets are in the next formation.';}
  if(buff.id==='guard'){score=hp<=1?6:2;reason='More escape time after a connected primary cut.';if(previous?.hits>0){score=Math.max(score,5);reason=`${previous.hits} health lost. Extra escape time after cuts—not a shield.`;}}
  if(buff.id==='reach'){score=['rapier','echo'].includes(sword?.family)?5:3;reason='Set up a cutting lane from farther away.';}
  if(buff.id==='linger'){score=['reaper','cleaver'].includes(sword?.family)?5:3;reason='More active time on a committed pass.';if(previous?.shots>previous?.cuts*2&&previous?.cuts>0){score=Math.max(score,4);reason=`${previous.shots} launches for ${previous.cuts} cuts. Longer blade window; aim is unchanged.`;}}
  if(buff.id==='fleet'){score=2;reason='Cross the field faster; your aim direction stays yours.';}
  if(buff.id==='comet'){score=hp>1?2:0;reason='Faster crossings, but a shorter cutting line.';}
  if(buff.id==='cleaver'){score=((next?.counts?.bastion||0)+(next?.counts?.crown||0))>0?7:1;reason='Extra armor damage, shorter blade window.';}
  if(buff.id==='duelist'){score=hp>=3?3:0;reason='Higher score, less escape time after contact.';}
  if(buff.id==='bastion'){score=hp<=1?11:4;reason='Two blocked hits in exchange for slower launches.';}
  if(buff.id==='bounty'){score=hp>=3?3:0;reason='Trade a combat modifier for more cut score.';}
  return {id:buff.id,reason,score,index};
 }).sort((a,b)=>b.score-a.score||a.index-b.index);
 return ranked.length?Object.freeze({id:ranked[0].id,reason:ranked[0].reason}):null;
}
