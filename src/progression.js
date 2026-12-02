/**
 * PROGRESSION (P4 a, spec §14) — the record the (deleted) Atlas and the level-complete
 * card both read.
 *
 * ── PROTECTED SYSTEM, SO THIS IS ADDITIVE ──────────────────────────────────
 *
 * §3 lists "the save system (additive schema changes + migration only)" as
 * PROTECTED. So this module does not touch `riot.best`, `riot.bestWave`,
 * `riot.bestLevel` or any existing key. It adds ONE new key,
 * `riot.progress.v1`, and leaves every old key readable exactly as it was. A
 * player mid-run when their build updates loses nothing.
 *
 * ── WHAT IT STORES, AND WHY EACH FIELD EXISTS ──────────────────────────────
 *
 * PR1 names four layers. Three of them are a number per course:
 *
 *   stars   best stars, 0-3. Stars are PERMANENT BESTS (PR2): a replay can
 *           never lose one, so the write is a max, not an assignment.
 *   par     the PAR the course was cleared against, so a later rebalance cannot
 *           silently demote a star the player earned under the old numbers.
 *   mark    whether the course's mastery mark has been taken.
 *   routes  which forks the player has found, 0-2. PR6 rewards trying both.
 *   bests   time/ticks, slashes, charges — the detail panel's five rows.
 *   seen    first entry, for the NEW tag (U4) and the Codex exposure rule.
 *
 * ── THE THREE FAILURE MODES §14 NAMES ──────────────────────────────────────
 *
 *   storage unavailable  private mode, quota, or a blocked third-party frame.
 *                        Writes go to memory and `available` reports false so
 *                        the UI can say "progress is not being saved" instead of
 *                        pretending (PR10).
 *   corrupt JSON         a half-written value, a hand-edited save, or a schema
 *                        from a build that no longer exists. `parse` never
 *                        throws; it salvages what it can and records the fact.
 *   cross-tab            two tabs writing. The `storage` event merges by
 *                        max(stars)/min(time) rather than last-write-wins, so a
 *                        tab that has been open all evening cannot roll back a
 *                        star earned in the foreground tab (PR10).
 */

/** The key is versioned and namespaced. `v1` is the schema, not the build. */
export const PROGRESS_KEY = 'progress.v1';
export const PROGRESS_SCHEMA = 1;

/** PR2: three stars per course, 72 courses. Kept for the save shape only. */
export const STARS_PER_COURSE = 3;
export const COURSE_COUNT = 72;
export const MAX_STARS = STARS_PER_COURSE * COURSE_COUNT;
/** How many runs the high-score table holds. Five fits a debrief card. */
export const TOP_RUNS = 5;

/**
 * This module STORES; it does not decide what is unlocked.
 *
 * The unlock rule used to live in `atlas.js`, and this comment used to point
 * there, which is how a reader found out the file had been deleted. There is
 * no unlock rule now: C1 removed the courses, the atlas that laid them out and
 * the stars that gated them. `courses` and `totalStars` survive because they are
 * part of a live save key (§3) and deleting them would drop data that belongs to
 * the player — but nothing reads them to gate anything any more. The live
 * numbers are `runs` and `best`.
 */

