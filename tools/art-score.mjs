/**
 * ART SCORE — the measurement harness for every icon and specimen.
 *
 * WHY THIS EXISTS, AND WHY IT IS NOT A VIBES CHECK.
 *
 * The art pipeline produces 13 enemy icons and 40 upgrade icons, all of them
 * 32x32 single-path SVGs rendered at 25-38 CSS px. At that size an icon either
 * reads as a shape or it reads as a smear, and the difference is MEASURABLE:
 * how much ink it spends, whether that ink contrasts, how busy its edges are,
 * and whether its silhouette is distinguishable from the other twelve at a
 * glance.
 *
 * Before this, candidates were judged by looking at them. That is how a
 * "dimension shatter" reference got accepted at 87% ink with 0.31 edge density
 * — it looked dramatic at 1408x768 and would have been a black blob at 32px.
 * The rubric caught it; the eye did not.
 *
 * WHAT IT IS: a pure-Node PNG decoder (zlib + per-scanline filters, no
 * dependencies, no canvas) and the four §1 metrics, computed after a box
 * downscale to the target size. Pure and total: no DOM, no filesystem, no
 * globals beyond the two Node built-ins it cannot avoid.
 *
 * WHAT IT IS NOT: a judge of whether the art is GOOD. It gates the mechanical
 * properties that make an icon legible. Taste is still a person's job.
 *
 * SCORING A RENDERED PATH: `inkMask()` takes any binary mask, so the same
 * metrics score an SVG path rasterised by the caller. That is the important
 * half — a reference image passing the gates says nothing about the path that
 * gets shipped, and C14.2's acceptance is explicitly "scores when rendered as a
 * path, not just as the reference".
 */
import zlib from 'node:zlib';

/* ── PNG DECODE ──────────────────────────────────────────────────────────── */

/**
 * Decode a non-interlaced 8-bit PNG to `{width, height, channels, data}`.
 *
 * Supports greyscale, RGB and RGBA (colour types 0/2/6), which is everything
 * the image generator and any sane screenshot produce. Palette and 16-bit PNGs
 * throw rather than silently mis-decode: a wrong number is worse than a
 * refusal, and the harness exists to be trusted.
 */
export function decodePng(buffer) {
  const b = buffer;
  if (b.length < 8 || b.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let off = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (off + 8 <= b.length) {
    const len = b.readUInt32BE(off);
    const type = b.toString('ascii', off + 4, off + 8);
    const data = b.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (interlace !== 0) throw new Error('interlaced PNG not supported');
  if (bitDepth !== 8) throw new Error(`bit depth ${bitDepth} not supported`);
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : null;
  if (!channels) throw new Error(`colour type ${colorType} not supported`);

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(width * height * channels);
  const paeth = (a, bb, c) => {
    const p = a + bb - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - bb), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? bb : c;
  };
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    for (let x = 0; x < stride; x += 1) {
      const a = x >= channels ? cur[x - channels] : 0;
      const up = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += up;
      else if (filter === 3) v += (a + up) >> 1;
      else if (filter === 4) v += paeth(a, up, c);
      cur[x] = v & 0xff;
    }
  }
  return { width, height, channels, data: out };
}

/** Rec.709 luminance of a decoded pixel, 0..255. */
export function luminance(img, x, y) {
  const i = (y * img.width + x) * img.channels;
  const d = img.data;
  if (img.channels === 1) return d[i];
  const r = d[i], g = d[i + 1], bl = d[i + 2];
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}

/* ── DOWNSCALE ───────────────────────────────────────────────────────────── */

/**
 * Box-downscale to `n x n` greyscale, sampled over the SUBJECT's bounding box.
 *
 * SAMPLING THE SUBJECT, NOT THE FRAME, is the correction that made this rubric
 * usable. Scoring whole frames punished every well-margined icon: a 32px mark
 * floating in a 1408px field has ~3% ink and failed an ink gate it should have
 * passed comfortably, while a badly-cropped near-solid blob scored "high
 * contrast". Measuring inside the subject's own box compares like with like —
 * which is what a reader sees, because the icon is shown at its own size.
 */
