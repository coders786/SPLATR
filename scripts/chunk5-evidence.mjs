/**
 * CHUNK 5 EVIDENCE: THIRTY MINUTES OF PLAY, SAMPLED AT TWENTY FRAMES A SECOND,
 * WITH THE CAUSE OF EVERY REACTION WRITTEN DOWN.
 *
 * The enemy-kit harness proves a verb can be photographed. This one answers the
 * harder question the plan set: does the ROSTER work over a long session — do
 * the new roles arrive when they are supposed to, do they do their job when
 * they arrive, and does anything they do break the run?
 *
 *   node scripts/chunk5-evidence.mjs [--seed=7] [--minutes=30] [--width=960]
 *                                    [--sample=20] [--out=docs/chunk5-evidence]
 *
 * METHOD
 *
 *   · A real continuous run is played on the production renderer, native canvas.
 *   · 30 minutes of playtime is 108,000 ticks at 60 Hz. That is the session.
 *   · Frames are SAMPLED at 20 fps (every 3rd tick), which is 36,000 samples.
 *     Sampling — not skipping — is what makes the survey 20 fps: every sample
 *     reads live state, and the tick between samples still ran. Nothing about
 *     the simulation is thinned.
 *   · Every sample is a row: tick, time, level, player HP, live bodies, the
 *     NEW roles on the field, every wind-up verb in progress, every hazard, and
 *     the last event the run emitted. That is the cause half.
 *   · A reaction is recorded when the sampled state CHANGES in a way that is
 *     attributable: a body entering a tell, a hazard appearing, damage taken, a
 *     role dying, a level clearing. Each carries the verb and the body that
 *     caused it.
 *   · Frames are written only for FIRST OCCURRENCE of a (verb, kind) pair and
 *     for the first time each new role does each of its jobs, so the contact
 *     sheet is coverage, not volume.
 *
 * OUTPUT
 *
 *   docs/chunk5-evidence/
 *     session.json         full 36,000-sample ledger + every reaction
 *     reactions.md         the written cause→effect analysis
 *     roster.png           every new role, alive, on screen
 *     verbs.png            the ten new verbs winding up
 *     causemap.png         a heat strip: which verb was on screen when
 *     frames/*.png         first-occurrence frames
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const args = Object.fromEntries(process.argv.slice(2)
  .map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? 'true']));
const SEED = Number(args.seed) || 7;
const MINUTES = Number(args.minutes) || 30;
const FRAME_HZ = Number(args.sample) || 20;
const WIDTH = Number(args.width) || 960;
const HEIGHT = Math.round(WIDTH * 0.5625);
const OUT = args.out || join('docs', 'chunk5-evidence');
const FRAMES = join(OUT, 'frames');
mkdirSync(FRAMES, { recursive: true });

const TICK_HZ = 60;
const TICKS = Math.round(MINUTES * 60 * TICK_HZ);   // 108,000 for 30 min
const STRIDE = Math.max(1, Math.round(TICK_HZ / FRAME_HZ)); // 3 for 20 fps
const SAMPLES = Math.ceil(TICKS / STRIDE);

// ── DOM exactly large enough for the renderer ────────────────────────────────
const surface = createCanvas(WIDTH, HEIGHT);
const mkCanvas = () => {
  const c = createCanvas(WIDTH, HEIGHT);
  c.style = {}; c.setAttribute = () => {}; c.addEventListener = () => {};
  c.getBoundingClientRect = () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT, right: WIDTH, bottom: HEIGHT });
  return c;
};
globalThis.document = {
  createElement: (t) => (t === 'canvas' ? mkCanvas() : { style: {}, setAttribute() {}, append() {}, addEventListener() {} }),
  documentElement: { style: {} },
  addEventListener() {}, removeEventListener() {},
  querySelector: () => null, body: { append() {}, style: {} },
  fonts: { ready: Promise.resolve(), add() {} },
};
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
globalThis.devicePixelRatio = 1;
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
globalThis.window = globalThis;
globalThis.location = { search: '', href: 'http://localhost/' };

const { createRenderer } = await import('../src/renderer.js');
const { createRun } = await import('../src/run.js');
const { TYPES } = await import('../src/shapes.js');
const { ATTACKS, verbsFor } = await import('../src/enemy-kit.js');

const NEW_ROLES = ['lobber', 'snare', 'mirror', 'warden'];
// The kit's verb TEXT (what the intent band prints) for the ten new records,
// mapped from their ids. `finalcut` prints "LAST CUT"; the ledger reports the
// id in upper case, so the coverage check compares on the id and reports the
// caption -- otherwise a fired verb reads as missing purely on spelling.
const NEW_VERB_IDS = ['ARC', 'SHELL', 'LINE', 'REEL', 'REFLECT', 'TURN',
  'GAUNTLET', 'LATTICE', 'CHORUS', 'FINALCUT'];
const VERB_CAPTION = { FINALCUT: 'LAST CUT' };
const NEW_VERBS = NEW_VERB_IDS.map((v) => VERB_CAPTION[v] ?? v);

const display = {
  width: WIDTH, height: HEIGHT, style: {}, dataset: {},
  getContext: () => surface.getContext('2d'),
  getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT, right: WIDTH, bottom: HEIGHT }),
  setAttribute() {}, addEventListener() {}, removeEventListener() {}, focus() {},
};

// The run emits events; recording them is how a reaction gets a CAUSE.
const events = [];
const run = createRun(SEED, (type, data) => {
  if (events.length < 60000) events.push({ tick: events.tick ?? 0, type, data });
}, { waveMode: true, continuous: true, postRewards: false, catalogRewards: false });
const renderer = createRenderer(display);
Object.assign(run.state, { phase: 'playing', opening: null, inputLock: false, stop: 0 });

const MAX_SPEED = 42;
/**
 * The same policy the kit harness uses, with one addition: this bot must survive
 * 30 minutes, and it cannot. So it is allowed to take a hit and recover, and the
 * session records every death — deaths are data, not failures. A run that ends
 * at minute 6 is a finding about the roster, and it is reported as one.
 */
