/**
 * Packs every sprite in `assets/sprites/` into texture atlases plus Pixi spritesheet JSON in
 * `public/atlas/`. Runs as part of `pnpm dev` and `pnpm build`; the output is never committed.
 *
 * The sprites are final art rendered in Blender from the private `city-builder-art` repo (ADR-0006,
 * ADR-0008): each frame is a pair of PNGs, `<name>@1x.png` and `<name>@2x.png`, both downscaled
 * from a 4x master. Two densities ship (PRD §6.4, decisions 21–23; ADR-0007):
 * - `atlas@1x.*`, loaded before first play;
 * - `atlas@2x.*` (plus `atlas@2x-1.*`, ... when it needs more than one page), streamed in after
 *   first play (`src/render/atlas.ts`);
 * - `view1@1x.*` to `view3@2x.*`: the Buildings and the plane rendered from the other three sides
 *   (frames ending `_r1` to `_r3`), loaded only when the player turns the map that way (ADR-0010);
 * - `people@1x.*` and `people@2x.*`: the people walking the pavements (frames under `people/`),
 *   streamed in after first play at the density the screen wants.
 *
 * Every page is written twice with the same frames: near-lossless WebP, and KTX2 holding Basis
 * Universal UASTC (Zstandard-supercompressed), encoded by the `ktx2-encoder` WASM build so CI needs
 * no system install. One JSON per page serves both images: `meta.image` names the WebP, and the
 * runtime asks for the `.ktx2` of the same name instead when the GPU can take it. A page is at most
 * 4096 px wide (every target GPU) and 3072 px tall (the WASM encoder's 12-megapixel limit).
 *
 * Sprites are anchored at the bottom corner of their footprint (art bible), which is the
 * bottom-centre of a square footprint's canvas; rectangular footprints get it from their size.
 *
 * The Pixi KTX2 transcoder (`libktx.js` and `.wasm`) is copied next to the atlases, so the site
 * serves it itself. Set `ATLAS_KTX2=off` to skip the KTX2 encode (the game then loads WebP).
 * Output is skipped when the sprites and this pipeline are unchanged since the last run.
 *
 * Pages are encoded in parallel, one worker thread per CPU core (`scripts/lib/encode-page.ts`; at
 * most `ATLAS_JOBS` if set): the encoders are single-threaded and the encode is nearly all the time.
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import sharp from 'sharp';
import {
  ATLAS_SCALES,
  atlasName,
  atlasOf,
  PEOPLE_ATLAS,
  pageBaseName,
  sheetJson,
} from './lib/atlas.ts';
import type { EncodeJob, EncodeResult } from './lib/encode-page.ts';
import { packPages, type PackResult } from './lib/pack.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'assets', 'sprites');
const OUT = join(ROOT, 'public', 'atlas');
const TRANSCODER = join(ROOT, 'node_modules', 'pixi.js', 'transcoders', 'ktx');
const STAMP = join(OUT, 'build-stamp.json');
/** No page side passes 4096 px, the texture size every target GPU supports. */
const MAX_WIDTH = 4096;
/** 4096 x 3072 is the most the WASM Basis encoder takes in one image (12 megapixels). */
const MAX_HEIGHT = 3072;
/** Padding at 1x; it scales with the density so 2x frames sit exactly where 1x frames would. */
const PADDING = 2;
const KTX2 = process.env['ATLAS_KTX2'] !== 'off';
const ENCODER = join(ROOT, 'scripts', 'lib', 'encode-page.ts');
/** Pages encoded at once; each holds a page's pixels and its encoder's buffers (about 1 GB). */
const JOBS = Math.max(1, Number(process.env['ATLAS_JOBS']) || Math.min(availableParallelism(), 8));

interface Raster {
  readonly name: string;
  readonly data: Buffer;
  readonly width: number;
  readonly height: number;
}

/** Every frame name: the path of its `@1x.png` under `assets/sprites/`, without the suffix. */
function listSprites(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return listSprites(path);
    return entry.name.endsWith('@1x.png') ? [path.slice(0, -'@1x.png'.length)] : [];
  });
}

/** The PNG of a frame at one density. */
const spriteFile = (base: string, scale: number): string => `${base}@${scale}x.png`;

/** A hash of everything the output depends on, to skip rebuilding an unchanged atlas. */
function inputHash(files: readonly string[]): string {
  const hash = createHash('sha256');
  const self = fileURLToPath(import.meta.url);
  const pipeline = [
    self,
    join(ROOT, 'scripts', 'lib', 'pack.ts'),
    join(ROOT, 'scripts', 'lib', 'atlas.ts'),
    ENCODER,
  ];
  for (const file of [...pipeline, ...files]) {
    hash.update(relative(ROOT, file));
    hash.update(readFileSync(file));
  }
  hash.update(readFileSync(join(ROOT, 'pnpm-lock.yaml')));
  hash.update(`ktx2=${KTX2}`);
  return hash.digest('hex');
}

async function rasterize(bases: readonly string[], scale: number): Promise<Raster[]> {
  return Promise.all(
    bases.map(async (base) => {
      const name = relative(SOURCE, base).split(sep).join('/');
      const file = spriteFile(base, scale);
      if (!existsSync(file)) throw new Error(`Sprite ${name} has no ${scale}x PNG (${file})`);
      const { data, info } = await sharp(readFileSync(file))
        .ensureAlpha()
        .png()
        .toBuffer({ resolveWithObject: true });
      return { name, data, width: info.width, height: info.height };
    }),
  );
}

