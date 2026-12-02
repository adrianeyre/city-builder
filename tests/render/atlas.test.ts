import { Rectangle, Sprite, Texture, TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { chooseAtlasFormat, swapTextures, wantsHighDensity } from '../../src/render/atlas';

describe('atlas format', () => {
  const caps = { compressedFormats: [] as string[], webAssembly: true, workers: true };

  it('picks KTX2 when Basis can be transcoded to a GPU-compressed format', () => {
    for (const format of ['bc7-rgba-unorm', 'astc-4x4-unorm', 'etc2-rgba8unorm', 'bc3-rgba-unorm'])
      expect(chooseAtlasFormat({ ...caps, compressedFormats: [format] }), format).toBe('ktx2');
  });

  it('picks WebP when no transcode target is supported', () => {
    expect(chooseAtlasFormat(caps)).toBe('webp');
    expect(
      chooseAtlasFormat({ ...caps, compressedFormats: ['bc1-rgba-unorm', 'eac-r11unorm'] }),
    ).toBe('webp');
  });

  it('picks WebP without WebAssembly or workers, which the transcoder needs', () => {
    const gpu = { compressedFormats: ['bc7-rgba-unorm'] };
    expect(chooseAtlasFormat({ ...gpu, webAssembly: false, workers: true })).toBe('webp');
    expect(chooseAtlasFormat({ ...gpu, webAssembly: true, workers: false })).toBe('webp');
  });
});

describe('2x streaming', () => {
  it('wants the 2x atlas on HiDPI screens or past zoom 1', () => {
    expect(wantsHighDensity(1, 1)).toBe(false);
    expect(wantsHighDensity(1, 0.5)).toBe(false);
    expect(wantsHighDensity(2, 0.25)).toBe(true);
    expect(wantsHighDensity(1.25, 1)).toBe(true);
    expect(wantsHighDensity(1, 2)).toBe(true);
  });
});

describe('texture swap', () => {
  /** A texture on a page of the given resolution, with its frame in that page's pixels. */
  function frameOn(source: TextureSource, x: number, y: number, w: number, h: number): Texture {
    const r = source.resolution;
    return new Texture({
      source,
      frame: new Rectangle(x / r, y / r, w / r, h / r),
      defaultAnchor: { x: 0.5, y: 1 },
      dynamic: true,
    });
  }

  it('moves live textures onto the sharper page without changing their size or anchor', () => {
    const low = new TextureSource({ width: 256, height: 256, resolution: 1 });
    // 256 px square at resolution 2: 128 logical units across.
    const high = new TextureSource({ width: 128, height: 128, resolution: 2 });
    const live = { tree: frameOn(low, 10, 20, 64, 96) };
    const sprite = new Sprite(live.tree);
    const texture = live.tree;

    const result = swapTextures(live, { tree: frameOn(high, 40, 8, 128, 192) });

    expect(result).toEqual({ swapped: 1, skipped: 0 });
    expect(live.tree).toBe(texture);
    expect(texture.source).toBe(high);
    expect(texture.frame).toMatchObject({ x: 20, y: 4, width: 64, height: 96 });
    expect([texture.width, texture.height]).toEqual([64, 96]);
    expect(texture.defaultAnchor).toEqual({ x: 0.5, y: 1 });
    expect(texture.uvs.x0).toBeCloseTo(20 / 128);
    expect(sprite.texture.source).toBe(high);
    expect([sprite.width, sprite.height]).toEqual([64, 96]);
  });

  it('leaves frames that are missing or a different size on the old page', () => {
    const low = new TextureSource({ width: 256, height: 256, resolution: 1 });
    const high = new TextureSource({ width: 256, height: 256, resolution: 2 });
    const live = { a: frameOn(low, 0, 0, 32, 32), b: frameOn(low, 40, 0, 32, 32) };

    const result = swapTextures(live, { a: frameOn(high, 0, 0, 32, 32) });

    expect(result).toEqual({ swapped: 0, skipped: 2 });
    expect(live.a.source).toBe(low);
    expect(live.b.source).toBe(low);
  });
});
