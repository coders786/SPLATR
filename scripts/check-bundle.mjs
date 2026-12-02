import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { brotliCompressSync, gzipSync, constants as zc } from 'node:zlib';

// Packaging regression guard. It intentionally inspects the actual output,
// not just the inline-limit setting. Run after either supported build mode.
const dir = new URL('../dist/', import.meta.url);
assert.deepEqual(
  await readdir(dir),
  ['index.html'],
  'The distribution must be exactly one HTML file',
);
const html = await readFile(new URL('index.html', dir), 'utf8');
const scripts = [...html.matchAll(/<script\b([^>]*)>[\s\S]*?<\/script>/gi)];
assert.ok(
  scripts.some((s) => /type="module"/.test(s[1])),
  'No bundled game module',
);
for (const [, attrs] of scripts) assert.ok(!/\bsrc\s*=/.test(attrs), 'Non-inline script found');
for (const [, css] of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
  for (const [, url] of css.matchAll(/url\(["']?([^\s)"']+)/gi))
    assert.ok(url.startsWith('data:'), `Non-inline CSS asset: ${url}`);
}
// Arena and title art are geometry. A hidden/unused raster plate would still bloat the
// standalone download, so protect this property of the production artifact.
assert.doesNotMatch(
  html,
  /data:image\/(?:webp|png|jpe?g|gif|avif);base64,/i,
  'Unexpected raster payload',
);
for (const [, url] of html.matchAll(/<(?:img|source|link)\b[^>]*?\b(?:src|href)="([^"]+)"/gi))
  assert.ok(url.startsWith('data:') || url.startsWith('#'), `Non-inline asset: ${url}`);
assert.equal(
  (html.match(/data:font\/woff2;base64,/g) || []).length,
  4,
  'Expected all four embedded Latin font subsets',
);
const notices =
  html.match(/<script[^>]*\bid="third-party-notices"[^>]*>([\s\S]*?)<\/script>/i)?.[1] || '';
for (const credit of [
  'Liam Brummitt',
  'Barlow Project Authors',
  'Space Grotesk Project Authors',
  'Space Mono Project Authors',
  'SIL Open Font License',
])
  assert.ok(notices.includes(credit), `Missing bundled notice: ${credit}`);
// ── THE DOCUMENT MUST BE REACHABLE EARLY ──────────────────────────────────
//
// Everything the player looks at is markup. `viteSingleFile` inlines the game
// into that markup, and its default position put `<body>` 1388 KiB into a
// 1421 KiB file — so the title screen's own HTML arrived after the entire game
// had downloaded. `vite.config.js` now moves the module script to the end of
// `<body>`; this holds that position, because it is one plugin-order accident
// away from silently coming back.
const bodyAt = html.indexOf('<body');
const total = Buffer.byteLength(html);
assert.ok(bodyAt > 0, 'The document has no <body>');
const bodyRatio = bodyAt / total;
assert.ok(
  bodyRatio < 0.35,
  `The document body starts ${(bodyRatio * 100).toFixed(0)}% into the file ` +
  `(${(bodyAt / 1024).toFixed(0)} of ${(total / 1024).toFixed(0)} KiB). The game script is ` +
  `ahead of the markup again — see scriptAfterDocument() in vite.config.js.`,
);
assert.ok(
  html.lastIndexOf('<script type="module"') > bodyAt,
  'The game module must load after the document body, not in <head>',
);

// ── SIZE CEILINGS ─────────────────────────────────────────────────────────
//
// The ship plan measures the download on three numbers and this guard is what
// makes those numbers stick. A ceiling is set just above today's measured value
// so ordinary work has room and a regression fails the build immediately,
// instead of being discovered after three chunks of drift.
//
// Raise a ceiling deliberately, in the same commit that explains the growth.
// Never raise it to silence this assertion.
const KiB = 1024;
const raw = Buffer.byteLength(html);
const gz = gzipSync(html, { level: 9 }).length;
const br = brotliCompressSync(html, { params: { [zc.BROTLI_PARAM_QUALITY]: 11 } }).length;

// Today: 1420 / 510 / 431 (C1 removed the atlas and quest layers).
//
// Ceilings carry a small margin over the measurement so a formatting change does
// not read as a size regression. C7 lowers them to the targets once the split
// lands. Lowered here rather than left at C0's numbers: a ceiling that stays put
// while the bundle shrinks is not a guard, it is slack that future work can
// spend by accident.
const CEILINGS = {
  raw: 1450 * KiB,
  gzip: 522 * KiB,
  brotli: 442 * KiB,
};

const measured = {
  raw,
  gzip: gz,
  brotli: br,
};
for (const [kind, limit] of Object.entries(CEILINGS)) {
  assert.ok(
    measured[kind] <= limit,
    `Bundle ${kind} grew to ${(measured[kind] / KiB).toFixed(0)} KiB, over its ${(limit / KiB).toFixed(0)} KiB ceiling.`,
  );
}

// ── SHIP THE COMPRESSED BYTES, NOT A HOPE ────────────────────────────────
//
// Vite's preview server sends `dist/index.html` uncompressed: no
// `Content-Encoding`, so a visitor downloads all 1,420 KiB. Nothing about a
// single-file build requires that -- the document is text and a static host
// will happily serve a `.br` sibling. Writing both next to the artifact means
// the 510/433 KiB figures in every report are bytes that exist on disk, and a
// host that prefers brotli (Cloudflare, Netlify, nginx `brotli_static`) picks
// them up with no configuration.
//
// Gzip is the fallback because it is universally understood; brotli is the
// default because it is 78 KiB smaller.
writeFileSync(new URL('../dist/index.html.gz', import.meta.url), gzipSync(html, {level: 9}));
writeFileSync(
  new URL('../dist/index.html.br', import.meta.url),
  brotliCompressSync(html, {params: {[zc.BROTLI_PARAM_QUALITY]: 11}}),
);

console.log(
  `Verified dist/index.html: one file, vector art, embedded fonts/scripts, ` +
  `${(raw / KiB).toFixed(1)} KiB raw (/${(gz / KiB).toFixed(0)} gzip /${(br / KiB).toFixed(0)} brotli); ` +
  `ceilings ${(CEILINGS.raw / KiB).toFixed(0)}/${(CEILINGS.gzip / KiB).toFixed(0)}/${(CEILINGS.brotli / KiB).toFixed(0)}; ` +
  `body at ${(bodyAt / KiB).toFixed(0)} KiB; ` +
  `pre-compressed to .gz/.br.`,
);