export function greyNxN(img, n, box = null, preserveAspect = true) {
  const bx = box ?? subjectBox(img);
  let bw = Math.max(1, bx.x1 - bx.x0);
  let bh = Math.max(1, bx.y1 - bx.y0);
  // ── THE ASPECT BUG THIS FIXED ────────────────────────────────────────────
  //
  // The first version mapped the subject box onto an n x n grid unconditionally.
  // `enemy-kinematics.png` is 1254 x 418 -- a 3:1 banner of three figures in a
  // row -- so squashing it into a square stretched every figure by 3x, tripled
  // the number of adjacent cells that straddle a stroke, and reported edge
  // density 0.300 against the true 0.169. The harness failed its own acceptance
  // by measuring a shape no player will ever see.
  //
  // A square icon box PADS rather than squashes, which is also what the CSS
  // does when it fits an SVG into a 25px slot. So the subject is centred in a
  // square of its own longest side, and the background fills the rest.
  const bgV = luminance(img, 0, 0);
  let padX = 0, padY = 0;
  if (preserveAspect) {
    const side = Math.max(bw, bh);
    padX = Math.floor((side - bw) / 2);
    padY = Math.floor((side - bh) / 2);
    bw = side; bh = side;
  }
  const out = new Float64Array(n * n);
  for (let gy = 0; gy < n; gy += 1) {
    const y0 = Math.floor(bx.y0 - padY + (gy * bh) / n);
    const y1 = Math.max(y0 + 1, Math.floor(bx.y0 - padY + ((gy + 1) * bh) / n));
    for (let gx = 0; gx < n; gx += 1) {
      const x0 = Math.floor(bx.x0 - padX + (gx * bw) / n);
      const x1 = Math.max(x0 + 1, Math.floor(bx.x0 - padX + ((gx + 1) * bw) / n));
      let sum = 0, count = 0;
      for (let y = Math.max(0, y0); y < Math.min(img.height, y1); y += 1) {
        for (let x = Math.max(0, x0); x < Math.min(img.width, x1); x += 1) {
          sum += luminance(img, x, y);
          count += 1;
        }
      }
      // Outside the image is PADDING, and padding is background -- not black,
      // which would read as ink and invent edges along the box border.
      out[gy * n + gx] = count ? sum / count : bgV;
    }
  }
  return out;
}

/**
 * The bounding box of everything that is not background.
 *
 * Background is taken from the corner pixel, which is right for every generated
 * reference (they are all one flat field). A subject is any pixel deviating from
 * it by more than `TOLERANCE`; the box is padded by one so a hairline stroke at
 * the very edge is not clipped away.
 */
