/**
 * H9 DUAL BOTS — the stand-in for playtesters.
 *
 * ── WHAT THE SPEC ASKS FOR ─────────────────────────────────────────────────
 *
 *   EXPERT bot: perfect inputs.
 *   NOVICE bot: 300 ms reaction delay, ±6° aim noise, 10% input drop,
 *               no memory across attempts.
 *   Both use the real sim.
 *   Bot pathing uses the real movement envelope + slash + bank + charge economy.
 *
 * The last two lines are the whole design. A bot that models what it THINKS the
 * game does measures the model, not the game. So a bot here is a POLICY: every
 * tick it calls `run.nearest()`, `run.dash()`, `run.state` — the same API the
 * player's inputs reach — and never touches the world directly.
 *
 * ── WHY THE NOVICE IS A WRAPPER, NOT A SECOND POLICY ───────────────────────
 *
 * The three novice defects are all defects OF THE INPUT CHANNEL, not of
 * intent: a 300 ms delay, 6 degrees of noise, and a 10% chance of the input
 * never arriving. So the novice runs the EXPERT policy and then degrades what
 * comes out. That is the honest model — a novice is not trying to do something
 * different, they are trying to do the same thing badly — and it means the two
 * bots cannot silently drift into solving different problems.
 *
 * "No memory across attempts" is the one that is not an input defect: it means
 * the bot cannot learn a course. It is implemented by giving each attempt a
 * fresh bot with no carried state, which is what a fresh `createRun` already
 * is. Nothing may be memoised between attempts.
 *
 * ── DETERMINISM ────────────────────────────────────────────────────────────
 *
 * A bot must be reproducible or its measurements are not comparable run to run.
 * Every random draw comes from a seeded stream local to the bot, never from
 * `Math.random`. H1 (the sim is deterministic for a seed + input sequence) was
 * verified first — see the determinism probe — because without it PAR would be
 * measuring noise.
 */

/** The base slash reach in pixels, before the course's own multiplier. (§5.) */
export const SLASH_REACH_PX = 120;

/** The reaction budget §18-V4 works in. */
export const NOVICE = Object.freeze({
  reactionMs: 300,
  aimNoiseDeg: 6,
  dropRate: 0.10,
});

/** 60 Hz: the tick is the sim's own unit. */
export const TICK_HZ = 60;
export const REACTION_TICKS = Math.round((NOVICE.reactionMs / 1000) * TICK_HZ);

// ── A SEEDED STREAM (never Math.random) ────────────────────────────────────
/**
 * mulberry32. Small, fast, and — unlike Math.random — reproducible, which is
 * the only property that matters for a bot whose numbers go into a save file.
 */
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── THE POLICY ─────────────────────────────────────────────────────────────

/**
 * What the expert wants to do this tick.
 *
 * Returns a COMMAND, not an effect: `{ dash: {x,y} }` or null. The caller
 * applies it, which keeps the policy testable without a live run and lets the
 * novice wrapper degrade the command on the way out.
 *
 * Cost model, from the real rules (§5 "the real movement envelope + slash +
 * bank + charge economy"):
 *
 *   CHARGE  a dash spends one Edge. A bot with no Edge cannot dash, so charging
 *           into the void is a LOSS even if it would kill something. The
 *           policy refuses to dash at 0.
 *   RANGE   a slash reaches `reach` px. Dashing at a target 900 px away is a
 *           wasted charge and a wasted 40 ticks. The policy waits until the
 *           target is inside reach, then commits.
 *   AIM     always at the nearest hostile, which is the same ranking the game
 *           gives the player (`nearest()`), so the bot is not exploiting an
 *           information advantage the player does not have.
 */