function playTick() {
  const p = run.world.player.position;
  const bodies = [...run.combat.enemies.values()];
  let nearest = null, best = Infinity;
  for (const e of bodies) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < best) { best = d; nearest = e; }
  }
  if (Number.isFinite(run.state.edgeMax)) run.state.edge = run.state.edgeMax;
  if (!nearest) return;
  if (best > 900) {
    const home = Math.atan2(nearest.y - p.y, nearest.x - p.x);
    run.dash({ x: Math.cos(home) * MAX_SPEED * 0.5, y: Math.sin(home) * MAX_SPEED * 0.5, power: 0.5 });
    return;
  }
  // Dodge the closest wind-up AND the closest hazard: chunk 5's new verbs are
  // lanes and rays, so standing still is now a losing strategy where it used to
  // be a survivable one. That is a roster fact worth measuring.
  const threat = bodies.find((e) => e.mode === 'tell' && Math.hypot(e.x - p.x, e.y - p.y) < 220);
  const hazard = (run.combat.hazards || []).find((h) => Math.hypot((h.x ?? 0) - p.x, (h.y ?? 0) - p.y) < 260);
  const aimAt = threat ?? nearest;
  const away = Boolean(threat) || Boolean(hazard);
  const src = threat ?? hazard ?? nearest;
  const angle = away ? Math.atan2(p.y - (src.y ?? 0), p.x - (src.x ?? 0))
    : Math.atan2(aimAt.y - p.y, aimAt.x - p.x);
  const reach = Math.hypot(aimAt.x - p.x, aimAt.y - p.y);
  const power = away ? 0.95 : Math.min(1, reach / 300);
  if (run.state.blade <= 0 && (away || (reach > 70 && reach < 460))) {
    run.dash({ x: Math.cos(angle) * MAX_SPEED * power, y: Math.sin(angle) * MAX_SPEED * power, power });
  }
}

// ── The ledger ───────────────────────────────────────────────────────────────
const samples = [];
const reactions = [];
const frames = [];
const seenFrame = new Set();
const last = new Map();          // dedupe keys for reactions
// Aggregates, for the written analysis.
const agg = {
  verbs: new Map(),              // verb -> {firstTick, count, kinds:Set, levels:Set}
  roles: new Map(),              // kind -> {firstTick, aliveSamples, maxOnField, deaths, levels:Set}
  hazards: new Map(),            // kind -> {firstTick, count}
  hpDrops: [],                   // {tick, cause}
  clears: [],                    // {tick, level}
  deaths: [],                    // {tick, level}
  byLevel: new Map(),            // level -> {samples, verbs:Set, roles:Set, hits}
};

let curLevel = run.state.wave?.number ?? 1;
let curHp = run.state.hp;
let wasPlaying = true;