export const SUBJECT_TOLERANCE = 14;
export function subjectBox(img, tolerance = SUBJECT_TOLERANCE) {
  const bg = luminance(img, 0, 0);
  let x0 = img.width, y0 = img.height, x1 = 0, y1 = 0, found = false;
  for (let y = 0; y < img.height; y += 1) {
    for (let x = 0; x < img.width; x += 1) {
      if (Math.abs(luminance(img, x, y) - bg) > tolerance) {
        found = true;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (!found) return { x0: 0, y0: 0, x1: img.width, y1: img.height };
  return {
    x0: Math.max(0, x0 - 1), y0: Math.max(0, y0 - 1),
    x1: Math.min(img.width, x1 + 2), y1: Math.min(img.height, y1 + 2),
  };
}

/* ── THE FOUR METRICS ────────────────────────────────────────────────────── */

/**
 * Score a `n x n` grey grid.
 *
 * inkFrac    fraction of cells deviating from the GRID's median by > 12.
 *            The median (not the corner) because an icon can fill its box.
 * contrast   mean |value - median| over the ink cells. Below ~45 the shape is
 *            mush against its own field.
 * edgeDensity fraction of adjacent-cell pairs that differ by > 16, both axes.
 *            This is the "busy" detector: a shape with a readable interior has
 *            few edges; a texture has many.
 * range      p95 - p05 of cell values. A flat image has ~0; anything under ~90
 *            has no light-to-dark story to read at 32px.
 */
export function scoreGrid(grid, n) {
  const values = Array.from(grid).sort((a, b) => a - b);
  const at = (q) => values[Math.min(values.length - 1, Math.floor(values.length * q))];
  const median = at(0.5);
  let ink = 0, sum = 0, edges = 0, pairs = 0;
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const v = grid[y * n + x];
      if (Math.abs(v - median) > 12) { ink += 1; sum += Math.abs(v - median); }
      if (x < n - 1) { pairs += 1; if (Math.abs(v - grid[y * n + x + 1]) > 16) edges += 1; }
      if (y < n - 1) { pairs += 1; if (Math.abs(v - grid[(y + 1) * n + x]) > 16) edges += 1; }
    }
  }
  return {
    inkFrac: ink / (n * n),
    contrast: ink ? sum / ink : 0,
    edgeDensity: pairs ? edges / pairs : 0,
    range: at(0.95) - at(0.05),
  };
}

/* ── THE GATES ───────────────────────────────────────────────────────────── */

/**
 * ── WHICH SIGNAL THE EDGE GATE MEANS ──────────────────────────────────────
 *
 * MEASURED, AND IT CHANGES HOW CANDIDATES ARE JUDGED.
 *
 * The same fang reference scores edgeDensity 0.288 on the GREYSCALE grid and
 * 0.116 on its BINARY ink mask — same image, same 32px target, same box. The
 * gap is not noise: it is antialiasing. At 4.8x downscale every stroke edge is
 * smeared across a cell or two, and the grayscale metric counts that smear as
 * texture, so a clean two-value icon line looks "busy" purely because it was
 * drawn large.
 *
 * A shipped icon has no antialiasing to be fooled by: `shop-item-icons.js`
 * renders one path with `fill:none; stroke:currentColor`, and the thing the
 * player sees at 25px is a two-value shape. So for ICON candidates the mask is
 * the honest signal, and `scoreMask` is what the gate reads.
 *
 * The grayscale metrics are kept and still gate SPECIMENS (216px, where the
 * antialiasing is part of the art) and they are what reproduce the C14 table.
 * Two signals, two jobs, both stated.
 */
export const GATES = Object.freeze({
  icon: Object.freeze({ inkFrac: [0.15, 0.45], contrast: [45, Infinity], edgeDensity: [0, 0.22], range: [90, Infinity] }),
  specimen: Object.freeze({ inkFrac: [0.10, 0.55], contrast: [35, Infinity], edgeDensity: [0, 0.30], range: [90, Infinity] }),
});

/** Apply a gate table; returns `{pass, failures:[{metric, value, gate}]}`. */
export function applyGates(score, kind = 'icon') {
  const table = GATES[kind];
  if (!table) throw new RangeError(`unknown gate set: ${kind}`);
  const failures = [];
  for (const [metric, [lo, hi]] of Object.entries(table)) {
    const v = score[metric];
    if (!(v >= lo && v <= hi)) failures.push({ metric, value: v, gate: [lo, hi] });
  }
  return { pass: failures.length === 0, failures };
}

/**
 * Score a decoded image end to end at `n` px against a gate set.
 *
 * TWO MODES, AND THE DIFFERENCE IS A MEASURED FINDING RATHER THAN A PREFERENCE.
 *
 * `mode:'frame'` maps the WHOLE image onto the n x n grid. This is the mode the
 * C14 table was produced in, and reproducing it exactly (0.179 / 118.3 / 0.169 /
 * 169 and 0.872 / 54.4 / 0.308 / 200, both to the digit) is this harness's
 * acceptance criterion — a harness that cannot reproduce the numbers it replaces
 * is not a replacement.
 *
 * `mode:'subject'` samples the SUBJECT's bounding box instead, padded to
 * preserve aspect. That is the right mode for judging a *reference*, because a
 * reference is a field with a drawing in the middle and the icon will be shown
 * cropped to the drawing. Scoring a well-margined reference on the whole frame
 * punishes it for its margin: enemy-kinematics reads ink 0.179 on the frame and
 * 0.128 on its own subject.
 *
 * They answer different questions, so both are kept and the caller says which
 * one it means. Nothing here changes a gate — the gate table is unchanged — only
 * what is being measured.
 */
export function scoreImage(img, n = 32, kind = 'icon', mode = 'frame') {
  // FRAME MODE MUST PASS preserveAspect=false EXPLICITLY. `greyNxN`'s own
  // default is `true` (correct for its subject-box purpose), so calling it with
  // a null box and no flag produced whole-frame-with-padding -- which is neither
  // of the two modes and reported 0.354 for a reference whose documented value
  // is 0.179. Both parameters are stated here so the modes cannot drift apart.
  // The full-frame box is passed EXPLICITLY, not as `null`: `greyNxN` treats a
  // null box as "use the subject box", so handing it null in frame mode silently
  // measured the subject with padding and reported 0.354 for a reference whose
  // documented value is 0.179. An explicit box cannot be re-interpreted.
  const box = mode === 'subject'
    ? subjectBox(img)
    : { x0: 0, y0: 0, x1: img.width, y1: img.height };
  const preserveAspect = mode === 'subject';
  const score = scoreGrid(greyNxN(img, n, box, preserveAspect), n);
  return { ...score, ...applyGates(score, kind) };
}

/* ── SILHOUETTE COMPARISON ───────────────────────────────────────────────── */

/**
 * The binary ink mask of a grid, as a Uint8Array of 0/1.
 *
 * Two icons must be TELLABLE APART at 32px, and IoU on the ink mask is the
 * cheapest honest measure of that: identical shapes score 1, unrelated shapes
 * score near 0. The C14 gates are >= 0.90 against its own kind (a trace of the
 * reference should look like the reference) and <= 0.55 against every other
 * kind (no two enemies may be the same silhouette).
 */
export function inkMask(grid, n, threshold = 12) {
  const values = Array.from(grid).sort((a, b) => a - b);
  const median = values[Math.floor(values.length * 0.5)];
  const mask = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i += 1) mask[i] = Math.abs(grid[i] - median) > threshold ? 1 : 0;
  return mask;
}

