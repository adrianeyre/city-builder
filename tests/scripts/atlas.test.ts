import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  anchorX,
  anchorY,
  atlasName,
  atlasOf,
  frameView,
  PEOPLE_ATLAS,
  pageBaseName,
  premultiply,
  sheetJson,
} from '../../scripts/lib/atlas';
import { packPages, type PackResult } from '../../scripts/lib/pack';
import { roadFrame } from '../../src/render/autotile';
import { DEPTH_SCENE_BUILDINGS } from '../../src/render/debug/depthScene';
import { sprites } from '../helpers/sprites';

describe('sprite art', () => {
  const all = sprites();
  /** People are a family of their own: small frames, not footprints (see below). */
  const isPerson = (name: string): boolean => name.startsWith('people/');
  const names = new Set(all.filter((n) => !isPerson(n)));
  const people = all.filter(isPerson);

  it('has grass, water, trees, 16 road variants and 1x1/2x2/3x3 buildings', () => {
    expect(names.has('terrain/grass_l1_1x1_a')).toBe(true);
    expect(names.has('terrain/water_l1_1x1_a')).toBe(true);
    expect([...names].some((n) => n.startsWith('trees/'))).toBe(true);
    for (let m = 0; m < 16; m++) expect(names.has(roadFrame(m)), roadFrame(m)).toBe(true);
    for (const fp of ['1x1', '2x2', '3x3']) {
      expect(
        [...names].some((n) => n.startsWith('buildings/') && n.includes(`_${fp}_`)),
        fp,
      ).toBe(true);
    }
    for (const b of DEPTH_SCENE_BUILDINGS) expect(names.has(b.frame), b.frame).toBe(true);
  });

  it('is final art: rendered PNGs only, no SVG placeholders', () => {
    expect(names.size).toBeGreaterThan(250);
    expect(existsSync(join(process.cwd(), 'scripts', 'placeholder-art.ts'))).toBe(false);
  });

  it('has a 2x PNG of exactly twice the 1x size, as wide as the footprint', async () => {
    const dir = join(process.cwd(), 'assets', 'sprites');
    // Read in parallel: there are well over a thousand sprites.
    const sizes = await Promise.all(
      [...names].map(async (name) => ({
        name,
        one: await sharp(join(dir, `${name}@1x.png`)).metadata(),
        two: await sharp(join(dir, `${name}@2x.png`)).metadata(),
      })),
    );
    for (const { name, one, two } of sizes) {
      expect([two.width, two.height], name).toEqual([one.width! * 2, one.height! * 2]);
      const [, w, h] = /_(\d+)x(\d+)_/.exec(name)!;
      // Half-tile depth slices need the sprite exactly as wide as its footprint diamond.
      expect(one.width, name).toBe((Number(w) + Number(h)) * 64);
      expect(one.height, name).toBeGreaterThanOrEqual((Number(w) + Number(h)) * 32);
    }
  });

  it('follows the art bible naming scheme', () => {
    // Footprints are W x H tiles along x by y (1x1 to 3x3 for zones; larger for services, venues).
    // A Building or the plane seen with the map turned ends `_r1` to `_r3` (ADR-0010).
    for (const name of names)
      expect(name).toMatch(/^[a-z]+\/[a-z-]+_l\d_\d+x\d+_[a-z0-9]+(_r[123])?$/);
    // People: figure, heading, frame (eight walking, then standing) and layer.
    for (const name of people)
      expect(name).toMatch(
        /^people\/p\d\d_(xp|xn|yp|yn)_0[0-8]_(shadow|skin|hair|top|bottom|shoes|extra)$/,
      );
  });

  it('draws people on a 20x24 canvas, 40x48 at 2x', async () => {
    const dir = join(process.cwd(), 'assets', 'sprites');
    const sizes = await Promise.all(
      people.map(async (name) => ({
        name,
        one: await sharp(join(dir, `${name}@1x.png`)).metadata(),
        two: await sharp(join(dir, `${name}@2x.png`)).metadata(),
      })),
    );
    for (const { name, one, two } of sizes) {
      expect([one.width, one.height], name).toEqual([20, 24]);
      expect([two.width, two.height], name).toEqual([40, 48]);
    }
  });
});

describe('atlas packing', () => {
  const items = Array.from({ length: 30 }, (_, i) => ({
    name: `s${i}`,
    width: 64 + (i % 5) * 64,
    height: 32 + (i % 7) * 40,
  }));

  function expectNoOverlaps(page: PackResult): void {
    for (const a of page.placements) {
      expect(a.x + a.width).toBeLessThanOrEqual(page.width);
      expect(a.y + a.height).toBeLessThanOrEqual(page.height);
      for (const b of page.placements) {
        if (a === b) continue;
        const overlap =
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height;
        expect(overlap).toBe(false);
      }
    }
  }

  it('packs sprites without overlaps on one page sized in whole 4x4 blocks', () => {
    const pages = packPages(items, { maxWidth: 1024, maxHeight: 4096, padding: 2 });
    expect(pages).toHaveLength(1);
    const page = pages[0]!;
    expect(page.width % 4).toBe(0);
    expect(page.height % 4).toBe(0);
    expect(page.width).toBeLessThanOrEqual(1024);
    expect(page.placements).toHaveLength(items.length);
    expectNoOverlaps(page);
  });

  it('spills onto more pages, each within the limits, placing every sprite once', () => {
    const pages = packPages(items, { maxWidth: 512, maxHeight: 512, padding: 2 });
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      expect(page.width).toBeLessThanOrEqual(512);
      expect(page.height).toBeLessThanOrEqual(512);
      expectNoOverlaps(page);
    }
    const names = pages.flatMap((p) => p.placements.map((q) => q.name)).sort();
    expect(names).toEqual(items.map((i) => i.name).sort());
  });

  it('rejects sprites wider or taller than a page', () => {
    const limits = { maxWidth: 2048, maxHeight: 2048, padding: 2 };
    expect(() => packPages([{ name: 'wide', width: 5000, height: 10 }], limits)).toThrow();
    expect(() => packPages([{ name: 'tall', width: 10, height: 5000 }], limits)).toThrow();
  });
});

