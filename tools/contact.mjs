// Contact sheet: tiles every captured frame into one image so 100 frames can be
// judged side by side instead of one at a time.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';

const dir = process.argv[2] || 'tools/shots';
const out = process.argv[3] || 'tools/shots/contact.png';
const cols = Number(process.argv[4] || 8);
const files = readdirSync(dir).filter(f => f.endsWith('.png') && !f.startsWith('contact')).sort();
const tw = 300, th = Math.round(300 * 810 / 1440);
const rows = Math.ceil(files.length / cols);
const c = createCanvas(cols * tw, rows * (th + 14));
const ctx = c.getContext('2d');
ctx.fillStyle = '#14161c'; ctx.fillRect(0, 0, c.width, c.height);
ctx.font = '11px monospace';
for (let i = 0; i < files.length; i++) {
  const img = await loadImage(`${dir}/${files[i]}`);
  const x = (i % cols) * tw, y = Math.floor(i / cols) * (th + 14);
  ctx.drawImage(img, x, y + 14, tw, th);
  ctx.fillStyle = '#9aa4b2';
  ctx.fillText(files[i].replace(/\.png$/, ''), x + 3, y + 11);
}
mkdirSync(dir, { recursive: true });
writeFileSync(out, c.toBuffer('image/png'));
console.log(out, `${c.width}x${c.height}`, files.length, 'frames');