/** Intersection over union of two equal-length 0/1 masks. */
export function iou(a, b) {
  if (a.length !== b.length) throw new RangeError('masks must be the same size');
  let intersection = 0, union = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i] ? 1 : 0, y = b[i] ? 1 : 0;
    if (x && y) intersection += 1;
    if (x || y) union += 1;
  }
  return union === 0 ? 0 : intersection / union;
}

/* ── SVG PATH RASTERISATION ──────────────────────────────────────────────── */

/**
 * Rasterise a house-style SVG path to a binary ink mask at `n x n`.
 *
 * WHY A HAND-ROLLED FILL RATHER THAN A RENDERER. There is no canvas, no sharp,
 * no resvg in this project and the bundle is inline-only — but the shipped icons
 * are a very small subset of SVG: absolute `M L H V C A Q Z` commands with
 * `fill:none` and a uniform stroke. So the mask is built the honest way: flatten
 * every command to a polyline, then for each pixel ask whether it is within
 * `stroke/2` of any segment, plus the round caps and joins.
 *
 * It is a distance test, not a scanline rasteriser, which makes it naturally
 * correct for thick strokes and cheap enough at 32-64 px. Coordinates are in
 * viewBox units (0..32) and scaled to the mask.
 */
export function parsePath(d) {
  const tokens = String(d).match(/[MLHVCSQTAZmlhvcsqtaz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [];
  const subs = [];
  let cur = null, x = 0, y = 0, startX = 0, startY = 0;
  let cmd = '';
  let i = 0;
  const num = () => parseFloat(tokens[i++]);
  const push = (px, py) => { if (cur) cur.push([px, py]); };
  const open = () => { if (!cur) { cur = []; subs.push(cur); } };

  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) { cmd = tokens[i]; i += 1; }
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    // ── IMPLICIT CONTINUATION, WHICH IS WHERE THIS PARSER WAS BROKEN ───────
    //
    // SVG lets `M x y x y x y` mean "move, then LINE to every further pair",
    // and lets `L`, `H`, `V` consume as many pairs as follow. The first version
    // treated every command as consuming exactly its own arguments ONCE, so
    // `M8 4 22 16 26 12 ... Z` moved to (8,4), swallowed (22,16) as a second
    // moveto pair, and then dropped every remaining coordinate — the whole path
    // collapsed to its last point and scored ink 0.004. A path rasteriser that
    // reports 0.4% ink for a filled shape is not subtly wrong; it is measuring
    // one pixel.
    //
    // So after a moveto, additional pairs are LINETOs (per the spec), and for
    // every other command the loop continues while numbers remain.
    if (i >= tokens.length && C !== 'Z') break;
    if (C === 'M') {
      const nx = num(), ny = num();
      x = rel ? x + nx : nx; y = rel ? y + ny : ny;
      startX = x; startY = y;
      cur = [[x, y]]; subs.push(cur);
      // Any further pairs after a moveto are linetos.
      while (i + 1 < tokens.length && !/[A-Za-z]/.test(tokens[i])) {
        const lx = num(), ly = num();
        x = rel ? x + lx : lx; y = rel ? y + ly : ly;
        push(x, y);
      }
    } else if (C === 'L') {
      do {
        const nx = num(), ny = num();
        x = rel ? x + nx : nx; y = rel ? y + ny : ny; push(x, y);
      } while (i + 1 < tokens.length && !/[A-Za-z]/.test(tokens[i]));
    } else if (C === 'H') {
      do {
        const nx = num(); x = rel ? x + nx : nx; push(x, y);
      } while (i < tokens.length && !/[A-Za-z]/.test(tokens[i]));
    } else if (C === 'V') {
      do {
        const ny = num(); y = rel ? y + ny : ny; push(x, y);
      } while (i < tokens.length && !/[A-Za-z]/.test(tokens[i]));
    } else if (C === 'C') {
      do {
        const c1x = num(), c1y = num(), c2x = num(), c2y = num(), nx = num(), ny = num();
        const ax = rel ? x + c1x : c1x, ay = rel ? y + c1y : c1y;
        const bx = rel ? x + c2x : c2x, by = rel ? y + c2y : c2y;
        const ex = rel ? x + nx : nx, ey = rel ? y + ny : ny;
        for (let s2 = 1; s2 <= 8; s2 += 1) {
          const u = s2 / 8, v = 1 - u;
          push(v * v * v * x + 3 * v * v * u * ax + 3 * v * u * u * bx + u * u * u * ex,
            v * v * v * y + 3 * v * v * u * ay + 3 * v * u * u * by + u * u * u * ey);
        }
        x = ex; y = ey;
      } while (i + 5 < tokens.length && !/[A-Za-z]/.test(tokens[i]));
    } else if (C === 'Q') {
      do {
        const c1x = num(), c1y = num(), nx = num(), ny = num();
        const ax = rel ? x + c1x : c1x, ay = rel ? y + c1y : c1y;
        const ex = rel ? x + nx : nx, ey = rel ? y + ny : ny;
        for (let s2 = 1; s2 <= 8; s2 += 1) {
          const u = s2 / 8, v = 1 - u;
          push(v * v * x + 2 * v * u * ax + u * u * ex, v * v * y + 2 * v * u * ay + u * u * ey);
        }
        x = ex; y = ey;
      } while (i + 3 < tokens.length && !/[A-Za-z]/.test(tokens[i]));
    } else if (C === 'A') {
      do {
        const rx = num(), ry = num(), rot = num(), large = num(), sweep = num();
        const nx = num(), ny = num();
        const ex = rel ? x + nx : nx, ey = rel ? y + ny : ny;
        // Circular/elliptical arcs are sampled by angle sweep. The house icons
        // use them for circles and small corner rounds, so 16 segments reads as
        // smooth at icon size.
        const r = Math.max(rx, ry, 0.0001);
        const a0 = Math.atan2(y - ((y + ey) / 2), x - ((x + ex) / 2));
        const cx = (x + ex) / 2, cy = (y + ey) / 2;
        const a1 = Math.atan2(ey - cy, ex - cx);
        const start = Math.atan2(y - cy, x - cx);
        let span = a1 - start;
        if (sweep) { while (span < 0) span += Math.PI * 2; }
        else { while (span > 0) span -= Math.PI * 2; }
        void rot; void large; void a0;
        for (let s2 = 1; s2 <= 16; s2 += 1) {
          const u = start + (span * s2) / 16;
          push(cx + Math.cos(u) * r, cy + Math.sin(u) * r);
        }
        x = ex; y = ey;
      } while (i + 6 < tokens.length && !/[A-Za-z]/.test(tokens[i]));
    } else if (C === 'Z') {
      if (cur && cur.length) cur.push([startX, startY]);
      x = startX; y = startY; cur = null;
    } else { i += 1; }
  }
  void open;
  return subs.filter((s2) => s2.length > 1);
}

