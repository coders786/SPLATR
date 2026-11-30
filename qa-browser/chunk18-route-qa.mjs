// CHUNK 18 A18.6 — the atlas draws the ROADS, in a real browser.
//
// The route is data, and data can be tested in node. What cannot be tested in
// node is whether the arrow the level select creates is actually IN the strip
// and actually readable, which is the whole difference between a map and a list
// of cards that happen to sit next to each other.
//
// Run:  node qa-browser/chunk18-route-qa.mjs
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const URL = process.env.QA_URL || 'http://127.0.0.1:5173/';
const shots = 'qa-browser';
mkdirSync(shots, { recursive: true });

const browser = await puppeteer.launch({
  headless: true,
  ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' }),
  args: ['--no-sandbox', '--disable-setuid-sandbox'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1180, height: 820, deviceScaleFactor: 1 });

const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 });

// Unlock a whole act so the strip has cleared rooms with lit roads.
await page.evaluate(() => {
  try { localStorage.setItem('bestLevel', '12'); } catch { /* fine */ }
});

// Open the level select through the real button, not a back door.
const opened = await page.evaluate(() => {
  const btn = document.querySelector('#levels-btn');
  if (!btn) return false;
  btn.click();
  return true;
});
if (!opened) throw new Error('no #levels-btn — the atlas cannot be opened');

await new Promise((r) => setTimeout(r, 700));

const report = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.level-select-row')];
  const cards = rows.map((b) => ({
    level: Number(b.dataset.level),
    exit: b.dataset.exit,
    road: b.dataset.road,
    arrow: b.querySelector('.level-select-exit')?.textContent?.trim() ?? '',
    // Is the arrow actually painted? A zero-size or transparent element is in
    // the DOM and invisible to the player, which is the failure this catches.
    visible: (() => {
      const el = b.querySelector('.level-select-exit');
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && Number(cs.opacity) > 0.15;
    })(),
  }));
  return { total: rows.length, cards };
});

console.log(`\n  atlas cards drawn: ${report.total}`);
console.log('  level  exit    road     arrow   visible');
for (const c of report.cards.slice(0, 12)) {
  console.log(
    `  ${String(c.level).padStart(5)}  ${String(c.exit).padEnd(6)}  ${String(c.road).padEnd(7)}  ${String(c.arrow).padEnd(6)}  ${c.visible}`,
  );
}

const first = report.cards.slice(0, 12);
const failures = [];
if (report.total < 12) failures.push(`only ${report.total} cards in the strip`);
if (!first.some((c) => c.exit === 'east')) failures.push('no east exit on any card');
if (!first.some((c) => c.exit === 'west')) failures.push('no west exit — the act never turns back');
if (!first.some((c) => c.road === 'loop')) failures.push('the boss card does not loop back to the junction');
if (!first.filter((c) => c.arrow).every((c) => c.visible)) failures.push('an arrow is in the DOM but not painted');
if (first.filter((c) => c.arrow).length < 12) failures.push('a card is missing its road marker');
if (errors.length) failures.push(`${errors.length} console/page errors: ${errors.slice(0, 3).join(' | ')}`);

await page.screenshot({ path: `${shots}/chunk18-atlas-roads.png` });
console.log(`\n  screenshot: ${shots}/chunk18-atlas-roads.png`);

await browser.close();

if (failures.length) {
  console.error('\n  FAIL');
  for (const f of failures) console.error(`   · ${f}`);
  process.exit(1);
}
console.log('\n  PASS — every card carries its road, and the boss loops to the junction\n');
