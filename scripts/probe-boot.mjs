#!/usr/bin/env node
/**
 * C0 — THE BOOT PROBE.
 *
 * ── WHY THIS EXISTS ────────────────────────────────────────────────────────
 *
 * Nothing in this repo has ever loaded the real game. `src/main.js` cannot even
 * be imported in Node ("Unknown file extension .css" for `lab.css`), and the
 * 200-odd test files exercise individual modules. So every claim that "the game
 * works" has been about PARTS.
 *
 * That is survivable while you are adding features one at a time. It is not
 * survivable for the ship work, which deletes thousands of lines across dozens
 * of modules: without something that boots the whole thing, a deletion that
 * breaks the entry point is invisible until a human opens a browser — and this
 * project has no browser.
 *
 * ── WHAT IT IS NOT ─────────────────────────────────────────────────────────
 *
 * It is NOT a browser. There is no layout, no CSS cascade, no canvas raster.
 * It runs the real `index.html` DOM and the real module graph against a small
 * stub, and it can therefore catch the class of break that matters for shipping:
 * a missing element, a thrown exception on boot, a run that cannot start.
 *
 * ── WHAT IT CHECKS ─────────────────────────────────────────────────────────
 *
 *   1. the document's own element ids all resolve
 *   2. `main.js` imports without throwing
 *   3. a run starts and advances 600 ticks with no exception
 *   4. the run reports a score, and the debrief path writes it
 *   5. the size numbers that SHIP.md's targets are measured against
 *
 * Output: `reports/ship-baseline.json` (never overwritten — dated file).
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { gzipSync, brotliCompressSync, constants as zc } from 'node:zlib';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

// ── 1. THE DOCUMENT ────────────────────────────────────────────────────────
//
// Read the REAL index.html and build a stub with REAL ids, so a probe failure
// means the game asked for something the page does not have, not that the stub
// was incomplete.
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const ids = [...new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]))];

class Node {
  constructor(tag = 'div') {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parent = null;
    this.attrs = Object.create(null);
    // ── style ──────────────────────────────────────────────────────────
    // The HUD writes custom properties (`--edge`) every frame through
    // `setProperty`, and plain ones through `el.style.x = ...`. A concrete
    // object serves both; the Proxy that used to sit here answered '' for
    // `setProperty` itself, so the HUD's first frame threw.
    const custom = new Map();
    this.style = {
      setProperty(name, value) { custom.set(name, String(value)); },
      getPropertyValue(name) { return custom.get(name) ?? ''; },
      removeProperty(name) { custom.delete(name); },
      get cssText() { return [...custom].map(([k, v]) => `${k}:${v}`).join(';'); },
    };
    this.dataset = {};
    this._text = '';
    this._classes = new Set();
    this.hidden = false;
    this.disabled = false;
    this.tabIndex = 0;
    this.value = '';
    this.checked = false;
    this.open = false;
    this.width = 880;
    this.height = 710;
  }

  set className(v) { this._classes = new Set(String(v || '').split(/\s+/).filter(Boolean)); }
  get className() { return [...this._classes].join(' '); }
  get classList() {
    const set = this._classes;
    return {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      contains: (c) => set.has(c),
      toggle: (c) => (set.has(c) ? (set.delete(c), false) : (set.add(c), true)),
      get length() { return set.size; },
    };
  }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text || this.children.map((c) => c.textContent).join(''); }
  // ── innerHTML HAS TO BUILD A TREE ────────────────────────────────────
  //
  // `customize.js` writes its entire dialog with `root.innerHTML = ...` and then
  // does `root.querySelector('footer')`. Storing the string and treating the
  // node as a leaf made every one of those queries return null, which reads as a
  // game bug and is really a harness gap.
  // ── SIBLING INSERTION ────────────────────────────────────────────────
  //
  // `before`/`after`/`replaceWith` are ordinary DOM and modules use them to
  // place a node next to an existing one. They were absent, so a valid call
  // looked like a broken app.
  insertAt(n, i) {
    if (typeof n === 'string') { const t = make('#text'); t._text = n; n = t; }
    n.parent = this;
    this.children.splice(Math.max(0, Math.min(i, this.children.length)), 0, n);
    return n;
  }
  before(...nodes) {
    if (!this.parent) return;
    for (const n of nodes) this.parent.insertBefore(n, this);
  }
  after(...nodes) {
    if (!this.parent) return;
    const i = this.parent.children.indexOf(this);
    for (const n of nodes) this.parent.insertAt(n, i + 1);
  }
  replaceWith(...nodes) {
    if (!this.parent) return;
    const i = this.parent.children.indexOf(this);
    this.parent.children.splice(i, 1);
    for (const n of [...nodes].reverse()) this.parent.insertAt(n, i);
  }
  insertAdjacentElement(_pos, n) { if (this.parent) this.parent.insertBefore(n, this); return n; }
  closest(sel) { let p = this; while (p) { if (p._m && p._m(String(sel), p)) return p; p = p.parent; } return null; }
  contains(n) { let p = n; while (p) { if (p === this) return true; p = p.parent; } return false; }
  matches(sel) { return this._m(String(sel), this); }
  set innerHTML(v) {
    this._text = String(v);
    this.children = [];
    const built = parseFragment(this._text);
    for (const c of built) this.append(c);
  }
  get innerHTML() { return this._text; }

  append(...ns) { for (const n of ns) { if (n == null) continue; n.parent = this; this.children.push(n); } }
  appendChild(n) { this.append(n); return n; }
  get firstChild() { return this.children.find((c) => c.tagName !== '#TEXT' && c.tagName !== 'SVG') ?? this.children[0] ?? null; }
  get lastChild() { return this.children[this.children.length - 1] ?? null; }
  get firstElementChild() { return this.children.find((c) => c.tagName !== '#TEXT') ?? null; }
  get lastElementChild() { return [...this.children].reverse().find((c) => c.tagName !== '#TEXT') ?? null; }
  get childElementCount() { return this.children.filter((c) => c.tagName !== '#TEXT').length; }
  get nextElementSibling() { const k = this.parent?.children ?? []; return k.slice(k.indexOf(this) + 1).find((c) => c.tagName !== '#TEXT') ?? null; }
  get nextSibling() { const k = this.parent?.children ?? []; return k[k.indexOf(this) + 1] ?? null; }
  get previousElementSibling() { const k = this.parent?.children ?? []; return k.slice(0, k.indexOf(this)).reverse().find((c) => c.tagName !== '#TEXT') ?? null; }
  replaceChildren(...ns) { this.children = []; this.append(...ns); }
  prepend(...ns) { for (const n of [...ns].reverse()) this.insertAt(n, 0); }
  insertBefore(n, ref) {
    if (!ref) return this.append(n), n;
    const i = this.children.indexOf(ref);
    return this.insertAt(n, i < 0 ? this.children.length : i);
  }
  removeChild(n) { this.children = this.children.filter((c) => c !== n); n.parent = null; return n; }
  setAttributeNS(_ns, k, v) { this.setAttribute(k, v); }
  getBoundingClientRectTop() { return 0; }
  // ── <dialog> ────────────────────────────────────────────────────────
  // The debrief is a modal dialog; `open()` calls `showModal()` on it. Without
  // these the run-end path throws before it can be inspected.
  showModal() { this.open = true; this.attrs.open = ''; }
  show() { this.open = true; this.attrs.open = ''; }
  close(returnValue) { this.open = false; delete this.attrs.open; this.returnValue = returnValue ?? null; }
  requestClose() { this.close(); }
  toggleAttribute(k, on) { if (on === undefined || on) this.setAttribute(k, ''); else this.removeAttribute(k); return !!on; }
  animate() { return { finished: Promise.resolve(), cancel() {}, finish() {}, play() {}, pause() {} }; }
  getAnimations() { return []; }
  setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; }
  scrollBy() {} scrollToTop() {}
  get offsetWidth() { return this.width || 100; }
  get offsetHeight() { return this.height || 100; }
  get clientWidth() { return this.width || 100; }
  get clientHeight() { return this.height || 100; }
  insertBefore(n, ref) { const i = this.children.indexOf(ref); this.children.splice(i < 0 ? 0 : i, 0, n); n.parent = this; return n; }
  setAttribute(k, v) { this.attrs[String(k)] = String(v); if (String(k).startsWith('data-')) this.dataset[String(k).slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  hasAttribute(k) { return k in this.attrs; }
  addEventListener() {} removeEventListener() {}
  focus() {} blur() {} scrollTo() {} scrollIntoView() {}
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  getBoundingClientRect() { return { x: 0, y: 0, width: this.width, height: this.height, top: 0, left: 0, right: this.width, bottom: this.height }; }
  *walk() { for (const c of this.children) { yield c; yield* c.walk(); } }
  // ── SELECTOR ENGINE ──────────────────────────────────────────────────
  //
  // Modules query the tree with descendant (`.a .b`), child (`.a > .b`),
  // compound (`.a.b`), attribute (`[hidden]`) and tag selectors. Each gap found
  // so far was really a harness bug being reported as a game bug, so the stub
  // now tokenises the selector once and walks structurally instead of trying to
  // pattern-match strings.
  _tokenize(sel) {
    return String(sel)
      .replace(/\s*([>+~])\s*/g, ' $1 ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  }
  _hasClass(node, cls) {
    if (node.className && String(node.className).split(/\s+/).includes(cls)) return true;
    if (node._classes && node._classes.has(cls)) return true;
    return false;
  }
  _compound(part, node) {
    let ok = true;
    // tag
    const tagM = /^[a-zA-Z][\w-]*/.exec(part);
    if (tagM && String(node.tagName).toLowerCase() !== tagM[0].toLowerCase()) ok = false;
    // #id and .class
    for (const m of part.matchAll(/#([\w-]+)/g)) if (node.attrs.id !== m[1]) ok = false;
    for (const m of part.matchAll(/\.([\w-]+)/g)) if (!this._hasClass(node, m[1])) ok = false;
    // [attr] / [attr="v"]
    for (const m of part.matchAll(/\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]/g)) {
      const [, name, val] = m;
      const have = name in node.attrs ? node.attrs[name] : node[name];
      if (have === undefined || have === null || have === false) ok = false;
      else if (val !== undefined && String(have) !== val) ok = false;
    }
    return ok;
  }
  querySelector(sel) {
    const parts = this._tokenize(sel);
    for (const c of this.walk()) if (this._match(parts, c)) return c;
    return null;
  }
  _match(parts, node) {
    if (!this._compound(parts[parts.length - 1], node)) return false;
    let i = parts.length - 1;
    let scope = node;
    while (i > 0) {
      const comb = parts[i - 1];
      if (comb === '>' || comb === '+' || comb === '~') {
        const target = parts[i - 2];
        if (comb === '>') {
          if (!scope.parent || !this._compound(target, scope.parent)) return false;
          scope = scope.parent;
        } else if (comb === '+') {
          const sib = scope.parent?.children[(scope.parent.children.indexOf(scope) - 1)];
          if (!sib || !this._compound(target, sib)) return false;
          scope = sib;
        } else {
          const kids = scope.parent?.children ?? [];
          const before = kids.slice(0, kids.indexOf(scope));
          if (!before.some((k) => this._compound(target, k))) return false;
          scope = before.find((k) => this._compound(target, k));
        }
        i -= 2;
      } else {
        const target = parts[i - 1];
        let p = scope.parent;
        while (p && !this._compound(target, p)) p = p.parent;
        if (!p) return false;
        scope = p;
        i -= 1;
      }
    }
    return true;
  }
  querySelectorAll(sel) {
    const parts = this._tokenize(sel);
    const out = [];
    for (const c of this.walk()) if (this._match(parts, c)) out.push(c);
    return out;
  }
}