describe('atlas files', () => {
  const page: PackResult = {
    width: 512,
    height: 256,
    placements: [{ name: 'buildings/house_l1_2x1_a', x: 4, y: 6, width: 384, height: 200 }],
  };
  const people: PackResult = {
    width: 64,
    height: 32,
    placements: [{ name: 'people/p03_xp_05_top', x: 2, y: 2, width: 20, height: 24 }],
  };

  it('names the first page after its scale and numbers the rest', () => {
    expect(pageBaseName(1, 0)).toBe('atlas@1x');
    expect(pageBaseName(2, 0)).toBe('atlas@2x');
    expect(pageBaseName(2, 3)).toBe('atlas@2x-3');
  });

  it('anchors frames at the bottom corner of their footprint', () => {
    expect(anchorX('terrain/grass_l1_1x1_a')).toBe(0.5);
    expect(anchorX('buildings/house_l1_2x1_a')).toBeCloseTo(2 / 3);
    expect(anchorX('no-footprint')).toBe(0.5);
    // Turned a quarter, a 2x1 footprint is 1 across by 2 on screen.
    expect(anchorX('buildings/house_l1_2x1_a_r1')).toBeCloseTo(1 / 3);
    expect(anchorX('buildings/house_l1_2x1_a_r2')).toBeCloseTo(2 / 3);
    expect(anchorX('buildings/house_l1_2x1_a_r3')).toBeCloseTo(1 / 3);
  });

  it('stands people on the ground 20 px down their 24 px canvas, and everything else on its bottom', () => {
    expect(anchorY('people/p03_xp_05_top')).toBeCloseTo(20 / 24);
    expect(anchorY('buildings/house_l1_2x1_a')).toBe(1);
    expect(anchorX('people/p03_xp_05_top')).toBe(0.5);
    expect(sheetJson(people, 1, 0, 1).frames['people/p03_xp_05_top']).toMatchObject({
      anchor: { x: 0.5, y: 20 / 24 },
    });
  });

  it('packs the people into an atlas of their own, apart from every view', () => {
    expect(atlasOf('people/p03_xp_05_top')).toBe(PEOPLE_ATLAS);
    expect(atlasOf('buildings/house_l1_2x2_a')).toBe('atlas');
    expect(atlasOf('buildings/house_l1_2x2_a_r1')).toBe('view1');
    expect(pageBaseName(1, 0, PEOPLE_ATLAS)).toBe('people@1x');
  });

  it('packs each turned view into its own atlas', () => {
    expect(frameView('buildings/house_l1_2x2_a')).toBe(0);
    expect(frameView('buildings/house_l1_2x2_a_r3')).toBe(3);
    expect(frameView('roads/road_l1_1x1_m03')).toBe(0);
    expect(atlasName(0)).toBe('atlas');
    expect(atlasName(2)).toBe('view2');
    expect(pageBaseName(2, 1, 'view1')).toBe('view1@2x-1');
  });

  it('writes frames in scaled pixels, the scale, the WebP image and the related pages', () => {
    const first = sheetJson(page, 2, 0, 3);
    expect(first.meta.scale).toBe('2');
    expect(first.meta.image).toBe('atlas@2x.webp');
    expect(first.meta.size).toEqual({ w: 512, h: 256 });
    expect(first.meta.related_multi_packs).toEqual(['atlas@2x-1.json', 'atlas@2x-2.json']);
    expect(first.frames['buildings/house_l1_2x1_a']).toMatchObject({
      frame: { x: 4, y: 6, w: 384, h: 200 },
      anchor: { x: 2 / 3, y: 1 },
    });
    const second = sheetJson(page, 2, 1, 3);
    expect(second.meta.image).toBe('atlas@2x-1.webp');
    expect(second.meta.related_multi_packs).toBeUndefined();
    expect(sheetJson(page, 1, 0, 1).meta.related_multi_packs).toBeUndefined();
  });

  it('premultiplies colour by alpha, leaving opaque pixels alone', () => {
    const rgba = new Uint8Array([200, 100, 50, 255, 200, 100, 50, 128, 200, 100, 50, 0]);
    expect([...premultiply(rgba)]).toEqual([200, 100, 50, 255, 100, 50, 25, 128, 0, 0, 0, 0]);
  });
});