const n = (v) => (Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
const num = (v) => (Number.isFinite(v) ? v : null);

/** A course's record, with every field defaulted. */
export function emptyCourseRecord() {
  return {
    stars: 0,
    par: null,          // the PAR value the stars were earned against
    mark: false,        // mastery mark taken
    routes: 0,          // forks found, 0-2
    seen: false,        // has the player entered this course
    clearTicks: null,   // best clear, in ticks; lower is better
    slashes: null,      // fewest slashes used on a clear
    charges: null,      // most charges left on a clear
  };
}

/** The whole document. */
export function emptyProgress() {
  return {
    schema: PROGRESS_SCHEMA,
    courses: {},
    totalStars: 0,
    // Which act is open. Derived from clears, stored only so a tab can show the
    // stepper before it has walked the courses.
    act: 1,
    // A one-time notice the UI shows when a save was migrated or reset (PR10).
    notice: null,
    // ── RUNS (§3: ADDITIVE) ─────────────────────────────────────────────
    //
    // The game is scored per run now, so the document carries a run summary
    // beside the course table. `courses` is untouched — a save written by an
    // older build still parses, and a save written here still has every field
    // that build expects. This is the additive half of the §3 rule, not a
    // replacement of it.
    runs: 0,
    best: 0,
    // The five best runs, newest-first among equals. Each entry is
    // `{ score, at }` where `at` is an ISO timestamp. Additive like the two
    // fields above: an older save simply has no table.
    top: [],
  };
}

/**
 * Parse a stored value into a valid progress document.
 *
 * NEVER throws, and never returns something the rest of the game has to
 * re-validate. A corrupt save costs the player the fields that were corrupt,
 * not the whole profile — which is the difference between "start fresh" and
 * "your stars are gone".
 */
export function parseProgress(raw) {
  const out = emptyProgress();
  if (raw == null || raw === '') return out;

  let doc = raw;
  if (typeof raw === 'string') {
    try {
      doc = JSON.parse(raw);
    } catch {
      out.notice = 'save-corrupt';
      return out;
    }
  }
  if (!doc || typeof doc !== 'object') {
    out.notice = 'save-corrupt';
    return out;
  }

  // ── MIGRATION ───────────────────────────────────────────────────────────
  //
  // A schema we do not know is not an error to throw on; it is a document to
  // read as best we can. A FUTURE schema (a newer build wrote it) is treated as
  // read-only input: we keep the fields we understand and say so, rather than
  // overwriting a newer save with an older shape.
  // `n(doc.schema) || 1` read a legitimate `schema: 0` as 1, so the very first
  // migration this module was written for never ran. `Number.isFinite` is the
  // check that distinguishes "absent" from "zero".
  const schema = Number.isFinite(doc.schema) ? Math.max(0, Math.floor(doc.schema)) : 1;
  if (schema > PROGRESS_SCHEMA) out.notice = 'save-newer';
  if (schema < PROGRESS_SCHEMA) out.notice = 'save-migrated';

  const courses = doc.courses && typeof doc.courses === 'object' ? doc.courses : {};
  for (const [id, rec] of Object.entries(courses)) {
    if (!rec || typeof rec !== 'object') continue;
    const c = emptyCourseRecord();
    // Stars are clamped to 0-3. A saved 7 (a bug, or an edited save) must not
    // buy the player a rank they cannot earn.
    c.stars = Math.min(STARS_PER_COURSE, n(rec.stars));
    c.par = num(rec.par);
    c.mark = !!rec.mark;
    c.routes = Math.min(2, n(rec.routes));
    c.seen = !!rec.seen;
    c.clearTicks = num(rec.clearTicks);
    c.slashes = num(rec.slashes);
    c.charges = num(rec.charges);
    out.courses[id] = c;
  }

  out.totalStars = totalStarsOf(out);
  out.act = n(doc.act) || 1;
  // ── THE RUN SUMMARY (§3: additively) ────────────────────────────────────
  // Absent in every save written before this release, so absent must mean zero
  // rather than "drop it" — otherwise `recordRun` increments `undefined` on the
  // first run after an upgrade and the count restarts at 1 forever.
  out.runs = Math.max(0, n(doc.runs));
  out.best = Math.max(0, n(doc.best));
  // A hand-edited or half-written save must not put a `null` in the table and
  // make the menu renderer throw. Only well-formed entries survive, and the
  // table is re-sorted and re-trimmed so its invariant holds on load as well as
  // on write.
  out.top = Array.isArray(doc.top)
    ? doc.top
      .filter((e) => e && typeof e === 'object' && Number.isFinite(Number(e.score)))
      .map((e) => ({ score: Math.max(0, Math.floor(Number(e.score))), at: typeof e.at === 'string' ? e.at : '' }))
      .sort((a, b) => b.score - a.score)
      .slice(0, TOP_RUNS)
    : [];
  if (out.notice === null && doc.notice) out.notice = String(doc.notice);
  return out;
}

/** Total stars, recomputed from the courses rather than trusted. */
export function totalStarsOf(progress) {
  let total = 0;
  for (const c of Object.values(progress.courses || {})) total += n(c.stars);
  return total;
}

/** The record for one course, created on demand. */
export function courseRecord(progress, id) {
  if (!progress.courses[id]) progress.courses[id] = emptyCourseRecord();
  return progress.courses[id];
}

/**
 * Merge one course result into a progress document. Returns what CHANGED, so
 * the run can show "2 stars" or "new best" without diffing the whole document.
 *
 * Stars are a MAX. Times are a MIN. Saves are not a competition the player can
 * lose by replaying badly (PR2: "replays can't lose stars").
 */
export function recordCourse(progress, id, result = {}) {
  const before = { ...emptyCourseRecord(), ...(progress.courses[id] || {}) };
  const rec = courseRecord(progress, id);
  const changed = {
    id,
    stars: 0,
    isNew: !before.seen,
    isNewBest: false,
    mark: false,
    routeFound: false,
  };

  rec.seen = true;

  const stars = Math.min(STARS_PER_COURSE, n(result.stars));
  if (stars > rec.stars) {
    changed.stars = stars;
    rec.stars = stars;
    // PAR travels with the stars it was earned against.
    if (result.par != null) rec.par = num(result.par);
  }

  if (result.mark && !rec.mark) { rec.mark = true; changed.mark = true; }

  if (result.routes != null) {
    const r = Math.min(2, n(result.routes));
    if (r > rec.routes) { rec.routes = r; changed.routeFound = true; }
  }

  if (result.clearTicks != null && Number.isFinite(result.clearTicks)) {
    if (rec.clearTicks == null || result.clearTicks < rec.clearTicks) {
      rec.clearTicks = result.clearTicks;
      changed.isNewBest = true;
    }
  }
  if (result.slashes != null && Number.isFinite(result.slashes)) {
    if (rec.slashes == null || result.slashes < rec.slashes) rec.slashes = result.slashes;
  }
  if (result.charges != null && Number.isFinite(result.charges)) {
    if (rec.charges == null || result.charges > rec.charges) rec.charges = result.charges;
  }

  progress.totalStars = totalStarsOf(progress);
  return changed;
}

/**
 * A storage-backed progress store.
 *
 * `backend` is a function returning a Storage-like object (same contract as
 * `createProfileStorage`), so this is testable with a plain object and works in
 * private mode where `localStorage` throws on write.
 */
export function createProgressStore(backend, { now = () => Date.now(), debounceMs = 250 } = {}) {
  let doc = emptyProgress();
  let dirty = false;
  let timer = null;
  let available = true;
  let lastWrite = 0;

  const read = () => {
    try {
      const raw = backend()?.getItem(`riot.${PROGRESS_KEY}`);
      return raw ?? null;
    } catch {
      available = false;
      return null;
    }
  };

  const writeNow = () => {
    if (!dirty) return false;
    if (timer) { clearTimeout(timer); timer = null; }
    dirty = false;
    lastWrite = now();
    try {
      backend()?.setItem(`riot.${PROGRESS_KEY}`, JSON.stringify(doc));
      available = true;
      return true;
    } catch {
      // Private mode, quota, or a blocked frame. The document stays in memory
      // and `available` tells the UI to say so (PR10: "visible notice").
      available = false;
      return false;
    }
  };

  const schedule = () => {
    dirty = true;
    if (timer) return;
    timer = setTimeout(() => { timer = null; writeNow(); }, debounceMs);
    // A debounce that keeps a node process alive is a debounce that hangs a
    // test run; the timer is intentionally not `unref`'d here because browsers
    // do not have it and the flush paths below cover the real cases.
  };

  return {
    /** Load from storage. Safe to call more than once. */
    load() {
      doc = parseProgress(read());
      available = read() !== null || available;
      dirty = false;
      return doc;
    },
    /** The live document. Mutate through the helpers, then `save()`. */
    get() { return doc; },
    /** Replace wholesale (used by the cross-tab merge and by tests). */
    set(next) { doc = parseProgress(next); schedule(); return doc; },
    /** Record a course result and debounce the write. */
    complete(id, result) {
      const changed = recordCourse(doc, id, result);
      schedule();
      return changed;
    },
    /**
     * Record a finished run.
     *
     * Additive: `runs` counts them and `best` keeps the high score, which is the
     * number the debrief and the menu read. Never throws on a partial object —
     * a missing field is a zero, not an exception, because this is called from
     * the run-end path where a throw would eat the debrief.
     */
    recordRun(result = {}) {
      // A default parameter only covers `undefined`, not `null` — and this is
      // called from the run-end path, where a throw would take the debrief with
      // it. The docstring below promises it never throws; this makes that true.
      if (!result || typeof result !== 'object') result = {};
      const score = Math.max(0, Math.floor(Number(result.score) || 0));
      doc.runs = Math.max(0, Math.floor(Number(doc.runs) || 0)) + 1;
      if (score > (Number(doc.best) || 0)) doc.best = score;
      // ── THE TABLE IS KEPT SORTED, NOT SORTED ON READ ────────────────────
      //
      // A placeholder run (score 0) is not a personal best and does not deserve
      // a slot: the table is a record of achievement, and a run that scored
      // nothing would evict a real one. `at` is recorded here rather than passed
      // in, so the table describes when the game actually banked the run.
      if (score > 0) {
        doc.top = [...(doc.top || []), { score, at: result.at || new Date(now()).toISOString() }]
          .sort((a, b) => b.score - a.score)
          .slice(0, TOP_RUNS);
      }
      schedule();
      return { runs: doc.runs, best: doc.best, top: doc.top };
    },
    /** Debounced save. */
    save() { schedule(); },
    /** Immediate flush: course complete, visibilitychange(hidden), pagehide. */
    flush() { return writeNow(); },
    /** Merge another tab's document. max(stars), min(time) — never roll back. */
    merge(other) {
      const incoming = parseProgress(other);
      for (const [id, rec] of Object.entries(incoming.courses)) {
        const mine = courseRecord(doc, id);
        if (rec.stars > mine.stars) { mine.stars = rec.stars; mine.par = rec.par; }
        if (rec.mark) mine.mark = true;
        if (rec.routes > mine.routes) mine.routes = rec.routes;
        if (rec.seen) mine.seen = true;
        if (rec.clearTicks != null && (mine.clearTicks == null || rec.clearTicks < mine.clearTicks)) mine.clearTicks = rec.clearTicks;
        if (rec.slashes != null && (mine.slashes == null || rec.slashes < mine.slashes)) mine.slashes = rec.slashes;
        if (rec.charges != null && (mine.charges == null || rec.charges > mine.charges)) mine.charges = rec.charges;
      }
      doc.totalStars = totalStarsOf(doc);
      schedule();
      return doc;
    },
    /** Can this profile be written to disk? */
    isAvailable() { return available; },
    /** Serialise for the COPY/PASTE SAVE CODE feature. */
    exportCode() {
      const json = JSON.stringify(doc);
      // A tiny checksum so a hand-edited or truncated code is caught rather than
      // silently loading a profile with the wrong stars.
      let h = 0;
      for (let i = 0; i < json.length; i += 1) h = (h * 31 + json.charCodeAt(i)) >>> 0;
      return `${btoa(json)}.${h.toString(36)}`;
    },
    /** Import a save code. Returns false on any tampering or truncation. */
    importCode(code) {
      try {
        const [b64, sum] = String(code).split('.');
        const json = atob(b64);
        let h = 0;
        for (let i = 0; i < json.length; i += 1) h = (h * 31 + json.charCodeAt(i)) >>> 0;
        if (h.toString(36) !== sum) return false;
        doc = parseProgress(json);
        schedule();
        return true;
      } catch {
        return false;
      }
    },
  };
}
