// Capture the camera's exact behaviour across many scenarios, so a rewrite can
// be proven equivalent (or its differences named one by one).
import { createCamera, frameRun } from '../src/camera.js';
import { createRun } from '../src/run.js';

const out = [];
const rec = (label, cam) => { const v = cam.view(1); out.push({ label, x: +v.x.toFixed(4), y: +v.y.toFixed(4), scale: +v.scale.toFixed(6), panX: +v.panX.toFixed(4), panY: +v.panY.toFixed(4) }); };

// A) every viewport shape, reset at origin, then 40 idle ticks.
for (const [w, h] of [[390,844],[844,390],[1280,720],[1920,1080],[640,360],[1366,768]]) {
  const cam = createCamera();
  cam.resize(w, h, 1);
  cam.reset({ x: 0, y: 0 }, 1);
  rec(`A/${w}x${h}/reset`, cam);
  for (let i = 0; i < 40; i++) cam.tick({ x: 0, y: 0 }, { x: 0, y: 0 }, true, true, null, 0, 1);
  rec(`A/${w}x${h}/idle40`, cam);
}

// B) scale setters must not move the frame off the player.
{
  const cam = createCamera(); cam.resize(390,844,1);
  cam.reset({ x: 120, y: -300 }, 1);
  rec('B/reset', cam);
  cam.setFieldScale(0.9); rec('B/field0.9', cam);
  cam.setFieldScale(1.6); rec('B/field1.6', cam);
  cam.setCourseSpan({ x: -100, y: -600, w: 2000, h: 700 }); rec('B/span', cam);
  cam.setTrainingScale(1.25); rec('B/training', cam);
}

// C) a launch: rising fast, 60 ticks. Catches the backwards-lurch bug.
{
  const cam = createCamera(); cam.resize(390,844,1);
  let y = 0;
  cam.reset({ x: 0, y }, 1);
  for (let i = 0; i < 60; i++) { y -= 40; cam.tick({ x: 0, y }, { x: 0, y: -2400 }, i < 2, true, null, 0, 1); if (i % 10 === 9) rec(`C/t${i}`, cam); }
}

// D) a fall: catches the fall-lead.
{
  const cam = createCamera(); cam.resize(390,844,1);
  let y = 0;
  cam.reset({ x: 0, y }, 1);
  for (let i = 0; i < 40; i++) { y += 30; cam.tick({ x: 0, y }, { x: 0, y: 1800 }, false, true, null, 0, 1); if (i % 10 === 9) rec(`D/t${i}`, cam); }
}

// E) a lateral dash: catches the horizontal cap.
{
  const cam = createCamera(); cam.resize(1280,720,1);
  let x = 0;
  cam.reset({ x, y: 0 }, 1);
  for (let i = 0; i < 30; i++) { x += 42; cam.tick({ x, y: 0 }, { x: 2520, y: 0 }, false, true, null, 0, 1); if (i % 10 === 9) rec(`E/t${i}`, cam); }
}

// F) resize must never reposition.
{
  const cam = createCamera(); cam.resize(1280,720,1);
  cam.reset({ x: 50, y: -900 }, 1);
  for (let i = 0; i < 20; i++) cam.tick({ x: 50, y: -900 }, { x: 0, y: 0 }, false, true, null, 0, 1);
  rec('F/before', cam);
  cam.resize(390,844,1); rec('F/afterResize', cam);
}

// G) real runs: sample the frame every 20 ticks over 3 seeds.
for (const seed of [7, 42, 99]) {
  const run = createRun(seed, () => {});
  const cam = createCamera(); cam.resize(390,844,1);
  cam.reset(run.world.player.position, 1);
  cam.setFieldScale(1.6);
  for (let f = 0; f < 300; f++) {
    run.tick(1/60); frameRun(cam, run, true);
    if (f % 60 === 59) rec(`G/seed${seed}/f${f}`, cam);
  }
}
console.log(JSON.stringify(out, null, 0));
