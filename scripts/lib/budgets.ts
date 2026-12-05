/** Pure parts of `scripts/check-budgets.ts`: what counts towards each budget, and the report. */
import { gzipSync } from 'node:zlib';

/**
 * PRD §6.4 set the first playable screen under 5 MB transferred, using 1x sprites. The 50 Buildings
 * added with the 3D tool menu put 1.8 MB more art in the 1x atlas, so it was raised to 6.5 MB
 * rather than lowering the quality of the renders (see the performance budget). The 50 more after
 * them put another 2.8 MB in, and it was raised again, to 9.5 MB. The 21 more power plants and
 * water pumps put 1 MB more in, and it was raised to 10.5 MB. The hundred more road vehicles
 * (`uk_fleet_more`), each drawn heading four ways, put about 0.7 MB more in, and it was raised to
 * 11 MB. The ten attraction venues and the 105 more road vehicles (100 plus five hypercars), each
 * drawn four ways, put about 1.2 MB more in (12.18 MB), and it was raised to 12.5 MB.
 */
export const FIRST_LOAD_BUDGET = 12.5 * 1024 * 1024;
/**
 * Every file the site ships. PRD §6.4 set about 50 MB; camera rotation (ADR-0010) adds an atlas per
 * turned view, at 1x and 2x and in both formats, which roughly doubles it. No player downloads all
 * of it: one format only, and a view's atlas only when they turn to it (see the performance budget).
 * The 50 Buildings added with the 3D tool menu, rendered from all four sides at 1x and 2x, took it
 * from 110 MB to 170 MB, the 50 more after them from 170 MB to 260 MB, and the 21 power plants and
 * water pumps after those from 260 MB to 290 MB. The ten attraction venues and 105 more road
 * vehicles took it to 313.5 MB, and it was raised to 320 MB.
 */
export const TOTAL_BUDGET = 320 * 1024 * 1024;

/**
 * Explore (ADR-0014) downloads its own code (Three.js and the 3D scene, the `explore-*` chunks), the
 * texture transcoder, and the GLB models and their manifest, only when the player explores. It is
 * never part of the first load and has a budget of its own; a visit fetches only the models its
 * city uses. Raised from 90 MB to 115 MB for the street-level detail on every model (window
 * frames and bars, roof coverings, leaf clusters, profiled kerbs and rails): about 15 MB more.
 * Then to 210 MB for the high-quality pass: rebuilt vehicles with distance copies (about 9 MB),
 * people, bikes and animals in 85 Buildings (about 16 MB), and the Explorer's new bodies, hair
 * and 109 more choices (about 67 MB, one file per style and build, of which a visit fetches
 * only the Figure, hair and Outfit worn). Then to 220 MB for the street-level pass on every
 * placeable Building, the fleet vehicles that only stand at Buildings (about 4 MB) and the 12
 * emergency vehicles (about 3.5 MB), which together came to 212 MB. Then to 245 MB for the
 * hundred more road vehicles with their distance copies (about 24 MB, 237 MB in all); a visit
 * fetches only the ones its streets show. Then to 335 MB for people built from the MakeHuman base
 * mesh (ADR-0019) and 100 more things to wear: skinned bodies with detailed faces, hair grown on
 * each Figure's scalp (with its cut-down copy for under hats) and clothes fitted to each build
 * (about 87 MB, 325 MB in all); a visit still fetches only the Figure, hair and Outfit worn.
 * Then to 375 MB for the ten attraction venues (tanks, rocket, balloons, boats, dodgems, quads,
 * biplanes, monster trucks, ride cars), the racecourse's drivable motorhomes and horse van, and the
 * 105 more road vehicles with their distance copies (about 37 MB, 362 MB in all); a visit still
 * fetches only the models its city uses.
 */
export const EXPLORE_BUDGET = 375 * 1024 * 1024;

/** Files that only Explore downloads. */
export function isExplore(path: string): boolean {
  return (
    /^explore\//.test(path) ||
    /^assets\/explore(-[\w-]+)?-[\w-]+\.js$/.test(path) ||
    /^assets\/basis_transcoder-[\w-]+\.(js|wasm)$/.test(path)
  );
}

