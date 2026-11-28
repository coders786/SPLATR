/**
 * THE ENEMY KIT — every attack in the game, as a validated record.
 *
 * Part 5 of `docs/level-system-dimension-break-plan.md`. The problem it answers
 * was written down after playing the build: six of eight kinds attacked by
 * damaging a circle around themselves, every tell used the same dashed
 * treatment, nothing said when an enemy was safe to punish, and several bodies
 * could open the same wind-up on the same tick. The fight was a bag of verbs,
 * not a plan.
 *
 * So an attack is no longer code scattered through `slasher.js`. It is a frozen
 * record here, and `validateAttack` refuses to let one exist that breaks the
 * fairness constitution (Part 5.5). The timing roles are the whole point:
 *
 *   tell    ticks the attack is announced and the zone is already drawn
 *   lock    the last ticks of the tell, where the zone is FROZEN — the dodge
 *           window a player can actually read
 *   active  ticks the hit is live
 *   recover ticks the body is harmless afterwards: the punish window
 *
 * A hit can only land in `active`, and `active` can only start after `tell`,
 * so "it hit me before I saw it" stops being possible by construction rather
 * than by tuning.
 *
 * The universal timing law (F1): a damaging attack needs `tell >= 20` for a body
 * already on screen, `>= 36` for a body entering it, and `>= 48` for a
 * full-screen attack. `MIN_TELL` below is the strictest of those, applied to the
 * base record; full-screen attacks are held to `FULL_SCREEN_TELL` on top.
 */

/** Verb printed on the intent band. Eight characters is the band's budget. */
export const VERB_MAX = 8;
/** Damaging tells, by how much of the screen the source occupies when it opens. */
export const MIN_TELL = 20;
export const ENTERING_TELL = 36;
export const FULL_SCREEN_TELL = 48;
/** Damage is 1 per hit, ever (F6). Wardens stagger instead of hitting twice. */
export const MAX_DAMAGE = 1;
/** Longest a verb may be, so the band cannot overflow (px, at 1x). */
export const BAND_WIDTH = 44;

/**
 * The counterplay a record must name (F10), and the input that performs it.
 * A player has to be able to act on the answer within a dozen ticks.
 */
export const COUNTERPLAYS = Object.freeze({
  dodge: 'move out of the marked zone before active',
  cut: 'cut the body, the zone owner, or the projectile',
  parry: 'face the strike with the blade active',
  leave: 'leave the attack\'s lane entirely',
});

/**
 * The eight kept kinds plus the boss. Silhouettes, ids and `TYPES` entries stay
 * exactly as they were: this table describes what each one DOES, not how it
 * looks, so `test/enemy-redesign.test.js` and every art call site survive.
 */
const A = (id, owner, verb, timing, geometry, extra = {}) => Object.freeze({
  id,
  owner,
  verb,
  tell: timing.tell,
  lock: timing.lock,
  active: timing.active,
  recover: timing.recover,
  geometry,
  damage: extra.damage ?? 1,
  // A stance change is announced and drawn, but cannot hurt anyone: FEINT,
  // SHED, BRACE, REVERSE and REGARD all sit here.
  damaging: extra.damaging !== false,
  counter: extra.counter ?? ['dodge', 'cut'],
  interruptible: extra.interruptible ?? true,
  interruptAt: extra.interruptAt ?? 0.45,
  fullScreen: extra.fullScreen === true,
  entering: extra.entering === true,
  refs: Object.freeze(extra.refs ?? []),
});

const T = (tell, lock, active, recover) => ({ tell, lock, active, recover });

/**
 * ATTACKS. One frozen record per verb. `owner` is the kind that uses it; a kind
 * may own several, which is how a one-verb body becomes a two-verb one.
 */
