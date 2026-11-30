// px-judge2: the measurements that actually decide whether a frame reads.
//   value structure : where the frame's luma lives (mud band vs usable range)
//   chroma          : how much of the frame is coloured at all
//   saliency        : which 90x90 tiles carry the most gradient energy, and
//                     whether that energy is stable scenery or live combat
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readdirSync, writeFileSync } from 'node:fs';

const dir = process.argv[2] || 'tools/shots';
const files = readdirSync(dir).filter(f => f.endsWith('.png') && !f.startsWith('contact')).sort();
const W = 1440, H = 810, T = 90;

function analyze(d) {
  const n = W * H;
  let mud = 0, dark = 0, mid = 0, light = 0, chroma = 0, grey = 0;
  let satHi = 0;
  for (let i = 0; i < n; i++) {
    const r = d[i*4]/255, g = d[i*4+1]/255, b = d[i*4+2]/255;
    const L = 0.2126*r + 0.7152*g + 0.0722*b;
    if (L < 0.08) dark++;
    else if (L < 0.30) mud++;
    else if (L < 0.65) mid++;
    else light++;
    const mx = Math.max(r,g,b), mn = Math.min(r,g,b);
    if (mx > 0 && (mx-mn)/mx > 0.20) chroma++; else grey++;
    if (mx > 0 && (mx-mn)/mx > 0.55) satHi++;
  }
  // per-tile gradient energy
  const cols = Math.floor(W/T), rows = Math.floor(H/T);
  const tiles = [];
  for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cols; tx++) {
    let e = 0, c = 0;
    for (let y = ty*T; y < (ty+1)*T - 2; y += 2) for (let x = tx*T; x < (tx+1)*T - 2; x += 2) {
      const i = (y*W+x)*4, j = (y*W+x+2)*4;
      const a = 0.2126*d[i]/255 + 0.7152*d[i+1]/255 + 0.0722*d[i+2]/255;
      const b2 = 0.2126*d[j]/255 + 0.7152*d[j+1]/255 + 0.0722*d[j+2]/255;
      e += Math.abs(a-b2); c++;
    }
    tiles.push({ tx, ty, e: e/c });
  }
  tiles.sort((a,b) => b.e - a.e);
  return { dark: dark/n, mud: mud/n, mid: mid/n, light: light/n,
           chroma: chroma/n, grey: grey/n, satHi: satHi/n,
           topTiles: tiles.slice(0, 6).map(t => `${t.tx},${t.ty}:${t.e.toFixed(4)}`) };
}

const rows = [];
for (const f of files) {
  const img = await loadImage(`${dir}/${f}`);
  const c = createCanvas(W, H), cx = c.getContext('2d');
  cx.drawImage(img, 0, 0);
  rows.push({ file: f, ...analyze(cx.getImageData(0,0,W,H).data) });
}
const avg = k => rows.reduce((s,r)=>s+r[k],0)/rows.length;
const pct = k => (avg(k)*100).toFixed(1)+'%';
console.log(`frames ${rows.length}`);
console.log(`VALUE   dark ${pct('dark')}  MUD .08-.30 ${pct('mud')}  mid .30-.65 ${pct('mid')}  light>.65 ${pct('light')}`);
console.log(`CHROMA  coloured ${pct('chroma')}   near-grey ${pct('grey')}   saturated ${pct('satHi')}`);

// How stable is the saliency? If the same tiles win in every frame, the
// strongest thing on screen is scenery, not play.
const tally = new Map();
for (const r of rows) for (const t of r.topTiles) {
  const k = t.split(':')[0];
  tally.set(k, (tally.get(k)||0)+1);
}
const ranked = [...tally].sort((a,b)=>b[1]-a[1]);
console.log('\nSALIENCY: which 90x90 tiles dominate, across all frames');
for (const [tile, hits] of ranked.slice(0, 10)) {
  console.log(`  tile ${tile.padEnd(7)} top-6 in ${String(hits).padStart(3)}/${rows.length} frames`);
}
const persistent = ranked.filter(([,h]) => h > rows.length * 0.5).length;
console.log(`  -> ${persistent} tiles are top-6 in >50% of frames (scenery = ${(persistent/6*100).toFixed(0)}% of saliency slots)`);
writeFileSync(`${dir}/../px-judge2.json`, JSON.stringify(rows, null, 1));
