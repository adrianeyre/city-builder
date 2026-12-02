import { describe, expect, it } from 'vitest';
import { footprintSlices, ObjectLayer, type Footprint } from '../../src/render/depth';
import { GROWTH } from '../../src/sim/balance';
import { growBuildings, growthBudget, growthRng } from '../../src/sim/systems/growth';
import { roadDistances } from '../../src/sim/systems/utilities';
import {
  BuildingKind,
  cloneWorld,
  hashWorld,
  isGrowable,
  lotTiles,
  tilePos,
  worldsEqual,
  Zone,
} from '../../src/sim/world';
import { incorrectOverlaps } from '../render/depthCheck';
import { buildCity, CITY_COMMANDS } from './city';
import { flatWorld, lotOrigins, runMonths } from './helpers';
import { Simulation } from '../../src/sim/simulation';
import { applyCommand } from '../../src/sim/commands';

/** A zoned block with utilities forced on everywhere, to isolate the road-access rule. */
function zonedBlock(withRoad: boolean) {
  const world = flatWorld(20);
  applyCommand(world, {
    type: 'paintZone',
    from: { x: 2, y: 10 },
    to: { x: 12, y: 12 },
    zone: Zone.Residential,
  });
  if (withRoad)
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 9 }, to: { x: 19, y: 9 } });
  else applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 2 }, to: { x: 19, y: 2 } });
  world.powered.fill(1);
  world.watered.fill(1);
  world.demand.residential = 100;
  return world;
}

describe('growth on lots (#25)', () => {
  it('no growth without road access', () => {
    const far = zonedBlock(false);
    const grown = growBuildings(far, growthRng(far, 1), roadDistances(far), new Set());
    expect(grown[Zone.Residential]).toBe(0);
    expect(far.building.every((b) => b === 0)).toBe(true);

    const near = zonedBlock(true);
    const changed = new Set<number>();
    expect(
      growBuildings(near, growthRng(near, 1), roadDistances(near), changed)[Zone.Residential],
    ).toBeGreaterThan(0);
    expect(changed.size).toBeGreaterThan(0);
  });

  it('zoned areas develop only when connected to roads, power and water', () => {
    const sim = buildCity();
    runMonths(sim, 12);
    expect(sim.stats.population).toBeGreaterThan(0);
    expect(sim.stats.jobs).toBeGreaterThan(0);
    for (const origin of lotOrigins(sim.world)) {
      if (!isGrowable(sim.world.building[origin]!)) continue;
      expect(sim.world.powered[origin]).toBe(1);
      expect(sim.world.watered[origin]).toBe(1);
    }

    // The same city without its power plant never grows.
    const unpowered = new Simulation(buildCity().world);
    unpowered.execute({ type: 'bulldoze', from: { x: 20, y: 0 }, to: { x: 21, y: 1 } });
    runMonths(unpowered, 12);
    expect(unpowered.stats.population + unpowered.stats.jobs).toBe(0);
  });

  it('merges contiguous same-zone tiles into 2x2 and 3x3 Lots with one Building', () => {
    const sizes = new Set<number>();
    for (const seed of [1, 2, 3]) {
      const sim = buildCity(seed);
      runMonths(sim, 18);
      const world = sim.world;
      for (const origin of lotOrigins(world)) {
        const kind = world.building[origin]!;
        if (!isGrowable(kind)) continue;
        sizes.add(world.lotSize[origin]!);
        for (const i of lotTiles(world, origin)) {
          // Every tile of the Lot belongs to the same single Building, on its own Zone.
          expect(world.lot[i]).toBe(origin + 1);
          expect(world.building[i]).toBe(kind);
          expect(world.lotSize[i]).toBe(world.lotSize[origin]);
          expect(world.zone[i]).toBe(kind);
        }
      }
    }
    expect(sizes.has(1)).toBe(true);
    expect(sizes.has(2) || sizes.has(3)).toBe(true);
  });

  it('multi-tile Buildings that grow sort correctly against their neighbours', () => {
    const sim = buildCity(2);
    runMonths(sim, 18);
    const world = sim.world;
    const footprints: Footprint[] = lotOrigins(world).map((origin) => {
      const { x, y } = tilePos(world, origin);
      const size = world.lotSize[origin]!;
      return { x, y, w: size, h: size, z: 0, layer: ObjectLayer.Building };
    });
    expect(footprints.some((f) => f.w > 1)).toBe(true);
    const pieces = footprints.flatMap((fp, building) =>
      footprintSlices(fp).map((s) => ({ building, column: s.column, key: s.key })),
    );
    expect(incorrectOverlaps(pieces, footprints)).toEqual([]);
  });

  it('bulldozing part of a Lot removes the whole Building and leaves the Zone', () => {
    const sim = buildCity(2);
    runMonths(sim, 18);
    const world = sim.world;
    const origin = lotOrigins(world).find(
      (o) => isGrowable(world.building[o]!) && world.lotSize[o]! > 1,
    );
    expect(origin).toBeDefined();
    const tiles = lotTiles(world, origin!);
    const zone = world.zone[origin!];
    const before = cloneWorld(world);
    // Bulldoze only the front (last) tile of the Lot.
    const front = tilePos(world, tiles[tiles.length - 1]!);
    const patch = sim.execute({ type: 'bulldoze', from: front, to: front });
    expect(patch.indices.length).toBe(tiles.length);
    for (const i of tiles) {
      expect(world.building[i]).toBe(BuildingKind.None);
      expect(world.lot[i]).toBe(0);
      expect(world.zone[i]).toBe(zone);
    }
    sim.undo();
    expect(worldsEqual(world, before)).toBe(true);
  });

  it('is deterministic: the same seed and commands give the same growth', () => {
    const run = (seed: number) => {
      const sim = buildCity(seed);
      runMonths(sim, 12);
      return { hash: hashWorld(sim.world), stats: sim.stats };
    };
    expect(run(7)).toEqual(run(7));
    // Growth draws from the seeded PRNG, so a different Seed grows a different city.
    expect(run(7).hash).not.toBe(run(8).hash);
  });

  it('Buildings decay when conditions are bad, and the tiles keep their Zone', () => {
    const sim = buildCity();
    runMonths(sim, 6);
    const grown = lotOrigins(sim.world).filter((o) => isGrowable(sim.world.building[o]!));
    expect(grown.length).toBeGreaterThan(0);
    const zonesBefore = sim.world.zone.slice();
    // Remove the power plant: every Building loses power.
    sim.execute({ type: 'bulldoze', from: { x: 20, y: 0 }, to: { x: 21, y: 1 } });
    runMonths(sim, GROWTH.decayMonths - 1);
    expect(sim.stats.population + sim.stats.jobs).toBeGreaterThan(0);
    runMonths(sim, 2);
    expect(sim.stats.population + sim.stats.jobs).toBe(0);
    for (const origin of grown) expect(sim.world.zone[origin]).toBe(zonesBefore[origin]);
  });

  it('grows nothing for a zone type without positive Demand', () => {
    expect(growthBudget(0)).toBe(0);
    expect(growthBudget(-40)).toBe(0);
    expect(growthBudget(1)).toBe(1);
    expect(CITY_COMMANDS.length).toBeGreaterThan(0);
  });
});