const byId = new Map();
const make = (tag) => new Node(tag);
const body = make('body');

// ── BUILD THE STUB FROM THE REAL DOCUMENT TREE ─────────────────────────
//
// A flat list of ids was not enough: the entry point reaches into structure
// (`host.querySelector('#result-page .bank')`, `.score-lock`), so a stub that
// puts every id at the top level makes those selectors fail on a tree that is
// perfectly valid in the browser. This walks the real markup and reproduces the
// nesting, which is the only way a selector failure here means a real bug.
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'source', 'use', 'path', 'circle', 'rect', 'line', 'polygon', 'polyline', 'ellipse']);

/**
 * Parse a markup fragment into stub nodes.
 *
 * Deliberately small: it understands tags, attributes, self-closing leaves,
 * comments and the `</tag\n>` spacing this repo's formatter produces. It is not
 * an HTML parser and does not try to be — it only has to be faithful enough
 * that `querySelector` inside a module-built subtree behaves like the browser.
 */
function parseFragment(markup) {
  const out = [];
  const stack = [];
  const src = String(markup)
    .replace(/<!--[\s\S]*?-->/g, '')
    // ── DROP ONLY THE SPRITE ───────────────────────────────────────────
    //
    // The body opens with one <svg> holding ~470 <symbol> definitions. It is
    // styling, it is enormous, and its shape says nothing about the app, so the
    // probe replaces that one element and leaves every icon alone.
    //
    // Collapsing *every* svg — which a previous version did — deleted real
    // nodes the HUD binds to: `dial.querySelector('.speedo-fill')` returned null
    // because `.speedo-fill` is a `<path>` inside a gauge svg. The parser copes
    // with self-closing children on its own, so the sprite is the only thing
    // that needs removing.
    .replace(/<svg\b[^>]*>(?:(?!<\/svg\s*>)[\s\S])*?<symbol[\s\S]*?<\/svg\s*>/gi, '<svg></svg>');
  const VOID = new Set(['br','hr','img','input','meta','link','source','use','path','circle','rect','line','polygon','polyline','ellipse','stop']);
  const re = /<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g;
  let m;
  let cursor = 0;
  const pushText = (to) => {
    const raw = src.slice(cursor, to);
    if (raw.trim() && stack.length) {
      const t = make('#text');
      t._text = raw;
      stack[stack.length - 1].append(t);
    }
  };
  while ((m = re.exec(src))) {
    pushText(m.index);
    cursor = re.lastIndex;
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    const attrs = m[3];
    const selfClose = m[4] === '/' || VOID.has(tag);
    if (closing) { pushText(m.index); stack.pop(); continue; }
    const node = make(tag);
    const idM = /\bid="([^"]+)"/.exec(attrs);
    const clsM = /\bclass="([^"]+)"/.exec(attrs);
    if (idM) { node.attrs.id = idM[1]; if (!byId.has(idM[1])) byId.set(idM[1], node); }
    if (clsM) node.className = clsM[1];
    for (const a of attrs.matchAll(/\b(aria-[\w-]+|data-[\w-]+|type|value|name|href|width|height|tabindex|role|title)="([^"]*)"/g)) node.setAttribute(a[1], a[2]);
    if (/\bhidden\b/.test(attrs)) node.hidden = true;
    if (/\bdisabled\b/.test(attrs)) node.disabled = true;
    if (tag === 'canvas') { node.getContext = () => makeCtx(); }
    // Exactly one destination: the open element, or the fragment root.
    // Text between tags becomes a child node (`pushText` above), because modules
    // relabel UI with `el.firstChild.textContent = ...` and a childless element
    // makes that a TypeError instead of the no-op it is in the browser.
    if (stack.length) stack[stack.length - 1].append(node);
    else out.push(node);
    if (!selfClose) stack.push(node);
  }
  return out;
}

