import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// ── A THUMB IS NOT A MOUSE ───────────────────────────────────────────────────
//
// The ship bar starts on a phone, and `style.css` is 2,300 lines of media
// queries written for a desktop first. Three separate blocks shrank the title
// buttons to 30/37/41px -- under the 44px a thumb can reliably hit -- and
// because they sit AFTER the `@media (pointer: coarse)` rule that asks for
// 44px, they won on every shape they matched.
//
// The sweep that fixed them is not the guard. This is: a phone player never
// gets a title control smaller than the touch minimum, whichever media query
// wins.
const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

// Strip comments first. The rules that replaced the bad ones explain them in
// prose, and a naive regex reads numbers out of that prose (this exact bug bit
// the boot probe's first-run check).
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');

// Walk rules in source order with their enclosing @media, so "the last word"
// can be computed rather than guessed.
function rules() {
  const out = [];
  const stack = [];
  let i = 0;
  while (i < code.length) {
    const brace = code.indexOf('{', i);
    if (brace === -1) break;
    const prelude = code.slice(i, brace).trim();
    if (prelude.startsWith('@media')) {
      stack.push(prelude);
      i = brace + 1;
      continue;
    }
    const close = code.indexOf('}', brace);
    if (close === -1) break;
    if (prelude) {
      out.push({
        selector: prelude.replace(/\s+/g, ' '),
        body: code.slice(brace + 1, close),
        media: stack.at(-1) ?? null,
      });
    }
    i = close + 1;
    if (stack.length && code[i] === '}' && prelude && !prelude.startsWith('@')) {
      stack.pop();
      i += 1;
    }
  }
  return out;
}

test('no rule shrinks a title-screen control below a 44px touch target', () => {
  const TOUCH_MIN = 44;
  const offenders = [];
  for (const {selector, body, media} of rules()) {
    if (!/title-screen|main-nav/.test(selector)) continue;
    const m = body.match(/min-height:\s*(\d+)px/);
    if (!m) continue;
    if (Number(m[1]) < TOUCH_MIN) {
      offenders.push(`${selector} -> ${m[1]}px${media ? ` (${media})` : ''}`);
    }
  }
  assert.deepEqual(offenders, [], 'a phone player cannot reliably hit these:\n  ' + offenders.join('\n  '));
});

test('the coarse-pointer rule is not silently overridden for the title screen', () => {
  const coarse = code.match(/@media \(pointer: coarse\) \{([\s\S]*?)\n\}/);
  assert.ok(coarse, 'the coarse-pointer block is gone; touch sizing has no home');
  assert.match(coarse[1], /min-height:\s*44px/, 'coarse pointers no longer ask for 44px');

  const after = code.slice(code.indexOf('@media (pointer: coarse)'));
  const late = [...after.matchAll(/(#title-screen[^{}]*)\{([^}]*min-height:\s*(\d+)px[^}]*)\}/g)]
    .filter((m) => Number(m[3]) < 44)
    .map((m) => `${m[1].trim()} -> ${m[3]}px`);
  assert.deepEqual(late, [], 'a later title rule undoes the touch target:\n  ' + late.join('\n  '));
});

test('the title screen offers exactly one primary door and no second start', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const title = html.slice(html.indexOf('id="title-screen"'), html.indexOf('id="hud"'));
  const primaries = [...title.matchAll(/class="choice primary"/g)].length;
  assert.equal(primaries, 1, `the title screen has ${primaries} primary buttons; there must be one`);
  assert.match(title, /id="start-btn"/, 'the primary button is not the start button');
  const startIdx = title.indexOf('id="start-btn"');
  const manualIdx = title.indexOf('id="manual-btn"');
  assert.ok(startIdx > -1 && manualIdx > startIdx, 'Training arena sits above Start run');
  assert.match(
    title.slice(manualIdx - 120, manualIdx + 120),
    /choice quiet/,
    'Training arena is not demoted to a quiet button',
  );
});
