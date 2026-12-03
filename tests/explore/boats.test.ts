/** Boats on a boating lake, and the farm trailers a tractor tows. */
import { describe, expect, it } from 'vitest';
import { createVehicle, stepVehicle, vehicleKind, VEHICLE_SPECS } from '../../src/explore/driving';
import { engineKind } from '../../src/explore/sound';
import { BAKED_VEHICLES, FARM_TOWS, isFarmTrailer } from '../../src/explore/scene/bakedVehicles';
import type { MoveWorld } from '../../src/explore/walker';

/** A round lake 20 m across in a 100 m world, its water at 0.3 m; nothing but water to float on. */
const LAKE: MoveWorld = {
  sizeX: 100,
  sizeZ: 100,
  surfaceAt: (x, z) =>
    Math.hypot(x - 50, z - 50) < 10 ? { kind: 'deck', y: 0.3, network: null } : null,
  hits: () => false,
};

describe('boats', () => {
  it('knows a boat, and rows it without an engine', () => {
    expect(vehicleKind('boat-rowing-red')).toBe('boat');
    expect(vehicleKind('boat-swan-1')).toBe('boat');
    expect(engineKind('boat-rowing-red')).toBeNull();
  });

  it('rows about the lake and never leaves the water', () => {
    const boat = createVehicle(50, 50, 0, LAKE);
    const full = { throttle: 1, brake: 0, steer: 0.3, handbrake: false };
    let furthest = 0;
    for (let k = 0; k < 60 * 40; k++) {
      stepVehicle(boat, full, LAKE, VEHICLE_SPECS.boat, 1 / 60);
      furthest = Math.max(furthest, Math.hypot(boat.x - 50, boat.z - 50));
    }
    expect(furthest).toBeGreaterThan(3);
    expect(furthest).toBeLessThan(10);
  });

  it('has the boating lake’s jetty boats and bank swans to take out', () => {
    const boats = BAKED_VEHICLES.filter((v) => vehicleKind(v.model) === 'boat');
    expect(boats.map((v) => v.model)).toEqual(
      expect.arrayContaining(['boat-rowing-red', 'boat-swan-1', 'boat-swan-2']),
    );
  });
});

describe('farm trailers', () => {
  it('are towed by the farm tractor, never driven', () => {
    expect(isFarmTrailer('trailer-farm-hay')).toBe(true);
    expect(isFarmTrailer('tractor-green')).toBe(false);
    for (const tow of FARM_TOWS) expect(tow.tug).toBe('tractor-green');
    for (const tow of FARM_TOWS)
      expect(BAKED_VEHICLES.some((v) => v.model === tow.carts[0]!.model)).toBe(true);
  });
});
