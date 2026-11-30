// px-judge: measure every captured frame the way an eye would.
// Pure pixel arithmetic — no opinions, just numbers a designer can act on.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readdirSync, writeFileSync } from 'node:fs';

const dir = process.argv[2] || 'tools/shots';
const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort();

function luma(r, g, b) { return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
function metrics(data, w, h) {
  let sum = 0, sum2 = 0, n = w * h;
  let satSum = 0, satN = 0;
  let ink = 0;             // pixels clearly apart from the background
  let bright = 0;          // pixels > 0.62 luma — HUD / effects territory
  let neon = 0;            // high-saturation high-luma: the "neon" complaint
  const hist = new Array(16).fill(0);
  let minL = 1, maxL = 0;
  for (let i = 0; i < n; i++) {
    const r = data[i * 4] / 255, g = data[i * 4 + 1] / 255, b = data[i * 4 + 2] / 255;
    const L = luma(r, g, b);
    sum += L; sum2 += L * L;
    if (L < minL) minL = L;
    if (L > maxL) maxL = L;
    hist[Math.min(15, Math.floor(L * 16))]++;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const s = mx === 0 ? 0 : (mx - mn) / mx;
    satSum += s; satN++;
    if (L > 0.62) bright++;
    if (s > 0.45 && L > 0.55) neon++;
    if (L > 0.30) ink++;
  }
  const mean = sum / n;
  const sd = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
  // Local contrast: fraction of neighbouring pixels differing by > 0.08 luma.
  let edges = 0, eN = 0;
  for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) {
    const i = (y * w + x) * 4, j = (y * w + x + 2) * 4;
    const a = luma(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255);
    const b2 = luma(data[j] / 255, data[j + 1] / 255, data[j + 2] / 255);
    if (Math.abs(a - b2) > 0.08) edges++;
    eN++;
  }
  return { mean, sd, minL, maxL, bright: bright / n, neon: neon / n,
           ink: ink / n, sat: satSum / satN, edges: edges / eN,
           hist: hist.map(v => v / n) };
}

const rows = [];
for (const f of files) {
  const img = await loadImage(`${dir}/${f}`);
  const c = createCanvas(img.width, img.height);
  const cx = c.getContext('2d');
  cx.drawImage(img, 0, 0);
  const d = cx.getImageData(0, 0, img.width, img.height).data;
  const m = metrics(d, img.width, img.height);
  rows.push({ file: f, ...m });
}

const avg = k => rows.reduce((s, r) => s + r[k], 0) / rows.length;
console.log(`frames: ${rows.length}  ${rows[0] ? '' : ''}`);
console.log(`mean luma   avg ${avg('mean').toFixed(3)}   min ${Math.min(...rows.map(r=>r.mean)).toFixed(3)}  max ${Math.max(...rows.map(r=>r.mean)).toFixed(3)}`);
console.log(`contrast sd avg ${avg('sd').toFixed(3)}   min ${Math.min(...rows.map(r=>r.sd)).toFixed(3)}  max ${Math.max(...rows.map(r=>r.sd)).toFixed(3)}`);
console.log(`bright>0.62 avg ${(avg('bright')*100).toFixed(2)}%  max ${(Math.max(...rows.map(r=>r.bright))*100).toFixed(2)}%`);
console.log(`NEON (s>.45 L>.55) avg ${(avg('neon')*100).toFixed(3)}%  max ${(Math.max(...rows.map(r=>r.neon))*100).toFixed(2)}%`);
console.log(`ink>0.30    avg ${(avg('ink')*100).toFixed(1)}%`);
console.log(`mean sat    avg ${avg('sat').toFixed(3)}`);
console.log(`edge density avg ${(avg('edges')*100).toFixed(1)}%  min ${(Math.min(...rows.map(r=>r.edges))*100).toFixed(1)}%  max ${(Math.max(...rows.map(r=>r.edges))*100).toFixed(1)}%`);
console.log(`dynamic range: minL avg ${avg('minL').toFixed(3)}  maxL avg ${avg('maxL').toFixed(3)}`);
writeFileSync(`${dir}/../px-judge.json`, JSON.stringify(rows, null, 1));
const worst = [...rows].sort((a, b) => a.sd - b.sd).slice(0, 5);
console.log('\nFLATTEST frames (lowest contrast):');
for (const r of worst) console.log(`  ${r.file}  sd ${r.sd.toFixed(3)}  mean ${r.mean.toFixed(3)}`);
const hottest = [...rows].sort((a, b) => b.neon - a.neon).slice(0, 5);
console.log('HOTTEST frames (most neon):');
for (const r of hottest) console.log(`  ${r.file}  neon ${(r.neon*100).toFixed(2)}%  sat ${r.sat.toFixed(3)}`);
