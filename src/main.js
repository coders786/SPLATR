import {tailToolkitReadout} from './tail-toolkit.js';
import {reactiveShellReadout} from './needle-phase.js';
import {installIconSprite,prependIcon} from './ui-icons.js';
import {isDevMode,modeURL,createProfileStorage,refillForTesting} from './dev-mode.js';
import { createProgressStore, PROGRESS_KEY, PROGRESS_SCHEMA } from './progression.js';
import { createAtlas } from './atlas-screen.js';
import { parOf } from './atlas.js';
import { continueTarget } from './atlas.js';
import { createSequence, T as LC_T, starRows, nearMiss, focusTarget, shareText } from './level-complete.js';
import {createCombatTrace} from './combat-trace.js';
import {frameReport,createConsoleRing,captureConsole,CONSOLE_LINES} from './frame-report.js';
import {createVisualTutorial,tutorialObjective,tutorialAnnouncement,tutorialWhy,TUTORIAL_LINES} from './visual-tutorial.js';
import {createControlPracticeUI} from './control-practice-ui.js';
import {createTeachingUI} from './teaching-ui.js';
import {createTrainingHub} from './training-hub.js';
import {healthDamageLabel,healthDeathMessage} from './health-ui.js';
import {healthSegments,damageFeedback,dmgLabel,bearingWord,SAFE_BLINK_TICKS,HIT_RIM_TICKS} from './damage-feedback.js';
// CHUNK 2: the live "safe to slice" set, measured against the blade's own sweep.
import {sliceStates} from './slice-safe.js';
import {lawHintVisible} from './color-law.js';
import {reticleFor} from './pointer-reticle.js';
import {OVERDRIVE} from './flow.js';
import {bossChargeReadout,shortDamageLine,damageBearing,hintVisible} from './hud-copy.js';
import {combatStatus} from './combat-status.js';
import {runCoaching} from './run-coach.js';
import {createWaveUI} from './wave-ui.js';
import './lab.css';
import { activeHybrid, activeSparks } from './hybrids.js';
import { createCustomize } from './customize.js';
import { ITEMS, DEFAULT_EQUIPMENT } from './equipment.js';
import { shopAbility } from './shop-language.js';
import { overlapsHUD } from './radar.js';
import { createShopWallet } from './shop-wallet.js';
import { createRoundRewardUI } from './round-reward-ui.js';
import { createRun, CHAIN_TIME, HYPER } from './run.js';
import { sceneIdAt, nameAt } from './endless.js';
import { createSceneGallery } from './scene-gallery.js';
import { drawWorldIdentity } from './art/splatr-art-engine.js';
import { readForm, formLabel, GRADE_AT, GRADE_MARK, nextRank } from './form.js';
import { createClock } from './clock.js';
import { createResumeGrace } from './resume-grace.js';
import { createRenderer } from './renderer.js';
import { createInput, enableMenuTaps } from './input.js';
import { createAudio } from './audio.js';
import { createPokiBridge } from './poki.js';
import { freshSeed, openingFacing } from './levels.js';
import { TYPES, SPECIES } from './shapes.js';
import { drawStrokePrint } from './print.js';
import { SPEEDS, setSpeed, speedIndexOf, speed } from './pace.js';
import { TIERS } from './motion.js';
import { speedReadout, meterReadout, dialGeometry } from './motion.js';
import { MAX_SPEED } from './physics.js';
import { FRACTURE_TIERS, FRACTURE_KEY, clampPct, persistFracture, fractureTier } from './fracture.js';
// CHUNK 7: why the pause screen is open — printed on it, so an automatic
// pause never looks like the game freezing.
globalThis.__splatrBootMark?.('Initializing systems');
let pauseCause = 'paused';
let shopWallet, rewardUI, customize, waveUI, controlPractice, teaching, sceneGallery = null;let learningGround=false,tutorial=null,lastTutorialHint=null,lastRiftObjective='',lastTutorialWhy='';
const tutorialHintSpeech=Object.freeze({
 slice:'Aim at the highlighted target and release. Slingshot controls are available in Options.',
 bank:'Aim at the glowing wall and launch into it.',
 approach:'Move closer to the Rift, then wait for its warning.',
 watch:'Wait for the Rift warning to cover you, then launch out of it.',
 dodge:'The Rift warning is on you. Aim outside it and release to escape.',
 gate:'The glowing gate can be broken. Launch into it.',
 cross:'Travel through the open doorway.'
});
const devMode = isDevMode(location.href);
const storage = createProfileStorage(() => localStorage, devMode);
// ── §14 PROGRESSION, ALONGSIDE THE EXISTING PROFILE ─────────────────────────
//
// §3 protects the save system, so this is ADDITIVE: one new key,
// `riot.progress.v1`, and every old key stays exactly as it was. The store is
// created here and loaded once; `record()` below is the only writer.
const progression = createProgressStore(() => localStorage);
progression.load();
// Flush on the two events PR10 names. `visibilitychange(hidden)` and `pagehide`
// are the only two that fire reliably on mobile before a tab is frozen.
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') progression.flush(); });
addEventListener('pagehide', () => progression.flush());
// ── CROSS-TAB (PR10) ───────────────────────────────────────────────────────
// Another tab finishing a course merges into this one rather than being
// overwritten by it. `merge` takes max(stars) / min(time), so neither tab can
// roll the other back.
addEventListener('storage', (e) => {
  if (e.key !== `riot.${PROGRESS_KEY}` || !e.newValue) return;
  try { progression.merge(e.newValue); } catch {}
});
let combatTrace = null,
  nextFractureRumble = 0;
const $ = (id) => document.getElementById(id),
  game = $('game'),
  canvas = $('arena'),
  dialog = $('panel'),
  hud = $('hud'),
  clock = createClock(),
  renderer = createRenderer(canvas,{postfx:storage.get('postfx','auto')}),
  audio = createAudio({ muteKey: devMode ? 'splatr.dev.muted' : 'splatr.muted' }),
  poki = createPokiBridge({ getSDK: devMode ? () => null : undefined, fetchSDK: !devMode && __LOAD_POKI_SDK__ });
void poki.init();
enableMenuTaps();
const setText = (id, txt) => {
  const el = $(id);
  if (el.textContent !== String(txt)) el.textContent = txt;
};
const coarse=matchMedia('(pointer:coarse)');
let mix=storage.get('fieldMix',storage.get('opening','auto')==='off'?'full':'gradual');
if(mix!=='full')mix='gradual';
let lastDevice=coarse.matches?'touch':'mouse';
// Native touch menu activation may synthesize click() with detail=0, just
// like a keyboard click. Remember the actual input, not that ambiguous click.
window.addEventListener('pointerdown',e=>{lastDevice=e.pointerType==='touch'?'touch':'mouse';},true);
window.addEventListener('keydown',()=>{lastDevice='keys';},true);
const pref = matchMedia('(prefers-reduced-motion: reduce)'),
  opts = {
    motion: storage.get('motion', pref.matches ? '0' : '1') === '1',
    // OFF / LOW / FULL. A single reduced-motion flag is not enough for a
    // garnish: some players want the game's motion and not the screen moving
    // under them, which is a different complaint and deserves its own control.
    // Anyone who has asked for reduced motion starts at LOW rather than FULL.
    shake: storage.get('shake', pref.matches ? 'low' : 'full'),
    postfx: storage.get('postfx','auto'),
    postfxStrength: storage.get('postfxStrength','balanced'),
    music: storage.get('music', '1') === '1',
    assist: storage.get('assist', '1') === '1',
    aimMode: storage.get('aimMode', 'direct') === 'pull' ? 'pull' : 'direct',
  };
// The picked speed is a real preference: it survives a reload and can be
// changed between runs without touching a designer constant.
setSpeed(storage.get('pace', 'fast'));
const score = (n) => String(n).padStart(6, '0'),
  two = (n) => String(n).padStart(2, '0');
let best = Math.max(0, Math.floor(Number(storage.get('best', 0)) || 0));
// CHUNK 2: the persistent Dimension Fracture. The shell owns its storage
// home; the run owns the live meter (run.state.fracture); this mirror is
// what the menu and debrief bars paint from when no run is live.
let fractureMirror = clampPct(Number(storage.get(FRACTURE_KEY, 0)) || 0);
if (!Number.isSafeInteger(best)) best = 0;
let disposedGame=false;
let run = null,
  page = null,
  returnTo = 'title',
  seed,
  raf = 0,
  nextHUD = 0,
  lastBeat = -1,
  dirty = true,
  lastRevision = -1,
  noticePriority = 0,
  receiptTicks = 0,
  noticeTicks = 0;
const resumeGrace = createResumeGrace();
let pendingResumeShot = null;
const active = () =>
  run && !teaching?.isOpen && !controlPractice?.isOpen && !waveUI?.open && !customize?.isOpen && !dialog.open && !document.hidden && ['ready', 'playing'].includes(run.state.phase) && !run.state.inputLock;
let lastSectorKey = null, sectorChipUntil = 0, lastFracturePaint = null, fractureGainTimer = 0, fractureSurgeTimer = 0, fractureHeartbeatArmed = false;
const wallNow = () => globalThis.performance?.now?.() ?? Date.now();
const say = (s) => setText('announcement', s);
function portal() {
  poki.setPlaying(!!active());
}
function pop(text, ticks = 65, priority = 1) {
  if (noticeTicks && priority < noticePriority) return;
  noticePriority = priority;
  setText('callout', text);
  $('callout').hidden = false;
  noticeTicks = ticks;
  say(text);
}
function buzz(ms) {
  if (opts.motion && navigator.userActivation?.hasBeenActive && navigator.vibrate)
    navigator.vibrate(ms);
}
/* ── §16: APPLY ONE FRAME OF THE SEQUENCE ─────────────────────────────────
   The ONLY place the debrief's animation is decided. Everything here is read
   from `stateAt(t)`, so the DOM never chooses when something happens — it
   applies what the timeline says. LC6: reduced motion sends the same function
   a collapsed state (opacity only, identical information) rather than taking a
   different code path. */
/**
 * §16 LC3: a confirm press during the animation FINISHES it; the next press
 * activates the focused button. Wired once, at capture, so it beats the
 * buttons' own handlers — otherwise the first press would both finish the
 * animation AND fire NEXT, which is the "second activates" rule inverted.
 */
