/**
 * Sprite atlas loading (PRD §6.4, ADR-0007). The game starts on the 1x atlas for a fast first
 * load, then streams the 2x atlas in the background after first play when the screen or the zoom
 * can show the extra detail, and swaps it into the live textures without a visible jump.
 *
 * Each atlas density ships as KTX2 (Basis UASTC, which the GPU keeps compressed) and as WebP, with
 * one spritesheet JSON per page naming the WebP image; the KTX2 image has the same name with a
 * `.ktx2` extension. `scripts/build-atlas.ts` writes them, and the Pixi KTX2 transcoder beside them.
 */
import {
  Assets,
  extensions,
  getSupportedCompressedTextureFormats,
  loadKTX2,
  setKTXTranscoderPath,
  Spritesheet,
  type SpritesheetData,
  type Texture,
} from 'pixi.js';

export type AtlasFormat = 'ktx2' | 'webp';

/** What the browser and renderer can do, as far as the atlas format is concerned. */
export interface AtlasCaps {
  /** GPU-compressed texture formats the renderer can sample, in Pixi's (WebGPU) names. */
  readonly compressedFormats: readonly string[];
  /** The KTX2 transcoder is WebAssembly running in a Web Worker. */
  readonly webAssembly: boolean;
  readonly workers: boolean;
}

/** GPU formats Pixi's KTX2 loader can transcode Basis UASTC into (all but RGBA32). */
const BASIS_TARGETS: readonly string[] = [
  'bc7-rgba-unorm',
  'astc-4x4-unorm',
  'etc2-rgba8unorm',
  'bc3-rgba-unorm',
];

/**
 * KTX2 when the renderer can transcode Basis to a GPU-compressed format, else WebP. Without one of
 * those formats Pixi would transcode KTX2 to plain RGBA, which saves no GPU memory and costs a
 * transcode, so WebP is the better choice.
 */
export function chooseAtlasFormat(caps: AtlasCaps): AtlasFormat {
  if (!caps.webAssembly || !caps.workers) return 'webp';
  return caps.compressedFormats.some((f) => BASIS_TARGETS.includes(f)) ? 'ktx2' : 'webp';
}

export async function detectAtlasCaps(): Promise<AtlasCaps> {
  return {
    compressedFormats: await getSupportedCompressedTextureFormats(),
    webAssembly: typeof WebAssembly === 'object',
    workers: typeof Worker === 'function',
  };
}

/** Whether the 2x atlas is worth fetching: a HiDPI screen, or a zoom past 1. */
/** The atlas of the people who walk the pavements (`scripts/lib/atlas.ts` packs it). */
export const PEOPLE_ATLAS = 'people';

export function wantsHighDensity(devicePixelRatio: number, zoom: number): boolean {
  return devicePixelRatio > 1 || zoom > 1;
}

export interface LoadedAtlas {
  readonly scale: number;
  readonly format: AtlasFormat;
  /** Every frame across all pages, by frame name. */
  readonly textures: Record<string, Texture>;
  /** The first page, with the other pages' frames merged into its `textures`. */
  readonly sheet: Spritesheet;
  /** The page image URLs (to unload them once a sharper atlas replaces them). */
  readonly imageUrls: readonly string[];
}

/** Image file for a page: the WebP named by the JSON, or the KTX2 of the same name. */
function pageImage(data: SpritesheetData, format: AtlasFormat): string {
  const image = data.meta.image ?? '';
  return format === 'ktx2' ? image.replace(/\.webp$/, '.ktx2') : image;
}

let ktx2Enabled = false;

/** Registers Pixi's KTX2 loader and points it at the transcoder the site serves itself. */
function enableKtx2(baseUrl: string): void {
  if (ktx2Enabled) return;
  ktx2Enabled = true;
  extensions.add(loadKTX2);
  // The transcoder worker resolves these against the origin, so they must be absolute.
  const root = new URL(baseUrl, window.location.href);
  setKTXTranscoderPath({
    jsUrl: new URL('libktx.js', root).href,
    wasmUrl: new URL('libktx.wasm', root).href,
  });
}

