import { describe, expect, it } from 'vitest';
import {
  allBuildingFrames,
  PLANE_FRAME,
  stationFrame,
  buildingFrame,
  powerLineFrame,
  zoneFrame,
} from '../../src/render/frames';
import { indicatorNeeds } from '../../src/render/indicators';
import { updateUtilities } from '../../src/sim/systems/utilities';
import { BuildingKind, Zone } from '../../src/sim/world';
import { encodeFullWorld } from '../../src/worker/diff';
import { TileMirror } from '../../src/worker/mirror';
import { addLot, flatWorld } from '../sim/helpers';
import { sprites } from '../helpers/sprites';
import { ViewTransform } from '../../src/render/orientation';

describe('atlas frames for M2', () => {
  const names = new Set(sprites());

  it('has a tint for every Zone and none for unzoned tiles', () => {
    for (const zone of [Zone.Residential, Zone.Commercial, Zone.Industrial]) {
      expect(names.has(zoneFrame(zone)!), String(zone)).toBe(true);
    }
    expect(zoneFrame(Zone.None)).toBeNull();
  });

  it('has 16 power-line auto-tile variants', () => {
    const frames = new Set(Array.from({ length: 16 }, (_, m) => powerLineFrame(m)));
    expect(frames.size).toBe(16);
    for (const frame of frames) expect(names.has(frame), frame).toBe(true);
  });

  it('has a sprite for every growable kind in every Lot size, and for the utilities', () => {
    for (const kind of [
      BuildingKind.Residential,
      BuildingKind.Commercial,
      BuildingKind.Industrial,
    ]) {
      for (const size of [1, 2, 3]) {
        const frame = buildingFrame(kind, size, 0);
        expect(frame, `${kind} ${size}`).not.toBeNull();
        expect(frame).toContain(`_${size}x${size}_`);
      }
    }
    expect(buildingFrame(BuildingKind.PowerPlant, 2, 3)).toContain('_2x2_');
    expect(buildingFrame(BuildingKind.WaterPump, 1, 3)).toContain('_1x1_');
    expect(buildingFrame(BuildingKind.None, 1, 0)).toBeNull();
    for (const frame of allBuildingFrames()) expect(names.has(frame), frame).toBe(true);
  });

  it('picks variants deterministically', () => {
    expect(buildingFrame(BuildingKind.Residential, 1, 5)).toBe(
      buildingFrame(BuildingKind.Residential, 1, 5),
    );
    const variants = new Set(
      [0, 1, 2, 3].map((v) => buildingFrame(BuildingKind.Residential, 1, v)),
    );
    expect(variants.size).toBeGreaterThan(1);
  });
});

describe('utility indicators', () => {
  it('flag unpowered and unwatered Buildings from the mirror, never utilities', () => {
    const world = flatWorld(12);
    const plant = addLot(world, 0, 0, 2, BuildingKind.PowerPlant);
    const powered = addLot(world, 2, 0, 1, BuildingKind.Residential); // touches the plant
    const dark = addLot(world, 8, 8, 2, BuildingKind.Commercial); // isolated
    updateUtilities(world);
    const mirror = new TileMirror(12, 12, 1);
    mirror.applyDiff(encodeFullWorld(world));
    expect(indicatorNeeds(mirror, plant)).toBeNull();
    expect(indicatorNeeds(mirror, powered)).toEqual({ power: false, water: true });
    expect(indicatorNeeds(mirror, dark)).toEqual({ power: true, water: true });
    expect(indicatorNeeds(mirror, dark + 1)).toBeNull(); // not the Lot origin
    expect(indicatorNeeds(mirror, 100)).toBeNull(); // empty tile
  });
});

describe('atlas frames for every view of the map', () => {
  const names = new Set(sprites());

  it('has every Building and the plane rendered from all four sides', () => {
    const rotating = [...allBuildingFrames(), stationFrame('x'), PLANE_FRAME];
    for (const r of [1, 2, 3] as const) {
      const view = new ViewTransform(r, 1, 1);
      for (const frame of rotating)
        expect(names.has(view.frame(frame)), view.frame(frame)).toBe(true);
    }
  });

  it('has no turned render of a sprite that is drawn the same in every view', () => {
    for (const name of names) {
      if (!/_r[123]$/.test(name)) continue;
      expect(name.startsWith('buildings/') || name.startsWith('vehicles/plane_'), name).toBe(true);
    }
  });
});
