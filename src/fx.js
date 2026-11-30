/**
 * ONE PARTICLE SYSTEM.
 *
 * WHY THIS REPLACED THREE.
 *
 * The engine had three independent pools — a 90-slot dust pool, a spark pool
 * sized by `MOTION.maxSparks`, and a 96-slot dash-stage pool — plus ad-hoc
 * shard arrays, each with its own update loop, its own lifecycle and its own
 * idea of what "dead" means. Between them they allocated objects per emission
 * (`push({...})`), removed with `Array.splice`/`shift` (O(n) inside a frame),
 * and drew particle-by-particle: one `beginPath` … `fill` per particle, which
 * is the expensive part on Canvas 2D.
 *
 * This module is the replacement, and it is deliberately boring:
 *
 *   • FIXED CAPACITY, TYPED ARRAYS. 640 slots in `Float32Array`s. Emission
 *     never allocates after construction, so there is no GC sawtooth and no
 *     frame-time spike at the moment a kill happens — which is exactly the
 *     moment the player is looking at.
 *
 *   • SWAP-REMOVE. A dead particle is overwritten by the last live one and the
 *     live count drops by one. O(1), no `splice`, no `shift`.
 *
 *   • BATCHED DRAW. Particles are bucketed by a small colour index and each
 *     bucket is ONE `beginPath()` … `fill()`. Six fills a frame, not six
 *     hundred. Fill rate is the real cost on Canvas 2D, so the bucket cap is
 *     the number that matters, not the particle count.
 *
 *   • BUDGETED BY IMPORTANCE. `TIERS` gives every event a particle count, a
 *     hit-stop, and a shake. Feedback is proportional to significance — the
 *     single most-repeated rule in the game-feel literature — so a footstep
 *     cannot look like a boss dying.
 *
 *   • NEVER OBSCURES THE HERO. Particles inside `HERO_CLEAR` of the player are
 *     skipped at draw time. The player's own feedback must not hide the player.
 *
 *   • HONOURS REDUCED MOTION. `setReduced(true)` scales counts to a quarter and
 *     drops shake to zero. Not a checkbox: the same curves run at lower weight.
 *
 * The module is pure: no DOM, no globals, no imports. The caller owns the
 * context, the clock and the camera.
 */

export const MAX_PARTICLES = 640;
export const FX_CAPACITY = MAX_PARTICLES;
export const HERO_CLEAR = 90;
/** Six buckets, because six fills per frame is the budget. */
export const PALETTE = Object.freeze([
  '#ffffff', // 0 · flash / spark
  '#7fd4ff', // 1 · cool
  '#ffd23f', // 2 · warm
  '#ff4d6d', // 3 · danger
  '#9a6bd8', // 4 · arcane
  '#3ea294', // 5 · scene accent
]);

/**
 * Feedback tiers. `count` particles, `stop` frames of hit-stop, `shake` px.
 * T0 is not "none" — a footstep is 1–2 motes, which is what makes a run feel
 * like it is touching the world.
 */
export const TIERS = Object.freeze({
  T0: Object.freeze({ count: 2, stop: 0, shake: 0, life: 14, speed: 0.5, size: 1.6, spark: 0.00 }),
  T1: Object.freeze({ count: 5, stop: 0, shake: 0, life: 20, speed: 1.0, size: 2.0, spark: 0.00 }),
  T2: Object.freeze({ count: 9, stop: 2, shake: 1.0, life: 26, speed: 1.8, size: 2.4, spark: 0.28 }),
  T3: Object.freeze({ count: 18, stop: 4, shake: 3.0, life: 34, speed: 2.6, size: 2.8, spark: 0.35 }),
  T4: Object.freeze({ count: 60, stop: 8, shake: 8.0, life: 52, speed: 3.6, size: 3.4, spark: 0.40 }),
});

