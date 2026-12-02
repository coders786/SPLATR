import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// No public/ files or remote fonts: all game assets enter Vite's module graph.
// Fonts become data URLs. Landscapes and actors are Canvas paths, not files.
/**
 * ── THE DOCUMENT HAS TO REACH THE PLAYER BEFORE THE GAME DOES ──────────────
 *
 * `viteSingleFile` inlines the bundle as a `<script type="module">`. A module
 * script is deferred for EXECUTION but its bytes still sit in the HTML, and the
 * inliner puts it in `<head>` — ahead of the title screen's own markup. Measured
 * on the C2 build: `<body>` began 1388 KiB into a 1421 KiB file, so every element
 * the player actually looks at arrived after the entire game had downloaded.
 *
 * Moving the script to the end of `<body>` puts the title markup at 344 KiB and
 * keeps the game deferred. The bytes are identical, the parse order is fixed.
 *
 * `enforce: 'post'` matters: it has to run after the inliner has written the
 * script tag it is moving.
 */
function scriptAfterDocument() {
  return {
    name: 'script-after-document',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const module = /<script type="module"[^>]*>[\s\S]*?<\/script>/;
        const match = html.match(module);
        if (!match) return html;
        return html.replace(match[0], '').replace('</body>', `${match[0]}\n  </body>`);
      },
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    viteSingleFile(),
    scriptAfterDocument(),
    {
      name: 'embedded-license-notices',
      transformIndexHtml() {
        return [
          {
            tag: 'script',
            attrs: { type: 'text/plain', id: 'third-party-notices' },
            children: readFileSync(new URL('./THIRD_PARTY_NOTICES.txt', import.meta.url), 'utf8'),
            injectTo: 'body',
          },
        ];
      },
    },
  ],
  define: { __LOAD_POKI_SDK__: JSON.stringify(mode === 'poki') },
  server: { host: '0.0.0.0', allowedHosts: ['.e2b.app'] },
  preview: { host: '0.0.0.0', allowedHosts: ['.e2b.app'] },
  build: { target: 'es2020', assetsInlineLimit: Infinity, cssCodeSplit: false },
}));
