#!/usr/bin/env node
/**
 * MindSpace end-to-end test runner.
 *
 * Usage:
 *   node tests/e2e/run.mjs                 # run every suite
 *   node tests/e2e/run.mjs --suite=cards   # run selected suites (comma separated)
 *
 * Each suite launches its own Electron instance against a fresh temporary directory, so tests
 * never touch real projects, settings or recent lists. Run `npm run build` first (or use
 * `npm run test:e2e`, which builds and then runs this file).
 */
import { cleanupEnvs, getTotals, record, startSuite } from './lib.mjs';

const SUITES = [
  ['cards', './suites/cards.mjs'],
  ['edges', './suites/edges.mjs'],
  ['groups-images', './suites/groups-images.mjs'],
  ['canvas-tools', './suites/canvas-tools.mjs'],
  ['project', './suites/project.mjs'],
  ['export', './suites/export.mjs'],
];

let filter = null;
for (const arg of process.argv.slice(2)) {
  if (arg.startsWith('--suite=')) filter = arg.slice('--suite='.length).split(',').map((s) => s.trim()).filter(Boolean);
}
const selected = SUITES.filter(([id]) => !filter || filter.includes(id));
if (selected.length === 0) {
  console.error(`No matching suite. Available: ${SUITES.map(([id]) => id).join(', ')}`);
  process.exit(2);
}

const startedAt = Date.now();
for (const [id, file] of selected) {
  const mod = await import(file);
  startSuite(mod.title);
  const failedBefore = getTotals().failed;
  try {
    await mod.run();
  } catch (err) {
    record(false, `suite crashed before finishing (${id})`);
    console.error(err);
  }
  // Green suites remove their temporary environments right away; failed suites keep theirs for inspection.
  if (getTotals().failed === failedBefore) cleanupEnvs();
}

const totals = getTotals();
const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
console.log('\n=== SUMMARY ===');
console.log(`Suites: ${selected.map(([id]) => id).join(', ')}`);
console.log(`Assertions: ${totals.passed} passed, ${totals.failed} failed (${seconds}s)`);
if (totals.failures.length > 0) {
  console.log('\nFailures:');
  for (const f of totals.failures) console.log(`  - ${f}`);
}
process.exit(totals.failed > 0 ? 1 : 0);