/**
 * ── SHAPE, BECAUSE A FIELD OF IDENTICAL SQUARES IS NOT AN IMPACT ──────────
 *
 * Every particle in the shipped system was a square shrinking on a linear
 * ramp. Pooled, batched, six fills a frame -- the ENGINEERING was right, and
 * the RESULT was a cloud of identical dots that said "something happened here"
 * without saying WHAT. Measured in the frames: a 9-particle T2 hit and an
 * 18-particle T3 hit were the same picture at different sizes.
 *
 * VFX practice (the VFX Forge emitter vocabulary; Spritory; the Roblox/Roblox-
 * adjacent readability guides) names the distinction this was missing:
 *
 *   BOX     hard-edged debris. Reads as "something broke".
 *   STREAK  stretched along its own velocity. Reads as "something MOVED fast".
 *
 * A hit needs both, in a proportion that depends on how big it was: a footstep
 * is a couple of motes, a T4 break is a spray with sparks in it. `spark` above
 * is the share of each tier emitted as a streak, and it rises with the tier
 * because speed is what makes a streak legible -- a 0.5 px/tick mote stretched
 * along its motion is just a slightly longer mote.
 *
 * T0 and T1 are ZERO on purpose. A five-particle footstep or pickup with one
 * stray streak in it does not read as "a spark among debris"; it reads as a
 * rendering mistake, because there is no crowd for the odd one out to belong
 * to. Sparks begin at T2, where there are enough particles to make a minority
 * legible, and the test pins that boundary.
 *
 * The share stays BELOW half even at T4. Sparks are the bright, saturated,
 * fastest-moving thing on screen; if they outnumber the debris they stop
 * reading as an accent and start being the effect, which makes every big hit
 * look like a firework instead of a break. 0.40 at T4 measured as the point
 * where the burst still reads as "chunks, with light coming off them".
 *
 * Streaks cost one extra transform each, which is why they are a MINORITY and
 * are restricted to the same six fills: the batching win is the whole reason
 * this system can afford 640 particles at 60 Hz.
 */

/** Deterministic PRNG — the same burst replays identically, which matters for
 * the screenshot harness and for tests. */
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * ── DEPTH (E15.1): AN IMPACT SHOULD SAY WHERE IT HAPPENED ──────────────────
 *
 * Floor and sky are now different places — chunk 15 raised the furniture from
 * 39.8% of the lane to 78.8% and gave every room a staircase to the top band.
 * But the effect system still draws the same burst for a kill on the ground and
 * a kill eight hops up, so the new VERTICAL SPACE has no feedback of its own.
 *
 * The depth is not a decoration and it is not a per-burst multiplier someone
 * picked. It falls out of the game's own physics:
 *
 *     a mote thrown into the air falls for  t = sqrt(2h / GRAVITY_PX)
 *
 * At the CROWN's foot (2,430 px above the ground) that is 113 ticks; on the
 * floor it is zero. So high debris genuinely HANGS — it stays on screen ~2.4x
 * longer than ground debris, which is exactly what makes a kill up there feel
 * like it happened in the air instead of on the floor.
 *
 * `depthAt(y)` is that same relationship, normalised: 0 at ground level, 1 at
 * the CROWN's ceiling. Everything downstream reads it, and because the curve is
 * `sqrt` it matches the fall time rather than the height.
 */

/** Ground plane and the highest band's ceiling, in world y. Measured from the
 * shipped lane, not invented: ground y=0, CROWN ceiling y=-2851. */
export const DEPTH_GROUND_Y = 0;
export const DEPTH_SKY_Y = -2851;

/** Band edges as DEPTH (0..1), so the painter and the tests agree on where a
 * band starts without importing the level module into this pure one. */
export const DEPTH_BANDS = Object.freeze({
  FLOOR: 0.00,
  MID: 0.15,
  UPPER: 0.45,
  CROWN: 0.75,
});

/** Depth of a world y, 0 on the ground and 1 at the sky. Clamped, total. */
export function depthAt(y) {
  const t = (DEPTH_GROUND_Y - Number(y || 0)) / (DEPTH_GROUND_Y - DEPTH_SKY_Y);
  return t <= 0 ? 0 : t >= 1 ? 1 : t;
}

/** Which band a depth is in. Used by the tests and the debug overlay. */
export function depthBand(d) {
  const v = d <= 0 ? 0 : d >= 1 ? 1 : d;
  if (v >= DEPTH_BANDS.CROWN) return 'CROWN';
  if (v >= DEPTH_BANDS.UPPER) return 'UPPER';
  if (v >= DEPTH_BANDS.MID) return 'MID';
  return 'FLOOR';
}