/** Distance from a point to a segment, squared. */
function distSq(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const len = dx * dx + dy * dy;
  let t = len ? ((px - x1) * dx + (py - y1) * dy) / len : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = x1 + t * dx, cy = y1 + t * dy;
  return (px - cx) * (px - cx) + (py - cy) * (py - cy);
}

/**
 * Rasterise an SVG path's STROKE to a 0/1 mask at `n x n`.
 *
 * `stroke` is in viewBox units (the house style is 1.65), `box` the viewBox
 * extent (32). Round caps and joins are implied by the distance test: any point
 * within `stroke/2` of a segment is ink, which is exactly a round join.
 */
export function rasterisePath(d, n = 32, { stroke = 1.65, box = 32 } = {}) {
  const subs = parsePath(d);
  const mask = new Uint8Array(n * n);
  const scale = n / box;
  const r = (stroke / 2) * scale;
  const r2 = r * r;
  for (let gy = 0; gy < n; gy += 1) {
    for (let gx = 0; gx < n; gx += 1) {
      const px = (gx + 0.5) / scale, py = (gy + 0.5) / scale;
      let hit = 0;
      for (const sub of subs) {
        for (let k = 1; k < sub.length && !hit; k += 1) {
          const [x1, y1] = sub[k - 1], [x2, y2] = sub[k];
          if (distSq(px, py, x1, y1, x2, y2) <= r2) hit = 1;
        }
        if (hit) break;
      }
      mask[gy * n + gx] = hit;
    }
  }
  return mask;
}