for (let tick = 0; tick < TICKS; tick += 1) {
  if (run.state.phase === 'playing') playTick();
  run.tick();
  renderer.tick(run, true);
  events.tick = tick;

  const level = run.state.wave?.number ?? 1;
  if (level !== curLevel) {
    agg.clears.push({ tick, from: curLevel, to: level });
    reactions.push({ tick, at: tick / TICK_HZ, cause: 'all bodies defeated', reaction: `level ${curLevel}→${level}`, level });
    curLevel = level;
  }
  if (run.state.hp < curHp) {
    const hit = { tick, from: curHp, to: run.state.hp, level };
    agg.hpDrops.push(hit);
    reactions.push({ tick, at: tick / TICK_HZ, cause: 'contact/hazard', reaction: `hp ${hit.from}→${hit.to}`, level });
  }
  curHp = run.state.hp;
  if (run.state.phase !== 'playing' && wasPlaying) {
    agg.deaths.push({ tick, level });
    reactions.push({ tick, at: tick / TICK_HZ, cause: 'hp reached 0', reaction: 'run over', level });
    wasPlaying = false;
    break;
  }

  if (tick % STRIDE !== 0) continue;

  // ── one sample ──
  const p = run.world.player.position;
  const bodies = [...run.combat.enemies.values()];
  const winding = bodies.filter((e) => e.mode === 'tell')
    .map((e) => ({ kind: e.kind, verb: run.combat.verbOf?.(e) }))
    .filter((x) => x.verb);
  const hazards = (run.combat.hazards || []).map((h) => h.kind);
  const newOnField = bodies.filter((e) => NEW_ROLES.includes(e.kind));
  const sample = {
    tick, at: +(tick / TICK_HZ).toFixed(2), level,
    hp: run.state.hp, phase: run.state.phase,
    bodies: bodies.length, newBodies: newOnField.map((e) => e.kind),
    verbs: winding.map((w) => `${w.kind}:${w.verb}`),
    hazards: [...new Set(hazards)],
    px: Math.round(p.x), py: Math.round(p.y),
    lastEvent: events.length ? events.at(-1).type : null,
  };
  samples.push(sample);

  const bl = agg.byLevel.get(level) || { samples: 0, verbs: new Set(), roles: new Set(), hits: 0 };
  bl.samples += 1;

  for (const { kind, verb: rawVerb } of winding) {
    const verb = String(rawVerb).toUpperCase();
    const v = agg.verbs.get(verb) || { firstTick: tick, count: 0, kinds: new Set(), levels: new Set() };
    v.count += 1; v.kinds.add(kind); v.levels.add(level);
    agg.verbs.set(verb, v);
    bl.verbs.add(verb);
    const key = `verb:${verb}:${kind}`;
    if (!last.has(key)) {
      last.set(key, tick);
      reactions.push({ tick, at: tick / TICK_HZ, cause: `${kind} opens ${verb.toUpperCase()}`,
        reaction: 'intent band shown, player must answer', level, verb, kind });
      // Frame: first time this verb appears on this kind.
      const file = `verb-${verb.replace(/\s+/g, '')}-${kind}.png`;
      if (!seenFrame.has(file)) {
        seenFrame.add(file);
        renderer.draw(run, 1, null, true);
        writeFileSync(join(FRAMES, file), surface.toBuffer('image/png'));
        frames.push({ kind: 'verb', verb, enemy: kind, level, tick, file });
      }
    }
  }
  for (const e of newOnField) {
    const r = agg.roles.get(e.kind) || { firstTick: tick, aliveSamples: 0, maxOnField: 0, deaths: 0, levels: new Set() };
    r.aliveSamples += 1; r.levels.add(level);
    agg.roles.set(e.kind, r);
    bl.roles.add(e.kind);
    const key = `role:${e.kind}`;
    if (!last.has(key)) {
      last.set(key, tick);
      reactions.push({ tick, at: tick / TICK_HZ, cause: `${e.kind} enters the field`,
        reaction: `${TYPES[e.kind].name} live at level ${level}`, level, kind: e.kind });
      const file = `role-${e.kind}.png`;
      if (!seenFrame.has(file)) {
        seenFrame.add(file);
        renderer.draw(run, 1, null, true);
        writeFileSync(join(FRAMES, file), surface.toBuffer('image/png'));
        frames.push({ kind: 'role', enemy: e.kind, level, tick, file });
      }
    }
  }
  // Max-at-once is a peak over the run, so it is measured against the whole
  // field every sample rather than reset per body.
  const fieldCount = new Map();
  for (const e of bodies) fieldCount.set(e.kind, (fieldCount.get(e.kind) || 0) + 1);
  for (const kind of NEW_ROLES) {
    const r = agg.roles.get(kind);
    if (r) r.maxOnField = Math.max(r.maxOnField, fieldCount.get(kind) || 0);
  }
  for (const kind of hazards) {
    const h = agg.hazards.get(kind) || { firstTick: tick, count: 0 };
    h.count += 1; agg.hazards.set(kind, h);
  }
  agg.byLevel.set(level, bl);
}

