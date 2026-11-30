import { writeFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { compileSheet } from '/home/user/SPLATR/src/room-sheet.js';
import { laneFor, GEOMETRY_ARENA } from '/home/user/SPLATR/src/level-geometry.js';
import { measureLevel } from '/home/user/SPLATR/tools/level-study.mjs';
import { rasterScene } from '/home/user/SPLATR/tools/room-sketch.mjs';

const LANE = laneFor(GEOMETRY_ARENA);
const [act, slot] = process.argv.slice(2);
const room = compileSheet(LANE).find(r => r.act === act && r.slot === Number(slot));
const W = 1000, H = Math.round(1000 * LANE.h / LANE.w);
const cv = createCanvas(W, H + 60);
const ctx = cv.getContext('2d');
ctx.fillStyle = '#16181d'; ctx.fillRect(0, 0, W, H + 60);

const toFrame = p => ({ x:(p.x-LANE.x)/LANE.w, y:(p.y-LANE.y)/LANE.h, w:p.w/LANE.w, h:p.h/LANE.h });
const m = measureLevel(rasterScene(room.pieces.map(toFrame)));

// grid
ctx.strokeStyle = 'rgba(255,255,255,.08)';
for (let i=1;i<4;i++){ctx.beginPath();ctx.moveTo(W*i/4,0);ctx.lineTo(W*i/4,H);ctx.stroke();
  ctx.beginPath();ctx.moveTo(0,H*i/4);ctx.lineTo(W,H*i/4);ctx.stroke();}
ctx.strokeStyle='rgba(255,225,140,.25)';ctx.lineWidth=2;
ctx.strokeRect(W/4,H/4,W/2,H/2);

// pieces with job-tinted colours so I can tell frame from core from stairs
const COL = {frame:'#e9e4d8', floor:'#dcd7cb', roof:'#f2eee4', core:'#d69e68', stairs:'#b8b2a4'};
for (const p of room.pieces){
  const f = toFrame(p);
  const x=f.x*W, y=f.y*H, w=f.w*W, h=f.h*H;
  ctx.fillStyle = COL[p.job] || '#ccc';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle='rgba(0,0,0,.55)';ctx.lineWidth=1;ctx.strokeRect(x+.5,y+.5,w-1,h-1);
}
ctx.font='14px monospace';ctx.fillStyle='#e9e4d8';ctx.textBaseline='top';
ctx.fillText(`${act} ${slot} — ${room.form} / ${room.axis} — mass ${(m.mass*100).toFixed(0)}  centre ${(m.centre*100).toFixed(0)}  cells ${m.cells.map(v=>Math.round(v*100)).join(',')}`, 12, H + 14);
writeFileSync(`/tmp/${act}-${slot}.png`, cv.toBuffer('image/png'));
console.log(`/tmp/${act}-${slot}.png  ${W}x${H}`);