/** Score a mask directly (ink fraction, and edge density on the binary mask). */
export function scoreMask(mask, n) {
  let ink = 0, edges = 0, pairs = 0;
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const v = mask[y * n + x] ? 1 : 0;
      if (v) ink += 1;
      if (x < n - 1) { pairs += 1; if (v !== (mask[y * n + x + 1] ? 1 : 0)) edges += 1; }
      if (y < n - 1) { pairs += 1; if (v !== (mask[(y + 1) * n + x] ? 1 : 0)) edges += 1; }
    }
  }
  return { inkFrac: ink / (n * n), edgeDensity: pairs ? edges / pairs : 0 };
}

/**
 * Score an ICON candidate the way the gate means it: binary mask, own subject
 * box, 32px. This is the function C14.2's acceptance is written against.
 */
export function scoreIcon(img, n = 32) {
  const box = subjectBox(img);
  const grid = greyNxN(img, n, box, true);
  const mask = inkMask(grid, n);
  const m = scoreMask(mask, n);
  const values = Array.from(grid).sort((a, b) => a - b);
  const range = values[Math.floor(values.length * 0.95)] - values[Math.floor(values.length * 0.05)];
  const inkPixels = [];
  const median = values[Math.floor(values.length * 0.5)];
  for (let i = 0; i < n * n; i += 1) if (mask[i]) inkPixels.push(Math.abs(grid[i] - median));
  const contrast = inkPixels.length ? inkPixels.reduce((a, b) => a + b, 0) / inkPixels.length : 0;
  const score = { inkFrac: m.inkFrac, contrast, edgeDensity: m.edgeDensity, range };
  return { ...score, mask, ...applyGates(score, 'icon') };
}

/** Score a shipped SVG path string exactly as it will be drawn. */
export function scorePath(d, n = 32, opts = {}) {
  const mask = rasterisePath(d, n, opts);
  const m = scoreMask(mask, n);
  const score = { inkFrac: m.inkFrac, contrast: Infinity, edgeDensity: m.edgeDensity, range: Infinity };
  const gate = applyGates(score, 'icon');
  // contrast/range are meaningless for a pure stroke mask (there is nothing to
  // contrast against), so the path gate judges ink and edges only.
  const failures = gate.failures.filter((f) => f.metric === 'inkFrac' || f.metric === 'edgeDensity');
  return { ...score, mask, pass: failures.length === 0, failures };
}