const elapsed = samples.at(-1)?.at ?? 0;

// ── Contact sheet ────────────────────────────────────────────────────────────
async function sheet(rows, name, cols = 4) {
  if (!rows.length) return null;
  const cellW = Math.round(WIDTH / 2), cellH = Math.round(HEIGHT / 2);
  const sheetRows = Math.ceil(rows.length / cols);
  const img = createCanvas(cellW * cols, cellH * sheetRows);
  const ctx = img.getContext('2d');
  ctx.fillStyle = '#0d1016'; ctx.fillRect(0, 0, img.width, img.height);
  for (const [i, row] of rows.entries()) {
    const x = (i % cols) * cellW, y = Math.floor(i / cols) * cellH;
    try { ctx.drawImage(await loadImage(join(FRAMES, row.file)), x, y, cellW, cellH); } catch { /* label survives */ }
    ctx.strokeStyle = '#2a3240'; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);
    ctx.fillStyle = 'rgba(8,10,14,.82)'; ctx.fillRect(x + 8, y + 8, 300, 32);
    ctx.fillStyle = '#e6edf5'; ctx.font = 'bold 17px sans-serif';
    const label = row.kind === 'verb'
      ? `${row.verb.toUpperCase()} · ${row.enemy} · L${row.level}`
      : `${TYPES[row.enemy].name.toUpperCase()} · L${row.level}`;
    ctx.fillText(label, x + 16, y + 30);
  }
  const file = join(OUT, `${name}.png`);
  writeFileSync(file, img.toBuffer('image/png'));
  return `${name}.png`;
}

// ── Cause map: a strip of which verb was live, per sample ─────────────────────
function causeMap() {
  const cell = 4, rows = 12, cols = Math.ceil(Math.min(samples.length, 6000) / rows);
  const img = createCanvas(cols * cell + 260, rows * cell + 40);
  const ctx = img.getContext('2d');
  ctx.fillStyle = '#0d1016'; ctx.fillRect(0, 0, img.width, img.height);
  const palette = ['#7ee0c8', '#e0b96a', '#a9c7ff', '#ff946e', '#c9a9e6', '#c9d98a',
    '#ff6e8a', '#8ab4ff', '#e0c8a0', '#ffffff'];
  const verbOrder = [...agg.verbs.keys()];
  const stride = Math.max(1, Math.ceil(samples.length / 6000));
  for (let i = 0, k = 0; i < samples.length; i += stride, k += 1) {
    if (k >= cols) break;
    const s = samples[i];
    const n = s.verbs.length;
    for (let r = 0; r < rows; r += 1) {
      if (r < n) {
        const verb = s.verbs[r].split(':')[1];
        const idx = Math.max(0, verbOrder.indexOf(verb));
        ctx.fillStyle = palette[idx % palette.length];
        ctx.fillRect(k * cell, r * cell + 30, cell - 1, cell - 1);
      } else if (s.hazards.length && r === rows - 1) {
        ctx.fillStyle = '#55222e'; ctx.fillRect(k * cell, r * cell + 30, cell - 1, cell - 1);
      }
    }
  }
  ctx.font = '13px sans-serif';
  verbOrder.forEach((v, i) => {
    ctx.fillStyle = palette[i % palette.length];
    ctx.fillRect(6, 40 + i * 14, 10, 10);
    ctx.fillStyle = '#c8d4e0';
    ctx.fillText(`row ${i}: ${v}`, 22, 50 + i * 14);
  });
  ctx.fillStyle = '#c8d4e0'; ctx.font = 'bold 14px sans-serif';
  ctx.fillText(`verb activity · ${MINUTES} min · ${FRAME_HZ} fps · seed ${SEED}`, 6, 20);
  ctx.fillStyle = '#55222e'; ctx.fillRect(cols * cell + 10, 30 + 11 * cell, 10, 10);
  ctx.fillStyle = '#c8d4e0'; ctx.font = '13px sans-serif';
  ctx.fillText('hazard', cols * cell + 26, 40 + 11 * cell);
  writeFileSync(join(OUT, 'causemap.png'), img.toBuffer('image/png'));
  return 'causemap.png';
}