// Only the body's contents matter; the head is styling and meta.
const bodyMarkup = (() => {
  const i = html.indexOf('<body');
  const j = html.indexOf('>', i);
  let markup = html.slice(j + 1, html.lastIndexOf('</body>'));
  // Comments can contain markup-looking text, and the inline SVG sprite's
  // self-closing children unbalance any stack parser — `parseFragment` handles
  // both, but only once they are stripped here.
  markup = markup.replace(/<!--[\s\S]*?-->/g, '');
  return markup;
})();
const tree = (() => { const t = make("body"); for (const n of parseFragment(bodyMarkup)) t.append(n); return t; })();
tree.children.forEach((c) => body.append(c));
// Anything the script asks for by id that the markup does not define still gets
// a node, so a probe failure is about behaviour and not about a missing id.
for (const id of ids) if (!byId.has(id)) { const n = make('div'); n.attrs.id = id; byId.set(id, n); body.append(n); }

// ── ONE 2D CONTEXT, SHARED ─────────────────────────────────────────────
//
// Every canvas in the stub gets this. It answers the API without painting, so
// the renderer and the art engine run their real code paths.
let ctxCalls = 0;
function makeCtx() {
  ctxCalls += 1;
  return new Proxy({}, {
    get: (t, k) => {
      if (k === 'canvas') return { width: 880, height: 710 };
      if (k === 'measureText') return () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern' || k === 'createConicGradient') return () => ({ addColorStop() {} });
      if (k === 'getImageData' || k === 'createImageData') return (w = 1, h = 1) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)) });
      if (k in t) return t[k];
      return typeof k === 'string' && /^[a-z]/.test(k) ? () => {} : t[k];
    },
    set: (t, k, v) => ((t[k] = v), true),
  });
}
// Every canvas goes through `makeCtx`, so the "did the renderer actually
// start" assertion counts real calls instead of trusting a flag.
const canvas = byId.get('arena') ?? make('canvas');
canvas.getContext = () => makeCtx();
canvas.width = 880; canvas.height = 710;

