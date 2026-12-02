import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  budgetFailures,
  entryUrls,
  EXPLORE_BUDGET,
  FIRST_LOAD_BUDGET,
  formatReport,
  isText,
  measure,
  resolveUrl,
  TOTAL_BUDGET,
  transferSize,
  type DistFile,
  type Measurement,
} from '../../scripts/lib/budgets';

const HTML = `<!doctype html><html><head>
<link rel="icon" href="/favicon.ico" />
<link rel="manifest" href="/site.webmanifest" />
<link rel="preconnect" href="https://fonts.example.com" />
<script type="application/ld+json">{}</script>
<script type="module" crossorigin src="/pr-preview/pr-7/assets/index-abc.js"></script>
<link rel="modulepreload" href="/pr-preview/pr-7/assets/vendor-def.js">
<link rel="stylesheet" crossorigin href="/pr-preview/pr-7/assets/index-ghi.css">
<script src="https://cdn.example.com/x.js"></script>
</head></html>`;

const file = (path: string, size: number, fill = 0): DistFile => ({
  path,
  bytes: new Uint8Array(size).fill(fill),
});

describe('transfer sizes', () => {
  it('treats code, markup and data as text, and images and wasm as binary', () => {
    for (const p of ['index.html', 'a.js', 'a.css', 'atlas/atlas@1x.json', 'icon.svg'])
      expect(isText(p), p).toBe(true);
    for (const p of ['a.webp', 'a.ktx2', 'a.png', 'atlas/libktx.wasm'])
      expect(isText(p), p).toBe(false);
  });

  it('counts text gzip-compressed and binaries raw', () => {
    const text = file('a.js', 10_000, 65);
    expect(transferSize(text)).toBe(gzipSync(text.bytes, { level: 9 }).length);
    expect(transferSize(text)).toBeLessThan(10_000);
    expect(transferSize(file('a.webp', 10_000, 65))).toBe(10_000);
  });
});

describe('index.html entry points', () => {
  it('finds local scripts, module preloads and stylesheets only', () => {
    expect(entryUrls(HTML)).toEqual([
      '/pr-preview/pr-7/assets/index-abc.js',
      '/pr-preview/pr-7/assets/vendor-def.js',
      '/pr-preview/pr-7/assets/index-ghi.css',
    ]);
  });

  it('maps URLs to dist files whatever the base path', () => {
    const paths = ['index.html', 'assets/index-abc.js'];
    expect(resolveUrl('/pr-preview/pr-7/assets/index-abc.js', paths)).toBe('assets/index-abc.js');
    expect(resolveUrl('/assets/index-abc.js?v=1', paths)).toBe('assets/index-abc.js');
    expect(resolveUrl('./assets/index-abc.js', paths)).toBe('assets/index-abc.js');
    expect(resolveUrl('/assets/missing.js', paths)).toBeUndefined();
  });
});

