/**
 * ROOM SKETCH — a tiny vector scene rasteriser for designing level frames.
 *
 * WHY THIS EXISTS. Twelve generated references and three iteration passes
 * produced exactly ONE frame passing every gate. The bottleneck is not ideas,
 * it is that there is no way to test a composition without paying for an image
 * generation round trip and then measuring it blind.
 *
 * So a room is described as a handful of rectangles (plus the odd strut), drawn
 * here, and measured with `level-study.mjs` in one step. This is how the 72
 * rooms should have been authored from the start: as a PICTURE that is
 * measured, not as a coordinate array that is assumed.
 *
 * NOT A RENDERER FOR THE GAME. The game still draws kit pieces in the art
 * engine. This is a design instrument, the same status as `tools/art-score.mjs`.
 */
import zlib from 'node:zlib';

/** A scene: list of `{x,y,w,h,a?}` in 0..1 frame units, `a` an optional angle. */
export function rasterScene(rects, W = 640, H = 360, { ground = [18, 20, 24], solid = [232, 228, 218] } = {}) {
  const px = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i += 1) {
    px[i * 3] = ground[0]; px[i * 3 + 1] = ground[1]; px[i * 3 + 2] = ground[2];
  }
  const put = (x, y) => {
    const xi = Math.round(x), yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= W || yi >= H) return;
    const i = (yi * W + xi) * 3;
    px[i] = solid[0]; px[i + 1] = solid[1]; px[i + 2] = solid[2];
  };
  for (const r of rects) {
    const x0 = r.x * W, y0 = r.y * H, x1 = (r.x + r.w) * W, y1 = (r.y + r.h) * H;
    if (r.a) {
      // A rotated strut: walk its centre line and thicken it.
      const cxp = ((x0 + x1) / 2), cyp = ((y0 + y1) / 2);
      const len = Math.hypot(x1 - x0, y1 - y0) / 2 || 1;
      const half = Math.max(1, (r.h * H) / 2);
      const dx = Math.cos(r.a), dy = Math.sin(r.a);
      for (let t = -len; t <= len; t += 0.5) {
        const bx = cxp + dx * t, by = cyp + dy * t;
        for (let s = -half; s <= half; s += 0.5) put(bx - dy * s, by + dx * s);
      }
    } else {
      for (let y = Math.max(0, y0); y < Math.min(H, y1); y += 1) {
        for (let x = Math.max(0, x0); x < Math.min(W, x1); x += 1) put(x, y);
      }
    }
  }
  return { width: W, height: H, channels: 3, data: px };
}

/** Encode a raster to a PNG buffer (for viewing a sketch). */
export function encodePng(img) {
  const { width: W, height: H, data } = img;
  const stride = W * 3 + 1;
  const raw = Buffer.alloc(stride * H);
  for (let y = 0; y < H; y += 1) {
    raw[y * stride] = 0;
    data.copy(raw, y * stride + 1, y * W * 3, (y + 1) * W * 3);
  }
  const crc32 = (b) => {
    let c, crc = 0xffffffff;
    for (let k = 0; k < b.length; k += 1) {
      c = (crc ^ b[k]) & 0xff;
      for (let j = 0; j < 8; j += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crc = (crc >>> 8) ^ c;
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const chunk = (t, d) => {
    const l = Buffer.alloc(4); l.writeUInt32BE(d.length);
    const tt = Buffer.from(t, 'ascii');
    const cr = Buffer.alloc(4); cr.writeUInt32BE(crc32(Buffer.concat([tt, d])));
    return Buffer.concat([l, tt, d, cr]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