const verbSheet = await sheet(frames.filter((f) => f.kind === 'verb'), 'verbs');
const roleSheet = await sheet(frames.filter((f) => f.kind === 'role'), 'roster', 2);
const cmap = causeMap();

// ── The written analysis ─────────────────────────────────────────────────────
const fmt = (n) => Number(n).toLocaleString('en-US');
const verbRows = [...agg.verbs.entries()].sort((a, b) => a[1].firstTick - b[1].firstTick);
const roleRows = [...agg.roles.entries()];
/**
 * A level list is evidence only when it is short enough to read. Above eight
 * entries it becomes "8–113 (26 levels)", which is the same fact in less space
 * and does not push the useful columns off the page.
 */
function levels(list) {
  const xs = [...list].sort((a, b) => a - b);
  if (xs.length <= 8) return xs.join(', ');
  const runs = [];
  let a = xs[0], b = xs[0];
  for (const x of xs.slice(1)) {
    if (x === b + 1) { b = x; continue; }
    runs.push(a === b ? `${a}` : `${a}–${b}`);
    a = b = x;
  }
  runs.push(a === b ? `${a}` : `${a}–${b}`);
  return `${runs.slice(0, 3).join(', ')}${runs.length > 3 ? ` +${runs.length - 3} more` : ''} (${xs.length} levels)`;
}

const md = [];
md.push(`# Chunk 5 — ${MINUTES} minutes of play at ${FRAME_HZ} fps, ${fmt(SAMPLES)} samples`);
md.push('');
md.push(`Seed \`${SEED}\`, continuous mode, production renderer on a native canvas.`);
md.push(`${fmt(TICKS)} ticks at 60 Hz = **${MINUTES} minutes**; a state read every ${STRIDE} ticks = **${FRAME_HZ} fps**, ${fmt(SAMPLES)} samples.`);
md.push('');
md.push('## What actually happened');
md.push('');
md.push(`* Playtime surveyed: **${elapsed} s** (${(elapsed / 60).toFixed(1)} min)`);
md.push(`* Levels cleared: **${agg.clears.length}**${agg.clears.length ? ` (reached L${agg.clears.at(-1).to} at ${agg.clears.at(-1).at?.toFixed?.(1) ?? '?'} s)` : ''}`);
md.push(`* Hits taken: **${agg.hpDrops.length}**`);
md.push(`* Run ended: ${agg.deaths.length ? `**yes**, at ${agg.deaths[0].tick / TICK_HZ | 0} s on level ${agg.deaths[0].level}` : '**no** — survived the full session'}`);
md.push('');
md.push('## The ten new verbs — when each first spoke');
md.push('');
md.push('| verb | first seen | samples live | on kinds | levels | why it exists |');
md.push('|---|---|---|---|---|---|');
const why = {
  ARC: 'lobs over cover — answers a player who camps behind furniture',
  SHELL: 'the Lobber gives ground when cut, so pressing it is rewarded',
  LINE: 'a harpoon lane; the threat is a line, not a circle',
  REEL: 'pulls you toward the Snare — costs position, not health',
  REFLECT: 'the Mirror raises a front shield; cutting it comes back at you',
  TURN: 'the Mirror turns to face the side you last cut from',
  GAUNTLET: 'warden phase 1 — a lane pattern to run',
  LATTICE: 'warden phase 2 — a tile grid that closes',
  CHORUS: 'warden phase 3 — simultaneous rays, read the gaps',
  'LAST CUT': 'warden phase 4 — the annulus that ends the fight',
};
for (const [verb, v] of verbRows) {
  md.push(`| **${verb}** | ${(v.firstTick / TICK_HZ).toFixed(1)} s | ${fmt(v.count)} | ${[...v.kinds].join(', ')} | ${levels(v.levels)} | ${why[verb] ?? '—'} |`);
}
// Verbs are recorded in the case the kit speaks them, which is upper case.
// Coverage is checked on the ID; the report prints the caption the player sees.
const missing = NEW_VERB_IDS.filter((id) => !agg.verbs.has(id)).map((id) => VERB_CAPTION[id] ?? id);
md.push('');
md.push(missing.length
  ? `**Not seen this session:** ${missing.join(', ')}. Each of these is behind a level gate or a boss, so a session that does not reach it says nothing about whether it works — it says the session was not long enough. The dedicated phase test (\`test/enemy-roles.test.js\`) proves all four warden phases are reachable.`
  : `**All ten new verbs were seen.** Every role's full kit spoke on screen.`);
