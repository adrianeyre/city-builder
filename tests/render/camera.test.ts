import { describe, expect, it } from 'vitest';
import { Camera, DEFAULT_ZOOM_INDEX, ZOOM_LEVELS } from '../../src/render/camera';
import { tileBlockBounds } from '../../src/render/projection';

function camera(): Camera {
  const c = new Camera();
  c.setViewport(800, 600);
  c.setBounds(tileBlockBounds(0, 0, 128, 128));
  c.centerOn({ sx: 0, sy: 4096 });
  return c;
}

function settle(c: Camera): void {
  for (let i = 0; i < 200 && c.animating; i++) c.update(16);
}

describe('Camera', () => {
  it('has three discrete zoom levels', () => {
    expect(ZOOM_LEVELS).toHaveLength(3);
    expect(camera().zoom).toBe(ZOOM_LEVELS[DEFAULT_ZOOM_INDEX]);
  });

  it('converts between viewport and world coordinates', () => {
    const c = camera();
    const w = c.screenToWorld(123, 456);
    const s = c.worldToScreen(w);
    expect(s.px).toBeCloseTo(123);
    expect(s.py).toBeCloseTo(456);
  });

  it('zooms smoothly between levels, monotonically, and settles exactly on the level', () => {
    const c = camera();
    c.zoomIn();
    const values: number[] = [];
    for (let i = 0; i < 100 && c.animating; i++) {
      c.update(16);
      values.push(c.zoom);
    }
    expect(values.length).toBeGreaterThan(3);
    for (let i = 1; i < values.length; i++)
      expect(values[i]!).toBeGreaterThanOrEqual(values[i - 1]!);
    expect(c.zoom).toBe(ZOOM_LEVELS[2]);
  });

  it('keeps the world point under the cursor fixed while zooming', () => {
    const c = camera();
    const anchor = { px: 600, py: 200 };
    const before = c.screenToWorld(anchor.px, anchor.py);
    c.zoomIn(anchor);
    settle(c);
    const after = c.screenToWorld(anchor.px, anchor.py);
    expect(after.sx).toBeCloseTo(before.sx, 3);
    expect(after.sy).toBeCloseTo(before.sy, 3);
  });

  it('clamps zoom to the available levels', () => {
    const c = camera();
    for (let i = 0; i < 5; i++) c.zoomOut();
    settle(c);
    expect(c.levelIndex).toBe(0);
    expect(c.zoom).toBe(ZOOM_LEVELS[0]);
    for (let i = 0; i < 5; i++) c.zoomIn();
    settle(c);
    expect(c.zoom).toBe(ZOOM_LEVELS[2]);
  });

  it('stays within the map bounds when panning and zooming', () => {
    const c = camera();
    const bounds = tileBlockBounds(0, 0, 128, 128);
    for (const [dx, dy] of [
      [1e6, 0],
      [-1e6, 0],
      [0, 1e6],
      [0, -1e6],
    ] as const) {
      c.panBy(dx, dy);
      expect(c.x).toBeGreaterThanOrEqual(bounds.x);
      expect(c.x).toBeLessThanOrEqual(bounds.x + bounds.width);
      expect(c.y).toBeGreaterThanOrEqual(bounds.y);
      expect(c.y).toBeLessThanOrEqual(bounds.y + bounds.height);
    }
    c.zoomOut({ px: 0, py: 0 });
    settle(c);
    expect(c.x).toBeGreaterThanOrEqual(bounds.x);
    expect(c.y).toBeLessThanOrEqual(bounds.y + bounds.height);
  });

  it('centres the map when the view is larger than the map', () => {
    const c = new Camera();
    c.setViewport(4000, 4000);
    c.setBounds(tileBlockBounds(0, 0, 4, 4));
    c.zoomToLevel(0);
    settle(c);
    c.panBy(5000, 5000);
    expect(c.x).toBeCloseTo(0);
    expect(c.y).toBeCloseTo(128);
  });
});