function debriefPressGuard(e) {
  if (!debrief || debrief.finished) return false;
  if (page !== 'result') return false;
  // Only confirm-ish keys and taps; not Tab, not Escape-that-closes.
  const k = e.key;
  const confirm = k == null || k === 'Enter' || k === ' ';
  if (!confirm) return false;
  debrief.finish();
  applyDebrief(0);
  e.preventDefault?.();
  e.stopPropagation?.();
  return true;
}
function applyDebrief(t) {
  const st = debrief ? debrief.frame(t) : null;
  if (!st) return;
  const page = $('result-page');
  if (!page) return;
  // LC1 T+700: the card slides in (transform + opacity together).
  page.style.setProperty('--lc-slide', String(st.slide));
  page.style.setProperty('--lc-opacity', String(st.opacity));
  page.style.setProperty('--lc-flash', String(st.flash));
  // LC1 T+100: the counter flips to CLEARED.
  page.dataset.cleared = String(st.cleared);
  // LC1 T+900-1700: stars stamp one at a time; unearned stay dim (LC2).
  page.dataset.starsStamped = String(st.starsStamped);
  // LC1 T+1200: NEXT becomes enabled and focusable.
  page.dataset.nextReady = String(st.nextEnabled);
  const next = $('next-course');
  if (next) { next.disabled = !st.nextEnabled; next.tabIndex = st.nextEnabled ? 0 : -1; }
  // LC1 T+900-1500: the score counts up.
  page.dataset.count = String(st.count);
  if (st.done) page.dataset.sequence = 'done';
}
function record() {
  const s = run.state,
    record = s.score > best;
  if (record) {
    best = s.score;
    storage.set('best', best);
  }
  setText('verdict', record ? 'New personal best' : 'Final score');
  setText('result-score', score(s.score));
  setText('result-kills', s.kills);
  setText('result-chain', `${s.maxChain} hit${s.maxChain === 1 ? '' : 's'}`);
  setText('result-stage-label',s.wave&&!s.arcade?'Wave reached':'Sector');
  setText('result-sector', s.opening ? '—' : two(s.band));
  // ── CHUNK 1: BEST WAVE, ALONGSIDE THE SCORE ─────────────────────────────
  // A run that dies on Wave 03 still has to say so, and the number has to
  // survive the run. `band` tracks the wave the player is fighting; the wave
  // director's own counter is the fallback for direct console/test runs.
  const reached = Math.max(1, s.band | 0, (s.wave?.number | 0) || 1);
  let bestWave = 0;
  try { bestWave = Math.max(0, Math.floor(Number(storage.get('bestWave', 0)) || 0)); } catch {}
  if (reached > bestWave) {
    bestWave = reached;
    try { storage.set('bestWave', bestWave); } catch {}
  }
  // THE CADENCE: `bestWave` is now a level number, not a wave number. Both keys
  // are written for one release so a rollback and a forward migration agree;
  // `bestLevel` is what the result page and the scene gallery read.
  let bestLevel = 0;
  try { bestLevel = Math.max(0, Math.floor(Number(storage.get('bestLevel', 0)) || 0)); } catch {}
  if (reached > bestLevel) {
    bestLevel = reached;
    try { storage.set('bestLevel', bestLevel); } catch {}
  }
  setText('result-best-wave', two(bestLevel));
  // ── §16 LC1 — AND SAVE FIRST ────────────────────────────────────────────
  //
  // `createSequence` fires 'save' at T+0 before anything else, and that beat is
  // where the course record is written. So the flush below is not merely early,
  // it is beat zero of the sequence, which is what LC1 asks for.
  const attempts = (() => {
    try { return Math.max(1, Math.floor(Number(storage.get('attempts', 0)) || 0) + 1); } catch { return 1; }
  })();
  // ── THE COURSE RECORD (§14 PR1-3) ────────────────────────────────────────
  //
  // A continuous run is a chain of courses, so the result of one is: which
  // course it was, that it was CLEARED (reaching the sector the run started on
  // at all means the previous course was left), how fast, and how cheaply.
  // PAR and MARK need the H9 bots and the authored study cards, so they are
  // passed as null here and recordCourse leaves those fields alone.
  //
  // This must never be able to break the debrief: a save failure is a notice,
  // not an exception.
  try {
    // ── WHICH COURSE DID THIS RUN ACTUALLY FINISH? ─────────────────────────
    //
    // `reached` is the sector the player DIED IN, not one they cleared. Band is
    // a function of height climbed (`bandAt(-s.peak)`), so standing in band N
    // is proof that band N-1 was traversed — and dying in band 1 is proof that
    // nothing was cleared at all. Crediting `reached` awarded the first
    // course's star to anyone who died on the spawn platform.
    const completed = Math.floor(Number(s.band) || 1) - 1;
    if (completed >= 1) {
      const courseId = `s${String(Math.min(72, completed)).padStart(2, '0')}`;
      progression.complete(courseId, {
        // CLEAR is always the first star; PAR is the second, and only when the
        // course has a measured par the run actually beat (PR2/M25).
        stars: parMet ? 2 : 1,
        clearTicks: Math.max(0, Math.floor(Number(s.elapsed) || 0)),
        slashes: Math.max(0, Math.floor(Number(s.shots) || 0)),
        charges: Math.max(0, Math.floor(Number(s.edge) || 0)),
      });
      progression.flush();            // PR10: immediate flush on course complete
    }
    // Read back what is on disk and show it. On a run that cleared nothing the
    // row still reads, so the player learns the shape of the number before the
    // first time they move it.
    const rec = completed >= 1 ? progression.get().courses[`s${String(Math.min(72, completed)).padStart(2, '0')}`] : null;
    const total = progression.get().totalStars;
    setText('result-total', `${total} / 216`);
    // ── THE SEQUENCE ────────────────────────────────────────────────────────
    // Everything that used to snap into place at once is now applied per frame
    // by `applyDebrief`. The rows are computed HERE, once, from real numbers;
    // the timeline only decides when each becomes visible.
    // ── §16 PR2: THE PAR STAR, WHEN IT IS ACTUALLY MEASURED ───────────────
    //
    // H9 now exists, so a course with a measured par can award its ★★ honestly.
    // A course the bot could not settle still says "not yet live" — the star is
    // not withheld to be mysterious, it is withheld because nothing measured it.
    const parRowData = parForSector(completed);
    const dashes = Math.max(0, Math.floor(Number(s.shots) || 0));
    const parMet = parRowData != null && completed >= 1 && dashes <= parRowData.value;
    const starCount = Math.max(
      rec ? rec.stars : (completed >= 1 ? 1 : 0),
      parMet ? 2 : 0,
    );
    const rows = starRows({
      stars: starCount,
      slashes: dashes,
      par: parRowData ? parRowData.value : null,
      botsLive: parRowData != null,
    });
    debrief = createSequence({
      reduced: !opts.motion,
      onBeat: (name, info) => {
        if (name === 'save') { progression.flush(); return; }
        // Stars stamp one at a time with the game's own tick, LC1's rising
        // pitch, and nothing waits on audio (LC6).
        if (name === 'stars') audio?.ui?.();
        if (name === 'next') $('next-course')?.focus?.();
        if (info.skipped) applyDebrief(1);   // a returning tab lands complete
      },
    });
    debrief.start();
    applyDebrief(0);
    // The star rows, as DOM: a row that is not earned yet stays DIM rather than
    // absent, so the card never reshapes while it is being read (LC2).
    const mount = $('result-star-rows');
    if (mount) {
      mount.replaceChildren();
      for (const row of rows) {
        const li = document.createElement('li');
        li.className = 'result-star-row';
        li.dataset.star = row.id;
        li.dataset.earned = String(row.earned);
        li.dataset.pending = String(!!row.pending);
        li.append(Object.assign(document.createElement('b'), { textContent: row.label }),
          Object.assign(document.createElement('span'), { textContent: row.detail }));
        mount.append(li);
      }
    }
    // LC3: focus lands on NEXT, or on RETRY for a player who keeps bouncing off.
    const target = focusTarget({ stars: rec ? rec.stars : 0, attempts });
    $('result-focus-target').dataset.target = target;
    // LC5: the share line, built from the real numbers.
    const shareNode = $('result-share-line');
    if (shareNode) {
      shareNode.textContent = shareText({
        route: courseId.replace(/^s0?/, (m) => (m === 's' ? '' : '')),
        name: '', stars: rec ? rec.stars : 0,
        slashes: Math.max(0, Math.floor(Number(s.shots) || 0)),
        ticks: Math.max(0, Math.floor(Number(s.elapsed) || 0)),
      }).replace(/ ·  · /, ' · ');
    }
    setText('result-stars', completed >= 1 ? `${rec ? rec.stars : 0} / 3` : '— / 3');
  } catch {}
  if (!progression.isAvailable()) setText('result-best-wave', `${two(bestLevel)} · not saving`);
  // ── CHUNK 2: THE DEBRIEF BANKS THE FRACTURE ─────────────────────────────
  //
  // The meter never resets between runs; this only writes the run's final
  // value. The debrief mount shows it, and how much THIS run contributed.
  const fractureNow = persistFracture(s);
  persistFractureMirror(fractureNow);
  setFractureUI(fractureNow, s.fracture?.gained ?? 0);
  setText(
    'cause',
    s.cause === 'Retired'
      ? // ── QUITTING IS NOT AN ACHIEVEMENT ────────────────────────────────
        //
        // "You banked this run" was written for a different game, one where
        // stopping deliberately did something for you. Here, quitting early
        // from pause is just stopping, and congratulating the player for it
        // reads as if they had beaten something. An early exit gets the plain
        // fact; the score is already printed above this line and does not need
        // a euphemism beside it.
        s.shots
        ? 'Run ended early.'
        : 'No stroke taken.'
      : s.cause === 'Floor'
        ? 'The floor took your speed.'
        : healthDeathMessage(s.cause,s.hpMax),
  );
  setText('debrief', s.wave?runCoaching(s).text:s.throughcuts?`${s.throughcuts} throughcut${s.throughcuts===1?'':'s'} in ${s.shots} dash${s.shots===1?'':'es'}.`:s.shots?`${s.shots} dash${s.shots===1?'':'es'} · ${s.kills} slashed.`:'');
  // ── THE FORM STAMP ──────────────────────────────────────────────────────
  //
  // The run is named for what it WAS, not for how much it scored. Every signal
  // feeding this was already tracked and every one was being discarded into a
  // single number, which is why two entirely different runs were previously
  // indistinguishable at the debrief.
  //
  // A run that died early still keeps its form: dying does not erase what you
  // were doing, and a short violent run is still a REDLINE. Only a run that
  // never cleared a single axis reads UNFORMED.
  {
    const input = {
      kills: s.kills,
      throughcuts: s.throughcuts,
      banks: s.banks || 0,
      dashes: s.shots,
      elapsedTicks: s.elapsed,
      hp: s.hp,
    };
    const read = readForm(input);
    lastForm = read;
    const stamp = $('form-stamp');
    stamp.hidden = false;
    stamp.dataset.form = read.key;
    setText('form-name', read.form);
    setText('form-grade', read.grade ? GRADE_MARK[read.grade] : '');
    // ── ONE MORE RUN ─────────────────────────────────────────────────────
    //
    // The stamp on its own is a verdict. A player who scored WEAVER II has no
    // way to know whether they were a single bank from III or nowhere near it,
    // and that difference decides whether the run gets replayed. So the debrief
    // also says the CHEAPEST remaining step, in the axis's own units.
    //
    // It is silent when it has nothing honest to say (unformed runs, top
    // grade), which is why this is a `hidden` toggle rather than an always-on
    // line with empty text.
    const nudge = nextRank(read, input),
      next = $('next-rank');
    if (next) {
      next.hidden = !nudge;
      if (nudge) {
        setText('next-rank-need', `+${nudge.need}`);
        setText('next-rank-mark', GRADE_MARK[nudge.to] || '');
        next.dataset.axis = nudge.axis;
        // The bar is the fraction of the line this run already reached, so a
        // near-miss looks like one and a distant one does not.
        const bar = $('next-rank-fill');
        if (bar) bar.style.setProperty('--fill', nudge.progress.toFixed(3));
        next.setAttribute(
          'aria-label',
          `${nudge.need} to reach grade ${GRADE_MARK[nudge.to] || nudge.to}`,
        );
      }
    }
  }
  const print = s.bestStroke;
  $('best-print').hidden = !print;
  if (print) {
    drawStrokePrint($('stroke-map'), print);
    setText('print-points', `+${print.points.toLocaleString('en-US')}`);
    // ── THE CARD MUST COUNT WHAT IT DRAWS ─────────────────────────────────
    //
    // The label read `print.kills` while `drawStrokePrint` draws
    // `print.marks`. Those are different numbers, and the picture is the one
    // the player is looking at: the report caught the card showing ONE shape
    // beside the words "3 SHAPES".
    //
    // A stroke can mark a shape without killing it (a plate cracked off a
    // Crown is a mark, not a kill), so kills is legitimately the smaller
    // number -- and `marks` is capped at 8 by the recorder, so the drawing has
    // an upper bound the label did not. Counting the marks makes the words
    // describe the picture exactly, which is the only thing this line has to do.
    const drawn = print.marks?.length ?? 0;
    setText(
      'print-type',
      `${print.released ? 'Throughcut' : 'Slash'} · ${drawn} ${drawn === 1 ? 'shape' : 'shapes'}`,
    );
    setText('print-shot', (activeHybrid(print.equipment)||activeSparks(print.equipment)[0])?.title || `No. ${two(print.shot)}`);
  }
  setText(
    'run-record',
    `BEST ${score(best)}   /   SEED ${s.seed.toString(16).padStart(8, '0').toUpperCase()}`,
  );
  open('result');
  say(`Run over. ${s.score} points. Best ${best}. Best wave ${bestWave}. Dimension fracture ${Math.floor(fractureNow)} percent.`);
}
function event(type, d) {
  // The particle system honours the same reduced-motion switch as the rest of
  // the game, and it is re-read on every event so a mid-run change takes hold
  // immediately rather than on the next restart.
  run?.setReducedMotion?.(!opts.motion);
  if(type==='challenge' && customize?.unlock(d.id)) say(d.id==='oni'?'Broken Oni unlocked.':'Glass Cannon unlocked.');
  if (type === 'over') rewardUI?.over(run);
  renderer.event(type, d, opts.motion);
  switch (type) {
    case 'breachOpen': input?.reset();audio.zone();break;
    case 'breachReady': audio.lock();break;
    case 'hyperSurge': audio.strike('drive');break;
    // CHUNK 3: the bonus goal's payout is a real beat, not a ledger row — it is
    // the one payment in a sector that arrives without a kill to punctuate it.
    case 'goalPaid': audio.lock();break;
    // CHUNK 4: the post is a card, not a kill — give it the upgrade beat so it
    // is audible over the sector-clear music sting it lands under.
    case 'postPaid': audio.strike('drive');break;
    case 'sonicBank': audio.strike('parry');break;
    case 'breachContact': audio.seamHit();break;
    case 'dimensionBreak': if(!run?.state.arcade)input?.reset();audio.shatter();break;
    case 'sector':
      audio.zone();

      break;
    case 'waveStart':
      audio.zone();
      break;
    // CHUNK 2: every fracture the run causes lands in storage immediately,
    // so an interrupted session never loses the seam it tore.
    case 'fractureGain':
      persistFractureMirror(d.pct);
      setFractureUI(d.pct, d.gained);
      audio.fractureGain(d.delta);
      if (d.pct >= 100 && !fractureHeartbeatArmed) { fractureHeartbeatArmed = true; audio.fractureHeartbeat(); }
      if (d.pct < 90) fractureHeartbeatArmed = false;
      break;
    case 'fractureTier':
      audio.fractureTier(d.tier);
      audio.tremor(Math.max(1, Math.min(3, d.tier | 0)));
      // CHUNK 6A (§8.2): no announcement — the ribbon itself surges via the
      // width/tier delta detected in setFractureUI. A chime, not a sentence.
      buzz(30);
      break;
    // CHUNK 6A: the fracture rumble cadence belongs to this run.
    case 'shatterEvent':
      fractureHeartbeatArmed = false;
      persistFractureMirror(0);
      setFractureUI(0);
      audio.shatter();
      buzz(70);
      break;
    case 'kineticOvercharge':
      // CHUNK 1: the old lethal-charge pill was a grey box in the far right
      // corner describing the RUSH bar in the top centre. The bar says RUSH
      // READY now; this beat keeps only what the bar cannot say.
      buzz(45);
      break;
    case 'monolithRise':
      audio.shatter();
      buzz(90);
      break;
    case 'monolithDown':
      audio.strike('drive');
      buzz(120);
      break;
    case 'waveClear': if(!d.continuous)input?.reset();if(!d.shattered){audio.waveClear();pop('CLEAR',60,3);}break;
    case 'waveRest': if(!d.continuous)input?.reset();break;
    case 'swordReady': audio.strike('parry');pop('READY',55,1);break;
    case 'swordPulse': audio.strike('parry');break;
    case 'waveBlock': audio.strike('parry');pop('BLOCK',45,1);break;
    case 'field':
      if(learningGround){const previous=run;queueMicrotask(()=>{if(run===previous&&learningGround)start();});}
      renderer.field(run.world.player.position, openingFacing(seed));
      input.reset(); audio.zone();
      lastHp = lastScore = lastChain = null; nextHUD = 0;
      break;
    case 'catch':
      input.reset();audio.catchNet();
      break;
    case 'dash':
      audio.launch(d.power);
      break;
    case 'floorKick':
      // The trampoline was silent. `run.js` has emitted this since the floor
      // became a spring and there was no listener, so the one event that keeps
      // the player alive made no sound at all. Volume follows the kick's own
      // power so a full-height throw is louder than a save off a slow fall.
      audio.spring((d.vy || 13.5) / 15);
      break;
    case 'cut':
      audio.strike(d.impact.cue, d.chain, run?.state.equipment?.slash);
      if (d.kind === 'crown') pop('Crown split', 48, 2);
      if (d.throughcut) {
        $('imprint').hidden = false;
        setText('stroke-name','Throughcut');
        setText('stroke-award', `+${d.strokePoints.toLocaleString('en-US')}`);
        receiptTicks = 60;
      }
      break;
    case 'shear':
      buzz(17);
      say('Throughcut.');
      break;
    case 'needlePhase':
      audio.strike('parry');
      break;
    case 'shellReturn':
      audio.strike('spring');
      break;
    case 'armor':
      audio.strike('armor');
      // CHUNK 6B: when a plate boundary breaks on the landlord, the world
      // answers with something deeper than the armor tick.
      if (d.kind === 'monolith' && Math.ceil((d.hpBefore ?? 0) / 2) !== Math.ceil((d.hp ?? 0) / 2))
        audio.tremor(1);
      buzz(9);
      break;
    case 'bossCast':
      // CHUNK 6B: fired at the moment each telegraph unloads.
      if (d.kind === 'seismicLash') audio.tremor(2);
      else if (d.kind === 'plateSlam') { audio.tremor(3); buzz(80); }
      else if (d.kind === 'gravityLens') audio.seamHit();
      break;
    case 'slamShove':
      audio.tremor(1);
      buzz(60);
      break;
    case 'parry':
      audio.strike('parry');
      break;
    case 'hurt':
      audio.strike('hurt');
      buzz(24);
      // CHUNK 1: remember WHERE it came from so the canvas can draw one red
      // line to the exact body, orb or laser that did it. `pop` speaks the
      // short body-first name (`RING HIT`) instead of a health paragraph.
      hitAt = 0;
      hitCause = d.cause || null;
      hitSource = damageSource(run?.state, d);
      // CHUNK 2: a bearing word ONLY when the attacker is off the viewport.
      // On-screen, the drawn line already points at it and a compass would be
      // noise; off-screen, the word is the whole message.
      hitBearing = hitIsOffScreen() ? bearingWord(hitAngleFromPlayer()) : '';
      pop(shortDamageLine(`${dmgLabel(d.cause)} HIT${hitBearing ? ` ${hitBearing}` : ''}`), 55, 3);
      break;
    case 'break':
      input.cancel();
      audio.strike('break');
      buzz(38);
      portal();
      break;
    case 'mineSpawn': if(d.first)pop('MINE · SLASH TO BAT',90,2); break;
    case 'rushBlast': case 'linkHijack': case 'mineBat': case 'mineImpact': audio.strike('parry'); break;
    case 'drive':
      audio.strike('drive');
      say('Rush.');
      break;
    case 'hyper': {
      // ── HYPER ────────────────────────────────────────────────────────────
      // The promotion is the single biggest moment the game can offer: the
      // speed limit is gone, the blade is permanent, the walls throw you back
      // harder. It gets the loudest cue in the game -- and then gets out of the
      // way, because the state itself is the reward.
      audio.strike('drive');
      audio.strike('armor');
      say(`HYPER  ·  ${d.speed}`);
      break;
    }
    case 'hyperEnd': {
      // Stated once, quietly. Losing hyper should feel like a wave receding,
      // not like a buzzer.
      if (d.peak > MAX_SPEED * 2) say(`Hyper spent  ·  ${d.peak}`);
      break;
    }
    case 'cleanBank': {
      audio.strike('parry');
      break;
    }
    case 'bank': {
      if(run?.state.wave)break; // Wave feedback uses validated clean arrivals, not generic contacts.

      // ── THE SONIC BOOM ──────────────────────────────────────────────────
      //
      // A rail bounce at speed is the most satisfying thing a billiard game
      // does, and it was silent. This turns the event the physics already
      // produces into a moment: a ring at the contact point, a burst of
      // tapered speed lines, a hard camera-free flash, and -- above all -- a
      // NAMED, COUNTED rally. "BANK ×4" tells the player they are building
      // something, which is the difference between a bounce and a run.
      const hard = d.speed >= MAX_SPEED * 0.86;
      audio.strike(hard ? 'drive' : 'parry');
      if (d.combo) say(`BANK ×${d.banks}`);
      else if (hard) say('BANK');
      break;
    }
    case 'tier':
      // Crossing into a new speed tier is the mastery moment this game was
      // missing: the player did something right, and until now the only reward
      // was a slightly longer smear. Naming the tier out loud turns a
      // continuous variable into an achievement.
      audio.strike(d.id === 'redline' ? 'drive' : 'armor');
      say(`${d.label}  ·  ×${d.multiplier}`);
      break;
    case 'repair':
      pop('Crown split · HEALTH +1', 55, 3);
      break;
    case 'over':
      record();
      break;
  }
  nextHUD = 0;
}
const input = createInput(canvas, {
  get: () => run,
  active,
  point: renderer.worldPoint,
  // CHUNK 1: the drawn reticle follows every pointer move, not just captured
  // pulls, because the OS cursor is hidden over the arena during a run.
  onPointerMove(e) {
    if (e.type === 'touch') { pointerPos = null; return; }
    pointerPos = { x: e.x, y: e.y };
  },
  assist: () => opts.assist,
  aimMode: () => opts.aimMode,
  engage(device) {
    lastDevice = device;
    if(learningGround)tutorial?.interact();
    audio.unlock();
    audio.focus(false);
  },
  lock: {
    once: null,
    at: -1e9,
    tick() {
      // One quiet chirp per acquisition; wiggling across shapes cannot
      // machine-gun the sound.
      const now = performance.now();
      if (now - this.at < 140) return;
      this.at = now;
      audio.lock();
    },
  },
  commit(v) {
    // A magnetised release really is a touch wider along that corridor. Only
    // this launch; the next unassisted shot is ordinary reach again.
    // Input remains live during the frozen resume cue. Defer the shot until
    // the first simulation tick rather than losing a quick press and release.
    if (resumeGrace.frozen) {
      pendingResumeShot = { vector: {...v}, run, expires: null };
      return true;
    }
    pendingResumeShot = null;
    const ok = run.dash(v);
    // CHUNK 1: a refused shot used to print `NO CUTS / RECHARGING` in the far
    // right corner, 900px from the cube that owns the charges. Nothing is
    // printed now: the reticle snaps red with an X and shakes, and the charge
    // arc under the cube is already pulsing red. Say it once for screen
    // readers, where a visual shake cannot reach.
    if (!ok && !run.state.opening && run.state.edge <= 0) {
      refuseTicks = 0;
      say('No cuts left. Cuts recharge.');
    }
    return ok;
  },
});
function syncSettings() {
  $('aim-mode-opt').querySelector('b').textContent=opts.aimMode==='pull'?'Slingshot':'Direct';
  setText('aim-mode-note',opts.aimMode==='pull'?'Pull away from the target and release. Longer pulls launch harder. Shift+click aims directly.':'Point toward your target and release to slash. Hold in flight to slow time.');
  setText('start-hint',opts.aimMode==='pull'?'PULL BACK · RELEASE TO SLASH':'AIM AT A TARGET · RELEASE TO SLASH');
  for (const [id, on] of [
    ['audio-opt', audio.enabled],
    ['music-opt', opts.music],
    ['motion-opt', opts.motion],
    ['assist-opt', opts.assist],
  ]) {
    const b = $(id);
    b.querySelector('b').textContent = on ? 'On' : 'Off';
    b.setAttribute('aria-pressed', on);
  }
  $('shake-opt').querySelector('b').textContent =
    opts.shake === 'off' ? 'Off' : opts.shake === 'low' ? 'Low' : 'Full';
  $('postfx-opt').querySelector('b').textContent=({auto:'Auto',on:'On',off:'Off'})[opts.postfx]||'Auto';
  renderer.setPostFXMode(opts.postfx);
  $('postfx-strength-opt').querySelector('b').textContent=({soft:'Soft',balanced:'Balanced',vivid:'Vivid'})[opts.postfxStrength]||'Balanced';
  $('postfx-strength-opt').disabled=opts.postfx==='off';
  renderer.setPostFXIntensity(opts.postfxStrength);
  $('pace-opt').querySelector('b').textContent=speed().label;
  setText('pace-note','Changes automatic reaction windows, not launch direction or power.');
  $('dev-opt').querySelector('b').textContent=devMode?'On':'Off';
  $('dev-opt').setAttribute('aria-pressed',String(devMode));
  $('dev-note').textContent=devMode?'Sandbox saves separately. Priced shop items are free; challenge items still require their challenges. Switching ends the current run.':'Enable a separate sandbox with unlimited shop credits. Switching ends the current run.';
  $('opening-opt').querySelector('b').textContent=mix==='full'?'Full field':'Gradual';
  setText('opening-note',mix==='full'?'All enemy types from the start.':'New enemy types introduced gradually.');
  for (const b of document.querySelectorAll('.sound')) {
    b.querySelector('use').setAttribute('href', audio.enabled ? '#i-sound' : '#i-mute');
    b.setAttribute('aria-label', audio.enabled ? 'Mute audio' : 'Enable audio');
    b.setAttribute('aria-pressed', audio.enabled);
  }
  // ── IF FULLSCREEN IS UNAVAILABLE, IT IS NOT LISTED ────────────────────────
  //
  // This used to leave the row on screen reading "Fullscreen Unavailable", which
  // is an option the player cannot use, printed in the same list as the options
  // they can. The report is exact: it "sits in the options list even though you
  // can't click it". A disabled control that cannot ever be enabled is not a
  // control, it is clutter -- and on the browsers where this happens (iOS
  // Safari, most in-app webviews) it is clutter in every session.
  //
  // `hidden` rather than `display:none` so the row is also out of the
  // accessibility tree; a screen reader announcing an unusable option is the
  // same bug with a different reader.
  const fullOk = Boolean(document.fullscreenEnabled);
  for (const b of document.querySelectorAll('.full')) {
    b.hidden = !fullOk;
    b.disabled = !fullOk;
  }
  $('full-opt').hidden = !fullOk;
  if (fullOk)
    $('full-opt').querySelector('b').textContent = document.fullscreenElement ? 'Exit' : 'Enter';
}
$('aim-mode-opt').onclick=()=>{input.cancel();opts.aimMode=opts.aimMode==='direct'?'pull':'direct';storage.set('aimMode',opts.aimMode);syncSettings();dirty=true;};
$('postfx-strength-opt').onclick=()=>{const levels=['soft','balanced','vivid'];opts.postfxStrength=levels[(levels.indexOf(opts.postfxStrength)+1)%levels.length];storage.set('postfxStrength',opts.postfxStrength);syncSettings();dirty=true;};
$('postfx-opt').onclick=()=>{const modes=['auto','on','off'];opts.postfx=modes[(modes.indexOf(opts.postfx)+1)%modes.length];storage.set('postfx',opts.postfx);syncSettings();dirty=true;};
$('dev-opt').onclick = () => {
  if (run && !confirm('Switching mode ends this run. Continue?')) return;
  location.assign(modeURL(location.href, !devMode));
};
$('pace-opt').onclick = () => {
  const next = SPEEDS[(speedIndexOf(speed().id) + 1) % SPEEDS.length];
  setSpeed(next.id);
  storage.set('pace', next.id);
  dirty = true;
  syncSettings();
  audio.menu();
};
$('opening-opt').onclick = () => {
  mix=mix==='full'?'gradual':'full';
  storage.set('fieldMix',mix);
  syncSettings();
  audio.menu();
};
function mute() {
  audio.toggle();
  syncSettings();
}
document.querySelector('.sound').onclick = mute;
$('audio-opt').onclick = mute;
for (const k of ['music', 'motion', 'assist'])
  $(k + '-opt').onclick = () => {
    opts[k] = !opts[k];
    storage.set(k, +opts[k]);
    dirty = true;
    syncSettings();
    audio.menu();
  };