md.push('');
md.push('## The four new roles — did they show up and what did they do');
md.push('');
md.push('| role | first seen | alive in samples | max at once | levels | silhouette |');
md.push('|---|---|---|---|---|---|');
for (const [kind, r] of roleRows) {
  const t = TYPES[kind];
  md.push(`| **${t.name}** | ${(r.firstTick / TICK_HZ).toFixed(1)} s | ${fmt(r.aliveSamples)} | ${r.maxOnField} | ${levels(r.levels)} | ${t.form ?? '—'} |`);
}
const absentRoles = NEW_ROLES.filter((k) => !agg.roles.has(k));
md.push('');
if (absentRoles.length) {
  md.push(`**Not fielded:** ${absentRoles.map((k) => TYPES[k].name).join(', ')}.`);
}
md.push('');
md.push('## Cause → reaction, in order');
md.push('');
md.push('Every row is a state change the sampler can attribute to a cause. This is the whole point of running at 20 fps rather than skimming: the sampler sees the verb BEFORE the consequence, so the pair is recorded together.');
md.push('');
md.push('| t (s) | level | cause | reaction |');
md.push('|---|---|---|---|');
for (const r of reactions.slice(0, 220)) {
  md.push(`| ${r.at.toFixed(1)} | ${r.level} | ${r.cause} | ${r.reaction} |`);
}
if (reactions.length > 220) md.push(`| … | | *${fmt(reactions.length - 220)} more rows in \`session.json\`* | |`);
md.push('');
md.push('## Per-level read');
md.push('');
md.push('| level | samples | new roles present | verbs seen |');
md.push('|---|---|---|---|');
for (const [level, bl] of [...agg.byLevel.entries()].sort((a, b) => a[0] - b[0]).slice(0, 40)) {
  md.push(`| ${level} | ${fmt(bl.samples)} | ${[...bl.roles].join(', ') || '—'} | ${[...bl.verbs].join(', ') || '—'} |`);
}
md.push('');
md.push('## Files');
md.push('');
md.push(`* \`session.json\` — all ${fmt(samples.length)} samples, every reaction, the aggregates.`);
md.push('* `verbs.png` — first frame of each new verb on each kind.');
md.push('* `roster.png` — each new role alive on screen.');
md.push('* `causemap.png` — which verb was live at each sampled moment.');
writeFileSync(join(OUT, 'reactions.md'), md.join('\n'));

writeFileSync(join(OUT, 'session.json'), JSON.stringify({
  method: `A real continuous run on the production renderer, sampled at ${FRAME_HZ} fps `
    + `(every ${STRIDE} ticks) for ${MINUTES} minutes. Every sample reads live state; `
    + 'the ticks between samples still ran, so nothing about the simulation is thinned.',
  seed: SEED, minutes: MINUTES, tickHz: TICK_HZ, frameHz: FRAME_HZ, stride: STRIDE,
  ticks: TICKS, samples: samples.length, elapsedSeconds: elapsed,
  verbs: Object.fromEntries([...agg.verbs].map(([k, v]) => [k, { ...v, kinds: [...v.kinds], levels: [...v.levels] }])),
  roles: Object.fromEntries([...agg.roles].map(([k, v]) => [k, { ...v, levels: [...v.levels] }])),
  hazards: Object.fromEntries(agg.hazards),
  clears: agg.clears, hits: agg.hpDrops, deaths: agg.deaths,
  reactions, frames,
  ledger: samples,
}, null, 2));

renderer.dispose();
run.dispose();

console.log(`session: ${elapsed}s surveyed, ${agg.clears.length} levels cleared, ${agg.hpDrops.length} hits`);
console.log(`verbs seen: ${verbRows.map(([v]) => v).join(', ') || '(none)'}`);
console.log(`roles seen: ${roleRows.map(([k]) => k).join(', ') || '(none)'}`);
console.log(`missing verbs: ${missing.join(', ') || '(none)'}`);
console.log(`wrote ${frames.length} frames, verbs=${verbSheet ?? '-'} roster=${roleSheet ?? '-'} causemap=${cmap}`);
