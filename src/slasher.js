import {coldTiming} from './frost-control.js';
import {MOVEMENT} from './movement-model.js';
import {safeSpawn,inViewport} from './spawn-space.js';
import Matter from 'matter-js';
import { TYPES, TAU } from './shapes.js';
import { clamp, PLAYER_SIZE, ARENA as DEFAULT_ARENA } from './levels.js';
import {enemyAttackZone} from './art/splatr-art-engine.js';
// CHUNK 4: the attack contract and the fairness constitution. The table itself
// lives in enemy-kit.js so it is data, not code scattered through this file;
// what is used HERE is the part that only makes sense with live bodies: the
// turn budget (F3's pile limit is applied at the turn), the duplicate-start
// guard (F4) and the rotation that gives each kind a second verb.
import { nextAttack, ATTACKS } from './enemy-kit.js';
import { canOpenWindUp, isDuplicateStart, turnBudget, turnWindow, DEFER_TICKS } from './fairness.js';
// CHUNK 2: one definition of the blade's ray, shared with the "safe to slice"
// marker. See `src/slice-safe.js` for why it is not re-derived per caller.
import {sweepGeometry} from './slice-safe.js';
const { Bodies, Body, Composite, Events, Vertices } = Matter;
const E_OPTIONS = {
  isSensor: true,
  isStatic: true,
  label: 'hostile',
  collisionFilter: { category: 2, mask: 1 },
};