$('shake-opt').onclick = () => {
  // Cycle OFF -> LOW -> FULL -> OFF. Stored as a word, not a number: a third
  // state is a third meaning, and `0/1/2` would need a legend to read.
  const order = ['off', 'low', 'full'];
  opts.shake = order[(order.indexOf(opts.shake) + 1) % order.length];
  storage.set('shake', opts.shake);
  dirty = true;
  syncSettings();
  renderer.setShakeLevel(opts.shake);
  audio.menu();
};
pref.addEventListener('change', () => {
  if (storage.get('motion', null) === null) {
    opts.motion = !pref.matches;
    // Reduced motion also drops the shake a notch. It does not force it OFF:
    // the player can still choose, and the OS preference is a default.
    if (storage.get('shake', null) === null) opts.shake = pref.matches ? 'low' : 'full';
    // Push it into the live run, not just into the next one.
    run?.setReducedMotion?.(!opts.motion);
    dirty = true;
    syncSettings();
  }
});
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.fullscreenEnabled) await game.parentElement.requestFullscreen();
  } catch {
    say('Browser fullscreen unavailable. The arena already fills this view.');
  }
}
for (const b of document.querySelectorAll('.full')) b.onclick = fullscreen;
document.addEventListener('fullscreenchange', syncSettings);
// Build the grade pips from GRADE_AT so the ladder has one source of truth.
// If a fourth grade is ever added, the HUD grows a pip without being told.
$('form-pips').replaceChildren(
  ...GRADE_AT.map(() => document.createElement('i')),
);
let lastHp = null,
  // Which health total the bar was last PAINTED with. `lastHp` is the damage
  // detector for the whole HUD; this one exists only so the bar can crack the
  // right block, and it is reset with the run beside it.
  lastHpOnly = null,
  lastScore = null,
  lastChain = null,
  lastFormSig = '',
  liveForm = null,
  lastForm = null,
  hitTimer = 0,
  kickTimer = 0,
  flareTimer = 0;