export function expertPolicy(run) {
  const s = run.state;
  if (!s || s.phase !== 'playing') return null;

  const target = run.nearest?.();
  if (!target) return null;

  // The body lives on `run.world`, NOT `run.state.world`. Reading the wrong one
  // leaves `p` undefined, and a policy that returns null on a missing position
  // silently does NOTHING for a whole attempt — which is how the first version
  // of this file reported "expert: 0 kills, 0 dashes, dead at tick 524".
  const p = run.world?.player?.position ?? s.world?.player?.position;
  if (!p) throw new Error('H9: cannot find the player body (run.world.player.position)');

  const dx = target.x - p.x;
  const dy = target.y - p.y;
  const dist = Math.hypot(dx, dy);

  // ── THE REAL REACH ─────────────────────────────────────────────────────
  // `s.reach` is a multiplier (1 = the base slash), not pixels.
  const reachPx = (Number.isFinite(s.reach) && s.reach > 0 ? s.reach : 1) * SLASH_REACH_PX;

  // ── THE CHARGE ECONOMY ─────────────────────────────────────────────────
  // No Edge, no dash. Waiting is free; dashing broke is not.
  const edge = Number.isFinite(s.edge) ? s.edge : 0;
  if (edge <= 0) return null;

  // ── THE VECTOR HAS TO BE A VELOCITY, NOT A UNIT VECTOR ─────────────────
  //
  // This is the bug that made the first bot vanish into the floor: `dash(v)`
  // passes `v` straight to `launch()`, which normalises the DIRECTION but takes
  // the MAGNITUDE as the dash speed. A unit vector is therefore a 1 px/tick
  // dash — slower than gravity, so the cube is back on the ground in four
  // ticks. Measured: 3 px per dash, 3 dashes in 600 ticks, never left band 1.
  //
  // The game already solves this properly in `run.suggestion()`: a ballistic
  // lead on the nearest hostile at a real dash speed. The bot uses it rather
  // than re-deriving it, so the bot moves exactly as well as the game's own aim
  // assist says a perfect input moves — which is the definition of H9's
  // "expert: perfect inputs".
  const solution = run.suggestion?.();
  if (!solution) return null;

  // ── DISTANCE DECIDES INTENT ────────────────────────────────────────────
  // Inside reach: commit the kill. Outside: still dash, because the dash is
  // the ONLY movement verb — but keep one charge in reserve so a hostile that
  // arrives at melee range is still answerable.
  if (dist > reachPx && edge <= 1) return null;

  return { dash: solution, closing: dist > reachPx, distance: dist };
}

/**
 * Wrap a policy in the novice's three defects.
 *
 * All three are defects of the INPUT CHANNEL:
 *
 *   delay     a command issued at tick t arrives at t + REACTION_TICKS
 *   noise     the aim vector is rotated by up to ±6°
 *   drop      10% of commands never arrive at all
 *
 * A dropped command is not retried. Retrying would make the drop rate a
 * movement-precision penalty instead of the missed input it is meant to model.
 */
export function novicePolicy(rng, policy = expertPolicy) {
  const queue = [];
  const noise = (NOVICE.aimNoiseDeg * Math.PI) / 180;

  return function novice(run) {
    // The expert's intent for THIS tick.
    const cmd = policy(run);
    // ...is scheduled to arrive REACTION_TICKS later, and may not survive.
    if (cmd) {
      if (rng() < NOVICE.dropRate) {
        // dropped: it never enters the queue. A no-op, not a retry.
      } else {
        const jitter = (rng() * 2 - 1) * noise;
        const c = Math.cos(jitter), sn = Math.sin(jitter);
        const x = cmd.dash.x * c - cmd.dash.y * sn;
        const y = cmd.dash.x * sn + cmd.dash.y * c;
        queue.push({ at: run.state.elapsed + REACTION_TICKS, dash: { x, y } });
      }
    }
    // Deliver anything whose reaction time has elapsed.
    const now = run.state.elapsed;
    while (queue.length && queue[0].at <= now) {
      const due = queue.shift();
      return due;
    }
    return null;
  };
}

// ── RUNNING ATTEMPTS ───────────────────────────────────────────────────────

/**
 * Play one attempt and report what happened.
 *
 * `maxTicks` bounds the attempt because an endless run never ends on its own.
 * The bot plays until it dies, or until the budget runs out — and a budget
 * expiry is reported as `timedOut`, not as a clear, so a measurement can never
 * be inflated by a bot that simply survived the clock.
 */
export function playAttempt(run, { policy, maxTicks = 3600, tick = null, untilBand = null } = {}) {
  const deaths = [];
  const startTicks = run.state.elapsed;
  let ticks = 0;
  // ── WHAT COUNTS AS "CLEARING A COURSE" ────────────────────────────────
  //
  // `state.phase` only says the RUN is alive; nothing advances a continuous
  // ladder from course to course. Reaching a new band is the actual event — the
  // same one that emits 'sector' and gives the run a new district — so an
  // attempt that reaches `untilBand` has done what a course asks, and the stars
  // are paid at that moment.
  const target = Number.isFinite(untilBand) ? Math.max(1, untilBand) : null;
  const startBand = run.state.band ?? 1;
  let reached = null;

  while (ticks < maxTicks) {
    const s = run.state;
    if (s.phase === 'over' || s.phase === 'dying') {
      deaths.push({
        at: ticks,
        cause: s.cause ?? 'unknown',
        x: run.world?.player?.position?.x ?? 0,
        y: run.world?.player?.position?.y ?? 0,
        band: s.band,
      });
      break;
    }
    // The course condition. Recorded with the metrics AS THEY WERE at the
    // moment of arrival — reading them after the budget expires would count
    // every dash spent in the NEXT course too.
    if (target != null && !reached && (s.band ?? 1) >= target) {
      reached = {
        ticks,
        kills: s.kills ?? 0,
        dashes: s.shots ?? 0,
        score: s.score ?? 0,
        hp: s.hp ?? 0,
        edgeLeft: s.edge ?? 0,
      };
      break;
    }
    const cmd = policy(run);
    if (cmd?.dash) run.dash(cmd.dash);
    if (tick) tick(run);
    run.tick();
    ticks += 1;
  }

  const s = run.state;
  const hp = Number.isFinite(s.hpMax) ? s.hpMax : 1;
  // A course attempt reports the metrics from the moment of ARRIVAL; a survival
  // attempt reports them from the end of the budget.
  const m = reached ?? { ticks, kills: s.kills ?? 0, dashes: s.shots ?? 0, score: s.score ?? 0, hp: s.hp ?? 0, edgeLeft: s.edge ?? 0 };
  return {
    ticks: m.ticks,
    // A course is cleared when the band was reached. Without a target this is
    // "the run survived", which is NOT the same claim and is never used for a
    // star.
    cleared: target != null ? !!reached : (s.phase !== 'over' && s.phase !== 'dying'),
    timedOut: target != null ? !reached : (ticks >= maxTicks && s.phase !== 'over' && s.phase !== 'dying'),
    kills: m.kills,
    dashes: m.dashes,
    score: m.score,
    band: s.band ?? 1,
    startBand,
    hp: m.hp,
    hpMax: hp,
    edgeLeft: m.edgeLeft,
    deaths,
    startTicks,
  };
}

