import {PLAYER_SIZE} from './levels.js';
import {placePlayer,stopPlayer,setWorldPhysics} from './physics.js';
import {CUBE_HALF} from './level-kit.js';
import {createDimensionField} from './dimension-field.js';
import {createCleanBanks} from './clean-banks.js';
import {createSpeedPace, stepSpeedPace} from './speed-pace.js';
import {planEncounter} from './encounters.js';
import {upgradeOffers} from './upgrades.js';
import {recommendWaveOffer} from './encounters.js';
import {gainFracture,FRACTURE_PER_WAVE_CLEAR} from './fracture.js';
// CHUNK 3: the landlord's cadence and the live bonus goal are rules, not
// director trivia — see flow.js for why each one is shaped the way it is.
import {landlordDue,goalFor,goalProgress,goalPayout} from './flow.js';
// CHUNK 4: the post — the run-length upgrade catalogue, granted on a clear
// with no chooser. See post.js for why it is a grant and not a draft.
import {postDue,choosePost,postLine} from './post.js';
// THE CADENCE: 12 levels per scene and the Dimension Break that ends one. Every
// formula that used to be open-coded as `/5` lives in level-plan.js; this
// director imports it so the HUD, the fracture economy and the boss cadence
// cannot drift apart.
import {shapeAt,sceneAt,sceneIdAt,elementAt,vocabularyAt,threatAt,isBossSector,bossAt,nameAt} from './endless.js';
import {laneFor,GEOMETRY_ARENA} from './level-geometry.js';
import {worldAt,physicsAt} from './worlds.js';
import {courseSpanOf} from './course.js';
import {buildCourse,courseProblems} from './course.js';
// CHUNK 18 A18.6: room to room. The route is derived from the level number, so
// it survives a save/restore by being recomputed rather than stored, and the
// director only has to read it.

/**
 * The cube's half-height. The arena floor datum is derived from it `railBounce`
 * clamps the player's CENTRE at `arena.y + arena.h - half`, so the surface the
 * feet rest on is the arena's bottom edge minus this.
 */
const PLAYER_HALF = 23;

