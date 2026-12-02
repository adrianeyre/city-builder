/** Pure helpers for `scripts/build-atlas.ts`: file names, frame data and pixel prep. */
import type { PackResult } from './pack.ts';

/** Atlas densities shipped: 1x for the first load, 2x streamed in after first play. */
export const ATLAS_SCALES = [1, 2] as const;
export type AtlasScale = (typeof ATLAS_SCALES)[number];

/**
 * Which view of the map a frame belongs to (ADR-0010): 1 to 3 for the `_r1` to `_r3` renders of a
 * Building or the plane seen with the map turned, 0 for every other frame.
 */
export function frameView(name: string): number {
  const match = /_r([123])$/.exec(name);
  return match ? Number(match[1]) : 0;
}

/**
 * The atlas a view's frames are packed into: `atlas` holds every frame of the unturned map, and
 * `view1` to `view3` the extra renders for each turned view, which the game loads only when the
 * map is turned that way.
 */
export function atlasName(view: number): string {
  return view === 0 ? 'atlas' : `view${view}`;
}

/**
 * The atlas of the people who walk the pavements (`people/...` frames). It is streamed in after
 * first play, like the 2x atlas, so it adds nothing to the first load.
 */
export const PEOPLE_ATLAS = 'people';

/** The atlas a frame is packed into: the people's own, or its view's (see `atlasName`). */
export function atlasOf(name: string): string {
  return name.startsWith('people/') ? PEOPLE_ATLAS : atlasName(frameView(name));
}

/**
 * Vertical anchor of a frame. Sprites stand on the bottom of their canvas, except people: their
 * 20x24 canvas (at 1x) puts the ground under them 20 px down, leaving room below for a foot
 * stepping towards the viewer.
 */
export function anchorY(name: string): number {
  return name.startsWith('people/') ? 20 / 24 : 1;
}

/**
 * Base file name (no extension) of one atlas page: `atlas@2x` for the first page, `atlas@2x-1`
 * and so on for the rest (`view1@2x` for a view's pages). The `@2x` tells Pixi the page's
 * resolution.
 */
export function pageBaseName(scale: number, page: number, atlas = 'atlas'): string {
  return page === 0 ? `${atlas}@${scale}x` : `${atlas}@${scale}x-${page}`;
}

/**
 * Horizontal anchor of a frame: the bottom corner of its footprint. For a `WxH` footprint (x by y,
 * from the frame name) it sits `W / (W + H)` of the way across, the centre for square footprints.
 * In views 1 and 3 the map is turned a quarter, so the footprint is `H` across by `W` on screen.
 */
export function anchorX(name: string): number {
  const match = /_(\d+)x(\d+)_/.exec(name);
  if (!match) return 0.5;
  const turned = frameView(name) % 2 === 1;
  const w = Number(match[turned ? 2 : 1]);
  const h = Number(match[turned ? 1 : 2]);
  return w / (w + h);
}

export interface SheetJson {
  readonly frames: Record<string, unknown>;
  readonly meta: {
    readonly app: string;
    readonly image: string;
    readonly format: string;
    readonly size: { readonly w: number; readonly h: number };
    readonly scale: string;
    readonly related_multi_packs?: readonly string[];
  };
}

/**
 * Pixi spritesheet JSON for one page. Frames are in this scale's pixels and `meta.scale` is the
 * scale, so Pixi divides them back to the same logical size at every scale. The JSON names the
 * WebP image; the KTX2 image has the same frames and is picked at load time (`imageFilename`).
 * The first page lists the others in `related_multi_packs`.
 */
export function sheetJson(
  page: PackResult,
  scale: number,
  pageIndex: number,
  pageCount: number,
  atlas = 'atlas',
): SheetJson {
  const frames = Object.fromEntries(
    page.placements.map((p) => [
      p.name,
      {
        frame: { x: p.x, y: p.y, w: p.width, h: p.height },
        rotated: false,
        trimmed: false,
        spriteSourceSize: { x: 0, y: 0, w: p.width, h: p.height },
        sourceSize: { w: p.width, h: p.height },
        anchor: { x: anchorX(p.name), y: anchorY(p.name) },
      },
    ]),
  );
  const related = Array.from(
    { length: pageCount - 1 },
    (_, i) => `${pageBaseName(scale, i + 1, atlas)}.json`,
  );
  return {
    frames,
    meta: {
      app: 'city-builder/scripts/build-atlas.ts',
      image: `${pageBaseName(scale, pageIndex, atlas)}.webp`,
      format: 'RGBA8888',
      size: { w: page.width, h: page.height },
      scale: String(scale),
      ...(pageIndex === 0 && related.length > 0 ? { related_multi_packs: related } : {}),
    },
  };
}

/**
 * Premultiplies straight-alpha RGBA in place. Pixi premultiplies images as it uploads them, but a
 * GPU-compressed texture is uploaded as is, so the KTX2 pages are encoded premultiplied (and
 * marked so at load time) to filter and blend the same as the WebP ones.
 */
export function premultiply(rgba: Uint8Array): Uint8Array {
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3]!;
    if (a === 255) continue;
    rgba[i] = Math.round((rgba[i]! * a) / 255);
    rgba[i + 1] = Math.round((rgba[i + 1]! * a) / 255);
    rgba[i + 2] = Math.round((rgba[i + 2]! * a) / 255);
  }
  return rgba;
}