export const ATTACKS = Object.freeze({
  // ── Fang: pressure / chase ────────────────────────────────────────────────
  rush: A('rush', 'fang', 'RUSH', T(66, 0, 24, 40), { kind: 'lane', reach: 420, half: 26 }),
  // A half-charge that gives up at 70% and re-aims. It cannot hurt: the whole
  // point is that it LOOKS like the real one, so it teaches the read.
  feint: A('feint', 'fang', 'FEINT', T(12, 0, 0, 18), { kind: 'lane', reach: 420, half: 26 }, {
    damaging: false, counter: ['dodge', 'cut'], refs: ['cancels at 70% of the charge'],
  }),

  // ── Pulse: area denial ────────────────────────────────────────────────────
  ring: A('ring', 'pulse', 'RING', T(76, 6, 87, 28), { kind: 'annulus', inner: 32, reach: 150 }),
  // Three rings on one cadence: the gaps are on two axes, so the answer is to
  // stand on a gap rather than to keep backing away.
  drum: A('drum', 'pulse', 'DRUM', T(88, 8, 66, 30), { kind: 'annulus', inner: 30, reach: 180, rings: 3 }, {
    refs: ['three rings at 0/22/44 ticks', 'gaps on two axes'],
  }),

  // ── Prism: lane control ───────────────────────────────────────────────────
  shot: A('shot', 'prism', 'SHOT', T(76, 0, 12, 26), { kind: 'beam', reach: 840, half: 9 }),
  refocus: A('refocus', 'prism', 'REFOCUS', T(20, 0, 0, 22), { kind: 'beam', reach: 840, half: 9 }, {
    damaging: false, counter: ['leave', 'cut'], refs: ['aim swaps +/-30 degrees after the tell'],
  }),

  // ── Fork: split / punish greed ────────────────────────────────────────────
  swipe: A('swipe', 'fork', 'SWIPE', T(78, 0, 14, 34), { kind: 'cross', reach: 210, half: 30 }),
  shed: A('shed', 'fork', 'SHED', T(30, 0, 0, 24), { kind: 'self', reach: 90 }, {
    damaging: false, counter: ['cut'], refs: ['one Fang instead of two if cut during lock'],
  }),

  // ── Bastion: wall / tempo ─────────────────────────────────────────────────
  slam: A('slam', 'bastion', 'SLAM', T(84, 8, 14, 36), { kind: 'wedge', reach: 136, half: 69 }, {
    counter: ['dodge', 'cut'], interruptAt: 0.45,
    refs: ['body dips 6 px', 'gate notches fill 3/3', 'low thud at 0.6 gain'],
  }),
  brace: A('brace', 'bastion', 'BRACE', T(30, 0, 0, 30), { kind: 'self', reach: 90 }, {
    damaging: false, counter: ['cut'], refs: ['absorbs one cut from the front'],
  }),

  // ── Rift: verticality ─────────────────────────────────────────────────────
  blink: A('blink', 'rift', 'BLINK', T(90, 0, 12, 40), { kind: 'circle', reach: 88 }, {
    counter: ['dodge', 'cut'], refs: ['strikes at a telegraphed point'],
  }),
  echo: A('echo', 'rift', 'ECHO', T(36, 0, 12, 36), { kind: 'circle', reach: 44 }, {
    counter: ['dodge'], refs: ['second strike at the previous point, half radius'],
  }),

  // ── Well: control ─────────────────────────────────────────────────────────
  crush: A('crush', 'well', 'CRUSH', T(90, 0, 16, 32), { kind: 'circle', reach: 112 }, {
    counter: ['leave', 'cut'], refs: ['pull then crush inside the rim'],
  }),
  reverse: A('reverse', 'well', 'REVERSE', T(20, 0, 20, 30), { kind: 'circle', reach: 234 }, {
    damaging: false, counter: ['dodge'], refs: ['outward shove instead of a pull'],
  }),

  // ── Crown: elite ──────────────────────────────────────────────────────────
  volley: A('volley', 'crown', 'VOLLEY', T(84, 0, 20, 44), { kind: 'needles', count: 10, reach: 230 }, {
    counter: ['cut', 'dodge'], refs: ['ten needles on one bearing'],
  }),
  regard: A('regard', 'crown', 'REGARD', T(40, 0, 0, 44), { kind: 'self', reach: 90 }, {
    damaging: false, counter: ['cut'], refs: ['one plate re-forms if not cut in 200 ticks'],
  }),

  // ── Lobber: forces movement (5.4) ─────────────────────────────────────────
  //
  // The roster had no "leave this spot" attack that was not a circle around a
  // body. ARC is a lobbed mortar: the disc lands where it lands, 48 ticks after
  // the throw, so the answer is to walk out of a place rather than away from a
  // creature.
  arc: A('arc', 'lobber', 'ARC', T(40, 0, 48, 34), { kind: 'circle', reach: 72 }, {
    counter: ['dodge', 'cut'], refs: ['lobbed mortar, ground disc 72 px', 'lands 48 ticks after the throw'],
  }),
  // SHELL is the retreat: cut a Lobber and it gives up 180 px. Harmless, and it
  // is the readable reward for pressing the thing that lobs at you.
  shell: A('shell', 'lobber', 'SHELL', T(26, 0, 0, 24), { kind: 'self', reach: 90 }, {
    damaging: false, counter: ['cut'], refs: ['retreats 180 px when cut'],
  }),

  // ── Snare: punishes passivity (5.4) ───────────────────────────────────────
  //
  // LINE is a positional loss, not a health one: the harpoon pulls the player
  // 160 px toward the snare and deals no damage on the pull. That is a cost a
  // hit can charge without starting a death spiral.
  line: A('line', 'snare', 'LINE', T(44, 0, 20, 30), { kind: 'beam', reach: 420, half: 12 }, {
    counter: ['dodge', 'cut'], refs: ['harpoon lane pulls 160 px, no damage on the pull'],
  }),
  reel: A('reel', 'snare', 'REEL', T(20, 0, 20, 26), { kind: 'beam', reach: 420, half: 12 }, {
    counter: ['cut'], refs: ['the retract can be cut, which frees the line'],
  }),

  // ── Mirror: punishes autopilot (5.4) ──────────────────────────────────────
  //
  // The only body that can hurt the player WITHOUT attacking. REFLECT is a
  // 30-tick front shield; a cut that lands inside it comes back as a 1-damage
  // ray. It is a stance, so it is exempt from the tell floor — but its arc is
  // drawn for the whole duration, which is what makes it fair.
  reflect: A('reflect', 'mirror', 'REFLECT', T(30, 0, 0, 24), { kind: 'self', reach: 90 }, {
    // It cannot hurt on its own: only a cut that arrives while it is up is
    // returned, and that is the player's own blade coming back.
    damaging: false, counter: ['leave'], refs: ['front shield returns a cut as a 1-damage ray'],
  }),
  turn: A('turn', 'mirror', 'TURN', T(24, 0, 0, 20), { kind: 'self', reach: 90 }, {
    damaging: false, counter: ['dodge'], refs: ['turns toward the last cut side in 24 ticks'],
  }),

  // ── Warden: the scene boss (5.4, 5.7) ─────────────────────────────────────
  //
  // Four verbs, one per quarter of its 16 hp. Level 12 needs a set piece that is
  // not a Landlord reskin, so each phase asks a different question: a wall of
  // lanes, a grid of safe tiles, a mirror fan, then an arena-wide ring with
  // three gaps. Every one is full-screen, so every one is held to the 48-tick
  // floor rather than the ordinary 20.
  gauntlet: A('gauntlet', 'warden', 'GAUNTLET', T(72, 8, 40, 40), { kind: 'lanes', count: 3, reach: 900 }, {
    fullScreen: true, counter: ['leave'], refs: ['a wall of three lanes with one gap'],
  }),
  lattice: A('lattice', 'warden', 'LATTICE', T(76, 10, 44, 40), { kind: 'grid', count: 9, reach: 900 }, {
    fullScreen: true, counter: ['dodge'], refs: ['grid of safe tiles; the lit ones are safe'],
  }),
  chorus: A('chorus', 'warden', 'CHORUS', T(70, 8, 36, 38), { kind: 'fan', count: 7, reach: 900 }, {
    fullScreen: true, counter: ['dodge', 'cut'], refs: ['a fan of mirrored rays'],
  }),
  // "FINAL CUT" is nine characters and the band's budget is eight — the
  // validator refused it. "LAST CUT" says the same thing in eight.
  finalcut: A('finalcut', 'warden', 'LAST CUT', T(80, 12, 46, 44), { kind: 'annulus', inner: 60, reach: 900, gaps: 3 }, {
    fullScreen: true, counter: ['dodge'], refs: ['arena-wide ring with three gaps'],
  }),

  // ── Monolith: the three-verb boss ─────────────────────────────────────────
  lash: A('lash', 'monolith', 'LASH', T(90, 0, 30, 54), { kind: 'circle', reach: 360 }, {
    fullScreen: true, counter: ['dodge', 'cut'],
  }),
  quake: A('quake', 'monolith', 'SLAM', T(80, 0, 30, 54), { kind: 'circle', reach: 270 }, {
    counter: ['dodge', 'cut'],
  }),
  lens: A('lens', 'monolith', 'LENS', T(90, 0, 45, 54), { kind: 'beam', reach: 540, half: 14 }, {
    fullScreen: true, counter: ['leave', 'cut'],
  }),
});

