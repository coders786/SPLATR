/**
 * ENEMY KIND ICONS — one 32px silhouette per enemy kind.
 *
 * WHY THIS IS ITS OWN MODULE AND NOT PART OF `shop-item-icons.js`.
 *
 * The shop module identifies *items you can buy*; its test treats a path with no
 * item as an orphan, and enemies are not items. More importantly the two have
 * different acceptance gates: an item icon only has to be recognisable among
 * forty items, while an enemy icon has to be distinguishable from twelve OTHER
 * KINDS at 25px in the middle of a fight, because that is the whole point — the
 * player decides how to respond to an enemy from its silhouette.
 *
 * SO THE GATE IS QUANTITATIVE, NOT A STYLE NOTE. `tools/art-score.mjs` rasterises
 * the path and measures it at 32px: ink 0.15-0.45, edge density <= 0.22, and
 * <= 0.55 IoU against every other kind. A path that fails is not shipped. That
 * is why the table below carries a comment per kind saying what the shape is
 * FOR, rather than a description of how it looks.
 *
 * HOUSE STYLE, IDENTICAL TO THE SHOP ICONS: `viewBox="0 0 32 32"`,
 * `fill="none"`, `stroke="currentColor"`, `stroke-width="1.65"`,
 * round caps and joins, ONE `<path>`. No fonts, filters, gradients, ids or
 * external assets — the bundle is inline-only and vector-only, and
 * `test/enemy-icons.test.js` scans for every one of those.
 *
 * STATUS: ONE OF THIRTEEN AUTHORED. `fang` is the worked example that proves the
 * pipeline (inspiration -> measured reference -> re-authored path -> measured
 * path -> silhouette gate) before the remaining twelve are committed to. The
 * others are deliberately absent rather than guessed: an icon that has not been
 * measured is exactly what this module exists to prevent.
 */

const paths = Object.freeze({
  /**
   * FANG — the opening enemy, and the shape of "it is coming at you".
   *
   * r 33, hp 1, 100 points, convex 3-vertex body. Authored from the
   * `enemy-icon-fang` study (see docs/inspiration/) and then REDESIGNED, not
   * traced: the reference's six-point crown was 0.33 edge density at 32px,
   * which is over the 0.22 gate — too many direction changes to survive being
   * small. The shipped path has five corners, one dominant hook pointing up and
   * left, a single swept prong on the right, and a blunt underside.
   *
   * Measured: ink 0.153, edge density 0.111 (both gate). IoU 0.20 / 0.19 / 0.12
   * against the halo, prism and iron shop icons, all far under the 0.55 ceiling.
   */
  fang: 'M6 4 14 12 24 6 26 18 20 28 8 27 12 16 5 19Z',
});

export const ENEMY_ICONS = paths;

/** Kinds that have a measured, shipped silhouette. */
export const ICON_KINDS = Object.freeze(Object.keys(paths));

/**
 * The markup for one enemy kind, in the identical house wrapper as
 * `shopItemIconMarkup` so the two can sit side by side without a style fork.
 * Throws on an unauthored kind rather than rendering nothing: a silent blank in
 * a combat HUD is worse than a loud failure in a test.
 */
export function enemyIconMarkup(kind) {
  const path = ENEMY_ICONS[kind];
  if (typeof path !== 'string') throw new RangeError(`Unknown enemy icon: ${kind}`);
  return `<svg class="enemy-icon" data-enemy-icon="${kind}" viewBox="0 0 32 32" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}

export function enemyIconNode(kind, doc = document) {
  const host = doc.createElement('span');
  host.innerHTML = enemyIconMarkup(kind);
  return host.firstElementChild;
}