// ── CHUNK 2: ONE BAR, THREE MOUNTS ─────────────────────────────────────────
// The arena ribbon, the menu panel and the RUN ENDED debrief all render the
// same persistent `riot.fracturePct`. `gained` (optional) only feeds the
// debrief's "+x.x THIS RUN" line.
function setFractureUI(pct, gained = null) {
  fractureMirror = clampPct(pct);
  const tier = fractureTier(fractureMirror),
    tierDef = FRACTURE_TIERS[tier],
    ready = fractureMirror >= 100;
  for (const mount of [$('fracture-hud'), $('title-fracture'), $('result-fracture')]) {
    if (!mount) continue;
    mount.hidden = false;
    mount.dataset.tier = tierDef.id;
    mount.dataset.ready = String(ready && !!opts.motion);
    const fill = mount.querySelector('.fracture-fill');
    if (fill) fill.style.width = `${fractureMirror}%`;
    const pc = mount.querySelector('.fracture-pct');
    if (pc) pc.textContent = `${Math.floor(fractureMirror)}%`;
    // CHUNK 1: the meter is the player's goal, so its mounts say what it is
    // charging (a boss event) instead of describing the world's mood. The
    // internal tier id is untouched -- art, sound and difficulty still key off
    // `data-tier`; only the words a player reads changed.
    const copy = bossChargeReadout(fractureMirror, tier);
    const tr = mount.querySelector('.fracture-tier');
    if (tr) tr.textContent = mount.id === 'fracture-hud' ? copy.tier : copy.tier.replace('NEXT BOSS · ', '');
    mount.setAttribute('aria-label', copy.speech);
  }
  const gainedEl = $('result-fracture')?.querySelector('.fracture-gained');
  if (gainedEl && gained !== null && Number.isFinite(gained)) gainedEl.textContent = `+${gained.toFixed(1)} THIS RUN`;
  // CHUNK 6A §8.2: the ribbon fights for attention. Gains sweep the fill
  // bright; a tier change surges the frame edges inward. Projection of the
  // meter only — never of the fiction. Reduced motion keeps state, drops show.
  const ribbon = $('fracture-hud');
  if (ribbon && opts.motion && lastFracturePaint) {
    if (fractureMirror > lastFracturePaint.pct + 0.005) {
      ribbon.classList.remove('gain');
      void ribbon.offsetWidth;
      ribbon.classList.add('gain');
      clearTimeout(fractureGainTimer);
      fractureGainTimer = setTimeout(() => ribbon.classList.remove('gain'), 680);
    }
    if (tier !== lastFracturePaint.tier) {
      game.classList.remove('fracture-surge');
      void game.offsetWidth;
      game.classList.add('fracture-surge');
      clearTimeout(fractureSurgeTimer);
      fractureSurgeTimer = setTimeout(() => game.classList.remove('fracture-surge'), 760);
    }
  }
  if (opts.motion) lastFracturePaint = { pct: fractureMirror, tier };
}
function persistFractureMirror(pct) {
  fractureMirror = clampPct(pct);
  try { storage.set(FRACTURE_KEY, fractureMirror); } catch {}
}
// ── CHUNK 1: THE AIM RING, THE DAMAGE REACTION AND THE STARTER HINT ──────
//
// Three small view-time values owned by the shell. None of them is simulation
// state, so none of them may live on `run.state`: the engine reads them
// through `renderer.setAimFeedback` and the HUD reads the same objects.
let pointerPos = null,          // canvas-local CSS px, or null
  reticleArmed = true,
  refuseTicks = -1,             // ticks since a refused shot, -1 = none
  hintUntil = 0,                // wall clock the four-word hint retires
  hitAt = -1,                   // ticks since the last real health loss
  hitSource = null,             // where that hit came from, if anywhere
  hitCause = null,
  hitBearing = '',             // CHUNK 2: a compass word, only when off-screen
  hitRimTimer = 0;
// Which body is allowed to own the "what hit me" line: the run names the
// cause, the attack names the source, and the combat map turns an id into a
// position. Nothing here guesses.
function damageSource(s, d) {
  const attack = d?.attack || null;
  if (attack && Number.isFinite(attack.x) && Number.isFinite(attack.y)) return { x: attack.x, y: attack.y };
  const id = attack?.sourceId ?? d?.sourceId;
  const body = id != null ? run?.combat?.enemies?.get(id) : null;
  if (body) return { x: body.x, y: body.y };
  if (Number.isFinite(d?.x) && Number.isFinite(d?.y) && (d.x || d.y)) return { x: d.x, y: d.y };
  return null;
}
/** CHUNK 2: is the attacker outside the drawn field? Uses the renderer's own
 *  last view, which is the space the player is actually looking at. */
