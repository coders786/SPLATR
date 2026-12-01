/**
 * ENDLESS — there is no level. There is a run.
 *
 * ── WHAT THIS REPLACES ────────────────────────────────────────────────────
 *
 * `level-plan.js`, `level-design.js`, `level-select.js` and `level-plan`'s whole
 * apparatus existed to answer one question: *which of seventy-two authored
 * levels is the player on?* Level number, scene, lap, chapter, boss slot,
 * plateau slot, break slot, pip model, an ATLAS of sealed cards, a progress
 * store keyed on `bestLevel`.
 *
 * The user's instruction was to remove the concept of levels outright. So this
 * module answers a different question — *how deep is this run* — and it answers
 * it with ONE number that has no authored table behind it.
 *
 * ── THE ONE RULE ─────────────────────────────────────────────────────────
 *
 * A run is a monotone escalation. `depth` is the count of sectors cleared. Every
 * quantity the game needs is a pure function of `depth`:
 *
 *   element    which verb the sector is built around. It ADVANCES every two
 *              sectors and then LAPS: by sector 13 the run is back to spine with
 *              everything else still unlocked. A lap is not a reset — the
 *              vocabulary only grows — it is a return to the first verb with a
 *              harder grade, which is what makes an endless run legible.
 *   climb/run  the course shape. Both climb with depth and are capped by the
 *              reach envelope, never by a table.
 *   scene      which of the six palettes. It changes every FOUR sectors, so a
 *              run passes through all six and then cycles.
 *   threat     the encounter multiplier. Linear and uncapped, because an
 *              endless run must eventually kill you.
 *
 * ── WHAT IS DELIBERATELY NOT HERE ────────────────────────────────────────
 *
 * No `TOTAL_LEVELS`. No `BOSS_LEVELS`. No `BREAK_LEVEL`. No `plateau`. No
 * `bestLevel`. A boss still appears — it is fielded by the encounter director on
 * a depth cadence — but it is not a slot in a table, and there is no "level 12"
 * for it to sit at.
 *
 * Every function is total: given any depth >= 1 it returns a usable answer, so
 * an endless run cannot fall off the end of its own data.
 */

import { ELEMENTS } from './course.js';

/** The six palettes, in the order a run travels them. */
export const SCENES = Object.freeze([
  Object.freeze({ id: 'twilight', name: 'TWILIGHT', blurb: 'The masters. Floor, rail, ceiling, brake.' }),
  Object.freeze({ id: 'tokyo', name: 'NEON', blurb: 'Moving rails. The bank vector goes relative.' }),
  Object.freeze({ id: 'foundry', name: 'FOUNDRY', blurb: 'The floor travels. The kick still gives 640.' }),
  Object.freeze({ id: 'manga', name: 'MANGA', blurb: 'Speed lines. The level pushes a legal line.' }),
  Object.freeze({ id: 'synth', name: 'SYNTH', blurb: 'Rails that blink out on a period.' }),
  Object.freeze({ id: 'void', name: 'VOID', blurb: 'No floor. Survive without the universal escape.' }),
]);

/** Sectors per scene, and sectors per element. Design constants, not a ladder. */
export const SECTORS_PER_SCENE = 4;
export const SECTORS_PER_ELEMENT = 2;

const atLeastOne = (n) => Math.max(1, Math.floor(Number(n) || 1));

/** How deep the run is: 1 for the first sector, unbounded. */
export const depthOf = (sector) => atLeastOne(sector);

/** Which palette this sector is played in. Cycles through all six. */
export function sceneAt(sector) {
  const i = Math.floor((atLeastOne(sector) - 1) / SECTORS_PER_SCENE);
  return SCENES[i % SCENES.length];
}

export const sceneIdAt = (sector) => sceneAt(sector).id;

/** How many full passes through the six palettes this sector represents. */
export const lapAt = (sector) => 1 + Math.floor((atLeastOne(sector) - 1) / (SECTORS_PER_SCENE * SCENES.length));

