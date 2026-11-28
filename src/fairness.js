/**
 * THE FAIRNESS CONSTITUTION, the part that is about bodies rather than records.
 *
 * `enemy-kit.js` can prove a single attack is honest. It cannot prove that TWO
 * attacks are honest together, and that is the failure the old build actually
 * had: `takeTurn()` counted threats with a 1 120 px radius and a fixed 54–76
 * tick cadence, so several bodies could open their wind-ups on the same tick and
 * the player was asked to dodge two independent attacks at once. That is the
 * specific thing that read as "unfair" rather than as "hard".
 *
 *   F3  At most 2 enemies in tell/lock within 420 px of the player; a third is
 *       deferred by 24 ticks.
 *   F4  No two enemies may begin the SAME attack within 18 ticks of each other
 *       while within 520 px.
 *   F11 A SHATTERED surge may not start within 30 ticks of a new level's entry.
 *
 * These are pure functions over the live enemy map, so they can be asserted
 * against a real run and against synthetic records alike.
 */

/** How close to the player a wind-up counts as "on" the player (F3). */
export const PILE_RADIUS = 420;
/** How many simultaneous wind-ups are allowed inside `PILE_RADIUS` (F3). */
export const PILE_LIMIT = 2;
/**
 * How long a third body is deferred (F3).
 *
 * "Deferred" is the operative word. A body refused a turn because two others are
 * already winding up must not be locked out for the whole beat — that turns a
 * fairness rule into a stun. It waits this long and asks again.
 */
export const DEFER_TICKS = 24;
/** Same-attack exclusion radius and window (F4). */
export const DUPLICATE_RADIUS = 520;
export const DUPLICATE_TICKS = 18;
/** A new level's entry protects the player from a surge (F11). */
export const ENTRY_GRACE = 30;

const dist = (a, b) => Math.hypot((a.x ?? 0) - (b.x ?? 0), (a.y ?? 0) - (b.y ?? 0));
const winding = (e) => e && (e.mode === 'tell' || e.mode === 'lock');

/**
 * F3 — would opening a wind-up on `enemy` put a third wind-up on the player?
 *
 * The attacker asks this BEFORE it starts a tell. Bodies further than
 * `PILE_RADIUS` from the player are not "on" the player and do not count: an
 * enemy winding up on the far side of the arena is not part of the dodge the
 * player is being asked to perform.
 */
export function canOpenWindUp(enemy, enemies, player, { limit = PILE_LIMIT, radius = PILE_RADIUS } = {}) {
  if (!enemy || !player) return true;
  let onPlayer = 0;
  for (const other of enemies) {
    if (other === enemy || !winding(other)) continue;
    if (dist(other, player) > radius) continue;
    onPlayer += 1;
  }
  return onPlayer < limit;
}

/**
 * F4 — is another body already running this same attack, close enough and
 * recently enough that the two would read as one wave?
 *
 * `clock` is the world tick; `startedAt` on each body is when its tell opened.
 */
export function isDuplicateStart(enemy, enemies, clock, {
  radius = DUPLICATE_RADIUS, ticks = DUPLICATE_TICKS,
} = {}) {
  if (!enemy || !enemy.attackId) return false;
  for (const other of enemies) {
    if (other === enemy || !winding(other)) continue;
    if (other.attackId !== enemy.attackId) continue;
    if (dist(other, enemy) > radius) continue;
    const since = clock - (other.startedAt ?? -Infinity);
    if (since >= 0 && since < ticks) return true;
  }
  return false;
}

/** F11 — the level just began; a surge must wait. */
export function surgeAllowed(entryClock, clock, grace = ENTRY_GRACE) {
  if (!Number.isFinite(entryClock)) return true;
  return clock - entryClock >= grace;
}

/**
 * THE TURN BUDGET (Part 5.6).
 *
 * Replaces `cadence = 76/54` and `slots = 1/2`. A budget that grows with the
 * level is a difficulty curve the designer chose; a cadence that shrinks with
 * the run is one that happens. The window is how long one turn occupies the
 * beat, so three bodies at level 9 do not all fire at once.
 */
export function turnBudget(local) {
  return 1 + (local >= 5 ? 1 : 0) + (local >= 9 ? 1 : 0);
}

/** The beat length for a level: generous early, tighter late, never below 60. */
export function turnWindow(local) {
  return local <= 4 ? 96 : local <= 8 ? 72 : 60;
}

/**
 * A trace audit (F12). Given recorded frames — each frame a list of
 * `{id, kind, mode, x, y}` plus the player and whether a hit landed that frame —
 * report any hit whose source was off-screen for its whole tell.
 *
 * This is the zero-tolerance rule, so it returns the offenders rather than a
 * count: a failure has to name the body.
 */
export function auditTrace(frames, { onScreen = () => true } = {}) {
  const problems = [];
  for (const frame of frames) {
    if (!frame.hit) continue;
    const source = frame.bodies?.find((b) => b.id === frame.hit.sourceId);
    // A hit with no identifiable source cannot be audited; that is itself a
    // problem, because the player can never learn what hit them.
    if (!source) { problems.push(`tick ${frame.tick}: hit from unknown source ${frame.hit.sourceId}`); continue; }
    if (!onScreen(frame, source)) problems.push(`tick ${frame.tick}: ${source.kind} hit while off-screen`);
  }
  return problems;
}