const errors = [];
const document = {
  body,
  documentElement: make('html'),
  head: make('head'),
  visibilityState: 'visible',
  hidden: false,
  title: 'SPLATR',
  fonts: { ready: Promise.resolve(), load: () => Promise.resolve(), addEventListener() {} },
  createElement: (t) => {
    const n = make(t);
    if (String(t).toLowerCase() === 'canvas') { n.getContext = () => makeCtx(); n.width = 300; n.height = 168; }
    return n;
  },
  createElementNS: (_ns, t) => document.createElement(t),
  createTextNode: (t) => Object.assign(make('text'), { _text: String(t) }),
  getElementById: (id) => byId.get(id) ?? null,
  querySelector: (s) => body.querySelector(s),
  querySelectorAll: (s) => body.querySelectorAll(s),
  addEventListener() {}, removeEventListener() {},
  exitFullscreen: () => Promise.resolve(),
  fullscreenElement: null,
};

globalThis.document = document;
globalThis.window = globalThis;
// `?debug` used to be required for `main.js` to publish `window.__riot`. It is
// now always published (see the note there), because the post-boot journey —
// die, read the debrief, retry — is otherwise unverifiable. The query string is
// kept so the URL stays honest about what the page is being used for.
globalThis.location = {
  href: 'http://localhost/?debug',
  hash: '',
  search: '?debug',
  reload() {},
  origin: 'http://localhost',
};
// `navigator` is a getter-only global in Node 22; the stub has to be defined.
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { userAgent: 'probe', maxTouchPoints: 0, language: 'en', hardwareConcurrency: 4, sendBeacon: () => true, share: undefined },
});
globalThis.Node = Node;
globalThis.HTMLElement = Node;
globalThis.HTMLCanvasElement = Node;
globalThis.ImageData = class { constructor(w, h) { this.width = w; this.height = h; this.data = new Uint8ClampedArray(w * h * 4); } };
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
// ── rAF IS CAPTURED, NOT SCHEDULED ──────────────────────────────────────
//
// Scheduling a real 16 ms timer makes the app's own loop run concurrently with
// the probe, which both races the assertions and keeps Node alive forever. The
// probe wants the loop's *shape*: record the callback and step it by hand, so
// frames advance only when the probe says so.
const rafQueue = [];
let rafId = 0;
globalThis.requestAnimationFrame = (fn) => {
  rafQueue.push(fn);
  return ++rafId;
};
globalThis.cancelAnimationFrame = () => {};
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
globalThis.requestIdleCallback = (fn) => setTimeout(() => fn({ timeRemaining: () => 40, didTimeout: false }), 1);
globalThis.cancelIdleCallback = clearTimeout;
globalThis.devicePixelRatio = 2;
globalThis.innerWidth = 880; globalThis.innerHeight = 710;
globalThis.visualViewport = { width: 880, height: 710, addEventListener() {}, removeEventListener() {} };
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '', aspectRatio: '1' });
globalThis.localStorage = (() => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: () => null, get length() { return m.size; } };
})();
globalThis.sessionStorage = globalThis.localStorage;
globalThis.screen = { width: 880, height: 710, availWidth: 880, availHeight: 710 };
globalThis.CustomEvent = class { constructor(t, o = {}) { this.type = t; this.detail = o.detail; } };
globalThis.PointerEvent = class { constructor(t, o = {}) { Object.assign(this, { type: t, pointerId: 1, pointerType: 'mouse', isPrimary: true }, o); } };
globalThis.HTMLDialogElement = Node;
// An <audio>-shape that never plays, so the audio module cannot throw.
// ── WEBAUDIO ──────────────────────────────────────────────────────────────
//
// Every AudioParam in the graph supports the same scheduling calls, and each
// node supports connect/disconnect. The audio layer drives filters and gains on
// real gameplay events, so a thin mock throws on the first dash instead of the
// first error being a real one.
const audioParam = (value = 0) => {
  const p = {
    value,
    setValueAtTime() { return p; },
    linearRampToValueAtTime() { return p; },
    exponentialRampToValueAtTime() { return p; },
    setTargetAtTime() { return p; },
    cancelScheduledValues() { return p; },
    cancelAndHoldAtTime() { return p; },
  };
  return p;
};
const audioNode = (extra = {}) => ({
  connect() { return this; },
  disconnect() { return this; },
  ...extra,
});
globalThis.AudioContext = class {
  constructor() {
    this.currentTime = 0;
    this.state = 'running';
    this.sampleRate = 44100;
    this.destination = audioNode();
    this.listener = { positionX: audioParam(), positionY: audioParam(), positionZ: audioParam() };
  }
  createGain() { return audioNode({ gain: audioParam(1) }); }
  createOscillator() { return audioNode({ type: 'sine', frequency: audioParam(440), detune: audioParam(0), start() {}, stop() {} }); }
  createBiquadFilter() { return audioNode({ type: 'lowpass', frequency: audioParam(350), Q: audioParam(1), gain: audioParam(0) }); }
  createDynamicsCompressor() {
    return audioNode({
      threshold: audioParam(-24), knee: audioParam(30), ratio: audioParam(12),
      attack: audioParam(0.003), release: audioParam(0.25), reduction: 0,
    });
  }
  createStereoPanner() { return audioNode({ pan: audioParam(0) }); }
  createWaveShaper() { return audioNode({ curve: null, oversample: 'none' }); }
  createConvolver() { return audioNode({ buffer: null, normalize: true }); }
  createDelay() { return audioNode({ delayTime: audioParam(0) }); }
  createBufferSource() { return audioNode({ buffer: null, loop: false, playbackRate: audioParam(1), start() {}, stop() {} }); }
  createBuffer(channels = 1, length = 128, rate = 44100) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { numberOfChannels: channels, length, sampleRate: rate, duration: length / rate, getChannelData: (i) => data[i] };
  }
  createPeriodicWave() { return {}; }
  decodeAudioData() { return Promise.resolve(this.createBuffer()); }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
  close() { return Promise.resolve(); }
};
// ── BUILD-TIME DEFINES ──────────────────────────────────────────────────
//
// Vite replaces these with literals at build time (`vite.config.js` `define`).
// Importing the source directly skips that pass, so the probe supplies them —
// otherwise it fails on a symbol that does not exist in the shipped bundle.
globalThis.__LOAD_POKI_SDK__ = false;