/**
 * THE BASE ROTATION — the attacks a kind has always had.
 *
 * This is what a body uses unless something turns the second verb on. The
 * second verbs are real, validated, and reachable (`FULL_ROTATION`), but they
 * change how a fight plays, and a fight plays in more places than a boss room:
 * the tutored first sector, the ability showcase and the staged wave tests all
 * assert the ORIGINAL cadence. Making the extra verbs opt-in keeps Chunk 4's
 * data honest without re-tuning every scene that reads the old one.
 */
export const ROTATION = Object.freeze({
  fang: Object.freeze(['rush']),
  pulse: Object.freeze(['ring']),
  prism: Object.freeze(['shot']),
  fork: Object.freeze(['swipe']),
  bastion: Object.freeze(['slam']),
  rift: Object.freeze(['blink']),
  well: Object.freeze(['crush']),
  crown: Object.freeze(['volley']),
  // The new roles have no "base" form to teach: they are introduced whole, so
  // their rotation is their full one.
  lobber: Object.freeze(['arc', 'shell']),
  snare: Object.freeze(['line', 'reel']),
  mirror: Object.freeze(['reflect', 'turn']),
  // The warden's four phases ARE the fight: one verb per quarter of its health,
  // in order, never repeating. A rotation rather than a random pick means the
  // player can learn the sequence across attempts.
  warden: Object.freeze(['gauntlet', 'lattice', 'chorus', 'finalcut']),
  monolith: Object.freeze(['lash', 'quake', 'lens']),
});

