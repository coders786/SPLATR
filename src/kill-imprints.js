/**
 * KILL IMPRINTS — the state side.
 *
 * WHAT THIS IS
 *
 * The old kill treatment was a local burst: 16 ticks of ink at the contact point
 * and then nothing. Against a 4800 × 3600 room that reads as a hiccup, not as a
 * kill, and the player has no way to look at the arena and see where the last
 * thirty seconds of fighting happened.
 *
 * An imprint is that record. It is drawn UNDER the fight, in world space, on the
 * room's own floor: a cut seam, a pressed ring, or — for a heavy kill — a torn
 * wake. It lives for 220 ticks, which is long enough to read the room and short
 * enough that a fresh room is clean.
 *
 * WHY THE STATE IS HERE AND NOT IN THE RENDERER
 *
 * The art engine is presentation-only by contract (no simulation writes, and no
 * imports at all). So the field lives in a plain module the RUN owns, and the
 * engine is handed it to paint. That also makes it testable without a canvas:
 * `test/kill-imprints.test.js` ages marks and asserts what survives.
 *
 * DETERMINISM. Nothing here is random. A mark's shape is a function of its own
 * sequence number and the run's seed, so the same run paints the same room twice.
 */

/** Budget: how many marks may be alive, and for how long, in ticks. */
export const IMPRINT_BUDGET = Object.freeze({ marks: 26, life: 220 });

/**
 * A mark's shape, hashed from WHERE, WHEN and HOW BIG it happened.
 *
 * `spin` is a small whole number (-3..3) and `lean` a fraction (-0.5..0.5);
 * together they are enough to keep a floor of marks from reading as a rubber
 * stamp while staying inside the mark's own radius, which is what keeps the
 * painter honest.
 *
 * `seq` is deliberately NOT in the hash. Two runs that record the same kills
 * must paint the same floor, and arrival order is not part of a kill: a run
 * that resolves a cleave left-to-right and one that resolves it right-to-left
 * saw the same fight. Two marks at the same point, same tick and same size
 * therefore stamp identically — which is correct, because they are the same
 * event as far as the floor is concerned.
 */
function shapeOf(x, y, born, r, angle, seed) {
  let h = (0x811c9dc5 ^ seed) >>> 0;
  const mix = (n) => {
    h = Math.imul(h ^ (Math.round(n * 8) & 0xffff), 0x01000193) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
  };
  mix(x); mix(y); mix(born); mix(r); mix(angle);
  return { spin: (h % 7) - 3, lean: (((h >>> 5) % 11) - 5) / 10 };
}

/**
 * Create the imprint field.
 *
 * @param {number} seed the run's seed; shapes its marks, never their positions
 */
export function createKillImprints(seed = 1) {
  let marks = [];
  let seq = 0;
  return {
    /**
     * Record a kill.
     *
     * `weight` is the kill's own force, 0..1 — a chip is ~0.2, an ordinary cut
     * ~0.45, a throughcut or a crown ~0.85. It decides the mark's CLASS, which
     * is what the painter reads:
     *
     *   chip  (weight < 0.34)   a scratch, half a life
     *   ring  (weight < 0.7)    a pressed stamp, most of a life
     *   splat (weight >= 0.7)   a torn gouge
     *   wake  (heavy + boss)    a torn gouge with a shock ellipse, full life
     */
    add({ x = 0, y = 0, angle = 0, r = 22, weight = 0.4, kind = 'cut', born = 0, tint = '#e8dfcc', wake = false } = {}) {
      if (![x, y, angle, r, born].every(Number.isFinite)) return null;
      seq += 1;
      const w = Math.max(0, Math.min(1, weight));
      const heavy = w >= 0.7;
      const mark = {
        id: seq,
        x,
        y,
        angle,
        r: Math.max(8, Math.min(64, r)),
        weight: w,
        // A WAKE is a heavy kill by a boss — the rank, or the name the kill
        // carries. Everything else below the heavy line is a ring or a chip.
        kind: heavy && (wake || kind === 'crown' || kind === 'warden') ? 'wake'
          : heavy ? 'splat'
            : (w > 0.34 ? 'ring' : 'chip'),
        tint,
        born,
        // The shape is a hash of the mark's OWN place and birth, never of its
        // arrival order: two kills in the same spot paint the same stamp even
        // if the run recorded them in a different order, and a replay of the
        // same room is pixel-identical.
        ...shapeOf(x, y, born, r, angle, seed | 0),
      };
      marks.push(mark);
      if (marks.length > IMPRINT_BUDGET.marks) marks.shift();
      return mark;
    },
    /**
     * The marks still visible at `now`, oldest first.
     *
     * A mark born after `now` is NOT visible: it has not happened yet, and
     * painting it early would show the player a kill before they made it. A
     * clock that winds back is handled by `clear()` on the room change, not by
     * this read.
     */
    live(now) {
      return marks.filter((m) => m.born <= now && now - m.born < IMPRINT_BUDGET.life);
    },
    /** Drop everything — a new room starts with a clean floor. */
    clear() { marks = []; },
    get count() { return marks.length; },
    snapshot() { return marks.map((m) => ({ ...m })); },
  };
}
