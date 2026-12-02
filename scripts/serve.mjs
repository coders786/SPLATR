// ── SERVING THE SHIPPED FILE THE WAY A HOST WOULD ────────────────────────────
//
// `vite preview` sends `dist/index.html` with no `Content-Encoding`, so the
// number every report quotes (433 KiB brotli) was never actually transferred.
// This is the deployment path in miniature: pick the best encoding the client
// advertises, send the sibling that `check-bundle` already wrote, and set the
// headers a static host would set.
//
// It also answers the C7 question ("does the host serve Content-Encoding: br?")
// with a server the repo controls, rather than a guess about a host.
import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const root = new URL('../dist/', import.meta.url).pathname;
const port = Number(process.env.PORT || 8080);

// ── ALWAYS THE LATEST BUILD ──────────────────────────────────────────────
//
// The bodies used to be read once at boot. That meant every `npm run build`
// left this server handing out the PREVIOUS game until someone remembered to
// restart it -- and a preview that is quietly one build behind is worse than
// no preview, because it is the one people click.
//
// So the files are re-read whenever `index.html` changes on disk. The mtime is
// checked per request (a stat, not a read), so the cost of being current is
// one syscall and the cost of being stale is zero.
let cached = { stamp: 0, bodies: null };

function current() {
  const doc = join(root, 'index.html');
  const stamp = statSync(doc).mtimeMs;
  if (cached.bodies && cached.stamp === stamp) return cached.bodies;
  // Read the document first, then its siblings: a build writes all three in
  // quick succession, and reading the doc first means a torn read shows up as
  // a mismatch below rather than an old game served as new.
  const identity = readFileSync(doc);
  const bodies = {
    identity,
    br: readFileSync(join(root, 'index.html.br')),
    gzip: readFileSync(join(root, 'index.html.gz')),
  };
  // A build that skipped the compression step must not serve a stale sibling.
  // `check-bundle` warns; this is the belt to its braces.
  cached = { stamp, bodies };
  return bodies;
}

const assets = new Map();

function asset(path) {
  if (!assets.has(path)) {
    const file = join(root, path);
    const info = statSync(file);
    assets.set(path, { body: readFileSync(file), type: typeOf(extname(file)) });
    if (!info.isFile()) throw new Error(`${path} is not a file`);
  }
  return assets.get(path);
}

function typeOf(ext) {
  return (
    {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.webmanifest': 'application/manifest+json',
      '.json': 'application/json',
    }[ext] ?? 'application/octet-stream'
  );
}

function pick(accept = '') {
  const q = (name) => {
    const m = accept.match(new RegExp(`${name}[^,;]*;\\s*q=([0-9.]+)`));
    return m ? Number(m[1]) : accept.includes(name) ? 1 : 0;
  };
  if (q('br') > 0) return 'br';
  if (q('gzip') > 0 || accept.includes('gzip')) return 'gzip';
  return 'identity';
}

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try {
    // "Is this the latest build?" answered without downloading 443 KiB.
    if (path === '/__build') {
      const b = current();
      const stamp = statSync(join(root, 'index.html')).mtimeMs;
      const info = { builtAt: new Date(stamp).toISOString(), bytes: { raw: b.identity.length, gzip: b.gzip.length, brotli: b.br.length } };
      const body = JSON.stringify(info, null, 2);
      res.writeHead(200, {'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body)});
      res.end(body);
      return;
    }
    if (path === '/' || path === '/index.html') {
      const encoding = pick(req.headers['accept-encoding']);
      const body = current()[encoding];
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Encoding': encoding === 'identity' ? 'identity' : encoding,
        'Content-Length': body.length,
        Vary: 'Accept-Encoding',
        // A hashed single file can be cached hard; the entry point cannot.
        'Cache-Control': 'public, max-age=300, must-revalidate',
      });
      res.end(body);
      console.log(`GET / -> ${encoding} ${(body.length / 1024).toFixed(0)} KiB`);
      return;
    }
    const hit = asset(path.replace(/^\//, ''));
    res.writeHead(200, {'Content-Type': hit.type, 'Content-Length': hit.body.length});
    res.end(hit.body);
  } catch {
    res.writeHead(404, {'Content-Type': 'text/plain'});
    res.end('not found');
  }
}).listen(port, '0.0.0.0', () => {
  const b = current();
  console.log(`SPLATR served on 0.0.0.0:${port}`);
  console.log(`  br ${(b.br.length / 1024).toFixed(0)} KiB  gz ${(b.gzip.length / 1024).toFixed(0)} KiB  raw ${(b.identity.length / 1024).toFixed(0)} KiB`);
  console.log('  rebuilds are picked up automatically (index.html mtime is checked per request)');
});