/**
 * THE FULL ROTATION, second verbs included.
 *
 * A scene opts in with `world.fullRotations`; the boss is always full, because
 * its three verbs are the point of the fight and never repeat. `nextAttack`
 * reads this table when asked to, and the base one otherwise.
 */
export const FULL_ROTATION = Object.freeze({
  fang: Object.freeze(['rush', 'feint']),
  pulse: Object.freeze(['ring', 'drum']),
  prism: Object.freeze(['shot', 'refocus']),
  fork: Object.freeze(['swipe', 'shed']),
  bastion: Object.freeze(['slam', 'brace']),
  rift: Object.freeze(['blink', 'echo']),
  well: Object.freeze(['crush', 'reverse']),
  crown: Object.freeze(['volley', 'regard']),
  lobber: Object.freeze(['arc', 'shell']),
  snare: Object.freeze(['line', 'reel']),
  mirror: Object.freeze(['reflect', 'turn']),
  warden: Object.freeze(['gauntlet', 'lattice', 'chorus', 'finalcut']),
  monolith: Object.freeze(['lash', 'quake', 'lens']),
});

/** Every attack that belongs to a kind, in rotation order. */
export function attacksFor(kind, full = false) {
  return ((full ? FULL_ROTATION : ROTATION)[kind] ?? []).map((id) => ATTACKS[id]);
}

/** Every verb a kind owns. Used by the art and the validator. */
export function verbsFor(kind, full = false) {
  return attacksFor(kind, full).map((a) => a.verb);
}

/**
 * The next verb for a kind, given the last one it used. The rotation is the
 * fix for "the 360-tick LASH loop reads as periodic noise": three verbs in a
 * fixed order that never repeats is a pattern a player can learn.
 */
export function nextAttack(kind, lastId = null, full = false) {
  const row = (full ? FULL_ROTATION : ROTATION)[kind];
  if (!row) return null;
  if (!lastId) return ATTACKS[row[0]];
  const at = row.indexOf(lastId);
  // A verb that is not in this row (a body mid-fight when the row changed)
  // starts the rotation again rather than returning undefined.
  if (at < 0) return ATTACKS[row[0]];
  return ATTACKS[row[(at + 1) % row.length]];
}

/** `tell + lock` — how long the player has from announcement to impact. */
export const warningOf = (attack) => attack.tell + attack.lock;
/** Total ticks an attack occupies the body. */
export const durationOf = (attack) => attack.tell + attack.lock + attack.active + attack.recover;

/**
 * THE FAIRNESS CONSTITUTION, as a predicate (Part 5.5, F1/F2/F6/F10).
 *
 * Returns a list of problems; empty means the record may exist. Anything that
 * would let a hit land before it was announced, deal more than one damage, or
 * leave the player with no named answer is rejected here rather than in review.
 */
