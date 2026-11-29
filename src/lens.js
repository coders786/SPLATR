/**
 * THE LENS — how much of a room a player can actually SEE, and what that
 * constrains a room to.
 *
 * WHY THIS FILE IS ARITHMETIC AND NOT TASTE
 *
 * The camera is fixed-scale: `frameScale()` is `min(w/1330, h/780)` and the
 * dolly is gone, so at 960×540 the player sees 1387 × 780 world px. The lane is
 * 4440 × 3240 — 3.2 × 4.2 windows. Before this file existed, rooms were authored
 * by filling that lane and judged by `fillX 92–98 %`, which is a metric that
 * REWARDS putting furniture where nobody can see it. Measured on the shipped
 * plans: 36 of 72 rooms had nothing on screen where the player spawns, and the
 * average was 1.3 of 14.3 pieces. The screenshots are an empty stage.
 *
 * So the unit of design is the WINDOW, not the lane, and `lensMetrics` is how a
 * plan is judged. The numbers here are derived from `camera.js` and are
 * duplicated in this module on purpose: this module is imported by the planner,
 * which must not import the art engine.
 */

/** The visible world at the reference resolution (960 × 540). */
export const LENS = Object.freeze({ w: 1387, h: 780 });

/** The reference resolution the lens is derived from. */
export const LENS_REF = Object.freeze({ w: 960, h: 540, frameW: 1330, frameH: 780 });

/**
 * THE RULES. These are the acceptance criteria for a plan; `lensMetrics`
 * measures them and `test/level-rooms.test.js` asserts them over all 72 rooms.
 *
 *   E1  the spawn window holds at least this many pieces and distinct shapes
 *   E2  content fits in this many windows (the camera may pan, not hunt)
 *   E3  nothing above this many hops (one window above the floor, plus margin)
 *   E4  shapes inside the window must differ in role, top or width
 *   E5  the furniture budget: enough to be a room, few enough to read
 */
export const LENS_RULES = Object.freeze({
  spawnPieces: 4,
  spawnShapes: 2,
  /**
   * E6 · THE RUSH LANE. A horizontal chain attack (Rush) runs at floor level
   * along the spawn line, and it has to get from the player to nine enemies
   * without being stopped by a knee-high rail. `test/unified-rush.test.js` is
   * what caught this: with the first draft of these rooms, four of nine chained
   * kills were blocked by a one-hop bank at y ≈ -200.
   *
   * So: the band from the floor to `rushClear` hops must be CLEAR across the
   * play field, which is the only place a chain can happen.
   */
  rushClear: 1.9,
  spanX: 2.5,
  spanY: 1.8,
  maxTopHops: 4,
  minPieces: 10,
  maxPieces: 22,
});

/**
 * Measure a plan against the lens.
 *
 * @param {Array} pieces      the plan's pieces (`{x,y,w,h,role,job,tag}`)
 * @param {object} frame      the lane (`{x,y,w,h}`); the floor is its bottom
 * @param {object} [lens]     override for a different resolution
 */
