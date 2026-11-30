import { compileSheet } from '../src/room-sheet.js';
import { laneFor, GEOMETRY_ARENA } from '../src/level-geometry.js';
const LANE = laneFor(GEOMETRY_ARENA);
const rooms = compileSheet(LANE);

// How many pieces touch the FLOOR piece, and how many touch nothing at all?
let stats = { total:0, floating:0, stairs:0, stairsFloating:0, touchedFloor:0 };
const report = [];
for (const room of rooms) {
  const frame = room.pieces.map(p => ({
    p,
    x0:(p.x-LANE.x)/LANE.w, x1:(p.x+p.w-LANE.x)/LANE.w,
    y0:(p.y-LANE.y)/LANE.h, y1:(p.y+p.h-LANE.y)/LANE.h,
  }));
  // G5 FORBIDS OVERLAP, so abutting pieces have ZERO intersection area. The
  // first version of this test asked for overlap and therefore reported that
  // 100% of pieces were floating -- a test that cannot tell "touching" from
  // "not touching" is worse than no test. Abutment is: one piece's edge lies on
  // the other's edge (within a grid step) while their spans overlap.
  const EPS = 0.012;   // ~40px of 3240 -- one grid step plus slack
  const touches = (a,b) => {
    const xOverlap = Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0);
    const yOverlap = Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0);
    const xAbut = Math.abs(a.x0-b.x1) < EPS || Math.abs(b.x0-a.x1) < EPS;
    const yAbut = Math.abs(a.y0-b.y1) < EPS || Math.abs(b.y0-a.y1) < EPS;
    // Side-by-side: they share vertical extent and their columns meet.
    if (xOverlap > -EPS && yOverlap > EPS && (xAbut || xOverlap > 0)) return true;
    if (yOverlap > -EPS && xOverlap > EPS && (yAbut || yOverlap > 0)) return true;
    return false;
  };
  const floor = frame.filter(f => f.p.job === 'floor');
  let floaters = 0;
  for (const f of frame) {
    if (f.p.job === 'floor') continue;
    stats.total++;
    const anyTouch = frame.some(o => o !== f && touches(f, o));
    if (anyTouch) stats.touchedFloor++; else { floaters++; stats.floating++; }
    if (f.p.job === 'stairs') { stats.stairs++; if (!anyTouch) stats.stairsFloating++; }
  }
  report.push({ name:`${room.act} ${room.slot}`, floaters, pieces: frame.length, floor: floor.length });
}
console.log('pieces (excl floor):', stats.total);
console.log('  connected to something:', stats.touchedFloor, `(${(100*stats.touchedFloor/stats.total).toFixed(1)}%)`);
console.log('  FLOATING (touch nothing):', stats.floating, `(${(100*stats.floating/stats.total).toFixed(1)}%)`);
console.log('stairs:', stats.stairs, ' floating stairs:', stats.stairsFloating);
const worst = report.filter(r => r.floaters > 0).sort((a,b)=>b.floaters-a.floaters).slice(0,8);
console.log('worst rooms:', worst.map(r=>`${r.name}:${r.floaters}/${r.pieces}`).join('  '));