function hitIsOffScreen() {
  if (!hitSource) return false;
  const view = renderer?.viewSnapshot?.();
  if (!view) return false;
  return hitSource.x < view.x || hitSource.x > view.x + view.w || hitSource.y < view.y || hitSource.y > view.y + view.h;
}
/** Bearing from the cube to the attacker, or NaN when there is no attacker. */
function hitAngleFromPlayer() {
  if (!hitSource || !run?.world?.player?.position) return NaN;
  const p = run.world.player.position;
  return Math.atan2(hitSource.y - p.y, hitSource.x - p.x);
}
function paintReticle(now) {
  const el = $('reticle');
  if (!el) return;
  // Touch has no hover cursor; the ring is a mouse/keyboard instrument.
  const show = !!run && reticleArmed && lastDevice !== 'touch' && !!pointerPos &&
    ['ready', 'playing'].includes(run.state.phase) && !dialog.open && !document.hidden;
  if (!show) { el.hidden = true; return; }
  el.hidden = false;
  const aim = input.aim;
  const view = reticleFor({
    pointer: pointerPos,
    power: aim?.power || 0,
    charging: !!aim?.power,
    cuts: run.state.edge,
    refuseAge: refuseTicks,
    tick: run.world.clock,
    motion: opts.motion,
  });
  if (!view) { el.hidden = true; return; }
  el.style.left = `${view.x}px`;
  el.style.top = `${view.y}px`;
  el.dataset.charging = String(view.charging);
  el.dataset.warn = String(view.warn);
  el.dataset.refused = String(view.refused);
  const ring = el.querySelector('.reticle-ring');
  if (ring) ring.setAttribute('r', view.r.toFixed(1));
  const ticks = el.querySelector('.reticle-tick');
  if (ticks) ticks.setAttribute('transform', `rotate(${(view.spin * 57.2958).toFixed(1)} 22 22)`);
  const dot = el.querySelector('.reticle-dot');
  if (dot) dot.setAttribute('r', view.dot.toFixed(1));
  // Hand the same numbers to the canvas painter so the HTML ring and the
  // canvas effects can never disagree about where the aim is. The canvas
  // reticle is deliberately not drawn twice: the DOM ring IS the reticle.
  return view;
}
function updateHUD() {
  if (!run) return;
  const s = run.state;
  $('rack-skip').hidden=!learningGround;
  setText('score', score(s.score));
  hud.dataset.place = s.opening ? 'room' : 'field';
  $('chain').hidden = !!s.opening || s.chain < 2;
  setText('chain-text', `${s.chain} HIT CHAIN`);
  setText('multiplier', `×${Math.min(8, s.chain) * (s.drive > 0 ? 2 : 1)}`);
  // ── FORM READOUT ────────────────────────────────────────────────────────
  //
  // The live half of the mastery read. It names what the run is BECOMING, and
  // it is allowed to change under the player's feet: start weaving, switch to
  // banking, and the word changes. That instability is the design, not a bug --
  // the run's identity is contested until it is over.
  //
  // Recomputed only when one of the four inputs can have changed. This runs on
  // every HUD update, and the four counters only move on a kill; there is no
  // reason to re-derive a division four ways several times a second.
  {
    const sig = `${s.kills}|${s.throughcuts}|${s.banks || 0}|${s.shots}|${s.elapsed | 0}|${s.hp}`;
    if (sig !== lastFormSig) {
      lastFormSig = sig;
      // `s.elapsed` is TICKS. Passed under the explicit name so the unit can
      // never be mistaken for milliseconds again -- that mistake read every run
      // as 1.8 seconds long and named all twenty test seeds GHOST.
      liveForm = readForm({
        kills: s.kills,
        throughcuts: s.throughcuts,
        banks: s.banks || 0,
        dashes: s.shots,
        elapsedTicks: s.elapsed,
        hp: s.hp,
      });
      const label = formLabel(liveForm, { live: true });
      const readout = $('form-read');
      // Hidden in the opening (it is a lesson, not a run), when the run is over
      // (the debrief stamps it properly), and while nothing has formed yet.
      const show = !s.opening && s.phase === 'playing' && !!label;
      readout.hidden = !show;
      if (show) {
        setText('form-word', label);
        readout.dataset.form = liveForm.key;
        const pips = $('form-pips').children;
        for (let i = 0; i < pips.length; i++)
          pips[i].classList.toggle('on', i < liveForm.grade);
      }
    }
  }
  // ── THE METERS ──────────────────────────────────────────────────────────
  //
  // Hull, Edge and Focus all come from one readout so they cannot disagree
  // about what is empty or how much is owed. See `meterReadout` in motion.js.
  const meters = meterReadout(s);
  const status = s.arcade ? null : combatStatus(s);
  $('combat-status').hidden = !status;
  if(status){setText('combat-status-title',status.title);setText('combat-status-detail',status.detail);}
  // ── CHUNK 1: THE HULL, UNDER THE SCORE ────────────────────────────────
  // One 24px block per point, under the only big number on the screen. The
  // block that breaks cracks once (`.broke`), so losing health has a moment
  // instead of a silent style change.
  {
    const seg = healthSegments(meters.hp, s.hpMax || 3, lastHpOnly);
    const bar = $('health-bar');
    if (bar && bar.children.length !== seg.max)
      bar.replaceChildren(...Array.from({ length: seg.max }, () => document.createElement('i')));
    if (bar) {
      Array.from(bar.children).forEach((n, i) => n.classList.toggle('empty', i >= seg.now));
      if (seg.brokeAt >= 0) {
        const block = bar.children[seg.brokeAt];
        if (block) { block.classList.remove('broke'); void block.offsetWidth; block.classList.add('broke'); }
      }
      bar.setAttribute('aria-label', `Health: ${seg.now} of ${seg.max} remaining. The run ends at zero health.`);
    }
    setText('health-value', `${seg.now}/${seg.max}`);
    const block = $('hull-block');
    block?.toggleAttribute('data-critical', seg.critical);
    game.dataset.critical = String(seg.critical && !s.opening);
    lastHpOnly = seg.now;
  }
  // The corner line is now a four-word footnote under a bar that already
  // cracked; it never repeats the word HEALTH (the bar IS health).
  // CHUNK 1: the four-word starter hint retires on the first kill, not on a
  // timer, and never during practice (the practice ground has its own lesson).
  {
    const hint = $('start-hint');
    if (hint) {
      const show = hintVisible(s.kills, s.elapsed) && s.phase === 'playing' && !s.opening && !learningGround;
      hint.hidden = !show;
      hint.classList.toggle('on', show);
    }
    // CHUNK 2: the colour law, taught on the same ticker lane until the player
    // has cut three things. Never during practice (the practice ground teaches
    // its own lesson), never over a live fight.
    const law = $('law-hint');
    if (law) {
      const show = lawHintVisible(s.kills, s.elapsed) && s.phase === 'playing' && !s.opening && !learningGround;
      law.hidden = !show;
      law.classList.toggle('on', show);
    }
  }
  $('last-damage').hidden = !s.lastDamage || !!s.opening;
  if(s.lastDamage) setText('last-damage-cause', damageBearing(`${dmgLabel(s.lastDamage.cause)} HIT`, hitAt >= 0 ? hitBearing : ''));
  // EDGE. The pip count and the recharge timer both matter: three pips tell
  // you whether you can cut, the timer tells you whether to bother lining one
  // up. Without the second, an empty meter is indistinguishable from a broken
  // one and the only feedback is the slash not happening.
  const edgeEl = $('edge');
  if (edgeEl.children.length !== meters.edgeMax)
    edgeEl.replaceChildren(...Array.from({ length: meters.edgeMax }, () => document.createElement('i')));
  Array.from(edgeEl.children).forEach((n, i) => {
    if (n.tagName !== 'I') return;
    n.classList.toggle('empty', i >= meters.edge);
  });
  edgeEl.setAttribute('aria-label', `${meters.edge} of ${meters.edgeMax} cuts remaining`);
  edgeEl.style.setProperty('--regen', meters.regen.toFixed(3));
  const edgeMeter = $('edge-meter');
  edgeMeter.toggleAttribute('data-low', meters.edgeEmpty);
  edgeMeter.toggleAttribute('data-regen', meters.regenDue);
  // FOCUS. Draining is a state the player needs to see BEFORE it runs out --
  // if the only signal is the slow-motion stopping, the resource has already
  // been spent.
  $('focus-fill').style.transform = `scaleX(${meters.focus.toFixed(3)})`;
  const focusEl = $('focus');
  focusEl.setAttribute('aria-label', `Focus ${meters.focusPct} percent`);
  const focusMeter = $('focus-meter');
  focusMeter.toggleAttribute('data-empty', meters.focusEmpty);
  focusMeter.toggleAttribute('data-live', meters.focusLive);
  const ventCooling=s.equipment?.body==='notched'&&s.focusRecoveryActive&&!s.held&&s.focus<1&&s.phase==='playing';
  focusMeter.toggleAttribute('data-cooling',ventCooling);
  focusMeter.querySelector('small').textContent=ventCooling?'Vent cooling':'Focus';
  const abilityText=s.phase==='playing'?reactiveShellReadout(s.shellAbility):'';
  $('shell-ability').hidden=!abilityText;if(abilityText)setText('shell-ability',abilityText);
  const tailText=s.phase==='playing'?tailToolkitReadout(s.tailAbility):'';
  $('tail-ability').hidden=!tailText;if(tailText)setText('tail-ability',tailText);
  const springReady=s.equipment?.body==='segmented'&&s.shellSpring&&s.phase==='playing';
  $('shell-reserve').hidden=!springReady;
  if(springReady)setText('shell-reserve',`SPRING +${s.shellSpring.amount.toFixed(1)} / NEXT CUT`);
  // Reactive HUD. Each of these is a one-frame attribute flip that a CSS
  // animation hooks, so the feedback costs no timers and cannot queue up
  // behind itself if the player is hit twice inside one animation.
  // `lastHp`/`lastScore`/`lastChain` live outside this function so a paused or
  // hidden tab resuming does not fire a false "you were hit".
  // CHUNK 1: the shake moved to the per-segment crack above (`#health-bar i`
  // `.broke`), which is a sharper read than a whole row wobbling: the block
  // that actually broke is the one that moves. The one-frame `data-hit` flip
  // stays as a hook for anything that wants the moment without the motion.
  if (lastHp !== null && s.hp < lastHp) {
    const row = $('hull-block');
    if (row) {
      row.removeAttribute('data-hit');
      void row.offsetWidth;
      row.setAttribute('data-hit', '');
      clearTimeout(hitTimer);
      hitTimer = setTimeout(() => row.removeAttribute('data-hit'), 420);
    }
  }
  if (lastScore !== null && s.score > lastScore) {
    const scoreEl = $('score');
    scoreEl.removeAttribute('data-kick');
    void scoreEl.offsetWidth;
    scoreEl.setAttribute('data-kick', '');
    clearTimeout(kickTimer);
    kickTimer = setTimeout(() => scoreEl.removeAttribute('data-kick'), 220);
  }
  if (lastChain !== null && s.chain > lastChain && s.chain >= 2) {
    const chainEl = $('chain');
    chainEl.removeAttribute('data-flare');
    void chainEl.offsetWidth;
    chainEl.setAttribute('data-flare', '');
    clearTimeout(flareTimer);
    flareTimer = setTimeout(() => chainEl.removeAttribute('data-flare'), 240);
  }
  lastHp = s.hp;
  lastHpOnly = meters.hp;
  lastScore = s.score;
  lastChain = s.chain;
  // CHUNK 6A: the SECTOR/WAVE readout is a 1.4s chip on transition, then
  // gone — the persistent readouts were §4 text. The #district wall of
  // adjectives is deleted outright.
  {
    // THE CADENCE: the chip names the level inside its scene, because "WAVE 13"
    // told the player nothing about where in the world they were.
    const lvl = s.wave?.level;
    const sectorKey = lvl
      ? `${lvl.scene.toUpperCase()} ${two(lvl.local)}/12`
      : s.wave ? `LEVEL ${two(s.wave.number)}` : s.arcade ? `SECTOR ${two(s.arcade.sector)}` : s.opening ? 'CUTTING ROOM' : `SECTOR ${two(s.band)}`;
    if (sectorKey !== lastSectorKey) {
      lastSectorKey = sectorKey;
      setText('sector', s.wave?.brief?.name ? `${sectorKey} / ${s.wave.brief.name}` : sectorKey);
      const chip = $('sector');
      if (chip) {
        chip.hidden = false; void chip.offsetWidth; chip.classList.add('on'); sectorChipUntil = wallNow() + 1400;
      }
    }
    if (sectorChipUntil && wallNow() >= sectorChipUntil) {
      const chip = $('sector');
      if (chip) { chip.classList.remove('on'); chip.hidden = true; }
      sectorChipUntil = 0;
    }
  }
  // Speedometer: the cube's own velocity, not the world's tempo, so the
  // number is about the player's flying rather than the game's difficulty.
  // The ceiling only lifts while hyper is live. Passing HYPER.speed always
  // would make ordinary top-speed flight read as DRIFT and strip its stretch --
  // the effect must know the difference between "fast" and "off the scale".
  // ── THE NUMBER IS DISPLACEMENT, NOT VELOCITY ───────────────────────────
  //
  // Reading `velocity` here is what let a cube parked on the floor display
  // 70 CRUISE while its minimap dot sat still: the rail solver resolves every
  // tick, and the velocity it leaves behind at the END of that is not the same
  // as motion the player can see. `moved` is displacement over the tick, so a
  // body that did not move reads 0 no matter what the solver did.
  const vel = run.world.player.velocity,
    hyperCeiling = s.hyper ? HYPER.speed : MAX_SPEED,
    // The 0.2s mean, not this tick's sample: a hitstop skips physics and would
    // read 0 mid-impact, and floor jitter would read as flight. See run.js.
    seen = s.movedAvg ?? s.moved ?? Math.hypot(vel.x, vel.y),
    readout = speedReadout(seen, MAX_SPEED, hyperCeiling, s.hyper),
    dial = $('speedo');
  dial.classList.toggle('wave-replaced',!!s.wave);
  // Yield the secondary dial to live actors, rather than hiding actors behind
  // a fixed HUD mask. Use actual DOM bounds so responsive layouts stay aligned.
  const view=renderer.questView(), bounds=dial.getBoundingClientRect(), arenaBounds=canvas.getBoundingClientRect();
  const dialRect={x:bounds.left-arenaBounds.left,y:bounds.top-arenaBounds.top,w:bounds.width,h:bounds.height};
  const covered=bounds.width>0 && (overlapsHUD(view,dialRect,run.world.player.position,24) ||
    [...run.combat.enemies.values()].some(e=>overlapsHUD(view,dialRect,e,e.r||30)));
  dial.classList.toggle('actor-overlap',covered);
  dial.dataset.band = readout.band;
  const momentumCount = s.momentum?.count ?? 0;
  dial.setAttribute('aria-label', `Speed ${readout.kmh}, ${readout.band.toLowerCase()}${momentumCount ? `, momentum ${momentumCount} of 3` : ''}`);
  setText('speedo-value', readout.kmh);
  setText('speedo-band', readout.band);
  // The dial has two encodings of the same number on purpose: an arc (a
  // length) and a needle (an angle). The needle is what a player actually
  // reads mid-flight, because angle is legible at a glance while length is
  // not. Both are mirrored from the same 0..100 so they cannot disagree.
  // `kmh` is allowed past 100 so the NUMBER says "off the scale", but the arc
  // and the needle are physical dials and must stop at their own end -- without
  // this clamp a 667 km/h hyper shot drove strokeDashoffset to -567 and spun the
  // needle twenty full turns.
  // Both encodings come from ONE function, so the arc and the needle cannot
  // drift apart -- and so a test can assert the relationship without a browser.
  const geo = dialGeometry(readout);
  dial.querySelector('.speedo-fill').style.strokeDashoffset = 100 - geo.arcPct;
  // The needle is NOT capped at the end of the scale. The arc stops at the top
  // (a bar that leaves its track is a drawing error); the pointer keeps going
  // for the top 15%, which is the only honest way to draw "past the end". The
  // published geometry caps it at 1.15 for exactly that reason.
  const needle = dial.querySelector('.speedo-needle');
  if (needle) needle.style.transform = `rotate(${geo.needleDeg}deg)`;
  dial.querySelector('.speedo-hub')?.classList.toggle('over', geo.over);
  // HYPER names itself on the tier rail. It is the one tier that is an event
  // rather than a reading, and the extra word is the only place the HUD says
  // so in the dial's own colour.
  const tierName = $('tier-name');
  if (tierName) {
    tierName.hidden = readout.band !== 'HYPER';
    tierName.textContent = 'PAST MAX';
  }
  // Speed tier pips. `readout.band` is already the tier name, so the pips and
  // the word under the dial can never disagree -- one source, two encodings.
  // The index comes from the ARRAY POSITION, not from the tier object: TIERS
  // entries carry `at` and `tint` but only `tierOf` ever stamps an `index` on
  // them, so looking one up by label left `index` undefined -- and
  // `i <= undefined` is false for every i, which turned all five pips DARK at
  // full hyper. Exactly the wrong signal for the loudest state in the game.
  const tierIndex = Math.max(
      0,
      TIERS.findIndex((t) => t.label === readout.band),
    ),
    tier = TIERS[tierIndex],
    pips = $('tier-pips');
  if (pips) {
    pips.style.setProperty('--tier', tier.tint);
    for (let i = 0; i < pips.children.length; i++) {
      pips.children[i].classList.toggle('on', i <= tierIndex);
      pips.children[i].classList.toggle('now', i === tierIndex);
    }
  }
  // The MOMENTUM ledger, three diamonds under the dial's tier pips. Cyan on
  // the tier rail would read as a sixth tier; acid-on-dark cannot be mistaken
  // for one. Not announced separately — the dial's aria-label carries it.
  const momentumPips = dial ? dial.querySelector('.momentum-pips') : null;
  if (momentumPips) {
    for (let i = 0; i < momentumPips.children.length; i++) {
      momentumPips.children[i].classList.toggle('on', i < momentumCount);
    }
  }
  $('drive').hidden = !!s.arcade || !!s.opening || s.drive <= 0;
  // Overdrive's fill is a ::after driven by `--v`, so the bar and every other
  // continuous meter share one transform. Clamped: OVERDRIVE.ticks is the
  // bank it is filled from, and a stale larger value would draw past the end
  // of its own track. (CHUNK 3: this divisor used to be the literal 175 in two
  // files; the constant is now the only one.)
  $('drive').style.setProperty('--v', Math.min(1, Math.max(0, s.drive / OVERDRIVE.ticks)).toFixed(3));
  // The chain bar is a share of the window THIS chain was given, not of a
  // constant: the window shrinks as the chain grows (run.js: chainWindow), so
  // a fixed divisor drew a full bar when only a third of the window remained.
  $('chain').style.setProperty(
    '--v',
    (s.chainMax ? Math.min(1, Math.max(0, s.chainTime / s.chainMax)) : 0).toFixed(3),
  );
  // Nonvisual equivalents only. The proof strip itself never draws words.
  const desc={tap:'Aim at a pennant and release, or press Space to cut through the rack.',pull:opts.aimMode==='pull'?'Pull away and release to launch.':'Aim toward the target and release to launch.',shell:'One plate over another. Cut the shell.',crack:'The first plate broke. Strike again.',rewind:'Returning to the launch point.',retry:'Try the marked shape again. Two tries left before this rack is conceded.',stock:'Wait for one cut to refill.',lane:'The triangle charges along its marked lane. Cut it or cross its path.',focus:'Hold a target in flight, or hold Shift to focus. Choose a new line and slash.',rise:'The marked floor is rising. Slash up.',net:'One net caught you. Your cuts are full. Launch up.'};
  setText('scene-alt',desc[canvas.dataset.scene]||'');
}
function restoreField({resume = true} = {}) {
  const fromPause = page === 'pause' && !!run;
  resumeGrace.cancel();
  pendingResumeShot = null;
  $('resume-cue').hidden = true;
  if (resume && fromPause && ['ready','playing'].includes(run.state.phase)) {
    resumeGrace.start(wallNow());
    $('resume-cue').hidden = false;
    say('Get ready. Resuming.');
  }
  page = null;
  if (dialog.open) dialog.close();
  clock.reset();
  dirty = true;
  if (run) {
    game.dataset.screen = 'run';
    canvas.focus({ preventScroll: true });
  }
  portal();
}
// `state.scene` is only written when a scene BREAKS, so at run start it is
// undefined. Derive the scene from the level number instead of defaulting to
// twilight, which would paint the wrong backdrop for the first twelve levels.
// Module scope: both start() and the music beat in safeStep() need it.
function sceneOf(state) { return state.scene || sceneIdAt(state.wave?.number || 1); }
function start({learningGround:learn=false,startSector=1}={}) {
  if(customize?.isOpen||controlPractice?.isOpen||teaching?.isOpen) return;
  delete game.dataset.frameFault;
  // CHUNK 7: a new run starts with a clean diagnostic slate, and says so.
  // Old failures belong to the old run; getting back to a quiet frame loop is
  // how a player confirms a crash is behind them.
  if (frameFailures) console.info('[SPLATR] frame errors from the previous run: ' + frameFailures);
  frameFailures = 0;
  frameErrors.clear();
  input.reset();
  poki.setPlaying(false);
  if(tutorial)tutorial.dispose();else run?.dispose();tutorial=null;
  seed = freshSeed(seed);
  const wasLearning=learningGround;learningGround=learn;lastTutorialHint=null;lastRiftObjective='';lastTutorialWhy='';$('tutorial-objective').hidden=true;game.dataset.learning=String(learn);game.dataset.tutorialReveal=String(wasLearning&&!learn);storage.set('started',1);if(learn)storage.set('tutorialStarted',1);
  renderer.reset(seed, false);
  $('dev-refill').textContent='Refill health / Edge / focus';
  combatTrace = devMode ? createCombatTrace(4096) : null;
  if(learn){tutorial=createVisualTutorial(seed,(type,data)=>renderer.event(type,type==='cut'?{...data,points:0}:data,opts.motion));run=tutorial.run;}
  // CHUNK 4: the 40-card catalogue used to be unreachable here, because
  // `catalogRewards` gates the REST CHOOSER and the chooser is removed from
  // continuous play (by the earlier decision recorded in waves.js — flipping it
  // parks the run in `phase:'choose'` with no picker). `postRewards` is the
  // separate path: one auto-picked card per clear, no UI, no stop. Both flags
  // exist because one means "ask the player" and the other means "give it to
  // them". See src/post.js.
  // THE LEVEL SELECT ENTRY POINT. `startSector` is the number the director's own
  // ladder would have reached, so a chosen room is entered through exactly the
  // same path a played run arrives by: same scene, same kit, same boss slot.
  else run = createRun(seed, event, {waveMode:true,continuous:true,catalogRewards:false,postRewards:true,viewport:renderer.questView(),equipment:customize?.snapshot(),combatTrace,fracturePct:fractureMirror,startSector});
  // QA/debug handle: ?debug in the URL or riot.debug=1 in localStorage exposes
  // the live run to automated playtests. Never set for an ordinary player.
  if (new URLSearchParams(location.search).has('debug') || storage.get('debug', '0') === '1') window.__riot = run;
  renderer.setFieldScale?.(0.9);
  // ── THE LENS FRAMES THE COURSE, NOT A ROOM ──────────────────────────────
  // A course is 4 080 px wide; the room lens shows ~830 px of it. The span is
  // published by the level builder from its own nodes, so the framing is a fact
  // about the level rather than a camera constant.
  renderer.setCourseSpan?.(run.state.geometry?.courseSpan || null);
  renderer.field(run.world.player.position);run.setView(renderer.questView());
  // The world/sky is the level's scene now; `equipment.world` no longer exists.
  game.dataset.world = sceneOf(run.state);
  shopWallet.begin(run);
  rewardUI.tick(run);
  // Display the actual gear-derived combat build, not a visual-only fusion.
  const combatBuild=run.state.sword;
  $('hybrid-title').textContent=combatBuild?.build ? combatBuild.buildTitle : '';
  $('hybrid-title').hidden=!combatBuild?.build;
  audio.unlock();
  audio.menu();
  lastBeat = -1;
  // CHUNK 2: the fracture rumble cadence belongs to this run.
  nextFractureRumble = 0;
  fractureHeartbeatArmed = false;
  setFractureUI(fractureMirror);
  // A fresh run must not react to the previous run's hull, score or chain --
  // and must not inherit the previous run's FORM, or the readout would open
  // already showing the last run's identity.
  lastHp = lastScore = lastChain = lastHpOnly = null;
  lastSectorKey = null;
  sectorChipUntil = 0;
  lastFormSig = '';
  liveForm = null;
  $('form-read').hidden = true;
  clearTimeout(hitTimer);
  clearTimeout(kickTimer);
  clearTimeout(flareTimer);
  noticeTicks = receiptTicks = 0;
  $('imprint').hidden = true;
  $('callout').hidden = true;
  $('last-damage').hidden = true;
  $('title-screen').hidden = true;
  hud.hidden = false;
  restoreField({resume:false});
  nextHUD = 0;
  renderer.draw(run, 1, null, opts.motion,lastDevice);
  updateHUD();
  say(learn?'Practice: slice the targets, bank the wall, dodge and cut, then break the Crown.':'New run.');
}
function home() {
  renderer.setFieldScale?.(1);
  input.reset();
  if(tutorial)tutorial.dispose();else run?.dispose();
  run = null;tutorial=null;
  combatTrace = null;
  learningGround=false;game.dataset.learning='false';
  restoreField();
  hud.hidden = true;
  $('rack-skip').hidden=true;$('tutorial-objective').hidden=true;
  $('title-screen').hidden = false;
  game.dataset.screen = 'title';
  $('reticle').hidden = true;
  $('start-hint').hidden = true;
  $('damage-rim').classList.remove('on');
  game.removeAttribute('data-critical');
  setText('title-best', score(best));
  // CHUNK 2: returning to the menu repaints the persistent meter too.
  setFractureUI(fractureMirror);
  $('start-btn').focus({ preventScroll: true });
  dirty = true;
  portal();
}
// ── CHUNK 5: THE LEARNING GROUND ───────────────────────────────────────────
// The manual used to be a wall of eleven buttons labeled like eleven different
// lessons, all of which started the same 4-room course. The hub tells the
// truth: three doors, each with the game it actually opens behind it.
function manual(){
 const host=document.querySelector('.visual-manual');if(!host)return;
 if(host.querySelector('.training-hub'))return;
 createTrainingHub({
  host,
  startCourse:()=>start({learningGround:true}),
  openLessons:()=>teaching?.open(),
  openDrills:()=>controlPractice?.open(),
 });
}
function open(next) {
  resumeGrace.cancel();
  pendingResumeShot = null;
  $('resume-cue').hidden = true;
  input.cancel();
  clock.reset();
  poki.setPlaying(false);
  if (next === 'manual' || next === 'options') returnTo = run ? 'pause' : 'title';
  for (const p of ['pause', 'manual', 'options', 'result']) $(p + '-page').hidden = p !== next;
  page = next;
  game.dataset.screen = next;
  setText(
    'panel-heading',
    { pause: 'Paused', manual: 'Training arena', options: 'Options', result: 'Run ended' }[next],
  );
  if (next === 'manual') manual();
  if (next === 'options') syncSettings();
  if (next === 'pause') {
    const end = $('end-btn'); end.dataset.confirm = 'false'; end.textContent = 'End run'; prependIcon(end,'back');
    const list = $('pause-build-list'); list.replaceChildren();
    const equipment = run.state.equipment || {};
    for (const slot of ['head','body','core','tail','slash','pointer','radar','trajectory']) {
      const item = ITEMS.find(x => x.slot === slot && x.id === equipment[slot]);
      if (!item || (slot !== 'core' && item.id === DEFAULT_EQUIPMENT[slot])) continue;
      const li = document.createElement('li'), title = document.createElement('strong'), effect = document.createElement('span');
      title.textContent = item.name; effect.textContent = shopAbility(item.id).effect;
      li.append(title,effect); list.append(li);
    }
    if (run.state.sword?.build) {
      const li = document.createElement('li'), title = document.createElement('strong'), effect = document.createElement('span');
      title.textContent = run.state.sword.name; effect.textContent = `${run.state.sword.strength} ${run.state.sword.cost}`;
      li.append(title,effect); list.append(li);
    }
    // CHUNK 7: the pause is honest about who asked for it.
    const why = $('pause-why');
    if (why) {
      const automatic = pauseCause !== 'paused';
      const cause = String(pauseCause).toUpperCase();
      // A dropped tab is nobody's mistake: say what happened, in the words a
      // player needs to get back in.
      if (!automatic) why.textContent = 'PAUSED';
      else if (pauseCause === 'tab hidden') why.textContent = 'PAUSED — THE TAB LOST FOCUS';
      else if (pauseCause === 'window lost focus') why.textContent = 'PAUSED — THE WINDOW LOST FOCUS';
      else why.textContent = `PAUSED — ${cause}`;
      why.dataset.auto = String(automatic);
      /* §3.2 of the chunk-7 plan: A DELIBERATE PAUSE IS A BEAT, AN INTERRUPTION
         IS A DISMISSAL. When the game took the run away from the player, the
         screen offers the two things that answer "what happened": get back in,
         or end it. Everything else — the field manual, options, contracts, the
         shop — is a decision for a pause the player CHOSE. It is also a real
         exploit fix: alt-tabbing into the pause screen used to be a free
         shopping trip in the middle of a wave. */
      const panel = $('pause-page');
      if (panel) panel.dataset.intrusion = String(automatic);
      for (const id of ['pause-manual', 'pause-options', 'pause-practice', 'pause-shop']) {
        const node = $(id);
        if (node) node.hidden = automatic;
      }
      // The screen is not "auto-pausing at random": it says what took you out
      // and what puts you back in.
      const back = $('pause-back');
      if (back) back.hidden = !automatic;
      // The fault line only exists when there is a fault to report.
      const fault = $('pause-fault');
      if (fault) fault.hidden = game.dataset.frameFault !== 'true';
      // §3.4: the fault line is a receipt, not a shrug. The report button only
      // exists when there is a report worth copying.
      const copy = $('dev-fault');
      if (copy) copy.hidden = !(frameFailures > 0);

    }
    $('skip-room').hidden = !run.state.opening || !!run.state.opening.finishing;
    setText(
      'pause-info',
      `${score(run.state.score)} points  /  ${run.state.wave?`Wave ${two(run.state.wave.number)} / ${run.state.wave.cleared} cleared`:run.state.opening ? 'Cutting room' : `Sector ${two(run.state.band)}`}`,
    );
  }
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  // §16 LC3: on the debrief the focus target is NEXT — or RETRY for a player
  // who has already bounced off this course more than twice. Focusing RETRY
  // unconditionally put the player in front of the button that REPEATS their
  // failure. `result-focus-target` is filled in by record().
  const resultTarget = next === 'result'
    ? ($('result-focus-target')?.dataset.target === 'retry' ? 'retry-btn' : 'next-course')
    : null;
  const n = $(
    next === 'pause'
      ? 'resume-btn'
      : next === 'result'
        ? resultTarget
        : next === 'manual'
          ? 'manual-back'
          : 'audio-opt',
  );
  n?.focus({ preventScroll: true });
  dirty = true;
}
function back() {
  if (page === 'pause') restoreField();
  else if (page === 'result') home();
  else if (returnTo === 'pause' && run) open('pause');
  else {
    const from = page;
    restoreField();
    game.dataset.screen = 'title';
    $(from === 'manual' ? 'manual-btn' : 'options-btn').focus({ preventScroll: true });
  }
}
dialog.addEventListener('cancel', (e) => {
  e.preventDefault();
  back();
});
document.querySelectorAll('.back').forEach((b) => (b.onclick = back));
$('start-btn').onclick = () => start();
/* Capture phase on the dialog: the guard runs BEFORE any button handler, so a
   press mid-animation never also activates the button under the finger. */