/**
 * The two things depth changes, and why only two.
 *
 * LIEFTIME — high debris hangs (the sqrt law above). At full depth a mote lives
 * 2.2x longer. This is the strongest depth cue because it is the one the player
 * reads without looking directly at it.
 *
 * SIZE — high debris is FAINTER, not bigger. A distant object is smaller on a
 * screen, but a particle at 3 px cannot shrink much before it disappears, and
 * shrinking it would make sky hits read as LESS than floor hits when they are
 * rarer and more deliberate. So the ramp is gentle (x0.72 at the sky) and the
 * bulk of the cue is carried by lifetime.
 *
 * Deliberately NOT included: different palette, different shape. Both would
 * compete with the existing tier language (colour is danger, shape is
 * box-vs-streak) and a kill high up would stop being recognisable as a kill.
 */
/**
 * How much of its own count a tier may RECLAIM from live particles.
 *
 * One-directional on purpose: importance may displace the unimportant, never
 * the other way round. A T0/T1 cannot evict anything, so ambient motes are
 * never shoved aside by footsteps. T4 may take half its count (30 of 640 slots)
 * because a boss death is the single most important thing that happens in a
 * level and it must not be silent.
 */
export const RECLAIM = Object.freeze({ T0: 0, T1: 0, T2: 0, T3: 0.25, T4: 0.5 });

export const DEPTH_LIFE_GAIN = 2.2;
export const DEPTH_SIZE_MIN = 0.72;