// CHUNK 4: `catalogRewards` and `postRewards` are DIFFERENT things and must not
// share a flag:
//   catalogRewards — the rest chooser. Continuous play keeps this OFF; that is
//                    the earlier decision recorded in waves.js, and turning it
//                    on here would stop the field at every clear (verified: the
//                    run parked in `phase:'choose'` with no picker on screen).
//   postRewards    — one auto-picked card per clear, no UI, no stop.
export function createContinuousDirector({seed,world,combat,state,emit=()=>{},catalogRewards=false,postRewards=false,onUpgrade=null,onRush=null,startAt=1}) {
 const cells=new Map(), arena=world.arena;
 // ── START LEVEL ──────────────────────────────────────────────────────────
 // The level select needs to put the player INTO a chosen level, not only at
 // level 1. `startAt` is the number the director's own ladder would have
 // reached, so every derived value (scene, local, lap, chapter, boss, kit)
 // is recomputed from it by the same functions a played run uses. Nothing is
 // spliced in or special-cased: `number` is seeded and the ladder takes it
 // from there, exactly like a run that walked there.
 const first=Math.max(1,Math.floor(Number(startAt)||1));
 // The scene follows from the level, so a run that STARTS at level 30 opens in
 // the right backdrop. Without this the renderer falls back to its twilight
 // default and a level select entry point would be visually wrong until the
 // first level clear.
 // ── THE WORLD IS SET ONCE PER SECTOR, BEFORE ANY BODY MOVES ────────────
 // Gravity, spring and the furniture kit all key off it, and reading them from
 // three places would let a sector be half one world and half the next. The
 // physics dials go in first so the first tick after a transition already
 // obeys the new place.
 setWorldPhysics(physicsAt(first), world);
 state.worldPhysics=Object.freeze(physicsAt(first));
 state.scene=sceneIdAt(first);
 state.band=first;
 const wave=state.wave={number:first,local:first,phase:'combat',entry:0,age:0,total:0,remaining:0,cleared:0,platform:null,spawnPadGone:false,offers:[],recommendation:null,upgradeChosen:false};
 // ── NAVIGATION STATE, WHICH HAS TO SURVIVE BETWEEN LEVELS ──────────────
 //
 // §5.2 asks for "a navigation state that survives between levels; `run.js`
 // currently advances levels; needs a route". This is it. `arrival` is how the
 // run ENTERED the room it is in -- which side, and whether it walked in or
 // came back through a boss's return -- and it is what makes the transition
 // spatial rather than a cut: the cube stands where the last room put it.
 //
 // It lives on the live state object, not in a module variable, so a save and
 // restore carries it, and it is recomputed from the level number on a fresh
 // start rather than being assumed.
 // A run that starts at level 1 begins at the west edge, because the act's
  // first exit points east and you have not travelled yet. A run that starts
  // mid-act begins on the side its own route says it should be entered from.
  wave.arrival={side:'west',via:'start',from:null};
 wave.route={entry:{from:'west'},exit:{side:'west'}};
 const arcade=state.arcade={sector:first,rest:null};
 function encounter(){
  const p=world.player.position;
  // Keep each new formation near the player without forcing movement through a
  // doorway. The formation remains fully within the expanded arcade field.
  const x=Math.max(arena.x+1000,Math.min(arena.x+arena.w-1000,p.x));
  const y=Math.max(arena.y+1700,Math.min(arena.y+arena.h-300,p.y+350));
  // ── THE SHAPE IS COMPUTED, NOT LOOKED UP ──────────────────────────────
  //
  // `sheetFor(wave.number)` indexed a 72-row authored table. There is no table:
  // `shapeAt` derives the element, the climb and the run from how deep the run
  // is, and is total at any depth.
  const sheet=shapeAt(wave.number);
  // The room's own geometry goes in, so the formation can land on it. Before
  // this the sheet was fetched on the line above and then unused for placement.
  const plan=planEncounter(seed,wave.number,{x:p.x-x,y:p.y-y},0,{local:wave.number,scene:sceneIdAt(wave.number)});
  wave.brief=plan;wave.total=plan.total;wave.remaining=plan.total;
  // THE CADENCE: what level the player is on, in every vocabulary the HUD, the
  // receipt and the break ritual need. Derived, never stored — a resumed run
  // recomputes it from `wave.number` alone.
  // `wave.level` is kept as the SHAPE of this sector, because the HUD and the
  // fight both read it — but there is no level number in it any more, and
  // nothing downstream may compare it to a table.
  // `lap` used to count passes through the six palettes. With one arena there is
  // no lap to be on, and nothing in the codebase read the field, so it is gone
  // rather than pinned at a constant 1.
  wave.level={number:wave.number,sector:wave.number,local:wave.local,scene:sceneIdAt(wave.number),element:sheet.element.id,
    climb:sheet.climb,run:sheet.run,boss:bossAt(wave.number)};
  // CHUNK 4: from a scene's fifth level the roster fights with its FULL
  // rotation. Before that the base verbs are taught; after it the second verbs
  // (FEINT, DRUM, SHED, BRACE, REVERSE…) come in, which is the plan's "the
  // roster gains a job" without changing what a player meets in level 1.
  world.fullRotations=wave.number>=5;
  const mods=state.upgradeModifiers||{};
  for(const spec of plan.specs){
   const hp=spec.kind==='bastion'&&Number.isFinite(mods.bastionArmor)?Math.max(1,2+mods.bastionArmor):undefined;
   combat.add({...(hp==null?spec:{...spec,hp}),x:spec.x+x,y:spec.y+y,id:`sector/${wave.number}/${spec.slot}`});
  }
  const prisms=[...combat.enemies.values()].filter(e=>e.kind==='prism');
  cells.clear();for(let i=0;i+1<prisms.length;i+=2)cells.set(`link/${i}`,{link:{a:prisms[i].id,b:prisms[i+1].id,period:300+i*30,age:0}});
  // The visual field's "cycle" is the scene now, so its palette animates once
  // per 12 levels instead of once per 5 waves.
  state.dimension=createDimensionField(0);
  // ── THE ROOM CHANGES WITH THE LEVEL ───────────────────────────────────────
  //
  // Each level furnishes itself from the scene's kit (Part 3). The geometry is
  // derived from (seed, scene, local), so a resumed run rebuilds exactly the
  // room it left, and two seeds differ by less than a hop.
  //
  // `validateSheet` runs HERE, in the hot path, on purpose: a layout that
  // breaks G1/G2/G3 or lands on the spawn is a soft-lock, and a soft-lock found
  // at level 9 of a run is far more expensive than a failed test. It is O(n^2)
  // over at most five pieces, which is nothing next to the encounter planner.
  const level = { ...wave.level };
  // ── THE LEVEL IS A COURSE, NOT A ROOM ─────────────────────────────────────
  //
  // `geometryFor` builds an enclosed CHAMBER: floor, ceiling, four walls and a
  // decorative pier. Measured, it returned 18 pieces with no start, no goal and
  // no route — a box of blocks to survive in, which is why every act's rooms
  // read as one room. `buildCourse` builds a LINE: start edge to goal edge,
  // every hop inside the reach envelope, climbing further the later the level,
  // gated behind the element that level introduces.
  //
  // The lane is the arena minus its edge band, which is exactly the space the
  // course is authored against.
  const lane = laneFor(arena || GEOMETRY_ARENA);
  // ── THE WORLD DECIDES WHAT CAN BE BUILT ───────────────────────────────
  //
  // `ARENA_KIT` was one fixed list. A world now owns its own furniture
  // vocabulary, which is what makes the foundry feel like cuttable mass and the
  // hollow feel like everything at once. The kit still comes from
  // `level-kit.js` -- a world chooses from the implemented families, it cannot
  // invent one, so a course can never be built from a tag physics does not
  // know.
  const place = worldAt(level.local);
  const furniture = buildCourse(seed, lane, level.local, { kit: place.furniture });
  const problems = courseProblems(furniture);
  if (problems.length) {
    // Never ship a broken room: fall back to the bare floor and say so once,
    // so the failure is visible in QA rather than silently degrading a run.
    world.setGeometry?.([]);
    emit('geometryRejected', { level: wave.number, scene: level.scene, problems });
    state.geometry = null;
  } else {
    world.setGeometry?.(furniture.pieces);
    // The floor datum travels with the sheet: the furniture painter uses it to
    // decide which pieces are standing on the ground (and so cast a contact
    // shadow) and which are hanging in the air (and so must not).
    // THE WALK LINE.
    //
    // This is the one number the whole room is composed against, and I got it
    // wrong twice before reading it off the table:
    //
    //   · the BUILDABLE LANE's bottom (`arena.y + arena.h - 180`) — 1440 px above
    //     the real floor, which painted a second floor through the middle of the
    //     room and made the room look like a catwalk;
    //   · the ARENA's bottom edge minus the cube's half — 12,000 px below where
    //     the cube actually lives, which is off-screen in every frame.
    //
    // The table `levels.js` builds has its floor at `y = +12,000`, and the cube
    // spawns at y = 0 — a full 12,000 px above it, because this game's arena is
    // a giant pinball table whose bottom is a landmark, not a platform. So the
    // surface a level is DESIGNED against is the spawn line, and the furniture
    // is composed upward from it. That is the datum, and it is `-SPAWN.y`-free
    // because the spawn is the origin.
    // ── THE FLOOR DATUM IS THE FEET, NOT THE CENTRE ──────────────────────
    //
    // `groundY: 0` was measured from the settled BODY CENTRE and then drawn as
    // if it were the floor. The cube is `PLAYER_SIZE` tall and its origin is its
    // centre, so the real walk line is half a body below the centre: at a
    // settled centre of 0, the feet are at +23. Painting the line at 0 put the
    // cube straddling it — the single most obvious defect in every screenshot,
    // and the third time this datum has been guessed instead of derived.
    //
    // Derived now: the body settles with its centre at y = 0 and its
    // bottom at y = PLAYER_SIZE / 2.
    // The course's own bounds travel with the geometry so the camera can frame
    // the whole route. Derived from the nodes, never guessed.
    const cs = courseSpanOf(furniture);
    state.geometry = {
      ...furniture,
      // The scene and the slot travel with the geometry: the painter uses the
      // scene for its materials and the HUD names the level by it.
      scene: level.scene,
      archetype: furniture.element?.id ?? null,
      groundY: PLAYER_SIZE / 2,
      courseSpan: cs,
    };
    // ── THE CUBE IS PUT ON THE START PAD, ONCE THE COURSE EXISTS ────────────
    //
    // The order matters and it was wrong: `placePlayer` runs on the director's
    // route change, which happens BEFORE this builder runs, so the cube was
    // placed against last level's geometry — or against none. Measured on the
    // very first sector: the player sat at x = 0 while the course ran from
    // x = -2032 to +2032, in mid-air above nothing, and no dash could move it.
    //
    // Placing it here, immediately after the course is published, is the only
    // order in which the landing point is a fact about the level it is on.
    if (furniture.start) {
      placePlayer(world, { x: furniture.start.x, y: furniture.start.y - CUBE_HALF - 8 });
      stopPlayer(world);
    }
  }
  // ── THE SET: full-screen level design, and none of it collides ──────────
  //
  // The furniture is what you stand on. The SET is what makes the room a place:
  // its back wall and arches, its girders and cables, the struts the camera
  // looks past. It is authored per slot of the act and identical across scenes;
  // the painter supplies each scene's materials, so the same architecture reads
  // as six different places. Never passed to `setGeometry`: the set is scenery,
  // and scenery that stops the cube is a bug.
  // The arcade has one Rush, not a second pace-triggered surge state.
  state.breakthrough=null;
  wave.pace=createSpeedPace(wave.number);wave.cleanBanks=createCleanBanks();
  wave.startDamage=state.damageTaken||0;wave.startScore=state.score||0;wave.startCredits=state.killLedger?.credits||0;
  // CHUNK 3: the goal's "since this sector started" baseline. Taken from the
  // live counters, not assumed to be zero, because banks and crown kills are
  // run-scoped totals that a previous sector already moved.
  wave.startKills=state.kills||0;
  wave.startBanks=wave.cleanBanks.total||0;
  wave.startCrowns=state.killLedger?.rows?.crown?.kills||0;
  wave.startTicks=wave.age||0;
  wave.firstKillTick=-1;
  // CHUNK 4: per-sector notification markers for the wave-mode events this
  // director now publishes (pace hold, clean bank). Reset with the baselines.
  wave.paceNotified=false;
  wave.bankNotified=wave.cleanBanks.total||0;
  // CHUNK 3: ONE LIVE BONUS GOAL PER SECTOR. Chosen from what the field can
  // actually serve (no Crown, no crown goal) and never the same goal twice in a
  // row. It is announced with the sector so the player can play toward it from
  // the first cut rather than discovering it at the payout.
  wave.goal=goalFor({number:wave.number,seed,hasCrown:[...combat.enemies.values()].some(e=>e.kind==='crown')});
  wave.goalPaid=null;
  emit('waveStart',{number:wave.number,total:wave.total,goal:wave.goal.id});
 }
 function startSector(){arcade.sector=wave.number;encounter();}
 // CHUNK 3: the live goal's counters. Everything here already existed per
 // sector (kills, banks, crowns); the goal is the first thing to READ them
 // mid-fight instead of only at the receipt.
 function goalMetrics(){
  return {
   kills:Math.max(0,(state.kills||0)-(wave.startKills||0)),
   hits:Math.max(0,(state.damageTaken||0)-(wave.startDamage||0)),
   banks:Math.max(0,(wave.cleanBanks?.total||0)-(wave.startBanks||0)),
   crowns:Math.max(0,(state.killLedger?.rows?.crown?.kills||0)-(wave.startCrowns||0)),
   paceHeld:!!wave.pace?.held,
   overdrive:(state.overdriveBest||0)>0,
   firstKillTicks:Number.isFinite(wave.firstKillTick)?wave.firstKillTick-wave.startTicks:-1,
   ticks:Math.max(0,(wave.age||0)-(wave.startTicks||0)),
  };
 }
 // Read by the HUD every frame: {goal, fraction, met, text}. Cheap and
 // side-effect free so the presentation layer can call it as often as it likes.
 function goalReadout(){
  if(!wave.goal)return null;
  const m=goalMetrics(),p=goalProgress(wave.goal,m);
  return {goal:wave.goal,fraction:p.fraction,met:p.met,value:p.value,target:p.target,line:p.met?`${wave.goal.label} ✓`:wave.goal.line};
 }
 // Pays the goal exactly once, at the clear boundary, beside the flawless and
 // crown-pace payments rather than as a separate ceremony. Practice runs keep
 // their habit of banking nothing.
 function settleGoal(){
  if(state.practice||!wave.goal||wave.goalPaid)return null;
  const paid=goalPayout(wave.goal,goalMetrics());
  wave.goalPaid=paid?paid.id:false;
  if(!paid)return null;
  gainFracture(state,paid.fracture,emit);
  // The credit row goes through the same ledger shape every kill uses, so the
  // receipt that itemises a run cannot be missing the one payment that was not
  // a kill.
  if(state.killLedger&&Number.isFinite(paid.credits)&&paid.credits>0){
   const rows={...state.killLedger.rows},old=rows.goal||{kills:0,credits:0,points:0};
   state.killLedger={...state.killLedger,credits:Math.min(10000,(state.killLedger.credits||0)+paid.credits),rows:{...rows,goal:{kills:old.kills,credits:old.credits+paid.credits,points:old.points}}};
  }
  if(Number.isFinite(paid.credits))state.score=(state.score||0)+paid.credits*25;
  emit('goalPaid',{...paid,sector:wave.number});
  return paid;
 }
 function settleSectorReward(){
  // The goal is settled even in practice (where it is a no-op) so the flag is
  // set and a later real clear cannot re-pay the same sector's goal.
  settleGoal();
  if(state.practice)return;
  const mods=state.upgradeModifiers||{},hits=Math.max(0,(state.damageTaken||0)-(wave.startDamage||0)),score=Math.max(0,(state.score||0)-(wave.startScore||0));
  if(hits===0){
   if(Number.isFinite(mods.flawlessScore)&&mods.flawlessScore>1)state.score+=Math.floor(score*(mods.flawlessScore-1));
   if(Number.isFinite(mods.flawlessFracture)&&mods.flawlessFracture>0)gainFracture(state,mods.flawlessFracture,emit);
  }
  if(Number.isFinite(mods.crownPace)&&wave.pace?.best>=mods.crownPace){
   gainFracture(state,mods.crownFracture||0,emit);
   if(state.killLedger&&Number.isFinite(mods.crownCredits)&&mods.crownCredits>1){
    const earned=Math.max(0,(state.killLedger.credits||0)-(wave.startCredits||0));
    const extra=Math.max(0,Math.floor(earned*(mods.crownCredits-1)));
    state.killLedger={...state.killLedger,credits:Math.min(10000,state.killLedger.credits+extra)};
   }
  }
  gainFracture(state,FRACTURE_PER_WAVE_CLEAR+(mods.fractureClear||0),emit);
  state.waveMult=(state.waveMult||0)+1;
  admitPost();
  // CHUNK 4: the sector's outcome, for the next sector's fit ranker. Until now
  // `recommendWaveOffer` received `previous: wave.report` and `wave.report` was
  // never built in this mode — the ranker was scoring every card as a blind
  // guess. Same shape as waves.js's report, so one recommender serves both.
  wave.report=Object.freeze({
   ticks:Math.max(0,(wave.age||0)-(wave.startTicks||0)),
   cuts:(state.kills||0)-(wave.startKills||0),
   shots:0,
   score:Math.max(0,(state.score||0)-(wave.startScore||0)),
   hits:(state.damageTaken||0)-(wave.startDamage||0),
   paceBest:wave.pace?.best||0,
   paceHeld:!!wave.pace?.held,
   paceTarget:wave.pace?.target||0,
   cleanBanks:wave.cleanBanks?.total||0,
   bestBanks:wave.cleanBanks?.best||0,
   credits:(state.killLedger?.credits||0)-(wave.startCredits||0),
   goal:wave.goal?.id||null,
   goalMet:!!wave.goalPaid,
   shattered:!!state.shatters,
  });
 }
 // CHUNK 4: THE POST. One run-length card per clear, chosen by the fit ranker
 // that already existed but had no way to be reached. No picker, no pause: the
 // card arrives, the run continues, and the HUD prints what it was and why.
 //
 // Guarded by `postFor` (the sector it was mailed for) rather than a boolean, so
 // a clear that somehow runs twice cannot mail two cards and a later sector is
 // never denied one.
 function admitPost(){
  const sector=wave.number;
  if(state.practice||!postRewards||!postDue(sector)||wave.postFor===sector)return null;
  // The card arrives carrying the sector it came from; that marker is what
  // makes the grant idempotent without a second flag to keep in sync.
  const owned=(state.upgrades||[]).map(x=>x.id);
  const offers=upgradeOffers(seed,sector,{shattered:(state.shatters|0)>0||state.arenaMode==='SHATTERED',owned});
  const pick=choosePost(offers,{next:wave.brief,sword:state.sword,hp:state.hp,previous:wave.report});
  if(!pick)return null;
  const card=offers.find(x=>x.id===pick.id);
  // Mark the sector only AFTER the grant lands: a refused card (already owned,
  // or no upgrade sink) must not burn this sector's post.
  if(!onUpgrade||!onUpgrade(card))return null;
  wave.postFor=sector;
  const post={...pick,sector,name:card.title||pick.name,at:state.elapsed||0};
  state.post=post;
  emit('postPaid',{...post,line:postLine(post)});
  return post;
 }
 function beginRestBeat(sector){
  if(!catalogRewards)return;
  // The continuous field keeps flowing, but a sector crossing gets the same
  // readable half-second landing beat as wave mode. Enemies are staged before
  // the beat so the camera never goes empty; director activity and chooser
  // input remain asleep until the beat is over.
  arcade.rest={sector,age:0,ticks:30};
  wave.phase='combat';
  wave.entry=30;
  wave.upgradeChosen=false;
  wave.offers=[];
  wave.recommendation=null;
 }
 function openCatalogRest(){
  if(!catalogRewards||wave.phase!=='combat'||!arcade.rest)return;
  if(arcade.rest.age<arcade.rest.ticks)return;
  arcade.rest=null;
  wave.phase='choose';
  wave.offers=upgradeOffers(seed,wave.number,{shattered:(state.shatters|0)>0||state.arenaMode==='SHATTERED',owned:(state.upgrades||[]).map(x=>x.id),luckyTwice:!!state.upgradeModifiers?.luckyTwice});
  wave.recommendation=recommendWaveOffer(wave.offers,{next:wave.brief,sword:state.sword,hp:state.hp,previous:wave.report});
  emit('waveRest',{number:wave.number,sector:wave.number,continuous:true});
 }
 function choose(id){
  if(!catalogRewards||wave.phase!=='choose')return false;
  const buff=wave.offers.find(x=>x.id===id);
  if(!buff)return false;
  const persistent=onUpgrade?onUpgrade(buff):false;
  if(!persistent)return false;
  state.waveBuff=buff;
  state.waveShield=state.upgradeModifiers?.shield||0;
  state.held=false;state.invul=Math.max(state.invul,30);wave.upgradeChosen=true;
  wave.offers=[];wave.recommendation=null;wave.phase='combat';wave.entry=30;
  emit('upgradeChosen',{id:buff.id,persistent:true,owned:(state.upgrades||[]).map(x=>x.id)});
  return true;
 }
 startSector();
 // ── THE LEVEL CLEAR ───────────────────────────────────────────────────────
 //
 // A clear now does three things in order, and the order matters:
 //
 //   1. pay the level (goal, flawless, crown, post) — `settleSectorReward`
 //   2. decide whether this clear ENDS THE SCENE — `breakFor(level).due`
 //   3. either run the Dimension Break, or start the next level
 //
 // A break clear does NOT start level 13 itself. Chunk 6 owns the ritual and
 // the travel; until then the break announces itself with a `sceneBreak` event
 // and advances into the next scene's first level, which is the same state the
 // ritual would arrive at. That keeps chunk 1 shippable and lets chunk 6
 // replace exactly one call rather than re-deriving the cadence again.
 function advance(p){
  const finished=wave.number;
  settleSectorReward();
  wave.cleared++;
  state.monolith=false;
  combat.hazards.length=0;combat.links.length=0;
  state.edge=state.edgeMax;state.focus=1;state.invul=Math.max(state.invul,45);
  emit('waveClear',{number:finished,sector:finished,continuous:true,shattered:false});

  // ── THE PALETTE NO LONGER CHANGES, SO NOTHING BREAKS ────────────────────
  //
  // This block used to detect that the run had crossed into the next palette
  // (`sceneIdAt(finished+1) !== sceneIdAt(finished)`), reset a breach counter,
  // and emit `sceneBreak` + `scene`. With ONE arena the comparison is a
  // tautology -- both sides return 'twilight' forever -- so `due` was
  // permanently false and every emission below it was unreachable code. It is
  // removed rather than left gated on a constant that can never change.

  state.band=++wave.number;arcade.sector=wave.number;
  // ── `local` IS DEPTH, NOT A CYCLE ────────────────────────────────────────
  //
  // The deleted table stored `local` (1..12 within a scene). Two consumers read
  // it as a measure of how deep the run is — `courseShape` grows the climb with
  // it, and `levelSetFor` widens the roster — so it must be the ABSOLUTE sector
  // number. Keying it to the element lap (2) made every course reset to the
  // tutorial line every other sector, and the climb never grew.
  wave.local=wave.number;
  state.wardenFought=false;
  // The new sector's world goes in before the wave is announced, so anything
  // reacting to `sector` reads the place it is actually standing in.
  setWorldPhysics(physicsAt(wave.number), world);
  state.worldPhysics=Object.freeze(physicsAt(wave.number));
  state.scene=sceneIdAt(wave.number);
  emit('sector',{band:wave.number,name:nameAt(wave.number),scene:state.scene,world:state.worldPhysics,sector:wave.number});


  // The mid-scene challenge lives at levels 5 and 9 (the two plateaus). The old
  // rule fired only at wave 5 and therefore once per five-wave dimension; the
  // new cadence gives the scene two midpoints, which is what the plan asks for.
  // The mid-act challenge fired at levels 5 and 9 — two authored slots. On an
  // endless run it fires every sixth sector, which is the same "twice an act"
  // rhythm without a table to read it from.
  if(wave.number%6===0&&!state.practice)emit('challenge',{id:'glass',sector:wave.number});

  // ── YOU DO NOT TELEPORT: YOU TRAVEL ────────────────────────────────────
  //
  // Chunk 18 §5.3 is honest that the geometry is rebuilt per level, so the two
  // rooms are separate sheets. What is made continuous is the MOTION and the
  // DIRECTION: the route names the side you left by, the entry names the side
  // you arrive on (always its opposite), and the cube is PLACED on that side
  // instead of wherever it happened to be standing. Leave to the west and you
  // come in from the east -- with the camera holding and no menu in between,
  // which is what a player reads as one journey.
  //
  // The boss's return closes the act's loop: it lands you back in the room the
  // act opened in, entered the way that room's own exit points.
  // ── THE ARRIVAL IS NO LONGER A ROUTE THROUGH A CHAMBER MAP ──────────────
  //
  // `routeFor` came out of `room-route.js`: it modelled a 12-room act as a
  // graph, gave every room an entry side, an exit side and a destination, and
  // looped a boss back to the room the act opened in. Two of its facts still
  // matter and one does not:
  //
  //   the SIDE you arrive on      kept, because the camera holds and the cube
  //                               should face the way it is travelling
  //   the DESTINATION             gone — an endless run never loops back to a
  //                               room it has already cleared
  //
  // So the arrival alternates east/west with the sector count, which is what
  // the route did on a twelve-room cycle and what reads correctly on a run that
  // has no cycle at all.
  const destination=wave.number;
  wave.arrival={side:finished%2===0?'west':'east',via:'travel',from:finished};
  wave.route={entry:{from:wave.arrival.side},exit:{side:wave.arrival.side}};
  // ── THE CUBE LANDS ON THE COURSE'S START PAD ─────────────────────────────
  //
  // `spawnFor` returns a fraction of the ARENA — 22% in from whichever edge you
  // entered. That was correct while a level was a chamber you were dropped into
  // the middle of. A course has a START, and landing anywhere but on its first
  // pad turns the line into a walk-back before it can begin.
  //
  // The pad is `state.geometry.start`, published by `buildCourse`, so the cube
  // arrives on the first platform facing the route it is about to travel.
  const course = state.geometry?.start ? state.geometry : null;
  const arrival = course
    ? { x: course.start.x, y: course.start.y - CUBE_HALF - 24 }
    : { x: arena.x + arena.w*0.22, y: arena.y + arena.h*0.5 };
  // Placed BEFORE startSector, because the encounter formation is positioned
  // relative to the player: arriving at the west edge and meeting a formation
  // authored around the middle of the room is not a transition, it is a mob
  // standing where you are not.
  placePlayer(world,arrival);
  stopPlayer(world);
  emit('roomExit',{number:finished,side:wave.arrival.side,to:destination});
  emit('roomEntry',{number:destination,from:wave.arrival.side,via:'travel',from_number:finished,x:arrival.x,y:arrival.y});

  startSector();beginRestBeat(wave.number);
 }

 // The one-line name the sector chip prints. Kept local so this director does
 // not import the HUD's copy of the same sentence.
 // "TWILIGHT · SECTOR 3 · RAIL" — a place, a depth and a verb. There is no
 // "3/12" because an endless run has no twelve.
 function cadenceLabel(n){
  const s=sceneAt(n),el=elementAt(n),boss=bossAt(n);
  const base=`${s.name} · ${String(n).padStart(2,'0')} · ${el.name}`;
  return boss?`${base} — ${boss.toUpperCase()}`:base;
 }
 function tick(dt=1){
  const p=world.player.position,t=Math.max(0,Math.min(1,dt));
  wave.entry=Math.max(0,(wave.entry||0)-t);
  if(arcade.rest)arcade.rest.age+=t;
  openCatalogRest();
  if(wave.phase==='choose')return;
  const active=state.phase==='playing',directorActive=active&&wave.entry<=0;
  wave.age+=t;wave.remaining=combat.enemies.size;
  if(wave.firstKillTick<0&&(state.kills||0)>(wave.startKills||0))wave.firstKillTick=wave.age;
  // Real enemies, including spawned fragments, must all be defeated. Bosses
  // arrive as an arcade encounter, not as a door or staged transition.
  if(directorActive&&wave.remaining===0){
   // CHUNK 5: level 12 raises the WARDEN, not the landlord. `landlordDue`
   // already skips the break level, and `bossFor` already names the warden
   // there — this is the body that fills that slot.
   if(!state.monolith && bossAt(wave.number)==='warden' && !state.wardenFought){
    state.wardenFought=true;
    const wx=Math.max(arena.x+320,Math.min(arena.x+arena.w-320,p.x));
    const wy=Math.max(arena.y+320,Math.min(arena.y+arena.h-320,p.y-520));
    combat.add({id:'warden/core',kind:'warden',x:wx,y:wy,home:'warden',pinned:true,wavePlaced:true,delay:0,hp:16,maxHp:16});
    wave.remaining=combat.enemies.size;
    state.edge=state.edgeMax;state.focus=1;state.invul=Math.max(state.invul,120);
    emit('wardenRise',{x:wx,y:wy,scene:sceneIdAt(wave.number)});
   }else if(!state.monolith && (landlordDue(wave.number)||state.arenaMode==='SHATTERED')){
    state.monolith=true;
    const mx=Math.max(arena.x+200,Math.min(arena.x+arena.w-200,p.x));
    const my=Math.max(arena.y+200,Math.min(arena.y+arena.h-200,p.y-520));
    combat.add({id:'monolith/core',kind:'monolith',x:mx,y:my,home:'monolith',pinned:true,wavePlaced:true,delay:0,hp:10});
    wave.remaining=combat.enemies.size;
    state.edge=state.edgeMax;state.focus=1;state.invul=Math.max(state.invul,90);
    emit('monolithRise',{x:mx,y:my});
   }else advance(p);
   return;
  }
  const speed=Math.hypot(world.player.velocity.x,world.player.velocity.y);
  wave.pace=stepSpeedPace(wave.pace,{speed:Math.min(speed,(state.moved||0)/Math.max(.001,t)),dt:t,holding:!!state.held,active:directorActive});
  state.bestPace=Math.max(state.bestPace||0,wave.pace.best);
  // CHUNK 4: `paceHeld` was a wave-mode-only event, so the 'HOLD YOUR PACE'
  // lesson could never be earned in the shipped mode even though the run was
  // measuring the same thing every tick. Once per sector, on the first hold.
  if(directorActive&&wave.pace.held&&!wave.paceNotified){wave.paceNotified=true;emit('paceHeld',{number:wave.number,sector:wave.number,continuous:true});onRush?.('speed');}
  // CHUNK 4: same for a clean bank. run.js emits `cleanBank` from the physics
  // path in wave mode; the continuous director does not run that path, so it
  // watches the bank total instead. One event per bank, never a per-tick stream.
  {
   const banks=wave.cleanBanks?.total||0;
   if(directorActive&&banks>wave.bankNotified){
    wave.bankNotified=banks;
    emit('cleanBank',{number:wave.number,sector:wave.number,total:banks,continuous:true});
   }
  }

 }
 return {tick,cells,choose,goal:goalReadout,setPracticeLinks:()=>false,skipBreach:()=>false,dispose(){cells.clear();}};
}
