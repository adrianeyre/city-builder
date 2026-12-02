/** A tiny, dependency-free benchmark harness with stable statistics (median and p95). */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface BenchResult {
  readonly name: string;
  readonly samples: number;
  readonly medianMs: number;
  readonly meanMs: number;
  readonly p95Ms: number;
  /** Optional budget the median must stay under (PRD §6.4). */
  readonly budgetMs?: number;
}

export interface BenchOptions {
  readonly warmup?: number;
  readonly minSamples?: number;
  readonly maxSamples?: number;
  readonly minTimeMs?: number;
  readonly budgetMs?: number;
}

export function bench(name: string, fn: () => void, options: BenchOptions = {}): BenchResult {
  const { warmup = 20, minSamples = 30, maxSamples = 2000, minTimeMs = 400 } = options;
  for (let i = 0; i < warmup; i++) fn();
  const times: number[] = [];
  const start = performance.now();
  while (
    times.length < maxSamples &&
    (times.length < minSamples || performance.now() - start < minTimeMs)
  ) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const pick = (q: number): number =>
    times[Math.min(times.length - 1, Math.floor(q * times.length))]!;
  return {
    name,
    samples: times.length,
    medianMs: pick(0.5),
    meanMs: times.reduce((s, t) => s + t, 0) / times.length,
    p95Ms: pick(0.95),
    ...(options.budgetMs === undefined ? {} : { budgetMs: options.budgetMs }),
  };
}

export const RESULTS_FILE = process.env['BENCH_OUTPUT'] ?? 'bench-results/current.json';

export function writeResults(results: readonly BenchResult[]): void {
  mkdirSync(dirname(RESULTS_FILE), { recursive: true });
  let existing: BenchResult[] = [];
  try {
    existing = JSON.parse(readFileSync(RESULTS_FILE, 'utf8')) as BenchResult[];
  } catch {
    // First suite to finish creates the file.
  }
  const merged = new Map([...existing, ...results].map((r) => [r.name, r]));
  writeFileSync(RESULTS_FILE, JSON.stringify([...merged.values()], null, 2));
}