addEventListener('keydown', (e) => { debriefPressGuard(e); }, true);
addEventListener('pointerdown', (e) => { debriefPressGuard(e); }, true);
$('retry-btn').onclick = () => start({learningGround:false});
/* §16 LC2: NEXT goes to the course after this one — the same target the Atlas's
   CONTINUE button would pick, so the two can never disagree about "next". If
   the next course is sealed (a star gate), NEXT falls back to the Atlas, which
   explains the seal rather than dropping the player into a course they cannot
   play. */
/**
 * The course NEXT should go to.
 *
 * Deliberately the SAME function the Atlas's CONTINUE button uses, so the two
 * can never point at different courses. Returns null when the next course is
 * sealed, which sends NEXT to the Atlas to explain rather than to a wall.
 */
/**
 * The measured par for a sector, or null.
 *
 * Reads the same generated table the Atlas reads, so the number on the card and
 * the number on the course page cannot disagree.
 */
function parForSector(sector) {
  if (!(sector >= 1)) return null;
  try { return parOf(sector); } catch { return null; }
}
function continueTargetFromSave() {
  const t = continueTarget(progression.get());
  if (!t || !t.sector) return null;
  return t.sector;
}
$('next-course').onclick = () => {
  let sector = null;
  try { sector = continueTargetFromSave(); } catch {}
  if (sector) { start({learningGround:false, startSector:sector}); return; }
  atlas.open($('next-course'));
};
$('home-btn').onclick = home;
$('resume-btn').onclick = () => restoreField();
$('pause-restart').onclick = () => start({learningGround:false});
$('dev-refill').hidden = $('dev-trace').hidden = !devMode;
/* §3.4 of the chunk-7 plan: THE FAULT LINE BECOMES A REPORT.
   Chunk 7 made a repeating frame error visible; visible is not fixable. This
   copies the seed, the run state, the error table and the last few `[SPLATR]`
   console lines in one press — and it is shown whenever a frame error has
   happened, not only in dev mode, because the player who hit the bug is the
   person who can report it. */