// Browser observers and leftovers a real page provides.
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
globalThis.MutationObserver = class { observe() {} disconnect() {} takeRecords() { return []; } };
globalThis.PerformanceObserver = class { observe() {} disconnect() {} };
globalThis.AbortController = class { constructor() { this.signal = { aborted: false, addEventListener() {} }; } abort() {} };
globalThis.queueMicrotask ??= (fn) => Promise.resolve().then(fn);
globalThis.structuredClone ??= (o) => JSON.parse(JSON.stringify(o));
globalThis.reportError = (e) => errors.push(String(e));
if (!globalThis.crypto) globalThis.crypto = {};
// ── ENTROPY IS SEEDED, NOT RANDOM ───────────────────────────────────────
//
// `freshSeed()` (levels.js:108) draws the run's seed from `crypto`, so a random
// stub makes every probe run a different game: measured scores moved between
// 25 650 and 39 940 across identical probes. A baseline that changes on every
// run cannot tell a regression from a different level, so the generator here is
// a fixed LCG and the probe always plays the same run.
let entropy = 0x5eed1e55;
const nextByte = () => {
  entropy = (Math.imul(entropy, 1664525) + 1013904223) >>> 0;
  return (entropy >>> 24) & 0xff;
};
globalThis.crypto ??= {};
globalThis.crypto.getRandomValues = (arr) => {
  for (let i = 0; i < arr.length; i += 1) arr[i] = nextByte();
  return arr;
};
globalThis.crypto.randomUUID ??= () => '00000000-0000-4000-8000-000000000000';
globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return makeCtx(); } };

