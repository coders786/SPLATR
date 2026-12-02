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

const bodies = {
  br: readFileSync(join(root, 'index.html.br')),
  gzip: readFileSync(join(root, 'index.html.gz')),
  identity: readFileSync(join(root, 'index.html')),
};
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
    if (path === '/' || path === '/index.html') {
      const encoding = pick(req.headers['accept-encoding']);
      const body = bodies[encoding];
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
  console.log(`SPLATR served on 0.0.0.0:${port}`);
  console.log(`  br ${(bodies.br.length / 1024).toFixed(0)} KiB  gz ${(bodies.gzip.length / 1024).toFixed(0)} KiB  raw ${(bodies.identity.length / 1024).toFixed(0)} KiB`);
});