/**
 * The element this sector is built around.
 *
 * It advances every `SECTORS_PER_ELEMENT` sectors and LAPS rather than stopping.
 * The lap is the point: at sector 13 the run returns to `spine` with `rail`,
 * `launch`, `shelf`, `hazard` and `crucible` all still in the kit. The
 * VOCABULARY never shrinks — see `vocabularyAt` — so a lap is the first verb
 * played at a harder grade, not a wipe.
 */
export function elementAt(sector) {
  const n = atLeastOne(sector);
  const idx = Math.floor((n - 1) / SECTORS_PER_ELEMENT) % ELEMENTS.length;
  return ELEMENTS[idx];
}

/**
 * Every element this sector may use. IT ONLY EVER GROWS — across laps too.
 *
 * The first version wrapped the vocabulary with the element lap and measured
 * exactly what that is: sector 13 returned `[spine]` and sector 25 returned
 * `[spine]` again, so a player ninety seconds into a run lost the rail, the
 * launch, the shelf, every verb they had earned. A lap is supposed to be the
 * first verb played at a harder grade, not a wipe.
 *
 * So the vocabulary is monotone in depth and saturates once all six are owned.
 * What laps is the EMPHASIS — `elementAt` names which verb the sector is about —
 * and the threat carries the difficulty. That keeps the two ideas separate: what
 * you can DO never goes away, what you are ASKED to do cycles.
 */
export function vocabularyAt(sector) {
  const n = atLeastOne(sector);
  const unlocked = Math.floor((n - 1) / SECTORS_PER_ELEMENT) + 1;
  return ELEMENTS.slice(0, Math.min(ELEMENTS.length, unlocked));
}

/**
 * The course shape for a sector.
 *
 * `climb` and `run` both rise with depth and both saturate, because the course
 * box is finite: a 2752 px route cannot carry more than six legal hops. What
 * keeps escalating past that point is the THREAT on the course, not its length —
 * a run that kept growing its geometry would eventually build an illegal jump
 * and be rejected by `courseProblems`, which is a much worse failure than a
 * plateau at six hops.
 */
export function shapeAt(sector) {
  const n = atLeastOne(sector);
  return Object.freeze({
    sector: n,
    element: elementAt(n),
    climb: Math.min(6, 2 + Math.floor((n - 1) / 4)),
    run: Math.min(8, 4 + Math.floor((n - 1) / 6)),
  });
}

/**
 * The encounter multiplier. Linear, uncapped, and the reason an endless run
 * ends: everything else saturates, this does not.
 */
export function threatAt(sector) {
  return 1 + (atLeastOne(sector) - 1) * 0.12;
}

/**
 * Is this sector a boss sector?
 *
 * A cadence, not a slot. Every fifth sector raises the act's boss, which is
 * frequent enough to punctuate a run and rare enough that it is an event. There
 * is no table: `isBossSector(500)` answers without needing 500 authored rows.
 */
export const isBossSector = (sector) => atLeastOne(sector) % 5 === 0;

/** A boss's identity, cycling so a deep run does not meet the same one forever. */
export function bossAt(sector) {
  if (!isBossSector(sector)) return null;
  const n = atLeastOne(sector);
  const cycle = Math.floor(n / 5) - 1;
  return cycle % 3 === 2 ? 'warden' : 'landlord';
}

/**
 * A sector's readable name, for the HUD. Not an authored title — there is no
 * table of seventy-two of them any more — but a name composed from the facts
 * the sector already has. "SECTOR 14 · SHELF · FOUNDRY" tells a player where
 * they are, what verb they are using and which place they are in.
 */
export function nameAt(sector) {
  const s = shapeAt(sector);
  return `SECTOR ${s.sector} · ${s.element.name} · ${sceneAt(sector).name}`;
}

/**
 * How the count is presented. No clamped "72 of 72 OPEN" — an endless run has no
 * total, and inventing one is what made the old select screen look finite.
 */
export function depthLabel(sector) {
  return String(atLeastOne(sector)).padStart(2, '0');
}
