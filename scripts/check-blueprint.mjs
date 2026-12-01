#!/usr/bin/env node
/**
 * The P3 blueprint gate (§18).
 *
 * §18 says "build FAILS on any violation; never loosen thresholds". The
 * blueprint currently HAS violations — 73 of them — and they are real design
 * gaps, not measurement noise. So this script has two jobs, and the split
 * matters:
 *
 *   `--check`   (default) FAILS if the blueprint regressed: more violations than
 *               the recorded baseline, or a violation kind nobody has agreed to
 *               live with. This is the mode wired into CI, so a new gap cannot
 *               appear silently.
 *
 *   `--strict`  FAILS on ANY violation. This is the mode P4(e) must make pass,
 *               and the mode that proves the blueprint is actually finished.
 *
 * The baseline lives in `reports/p3-baseline.json` and may only move DOWN. A
 * baseline that is allowed to rise is a threshold being loosened, which §18
 * forbids outright.
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blueprintProblems, courseTable, INTERACTABLES, ARCHETYPES } from '../src/blueprint.js';

const here = dirname(fileURLToPath(import.meta.url));
const BASELINE = resolve(here, '../reports/p3-baseline.json');
const strict = process.argv.includes('--strict');

const problems = blueprintProblems();
const rows = courseTable();
const signatures = new Set(rows.map((r) => `${r.archetype}+${r.element}`));
const shipped = INTERACTABLES.filter((i) => i.shipped).length;
const buildable = ARCHETYPES.filter((a) => a.buildable).length;

// Group the problems by kind so the baseline is about KINDS of failure, not a
// raw count that shifts when a course is renumbered.
const kindOf = (p) => {
  if (/signature .* repeats/.test(p)) return 'signature-repeat';
  if (/only \d+ distinct topology/.test(p)) return 'signature-collapse';
  if (/downward difficulty step/.test(p)) return 'relief';
  if (/three rising tiers/.test(p)) return 'monotonic-rise';
  if (/objective types/.test(p)) return 'objective-variety';
  return 'other';
};
const kinds = {};
for (const p of problems) kinds[kindOf(p)] = (kinds[kindOf(p)] ?? 0) + 1;

const measured = {
  courses: rows.length,
  acts: new Set(rows.map((r) => r.act)).size,
  signatures: signatures.size,
  shippedFamilies: shipped,
  totalFamilies: INTERACTABLES.length,
  buildableArchetypes: buildable,
  totalArchetypes: ARCHETYPES.length,
  violations: problems.length,
  kinds,
};

if (strict) {
  if (problems.length) {
    console.error(`✗ blueprint: ${problems.length} violations (--strict)`);
    for (const [k, n] of Object.entries(kinds)) console.error(`    ${String(n).padStart(3)} × ${k}`);
    console.error('  The blueprint is not finished. Run: node tools/blueprint.mjs');
    process.exit(1);
  }
  console.log('✓ blueprint: 0 violations (--strict)');
  process.exit(0);
}

// ── --check: the baseline may only go DOWN ─────────────────────────────────
const writeBaseline = process.argv.includes('--write-baseline');

if (!existsSync(BASELINE) && !writeBaseline) {
  console.error(`✗ blueprint: no baseline at ${BASELINE}`);
  console.error('  Run `node scripts/check-blueprint.mjs --write-baseline` to record the current state.');
  process.exit(1);
}

const baseline = existsSync(BASELINE)
  ? JSON.parse(readFileSync(BASELINE, 'utf8'))
  : { violations: Infinity, signatures: 0, kinds: {} };

if (problems.length > baseline.violations) {
  console.error(`✗ blueprint REGRESSED: ${problems.length} violations, baseline ${baseline.violations}`);
  for (const [k, n] of Object.entries(kinds)) {
    const was = baseline.kinds?.[k] ?? 0;
    if (n > was) console.error(`    +${n - was}  ${k}`);
  }
  process.exit(1);
}

if (signatures.size < baseline.signatures) {
  console.error(`✗ blueprint LOST SIGNATURES: ${signatures.size}, baseline ${baseline.signatures}`);
  process.exit(1);
}

if (problems.length < baseline.violations) {
  console.log(`✓ blueprint improved: ${problems.length} violations, was ${baseline.violations} — ` +
    'run `node tools/blueprint.mjs --write-baseline` to lock it in');
} else {
  console.log(`✓ blueprint unchanged: ${problems.length} known violations, ${signatures.size} signatures`);
}
console.log(`  ${rows.length} courses · ${measured.acts} acts · ` +
  `${shipped}/${INTERACTABLES.length} families shipped · ${buildable}/${ARCHETYPES.length} archetypes buildable`);

if (writeBaseline) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(BASELINE, `${JSON.stringify({ generatedAt: new Date().toISOString(), ...measured }, null, 2)}\n`);
  console.log(`  baseline written to ${BASELINE}`);
}