describe('measure', () => {
  const dist = (ktx2Bytes: number): DistFile[] => [
    { path: 'index.html', bytes: new TextEncoder().encode(HTML) },
    file('assets/index-abc.js', 5000, 1),
    file('assets/vendor-def.js', 3000, 2),
    file('assets/index-ghi.css', 1000, 3),
    file('assets/sim.worker-xyz.js', 2000, 4),
    file('assets/index-abc.js.map', 90_000),
    file('favicon.ico', 400),
    file('atlas/atlas@1x.json', 800, 5),
    file('atlas/atlas@1x.webp', 1000),
    file('atlas/atlas@1x.ktx2', ktx2Bytes),
    file('atlas/libktx.js', 300, 6),
    file('atlas/libktx.wasm', 200),
    file('atlas/atlas@2x.json', 900, 7),
    file('atlas/atlas@2x.webp', 4000),
    file('atlas/atlas@2x.ktx2', 3000),
  ];
  const labels = (m: Measurement): string[] => m.firstLoad.map((g) => g.label);
  const group = (m: Measurement, prefix: string) =>
    m.firstLoad.find((g) => g.label.startsWith(prefix))!;

  it('counts index.html, all code, the 1x JSON and the larger way to get the 1x images', () => {
    const m = measure(dist(600));
    expect(group(m, 'index.html').files).toEqual([
      'index.html',
      'assets/index-abc.js',
      'assets/vendor-def.js',
      'assets/index-ghi.css',
    ]);
    expect(group(m, 'Other JS').files).toEqual(['assets/sim.worker-xyz.js']);
    expect(group(m, '1x atlas JSON').files).toEqual(['atlas/atlas@1x.json']);
    // KTX2 (600) plus the transcoder (200 raw wasm and the gzipped js) is under WebP's 1000.
    expect(labels(m)).toContain('1x atlas images (WebP)');
    expect(m.firstLoad.flatMap((g) => g.files)).not.toContain('atlas/atlas@2x.webp');
    expect(m.firstLoadBytes).toBe(m.firstLoad.reduce((s, g) => s + g.bytes, 0));
  });

  it('counts KTX2 and its transcoder when that path is larger', () => {
    const m = measure(dist(5000));
    expect(group(m, '1x atlas images').files).toEqual([
      'atlas/atlas@1x.ktx2',
      'atlas/libktx.js',
      'atlas/libktx.wasm',
    ]);
  });

  it('totals raw sizes without source maps', () => {
    const files = dist(600);
    const m = measure(files);
    const all = files.reduce((s, f) => s + f.bytes.length, 0);
    expect(m.sourceMapBytes).toBe(90_000);
    expect(m.totalBytes).toBe(all - 90_000);
  });

  it('keeps Explore (its code and transcoder, GLBs and manifest) out of the first load and the total', () => {
    const files = [
      ...dist(600),
      file('assets/explore-three-q1w2.js', 7000, 8),
      file('assets/explore-e3r4.js', 3000, 9),
      file('explore/manifest.json', 500, 10),
      file('explore/models/buildings/house_l1_1x1_a.glb', 20_000),
      file('explore/models/buildings/house_l1_1x1_a.lod.glb', 4000),
      file('assets/basis_transcoder-Ab12.wasm', 1500),
    ];
    const m = measure(files);
    const counted = m.firstLoad.flatMap((g) => g.files);
    expect(counted.some((p) => p.includes('explore'))).toBe(false);
    expect(m.totalBytes).toBe(measure(dist(600)).totalBytes);
    expect(m.explore).toEqual({
      codeBytes: 11_500,
      modelBytes: 24_000,
      models: 2,
      otherBytes: 500,
      totalBytes: 36_000,
    });
    expect(formatReport(m)).toContain('GLB models (2 files)');
  });

  it('needs index.html', () => {
    expect(() => measure([file('a.js', 1)])).toThrow(/index.html/);
  });
});

describe('budgets', () => {
  const base: Measurement = {
    firstLoad: [],
    firstLoadBytes: 0,
    totalBytes: 0,
    sourceMapBytes: 0,
    explore: { codeBytes: 0, modelBytes: 0, models: 0, otherBytes: 0, totalBytes: 0 },
  };

  it('passes within budget, including exactly at it', () => {
    expect(
      budgetFailures({ ...base, firstLoadBytes: FIRST_LOAD_BUDGET, totalBytes: TOTAL_BUDGET }),
    ).toEqual([]);
  });

  it('fails past either budget', () => {
    expect(budgetFailures({ ...base, firstLoadBytes: FIRST_LOAD_BUDGET + 1 })).toHaveLength(1);
    expect(budgetFailures({ ...base, totalBytes: TOTAL_BUDGET + 1 })).toHaveLength(1);
    expect(
      budgetFailures({ ...base, explore: { ...base.explore, totalBytes: EXPLORE_BUDGET + 1 } }),
    ).toHaveLength(1);
    expect(
      budgetFailures({
        ...base,
        firstLoadBytes: 11.5 * 1024 * 1024,
        totalBytes: 300 * 1024 * 1024,
      }),
    ).toEqual([
      'First load is 11.50 MB, over the 11.00 MB budget',
      'Total assets are 300.00 MB, over the 290.00 MB budget',
    ]);
  });

  it('prints a table with the budgets', () => {
    const report = formatReport(measure([{ path: 'index.html', bytes: new Uint8Array(10) }]));
    expect(report).toMatch(/^Measure\s+Size\s+Budget/);
    expect(report).toContain('11.00 MB');
    expect(report).toContain('290.00 MB');
  });
});