export function validateAttack(attack) {
  const problems = [];
  const where = attack?.id ?? '(no id)';
  if (!attack || typeof attack !== 'object') return [`${where}: not a record`];
  const required = ['id', 'owner', 'verb', 'tell', 'lock', 'active', 'recover', 'geometry'];
  for (const key of required) {
    if (attack[key] == null) problems.push(`${where}: missing ${key}`);
  }
  if (problems.length) return problems;
  if (attack.verb.length > VERB_MAX) problems.push(`${where}: verb "${attack.verb}" is longer than ${VERB_MAX}`);
  for (const key of ['tell', 'lock', 'active', 'recover']) {
    if (!Number.isFinite(attack[key]) || attack[key] < 0) problems.push(`${where}: ${key} must be a non-negative number`);
  }
  // F1 — the timing law. A non-damaging stance change is exempt from the floor
  // but must still be drawn, which the renderer guarantees by drawing every
  // `tell` regardless of `damaging`.
  if (attack.damaging) {
    const floor = attack.fullScreen ? FULL_SCREEN_TELL : attack.entering ? ENTERING_TELL : MIN_TELL;
    if (attack.tell < floor) problems.push(`${where}: tell ${attack.tell} < ${floor} required`);
    if (attack.active < 1) problems.push(`${where}: a damaging attack needs at least one active tick`);
  }
  // F2 — a hit cannot precede its own announcement. With `tell` leading
  // `active` this holds by construction; the check exists so a future edit that
  // introoduces a pre-tell hit is caught here.
  if (attack.tell <= 0 && attack.damaging) problems.push(`${where}: damaging attack has no tell`);
  // F6 — one damage per hit.
  if (attack.damage > MAX_DAMAGE) problems.push(`${where}: damage ${attack.damage} exceeds ${MAX_DAMAGE}`);
  // F10 — the counterplay must be named and must be a real one.
  if (!Array.isArray(attack.counter) || !attack.counter.length) {
    problems.push(`${where}: no counterplay named`);
  } else {
    for (const c of attack.counter) {
      if (!COUNTERPLAYS[c]) problems.push(`${where}: unknown counterplay "${c}"`);
    }
  }
  if (attack.interruptible && !(attack.interruptAt > 0 && attack.interruptAt < 1)) {
    problems.push(`${where}: interruptAt must be a fraction of the tell`);
  }
  if (!attack.geometry.kind) problems.push(`${where}: geometry has no kind`);
  return problems;
}

/** Validate the whole table; used by the test suite and by `node --check` scripts. */
export function validateKit(attacks = ATTACKS) {
  const problems = [];
  for (const a of Object.values(attacks)) problems.push(...validateAttack(a));
  for (const table of [ROTATION, FULL_ROTATION]) {
    for (const [kind, row] of Object.entries(table)) {
      for (const id of row) {
        if (!attacks[id]) problems.push(`${kind}: rotation names unknown attack ${id}`);
        else if (attacks[id].owner !== kind) problems.push(`${kind}: ${id} is owned by ${attacks[id].owner}`);
      }
      if (new Set(row).size !== row.length) problems.push(`${kind}: rotation repeats a verb`);
    }
  }
  // The base rotation must be a prefix of the full one, or a body could change
  // its opening verb when a scene turns the extras on.
  for (const kind of Object.keys(ROTATION)) {
    const base = ROTATION[kind], full = FULL_ROTATION[kind] ?? [];
    for (const id of base) if (!full.includes(id)) problems.push(`${kind}: ${id} missing from the full rotation`);
  }
  return problems;
}

/**
 * THE INTENT BAND.
 *
 * Part 5.2: every body in `tell` or `lock` paints a 44 px band above itself with
 * the verb on it. This is the single piece of the redesign that makes a crowded
 * room legible — at 30 bodies the old per-kind dashed tells read as one texture,
 * so the player could see that SOMETHING was happening without being able to say
 * what. A word is read faster than a ring's radius is judged.
 *
 * Returns the band's geometry and the colour it should use, so the renderer and
 * a test can agree about it without either owning it.
 */
export function intentBand(enemy, { scale = 1 } = {}) {
  if (!enemy || !['tell', 'lock'].includes(enemy.mode)) return null;
  const attack = enemy.attackId ? ATTACKS[enemy.attackId] : nextAttack(enemy.kind, null);
  if (!attack) return null;
  const r = enemy.r || 32;
  return {
    text: attack.verb,
    x: enemy.x,
    // Above the body, in world px. 44 px is the band's height at 1x.
    y: (enemy.y ?? 0) - r - 26 / Math.max(0.1, scale),
    w: Math.max(BAND_WIDTH, attack.verb.length * 11),
    h: 22 / Math.max(0.1, scale),
    // Damaging verbs speak in the lethal voice; a stance change does not, which
    // is what tells the player "this one will not hurt you".
    lethal: attack.damaging,
    verb: attack.verb,
    attackId: attack.id,
  };
}

/**
 * Recovery is readable (Part 5.2). During `recover` a body is harmless, and the
 * game used to say nothing about it, so "punish the gap" was unlearnable.
 * Returns the fraction of the recovery still to run, 0..1, or null.
 */
export function recoveryTell(enemy) {
  if (!enemy || enemy.mode !== 'recover' || !(enemy.clock > 0)) return null;
  const attack = enemy.attackId ? ATTACKS[enemy.attackId] : null;
  const total = attack?.recover ?? enemy.span ?? 36;
  return Math.max(0, Math.min(1, enemy.clock / total));
}