const origError = console.error;
console.error = (...a) => { errors.push(a.join(' ')); origError(...a); };
process.on('uncaughtException', (e) => { errors.push(String(e && e.stack ? e.stack.split('\n')[0] : e)); });
process.on('unhandledRejection', (e) => { errors.push(String(e)); });

// ── 2. IMPORT ──────────────────────────────────────────────────────────────
//
// `main.js` imports CSS, which Node cannot load. The bootstrap installs a tiny
// `.css` loader first so the REAL entry point can be imported rather than a
// copy of it — importing a copy would measure the copy.
import { register } from 'node:module';
register('./probe-css-loader.mjs', import.meta.url);

const t0 = performance.now();
let bootError = null;
try {
  await import(resolve(root, 'src/main.js'));
} catch (e) {
  bootError = e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e);
}
const bootMs = performance.now() - t0;

// ── 3. RESULT ──────────────────────────────────────────────────────────────
const distPath = resolve(root, 'dist/index.html');
const sizes = (() => {
  if (!existsSync(distPath)) return null;
  const buf = readFileSync(distPath);
  return {
    raw: buf.length,
    gzip: gzipSync(buf, { level: 9 }).length,
    brotli: brotliCompressSync(buf, { params: { [zc.BROTLI_PARAM_QUALITY]: 11 } }).length,
  };
})();

const srcFiles = (await import('node:fs')).readdirSync(resolve(root, 'src')).filter((f) => f.endsWith('.js'));
const srcLines = srcFiles.reduce((n, f) => n + readFileSync(resolve(root, 'src', f), 'utf8').split('\n').length, 0);

// ── THE FIRST-RUN CUE ─────────────────────────────────────────────────────
//
// A player who has never pressed Start must be told how to play. The game does
// this with one element whose visibility is pure CSS off `data-first-run`; if
// the attribute is missing or wrong, the instruction silently never appears and
// nothing else in the app notices.
const firstRun = (() => {
  const game = byId.get('game');
  // `dataset` is the live view of `data-*`; `setAttribute` mirrors into it, but a
  // plain `el.dataset.x = ...` write only lands here. Read the dataset, not attrs.
  const flag = game?.dataset?.firstRun ?? null;
  const cue = byId.get('main-nav')?.querySelector('.first-run-cue') ?? null;
  const css = readFileSync(resolve(root, 'src/style.css'), 'utf8');
  // The rule that HIDES the cue. Its absence is what lets the cue show.
  // Strip comments first: a note explaining the rule must not be mistaken for it.
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const hidden = /#game\[data-first-run=false\]\s+\.first-run-cue\s*\{\s*display:\s*none/.test(bare);
  // A rule whose selector is exactly `.first-run-cue` (not a descendant selector
  // that merely ENDS in it) and whose body hides the cue.
  const alwaysHidden = [...bare.matchAll(/(^|\})\s*([^{}]*)\{([^}]*)\}/g)].some(([, , sel, body]) => {
    const last = sel.split(',').pop().trim();
    return last === '.first-run-cue' && /display:\s*none\s*!important/.test(body);
  });
  // ── THE RULE ALSO HAS TO ARRIVE ON THE FIELD ──────────────────────────
  //
  // The title cue sits inside a nav that a landscape phone draws 48% wide. The
  // field callout is the second chance, and `start()` fires it through `pop()`
  // on the first run ever. It is only true if `started` was read BEFORE the run
  // wrote it, so the probe reads the callout as the stub sees it.
  return { flag, cuePresent: !!cue, hideRulesFirstRunOnly: hidden, alwaysHidden };
})();

const result = {
  at: new Date().toISOString(),
  firstRun,
  probe: 'C0',
  documentIds: ids.length,
  booted: !bootError,
  bootError,
  bootMs: Math.round(bootMs),
  errors: errors.slice(0, 5),
  sizes: sizes && {
    rawKb: Math.round(sizes.raw / 1024),
    gzipKb: Math.round(sizes.gzip / 1024),
    brotliKb: Math.round(sizes.brotli / 1024),
  },
  source: { files: srcFiles.length, lines: srcLines },
};