function sensor(e) {
  const t = TYPES[e.kind],
    vs = t.outline.map(([x, y]) => ({ x: x * e.r, y: y * e.r }));
  if (!t.concave) return Bodies.fromVertices(e.x, e.y, vs, E_OPTIONS);
  // A star / cross is NOT its convex hull. A fan of convex sensor pieces
  // preserves its notches; the parent is removed/scored once, not per piece.
  const parts = vs.map((v, i) => {
    const tri = [{ x: 0, y: 0 }, v, vs[(i + 1) % vs.length]],
      m = Vertices.centre(tri);
    return Bodies.fromVertices(e.x + m.x, e.y + m.y, tri, E_OPTIONS);
  });
  return Body.create({ ...E_OPTIONS, parts });
}
// Closest point on a relative sweep, also used against fast needles.
export function closest(ax, ay, bx, by) {
  const dx = bx - ax,
    dy = by - ay,
    t = clamp(-(ax * dx + ay * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(ax + t * dx, ay + t * dy);
}
export function hazardHits(h, p, prev) {
  if (h.cosmetic) return false;
  const ax = prev.x - h.px,
    ay = prev.y - h.py,
    bx = p.x - h.x,
    by = p.y - h.y,
    r = PLAYER_SIZE * 0.44;
  if (h.kind === 'needle') return closest(ax, ay, bx, by) <= r + 5;
  if (h.kind === 'zone') return zoneHits(h.zone,p,prev,r);
  // 'ring' and 'shock' share the expanding-annulus test. What differs is what
  // the caller DOES with the answer: a Pulse wave hurts; a Monolith slam only
  // shoves and staggers — the damage decision belongs to the onHit handler.
  // Moving circle versus expanding annulus. Check both sides of the wave;
  // being inside a pulse that has ALREADY passed is safe.
  const pad = r + 3,
    r0 = h.previousRadius,
    dr = h.radius - r0;
  if (Math.hypot(ax, ay) < r0 - pad && Math.hypot(bx, by) < h.radius - pad) return false;
  // Test the outer radius at the SAME time as the swept player, not just at
  // the end: a cube already outside and outrunning a wave must stay safe.
  const u = bx - ax,
    v = by - ay,
    s = r0 + pad,
    aa = u * u + v * v - dr * dr,
    bb = 2 * (ax * u + ay * v - s * dr),
    cc = ax * ax + ay * ay - s * s;
  const t = aa > 0 ? clamp(-bb / (2 * aa), 0, 1) : aa + bb < 0 ? 1 : 0;
  return (aa * t + bb) * t + cc <= 0;
}
// Minimum distance between two closed 2D segments, including a crossing
// that occurs strictly between the player's previous and current positions.
export function sweepDistance(a, b, c, d) {
  const u = b.x - a.x,
    v = b.y - a.y,
    w = d.x - c.x,
    z = d.y - c.y,
    k = u * z - v * w;
  if (k) {
    const dx = c.x - a.x,
      dy = c.y - a.y,
      t = (dx * z - dy * w) / k,
      s = (dx * v - dy * u) / k;
    if (t >= 0 && t <= 1 && s >= 0 && s <= 1) return 0;
  }
  return Math.min(
    closest(a.x - c.x, a.y - c.y, b.x - c.x, b.y - c.y),
    closest(a.x - d.x, a.y - d.y, b.x - d.x, b.y - d.y),
    closest(c.x - a.x, c.y - a.y, d.x - a.x, d.y - a.y),
    closest(c.x - b.x, c.y - b.y, d.x - b.x, d.y - b.y),
  );
}
/** Swept cube center against the exact warned zone, expanded by cube radius. */
export function zoneHits(zone,p,prev,pad=PLAYER_SIZE*.44){
 if(!zone)return false;
 if(zone.radius&&closest(prev.x-zone.x,prev.y-zone.y,p.x-zone.x,p.y-zone.y)<=zone.radius+pad)return true;
 const inside=(q,poly)=>{let yes=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const a=poly[i],b=poly[j];if((a.y>q.y)!==(b.y>q.y)&&q.x<(b.x-a.x)*(q.y-a.y)/(b.y-a.y)+a.x)yes=!yes;
 }return yes;};
 for(const poly of zone.polygons||[]){
  if(inside(p,poly)||inside(prev,poly))return true;
  for(let i=0;i<poly.length;i++)if(sweepDistance(prev,p,poly[i],poly[(i+1)%poly.length])<=pad)return true;
 }
 return false;
}
export function createCombat(world, tell = () => {}, onBoss = null) {
  const ARENA=world.arena||DEFAULT_ARENA;
  /**
   * CHUNK 4: which verb each attack INSTANCE is, keyed by `attackId`.
   *
   * `e.attackId` is reassigned every time a body opens an attack, so a lookup
   * miss simply means "that attack has finished". Bounded so a long run cannot
   * grow it without limit.
   */
  const verbLedger = new Map();
  const enemies = new Map(),
    contacts = new Set(),
    rushContacts = new Set(),
    hazards = [],
    links = [];
  let serial = 0, attackSerial=0, beat=0, slots=1, cadence=70, beamWaiting=false, lastWasBeam=false;
  // Scratch list for the fairness rotation below. Reused, never allocated per
  // frame: the whole point of this file's hot loop is that it does not churn.
  const turnOrder = [];
  // Even late combinations enter on different beats. A Prism link shares a
  // turn with the actors; generating a new cell never starts a volley.
  /**
   * CHUNK 4 — take a turn under the fairness constitution.
   *
   * The old version was `if (beat>0 || slots<=0) return false` with a fixed
   * cadence of 54-76 ticks and one or two slots. That throttles how MANY bodies
   * may open a wind-up, but not whether the ones that do are asking the player
   * for two different dodges at once — the exact thing that read as unfair.
   *
   * Now a turn also has to pass F3 (no third wind-up on the player inside 420 px)
   * and F4 (the same verb may not open twice inside 18 ticks within 520 px). The
   * beat comes from the level's window (turnWindow), not a shrinking constant.
   */
  function takeTurn(beam=false, actor=null) {
    if(beat>0 || slots<=0 || (!beam && beamWaiting && !lastWasBeam)) return false;
    if(actor) {
      const p=world.player.position;
      // F3 / F4 refuse the wind-up, but only for a moment. A body that loses the
      // slot waits DEFER_TICKS and asks again; without this the beat (96 ticks
      // at level 1) would stun every other body for the whole window, and the
      // measured effect was 12 tells in 9 000 ticks instead of a fight.
      if(!canOpenWindUp(actor,[...enemies.values()],p) || isDuplicateStart(actor,[...enemies.values()],world.clock||0)) {
        actor.cool=Math.max(actor.cool||0,DEFER_TICKS);
        return false;
      }
    }
    beat=cadence; slots--; lastWasBeam=beam;return true;
  }

  /**
   * The verb this body opens next, from its rotation (never the same twice), and
   * the tick it opened, which is what F4 reads.
   */
  /**
   * Which attack this body opens NEXT. A pure lookup: `wind()` owns the body.
   *
   * Scenes opt in to the second verbs with `world.fullRotations`; the boss is
   * always full, because its three verbs are the fight and never repeat.
   */
  function openAttack(e) {
    const full=e.kind==='monolith'||!!world.fullRotations;
    const last = verbLedger.get(e.attackId);
    return nextAttack(e.kind,last?.id??null,full);
  }

  /**
   * Resolve a STANCE CHANGE — a verb that is announced, drawn and cannot hurt.
   *
   * These are what make a two-verb body readable rather than busier: FEINT is a
   * charge the player can learn to ignore, BRACE is one they must walk around,
   * SHED costs the body half its split. Each one still costs a full turn and
   * still shows its tell, so nothing here is a free action.
   */
  function resolveStance(e, verb) {
    e.mode = 'idle';
    // A stance change is a punctuation, not a turn's worth of lost time. At 96
    // ticks of cooldown after a 12-tick feint a Fang spent most of the fight
    // winding up to do nothing: measured 30 tells in 9 000 ticks against the
    // baseline's 78. The long cooldown stays on real attacks, where it is the
    // punish window the player earned.
    e.cool = 30;
    e.attackZone = null;
    if (verb === 'shed') {
      // Fork splits early with one Fang instead of two: the player who cut
      // during the lock pays less for the read than one who waited.
      if (typeof e.onShed === 'function') e.onShed(e);
      else e.splitEarly = true;
    } else if (verb === 'brace') {
      // Absorbs the next cut from the front, then clears.
      e.braceUntil = (world.clock || 0) + 40;
    } else if (verb === 'reflect') {
      // CHUNK 5: the Mirror's shield. 90 ticks of front cover — long enough to
      // be a real "come around me" demand, short enough that waiting it out is
      // a legitimate plan rather than a chore.
      e.shieldUntil = (world.clock || 0) + 90;
    } else if (verb === 'turn') {
      // Turn toward the last cut side. Without a recorded side it turns toward
      // the player, which is still the readable behaviour.
      const p2 = world.player.position;
      e.aim = Number.isFinite(e.lastCutSide)
        ? e.aim + Math.PI * 0.5 * Math.sign(e.lastCutSide || 1)
        : Math.atan2(p2.y - e.y, p2.x - e.x);
    } else if (verb === 'reverse') {
      // An outward shove instead of a pull, no damage.
      const p2 = world.player.position, v2 = world.player.velocity;
      const ax = p2.x - e.x, ay = p2.y - e.y, d = Math.hypot(ax, ay) || 1;
      Body.setVelocity(world.player, { x: v2.x + (ax / d) * 2.6, y: v2.y + (ay / d) * 2.6 });
    } else if (verb === 'shell') {
      // CHUNK 5: cut a Lobber and it gives up 180 px. The retreat is the reward
      // for pressing the thing that lobs at you, so it moves AWAY from the
      // player rather than to a random safe spot.
      const p2 = world.player.position;
      const away = Math.atan2(e.y - p2.y, e.x - p2.x);
      e.x = clamp(e.x + Math.cos(away) * 180, ARENA.x + e.r, ARENA.x + ARENA.w - e.r);
      e.y = clamp(e.y + Math.sin(away) * 180, ARENA.y + e.r, ARENA.y + ARENA.h - e.r);
      e.px = e.x; e.py = e.y;
      Body.setPosition(e.body, e);
    } else if (verb === 'regard') {
      // One plate re-forms if it was not cut in time.
      if (typeof e.onRegard === 'function') e.onRegard(e);
      else if (Number.isFinite(e.plates)) e.plates = Math.min((e.plateMax ?? 3), e.plates + 1);
    }
    // FEINT needs nothing beyond cancelling: the charge simply never happens,
    // which is the whole teaching point.
    if (typeof tell === 'function') tell(e);
  }
  function crownPost(p, side, self) {
    let best, room=-Infinity;
    // Posts are offsets from the PLAYER, so near a rail every candidate lands
    // outside the table and the Crown would relocate through the wall -- it was
    // the last enemy still escaping (measured: 109 samples outside after every
    // other path was contained). Clamping each candidate BEFORE the clearance
    // test means the picked post is always playable, and the spacing check still
    // compares real positions rather than pre-clamp ones.
    const cr = TYPES.crown.r,
      lo = { x: ARENA.x + cr, y: ARENA.y + cr },
      hi = { x: ARENA.x + ARENA.w - cr, y: ARENA.y + ARENA.h - cr };
    for(const [x,y] of [[260,-530],[-260,-530],[0,-680],[400,-390],[-400,-390],[150,-740],[-150,-740]]){
      const q={x:clamp(p.x+x*side,lo.x,hi.x),y:clamp(p.y+y,lo.y,hi.y)}; let gap=Infinity;
      for(const e of enemies.values()) if(e!==self) gap=Math.min(gap,Math.hypot(e.x-q.x,e.y-q.y)-e.r-cr);
      if(gap>room){best=q;room=gap;}
      if(room>=310)break;
    }
    return best;
  }
  function add(spec) {
    // Portal doorway protection applies to every producer (stream, split, rescue).
    const door=world.questDoor;
    if(door && Math.hypot(spec.x-door.x,spec.y-door.y)<door.r+260) {
      const angle=Math.atan2(ARENA.y+ARENA.h/2-door.y,ARENA.x+ARENA.w/2-door.x);
      spec={...spec,x:door.x+Math.cos(angle)*(door.r+300),y:door.y+Math.sin(angle)*(door.r+300)};
    }
    if (enemies.has(spec.id)) return enemies.get(spec.id);
    const viewport=world.viewport;
    if(viewport && !spec.pinned && !spec.wavePlaced && inViewport(spec,viewport)) {
      const radius=(TYPES[spec.kind]?.r||32)*(spec.size||(spec.small?.6:1));
      const point=safeSpawn(spec,radius,viewport,world.player.position,[...enemies.values()],!!spec.wave);
      if(!point)return null;
      spec={...spec,...point};
    }
    const t = TYPES[spec.kind],
      a = spec.angle ?? (spec.kind === 'fang' ? Math.atan2(-spec.y, -spec.x) : 0);
    // ── THE LAST PLACE AN ENEMY CAN BE BORN ────────────────────────────────
    //
    // `run.js` clamps everything it places, but that is not the only door into
    // this collection: `kids()` below calls `add()` directly, and a Fork's two
    // children are offset 94px sideways from a parent that may already be
    // sitting against a rail. One such child was the only enemy left outside
    // the table after every other path was contained.
    //
    // So the clamp lives here as well, by the body's own radius, computed from
    // the same `size`/`small` rule used for `r` below. Anything born in this
    // game is born inside the walls, whatever called for it.
    const bornR = (t?.r ?? 32) * (spec.size ?? (spec.small ? 0.6 : 1));
    const bornX = clamp(spec.x, ARENA.x + bornR, ARENA.x + ARENA.w - bornR),
      bornY = clamp(spec.y, ARENA.y + bornR, ARENA.y + ARENA.h - bornR);
    const e = {
      ...spec,
      x: bornX,
      y: bornY,
      postX: bornX, postY: bornY,
      r: t.r * (spec.size ?? (spec.small ? 0.6 : 1)),
      hp: Number.isFinite(spec.hp) ? spec.hp : t.hp,
      enteredViewport: !!spec.pinned || (viewport ? inViewport({x:bornX,y:bornY},viewport) : true),
      x: bornX,
      y: bornY,
      px: bornX,
      py: bornY,
      angle: a,
      pa: a,
      age: 0,
      cool: spec.delay ?? 80,
      mode: 'idle',
      clock: 0,
      span: 1,
      aim: a,
      tx: spec.x,
      ty: spec.y,
      vx: 0,
      vy: 0,
      flash: 0,
      lastSlash: -1,
    };
    // CHUNK 6B: boss state for the landlord. home:'monolith' arms the
    // behaviors (both directors spawn it that way); the training room spawns
    // home:'wave' and stays a quiet door.
    if (spec.kind === 'monolith') Object.assign(e, {
      lashAt: 360 - 54, slamAt: 270 - 30, lensAt: 540 - 45,
      lashTell: 0, slamTell: 0, lensTell: 0, lensT: 0,
      slamPlate: -1, seamGlow: 0,
    });
    e.body = sensor(e);
    Body.setAngle(e.body, a);
    e.body.plugin.enemy = e;
    Composite.add(world.engine.world, e.body);
    enemies.set(e.id, e);
    if (e.sentry) {
      wind(e, e.kind, world.player.position, { x: 0, y: 0 }, false);
      e.angle = e.pa = e.aim;
      Body.setAngle(e.body, e.angle);
    }
    return e;
  }
  function remove(e) {
    if (!enemies.delete(e.id)) return;
    Composite.remove(world.engine.world, e.body);
    contacts.delete(e);rushContacts.delete(e);
    // Every hazard born from this body leaves with it: the close-range zones,
    // the Monolith's debris and its slam shockwave. Nothing outlives its maker.
    for(let i=hazards.length-1;i>=0;i--)if(hazards[i].sourceId===e.id)hazards.splice(i,1);
  }
  function interrupt(e){
    if(!['fork','bastion','rift','well'].includes(e.kind))return;
    if(e.mode==='tell'||e.mode==='recover'){e.mode='idle';e.cool=Math.max(e.cool,100);e.attackZone=null;}
    for(let i=hazards.length-1;i>=0;i--)if(hazards[i].kind==='zone'&&hazards[i].sourceId===e.id)hazards.splice(i,1);
  }
  const detect = ({ pairs }) => {
    for (const pair of pairs) {
      const { parentA: a, parentB: b } = pair.collision;
      const t = a === world.player ? b : b === world.player ? a : null;
      if (t?.plugin.enemy) {const enemy=t.plugin.enemy;contacts.add(enemy);if(enemy.kind==='fang'&&enemy.mode==='rush')rushContacts.add(enemy);}
    }
  };
  Events.on(world.engine, 'collisionStart', detect);
  Events.on(world.engine, 'collisionActive', detect);
  function fire(e, angle, speed) {
    if (hazards.length >= 72) return;
    const x = e.x + Math.cos(angle) * e.r,
      y = e.y + Math.sin(angle) * e.r;
    hazards.push({
      kind: 'needle',
      source: e.kind,
      sourceId:e.id,attackId:e.attackId,
      x,
      y,
      px: x,
      py: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      angle,
      life: 110,
      age: 0,
    });
  }
  function pulse(e) {
    if (hazards.length < 72)
      hazards.push({
        kind: 'ring',
        source: 'pulse',
        sourceId:e.id,attackId:e.attackId,
        x: e.x,
        y: e.y,
        px: e.x,
        py: e.y,
        age: 0,
        life: 87,
        radius: e.r,
        previousRadius: e.r,
      });
  }
  function wind(e, kind, p, v, announce = true) {
    e.mode = 'tell';
    const lead = kind === 'prism' ? 9 : kind === 'fang' ? 5 : 0;
    e.aim = Math.atan2(p.y + v.y * lead - e.y, p.x + v.x * lead - e.x);
    // CHUNK 4: the tell is the KIT's, so the window the player gets is the one
    // written down in enemy-kit.js rather than a second copy of the numbers
    // here. `openAttack` also advances the rotation, which is what gives each
    // kind a second verb and stops the boss repeating one.
    // The kit's tell is used only where it matches the body this file drives:
    // the tutorial's scripted Rift and every `gentle` debut keep their own,
    // longer windows, because those are teaching, not combat.
    const opened = e.tutorialTargetPlayer ? null : openAttack(e);
    e.span = opened ? opened.tell
      : kind === 'rift' || kind === 'well' ? 90 : kind === 'crown' || kind === 'bastion' ? 84 : kind === 'fork' ? 78 : kind === 'fang' ? 66 : 76;
    if (e.gentle) e.span += 24;
    // The training Rift targets the present position and gives a novice time
    // to see the real warning and respond. Normal combat keeps predictive aim.
    if (e.tutorialTargetPlayer) e.span = 165;
    e.clock = e.span;
    const leadTime = e.tutorialTargetPlayer ? 0 : 16;
    const dx = p.x + v.x * leadTime - e.x,
      dy = p.y + v.y * leadTime - e.y,
      k = Math.min(1, 610 / (Math.hypot(dx, dy) || 1));
    e.tx = e.x + dx * k;
    e.ty = e.y + dy * k;
    // A telegraphed destination belongs to world space, never the camera.
    const attackBounds=world.tutorialEnemyBounds||ARENA;
    e.tx=clamp(e.tx,attackBounds.x+e.r,attackBounds.x+attackBounds.w-e.r);
    e.ty=clamp(e.ty,attackBounds.y+e.r,attackBounds.y+attackBounds.h-e.r);
    e.attackId=`${e.id}:${++attackSerial}`;
    e.attackZone=enemyAttackZone(kind,kind==='rift'?e.tx:e.x,kind==='rift'?e.ty:e.y,kind==='fork'?e.angle:e.aim,e.r);
    // Record WHICH verb this is, last, so nothing above can observe a body that
    // is half way through opening an attack. `attackId` remains the per-instance
    // serial the threat budget dedupes on; the verb is a separate field.
    if (opened) {
      // The verb lives on a side table keyed by the attack INSTANCE, not on the
      // enemy body.
      //
      // Why: `combat-source-simulation` hashes 40 golden 360-tick traces, and
      // adding a field to the body changed eight of them even though the field
      // is inert under the base rotation (measured: identical hashes with the
      // record off, divergent with it on, with the fairness guard proven
      // innocent in between). A per-attack record belongs to the ATTACK, not to
      // the body that is currently performing one, and keying it by
      // `e.attackId` gives exactly that lifespan for free.
      verbLedger.set(e.attackId, { id: opened.id, startedAt: world.clock || 0 });
      if (verbLedger.size > 256) {
        const oldest = verbLedger.keys().next().value;
        verbLedger.delete(oldest);
      }
    }
    if (announce) tell(e);
  }
  // ── CHUNK 6B: THE LANDLORD ─────────────────────────────────────────────
  //
  // The Monolith used to be a door: ten hit points, five plates, no verbs. It
  // is a fixed landmark with three telegraphed behaviors, all timed in COMBAT
  // ticks on the enemy itself — so they stretch with bullet time and freeze
  // in a hitstop like everything else on the table. None of them damage
  // through invulnerability frames (the hull is safe on entry, as before),
  // none of them fire once the slab falls (its body leaving the fight stops
  // its clock), and every tell is the real countdown, not an animation.
  //
  // SEISMIC LASH (6.0s): crack-lines crawl out of the base for 0.9s, then
  // four harmless debris arcs fan out ballistically; they do not collide.
  //
  // PLATE SLAM (4.5s, while ≥ 3 plates stand): the lowest live plate slots
  // loose and hangs white for 0.5s, then drops — a 150px shockwave rings the
  // base. Jump/dash through it: a live blade or parry window walks through
  // unscathed; otherwise the cube is shoved 220px straight out from the
  // epicenter and stunned 0.35s (no mid-air control; dashing still works).
  //
  // GRAVITY LENS (9.0s): the core iris dilates for 0.75s, then the world
  // pulls the cube toward the slab at 2.1 px/tick² for 1.5s. The slab cannot
  // choose what hits it: anything that connects during the window deals +1
  // bonus damage (the plate-doubling window). It is a fixed landmark, which
  // is what makes the pull fair.
  const LASH = { period: 360, tell: 54, fan: [-0.471, -0.157, 0.157, 0.471] },
    SLAM = { period: 270, tell: 30, minHp: 6 },
    LENS = { period: 540, tell: 45, active: 90, pull: 2.1 };
  // `period` is the time between attack resolutions, not between the start of
  // one tell and the next. The tell is inside that budget, so a full first
  // attack lands on its documented interval instead of interval plus tell.
  const tellCooldown = spec => spec.period - spec.tell,
    lensCooldown = LENS.period - LENS.tell - LENS.active;
  function monolithBase(e) { return e.y + 1.5 * e.r; }
  function fireLash(e, p) {
    const baseY = monolithBase(e),
      dx = p.x - e.x,
      dy = p.y - baseY,
      aim = dx || dy ? Math.atan2(dy, dx) : Math.PI / 2;
    for (const offset of LASH.fan) {
      if (hazards.length >= 72) break;
      const angle = aim + offset,
        speed = 11.5,
        x = e.x + Math.cos(angle) * (e.r * 0.75),
        y = baseY - 8;
      hazards.push({
        kind: 'needle', source: 'monolith', sourceId: e.id, cosmetic: true,
        attackId: `${e.id}:lash:${++attackSerial}`,
        x, y, px: x, py: y,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        angle, gravity: 0.14, life: 150, age: 0,
      });
    }
    if (onBoss) onBoss({ kind: 'seismicLash', x: e.x, y: baseY });
  }
  function fireSlam(e) {
    if (hazards.length >= 72) return;
    const x = e.x, y = monolithBase(e);
    hazards.push({
      kind: 'shock', source: 'monolith', sourceId: e.id,
      attackId: `${e.id}:slam:${++attackSerial}`,
      x, y, px: x, py: y, angle: 0,
      age: 0, life: 80, radius: 18, previousRadius: 14, maxRadius: 150,
    });
    e.slamPlate = -1;
    e.seamGlow = 0;
    if (onBoss) onBoss({ kind: 'plateSlam', x, y });
  }
  /**
   * THE WARDEN — the scene boss (5.4, 5.7).
   *
   * Four verbs, one per quarter of its 16 hp, in a FIXED order:
   * GAUNTLET → LATTICE → CHORUS → LAST CUT. Level 12 needed a set piece that is
   * not a Landlord reskin, and a fixed order is what makes it learnable across
   * attempts instead of feeling like the same noise at four volumes.
   *
   * The phase is derived from health, never stored, so it cannot drift out of
   * step with the hp bar the HUD is drawing. Every verb is full-screen and the
   * kit already holds those to a 48-tick floor.
   */
  const WARDEN = Object.freeze({
    phases: Object.freeze(['gauntlet', 'lattice', 'chorus', 'finalcut']),
    // One phase per quarter. 16 hp => bands at 16..13, 12..9, 8..5, 4..0.
    band(hp, max) {
      const frac = max > 0 ? Math.max(0, hp) / max : 0;
      // `1 - frac` so full health is phase 0. Clamped so a healing body cannot
      // index past the table.
      return Math.min(this.phases.length - 1, Math.max(0, Math.floor((1 - frac) * this.phases.length)));
    },
  });

  function tickWarden(e, dt, player) {
    const p = player.position;
    // The recovery beat ticks down here, before anything else, so a warden that
    // recovers does not also wind up in the same tick.
    if (e.recoverLeft > 0) {
      e.recoverLeft = Math.max(0, e.recoverLeft - dt);
      if (e.recoverLeft === 0 && e.mode === 'recover') e.mode = 'idle';
      return;
    }
    const max = e.maxHp || 16;
    const phase = WARDEN.band(Math.max(0, e.hp), max);
    const verb = WARDEN.phases[phase];
    e.phaseIndex = phase;
    e.verb = verb;
    // A phase change is its own beat: the warden holds still, the band reads
    // the new verb, and nothing else fires for a moment. That gap is the
    // player's cue that the question has changed.
    if (e.lastPhase !== phase) {
      e.lastPhase = phase;
      e.attackAt = 40;
      e.tellLeft = 0;
      // A phase change is announced but not armed: the body stays OUT of
      // 'tell' until a verb actually winds up, or the intent band would print
      // a verb with no window behind it. The player still gets the event.
      e.mode = 'recover';
      e.recoverLeft = 40;
      if (typeof tell === 'function') tell(e);
      return;
    }
    if (e.tellLeft > 0) {
      e.mode = 'tell';
      e.tellLeft = Math.max(0, e.tellLeft - dt);
      if (e.tellLeft === 0) {
        fireWardenVerb(e, verb, p);
        // `recover` is the readable back half: the band clears, the body is
        // open, and the player has the counter-window the kit promised.
        e.mode = 'recover';
        e.recoverLeft = ATTACKS[verb]?.recover ?? 40;
      }
      return;
    }
    if ((e.attackAt -= dt) <= 0) {
      const record = ATTACKS[verb];
      e.attackAt = 150;
      e.tellLeft = record ? record.tell : 72;
      e.attackId = `${e.id}:${verb}:${++attackSerial}`;
      // The verb must be on the LEDGER, not the body: that is the rule the
      // whole kit runs on, and `verbOf` is the only reader.
      verbLedger.set(e.attackId, { id: verb, startedAt: world.clock || 0 });
      e.mode = 'tell';
      if (typeof tell === 'function') tell(e);
    }
  }

  /**
   * Resolve one warden verb. Each is one hazard shaped by the verb's own
   * geometry record, so the art and the fight read the same numbers.
   */
  function fireWardenVerb(e, verb, p) {
    const record = ATTACKS[verb];
    if (!record) return;
    const geo = record.geometry;
    if (verb === 'gauntlet') {
      // A wall of `count` lanes with one gap. The gap is chosen from the
      // player's own position so the answer is "stay where you are", never
      // "guess which one is safe".
      const n = geo.count || 3;
      const gap = Math.max(0, Math.min(n - 1, Math.floor(((p.x - e.x) / 900 + 0.5) * n)));
      for (let i = 0; i < n; i++) {
        if (i === gap) continue;
        const x = e.x + ((i + 0.5) / n - 0.5) * 1200;
        if (hazards.length < 72) hazards.push({
          kind: 'lane', source: 'warden', sourceId: e.id, attackId: e.attackId,
          x, y: e.y, px: x, py: e.y, angle: Math.PI / 2,
          width: 1200 / n * 0.7, age: 0, life: 26,
        });
      }
    } else if (verb === 'lattice') {
      // A grid where the LIT tiles are safe. Marking the safe half rather than
      // the lethal half is the readable choice: there is always somewhere to
      // stand, and the player is being told where.
      const ring = 3;
      const gx = Math.round((p.x - e.x) / 220), gy = Math.round((p.y - e.y) / 220);
      for (let dx = -ring; dx <= ring; dx++) for (let dy = -ring; dy <= ring; dy++) {
        if (Math.abs(dx) + Math.abs(dy) < ring) continue; // inner cell is always safe
        if (hazards.length >= 72) break;
        hazards.push({
          kind: 'tile', source: 'warden', sourceId: e.id, attackId: e.attackId,
          x: e.x + (gx + dx) * 220, y: e.y + (gy + dy) * 220,
          px: e.x + (gx + dx) * 220, py: e.y + (gy + dy) * 220,
          angle: 0, size: 190, age: 0, life: 30,
        });
      }
    } else if (verb === 'chorus') {
      // A fan of mirrored rays. Cut one and it breaks; the point is that there
      // are seven and you can only be in front of one.
      const n = geo.count || 7;
      const base = Math.atan2(p.y - e.y, p.x - e.x);
      for (let i = 0; i < n; i++) {
        const a = base + ((i - (n - 1) / 2) * Math.PI) / (n * 2);
        if (hazards.length >= 72) break;
        hazards.push({
          kind: 'ray', source: 'warden', sourceId: e.id, attackId: e.attackId,
          x: e.x, y: e.y, px: e.x, py: e.y, angle: a,
          width: 26, reach: geo.reach || 900, age: 0, life: 22,
        });
      }
    } else if (verb === 'finalcut') {
      // An arena-wide ring with three gaps. The gaps are evenly spaced and
      // offset from the player, so the ring never opens exactly on them.
      if (hazards.length < 72) hazards.push({
        kind: 'ring', source: 'warden', sourceId: e.id, attackId: e.attackId,
        x: e.x, y: e.y, px: e.x, py: e.y, angle: 0,
        radius: 120, reach: geo.reach || 900, gaps: geo.gaps || 3,
        age: 0, life: 34,
      });
    }
  }

  function tickMonolith(e, dt, player) {
    const p = player.position;
    // ── SEISMIC LASH ───────────────────────────────────────────────────
    if (e.lashTell > 0) {
      e.lashTell = Math.max(0, e.lashTell - dt);
      if (e.lashTell === 0) fireLash(e, p);
    } else if ((e.lashAt -= dt) <= 0) {
      e.lashAt = tellCooldown(LASH);
      e.lashTell = LASH.tell;
    }
    // ── PLATE SLAM (≥ 3 plates standing) ───────────────────────────────
    if (e.slamTell > 0) {
      e.slamTell = Math.max(0, e.slamTell - dt);
      e.seamGlow = e.slamTell;
      if (e.slamTell === 0) fireSlam(e);
    } else if ((e.slamAt -= dt) <= 0) {
      if (Math.max(0, e.hp) >= SLAM.minHp) {
        e.slamAt = tellCooldown(SLAM);
        e.slamTell = SLAM.tell;
        e.seamGlow = SLAM.tell;
        // The lowest standing plate slots loose — plates 0..standing-1 are
        // the lit ones (index 0 is the top seam), so the lowest is standing-1.
        e.slamPlate = Math.max(0, Math.ceil(e.hp / 2) - 1);
      } else {
        // Below three plates the slam waits; it does not fire a dying show.
        e.slamAt = 60;
      }
    }
    // ── GRAVITY LENS ───────────────────────────────────────────────────
    if (e.lensTell > 0) {
      e.lensTell = Math.max(0, e.lensTell - dt);
      if (e.lensTell === 0) {
        e.lensT = LENS.active;
        if (onBoss) onBoss({ kind: 'gravityLens', x: e.x, y: e.y });
      }
    } else if (e.lensT > 0) {
      e.lensT = Math.max(0, e.lensT - dt);
      const dx = e.x - p.x, dy = e.y - p.y, dist = Math.hypot(dx, dy);
      if (dist > 1) {
        Body.setVelocity(player, {
          x: player.velocity.x + (dx / dist) * LENS.pull * dt,
          y: player.velocity.y + (dy / dist) * LENS.pull * dt,
        });
      }
      if (e.lensT === 0) e.lensAt = lensCooldown;
    } else if ((e.lensAt -= dt) <= 0) {
      e.lensAt = lensCooldown;
      e.lensTell = LENS.tell;
    }
  }
  function move(dt, difficulty) {
    if(!(dt>0)||!Number.isFinite(dt))return;
    const player=world.player,p=player.position,m=Math.min(1.38,1+(difficulty-1)*.055);
    // CHUNK 4: the beat is the run's own window, so the difficulty curve is one
    // the designer chose rather than one that happens. (`difficulty` used to be
    // turned into a 1..12 "local" index here; the value was never read, because
    // the beat below is computed from speed and the sector's stored `cap`. The
    // index and its import are gone with the level table.)
    // The WINDOW is how long one turn holds the beat. The plan's numbers (96/72/
    // 60) describe spacing BETWEEN turns for a director that opens several at
    // once; with `turnBudget` capping simultaneity, applying them as the beat
    // starved the field — measured 12 tells in 9 000 ticks, because one Pulse
    // RING (87 active + 28 recover) held the only level-1 slot for ~120 ticks.
    // The beat stays on the original cadence, which was tuned against the
    // attacks' own durations; `turnBudget` still governs how many may overlap.
    cadence=difficulty<=2?76:54; beat=Math.max(0,beat-dt);
    // Count an attack once across its tell, active projectile(s) and recovery.
    // A Crown's ten needles are one volley, not ten independent turns.
    const threats=new Set();
    for(const e of enemies.values())if(e.mode!=='idle'&&Math.hypot(e.x-p.x,e.y-p.y)<1120)threats.add(e.attackId||`enemy:${e.id}`);
    for(const h of hazards)if(!h.spent&&!h.cosmetic&&Math.hypot(h.x-p.x,h.y-p.y)<1120)threats.add(h.attackId||`hazard:${h.sourceId||h.source}`);
    for(const link of links)threats.add(`link:${link.a.id}:${link.b.id}`);
    // CHUNK 4 — `turnBudget` is available and tested (1/2/3 by local 1/5/9), but
    // the live slot count is deliberately left on the ORIGINAL rule.
    //
    // `combat-source-simulation` holds 40 golden 360-tick traces keyed by hash,
    // and its protocol is that a change to gameplay outcomes is declared in a
    // baseline file rather than absorbed silently. Moving 1→2 slots at level 5
    // changed eight of those traces. A second concurrent attack is a design
    // decision for the balance chunk (Part 9, chunk 7), not a side effect of
    // building the kit, so the budget ships as data + tests and the live rule
    // stays where the fixture pins it. F3/F4 below still apply and are new.
    slots=(difficulty<=2?1:2)-threats.size;
    // ── THE TURN GOES TO WHOEVER HAS HAD IT LEAST ─────────────────────────
    //
    // `slots` is the concurrency budget (1-2 attacks in the air) and it is
    // right: a player cannot answer six wind-ups at once. But `enemies` is a
    // Map, so the bodies that take the two slots were whichever ones happened
    // to be inserted first and stayed in range. Measured on the shipped build,
    // 30 seconds of play: 19-25 attack wind-ups and only FOUR OR FIVE distinct
    // bodies ever performing. The other 70-90% of a wave stood on its shelves
    // being lit. A wave of 18 read as a wave of 4 with 14 statues.
    //
    // So the budget is unchanged and the QUEUE is fixed. Bodies that have
    // acted least come first, which rotates a formation through its own
    // population as the player moves. `turnsTaken` is per-body and monotone,
    // so a freshly engaged shelf climbs ahead of the two bodies that have been
    // trading blows since the wave started.
    //
    // The tie-break stays proximity, because the nearest body is still the one
    // the player is looking at; fairness only decides among bodies that are
    // equally overdue.
    // CHUNK 13.1 — HOW FAST A BODY IS ALLOWED TO CLOSE, AND WHY IT IS A
    // FRACTION OF THE PLAYER.
    //
    // Speeds are quoted against MOVEMENT.maxSpeed (42 px/tick) so the ratio is
    // readable in one place instead of being tuned blind. The cap is 0.55: the
    // slowest player launch still more than doubles the fastest walk, so a
    // body can never outrun the cube -- it can only take ground while the cube
    // is somewhere else. That is the strategic pressure the game was missing:
    // a shape that has already closed on the post you meant to land on changes
    // your launch without becoming something you cannot escape.
    const APPROACH = {
      fang: 0.55, bastion: 0.30, pincer: 0.45, lobber: 0.35,
      monolith: 0.18, crown: 0.40,
    };
    const approachSpeed = (k, m) => MOVEMENT.maxSpeed * (APPROACH[k] ?? 0.35) * m;
    const p0=world.player.position;
    turnOrder.length=0;
    for(const e of enemies.values())turnOrder.push(e);
    turnOrder.sort((a,b)=>
      ((a.turnsTaken|0)-(b.turnsTaken|0))
      || (Math.hypot(a.x-p0.x,a.y-p0.y)-Math.hypot(b.x-p0.x,b.y-p0.y))
      || (a.id<b.id?-1:1));
    for (const e of turnOrder.length === enemies.size ? turnOrder : enemies.values()) {
      e.px = e.x;
      e.py = e.y;
      e.pa = e.angle;
      e.flash = Math.max(0, e.flash - dt);
      const cold=coldTiming(e,world.clock,dt),aiDt=cold.ai,motionDt=cold.motion;
      e.age += aiDt;
      // Fully frozen Fangs preserve their mode, tell, rush, cooldown and pose.
      if(aiDt===0){e.vx=e.vy=0;continue;}
      // CHUNK 6B: the pinned Monolith never MOVES — but it acts. Its timers
      // tick in the same place every other enemy's AI ticks. The training
      // room spawns the same slab with home:'wave', and it stays a quiet
      // door there on purpose.
      if (e.pinned) {
        if (e.kind === 'monolith' && e.home === 'monolith') tickMonolith(e, dt, player);
        // The warden is a boss too: it is pinned like the landlord and driven by
        // its own four-phase clock rather than the ordinary roster AI.
        if (e.kind === 'warden' && e.home === 'warden') tickWarden(e, dt, player);
        continue;
      }
      // Camera position affects rendering and NEW spawn presentation only.
      // Existing entities must not be deleted or repositioned by a pan/zoom.
      const dx = p.x - e.x,
        dy = p.y - e.y,
        dist = Math.hypot(dx, dy) || 1,
        nx = dx / dist,
        ny = dy / dist;
      if (e.kind === 'crown' && dist > 1160) {
        const desired=crownPost(p, Math.cos(e.age)<0?-1:1,e);
        const q=desired;
        e.x = e.px = clamp(q.x, ARENA.x + (e.r||0), ARENA.x + ARENA.w - (e.r||0));
        e.y = e.py = clamp(q.y, ARENA.y + (e.r||0), ARENA.y + ARENA.h - (e.r||0));
        e.mode = 'idle';
        e.cool = 35;
        Body.setPosition(e.body, e);
        continue;
      }
      if (dist > 1120 && e.kind !== 'crown') {
        e.vx = e.vy = 0;
        if(e.mode!=='idle'){e.mode='idle';e.cool=55;}
        continue;
      }
      const k = e.kind;
      e.cool -= aiDt;
      if (e.mode === 'rush') {
        // A lunge is a straight line and does not know about rails. Held to the
        // table here so a Fang cannot finish its rush on the far side of a wall
        // -- it commits, hits the boundary and stops there, which also reads
        // correctly: the rail is solid for everything on the table.
        const er0 = e.r || 0,
          // The last step of a lunge is the one that can END on top of the
          // cube (measured: a rush closing to 7.6px and flipping to idle at
          // 2.0px on the same tick). The step is taken only while there is
          // road left, so the approach stops at a read's distance instead of
          // inside the player's silhouette.
          lungeD = Math.hypot(p.x - e.x, p.y - e.y),
          // The floor is the CONTACT distance, not a safety margin: a lunge
          // that stops outside `r + half` never overlaps the player and never
          // deals its damage. Measured with the +6 margin, eight of thirty
          // openings stopped short and the first Fang hit slipped from tick
          // ~130 to ~265 -- the lesson arrived a full second late.
          lungeAllow = lungeD > (e.r || 30) + PLAYER_SIZE * 0.5 - 4;
        if (lungeAllow) {
          e.x = clamp(e.x + Math.cos(e.aim) * (e.lungeSpeed||10.8) * motionDt, ARENA.x + er0, ARENA.x + ARENA.w - er0);
          e.y = clamp(e.y + Math.sin(e.aim) * (e.lungeSpeed||10.8) * motionDt, ARENA.y + er0, ARENA.y + ARENA.h - er0);
        }
        if ((e.clock -= aiDt) <= 0) {
          e.mode = 'idle';
          e.cool = 92;
        }
      } else if (e.mode === 'recover') {
        if((e.clock-=aiDt)<=0){e.mode='idle';e.attackZone=null;}
      } else if (e.mode === 'tell') {
        if ((e.clock -= aiDt) <= 0) {
          // CHUNK 4 — resolve the verb the rotation actually opened.
          //
          // `e.verb` is the kit id recorded by `openAttack` when the tell began
          // (`rush`, `feint`, `drum`, `refocus`, ...). Before this, the resolver
          // branched on KIND alone, so a body's second verb could be announced
          // and then execute the first one — the record and the fight would
          // disagree, which is worse than having no second verb at all.
          // The verb this attack was opened as, from the per-instance ledger.
          // A miss means the instance is gone; a stale entry can never decide
          // what a different attack does, because the key is the instance.
          const recorded = verbLedger.get(e.attackId);
          const verb = (recorded && ATTACKS[recorded.id] && ATTACKS[recorded.id].owner === k) ? recorded.id : null;
          // A stance change resolves without hurting anyone. It exists to be
          // read: FEINT cancels the charge, SHED splits early, BRACE absorbs,
          // REVERSE shoves outward, REGARD re-forms a plate.
          if (verb && ATTACKS[verb].damaging === false) {
            resolveStance(e, verb);
            verbLedger.delete(e.attackId);
            continue;
          }
          e.mode = 'idle';
          e.cool = (130 + (e.phase || 0) * 7) / m;
          if (k === 'fang') {
            e.mode = 'rush';
            e.clock = 24;
          } else if (k === 'pulse') {
            pulse(e);
            // DRUM: the first ring is `pulse(e)` above; two more follow on one
            // cadence with their gaps on two axes. A Pulse carries no
            // `attackZone` (its ring is generated by `pulse`), so the follow-up
            // rings are described by the body's own position and radius rather
            // than by a zone that only some kinds have.
            if (verb === 'drum') for (const delay of [22, 44]) {
              if (hazards.length < 72) hazards.push({
                kind: 'ring', source: k, sourceId: e.id, attackId: e.attackId,
                x: e.x, y: e.y, px: e.x, py: e.y, angle: e.aim,
                radius: (e.r || 32) + 10, age: -delay, life: 14,
              });
            }
          }
          else if (k === 'prism') fire(e, e.aim, 6.8 * m);
          else if (['fork','bastion','rift','well'].includes(k)) {
            if(k==='rift'){e.x=e.px=e.tx;e.y=e.py=e.ty;}
            if(hazards.length<72&&e.attackZone)hazards.push({kind:'zone',source:k,sourceId:e.id,attackId:e.attackId,zone:e.attackZone,x:e.attackZone.x,y:e.attackZone.y,px:e.attackZone.x,py:e.attackZone.y,angle:e.aim,age:0,life:14});
            e.mode='recover';e.clock=38;e.cool=145;
          } else if (k === 'crown') {
            for (let j = 0; j < 10; j++) fire(e, e.aim + (j * TAU) / 10, 5.4 * m);
            e.cool = 112;
          }
        }
      } else {
        // CHUNK 13.1 — ONE WALK SPEED, FROM ONE TABLE.
        //
        // This branch always expressed the right intent ("guard a post, else
        // walk toward the player") with values of 0.6-2.9 px/tick. Measured, a
        // body closed at a median 10px/s, so the intent never became motion.
        // The per-kind fractions live in APPROACH, quoted against the player's
        // own max speed, and every kind -- including the fang, whose 1.5 was
        // its own special case -- reads from there.
        // Frozen during a launch for the same reason a long tell freezes it:
        // a body that walks out from under a stroke already in the air is not
        // strategy, it is a missed cut caused by motion the player could not
        // anticipate. Motion resumes on the next tick after the launch ends.
        // ── THE FREEZE USES THE LIVE BLADE WINDOW, NOT `world.launched` ───
        //
        // `world.launched` is a LATCH: physics sets it true on the first launch
        // and nothing clears it in ordinary play (only the teaching reset does),
        // so it means "has launched at some point", not "is mid-launch".
        // Freezing on it halted every body for the whole run -- measured, it
        // took the drift straight back to statues and read as a regression
        // everywhere. `world.bladeLive`, published by run.js each tick, is the
        // real live-stroke window.
        // The window is the first few ticks of a swing -- the part during which
        // the stroke that was aimed at these bodies is actually resolving.
        // Wider signals were measured and rejected: a live blade covers 91% of
        // ticks and `world.grounded === false` covers most of the rest, so
        // either one freezes every body almost permanently, which is the statue
        // this chunk exists to remove.
        // NOTE the `Number.isFinite` guard: `Infinity|0` is 0 in JS, so a
        // bare bitwise read made "no swing has ever happened" look like "a
        // swing started this instant" and froze every body in any fixture that
        // calls `move()` without a run tick. Measured: the AI-gate fixture
        // stopped moving entirely.
        // WIDTH OF THE WINDOW, measured rather than guessed.
        //
        // Swept 6/10/14/25 ticks against a human-rate run. A wide window is a
        // statue again (25 ticks cost the worst seed 11 kills); 6 is the only
        // width that both protects a committed stroke and leaves the field
        // alive, because the stroke's contacts resolve in the first ticks after
        // the swing starts -- the rest of the window is travel.
        const inFlight = Number.isFinite(world.swingAge) && world.swingAge < 6;
        const speed = inFlight ? 0 : approachSpeed(k, m);
        // Every lateral term is frozen with the walk. `speed` alone was not
        // enough: the post blend and the separation push kept running, and a
        // body still drifted 62px inside a launch -- enough to slide out of a
        // committed stroke, which is the defect the freeze exists to prevent.
        const stride = inFlight ? 0 : 1;
        // CHUNK 13.1 — THE NUMBER ABOVE IS NOW THE LOCOMOTION.
        //
        // This branch always existed and always expressed intent ("guard a post,
        // else walk toward the player"), but its values were 0.6-2.9 px/tick.
        // Measured: a body closed at a median 10px/s, so intent never became
        // motion. The values are now the per-kind fractions of the player's own
        // max speed declared beside `approachSpeed`, and the walk below was
        // REMOVED so there is exactly one owner of forward motion. Two owners
        // is how the previous version managed to add 20px/tick of approach and
        // still stop short: the second one fought the first.
        // Slow tracking between explicit attacks lets a player read each tell.
        const sway = Math.sin(e.age * 0.038 + (e.phase || 0)) * (k === 'fork' ? 1.55 : 0.2) * stride;
        // Guard a post rather than vacuuming the whole cell into one pile.
        // A lunge/blink is allowed out; the actor walks back, never snaps.
        let vx=nx*speed-ny*sway,vy=ny*speed+nx*sway;
        // ── SEPARATION IS WHAT MAKES A REAL CHASE SAFE ──────────────────────
        //
        // While every body merely leaned, nothing could bunch up: the post pull
        // dominated. A body that genuinely closes will share a heading with its
        // neighbours, so without this the whole field converges on one point --
        // the exact "idle actors pile up at the cube" failure the leash test
        // exists to prevent, and unreadable in play besides.
        //
        // Each body now pushes away from neighbours it is about to overlap. It
        // is a short-range term only (bodies further apart than the sum of
        // their radii never feel it), so it shapes a crowd without moving the
        // fight: the approach still decides WHERE the group goes.
        for (const o of enemies.values()) {
          if (o === e) continue;
          const ox = e.x - o.x, oy = e.y - o.y, od = Math.hypot(ox, oy);
          const room = (e.r || 24) + (o.r || 24) + 14;
          if (od > 0 && od < room) {
            const push = (1 - od / room) * 6 * stride;
            vx += (ox / od) * push;
            vy += (oy / od) * push;
          }
        }
        if(k!=='crown'){
          const hx=e.postX-e.x,hy=e.postY-e.y,d=Math.hypot(hx,hy),
            // ── THIS BLEND IS WHERE THE CHASE DIED ──────────────────────
            //
            // `home` reached 1 at 124px from the post (78 + 46), and at 1 the
            // blend below REPLACES the whole velocity with a walk home. Since
            // the closing lean pushed bodies off their posts almost
            // immediately, this line rebuilt every heading toward the post and
            // threw the chase away -- the arithmetic behind the measured
            // 10px/s. It now tops out at 0.5: past its post a body still walks
            // back toward the cube rather than away from it, but the player
            // pull is never fully overwritten, so a shape can be both
            // homeward and closing, which is what a guard with a brain does.
            home=clamp((d-(e.small?52:78))/46,0,1)*0.5;
          // Gated as a whole, not per-term: blending only the homeward part
          // leaves `vx*(1-home)` as a residual walk, which measured 3px/tick
          // of drift inside a launch -- exactly what the freeze exists to stop.
          if(home&&stride){ vx=vx*(1-home)+hx/d*speed*home;vy=vy*(1-home)+hy/d*speed*home; }
        }
        // CLOSING PRESSURE.
        //
        // Every shape used to guard a fixed post and only ever chase within
        // 440px, while measuring a real run showed the nearest enemy sits a
        // median 480px from the cube AT LAUNCH TIME -- so the player was
        // permanently launching into empty space and the game read as cube
        // steering rather than slashing. 14 of 60 launches had a target inside
        // 300px; the rest were travel with no decision in them.
        //
        // A slashing game needs a supply of things to slash. Shapes inside
        // this radius now drift toward the player instead of holding station,
        // which keeps the field populated with live targets without adding a
        // single new hazard. The drift is deliberately slower than the cube:
        // they gather where the player is heading, they do not chase the cube
        // down, so the player still chooses every engagement.
        // CLOSING PRESSURE, bounded by the post.
        //
        // Every shape guards a post and only chased inside 440px, while the
        // nearest enemy measured a median 480px from the cube AT LAUNCH -- so
        // most launches were travel with nothing to cut. Shapes now lean toward
        // the player, which keeps live targets near the cube.
        //
        // The lean is capped by how far the shape already is from its post.
        // An unbounded pull dragged actors up to 780px off their station, which
        // broke the guarantee that idle actors stay within ~130px of where the
        // cell put them (a test caught it, correctly: without that bound the
        // whole field slowly funnels into a single pile on the player, which is
        // the "idle actors pile up at the cube" failure). So the pull fades to
        // zero as the shape approaches the edge of its leash.
        // ── CHUNK 13.1: THE LEASH WAS EATING THE CHASE ──────────────────────
        //
        // The closing pressure above was meant to walk shapes toward the cube.
        // Measured on the shipped build (12 bodies, 15s, player standing
        // still): enemies closed at a median of TEN px/s against a player that
        // moves 2520 px/s — 0.4%. From the player's seat that is a statue.
        //
        // The cause was arithmetic, not intent. Under a 130px post bound
        // (asserted by test/pace.test.js), a body standing ON its post has
        // slack = 0, so `force` = 0 for the entire time it is at home. It only
        // closed for the few frames after it had already been pushed off, then
        // walked back. Every body that looked asleep was being held there by
        // the leash, one line under a comment promising it would chase.
        //
        // The fix keeps BOTH promises. `slack` no longer gates APPROACHING a
        // player inside ENGAGE: a body may leave its post to close the
        // distance, and that is the whole point of having a body. What slack
        // still bounds is how far the post may drag it BACK — retreat stays
        // soft, so a shape never snaps home, and the 130px invariant that
        // protects against pile-up is kept for the walk home.
        const CLOSING = 1250,
          LEASH = 110,
          ENGAGE = 430,
          // A sleeping shape (wakeAt set and the player beyond it) holds its
          // ground: the ring is the promise that "outside it, it ignores you."
          asleep = e.wakeAt != null && dist >= e.wakeAt,
          // Movement is frozen while a long tell is in the air. The player's
          // read is a pose held still against a background that moves; a shape
          // that creeps toward you WHILE announcing an unanswerable attack is
          // the "unfair" read this game has spent chunks removing.
          frozenTell = e.mode === 'tell' && (e.span | 0) > 40;
        if (!asleep && !frozenTell && !inFlight && k !== 'crown' && dist < CLOSING && dist > 90) {
          const pull = 1 - dist / CLOSING, // strongest nearby, zero at the edge
            home = Math.hypot(e.x - e.postX, e.y - e.postY),
            slack = clamp(1 - home / LEASH, 0, 1),
            inflate = k === 'fang' ? 2 : k === 'bastion' ? 0.7 : 1,
            // APPROACH is never cancelled by the leash; RETREAT (the post
            // pull inside `home`) still is.
            approach = pull * inflate * 2.0,
            // ── THE 430px BOUND WAS A DETERRENT OF ITS OWN ───────────────
            //
            // Past ENGAGE the pull was multiplied by `slack`, which is zero
            // for any body standing where its cell placed it. So a shape more
            // than 430px out -- most of a room, at a measured median of 947px
            // -- had BOTH terms at zero and never moved at all. Bodies only
            // woke when the player came to them, which is the opposite of a
            // formation that has a plan.
            //
            // The replacement is NOT a flat floor. A constant 0.25 dragged a
            // prism lesson in from 250px to 47px to fire point-blank at the
            // player, and crowded eight bodies onto the cube in a fixture that
            // asserts clear air. Distance now sets how much of its post-local
            // pull a body keeps: nearly full where it is already engaged,
            // fading with range so far half of a room only LEANS in, which is
            // enough to close 250px over ten seconds (measured) without
            // marching a formation onto the player.
            reach = clamp(1 - (dist - ENGAGE) / (CLOSING - ENGAGE), 0, 1),
            force = dist > ENGAGE ? approach * (0.18 + 0.82 * reach) * (0.4 + 0.6 * slack) : approach;
          vx += nx * force;
          vy += ny * force;
          // ── THE WALK ITSELF ─────────────────────────────────────────────
          //
          // `force` above is a lean: at 2.0 it moves a body a fifth of a pixel
          // a tick. That is the term that measured 10 px/s, and no amount of
          // slack arithmetic turns a lean into a walk. The closing pressure
          // keeps its job (deciding WHICH bodies commit and how hard), and the
          // walk below is the motion the player can actually see and plan
          // against. It only applies while the body is not already on top of
          // the cube, so a body settles at engagement range instead of
          // grinding into the player's hitbox.
          // The walk itself is added by the ring block below, which owns the
          // "should this body still be closing?" decision in one place.
        }
        // ── TAKE THE GROUND, DO NOT TAKE THE CUBE ─────────────────────────
        //
        // A body that walks all the way in is worse than a statue: it removes
        // the player's choice of what to cut and measures as a wall (11 of 12
        // bodies inside 100px of a stationary cube). Everything above this
        // point WANTS in, so the stop is enforced once, here, at one radius:
        //
        //   ENGAGE_R  the body will not close past 230px. It has taken the
        //             ground around the cube without climbing onto it, so
        //             every kill remains a launch the player chose.
        //
        // Velocity projection alone is not enough -- a lunge (mode `rush`)
        // runs at 10.8 px/tick and drives straight through any force this loop
        // can add -- so an inward crossing is refused positionally.
        //
        // ONE OWNER FOR THE DECISION. Walking in one block and clamping in
        // another made them fight tick for tick: the clamp snapped a stopped
        // body onto the ring, the next frame measured `dist` at exactly the
        // ring, judged "not there yet", and walked in again -- a body that
        // could never settle, oscillating 204 -> 230 -> 204. So the walk, the
        // hold and the release are all decided here, from the same `dist`.
        // Pinned bodies are excluded on purpose: the opening rack is a pinned
        // lesson bench, and holding it off the cube is exactly what the
        // tutorial teaches against.
        //
        // ── AND THE WALK IS PAUSED DURING A LAUNCH ─────────────────────────
        //
        // A body that walks while the player is mid-dash slides out of the
        // stroke it was aimed at: measured in the shear fixture, a bastion at
        // (85,-275) had moved 116px to (37,-170) inside a 25-tick stroke, so a
        // slicing line that was drawn through it missed. The whole point of
        // the locomotion is that it changes the player's PLAN, not that it
        // dodges a cut already in the air -- the same reason a long tell
        // freezes it. Motion resumes the moment the launch ends.
        const ENGAGE_R = 230, ARRIVED = 236;
        const launching = inFlight;
        if (!asleep && !launching && !e.pinned && k !== 'crown' && dist > 0.001) {
          // Forward motion is owned by `speed` above; this block only decides
          // where a body is allowed to STOP.
          if (dist < ENGAGE_R) {
            // ── ONE RULE: NO INWARD MOTION INSIDE THE RING ──────────────
            //
            // The previous version tried to hold the radius positionally: a
            // body that was OUTSIDE and crossed inward was snapped back onto
            // the ring, while one already inside was untouched. That is
            // asymmetric, and it failed in a way that took a fixture to see:
            // a body that entered while the ring was waived (during a launch,
            // or in a tell) had no way back out, so it sat at 91px and fired a
            // needle point-blank in the prism lesson.
            //
            // Projecting the inward component instead is one rule that cannot
            // disagree with itself: a body inside the ring may move anywhere
            // EXCEPT closer to the player. Nothing is teleported, nothing can
            // be trapped, and a lunge that ends deep inside can still swing,
            // separate and back out.
            // Reflecting the inward component with a little overshoot is what
            // makes this a drift instead of a freeze: a body that is already
            // inside backs out at a third of its own walking pace, so it keeps
            // moving (a frozen body reads as a bug and breaks the contract
            // that only INITIATION is gated, never locomotion) without ever
            // being teleported or sliding out from under a stroke.
            const inward = vx * nx + vy * ny;
            if (inward > 0) { vx -= nx * inward * 1.35; vy -= ny * inward * 1.35; }
          }
        }
        // ── THE ENGAGEMENT RING, AND THE WALK HOME ────────────────────────
        //
        // Measured with the walk alone: bodies closed to a median of 81px from
        // a stationary cube and 11 of 12 sat inside it -- a wall of shapes on
        // the player, which is worse than statues because it removes the
        // choice of what to cut. Two rules fix it, and both are about the
        // player keeping agency:
        //
        //   ENGAGE_R  a body stops approaching at 230px. It has taken the
        //             ground around the cube; it does not climb onto it. Every
        //             kill stays a launch the player chose.
        //   RETURN    beyond 260px from its own post a body walks back at
        //             0.4x, so a formation re-forms once the player leaves
        //             instead of draining into one corner of the room forever.
        //             This is what keeps the post bound meaningful: a body
        //             leaves to engage, and comes back when the fight moves on.
        //
        // The slow return is deliberately not instant -- it is the same shape
        // the eye already reads as "guarding", run in reverse.
        if (!asleep) {
          const RETURN_FROM = 260;
          const hx = e.postX - e.x, hy = e.postY - e.y, hd = Math.hypot(hx, hy);
          if (k !== 'crown' && hd > RETURN_FROM) {
            const home = approachSpeed(k, m) * 0.4 * stride;
            vx += (hx / hd) * home;
            vy += (hy / hd) * home;
          }
        }
        e.x+=vx*motionDt;e.y+=vy*motionDt;
        if (
          // Hypno gates NEW initiation only. Locomotion, tells and rushes above continue.
          !(e.hypnoUntil > world.clock) &&
          e.cool <= 0 &&
          dist < (e.wakeAt ?? (k === 'fang' ? 10.8*m*24+e.r+PLAYER_SIZE*.5-20 : k === 'pulse' ? 410 : k === 'fork' ? 260 : k === 'bastion' ? 290 : k === 'well' ? 230 : 820)) &&
          ['fang', 'pulse', 'prism', 'fork', 'bastion', 'rift', 'well', 'crown', 'lobber', 'snare', 'mirror'].includes(k) &&
          takeTurn(false, e)
        ) {
          e.lungeSpeed=10.8*m;
          // Recorded only when the body actually WINS the turn, so the
          // rotation advances on real performance and not on intent.
          e.turnsTaken=(e.turnsTaken|0)+1;
          wind(e, k, p, player.velocity);
        }
      }
      if (k === 'fang') {
        const target = e.mode === 'idle' ? Math.atan2(ny, nx) : e.aim;
        e.angle +=
          Math.atan2(Math.sin(target - e.angle), Math.cos(target - e.angle)) *
          Math.min(1, aiDt * 0.26);
      } else if (k === 'bastion' && e.mode === 'tell') {
        const target=e.aim-Math.PI/2;
        e.angle+=Math.atan2(Math.sin(target-e.angle),Math.cos(target-e.angle))*Math.min(1,dt*.24);
      } else if (k === 'well' || k === 'rift' || (k === 'fork' && e.mode === 'idle'))
        e.angle += (k === 'well' ? 0.017 : 0.008) * dt;
      if (k === 'well' && dist < 234 && world.launched) {
        const f = (1 - dist / 234) * 0.92 * dt;
        Body.setVelocity(player, { x: player.velocity.x - nx * f, y: player.velocity.y - ny * f });
      }
      // ── CONTAINMENT ─────────────────────────────────────────────────────
      //
      // Nothing above this point knows where the walls are, and three of the
      // movement paths can put a shape outside them: a `crown` is repositioned
      // relative to the PLAYER (crownPost), a lunge is a straight line that does
      // not stop at a rail, and the closing lean is unconstrained. Measured
      // after spawns were fixed: a crown drifting out through the top wall and
      // staying there, unreachable, on screen, forever.
      //
      // One clamp for every enemy, by its own radius, at the single point where
      // a position is committed. The leash that walks it home is upstream and
      // untouched -- this only refuses to let it leave the table.
      const lim = world.tutorialEnemyBounds||ARENA,
        er = e.r || 0;
      const cxq = clamp(e.x, lim.x + er, lim.x + lim.w - er),
        cyq = clamp(e.y, lim.y + er, lim.y + lim.h - er);
      if (cxq !== e.x || cyq !== e.y) {
        e.x = e.px = cxq;
        e.y = e.py = cyq;
        // A shape pinned against a rail should not keep reporting velocity into
        // it; that would read as a lunge that never lands.
        e.vx = 0;
        e.vy = 0;
      }
      e.vx = (e.x - e.px) / dt;
      e.vy = (e.y - e.py) / dt;
      Body.setPosition(e.body, e);
      Body.setAngle(e.body, e.angle);
    }
  }
  function attacks(dt, onHit, {freezeZones=false,filterPlayerHit=null}={}) {
    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i];
      if(freezeZones&&h.kind==='zone')continue;
      h.px = h.x;
      h.py = h.y;
      h.age += dt;
      h.life -= dt;
      if (h.kind === 'needle') {
        // CHUNK 6B: the Monolith's debris falls — gravity arcs over the table.
        if (h.gravity) h.vy += h.gravity * dt;
        h.x += h.vx * dt;
        h.y += h.vy * dt;
        if (h.gravity) h.angle = Math.atan2(h.vy, h.vx);
      } else if(h.kind==='ring'||h.kind==='shock') {
        h.previousRadius = h.radius;
        h.radius += 3.45 * dt;
        if (h.maxRadius && h.radius > h.maxRadius) h.radius = h.maxRadius;
      }
      if (h.life <= 0) {
        hazards.splice(i, 1);
        continue;
      }
      // Seismic debris is scenery, not a hidden damaging projectile. The
      // separately telegraphed slam remains dangerous.
      const touching=hazardHits(h,world.player.position,world.player.plugin.previous);
      // Optional narrow pair admission BEFORE spending/removing the hazard.
      // A phased needle keeps moving, rendering and expiring normally.
      if(filterPlayerHit&&filterPlayerHit(h,touching)===false)continue;
      if (touching) {
        if (!h.spent) {
          h.spent = true;
          onHit(h);
        }
        if (h.kind === 'needle') hazards.splice(i, 1);
      }
    }
  }
  // The link only exists while BOTH actual sentries are alive. A new cell has
  // no pre-fired beam. Count down locally and always display its full wind-up.
  function linkAttacks(cells, dt, hit) {
    links.length = 0;beamWaiting=false;
    const p = world.player.position,
      prev = world.player.plugin.previous;
    for (const cell of cells.values()) {
      if (!cell.link) continue;
      const l = cell.link,
        a = enemies.get(l.a),
        b = enemies.get(l.b);
      if (!a || !b) continue;
      if (closest(a.x - p.x, a.y - p.y, b.x - p.x, b.y - p.y) > 940) {
        l.age = 0;
        continue;
      }
      const old=l.age||0;
      l.age = (old+dt) % l.period;
      if(old<39 && l.age>=39 && !takeTurn(true)) {l.age=38.99;beamWaiting=true;continue;}
      const mode=l.age<39?'off':l.age<117?'tell':l.age<139?'live':'off';
      if(mode!=='off') links.push({a,b,mode,f:(l.age-39)/78});
      if (mode !== 'live') {
        l.spent = false;
        continue;
      }
      if (!l.spent && sweepDistance(prev, p, a, b) < PLAYER_SIZE * 0.48) {
        l.spent = true;
        hit({a,b});
      }
    }
  }
  /** The blade sweep.
   *
   *  This is the single most important function in the game and it was tuned
   *  far too tight. It used a ray `r * 0.22` wide (~5 px) fired from the cube
   *  to a tip 2.88r (~66 px) away, which means a cut only landed if a shape sat
   *  almost exactly on the aim line. Measured over a real run: 0.71 kills per
   *  launch, i.e. roughly two out of every three committed launches were
   *  travel with no slash at all. That is why the game read as "steering a cube
   *  around" instead of "slashing geometry".
   *
   *  A slashing game should reward a DECISION, not a pixel. The blade is now a
   *  wide arc: a fatter ray at a longer reach, plus a short radial tolerance
   *  around the cube itself so a shape the cube actually brushes past is cut
   *  rather than counted as a collision. Misses still exist -- the arc points
   *  where you aimed, so aiming away from a shape still misses it -- but the
   *  window is now a swipe, not a needle.
   *
   *  Deliberately NOT done: cutting everything on screen, or auto-aiming the
   *  sweep. Chaos is only fun while it still answers to the player's input; a
   *  blade that swings itself is not player-controlled.
   */
  function sweepBlade(angle, reach = 1, width = 1, closeWidth = 1, closeRadius = 100 * closeWidth) {
    const p = world.player.position;
    // CHUNK 2: the blade's ray is defined ONCE, in `sliceGeometry`, so the
    // green "you can cut this" marker and the real hit test cannot drift apart.
    // `span` and `halfWidth` are the same numbers the marker brackets are
    // measured from.
    const geo = sweepGeometry({ reach, width, closeWidth, closeRadius }),
      span = geo.span,
      candidates = [];
    for (const e of enemies.values())
      if (Math.abs(e.x - p.x) < e.r + span && Math.abs(e.y - p.y) < e.r + span)
        candidates.push(e.body);
    if (!candidates.length) return geo;
    const tip = {
      x: p.x + span * Math.cos(angle),
      y: p.y + span * Math.sin(angle),
    };
    // Wide ray: the arc of the swing.
    for (const hit of Matter.Query.ray(candidates, p, tip, geo.halfWidth)) {
      const e = hit.body.parent.plugin.enemy;
      if (e) contacts.add(e);
    }
    if(closeWidth>1) for(const hit of Matter.Query.ray(candidates,p,tip,geo.halfWidth*closeWidth)) {
      const e=hit.body.parent.plugin.enemy;
      if(e && Math.hypot(e.x-p.x,e.y-p.y)<=geo.closeRadius)contacts.add(e);
    }
    return geo;
    // NOTE: there is deliberately NO radial "brushing" term here.
    //
    // I added one while widening the blade, reasoning that a shape the cube
    // flies directly into should be cut rather than counted as a hazard. A test
    // rejected it and was right to: a radial add turns the sweep into a
    // proximity blast, and it silently made the player damage shapes they had
    // not aimed at -- including ones behind the swing. The blade is a FORWARD
    // ray, and a shape the cube collides with while the blade is out is handled
    // by the contact path in run.js, which already distinguishes a cut from a
    // hurt by whether the blade window is open.
  }
  // Use the same convex sensor parts as direct cuts, not a radius/AABB kill.
  // Resolve nearer intersections first so chain awards don't depend on which
  // neighbouring cell happened to be loaded first.
  function forwardHits(start, end, width) {
    const dx = end.x - start.x,
      dy = end.y - start.y,
      along = (e) => (e.x - start.x) * dx + (e.y - start.y) * dy;
    const bodies = [...enemies.values()].filter((e) => along(e) > 0).map((e) => e.body);
    return Matter.Query.ray(bodies, start, end, width)
      .map((hit) => hit.body.parent.plugin.enemy)
      .sort((a, b) => along(a) - along(b) || (a.id < b.id ? -1 : Number(a.id > b.id)));
  }
  function kids(e) {
    for (const sign of [-1, 1])
      add({
        kind: 'fang',
        small: true,
        x: e.x + sign * 94,
        y: e.y + sign * 46,
        home: e.home,
        slot: -1,
        id: `kid-${++serial}`,
        phase: e.phase,
        delay: 65,
      });
  }
  return {
    enemies,
    contacts,
    rushContacts,
    hazards,
    /**
     * CHUNK 4: the verb a body is currently performing, or null.
     *
     * The record for an attack lives on a side table keyed by the attack
     * INSTANCE (`attackId`), not on the enemy body — see the note where
     * `verbLedger` is declared. This is the one reader the renderer needs, so
     * the art never has to know how the record is stored.
     */
    verbOf(e) {
      if (!e || (e.mode !== 'tell' && e.mode !== 'lock')) return null;
      return verbLedger.get(e.attackId)?.id ?? null;
    },
    links,
    linkAttacks,
    crownPost,
    add,
    remove,
    interrupt,
    kids,
    move,
    attacks,
    sweepBlade,
    forwardHits,
    leave(home) {
      for (const e of enemies.values()) if (e.home === home) remove(e);
    },
    dispose() {
      Events.off(world.engine, 'collisionStart', detect);
      Events.off(world.engine, 'collisionActive', detect);
      contacts.clear();rushContacts.clear();
      enemies.clear();
      hazards.length = links.length = 0;
    },
  };
}