export function createFX(capacity = MAX_PARTICLES, seed = 1) {
  const N = Math.max(16, capacity | 0);
  const x = new Float32Array(N);
  const y = new Float32Array(N);
  const vx = new Float32Array(N);
  const vy = new Float32Array(N);
  const age = new Float32Array(N);
  const life = new Float32Array(N);
  const size = new Float32Array(N);
  const drag = new Float32Array(N);
  const grav = new Float32Array(N);
  const bucket = new Uint8Array(N);
  // 0..1, the depth the mote was born at. Simulation only uses it for the
  // fall/life arc; the painter uses it to thin the motes that are high up.
  const depth = new Float32Array(N);
  // 0 = box, 1 = streak. A Uint8 flag rather than a shape enum, because the
  // painter only ever asks "is this one stretched".
  const spark = new Uint8Array(N);
  let live = 0;
  let R = mulberry(seed);
  let reduced = false;
  let emitted = 0;
  let dropped = 0;
  let evicted = 0;

  /** Kill slot `i` in O(1) by moving the last live particle into it. */
  function kill(i) {
    const last = live - 1;
    if (i !== last) {
      x[i] = x[last]; y[i] = y[last];
      vx[i] = vx[last]; vy[i] = vy[last];
      age[i] = age[last]; life[i] = life[last];
      size[i] = size[last]; drag[i] = drag[last]; grav[i] = grav[last];
      bucket[i] = bucket[last]; spark[i] = spark[last];
      depth[i] = depth[last];
    }
    live = last;
  }

  /**
   * Emit one burst. `tier` names the budget; `opts` may override the palette
   * bucket, direction, spread and gravity for special cases.
   */
  function burst(px, py, tier = 'T2', opts = {}) {
    const T = TIERS[tier] || TIERS.T2;
    const scale = reduced ? 0.25 : 1;
    // ── DEPTH (E15.1) ────────────────────────────────────────────────────
    // The burst's own y decides how high it happened, so no caller has to
    // compute it and no caller can get it wrong. `opts.depth` exists only for
    // effects with no meaningful position (a HUD flash).
    const d = opts.depth == null ? depthAt(py) : Math.max(0, Math.min(1, opts.depth));
    const lifeGain = 1 + (DEPTH_LIFE_GAIN - 1) * d;
    const sizeLoss = 1 - (1 - DEPTH_SIZE_MIN) * d;
    // ── SELF-BUDGETING (E15.3) ───────────────────────────────────────────
    //
    // `live >= N` DROPS the burst. That is honest at 640 slots, but it means a
    // T4 break fired into a field already holding 600 motes produces a handful
    // of particles while a footstep a moment earlier produced all two of its
    // own — the most important event on screen gets the least feedback, purely
    // because of arrival order.
    //
    // So a burst asks for a SHARE of what is left, AND IT MAY RECLAIM.
    //
    // Asking for the room alone was not enough: measured, with 600-odd ambient
    // motes live, a T4 break was granted 0 particles and the boss kill was
    // visually silent -- the exact inversion this rule exists to prevent. So an
    // important burst is allowed to EVICT the oldest motes still on screen to
    // make its own room. Ambient dust that is about to expire anyway is worth
    // less than the event the player is looking at.
    //
    // The eviction is bounded by the tier: a T4 may reclaim up to half its own
    // count (30 slots), a T2 none. A footstep can never push a boss death out
    // of the way, which keeps the rule one-directional.
    const want = Math.max(0, Math.round(T.count * scale));
    const room = Math.max(0, N - live);
    // NOTE THE PRECEDENCE. `want * RECLAIM[tier] ?? 0` parses as
    // `(want * RECLAIM[tier]) ?? 0`, and `want * undefined` is NaN, which `??`
    // does not catch — so an unknown tier silently produced NaN and evicted
    // nothing. Written out, and defaulted before the multiply.
    const share = RECLAIM[tier] ?? 0;
    const reclaim = Math.min(want - Math.min(want, room), Math.round(want * share));
    for (let k = 0; k < reclaim && live > 0; k += 1) {
      // Oldest-first: the mote closest to expiring is the cheapest to lose.
      let oldest = 0;
      for (let i = 1; i < live; i += 1) if (age[i] / life[i] > age[oldest] / life[oldest]) oldest = i;
      kill(oldest);
      evicted += 1;
    }
    const n = Math.max(0, Math.min(want, Math.max(0, N - live)));
    const dir = opts.dir ?? null;
    const spread = opts.spread ?? Math.PI * 2;
    const base = dir == null ? 0 : Math.atan2(dir.y, dir.x);
    const b = opts.bucket == null ? 0 : opts.bucket | 0;
    const speed = (opts.speed ?? 1) * T.speed;
    for (let k = 0; k < n; k += 1) {
      if (live >= N) { dropped += 1; continue; }   // belt-and-braces; `n` is already clamped
      const i = live++;
      const a = base + (R() - 0.5) * spread;
      const s = speed * (0.45 + R() * 0.85);
      x[i] = px; y[i] = py;
      vx[i] = Math.cos(a) * s;
      vy[i] = Math.sin(a) * s + (opts.rise ?? 0);
      age[i] = 0;
      depth[i] = d;
      life[i] = T.life * (0.7 + R() * 0.6) * lifeGain;
      size[i] = T.size * (0.6 + R() * 0.8) * sizeLoss;
      drag[i] = opts.drag ?? 0.94;
      grav[i] = opts.grav ?? 0.06;
      bucket[i] = (b + (R() < 0.25 ? 1 : 0)) % PALETTE.length;
      // Shape is decided per particle so a single burst is a MIX, not a vote.
      // A caller may force it (`opts.spark`) for effects that are all one kind
      // -- a dash trail is all streak, a rubble break is all box.
      spark[i] = (opts.spark == null ? R() < (T.spark ?? 0) : R() < opts.spark) ? 1 : 0;
      emitted += 1;
    }
    return n;
  }

  /** Advance every live particle. `dt` is in ticks; 1 is one 60 Hz frame. */
  function step(dt = 1) {
    for (let i = 0; i < live;) {
      age[i] += dt;
      if (age[i] >= life[i]) { kill(i); continue; }   // no increment: `i` refilled
      vx[i] *= drag[i];
      vy[i] = vy[i] * drag[i] + grav[i] * dt;
      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;
      i += 1;
    }
  }

  /**
   * Hand the frame to a PAINTER.
   *
   * This module simulates; it does not paint. All Canvas work lives in the art
   * engine (`test/art-engine.test.js` enforces that with a source scan, and it
   * is a good rule: art must be portable and the game must not smuggle drawing
   * into a dozen modules). So `paint` walks the six buckets and calls a sink
   * the engine supplies:
   *
   *   sink.begin()                 start one path for this colour
   *   sink.rect(x, y, w, h)        add a mote
   *   sink.fill(colorIndex)        commit that path
   *
   * Six fills a frame instead of six hundred, and no allocation: the sink is
   * created once by the caller and closed over the context.
   */
  function paint(sink, hero = null) {
    if (!live) return 0;
    let fills = 0;
    for (let b = 0; b < PALETTE.length; b += 1) {
      let opened = false;
      for (let i = 0; i < live; i += 1) {
        if (bucket[i] !== b) continue;
        if (hero) {
          const dx = x[i] - hero.x, dy = y[i] - hero.y;
          if (dx * dx + dy * dy < HERO_CLEAR * HERO_CLEAR) continue;
        }
        const t = age[i] / life[i];
        // A mote high in the frame draws SMALLER — the other half of the depth
        // cue. It is a gentle ramp (x0.72 at the sky) because a 2 px mote cannot
        // lose much before it stops existing, and because the cue that really
        // reads at 60 Hz is lifetime, which `burst` already applied.
        const r = size[i] * (1 - depth[i] * 0.28) * (1 - t * 0.7);
        if (r <= 0.2) continue;
        if (!opened) { sink.begin(); opened = true; }
        // A square mote, not an arc: an arc costs ~3x a rect and at 3 px the
        // difference is invisible at 60 Hz.
        if (spark[i]) {
          // ── A STREAK IS A QUAD ALONG THE VELOCITY, NOT A LINE ───────────
          //
          // Drawn as a thin rotated rectangle: four points, one path, same
          // single fill as the boxes it shares a bucket with. The length comes
          // from SPEED, so a fast mote is a long streak and a slow one is a
          // dot -- which is what makes the difference read at 60 Hz instead of
          // looking like a rotation the player cannot decode.
          //
          // It also shrinks along its length as it ages (`1 - t*0.7`, the same
          // ramp as the boxes) but keeps more of its width, so the trail thins
          // toward a point rather than telescoping.
          const sp = Math.hypot(vx[i], vy[i]);
          if (sp < 0.35) { sink.rect(x[i] - r, y[i] - r, r * 2, r * 2); continue; }
          // MEASURED, THEN SHORTENED. The first version reached 7r long and the
          // rendered sheet showed why that is wrong: at gameplay scale a spark
          // three times the length of the debris beside it stops reading as
          // "a fast thing" and starts reading as a RAY painted over the effect.
          // 3.2r with a 0.45 half-width keeps it a streak you can still see the
          // motion in, and the taper (`1 - t`) makes it die into a point.
          const len = Math.min(r * 3.2, r + sp * 1.5) * (1 - t * 0.35);
          const ux = vx[i] / sp, uy = vy[i] / sp;
          const hw = r * 0.45;
          sink.quad(
            x[i] - ux * len, y[i] - uy * len,
            x[i] + ux * len, y[i] + uy * len,
            hw,
          );
        } else {
          sink.rect(x[i] - r, y[i] - r, r * 2, r * 2);
        }
      }
      if (opened) { sink.fill(b); fills += 1; }
    }
    return fills;
  }

  return {
    burst,
    step,
    paint,
    /** Clear without allocating (a new run, a scene change). */
    clear() { live = 0; },
    setReduced(on) { reduced = !!on; },
    reseed(s) { R = mulberry(s >>> 0); },
    stats: () => ({ live, capacity: N, emitted, dropped, evicted, reduced }),
    /** Read-only view for tests and for the debug overlay. */
    read: () => ({
      live,
      x: x.subarray(0, live),
      y: y.subarray(0, live),
      bucket: bucket.subarray(0, live),
      depth: depth.subarray(0, live),
      life: life.subarray(0, live),
      size: size.subarray(0, live),
    }),
  };
}

