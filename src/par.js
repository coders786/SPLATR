/**
 * PAR DERIVATION — turning bot attempts into the one number PR2 stores.
 *
 * ── WHAT PAR IS ────────────────────────────────────────────────────────────
 *
 *   ★★ PAR: within PAR on the primary metric (slashes, charges, or time).
 *   PAR = ceil(expertBotMedian × 1.25) for slashes/charges, ×1.6 for time;
 *   COMPUTED, stored in data, never hand-typed (M25).
 *
 * ── THE SAMPLE-COUNT PROBLEM ───────────────────────────────────────────────
 *
 * A median is only as good as the samples under it, and the expert bot's
 * dash count varies with the run's SEED — different enemy layouts make for
 * different amounts of work. Measured on the shipped ladder:
 *
 *   sector 1, dashes across 5 seeds:  85, 88, 52, 89, 74   → spread 44%
 *   sector 9, dashes across 5 seeds:  54, 64, 65, 73, 62   → spread 30%
 *
 * With that spread, a median of 5 is a coin flip and a PAR of 5 is a number
 * that will be wrong for most players. So the sample count is not a taste
 * decision, it is a measured one: median error against a 24-seed reference
 * falls to ~5% at N≈20 and stops improving.
 *
 *     N:      4     6     8     12    16    20
 *     err:   18%   15%   10%   10%   10%   6%     (sector 1)
 *             7%   11%   11%    7%    4%   2%     (sector 9)
 *
 * Hence `PAR_SAMPLES = 20`. Anything less is a guess wearing a computed label,
 * which is the precise defect M25 names.
 *
 * ── WHY THE RESULT IS ITS OWN RECORD ───────────────────────────────────────
 *
 * The bot reads the ENGINE, and the engine is a moving target: a balance change
 * moves every dash count. A PAR stored in a save file must therefore carry the
 * fingerprint of the engine that produced it, or a rebalance silently demotes
 * a star the player earned under the old numbers (the same rule P4(a) applied
 * with the `par` field on a course record).
 */

import { makeRng, playAttempt, median, parFrom, expertPolicy } from './bots.js';

/**
 * How many seeds one PAR needs. Measured, not chosen — see the header.
 * Above 20 the median stops moving; below 12 it moves by ~10%.
 */
export const PAR_SAMPLES = 20;

/** The metric each objective is scored on (PR2's "primary metric"). */
export const PAR_METRIC = Object.freeze({
  reach: 'slashes',
  bank: 'slashes',
  climb: 'slashes',
  condition: 'slashes',
  sequence: 'slashes',
  chain: 'slashes',
  boss: 'slashes',
  escort: 'slashes',
  survive: 'time',
  avoid: 'slashes',
  timed: 'time',
});

export const metricForObjective = (id) => PAR_METRIC[id] ?? 'slashes';

/**
 * Derive a PAR for one course.
 *
 * `makeRun(seed)` is injected rather than imported so this stays testable and
 * so the caller decides the run configuration (which MUST match main.js:
 * `postRewards: true`, or the director stalls at `wave.phase:'choose'`).
 */
export function derivePar({ sector, makeRun, samples = PAR_SAMPLES, maxTicks = 900, metric = 'slashes', botSeed = 1, untilBand = null }) {
  const values = [];
  const detail = [];
  for (let i = 0; i < samples; i += 1) {
    // Each sample gets its own RUN seed (the course layout) but all samples
    // share the BOT seed, so the expert's perfect inputs stay perfect — the
    // variance being measured is the course's, not the player's.
    const seed = botSeed + i * 7919;
    const run = makeRun(seed);
    const result = playAttempt(run, { policy: expertPolicy, maxTicks, untilBand });
    const v = metric === 'time' ? result.ticks : result.dashes;
    // A timed-out attempt never reached the band. Its metric counts dashes
    // spent on a course it did not finish, so it is EXCLUDED — not averaged in.
    if (Number.isFinite(v) && result.cleared) values.push(v);
    detail.push({ seed, value: v, kills: result.kills, band: result.band, timedOut: result.timedOut, cleared: result.cleared });
  }

  const par = parFrom(metric, values);
  if (!par) return null;

  const sorted = values.slice().sort((a, b) => a - b);
  const spread = sorted.length
    ? (sorted[sorted.length - 1] - sorted[0]) / (par.median || 1)
    : 0;

  return {
    sector,
    metric,
    value: par.value,
    clearedSamples: par.samples,
    median: par.median,
    factor: par.factor,
    samples: par.samples,
    // The honesty fields: how much the samples disagreed, and whether any
    // attempt hit the tick budget (which would undercount its metric).
    spread: Math.round(spread * 100) / 100,
    timedOut: detail.filter((d) => d.timedOut).length,
    detail,
  };
}

/**
 * Is a derived PAR trustworthy enough to store?
 *
 * A spread above 60% means the course has a bimodal solution — the bot is doing
 * two different things depending on the layout — and a single median describes
 * neither. Such a course should be fixed, not published with a number.
 */
export const PAR_MAX_SPREAD = 0.6;

/**
 * How many timed-out attempts a par can survive.
 *
 * The first version refused on ANY timeout, and on the shipped ladder that
 * failed 10 of 12 courses for a single slow sample out of twenty — a rule so
 * strict it measured the bot's variance rather than the course. A timed-out
 * sample is EXCLUDED from the median (it never reached the band, so its metric
 * counts dashes spent on a course it did not finish), so the question is
 * whether enough good samples remain: 10% losses out of 20 still leaves 18.
 *
 * Above this share the course itself is the problem — the target band is not
 * reliably reachable — and that IS a refusal.
 */
export const PAR_MAX_TIMEOUT_SHARE = 0.2;

export function parVerdict(par) {
  if (!par) return { ok: false, reason: 'no samples' };
  // ── A PAR OF ZERO IS NOT A COURSE ─────────────────────────────────────
  //
  // `startSector: 5` begins the run already in band 5, so asking the expert to
  // "reach band 2" is a condition that was true on tick zero: 20 of 20 samples
  // returned 0 dashes and the spread was 0%. A perfect-looking measurement of
  // nothing. The verdict has to refuse it, or the Atlas would advertise
  // "PAR 0" — beat the course by not playing it.
  if (par.median === 0) {
    return { ok: false, reason: 'metric is 0 — the target was already satisfied at the start' };
  }
  const timeoutShare = par.samples ? par.timedOut / par.samples : 0;
  if (timeoutShare > PAR_MAX_TIMEOUT_SHARE) {
    return {
      ok: false,
      reason: `${par.timedOut}/${par.samples} attempts hit the tick budget — the band is not reliably reachable`,
    };
  }
  if (par.spread > PAR_MAX_SPREAD) {
    return { ok: false, reason: `spread ${Math.round(par.spread * 100)}% — the course has two solutions` };
  }
  return { ok: true, reason: `${par.samples} samples, spread ${Math.round(par.spread * 100)}%` };
}

/**
 * The stored PAR record.
 *
 * `fingerprint` is what the engine looked like when this was measured. It is
 * deliberately coarse — the metric's median, rounded — because the job is to
 * notice "the course changed", not to prove two builds identical.
 */
export function parRecord(par, { fingerprint = null } = {}) {
  if (!par) return null;
  return Object.freeze({
    metric: par.metric,
    value: par.value,
    median: Math.round(par.median),
    spread: par.spread,
    samples: par.samples,
    fingerprint,
  });
}