const consoleRing = captureConsole(createConsoleRing(CONSOLE_LINES));
function copyFrameReport() {
  return frameReport({
    seed,
    page,
    run,
    failures: frameFailures,
    errors: [...frameErrors.entries()],
    consoleLines: consoleRing.lines(),
    url: location.href,
  });
}
$('dev-fault').onclick = async () => {
  const report = copyFrameReport();
  try {
    await navigator.clipboard.writeText(report);
    say('Frame-error report copied.');
  } catch {
    // A refused clipboard is a permission, not a failure: print it so it can
    // still be selected by hand.
    console.info(report);
    say('Report printed to the console.');
  }
};
$('dev-refill').onclick = () => { if (devMode && refillForTesting(run)) { updateHUD(); say('Health, Edge and focus refilled.'); $('dev-refill').textContent='Refilled health / Edge / focus'; } };
$('dev-trace').onclick = () => {
  if (!devMode || !combatTrace) return;
  const url = URL.createObjectURL(new Blob([combatTrace.json()], {type:'application/json'}));
  const a = document.createElement('a'); a.href=url; a.download='splatr-combat-trace.json'; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('skip-room').onclick = () => {
  if (run?.skipOpening()) {
    restoreField();
    updateHUD();
  }
};
$('pause-btn').onclick = () => {
  if (active() || (resumeGrace.active && !dialog.open)) { pauseCause = 'paused'; open('pause'); }
};
// ── THE ATLAS IS GONE ────────────────────────────────────────────────────
//
// ── THE LEVEL SELECT IS GONE, NOT REPURPOSED ─────────────────────────────
//
// There was a seventy-two-card picker here, and after the endless rewrite there
// was a button still labelled "Level select" that opened a sentence explaining
// there was nothing to select. A repurposed dead button is still the concept
// showing through; the button and its label are both removed from index.html.
// `bestLevel` remains as "deepest sector reached", which the HUD shows.
$('manual-btn').onclick = $('pause-manual').onclick = () => open('manual');
$('options-btn').onclick = $('pause-options').onclick = () => open('options');
$('end-btn').onclick = () => {
  if (!learningGround && (run?.state.wave?.number || 0) > 2 && $('end-btn').dataset.confirm !== 'true') {
    $('end-btn').dataset.confirm = 'true';
    $('end-btn').textContent = 'Confirm end run';
    say('Press Confirm end run to end this run.');
    return;
  }
  learningGround ? finishTutorial() : run?.retire();
};
window.addEventListener('keydown', (e) => {
  if(customize?.isOpen||controlPractice?.isOpen||teaching?.isOpen) return;
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const k = e.key.toLowerCase();
  if (k === 'm' && !e.repeat) {
    mute();
    return;
  }
  if (k === 'f' && !e.repeat) {
    e.preventDefault();
    void fullscreen();
    return;
  }
  if (!e.repeat && k === ' ' && ((!run && !page) || page === 'result')) { e.preventDefault(); start(); return; }
  if (page || !run) {
    if (page === 'manual' && ['arrowleft', 'arrowright'].includes(k)) {
      e.preventDefault();
      manual(k === 'arrowleft' ? -1 : 1);
      return;
    }
    if (['arrowup', 'arrowdown'].includes(k)) {
      e.preventDefault();
      const root = page ? $(page + '-page') : $('main-nav'),
        buttons = Array.from(root.querySelectorAll('button:not(:disabled):not([hidden])')),
        i = buttons.indexOf(document.activeElement);
      buttons[
        i === -1
          ? k === 'arrowdown'
            ? 0
            : buttons.length - 1
          : (i + (k === 'arrowdown' ? 1 : -1) + buttons.length) % buttons.length
      ]?.focus();
    } else if (
      !e.repeat &&
      ((k === 'enter' && document.activeElement.tagName !== 'BUTTON' && !page) ||
        (k === 'r' && page === 'result'))
    ) {
      e.preventDefault();
      start();
    } else if (k === 'p' && page === 'pause' && !e.repeat) restoreField();
    return;
  }
  if ((k === 'escape' || k === 'p') && (active() || resumeGrace.active) && !e.repeat && !learningGround) {
    e.preventDefault();
    pauseCause = 'paused';
    open('pause');
  }
});
/**
 * CHUNK 7: A PAUSE MUST SAY WHY IT HAPPENED.
 *
 * `blur` and `visibilitychange` can fire from things the player did not do — a
 * notification stealing focus, an OS dialog, a devtools focus grab, the pointer
 * heading for a second monitor. Each one yanked the player out of a run with no
 * explanation, which reads as the game pausing itself.
 *
 * The pause now carries its cause, and the pause screen prints it.
 */
function suspend(why = 'focus') {
  const eligible = run && !learningGround && ['playing', 'ready'].includes(run.state.phase) && !dialog.open;
  if (eligible) {
    pauseCause = why;
    open('pause');
  }
  input.cancel();
  clock.reset();
  portal();
}
/**
 * CHUNK 8 (§3.5 of the chunk-7 plan): A GLANCE IS NOT AN INTERRUPTION.
 *
 * `blur` fires for a click on a second monitor, a notification, a devtools
 * focus grab, a native fullscreen prompt — most of which the player comes
 * straight back from. Pausing instantly made every one of those cost a run's
 * rhythm, which is the "auto-pausing" complaint at its most annoying.
 *
 * So: wait a beat. If focus returns inside it, the player never sees a pause.
 * If it does not, the pause is real and still says why. The tab-hidden handler
 * is not debounced — a hidden tab is not ambiguous.
 */
const BLUR_GRACE_MS = 400;
let blurTimer = 0;
window.addEventListener('blur', () => {
  clearTimeout(blurTimer);
  blurTimer = setTimeout(() => suspend('window lost focus'), BLUR_GRACE_MS);
});
window.addEventListener('focus', () => {
  // Came back inside the grace window: no pause ever happened, so restore the
  // clock and repaint. If a pause DID happen, the menu is up and this is inert.
  if (blurTimer) {
    clearTimeout(blurTimer);
    blurTimer = 0;
    clock.reset();
    dirty = true;
    if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
  }
});
document.addEventListener('visibilitychange', () => {
  if(disposedGame)return;
  if (document.hidden) {
    clearTimeout(blurTimer);
    blurTimer = 0;
    audio.setSuspended('hidden',true);
    suspend('tab hidden');
    cancelAnimationFrame(raf);
    raf = 0;
  } else {
    // §3.3: the first frame after a hidden tab carries a huge `now` delta. The
    // clock caps its debt, but the RENDER path also reads `now` for animation
    // phases, so the clamp happens once here as well — otherwise the first
    // frame back can jump a whole animation cycle (the "cube teleported" bug).
    audio.setSuspended('hidden',false);
    clock.reset();
    dirty = true;
    lastFrameAt = 0;
    if (!raf) raf = requestAnimationFrame(frame);
  }
});
/**
 * CHUNK 7: THE FRAME LOOP COULD DIE, AND A DEAD LOOP LOOKS LIKE A FREEZE.
 *
 * The reschedule is the LAST line of this function and nothing in it was
 * guarded, so any exception anywhere inside — a HUD update, a render, an art
 * helper — killed the loop permanently: no more rAF, no more ticks, the canvas
 * frozen on its last painted frame. The game was still "running", the pause key
 * still worked, and Resuming repainted once (the `else if (redraw)` branch)
 * before dying again on the next frame. From the outside that is exactly
 * "the scene hangs, and it auto-pauses".
 *
 * A crash is not a legitimate way to lose a run, so:
 *   · the UI update moved INSIDE the guard (it used to run before `raf = 0`,
 *     so a throw there left `raf` non-zero and made the visibility handler's
 *     `if (!raf)` recovery skip forever);
 *   · the body is wrapped and the reschedule lives in `finally`, so one bad
 *     frame costs one frame instead of the run;
 *   · failures are REPORTED once each — a silent catch would turn the original
 *     bug into a mystery.
 */
let frameFailures = 0;
const frameErrors = new Map();
// Every guard sits on ONE lane: 2 failures of the same kind is noise, 45 a
// second is a broken build. Two reports per kind, then a banner, then silence.
function reportFrameError(where, error) {
  frameFailures++;
  const key = where + ' :: ' + (error?.message || error);
  const seen = frameErrors.get(key) || 0;
  frameErrors.set(key, seen + 1);
  if (seen === 0) console.error('[SPLATR] frame error in ' + where, error);
  else if (seen === 20) console.error('[SPLATR] frame error in ' + where + ' recurs (21 so far)');
  if (frameFailures === 45) {
    try { say('Frame errors are repeating — see console'); } catch {}
    game.dataset.frameFault = 'true';
  }
  if (typeof window !== 'undefined') window.__splatrFrameErrors = [...frameErrors.entries()];
}
function safe(fn, where) {
  try { return fn(); } catch (error) { reportFrameError(where, error); return undefined; }
}

/* §3.3 of the chunk-7 plan: CLAMP THE FIRST DELTA AFTER A RESUME.
   A backgrounded tab stops the loop (`document.hidden`), so the first frame
   back carries one enormous gap. The clock already caps its own debt, but every
   animation phase in this shell reads `now` directly, so a 40-second gap can
   jump a whole cycle in one frame — the "the cube teleported while I was in
   another window" artefact. One clamp here covers all of them. */
let lastFrameAt = 0;
const MAX_FRAME_GAP_MS = 64;
let lastDebriefAt = null;
function frame(realNow) {
  if(disposedGame)return;
  const now = lastFrameAt && realNow - lastFrameAt > MAX_FRAME_GAP_MS
    ? lastFrameAt + MAX_FRAME_GAP_MS
    : realNow;
  lastFrameAt = now;
  raf = 0;
  try {
    if (document.hidden) return;
    safe(() => waveUI?.update(), 'waveUI.update');
    // §16 LC1/LC6: the debrief advances on the SAME rAF that draws the game —
    // one clock, as the spec requires. `MAX_FRAME_GAP_MS` above already clamps
    // a returning tab; when the tab was hidden we SKIP rather than replay,
    // because replaying 1.7 s of animation the player never saw is worse than
    // landing on the finished card.
    if (debrief && !debrief.finished) {
      const dt = lastDebriefAt == null ? 0 : Math.max(0, Math.min(MAX_FRAME_GAP_MS, now - lastDebriefAt));
      lastDebriefAt = now;
      if (document.hidden) debrief.skipToEnd(); else applyDebrief(dt);
    }
    safeStep(now);
  } finally {
    // ALWAYS reschedule: a frame that throws must not end the animation.
    if (!document.hidden && !disposedGame) raf = requestAnimationFrame(frame);
  }
}
function safeStep(now) {
  const redraw = dirty || renderer.revision !== lastRevision;
  if (!run) {
    if (redraw || (!page && opts.motion)) renderer.title(opts.motion ? now * 0.023 : 0);
  } else if (!dialog.open && !controlPractice?.isOpen && !teaching?.isOpen) {
    const grace = resumeGrace.advance(wallNow());
    const cue = $('resume-cue');
    cue.hidden = grace.phase === 'none';
    if (!cue.hidden) {
      const view = renderer.questView(), p = run.world.player.position;
      cue.style.left = `${(p.x - view.x) * view.scale}px`;
      cue.style.top = `${(p.y - view.y) * view.scale}px`;
      cue.style.setProperty('--resume-progress', String(grace.progress));
      cue.dataset.phase = grace.phase;
    }
    const a = clock.frame(now, () => {
      if (dialog.open || waveUI?.open || run.state.wave?.phase==='choose') return;
      // A refused shot gets one more chance before the tick consumes the frame.
      // Retried here rather than on the input event because the reason the shot
      // was refused is almost always a GAME state (recovery, hitstop) that only
      // changes on a tick.
      if (pendingResumeShot) {
        const pending = pendingResumeShot;
        if (pending.run !== run || (pending.expires !== null && wallNow() > pending.expires)) pendingResumeShot = null;
        else {
          if (pending.expires === null) pending.expires = wallNow() + 120;
          if (run.dash(pending.vector)) pendingResumeShot = null;
        }
      }
      input.retry();
      input.tick();
      run.setAim(input.aim);
      run.tick(); // owns the panic ray, grace and every other tick rule
      if(learningGround&&tutorial){tutorial.tick(input.engaged);const objective=tutorialObjective(tutorial.visual,run.combat.enemies,lastDevice),label=$('tutorial-objective');label.hidden=!objective;const speech=objective?tutorialAnnouncement(tutorial.visual,objective,lastDevice):'',objectiveKey=objective+'|'+speech;if(objectiveKey!==lastRiftObjective){if(!objective)lastTutorialHint=null;lastRiftObjective=objectiveKey;setText('tutorial-objective-text',objective);const room=TUTORIAL_LINES[Math.min(Math.max(tutorial.visual.stage|0,0),3)];if(room&&label.dataset.room!==room.title){label.dataset.room=room.title;}if(speech)say(speech);}const whyNow=objective?tutorialWhy(tutorial.visual,run.combat.enemies):'';if(whyNow!==lastTutorialWhy){lastTutorialWhy=whyNow;const why=$('tutorial-objective-why');if(why)why.textContent=whyNow;}const hint=tutorial.visual.guide?.kind;if(!objective&&hint&&hint!==lastTutorialHint){lastTutorialHint=hint;say(tutorialHintSpeech[hint]);}if(tutorial.finished){queueMicrotask(()=>{if(learningGround&&tutorial?.finished)finishTutorial();});}}
      rewardUI.tick(run);
      audio.focus(run.state.phase === 'playing' && run.state.held && run.world.slow);
      audio.flush();
      // CHUNK 2: the ground keeps score. Tier 1 knocks every 8s of run time,
      // tier 2 every 4s, tier 3 every 2s — diegetic, tick-scheduled, inaudible
      // on the menu and silent at STABLE.
      {
        const tier = run.state.fracture?.tier | 0;
        if (tier > 0 && run.state.phase === 'playing' && !run.state.opening) {
          if (run.world.clock >= nextFractureRumble) {
            audio.tremor(tier);
            nextFractureRumble = run.world.clock + FRACTURE_TIERS[tier].rumble;
          }
        } else {
          nextFractureRumble = run.world.clock;
        }
      }
      // ── "SCREEN SHAKE: OFF" MUST MEAN OFF ────────────────────────────────
      //
      // `motion` is the flag that gates EVERY moving flourish in the renderer:
      // the speed field's streak lines, the hyper aura, the streak trail, the
      // impact rings, the whole lot. It was wired only to `opts.motion` -- the
      // separate Reduce Motion switch -- so turning Screen shake OFF zeroed the
      // camera's positional shake and left every line, flare and wobble running.
      // The report describes exactly that: "turning shake off still leaves
      // background lines flashing and the cube shaking on the floor."
      //
      // Both switches now feed it, because both mean the same thing to a player
      // with motion sensitivity: stop the movement.
      // ── CHUNK 1: THE THREE VIEW-TIME REACTIONS ────────────────────────
      // Ticks, not milliseconds: the game's own clock, so a paused tab can
      // never advance a shake or a hint.
      if (refuseTicks >= 0 && ++refuseTicks > 26) refuseTicks = -1;
      if (hitAt >= 0 && ++hitAt > HIT_RIM_TICKS) { hitAt = -1; hitSource = null; hitCause = null; hitBearing = ''; }
      paintReticle(now);
      renderer.tick(run, opts.motion && opts.shake !== 'off');
      if (receiptTicks && !--receiptTicks) $('imprint').hidden = true;
      if (noticeTicks && !--noticeTicks) $('callout').hidden = true;
      const beat = Math.floor(run.world.clock / 15);
      if (opts.music && !learningGround && !run.state.opening && run.state.phase === 'playing' && beat !== lastBeat) {
        audio.beat(beat, run.state.drive > 0, sceneOf(run.state));
        lastBeat = beat;
      }
    }, grace.scale);
    // The screen-space damage reaction is read by the painter on this frame,
    // so it is pushed immediately before the draw, never a frame late.
    const feedback = hitAt >= 0
      ? damageFeedback({ age: hitAt, player: run.world.player.position, source: hitSource, cause: hitCause })
      : null;
    $('damage-rim')?.classList.toggle('on', !!feedback?.live && opts.motion);
    // CHUNK 2: which bodies the blade in the player's hand would reach on THIS
    // frame. The geometry is the run's own published sweep when a blade is out,
    // so the green brackets cannot promise a cut the hit test would refuse.
    const slices = run.state.blade > 0 && !feedback?.live
      ? sliceStates({
          player: run.world.player.position,
          enemies: run.combat.enemies.values(),
          state: run.state,
          // `state.sweep` is refreshed by the run on every tick a blade is out,
          // with exactly the multipliers it swept with. The fallback only runs
          // on the first frame of a blade, before that tick has published.
          geometry: run.state.sweep || run.primaryGeometry(),
        })
      : [];
    renderer.setAimFeedback?.({ hit: feedback, slices });
    renderer.draw(run, a, input.aim, opts.motion,lastDevice);
    if (now >= nextHUD) {
      updateHUD();
      nextHUD = now + 65;
    }
  } else if (redraw) renderer.draw(run, 1, null, opts.motion,lastDevice);
  dirty = false;
  lastRevision = renderer.revision;
}
function finishTutorial(){storage.set('tutorialCompleted',1);start({learningGround:false});}
$('rack-skip').onclick=()=>{if(learningGround)finishTutorial();};
shopWallet = createShopWallet(storage, {unlimited:devMode});
// CHUNK 2: if this save still held retired scene passes, the wallet has already
// refunded them once. Say so, once — a silent refund looks like coins
// appearing from nowhere, and the player is owed the reason.
const sceneRefund = shopWallet.sceneRefund?.() ?? null;
if (sceneRefund) {
  const names = (sceneRefund.names ?? sceneRefund.ids).filter(Boolean);
  pop(`${sceneRefund.line} · +${sceneRefund.amount} CREDITS · ${names.join(', ')}`, 240, 3);
}
rewardUI = createRoundRewardUI({wallet:shopWallet});
customize = createCustomize({storage,unlimited:devMode,wallet:()=>shopWallet.wallet(),ownedParts:()=>shopWallet.ownedParts(),purchase:(id,cost)=>shopWallet.purchase(id,cost),aimMode:()=>opts.aimMode,resetInput:()=>input.reset(),motion:()=>opts.motion,snap:()=>audio.menu(),
 // "PLAY 2 RUNS" is an action, not a disabled button: the shop closes and the
 // run starts, which is the only way a player can actually earn the price.
 leave:()=>{const btn=document.getElementById('start-btn');if(btn&&!btn.disabled)btn.click();else btn?.focus();}});
controlPractice = createControlPracticeUI({resetInput:()=>input.reset(),aimMode:()=>opts.aimMode,motion:()=>opts.motion&&opts.shake!=='off',onOpen:()=>{input.reset();poki.setPlaying(false);},onClose:()=>{input.reset();}});
teaching = createTeachingUI({resetInput:()=>input.reset(),aimMode:()=>opts.aimMode,motion:()=>opts.motion&&opts.shake!=='off',onOpen:()=>{input.reset();poki.setPlaying(false);},onClose:()=>{input.reset();},openControl:()=>controlPractice?.open()});
$('manual-teaching').onclick=()=>{home();teaching.open();};
$('manual-drill').onclick=()=>{home();controlPractice.open();};
const customButton=document.createElement('button');customButton.id='customize-btn';customButton.className='choice quiet';customButton.textContent='Garage';customButton.onclick=()=>customize.open();$('main-nav').append(customButton);
// CHUNK 2: the scene gallery replaced the world purchase. Cosmetic only — it
// reads the player's furthest LEVEL and paints the six earned backdrops.
sceneGallery = createSceneGallery({
  furthestLevel: () => { try { return Math.max(1, Math.floor(Number(storage.get('bestLevel', 0)) || 1)); } catch { return 1; } },
  paint: (ctx, w, h, card) => drawWorldIdentity(ctx, w, h, { world: card.id, time: 0, motion: false, sector: 1 }),
  motion: () => opts.motion,
});
/* ── THE MENU'S "LEVELS" ENTRY IS GONE WITH THE LEVELS ────────────────────
   It was added so the 72-room atlas had an entry point that was not buried in
   the pause menu. There is no atlas and there are no levels, so the entry was
   left calling `openLevelSelect`, a function that no longer exists — which is a
   ReferenceError on the FIRST line of menu setup, i.e. the game did not start.
   The gallery of the six scenes is the Art book entry below, which is what the
   atlas actually was: art, not a level picker. */
/* ── "SCENES" DID NOT SAY WHAT IT WAS ─────────────────────────────────────
   The menu entry was one word next to GARAGE, and the word describes the
   BACKDROPS, not a game mode. A player reasonably asked "what is scenes in
   this menu". The entry now names the thing it opens. */
/* ── §15 THE ATLAS ───────────────────────────────────────────────────────
   The level select the game deleted, rebuilt on top of the progression record.
   It is a screen, not a modal: `data-open` swaps the layout, and the run hides
   it. `onPlay` launches the sector the card names, which `start()` already
   supports (`startSector`). */
/* ── §16 THE LEVEL-COMPLETE SEQUENCE ─────────────────────────────────────
   LC1 is a timeline of eight beats; LC6 forbids implementing it as a timer
   chain. `createSequence` is a pure function of elapsed ms, so the debrief
   plays out over 1.7 s, a hidden tab jumps to the end instead of replaying,
   and — critically — SAVE is beat zero, so the progress flush happens before
   a single pixel of animation. */
let debrief = null;
const atlas = createAtlas({
  progress: () => progression.get(),
  onPlay: (sector) => { atlas.close(); start({ startSector: sector }); },
  motion: () => opts.motion,
  onRoute: (hash) => { try { if (location.hash !== hash) history.replaceState(null, '', hash); } catch {} },
});
document.body.append(atlas.root);
const atlasButton=document.createElement('button');
atlasButton.id='atlas-btn';atlasButton.className='choice primary';atlasButton.textContent='Atlas';
atlasButton.title='All six acts, seventy-two courses, and every star you have earned.';
atlasButton.onclick=()=>{atlas.open(atlasButton);};
$('main-nav').insertBefore(atlasButton,$('main-nav').firstChild);
/* U7: the hash is the address of a screen. A deep link lands on the atlas with
   that course selected; anything unrecognised falls back to the atlas rather
   than to a blank page. */
function routeFromHash(){
  const h=String(location.hash||'');
  const m=/^#\/play\/(\d{1,2})-(\d{1,2})$/.exec(h);
  if(m){
    // A refresh on #/play/... must NOT start a run from a stale URL; U7 says it
    // redirects to the atlas with the course selected.
    atlas.open(atlasButton);
    atlas.syncFromHash();
    return;
  }
  if(/^#\/atlas/.test(h)){ atlas.open(atlasButton); return; }
  atlas.close();
}
addEventListener('hashchange',routeFromHash);
/* U1: page load goes to the Atlas, with one dominant CONTINUE, so load->playing
   is two inputs (CONTINUE, then PLAY/tap). A deep-linked returner skips it. */
if(!devMode&&!location.hash) { /* menu stays; the Atlas button is the first entry */ }
const scenesButton=document.createElement('button');scenesButton.id='scenes-btn';scenesButton.className='choice quiet';scenesButton.textContent='Art book';scenesButton.title='The six scenes the run passes through, and the art that carries them.';scenesButton.onclick=()=>{sceneGallery.open();};$('main-nav').append(scenesButton);
waveUI=createWaveUI({getRun:()=>run,resetInput:()=>input.reset(),motion:()=>opts.motion});
installIconSprite();
for(const [id,name]of Object.entries({'start-btn':'play','manual-btn':'guide','options-btn':'settings','customize-btn':'shop','resume-btn':'play','pause-restart':'retry','pause-practice':'practice','pause-manual':'guide','pause-options':'settings','retry-btn':'retry','home-btn':'back','end-btn':'back'}))prependIcon($(id),name);
renderer.onGraphicsContext(state=>{
  const lost=state==='lost';audio.setSuspended('graphics',lost);
  if(lost)suspend('graphics context lost');
  clock.reset();lastFrameAt=0;dirty=true;
});
function disposeGame(){
  if(disposedGame)return;disposedGame=true;cancelAnimationFrame(raf);raf=0;clearTimeout(blurTimer);
  for(const timer of [hitTimer,kickTimer,flareTimer,fractureGainTimer,fractureSurgeTimer])clearTimeout(timer);
  input.dispose();if(tutorial)tutorial.dispose();else run?.dispose();
  customize?.dispose();sceneGallery?.dispose();atlas?.dispose();controlPractice?.dispose();teaching?.dispose();waveUI?.dispose();rewardUI?.dispose();renderer.dispose();audio.dispose();
}
window.addEventListener('pagehide',e=>{audio.setSuspended('page',true);if(!e.persisted)disposeGame();});
window.addEventListener('pageshow',e=>{if(e.persisted){audio.setSuspended('page',false);clock.reset();lastFrameAt=0;dirty=true;}});
game.dataset.dev = String(devMode);
$('dev-badge').hidden = $('dev-panel-badge').hidden = !devMode;
syncSettings();
renderer.setShakeLevel(opts.shake);
setText('title-best', score(best));
// CHUNK 2: the menu always shows the persistent meter, even before the
// first run of the session.
setFractureUI(fractureMirror);
renderer.title(0);
globalThis.__splatrBootMark?.('Arena ready');
// Only reveal the menu once its artwork and action handlers are ready.
game.removeAttribute('inert');
$('boot').remove();
poki.loadingFinished();
if (!document.hidden && !disposedGame) raf = requestAnimationFrame(frame);

// Shareable free item preview: validates catalogue IDs, never equips or grants.
const requestedShopItem=new URLSearchParams(location.search).get('shopItem');
const requestedAssembly=new URLSearchParams(location.search).get('assembly')==='1';
const requestedCoreView=new URLSearchParams(location.search).get('coreView');
if(requestedCoreView&&ITEMS.some(item=>item.slot==='core'&&item.id===requestedCoreView))customize.open(requestedCoreView,{mechanism:true});
else if(requestedShopItem||requestedAssembly)customize.open(requestedShopItem,{assembly:requestedAssembly});