/** Median, for the PAR formula. Returns null on an empty list, never NaN. */
export function median(values) {
  const v = (values || []).filter((n) => Number.isFinite(n)).slice().sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/**
 * PR2's PAR, exactly as the spec words it:
 *
 *   PAR = ceil(expertBotMedian × 1.25) for slashes/charges,
 *                             × 1.6 for time
 *
 * COMPUTED, never hand-typed (M25). If the bot has no median — no attempts, or
 * every attempt timed out — the answer is null, because a par invented from
 * nothing is the exact defect M25 names.
 */
export function parFrom(metric, samples) {
  const m = median(samples);
  if (m == null) return null;
  const factor = metric === 'time' ? 1.6 : 1.25;
  return {
    metric,
    value: Math.ceil(m * factor),
    median: m,
    factor,
    samples: samples.filter((n) => Number.isFinite(n)).length,
  };
}

/**
 * §18-V4's novice targets, by tier.
 *
 * The validator asks whether a NOVICE can clear within a budget of attempts.
 * Expressing the table here rather than in the test means the test and any
 * future report read the same numbers.
 */
export const NOVICE_TARGETS = Object.freeze([
  Object.freeze({ from: 1, to: 3, clearRate: 0.70, attempts: 3 }),
  Object.freeze({ from: 4, to: 6, clearRate: 0.40, attempts: 5 }),
  Object.freeze({ from: 7, to: 9, clearRate: 0.15, attempts: 10 }),
]);

export function noviceTargetFor(tier) {
  return NOVICE_TARGETS.find((t) => tier >= t.from && tier <= t.to) ?? null;
}

/**
 * §18-V4's death log verdict.
 *
 * A course FAILS the fairness check when:
 *   - more than 35% of deaths are at one spot
 *   - any death has an "unknown" cause
 *   - any death has no visible telegraph
 *
 * The clustering check needs a spatial bucket; deaths within 80 px count as
 * the same spot, which is roughly one body width at the scale the game uses.
 */
export const DEATH_CLUSTER_RADIUS = 80;
export const DEATH_CLUSTER_LIMIT = 0.35;

export function deathLogVerdict(deaths) {
  const all = deaths || [];
  if (!all.length) return { ok: true, reason: 'no deaths', worst: null };

  const unknown = all.filter((d) => !d.cause || d.cause === 'unknown');
  if (unknown.length) {
    return { ok: false, reason: `${unknown.length} death(s) with no recorded cause`, worst: null };
  }

  // Cluster by position. A simple O(n^2) pass is right here: a course has tens
  // of deaths, not thousands, and correctness reads better than a grid.
  const buckets = [];
  for (const d of all) {
    const near = buckets.find((b) => Math.hypot(b.x - d.x, b.y - (d.y ?? 0)) <= DEATH_CLUSTER_RADIUS);
    if (near) { near.count += 1; }
    else buckets.push({ x: d.x, y: d.y ?? 0, count: 1 });
  }
  const worst = buckets.reduce((m, b) => (b.count > (m?.count ?? 0) ? b : m), null);
  const share = worst ? worst.count / all.length : 0;
  if (share > DEATH_CLUSTER_LIMIT) {
    return {
      ok: false,
      reason: `${Math.round(share * 100)}% of deaths at one spot (> ${Math.round(DEATH_CLUSTER_LIMIT * 100)}%)`,
      worst,
      share,
    };
  }
  if (buckets.length > 3) {
    return { ok: false, reason: `deaths spread over ${buckets.length} spots; the design has ≤3 peaks`, worst, share };
  }
  return { ok: true, reason: 'deaths cluster at designed peaks', worst, share };
}
