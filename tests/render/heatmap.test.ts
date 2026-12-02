/** Heatmap overlays with a colour-blind-safe palette (#72). */
import { describe, expect, it } from 'vitest';
import {
  heatColour,
  HEATMAP_IDS,
  HEATMAPS,
  isHeatmapId,
  legendGradient,
  relativeLuminance,
  tileHeatColour,
  VIRIDIS,
} from '../../src/render/heatmap';
import { tileIndex } from '../../src/sim/world';
import { addWater, flatWorld } from '../sim/helpers';

describe('heatmap palette (#72)', () => {
  it('gets lighter from low to high, so it reads without hue (colour-blind safe)', () => {
    let previous = -1;
    for (let k = 0; k <= 40; k++) {
      const lum = relativeLuminance(heatColour(k / 40));
      expect(lum, `step ${k}`).toBeGreaterThan(previous);
      previous = lum;
    }
    // Low and high differ by more than 3:1 in contrast.
    const low = relativeLuminance(VIRIDIS[0]!);
    const high = relativeLuminance(VIRIDIS.at(-1)!);
    expect((high + 0.05) / (low + 0.05)).toBeGreaterThan(3);
  });

  it('clamps out-of-range values to the ends of the scale', () => {
    expect(heatColour(-1)).toBe(VIRIDIS[0]);
    expect(heatColour(2)).toBe(VIRIDIS.at(-1));
    expect(heatColour(0.5)).toBe(VIRIDIS[4]);
  });

  it('has a heatmap with a legend for every Layer the player can see', () => {
    expect([...HEATMAP_IDS].sort()).toEqual(
      ['crime', 'fireRisk', 'happiness', 'landValue', 'noise', 'pollution', 'traffic'].sort(),
    );
    for (const id of HEATMAP_IDS) {
      const info = HEATMAPS[id];
      expect(info.name.length).toBeGreaterThan(0);
      expect(info.raisedBy.length).toBeGreaterThan(0);
      expect(info.loweredBy.length).toBeGreaterThan(0);
      expect(info.max).toBeGreaterThan(0);
    }
    expect(isHeatmapId('noise')).toBe(true);
    expect(isHeatmapId('elevation')).toBe(false);
    expect(legendGradient()).toMatch(/^linear-gradient\(to right, #440154 0%/);
  });

  it('colours land, not water; traffic only on roads and motorways', () => {
    const world = flatWorld(8);
    addWater(world, 0, 0, 0, 7);
    world.road[tileIndex(world, 3, 3)] = 1;
    world.traffic[tileIndex(world, 3, 3)] = 200;
    expect(tileHeatColour(HEATMAPS.landValue, world, tileIndex(world, 0, 0))).toBeNull();
    expect(tileHeatColour(HEATMAPS.landValue, world, tileIndex(world, 4, 4))).not.toBeNull();
    expect(tileHeatColour(HEATMAPS.traffic, world, tileIndex(world, 4, 4))).toBeNull();
    expect(tileHeatColour(HEATMAPS.traffic, world, tileIndex(world, 3, 3))).toBe(VIRIDIS.at(-1));
  });
});
