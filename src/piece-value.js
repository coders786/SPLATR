/**
 * THE VALUE CONTRACT — the rule that makes geometry readable.
 *
 * WHY THIS FILE EXISTS
 *
 * Measured from the shipped screenshots, every playable surface in SPLATR sat
 * between 1.00 and 1.19 : 1 contrast against the backdrop it stood in front of.
 * 1.00 is the same colour. That is not "subtle art direction"; it is a level you
 * cannot see. Twelve rooms of greybox geometry were painted in a palette that
 * made the geometry mathematically invisible, and every other level-design
 * problem followed from it: no silhouette, no focal point, no golden path,
 * because there was nothing to focus on.
 *
 * So the palette gets a CONTRACT instead of a mood board. Every scene declares
 * pieces at three values, and the gaps between them are checked:
 *
 *   SURFACE  the thing you stand on and the thing that can kill you
 *   STRATA   mid-distance structure — reads as depth, never competes
 *   GROUND   the floor mass and the far dark
 *
 * The numbers are WCAG relative-luminance ratios, which is a real perceptual
 * scale and, more importantly, a *checkable* one. A designer cannot argue with
 * a failing build.
 *
 * THE RULE OF THUMB THIS ENCODES: a silhouette needs ~3:1 to read as a shape at
 * a glance; 4.5:1 reads at once, at speed, in a thumbnail. SPLATR is a fast game
 * shown at 960 px in a jam judge's grid, so the surface target is 4.5.
 */

/** Relative luminance of a #rrggbb colour (WCAG 2.1 definition). */
export function luminance(hex) {
  const ch = [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16) / 255);
  const lin = ch.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

/** WCAG contrast ratio between two colours. 1 = identical, 21 = black/white. */
export function contrast(a, b) {
  const la = luminance(a), lb = luminance(b);
  const hi = Math.max(la, lb), lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The floor the contract has to clear.
 *
 * `surface` sits against the darkest thing in the frame; `strata` is measured
 * against both neighbours because it is what sits BETWEEN them and can ruin
 * either edge.
 */
export const VALUE_CONTRACT = Object.freeze({
  surfaceVsGround: 4.5,
  surfaceVsStrata: 2.6,
  // REVISED after measurement — and the revision is the design lesson.
  //
  // The first draft demanded 1.8 between STRATA and GROUND, on the theory that
  // every tier should be legible. Building the palettes showed that rule does
  // the opposite of what the game needs: to clear 1.8 the far scaffolding has
  // to get BRIGHTER, and the brighter it gets the more it competes with the
  // floor you actually play on. That is defect #3 of this chunk's own audit —
  // "the backdrop is louder than the level" — written into a test as a virtue.
  //
  // STRATA IS SUPPOSED TO BE QUIET. Its job is depth, and depth reads through
  // *low* separation. What must hold is that strata never approaches the
  // surface (2.6) and that the surface dominates the darkest thing (4.5).
  // 1.25 only asserts strata is present at all, not that it shouts.
  strataVsGround: 1.25,
  // The floor's lit walk line is a 5 px stroke, not a fill: it needs more.
  walkLineVsSurface: 1.9,
});

/**
 * SIX SCENES, THREE TIERS EACH.
 *
 * Every palette below was chosen to satisfy the contract and then checked by
 * `valueReport()`. The scenes stay distinguishable by HUE and by GRAIN, not by
 * being twelve shades of the same blue — which is what they were.
 *
 * Nothing here may be edited without re-running `valueReport()`.
 */
export const SCENE_VALUE = Object.freeze({
  // twilight — a cold blue night, white-hot edges. The original pitch.
  twilight: Object.freeze({
    surface: '#7789b3', strata: '#2b3252', ground: '#080b13',
    walkLine: '#f2f7ff', danger: '#ff4d6d', lead: '#a8bde6',
  }),
  // tokyo — teal glass and neon. Reads as wet stone, not as twilight.
  tokyo: Object.freeze({
    surface: '#3ea294', strata: '#13393a', ground: '#05100f',
    walkLine: '#ccffef', danger: '#ff5470', lead: '#7fe0cd',
  }),
  // foundry — rust and furnace light. Warm, heavy, low.
  foundry: Object.freeze({
    surface: '#c4753f', strata: '#4c2a1e', ground: '#0f0706',
    walkLine: '#ffe3bb', danger: '#ffd23f', lead: '#ff8a4c',
  }),
  // manga — ink on paper. The one scene that inverts: surface is LIGHT, so the
  // walk line cannot be brighter than the surface. It goes DARK instead, which
  // is also the correct comic-book read: a hard ink rule under a white plate.
  manga: Object.freeze({
    surface: '#eff0f5', strata: '#6f6f80', ground: '#141419',
    walkLine: '#141419', danger: '#ff2f52', lead: '#4a4a58',
  }),
  // synth — ultraviolet dusk, magenta horizon.
  synth: Object.freeze({
    surface: '#9a6bd8', strata: '#2e2149', ground: '#08050f',
    walkLine: '#ffe9ff', danger: '#ff5ec4', lead: '#d2a6ff',
  }),
  // void — almost no light at all. Surface carries the frame.
  void: Object.freeze({
    surface: '#5f8ad0', strata: '#1d2b45', ground: '#03050b',
    walkLine: '#e6f1ff', danger: '#7fd4ff', lead: '#8fb2e8',
  }),
});

/** The contract, applied to one scene. Returns [] when the palette is legal. */
export function valueReport(scene) {
  const v = SCENE_VALUE[scene];
  if (!v) return [`unknown scene ${scene}`];
  const C = VALUE_CONTRACT;
  const out = [];
  const need = (label, ratio, min) => {
    if (!(ratio >= min)) out.push(`${scene}: ${label} ${ratio.toFixed(2)} < ${min}`);
  };
  need('surface vs ground', contrast(v.surface, v.ground), C.surfaceVsGround);
  need('surface vs strata', contrast(v.surface, v.strata), C.surfaceVsStrata);
  need('strata vs ground', contrast(v.strata, v.ground), C.strataVsGround);
  need('walk line vs surface', contrast(v.walkLine, v.surface), C.walkLineVsSurface);
  return out;
}

/** Every scene, checked. Used by tests and by the build-time gate. */
export function valueReportAll() {
  return Object.keys(SCENE_VALUE).flatMap((scene) => valueReport(scene));
}

/**
 * The measured table, for docs and for the judge. Not used at runtime.
 */
export function valueTable() {
  return Object.keys(SCENE_VALUE).map((scene) => {
    const v = SCENE_VALUE[scene];
    return {
      scene,
      surfaceGround: contrast(v.surface, v.ground),
      surfaceStrata: contrast(v.surface, v.strata),
      strataGround: contrast(v.strata, v.ground),
      walkSurface: contrast(v.walkLine, v.surface),
    };
  });
}