/** Composites one page into straight-alpha RGBA pixels. */
async function composePage(page: PackResult, byName: Map<string, Raster>): Promise<Buffer> {
  return sharp({
    create: {
      width: page.width,
      height: page.height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(
      page.placements.map((p) => ({ input: byName.get(p.name)!.data, left: p.x, top: p.y })),
    )
    .raw()
    .toBuffer();
}

/** Worker threads encoding pages; `encode` waits for a free one, so few pages sit in memory. */
class EncoderPool {
  private readonly idle: Worker[] = [];
  private readonly waiting: ((worker: Worker) => void)[] = [];
  private readonly pending = new Map<number, (result: EncodeResult) => void>();
  private readonly running = new Set<Promise<void>>();
  private failure: Error | null = null;
  private readonly workers: Worker[] = [];
  private nextId = 0;

  constructor(size: number) {
    for (let i = 0; i < size; i++) {
      const worker = new Worker(ENCODER);
      worker.on('message', (result: EncodeResult) => {
        this.pending.get(result.id)?.(result);
        this.pending.delete(result.id);
        this.release(worker);
      });
      worker.on('error', (error) => {
        console.error(error);
        process.exit(1);
      });
      this.workers.push(worker);
      this.idle.push(worker);
    }
  }

  private release(worker: Worker): void {
    const next = this.waiting.shift();
    if (next) next(worker);
    else this.idle.push(worker);
  }

  private acquire(): Promise<Worker> {
    const worker = this.idle.pop();
    return worker ? Promise.resolve(worker) : new Promise((resolve) => this.waiting.push(resolve));
  }

  /**
   * Waits for a free worker, then starts encoding the page that `compose` makes (composed only
   * once a worker is free); `done` runs with the result. Resolves when the encode has started.
   */
  async encode(
    compose: () => Promise<Omit<EncodeJob, 'id'>>,
    done: (result: EncodeResult) => void,
  ): Promise<void> {
    const worker = await this.acquire();
    const job: EncodeJob = { ...(await compose()), id: this.nextId++ };
    const task = new Promise<void>((resolve) => {
      this.pending.set(job.id, (result) => {
        if (result.error)
          this.failure ??= new Error(`Encoding ${job.path} failed: ${result.error}`);
        else done(result);
        this.running.delete(task);
        resolve();
      });
    });
    this.running.add(task);
    worker.postMessage(job);
  }

  /** Waits for every page started so far; throws the first encode that failed. */
  async drain(): Promise<void> {
    while (this.running.size > 0) await Promise.all(this.running);
    if (this.failure) throw this.failure;
  }

  async close(): Promise<void> {
    await Promise.all(this.workers.map((w) => w.terminate()));
  }
}

const kib = (bytes: number): string => `${(bytes / 1024).toFixed(0)} KiB`;

async function buildScale(
  bases: readonly string[],
  scale: number,
  base: Raster[] | null,
  atlas: string,
  pool: EncoderPool,
) {
  const rasters = await rasterize(bases, scale);
  if (base) {
    // The 2x atlas swaps in for the 1x one at run time, so every frame must keep its logical size.
    const sizes = new Map(base.map((r) => [r.name, r]));
    for (const r of rasters) {
      const b = sizes.get(r.name)!;
      if (r.width !== b.width * scale || r.height !== b.height * scale) {
        throw new Error(
          `Sprite ${r.name} is ${r.width}x${r.height} at ${scale}x, not ${scale}x ${b.width}x${b.height}; re-export it from the art repo`,
        );
      }
    }
  }
  const pages = packPages(rasters, {
    maxWidth: MAX_WIDTH,
    maxHeight: MAX_HEIGHT,
    padding: PADDING * scale,
  });
  const byName = new Map(rasters.map((r) => [r.name, r]));
  for (const [index, page] of pages.entries()) {
    const name = pageBaseName(scale, index, atlas);
    const json = sheetJson(page, scale, index, pages.length, atlas);
    writeFileSync(join(OUT, `${name}.json`), JSON.stringify(json, null, 2));
    await pool.encode(
      async () => ({
        path: join(OUT, name),
        rgba: await composePage(page, byName),
        width: page.width,
        height: page.height,
        ktx2: KTX2,
      }),
      (result) => {
        let report = `${name}: ${page.placements.length} sprites, ${page.width}x${page.height}, WebP ${kib(result.webpBytes)}`;
        if (result.ktx2Bytes !== null) report += `, KTX2 ${kib(result.ktx2Bytes)}`;
        console.log(report);
      },
    );
  }
  return rasters;
}

async function main(): Promise<void> {
  const bases = listSprites(SOURCE).sort();
  const files = bases.flatMap((base) => ATLAS_SCALES.map((scale) => spriteFile(base, scale)));
  if (files.length === 0) throw new Error(`No sprites found in ${SOURCE}`);

  const hash = inputHash(files);
  if (existsSync(STAMP)) {
    const stamp = JSON.parse(readFileSync(STAMP, 'utf8')) as { hash?: string };
    if (stamp.hash === hash) {
      console.log('Atlas is up to date');
      return;
    }
  }

  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const pool = new EncoderPool(JOBS);
  // The unturned map's frames, then each turned view's extra renders in an atlas of its own (ADR-0010),
  // so the first load is the same however many views there are; the people on the pavements too.
  for (const atlas of [0, 1, 2, 3].map(atlasName).concat(PEOPLE_ATLAS)) {
    const group = bases.filter((b) => atlasOf(relative(SOURCE, b).split(sep).join('/')) === atlas);
    if (group.length === 0) continue;
    let base: Raster[] | null = null;
    for (const scale of ATLAS_SCALES) base = await buildScale(group, scale, base, atlas, pool);
  }
  await pool.drain();
  await pool.close();
  for (const file of ['libktx.js', 'libktx.wasm'])
    copyFileSync(join(TRANSCODER, file), join(OUT, file));
  writeFileSync(STAMP, JSON.stringify({ hash }, null, 2));
}

await main();
