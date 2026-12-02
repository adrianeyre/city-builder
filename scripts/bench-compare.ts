/**
 * Compares benchmark results with a baseline (normally the base branch, measured in the same CI
 * job) and fails on a significant regression. Prints a Markdown table and appends it to the
 * GitHub Actions job summary so results are visible in CI.
 *
 *   node scripts/bench-compare.ts <current.json> [baseline.json]
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

interface BenchResult {
  name: string;
  medianMs: number;
  p95Ms: number;
  samples: number;
  budgetMs?: number;
}

/** A benchmark regresses when it is this much slower than the baseline... */
const MAX_SLOWDOWN = 1.5;
/** ...and slower by at least this much in absolute terms (filters out noise on tiny numbers). */
const MIN_ABSOLUTE_MS = 0.05;

const [currentPath, baselinePath] = process.argv.slice(2);
if (!currentPath) {
  console.error('Usage: node scripts/bench-compare.ts <current.json> [baseline.json]');
  process.exit(2);
}

const read = (path: string): BenchResult[] =>
  JSON.parse(readFileSync(path, 'utf8')) as BenchResult[];
const current = read(currentPath);
const baseline =
  baselinePath && existsSync(baselinePath)
    ? new Map(read(baselinePath).map((r) => [r.name, r]))
    : null;

const fmt = (ms: number): string =>
  ms < 1 ? `${(ms * 1000).toFixed(1)} µs` : `${ms.toFixed(2)} ms`;
const failures: string[] = [];
const rows = current.map((r) => {
  const base = baseline?.get(r.name);
  let change = 'new';
  let status = '✅';
  if (base) {
    const ratio = r.medianMs / base.medianMs;
    change = `${ratio >= 1 ? '+' : ''}${((ratio - 1) * 100).toFixed(1)}%`;
    if (ratio > MAX_SLOWDOWN && r.medianMs - base.medianMs > MIN_ABSOLUTE_MS) {
      status = '❌ regression';
      failures.push(`${r.name}: ${fmt(base.medianMs)} → ${fmt(r.medianMs)} (${change})`);
    }
  }
  if (r.budgetMs !== undefined && r.medianMs >= r.budgetMs) {
    status = '❌ over budget';
    failures.push(`${r.name}: ${fmt(r.medianMs)} exceeds the ${fmt(r.budgetMs)} budget`);
  }
  return `| ${r.name} | ${fmt(r.medianMs)} | ${fmt(r.p95Ms)} | ${base ? fmt(base.medianMs) : '–'} | ${change} | ${r.budgetMs === undefined ? '–' : fmt(r.budgetMs)} | ${status} |`;
});

const table = [
  '### Simulation benchmarks',
  '',
  baseline
    ? 'Compared with the base branch, measured on the same runner.'
    : 'No baseline available for comparison.',
  '',
  '| Benchmark | Median | p95 | Baseline median | Change | Budget | Status |',
  '| --- | --- | --- | --- | --- | --- | --- |',
  ...rows,
  '',
  `A regression is a median more than ${Math.round((MAX_SLOWDOWN - 1) * 100)}% and ${fmt(MIN_ABSOLUTE_MS)} slower than the baseline.`,
  '',
].join('\n');

console.log(table);
if (process.env['GITHUB_STEP_SUMMARY']) appendFileSync(process.env['GITHUB_STEP_SUMMARY'], table);

if (failures.length > 0) {
  console.error(`\nBenchmark check failed:\n${failures.map((f) => `  - ${f}`).join('\n')}`);
  process.exit(1);
}
