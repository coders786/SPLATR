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
  // ── THE FOURTH AND FIFTH TIERS: TOP AND FOOT ────────────────────────────
  //
  // The contract had three tiers and the rendered frames showed why three is not
  // enough. `surface` is the FRONT FACE of a box — but a box whose front face is
  // the only thing you draw is a CARD. In the chunk-10 screenshots the blocks
  // were pale rectangles lying flat against an illustrated backdrop, and the
  // backdrop — being detailed — won the frame against the thing the player has
  // to judge distances on.
  //
  // Two more planes fix it, and both are measurable:
  //
  //   TOP    catches the key light. Must read clearly lighter than the face
  //          (1.6:1) — below that the strip disappears at gameplay scale, which
  //          is exactly what the first attempt did with a non-proportional strip.
  //   FOOT   occlusion where it meets the floor. Must read darker than the face
  //          (1.35:1) so the block is planted, not pasted.
  //
  // Neither may approach the walk line: the walk line is the brightest thing in
  // the room and the player's own highlights are measured against it.
  topVsSurface: 1.6,
  footVsSurface: 1.35,
  walkLineVsTop: 1.05,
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
    surface: '#6d7fa6', top: '#a8b8d8', foot: '#3e4868', strata: '#2b3252', ground: '#080b13',
    walkLine: '#f2f7ff', danger: '#ff4d6d', lead: '#a8bde6',
  }),
  // tokyo — teal glass and neon. Reads as wet stone, not as twilight.
  tokyo: Object.freeze({
    surface: '#57a99b', top: '#8fd8c8', foot: '#1a4b47', strata: '#13393a', ground: '#05100f',
    walkLine: '#ccffef', danger: '#ff5470', lead: '#7fe0cd',
  }),
  // foundry — rust and furnace light. Warm, heavy, low.
  foundry: Object.freeze({
    surface: '#b07a4c', top: '#d9a878', foot: '#5c3520', strata: '#4c2a1e', ground: '#0f0706',
    walkLine: '#ffe3bb', danger: '#ffd23f', lead: '#ff8a4c',
  }),
  // manga — ink on paper. The one scene that inverts: surface is LIGHT, so the
  // walk line cannot be brighter than the surface. It goes DARK instead, which
  // is also the correct comic-book read: a hard ink rule under a white plate.
  //
  // The TOP plane inverts with it. A white plate cannot have a lighter top —
  // the first attempt at `#ffffff` measured 1.14 : 1 and the contract caught it
  // ("top vs surface 1.14 < 1.6"). In an inverted scheme the lit plane is the
  // one the light does NOT hit: a grey top plane under a white face reads as
  // thickness exactly the way a white top over a grey face does in the other
  // five scenes. The FOOT stays dark for the same reason it is dark everywhere.
  manga: Object.freeze({
    surface: '#c2c3cc', top: '#8b8c9a', foot: '#8e8fa0', strata: '#6f6f80', ground: '#141419',
    walkLine: '#141419', danger: '#ff2f52', lead: '#4a4a58',
  }),
  // synth — ultraviolet dusk, magenta horizon.
  synth: Object.freeze({
    surface: '#8f6bc4', top: '#c0a0e8', foot: '#452a6b', strata: '#2e2149', ground: '#08050f',
    walkLine: '#ffe9ff', danger: '#ff5ec4', lead: '#d2a6ff',
  }),
  // void — almost no light at all. Surface carries the frame.
  void: Object.freeze({
    surface: '#6284b4', top: '#a0bcd8', foot: '#26395c', strata: '#1d2b45', ground: '#03050b',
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
  // A volume needs its top plane and its foot to actually separate from the face.
  // `contrast` is symmetric, so this one check covers both a light top over a
  // dark face (five scenes) and a dark top under a light face (manga).
  need('top vs surface', contrast(v.top, v.surface), C.topVsSurface);
  need('foot vs surface', contrast(v.surface, v.foot), C.footVsSurface);
  // ...and the walk line must still be the brightest thing, or the top plane
  // starts competing with the line the player judges landings by.
  if (contrast(v.walkLine, v.top) < C.walkLineVsTop) {
    out.push(`${scene}: walk line ${contrast(v.walkLine, v.top).toFixed(2)} is darker than the top plane`);
  }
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
