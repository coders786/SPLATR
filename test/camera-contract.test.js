/**
 * THE CAMERA CONTRACT — spec §7, enforced.
 *
 * These assertions existed only as a script during the investigation, which is
 * how a 19%-cropped course survived: nothing failed when the framing broke. A
 * gate that is not a test is a gate that only runs when someone remembers.
 *
 * Every number here is measured on the REAL camera and the REAL physics, via
 * `tools/harness.mjs` — the same harness the reports cite.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleCamera, safeZoneAudit, courseFraming, determinismReport } from '../tools/harness.mjs';

const VIEWPORTS = [[1920, 1080], [1366, 768], [1024, 768], [844, 390], [390, 844]];

test('CM3: no course geometry is ever under the HUD, at any viewport', () => {
  for (const [width, height] of VIEWPORTS) {
    const audit = safeZoneAudit({ ticks: 480, width, height });
    assert.equal(audit.ok, true,
      `${width}x${height}: ${audit.hits} overlaps, worst ${audit.worstAreaPx}px² `
      + `(${audit.sample[0]?.piece} at tick ${audit.sample[0]?.tick})`);
  }
});

test('CM1: on a viewport that can hold the course, it shows ALL of it', () => {
  // 1920x1080 is wide enough for a 2752 px route at a legible scale, so there is
  // no excuse for cropping it. Before the fix this was 0.814 — the goal end was
  // off screen — because a deadzone stopped the lens 186 px short and a
  // shadowed `pad` had made the held-course branch unreachable.
  const framed = courseFraming({ width: 1920, height: 1080 });
  assert.ok(framed.visibleFraction.x >= 0.99, `only ${framed.visibleFraction.x} of the route is visible`);
  assert.ok(framed.visibleFraction.y >= 0.99, `only ${framed.visibleFraction.y} of the route is visible`);
});

test('CM2: a viewport too narrow to hold the course scrolls it instead', () => {
  // The other half of the contract: a phone cannot fit a 2752 px line, so the
  // camera must travel along the route rather than pretend to hold it. The
  // measured scroll ratio is what proves the route is longer than the frame.
  const portrait = courseFraming({ width: 390, height: 844 });
  assert.ok(portrait.scrollRatio >= 1.5, `scroll ratio ${portrait.scrollRatio} — the camera is not travelling`);
});

test('the floor does not move on screen while the cube is grounded', () => {
  for (const [width, height] of [[1920, 1080], [1366, 768], [390, 844]]) {
    const sample = sampleCamera({ ticks: 600, width, height });
    assert.ok(sample.floorSigma <= 0.5,
      `${width}x${height}: floor sigma ${sample.floorSigma.toFixed(3)} px exceeds the 0.5 px gate`);
  }
});

test('the run is deterministic, so a measured par means something', () => {
  const report = determinismReport({ ticks: 180, script: [{ tick: 5, do: (run) => run.dash({ x: 1, y: -0.4, power: 1 }) }] });
  assert.equal(report.ok, true, `diverged at tick ${report.firstDivergence}`);
});
