import test from 'node:test';
import assert from 'node:assert/strict';
import { createCamera, frameRun } from '../src/camera.js';

// ── THE LENS MUST NOT LURCH, AND A RESIZE MUST NOT MOVE IT ──────────────────
//
// Two bugs, both found by driving the camera directly rather than reading it:
//
// 1. STARTING A RUN MOVED THE FRAME THE WRONG WAY. Docked at `phase:'ready'`
//    the camera sat at one composition; the moment the player launched it
//    travelled ~68px AWAY from them before reversing and climbing. On screen
//    the cube dropped a third of the viewport and then raced back. The cause
//    was the hyper pin: it engages before the follow has committed, so its
//    target is still BEHIND the camera, and pulling onto it dragged the view
//    backwards. The pin's vertical pull is now gated to the direction of travel.
//
// 2. A RESIZE TELEPORTED THE FRAME. `resize()` called `snap(last, docked)`, and
//    `last` is the player's PREVIOUS-tick position -- so every URL-bar collapse
//    or rotation snapped the camera back to where the cube had been (measured
//    182 world px) and destroyed the interpolation pair at the same time.

test('the launch transition does not move the camera backwards', () => {
  // Docked framing puts the cube at 32% across; the flying frame puts it at
  // 48%. Swapping between them with a ternary made the camera travel AWAY from
  // the launch on the first moving tick: measured -608 -> -550 while the player
  // went up, so the cube dropped ~100px on screen. The framings now blend.
  const cam = createCamera();
  cam.resize(1280, 720);
  cam.reset({ x: 0, y: 0 }, 1, false);
  for (let i = 0; i < 12; i++) cam.tick({ x: 0, y: 0 }, { x: 0, y: 0 }, true, true, null, 0);
  const docked = cam.view(1).y;
  // The player launches upward. Position AND velocity must agree -- an earlier
  // version of this test passed `{y: -i*40}` with `{y: 2400}`, which is a cube
  // moving up while its own velocity says down. The camera correctly read the
  // velocity (that is the only way to anticipate), so the test was measuring a
  // contradiction it had invented.
  let worstBackward = 0;
  for (let i = 1; i <= 12; i++) {
    cam.tick({ x: 0, y: -i * 40 }, { x: 0, y: -2400 }, false, true, null, 0);
    worstBackward = Math.max(worstBackward, cam.view(1).y - docked);
  }
  // The launch must never push the camera the other way at all. Before the
  // fix this was +69px: the pin resolved 22% lower than the standing frame.
  assert.ok(
    worstBackward <= 1,
    `the camera moved ${worstBackward.toFixed(1)}px opposite to the launch; it should only ever move with it`,
  );
});

test('a resize never repositions the frame', () => {
  // ResizeObserver fires on every URL-bar collapse and rotation. This used to
  // `snap(last, docked)`, teleporting the camera to the player's PREVIOUS
  // position: measured 182 world px in one callback.
  const cam = createCamera();
  cam.resize(1280, 720);
  for (let i = 0; i < 60; i++) cam.tick({ x: i * 40, y: -i * 30 }, { x: 800, y: -600 }, false, true, null, 0);
  const before = cam.view(1);
  cam.resize(1280, 660);
  const after = cam.view(1);
  assert.ok(
    Math.hypot(after.x - before.x, after.y - before.y) < 1e-6,
    `resize moved the camera (${before.x.toFixed(1)},${before.y.toFixed(1)}) -> (${after.x.toFixed(1)},${after.y.toFixed(1)})`,
  );
});