/**
 * Hit-stop and shake, as a decaying budget rather than a per-frame random.
 *
 * `stop` is frames of frozen simulation; `shake` is a trauma value in 0..1 that
 * DECAYS, and the offset is sampled from it, so the screen settles instead of
 * buzzing. Randomising the offset every frame is the classic mistake: it reads
 * as static, not as impact.
 */
export function createFeel() {
  let stop = 0;
  let trauma = 0;
  let seed = 7;
  return {
    /** Register an event; returns the frames of hit-stop it asks for. */
    hit(tier = 'T2') {
      const T = TIERS[tier] || TIERS.T2;
      stop = Math.max(stop, T.stop);
      trauma = Math.min(1, trauma + T.shake / 12);
      return T.stop;
    },
    /** True when the simulation should be frozen this frame. */
    tick() {
      if (stop > 0) { stop -= 1; return true; }
      return false;
    },
    /** Camera offset for this frame, in CSS px. Never applied to the body. */
    offset(motion = true) {
      trauma *= 0.88;
      if (!motion || trauma < 0.004) { trauma = trauma < 0.004 ? 0 : trauma; return { x: 0, y: 0 }; }
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const a = (seed / 0x7fffffff) * Math.PI * 2;
      const m = trauma * trauma * 8;
      return { x: Math.cos(a) * m, y: Math.sin(a) * m };
    },
    state: () => ({ stop, trauma }),
    reset() { stop = 0; trauma = 0; },
  };
}
