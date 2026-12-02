import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {brotliDecompressSync, gunzipSync} from 'node:zlib';

// ── THE NUMBER IN EVERY REPORT HAS TO BE A FILE ON DISK ──────────────────────
//
// `check-bundle` has always printed brotli/gzip sizes, but those came from
// compressing in memory for the report. Vite's preview server sends the
// document with no `Content-Encoding` at all, so a real visitor downloaded all
// 1,421 KiB while the reports said 433. This test is what makes the reported
// number true: the siblings must exist, and they must decompress to the exact
// document being shipped.
const dist = new URL('../dist/', import.meta.url);
const has = (name) => existsSync(new URL(name, dist));

test('the build emits .gz and .br siblings that decompress to the shipped document', (t) => {
  if (!has('index.html')) return t.skip('no build present; run `npm run build`');
  const html = readFileSync(new URL('index.html', dist));

  assert.ok(has('index.html.br'), 'dist/index.html.br is missing; there is nothing to serve with Content-Encoding: br');
  assert.ok(has('index.html.gz'), 'dist/index.html.gz is missing; the universal fallback is gone');

  const br = readFileSync(new URL('index.html.br', dist));
  const gz = readFileSync(new URL('index.html.gz', dist));

  // Byte-identical, not merely similar: a stale sibling would serve an old game
  // forever, behind a cache that says it is fresh.
  assert.ok(brotliDecompressSync(br).equals(html), 'index.html.br does not decompress to index.html');
  assert.ok(gunzipSync(gz).equals(html), 'index.html.gz does not decompress to index.html');

  // The win is the point. Brotli must actually be smaller than gzip, and both
  // must be meaningfully smaller than the document.
  assert.ok(br.length < gz.length, `brotli (${br.length}) is not smaller than gzip (${gz.length})`);
  assert.ok(br.length < html.length / 2, 'brotli is not compressing the document in half');

  // A compressed sibling older than the document it replaces serves a stale
  // game behind a cache that claims it is fresh. `check-bundle` writes all
  // three together, so this catches a build that skipped the writer.
  const docAt = statSync(new URL('index.html', dist)).mtimeMs;
  for (const name of ['index.html.br', 'index.html.gz']) {
    assert.ok(
      statSync(new URL(name, dist)).mtimeMs >= docAt - 1000,
      `${name} is older than index.html; it would serve a previous build`,
    );
  }
});