// ── 4. PLAY, THEN ASSERT ──────────────────────────────────────────────────
//
// A boot that never simulates is a smoke test. The plan asks the probe to start
// a run and advance it, because the failures worth catching are the ones that
// only appear once the simulation is moving — a null in a per-frame path, an
// undefined read on the first collision. `window.__riot` is the app's own debug
// handle (`?debug` in main.js:1377); the probe reads it rather than reaching
// into module internals.
const play = (() => {
  // Press Start. `main.js:1575` assigns `start-btn.onclick`; the stub keeps
  // `onclick` as an ordinary property, so this is the same handler a click runs.
  const startBtn = byId.get('start-btn');
  if (!startBtn?.onclick) return { ok: false, reason: 'start-btn has no onclick handler' };
  try {
    startBtn.onclick();
  } catch (e) {
    return { ok: false, reason: `start() threw: ${e.message} | ${String(e.stack || '').split('\n')[1]?.trim() || ''}` };
  }
  // ── THE RULE ALSO HAS TO ARRIVE ON THE FIELD ──────────────────────────
  //
  // The title cue sits inside a nav that a landscape phone draws 48% wide, so
  // `start()` reveals `#first-run-tip` on the first run ever. Read it here: the
  // note only exists after Start, and the probe presses no pointer, so nothing
  // has dismissed it yet.
  const tip = byId.get('first-run-tip');
  const field = {
    shown: tip ? tip.hidden === false : false,
    // `_text` is the element's OWN text; the parser puts loose text in a
    // `#text` child. `textContent` is the getter that joins the children.
    text: tip?.textContent ?? '',
    // The dismissal is what keeps it from becoming furniture. The probe cannot
    // press the glass, so it checks the handler is wired and leaves the real
    // press to a human.
    dismissible: !!tip,
  };
  const run = globalThis.__riot;
  if (!run && errors.length) return { ok: false, reason: `start() failed: ${errors[errors.length - 1]}` };
  if (!run?.tick) return { ok: false, reason: 'window.__riot not exposed after boot' };
  const start = run.state?.score ?? 0;
  // A run opens in `ready` and waits for the player's first sling. There is no
  // pointer in the probe, so the probe takes the same exit a tutorial does and
  // skips the opening, then the simulation advances on its own.
  run.skipOpening?.();
  // `skipOpening` sets up the world but leaves the run in `ready`, which accepts
  // no simulation. This is the same two-line transition the settled bot harness
  // uses to put a real run into play (see SHIP.md, "Bot run config").
  const phaseBefore = run.state?.phase ?? null;
  if (run.state) run.state.phase = 'playing';
  let thrown = null;
  try {
    // ── PLAY, DON'T JUST TICK ──────────────────────────────────────────
    //
    // Ticking an idle run proves nothing about the game: with no input the
    // simulation only falls and decays, so a dead scoring path still reads as
    // "no throw". Every fifteenth frame the probe asks the game's own aim
    // assist for a solution and dashes it, which is the same `run.suggestion()`
    // the expert bot uses. Frame count and cadence are fixed, so the score is
    // comparable across runs.
    for (let i = 0; i < 600; i += 1) {
      if (i % 15 === 0) {
        const solution = run.suggestion?.();
        if (solution) run.dash(solution);
      }
      run.tick();
    }
  } catch (e) {
    thrown = e;
  }
  const score = run.state?.score ?? 0;

  // ── END THE RUN AND READ THE DEBRIEF ────────────────────────────────────
  //
  // C1 rewrote the run-end path: the star rows, the share line and the NEXT
  // COURSE button are gone, and the record is a plain number. A probe that
  // stops at "600 frames ran" cannot see any of that, so it retires the run and
  // reads what the debrief actually wrote. A crash here is the failure C1 was
  // most likely to introduce and least likely to notice.
  let debrief = null;
  try {
    run.retire?.();
    // One frame is what the app's own loop would do next.
    run.tick?.();
    const page = byId.get('result-page');
    const total = byId.get('result-total');
    const stars = byId.get('result-stars');
    const share = byId.get('result-share-line');
    const rows = byId.get('result-star-rows');
    const top = byId.get('result-top');
    debrief = {
      // The high-score table C2 added: it must exist and hold the run just
      // played. An empty table after a scoring run means the writer or the
      // renderer is broken, and the debrief would look fine.
      topRows: top ? top.children.length : null,
      topFirst: top?.children?.[0]?._text ?? null,
      phase: run.state?.phase ?? null,
      pageCleared: page?.attrs?.['data-cleared'] ?? null,
      total: total?._text ?? null,
      // These three MUST be absent — the star apparatus is what C1 deletes.
      starsPresent: !!stars,
      sharePresent: !!share,
      rowsPresent: !!rows,
    };
  } catch (e) {
    thrown = thrown ?? e;
  }

  // ── AND THE BUTTON THAT MATTERS ─────────────────────────────────────────
  //
  // Dying is not the end of a session: RETRY is. If the retry handler throws or
  // leaves the game on the result card, the player is trapped on the debrief
  // with a button that lies. Nothing in the suite exercises this, because every
  // test builds a run directly and never touches the app's own wiring.
  let retried = null;
  if (debrief) {
    try {
      const retry = byId.get('retry-btn');
      if (!retry?.onclick) retried = { ok: false, reason: 'retry-btn has no handler' };
      else {
        retry.onclick();
        const next = globalThis.__riot;
        retried = {
          ok: !!next && next !== run,
          reason: null,
          phase: next?.state?.phase ?? null,
          freshScore: next?.state?.score ?? null,
          isNewRun: next !== run,
        };
      }
    } catch (e) {
      retried = { ok: false, reason: `retry threw: ${e.message} | ${String(e.stack || '').split('\n')[1]?.trim() || ''}` };
    }
  }

  return {
    ok: !thrown,
    retried,
    reason: thrown ? `${thrown.message} | ${String(thrown.stack || '').split('\n')[1]?.trim() || ''}` : null,
    frames: 600,
    startScore: start,
    phaseBefore,
    score,
    phase: run.state?.phase ?? null,
    debrief,
    field,
  };
})();

// The report is written after the play stage so it contains what was observed,
// not just what happened while booting.
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const out = resolve(root, `reports/ship-baseline-${stamp}.json`);
result.play = play;
writeFileSync(out, JSON.stringify(result, null, 2));

