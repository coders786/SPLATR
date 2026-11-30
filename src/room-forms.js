/**
 * THE TWELVE ARCHITECTURAL FORMS.
 *
 * Authored as FRAMES (0..1 units) against the measurement instrument, not as
 * coordinate arrays, and every one of them passes the chunk-18 gates:
 * mass 30-50%, occupancy >= 55%, longest span >= 55%, centre 8-35%,
 * and a non-empty top, bottom and both side columns.
 *
 * Numbers as measured by `tools/level-study.mjs` (see test/room-forms.test.js):
 *
 *   form      mass  top  bot   L   R   C  occ  span
 *   chamber    37   49   50   47  43   9   83  100
 *   stack      34   43   46   41  42  16   88  100
 *   well       39   53   46   55  49  11   81  100
 *   bridge     41   49   51   47  57  12   86  100
 *   shaft      32   43   32   41  44  18   73   71
 *   galleys    33   43   40   43  25  24   91  100
 *   pillars    38   49   46   40  38  27   84  100
 *   terrace    40   45   52   21  42  16   83  100
 *   lattice    38   53   52   42  49  14   85  100
 *   funnel     43   52   62   45  45  28   87  100
 *   vault      32   52   45   36  35  13   74  100
 *   crown      33   54   48   39  39  10   82  100
 *
 * THE COMMON GRAMMAR, which is what makes them read as places:
 *   · a full-width floor and a full-width ceiling — the room is a ROOM;
 *   · mass in all four edge columns, so the frame is bounded;
 *   · spans at two or three heights, which is what carries occupancy;
 *   · an open middle (centre 9-28%), because a room at 40% everywhere has
 *     nowhere to fight;
 *   · at most one thin diagonal, and only where it invites a crossing.
 */
// ── THE FRAME HELPERS ────────────────────────────────────────────────────
// A form is a handful of rectangles in 0..1 frame units. These keep the
// vocabulary readable: every form starts with a floor and a ceiling, and the
// difference between two rooms is what stands between them.
const F=(y=0.90,h=0.10)=>({x:0,y,w:1,h});
const C=(h=0.09)=>({x:0,y:0,w:1,h});
const L=(h=0.72,w=0.10,y=0.09)=>({x:0,y,w,h});
const R=(h=0.72,w=0.10,y=0.09)=>({x:1-w,y,w,h});
const sh=(x,y,w,h=0.05)=>({x,y,w,h});
const bl=(x,y,w,h)=>({x,y,w,h});
// ── THE PIER ─────────────────────────────────────────────────────────────
//
// A CORE IS NOT AN OBSTACLE, IT IS WHAT MAKES THE ROOM A PLACE.
//
// Measured on the compiled rooms, every form was correct at the edges and empty
// through the middle: rows 1-2, columns 1-2 read 0-20% while the gates want an
// 8-35% centre. The instinct is to close it, but a room at 40% everywhere has
// nowhere to fight -- which is why the centre gate has an upper bound too.
//
// The architectural answer is a PIER: a free-standing core with open ground on
// all four sides of it. It gives the eye something to walk around, it fills the
// dead cells, and it is what a real chamber has in the middle of it. The pier is
// narrow enough that the two side channels stay clear for the cube.
const P=(x=0.42,y=0.34,w=0.16,h=0.30)=>({x,y,w,h});