export interface DistFile {
  /** Path relative to `dist/`, with forward slashes. */
  readonly path: string;
  readonly bytes: Uint8Array;
}

/** Text files go over the wire gzip-compressed (GitHub Pages compresses them); images do not. */
export function isText(path: string): boolean {
  return /\.(html|js|mjs|css|json|svg|txt|xml|webmanifest|map)$/.test(path);
}

/** Bytes sent for a file: gzip size for text, raw size for everything else. */
export function transferSize(file: DistFile): number {
  return isText(file.path) ? gzipSync(file.bytes, { level: 9 }).length : file.bytes.length;
}

/** Local scripts, stylesheets and module preloads that `index.html` loads, as written there. */
export function entryUrls(html: string): string[] {
  const urls: string[] = [];
  for (const tag of html.match(/<(script|link)\b[^>]*>/g) ?? []) {
    const isScript = tag.startsWith('<script');
    const rel = /\brel="([^"]*)"/.exec(tag)?.[1] ?? '';
    if (!isScript && !/\b(stylesheet|modulepreload)\b/.test(rel)) continue;
    const url = /\b(?:src|href)="([^"]+)"/.exec(tag)?.[1];
    if (url && !/^(https?:)?\/\//.test(url)) urls.push(url);
  }
  return urls;
}

