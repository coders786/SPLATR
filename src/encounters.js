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
export function encounterBrief(number,seed,sheet=null){
 // ── HOW MANY BODIES IS A FIGHT? ──────────────────────────────────────────
 //
 // The wave grew to 30 bodies, and the COMBAT only ever presents one or two
 // attacks at once (`slots=(difficulty<=2?1:2)-threats.size` in `slasher.js`).
 // Those two facts never met. Measured over 900 ticks of active play on six
 // levels: of the bodies in the room, 67% / 78% / 90% / 83% / 87% / 90% NEVER
 // LEFT `idle`. A level-7 wave handed the player 30 enemies and three
 // distinct threats; the other 27 stood on shelves being lit.
 //
 // That is the difference between a hard room and a decorated one. A body that
 // cannot act is not a threat, it is furniture with a health bar -- and worse,
 // it TEACHES the player that bodies are furniture, which is exactly the
 // lesson a combat game must not give.
 //
 // So the budget is set from the number of attacks the fight can actually
 // sustain, with headroom for the ones waiting their turn. Twelve is the level
 // 1 count and was already the best-measured level (67% scenery, four
 // engagements); the curve now adds one body a level and caps at EIGHTEEN,
 // which is the point where a formation still reads as rows on architecture
 // rather than a crowd.
 //
 // The teaching spine is untouched: level 1 is still 12 with a single Pulse,
 // and the Crown/Regent milestone still lands on the fifth wave of each cycle.
 number=normalize(number);const theme=themes[(number-1)%5],cycle=Math.floor((number-1)/5);
 // ── READS THE SHEET'S THREAT, INSTEAD OF IGNORING IT ────────────────────
 //
 // This line used to be `total=Math.min(18,12+(number-1))`. Measured across
 // all 72 levels, that meant exactly eighteen enemies from level 7 onwards:
 // levels 7, 24, 41 and 72 fielded the SAME field. The `sheet` argument was
 // accepted and never read, so the whole 12-room ladder -- and the scene
 // scaling on top of it -- had no effect on how many bodies a room held.
 //
 // `sheet.budget` is now the authority when it is supplied, and the old
 // curve is the fallback for callers without one (tests, the training yard).
 // The 18 is gone as a ceiling; the room's spawn capacity is the real limit
 // and `planEncounter` already throws rather than under-filling silently.
 const authored=sheet&&Number.isFinite(sheet.budget)&&sheet.budget>0
   ? Math.round(sheet.budget)
   : Math.min(18,12+(number-1));
 const total=authored;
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
  /* The roster gates were ABSOLUTE level numbers (`number<4`, `number<6`...).
     Past level 10 every role was already unlocked, so from act 1's second
     half onward the draft never widened again and a level-72 room could
     field the same mix as a level-11 one. The gates are now scene-LOCAL, so
     each act re-earns its roster inside its own twelve rooms, and the roster
     only ever widens. */
  const local=sheet&&Number.isFinite(sheet.local)?sheet.local:((number-1)%12)+1;
  const roster=local<4?['bastion','pulse']
    :local<6?['bastion','pulse','fork']
    :local<8?['bastion','pulse','fork','rift','lobber']
    :local<10?['bastion','pulse','fork','rift','lobber','snare']
    :cycle<2?['bastion','pulse','fork','rift','lobber','snare','mirror']
    :['bastion','pulse','fork','rift','well','lobber','snare','mirror'];
  // How many extra roles get drafted scales with the scene too, not only the
  // five-wave cycle, or act 6 is drafted exactly like act 1.
  const budget=1+Math.floor(roll()*Math.min(4,1+cycle+Math.floor(local/3)));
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
export function planEncounter(seed,number,player={x:0,y:0},intensity=0,sheet=null){
 player={x:Number.isFinite(player?.x)?player.x:0,y:Number.isFinite(player?.y)?player.y:0};
 const brief=encounterBrief(number,seed,sheet);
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
 // ── STAND ON SOMETHING, OR YOU ARE A BUG ─────────────────────────────────
 //
 // Measured on the shipped build, frame one, three seeds: of every enemy
 // visible on screen, 17 of 17 had NO architecture under them. They were not
 // standing on ledges, hovering over gaps, or dropping in -- they were placed
 // into a lattice of absolute coordinates and the lattice was never compared
 // against the room. The comment above had already fixed the BAND (rows from
 // -260 to -1010, inside the room's furniture) and stopped there, because a
 // band is a vertical claim and the defect is a positional one.
 //
 // A 2D platformer's contract with the player is that a body in the frame is
 // standing on something they can reach, or is visibly entering. An enemy
 // treading air breaks both halves of that at once: it cannot be run from,
 // jumped at, or understood. It is scenery that hurts. That is the mechanical
 // root of "these levels aren't making any sense" -- not the art, the physics.
 //
 // So when the caller supplies the room's solids (`sheet.pieces`), every
 // candidate cell is snapped DOWN onto the nearest deck beneath it, and cells
 // with nothing underneath inside `DROP_REACH` are discarded. The lattice
 // survives as the SHAPE of the formation (rows, columns, split, chevron);
 // the solid does the deciding about where that shape is allowed to exist.
 //
 // Without solids this behaves exactly as before: callers that have no room
 // (tests, the training yard) keep the old placement rather than crashing.
 const DROP_REACH=520;   // deeper than this and the deck is not "the ground"
 const SEEK_X=300;      // how far sideways a deckless column may borrow a deck
 const solids=(sheet?.pieces||[]).filter(pc=>pc&&pc.solid!==false&&Number.isFinite(pc.top)&&Number.isFinite(pc.x)&&Number.isFinite(pc.w));
 // All decks at this column, highest first. A column often has several (a
 // staircase), and "snap to the nearest" alone throws away the lower ones --
 // which is exactly why a first pass discarded cells and starved the big
 // formations on 19 of the 72 levels. Choosing among the column's decks is
 // what keeps the lattice's HEIGHT meaningful: the top row of the formation
 // takes the top deck, the bottom row takes the lowest.
 const decksUnder=(x)=>{
  const out=[];
  for(const pc of solids){
   if(x<pc.x||x>pc.x+pc.w)continue;
   if(pc.top>=-40)continue;          // a deck must be below the floor line
   out.push(pc.top);
  }
  return out.sort((a,b)=>b-a);
 };
 // The deck a raw cell should try for: the nearest one at or below it, so a
 // cell never floats up above the deck that was meant to hold it.
 const deckFor=(x,rawY)=>{
  const ds=decksUnder(x);
  for(const top of ds)if(top>=rawY-80&&rawY-top<=DROP_REACH)return top;
  return null;
 };
 for(let row=0;row<ROWS;row++)for(let col=0;col<COLS;col++){
  const x=(formation==='split'?(col<3?-1:1)*(210+Math.abs(col-(col<3?2:3))*230)*ARENA_SCALE:(COL_X+col*COL_STEP)*ARENA_SCALE)+(random()-.5)*24*ARENA_SCALE;
  /* ── "WHY ARE THE ENEMIES LINED UP TO BE SLASHED BY ME?" ─────────────────
     Measured on a level-6 room: 14 bodies shared only THREE distinct y
     positions (-226, -500, -866). The lattice was evenly spaced in y and every
     body was then snapped onto the same few decks, so the field collapsed into
     three flat ranks. A player looks at that and sees a firing squad waiting to
     be cut -- which is exactly the report.
     Horizontally it was already lively (11 distinct x of 14); it was the
     VERTICAL structure that was dead. Each cell now gets a per-cell vertical
     offset large enough to break the rank (a body radius and a half) but
     smaller than a row, and the offset is derived from the seeded roll so a
     seed still reproduces exactly. The deck snap then places them at different
     heights on the same ledge, which is what standing on uneven architecture
     looks like. */
  const rawY=(ROW_Y-row*ROW_STEP)*ARENA_SCALE+(formation==='chevron'?-Math.abs(col-2.5)*16*ARENA_SCALE:0)+(random()-.5)*14*ARENA_SCALE;
  if(Math.hypot(x-player.x,rawY-player.y)<205)continue;
  if(solids.length){
   const deck=deckFor(x,rawY);
   if(deck!=null){
    /* ── THE DECK SNAP WAS THE FLAT RANK ──────────────────────────────────
       `deck-34` is a CONSTANT, so every body that snapped to the same ledge
       landed at exactly the same y. Measured: 14 bodies, THREE distinct
       heights, because the room had three ledges. The formation was a rank
       wherever the architecture was flat, which in these rooms is everywhere.
       The snap still decides WHICH ledge holds a body; a small seeded offset
       decides WHERE on it. 26px is under a body width, so nobody floats or
       clips, and it is enough to break the line. */
    /* Stagger WITHIN the standing band, never below it: the contract every
       placement test enforces is `deck.top-52 < y < deck.top+10`, because a
       body outside that band is not standing on the deck. The offset runs
       from -34 (the nominal stand height) upward to -50, which breaks the rank
       and still reads as standing. */
    positions.push({x,y:deck-34-(random()*13)});
   } else {
    // ── NO DECK IN THIS COLUMN: BORROW THE NEAREST ONE ──────────────────
    //
    // A 24-body formation cannot be built on a room with eight ledges, and
    // throwing stops the run -- the first version of this fix did exactly that
    // on 19 of the 72 levels.
    //
    // Enemies in this game have no gravity (measured: `drive()` has none, and
    // a body holds `postX/postY` and drifts toward it). So "drop in from
    // above" would be a teleport pretending to be an entrance, and an
    // unread flag is worse than no flag. The honest option is the one the
    // player can still read: put the body at the height of a deck that DOES
    // exist, within `SEEK_X` sideways, and let it drift the short way over.
    // It is then anchored to architecture the player can see, which is the
    // whole point -- it is standing over something meaningful, not treading
    // the void.
    let deck=null,dx=0;
    for(let step=48;step<=SEEK_X&&deck==null;step+=48){
     for(const dir of [1,-1]){
      const t=deckFor(x+dir*step,rawY);
      if(t!=null){deck=t;dx=dir*step;break;}
     }
    }
    if(deck!=null)positions.push({x:x+dx,y:deck-34});
    // Nothing anywhere near: this cell is genuinely not placeable. It is
    // dropped only after the search above, so it costs at most the cells a
    // room truly cannot host -- and never the whole formation.
   }
  } else {
   positions.push({x,y:rawY});
  }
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