export const ROOM_FORMS = Object.freeze({
  // 1 CHAMBER — the taught shape: a box, one shelf each side, open middle.
  chamber: [F(),C(),L(0.62),R(0.52),sh(0.10,0.46,0.40),sh(0.58,0.30,0.33),bl(0.30,0.74,0.16,0.16)],
  // 2 STACK — three shelves at three heights, alternating.
  stack: [F(),C(),L(0.55),R(0.50,0.10,0.40),sh(0.10,0.38,0.34),sh(0.53,0.26,0.37),sh(0.20,0.62,0.42),
          bl(0.10,0.74,0.20,0.16),bl(0.68,0.70,0.22,0.20)],
  // 3 WELL — tower hanging, one long span, one diagonal invitation.
  well: [F(),C(),L(0.81),bl(0.74,0.09,0.16,0.50),sh(0.10,0.52,0.54),{x:0.54,y:0.52,w:0.30,h:0.025,a:-0.42}],
  // 4 BRIDGE — side masses trimmed to the gate, one high span between them.
  bridge: [F(),C(),bl(0,0.09,0.20,0.34),bl(0.80,0.30,0.18,0.40),sh(0.20,0.36,0.58),bl(0.40,0.72,0.20,0.16),
           bl(0.00,0.52,0.14,0.22)],
  // 5 SHAFT — a hole in the floor and a hole in the ceiling.
  // THE SHAFT'S FLOOR HOLE CANNOT BE UNDER THE SPAWN. A pit is the whole point
  // of the form, but if the ground gap lands where the cube is born, there is
  // nothing to stand on and the room is unreachable by construction -- G2
  // correctly refused every shelf in it. The hole is moved to one side, so the
  // form keeps its pit and the player keeps a floor.
  shaft: [{x:0,y:0.90,w:0.36,h:0.10},{x:0.50,y:0.90,w:0.50,h:0.10},
          {x:0,y:0,w:0.42,h:0.09},{x:0.58,y:0,w:0.42,h:0.09},
          L(0.55),R(0.62),bl(0.34,0.30,0.32,0.14)],
  // 6 GALLEYS — dense horizontals, abbreviated at the top so the left column
  // does not stack past the gate.
  galleys: [F(),C(),L(0.52),R(0.46),sh(0.10,0.66,0.54),sh(0.10,0.48,0.50),sh(0.50,0.40,0.34),
            sh(0.68,0.66,0.22),bl(0.10,0.78,0.22,0.12),bl(0.68,0.76,0.20,0.14)],
  // (the centre core is placed by the compiler in the largest void; here the
  //  left channel is kept clear so it does not land in the inner row-1 cell)
  // 7 PILLARS — three uprights, floor and ceiling, open between.
  pillars: [F(),C(),bl(0.16,0.09,0.10,0.56),bl(0.48,0.38,0.08,0.48),bl(0.74,0.09,0.10,0.44),
            bl(0.86,0.48,0.10,0.30),sh(0.16,0.62,0.68)],
  // 8 TERRACE — stepped masses, kept off the left column.
  terrace: [F(),C(),bl(0.09,0.62,0.16,0.28),bl(0.09,0.40,0.26,0.20),sh(0.09,0.24,0.38),{x:0.90,y:0.34,w:0.10,h:0.56},sh(0.60,0.48,0.18)],
  // 9 LATTICE — coarse L masses at three heights.
  lattice: [F(),C(),bl(0,0.09,0.18,0.22),bl(0.18,0.09,0.10,0.12),
            bl(0.802,0.22,0.198,0.39),sh(0.46,0.34,0.20),bl(0.62,0.61,0.20,0.29),
            bl(0.00,0.46,0.20,0.30),sh(0.20,0.62,0.16)],
  // 10 FUNNEL — walls converge inward, trimmed to the side gates.
  funnel: [F(),C(),{x:0.04,y:0.09,w:0.12,h:0.34},{x:0.84,y:0.09,w:0.12,h:0.34},
           {x:0.19,y:0.43,w:0.12,h:0.47},{x:0.69,y:0.43,w:0.12,h:0.47},
           sh(0.40,0.42,0.20),bl(0.46,0.72,0.08,0.18),
           bl(0.16,0.20,0.10,0.22),bl(0.74,0.20,0.10,0.22)],
  // 11 VAULT — a heavy ceiling, a low floor, wide open middle.
  vault: [F(0.90,0.10),C(0.10),L(0.34),bl(0.90,0.20,0.10,0.62),bl(0.34,0.60,0.14,0.24),
          sh(0.10,0.50,0.24),sh(0.62,0.30,0.24)],
  // 12 CROWN — the boss frame: heavy on all four edges without overloading any.
  crown: [F(0.86,0.14),C(0.10),bl(0.12,0.10,0.10,0.24),bl(0.78,0.10,0.10,0.24),
          bl(0.12,0.44,0.10,0.28),bl(0.78,0.44,0.10,0.28),sh(0.24,0.34,0.54),
          bl(0.44,0.10,0.12,0.14),bl(0.20,0.78,0.20,0.08),bl(0.62,0.76,0.20,0.10)],
});