/** The dist file a URL from `index.html` points at, whatever base path the build used. */
export function resolveUrl(url: string, paths: readonly string[]): string | undefined {
  const clean = url.split(/[?#]/)[0]!.replace(/^\.?\//, '');
  return paths.find((p) => clean === p || clean.endsWith(`/${p}`));
}

export interface Group {
  readonly label: string;
  readonly files: readonly string[];
  readonly bytes: number;
}

export interface Measurement {
  /** What the first load sends, group by group. */
  readonly firstLoad: readonly Group[];
  readonly firstLoadBytes: number;
  /** Every shipped file except source maps (players never download those). */
  readonly totalBytes: number;
  readonly sourceMapBytes: number;
  /** Explore's files (raw), loaded only when exploring: code and transcoder, GLB models, manifest. */
  readonly explore: {
    readonly codeBytes: number;
    readonly modelBytes: number;
    readonly models: number;
    readonly otherBytes: number;
    readonly totalBytes: number;
  };
}

const ATLAS_1X = /^atlas\/atlas@1x(-\d+)?\.(json|webp|ktx2)$/;

/**
 * Measures `dist/`. The first load is `index.html`, every built JS and CSS file but Explore's (the
 * entry, the chunks Pixi loads at start-up and the simulation worker; counting them all errs on
 * the safe side), the
 * 1x atlas JSON, and the larger of the two ways to get the 1x images: WebP, or KTX2 plus the
 * transcoder that reads it.
 */
export function measure(files: readonly DistFile[]): Measurement {
  const sizes = new Map(files.map((f) => [f.path, transferSize(f)]));
  const paths = files.map((f) => f.path);
  const group = (label: string, list: readonly string[]): Group => ({
    label,
    files: list,
    bytes: list.reduce((sum, p) => sum + (sizes.get(p) ?? 0), 0),
  });

  const html = files.find((f) => f.path === 'index.html');
  if (!html) throw new Error('dist/index.html is missing; run `pnpm build` first');
  const entry = entryUrls(new TextDecoder().decode(html.bytes))
    .map((url) => resolveUrl(url, paths))
    .filter((p): p is string => p !== undefined);
  const code = paths.filter(
    (p) => /^assets\/.*\.(js|css)$/.test(p) && !entry.includes(p) && !isExplore(p),
  );
  const atlas = paths.filter((p) => ATLAS_1X.test(p));
  const transcoder = paths.filter((p) => /^atlas\/libktx\.(js|wasm)$/.test(p));
  const webp = group(
    '1x atlas images (WebP)',
    atlas.filter((p) => p.endsWith('.webp')),
  );
  const ktx2 = group('1x atlas images (KTX2 + transcoder)', [
    ...atlas.filter((p) => p.endsWith('.ktx2')),
    ...transcoder,
  ]);

  const firstLoad = [
    group('index.html and what it loads', ['index.html', ...entry]),
    group('Other JS chunks and the worker', code),
    group(
      '1x atlas JSON',
      atlas.filter((p) => p.endsWith('.json')),
    ),
    ktx2.files.length > 0 && ktx2.bytes > webp.bytes ? ktx2 : webp,
  ];
  const isMap = (p: string): boolean => p.endsWith('.map');
  const explore = files.filter((f) => !isMap(f.path) && isExplore(f.path));
  const sum = (list: readonly DistFile[]): number => list.reduce((s, f) => s + f.bytes.length, 0);
  const models = explore.filter((f) => f.path.endsWith('.glb'));
  const exploreCode = explore.filter((f) => f.path.startsWith('assets/'));
  return {
    firstLoad,
    firstLoadBytes: firstLoad.reduce((sum, g) => sum + g.bytes, 0),
    totalBytes: sum(files.filter((f) => !isMap(f.path) && !isExplore(f.path))),
    sourceMapBytes: sum(files.filter((f) => isMap(f.path))),
    explore: {
      codeBytes: sum(exploreCode),
      modelBytes: sum(models),
      models: models.length,
      otherBytes: sum(explore) - sum(models) - sum(exploreCode),
      totalBytes: sum(explore),
    },
  };
}

/** Budget failures, as messages (empty when within budget). */
export function budgetFailures(m: Measurement): string[] {
  const failures: string[] = [];
  if (m.firstLoadBytes > FIRST_LOAD_BUDGET)
    failures.push(
      `First load is ${mb(m.firstLoadBytes)}, over the ${mb(FIRST_LOAD_BUDGET)} budget`,
    );
  if (m.totalBytes > TOTAL_BUDGET)
    failures.push(`Total assets are ${mb(m.totalBytes)}, over the ${mb(TOTAL_BUDGET)} budget`);
  if (m.explore.totalBytes > EXPLORE_BUDGET)
    failures.push(
      `Explore's files are ${mb(m.explore.totalBytes)}, over the ${mb(EXPLORE_BUDGET)} budget`,
    );
  return failures;
}

/** A size for people: KiB below a tenth of a megabyte, MB (MiB) above. */
export function mb(bytes: number): string {
  const mib = bytes / (1024 * 1024);
  return mib < 0.1 ? `${(bytes / 1024).toFixed(0)} KiB` : `${mib.toFixed(2)} MB`;
}

/** A plain-text table of the measurement. */
export function formatReport(m: Measurement): string {
  const rows: [string, string, string][] = [
    ...m.firstLoad.map((g): [string, string, string] => [
      `  ${g.label} (${g.files.length} files)`,
      mb(g.bytes),
      '',
    ]),
    ['First load (gzip for text)', mb(m.firstLoadBytes), mb(FIRST_LOAD_BUDGET)],
    ['Total assets (raw, no source maps)', mb(m.totalBytes), mb(TOTAL_BUDGET)],
    ['Source maps (not downloaded by players)', mb(m.sourceMapBytes), ''],
    ['Explore only, never in the first load:', '', ''],
    ['  Explore code (Three.js, the 3D scene, texture transcoder)', mb(m.explore.codeBytes), ''],
    [`  GLB models (${m.explore.models} files)`, mb(m.explore.modelBytes), ''],
    ['  GLB manifest', mb(m.explore.otherBytes), ''],
    ['Explore total (raw)', mb(m.explore.totalBytes), mb(EXPLORE_BUDGET)],
  ];
  const header: [string, string, string] = ['Measure', 'Size', 'Budget'];
  const widths = [0, 1, 2].map((i) => Math.max(...[header, ...rows].map((r) => r[i]!.length)));
  const line = (r: readonly string[]): string =>
    `${r[0]!.padEnd(widths[0]!)}  ${r[1]!.padStart(widths[1]!)}  ${r[2]!.padStart(widths[2]!)}`;
  return [line(header), line(widths.map((w) => '-'.repeat(w))), ...rows.map(line)].join('\n');
}