export function lensMetrics(pieces, frame, lens = LENS) {
  const floor = frame.y + frame.h;
  const empty = {
    inFrame: 0, inFrameArea: 0, areaShare: 0, shapes: 0, spanLensX: 0, spanLensY: 0,
    topHops: 0, tier: 0, inFramePieces: [], density: 0,
  };
  if (!pieces.length) return Object.freeze(empty);

  // The spawn window: horizontally centred on the spawn (the lane is symmetric
  // about it), vertically with the floor at its bottom edge — which is where the
  // camera sits when the run begins, and the frame that must announce the room.
  const win = {
    x: -lens.w / 2,
    y: floor - lens.h,
    w: lens.w,
    h: lens.h,
  };
  const inFramePieces = pieces.filter((p) => (
    p.x < win.x + win.w && p.x + p.w > win.x && p.y < win.y + win.h && p.y + p.h > win.y + 16
  ));
  const area = pieces.reduce((n, p) => n + p.w * p.h, 0);
  const inFrameArea = inFramePieces.reduce((n, p) => n + p.w * p.h, 0);

  // A SHAPE is what the eye separates at this size. Two solids at the same
  // height and width are one wall, however many bodies they are in physics.
  const shapes = new Set(inFramePieces.map((p) => {
    const top = Math.round(p.y / 16);
    const width = Math.round(p.w / 80);
    const kind = p.role === 'roof' ? 'roof' : p.role === 'column' ? 'post' : p.w >= p.h * 3 ? 'rail' : 'block';
    return `${kind}:${top}:${width}`;
  }));

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pieces) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x + p.w);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y + p.h);
  }
  // E3 measures what a player must STAND ON, not what hangs above them. A
  // candle standing on a four-hop deck is still a four-hop room; a lid at five
  // hops is a ceiling, and ceilings are scenery.
  // A narrow `column` is a POST: it is a wall, not a surface, so it does not
  // raise the room's height. A wide one is a wall-top you can stand on, and a
  // wall-top is a step.
  const standOn = pieces.filter((p) => p.role !== 'roof' && p.role !== 'ring'
    && !(p.role === 'column' && p.w < 200));
  // A step's LEVEL is the surface you stand on; everything else is its body.
  const levelOf = (p) => p.y;
  const highest = standOn.length ? Math.min(...standOn.map(levelOf)) : minY;
  const topHops = (floor - highest) / 320;

  // DENSITY is the share of the window's own area that is furniture. A room can
  // have twelve pieces and still be a void if they are all one rail; this is the
  // number that catches that, the way `inFrame` alone would not.
  const density = +(inFrameArea / (win.w * win.h) * 100).toFixed(1);

  return Object.freeze({
    inFrame: inFramePieces.length,
    inFrameArea: Math.round(inFrameArea),
    areaShare: area ? +(inFrameArea / area * 100).toFixed(1) : 0,
    shapes: shapes.size,
    spanLensX: +((maxX - minX) / lens.w).toFixed(2),
    spanLensY: +((maxY - minY) / lens.h).toFixed(2),
    topHops: +topHops.toFixed(2),
    tier: topHops <= 1.9 ? 0 : topHops <= LENS_RULES.maxTopHops ? 1 : 2,
    density,
    inFramePieces,
  });
}

/** Which of E1–E5 a measured room fails. Empty array = the room passes. */
export function lensProblems(pieces, frame, lens = LENS) {
  const m = lensMetrics(pieces, frame, lens);
  const r = LENS_RULES;
  const bad = [];
  if (pieces.length < r.minPieces) bad.push(`E5: only ${pieces.length} pieces (min ${r.minPieces})`);
  if (pieces.length > r.maxPieces) bad.push(`E5: ${pieces.length} pieces (max ${r.maxPieces})`);
  if (m.inFrame < r.spawnPieces) bad.push(`E1: ${m.inFrame} pieces in the spawn window (min ${r.spawnPieces})`);
  if (m.shapes < r.spawnShapes) bad.push(`E1: ${m.shapes} distinct shapes in the window (min ${r.spawnShapes})`);
  if (m.spanLensX > r.spanX) bad.push(`E2: content is ${m.spanLensX} windows wide (max ${r.spanX})`);
  if (m.spanLensY > r.spanY) bad.push(`E2: content is ${m.spanLensY} windows tall (max ${r.spanY})`);
  if (m.topHops > r.maxTopHops) bad.push(`E3: the highest standable thing is ${m.topHops} hops up (max ${r.maxTopHops})`);
  // E6: nothing solid in the rush corridor. The corridor is the floor band
  // across the play field, and the play field is the lens plus a margin — a
  // chain that starts at the screen's edge must still be able to reach.
  const floorY = frame.y + frame.h;
  const laneTop = floorY - r.rushClear * 320;
  const blocked = pieces.filter((p) => {
    const cx = p.x + p.w / 2;
    const inField = Math.abs(cx) < lens.w * 0.75;
    const inBand = p.y + p.h > laneTop && p.y < floorY + 40;
    return p.solid && p.role !== 'roof' && inField && inBand;
  });
  // The band that matters is the one the CHAIN travels in: measured from the
  // actual failure, a cutter at y −240..−192 (0.6 hops) severed a nine-enemy
  // chain at four kills. So the protected band is the cube's own band plus one
  // hop either side — floor level up to 1.9 hops — and only within the lens.
  const laneLow = floorY - 0.2 * 320, laneHigh = floorY - r.rushClear * 320;
  const inTheWay = pieces.filter((p) => {
    const cx = p.x + p.w / 2;
    return p.solid && p.role !== 'roof'
      && Math.abs(cx) < lens.w * 0.62
      && p.y < laneLow && p.y + p.h > laneHigh;
  });
  if (inTheWay.length) bad.push(`E6: ${inTheWay.length} solid(s) cross the rush band (${r.rushClear}..0.2 hops)`);
  return bad;
}