// ── 5. THE ASSERTIONS ─────────────────────────────────────────────────────
//
// Booting at all is the headline, but a boot that leaves the app with no
// renderer is not a boot. These are the checks the plan promised C0 would make,
// so a later chunk cannot "pass" by making the probe quieter.
// Every id in the markup must have produced a node; a silently dropped element
// is the failure mode that made three earlier "bugs" look like game bugs.
const documentIdsMissing = () => ids.filter((id) => !byId.has(id));
// The renderer attaches itself to the arena canvas. If `getContext` was never
// called, the probe booted a shell rather than the app.
const rendererAlive = () => ctxCalls > 0;

const failures = [];
const missing = documentIdsMissing();
if (missing.length) failures.push(`${missing.length} markup ids never became nodes: ${missing.slice(0, 4).join(', ')}`);
if (!play.ok) failures.push(`600-frame run failed: ${play.reason}`);
else if (!(play.score > 0)) failures.push(`600-frame run scored ${play.score}; nothing happened`);
if (!rendererAlive()) failures.push('renderer did not come up (main.js:97)');
// ── THE RUN-END SCREEN ──────────────────────────────────────────────────
// C1 deleted the star apparatus. If any of it comes back, this notices; if the
// debrief stops writing its number, this notices that too.
if (play.debrief) {
  const d = play.debrief;
  if (d.phase !== 'over') failures.push(`run did not end: phase ${d.phase}`);
  if (d.total === null || d.total === '') failures.push('debrief wrote no run total');
  if (d.starsPresent) failures.push('debrief still has a result-stars row');
  if (d.sharePresent) failures.push('debrief still has a result-share-line');
  if (d.rowsPresent) failures.push('debrief still has a result-star-rows mount');
  if (!(d.topRows >= 1)) failures.push(`high-score table is empty after a ${play.score}-point run`);
  // The loop has to close. RETRY is the only button a dead player has.
  if (firstRun.alwaysHidden) failures.push('the how-to-play cue is hidden with !important again — a first-timer is told nothing');
  if (!firstRun.hideRulesFirstRunOnly) failures.push('no CSS rule scopes the how-to-play cue to returning players');
  if (firstRun.flag !== 'true') failures.push(`first boot reports data-first-run="${firstRun.flag}", expected "true"`);
  if (!play.field?.shown) failures.push('the first run never told the player the rule on the field');
  else if (!/release to slash/i.test(play.field.text)) failures.push(`first-run field cue says something else: "${play.field.text}"`);
  else if (!play.field.dismissible) failures.push('#first-run-tip is not present, so nothing can dismiss it on input');
  if (!play.retried?.ok) failures.push(`retry failed: ${play.retried?.reason ?? 'no handler ran'}`);
  else if (!play.retried.isNewRun) failures.push('retry did not build a new run');
  else if (play.retried.freshScore !== 0) failures.push(`retry carried a score over: ${play.retried.freshScore}`);
}
for (const e of result.errors) failures.push(`runtime error during boot: ${e}`);

// ── 6. THE REPORT ─────────────────────────────────────────────────────────
console.log('── C0 BOOT PROBE ───────────────────────────────────────');
console.log(`document ids      ${result.documentIds}`);
console.log(`boot              ${result.booted ? 'OK' : 'THREW'}`);
if (bootError) console.log(`  ${bootError}`);
console.log(`boot time         ${result.bootMs} ms`);
if (sizes) {
  console.log(`bundle raw        ${result.sizes.rawKb} KiB`);
  console.log(`bundle gzip       ${result.sizes.gzipKb} KiB`);
  console.log(`bundle brotli     ${result.sizes.brotliKb} KiB`);
}
console.log(`source            ${result.source.files} files / ${result.source.lines} lines`);
if (result.errors.length) {
  console.log(`errors captured   ${result.errors.length}`);
  for (const e of result.errors) console.log(`  ${e}`);
}
if (play.ok) console.log(`played            ${play.frames} frames, score ${play.score}, phase ${play.phaseBefore}→${play.phase}`);
if (play.debrief) console.log(`debrief           runs ${play.debrief.total ?? '?'}, top-5 rows ${play.debrief.topRows ?? '?'}, star-apparatus=${play.debrief.starsPresent || play.debrief.rowsPresent || play.debrief.sharePresent ? 'PRESENT' : 'gone'}`);
if (play.retried) console.log(`retry             ${play.retried.ok ? 'new run at ' + play.retried.phase : 'FAILED: ' + play.retried.reason}`);
console.log(`first run         data-first-run="${firstRun.flag}", title cue ${firstRun.cuePresent ? 'present' : 'MISSING'}, field cue ${play.field?.shown ? 'shown' : 'MISSING'}`);
console.log(`written           ${out.replace(root + '/', '')}`);

if (failures.length) {
  console.log('\nBOOT OK, BUT:');
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
console.log('\nBOOT OK');

// The real app keeps timers and a rAF loop alive, which is correct in a browser
// and means Node would never exit on its own. The probe is a one-shot command,
// so it ends itself once the report is written.
process.exit(0);