async function fetchJson(url: string): Promise<SpritesheetData> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to load ${url}: ${response.status}`);
  return (await response.json()) as SpritesheetData;
}

async function loadPage(
  baseUrl: string,
  json: string,
  format: AtlasFormat,
): Promise<{ sheet: Spritesheet; imageUrl: string }> {
  const data = await fetchJson(`${baseUrl}${json}`);
  const imageUrl = `${baseUrl}${pageImage(data, format)}`;
  // Pixi's KTX2 loader multiplies the file's pixel size by the `@2x` in its URL; loading it at
  // resolution 1 keeps the true pixel size, and the Spritesheet then applies `meta.scale`.
  const texture = await Assets.load<Texture>(
    format === 'ktx2' ? { src: imageUrl, data: { resolution: 1 } } : imageUrl,
  );
  // The KTX2 pages are encoded premultiplied, like the WebP pages once Pixi uploads them, so
  // edges filter cleanly; Pixi's KTX2 loader assumes straight alpha unless told.
  if (format === 'ktx2') texture.source.alphaMode = 'premultiplied-alpha';
  const sheet = new Spritesheet({ texture, data });
  await sheet.parse();
  return { sheet, imageUrl };
}

/**
 * Loads one density of an atlas (`atlas@{scale}x.json`, or a view's `view1@{scale}x.json`, and
 * any related pages) in a format. Its textures are marked dynamic, so sprites follow them when a
 * sharper atlas is swapped in.
 */
export async function loadAtlas(
  baseUrl: string,
  scale: number,
  format: AtlasFormat,
  name = 'atlas',
): Promise<LoadedAtlas> {
  if (format === 'ktx2') enableKtx2(baseUrl);
  const first = await loadPage(baseUrl, `${name}@${scale}x.json`, format);
  const related = (first.sheet.data.meta as { related_multi_packs?: string[] }).related_multi_packs;
  const rest = await Promise.all((related ?? []).map((json) => loadPage(baseUrl, json, format)));
  const sheet = first.sheet;
  for (const page of rest) Object.assign(sheet.textures, page.sheet.textures);
  for (const texture of Object.values(sheet.textures)) texture.dynamic = true;
  return {
    scale,
    format,
    textures: sheet.textures as Record<string, Texture>,
    sheet,
    imageUrls: [first.imageUrl, ...rest.map((p) => p.imageUrl)],
  };
}

/**
 * Points each live texture at the same frame in a sharper atlas. Frames keep their logical size
 * and anchor, so sprites do not move; a frame that is missing or differs in size is left alone
 * and counted as skipped.
 */
export function swapTextures(
  live: Record<string, Texture>,
  sharper: Record<string, Texture>,
): { swapped: number; skipped: number } {
  let swapped = 0;
  let skipped = 0;
  for (const [name, texture] of Object.entries(live)) {
    const next = sharper[name];
    if (!next || next.width !== texture.width || next.height !== texture.height) {
      skipped += 1;
      continue;
    }
    texture.frame.copyFrom(next.frame);
    texture.source = next.source;
    texture.update();
    swapped += 1;
  }
  return { swapped, skipped };
}

const revisions = new WeakMap<Spritesheet, number>();

/**
 * Bumped each time a sharper atlas is swapped into this sheet. Layers that bake atlas frames into
 * their own textures (ground chunks) re-render when it changes; sprites update by themselves.
 */
export function atlasRevision(sheet: Spritesheet): number {
  return revisions.get(sheet) ?? 0;
}

/** How long after first play the background fetch waits, so it never competes with it. */
const STREAM_DELAY_MS = 2000;
/** How often the camera zoom is checked while waiting for a reason to fetch the 2x atlas. */
const ZOOM_POLL_MS = 1000;

/**
 * Starts the game on the 1x atlas, then streams the 2x atlas after first play and swaps it in.
 * The browser's HTTP cache keeps both for repeat visits.
 */
export class AtlasStreamer {
  private readonly baseUrl: string;
  private live: LoadedAtlas | null = null;
  private streaming = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private peopleTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * The turned view whose extra renders are loaded (ADR-0010), merged into the live sheet's
   * textures: at most one at a time, so a turned map costs one view's pages of GPU memory.
   */
  private view: { readonly index: number; readonly atlas: LoadedAtlas } | null = null;
  /**
   * The people who walk the pavements (`people/...` frames), streamed in after first play and
   * merged into the live sheet's textures; null until then, or if they could not be loaded.
   */
  private people: LoadedAtlas | null = null;
  /** Serialises view loads, the people and the 2x upgrade, which all change the live textures. */
  private queue: Promise<unknown> = Promise.resolve();

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /**
   * Makes the frames of view `index` (1 to 3: the map turned that many quarter turns; 0 needs no
   * extra frames) available in the live sheet, loading `view{index}` at the live density. Resolves
   * once they can be drawn. Call `releaseViews` once nothing draws from another view any more.
   */
  loadView(index: number): Promise<void> {
    return this.enqueue(async () => {
      const live = this.live;
      if (!live || index === 0 || this.view?.index === index) return;
      const atlas = await this.loadViewAtlas(index, live.scale, live.format);
      if (this.view) this.unloadView(this.view.atlas, live.sheet, atlas);
      Object.assign(live.sheet.textures, atlas.textures);
      this.view = { index, atlas };
    });
  }

  /** Unloads every view's frames but `keep`'s (0 keeps none), freeing their GPU memory. */
  releaseViews(keep: number): Promise<void> {
    return this.enqueue(async () => {
      const live = this.live;
      if (!live || !this.view || this.view.index === keep) return;
      this.unloadView(this.view.atlas, live.sheet, null);
      this.view = null;
    });
  }

  private async loadViewAtlas(
    index: number,
    scale: number,
    format: AtlasFormat,
  ): Promise<LoadedAtlas> {
    return loadAtlas(this.baseUrl, scale, format, `view${index}`);
  }

  /** Removes a view's frames from the sheet (unless `next` has them too) and frees its pages. */
  private unloadView(atlas: LoadedAtlas, sheet: Spritesheet, next: LoadedAtlas | null): void {
    const textures = sheet.textures as Record<string, Texture>;
    for (const name of Object.keys(atlas.textures))
      if (!next?.textures[name] && textures[name] === atlas.textures[name]) delete textures[name];
    void Assets.unload([...atlas.imageUrls]);
  }

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  /** Loads the 1x atlas in the best format, falling back to WebP if KTX2 fails to load. */
  async start(): Promise<Spritesheet> {
    const format = chooseAtlasFormat(await detectAtlasCaps());
    try {
      this.live = await loadAtlas(this.baseUrl, 1, format);
    } catch (error) {
      if (format === 'webp') throw error;
      console.warn('KTX2 atlas failed to load; using WebP', error);
      this.live = await loadAtlas(this.baseUrl, 1, 'webp');
    }
    return this.live.sheet;
  }

  /** Whether the people atlas is merged into the live sheet. */
  get peopleLoaded(): boolean {
    return this.people !== null;
  }

  /**
   * Loads the people atlas at `scale` into the live sheet. Nothing breaks if it cannot be loaded:
   * the map just shows no people.
   */
  loadPeople(scale: number): Promise<void> {
    return this.enqueue(async () => {
      const live = this.live;
      if (!live || this.people) return;
      try {
        this.people = await loadAtlas(this.baseUrl, scale, live.format, PEOPLE_ATLAS);
      } catch (error) {
        console.warn('People atlas failed to load; the map shows no people', error);
        return;
      }
      Object.assign(live.sheet.textures, this.people.textures);
    });
  }

  /**
   * Call once the city is playable. Streams in the people, at 2x when the screen wants it, then
   * fetches the 2x atlas in the background on a HiDPI screen, or once `zoom()` passes 1. Later
   * calls do nothing.
   */
  streamAfterFirstPlay(zoom: () => number): void {
    if (this.streaming || !this.live) return;
    this.streaming = true;
    const high = (): boolean => wantsHighDensity(window.devicePixelRatio || 1, zoom());
    this.peopleTimer = setTimeout(() => {
      this.peopleTimer = null;
      void this.loadPeople(high() ? 2 : (this.live?.scale ?? 1));
    }, STREAM_DELAY_MS);
    if (this.live.scale > 1) return;
    const check = (): void => {
      if (high()) {
        this.timer = null;
        void this.upgrade();
      } else {
        this.timer = setTimeout(check, ZOOM_POLL_MS);
      }
    };
    this.timer = setTimeout(check, STREAM_DELAY_MS);
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    if (this.peopleTimer) clearTimeout(this.peopleTimer);
    this.timer = null;
    this.peopleTimer = null;
  }

  private upgrade(): Promise<void> {
    return this.enqueue(() => this.upgradeNow());
  }

  private async upgradeNow(): Promise<void> {
    const live = this.live;
    if (!live) return;
    let sharper: LoadedAtlas;
    try {
      sharper = await loadAtlas(this.baseUrl, 2, live.format);
    } catch (error) {
      // The 1x atlas keeps working; HiDPI detail is a nice-to-have.
      console.warn('2x atlas failed to load; staying on 1x', error);
      return;
    }
    // The loaded view's frames and the people are in the live sheet too; they upgrade from their
    // own atlases below.
    const viewFrames = this.view?.atlas.textures ?? {};
    const peopleFrames = this.people?.textures ?? {};
    const own = Object.fromEntries(
      Object.entries(live.textures).filter(
        ([name]) => !(name in viewFrames) && !(name in peopleFrames),
      ),
    );
    const { skipped } = swapTextures(own, sharper.textures);
    if (skipped > 0) console.warn(`${skipped} atlas frames had no matching 2x frame`);
    revisions.set(live.sheet, atlasRevision(live.sheet) + 1);
    // The 1x page images are no longer drawn from; free their GPU memory.
    if (skipped === 0) void Assets.unload([...live.imageUrls]);
    this.live = { ...sharper, textures: live.textures, sheet: live.sheet };
    // A view loaded at 1x follows: its frames are swapped for their 2x versions in place.
    const view = this.view;
    if (view && view.atlas.scale < sharper.scale) {
      try {
        const sharperView = await this.loadViewAtlas(view.index, sharper.scale, sharper.format);
        swapTextures(view.atlas.textures, sharperView.textures);
        void Assets.unload([...view.atlas.imageUrls]);
        this.view = {
          index: view.index,
          atlas: { ...sharperView, textures: view.atlas.textures, sheet: view.atlas.sheet },
        };
      } catch (error) {
        console.warn(`2x view ${view.index} failed to load; it stays at 1x`, error);
      }
    }
    const people = this.people;
    if (people && people.scale < sharper.scale) {
      try {
        const sharperPeople = await loadAtlas(
          this.baseUrl,
          sharper.scale,
          sharper.format,
          PEOPLE_ATLAS,
        );
        swapTextures(people.textures, sharperPeople.textures);
        void Assets.unload([...people.imageUrls]);
        this.people = { ...sharperPeople, textures: people.textures, sheet: people.sheet };
      } catch (error) {
        console.warn('2x people failed to load; they stay at 1x', error);
      }
    }
  }
}
