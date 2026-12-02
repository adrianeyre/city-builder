/**
 * Checks the built site in `dist/` against the PRD §6.4 load budgets (see
 * `docs/performance-budget.md`): fails when the first load passes 5 MB transferred or all assets
 * pass the total budget (`TOTAL_BUDGET`), and prints what it measured. Run as `pnpm budgets` after `pnpm build`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { budgetFailures, formatReport, measure, mb, type DistFile } from './lib/budgets.ts';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

const files: DistFile[] = listFiles(DIST).map((path) => ({
  path: relative(DIST, path).split(sep).join('/'),
  bytes: readFileSync(path),
}));

const result = measure(files);
console.log(formatReport(result));

console.log('\nAtlas pages');
const pages = files
  .filter((f) => /^atlas\/(atlas|view[123])@.*\.json$/.test(f.path))
  .sort((a, b) => a.path.replace('.json', '').localeCompare(b.path.replace('.json', '')));
for (const file of pages) {
  const meta = (
    JSON.parse(new TextDecoder().decode(file.bytes)) as {
      meta: { size: { w: number; h: number } };
    }
  ).meta;
  const base = file.path.replace(/\.json$/, '');
  const size = (ext: string): string => {
    const image = files.find((f) => f.path === `${base}.${ext}`);
    return image ? mb(image.bytes.length) : '-';
  };
  console.log(
    `  ${base.replace('atlas/', '').padEnd(12)} ${`${meta.size.w}x${meta.size.h}`.padStart(9)}  WebP ${size('webp')}  KTX2 ${size('ktx2')}`,
  );
}

const failures = budgetFailures(result);
for (const failure of failures) console.error(`\nBudget exceeded: ${failure}`);
process.exitCode = failures.length > 0 ? 1 : 0;
