/**
 * A busy city for measuring Explore's frame rate (docs/performance-budget.md): a road grid and
 * rail lines, the growable Building families at every level and density on nine tiles in ten, and
 * the map's own forests, hills and water. Writes `bench-results/explore-city-<size>.citybuilder` when run with
 * `EXPLORE_FIXTURE=1 pnpm vitest run tests/explore/perfCity.test.ts`; otherwise it only checks
 * the city builds.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MapSize } from '../../src/sim/balance';
import { applyCommand } from '../../src/sim/commands';
import { generateWorld } from '../../src/sim/systems/terrain';
import { BuildingKind, Density, Terrain, Zone, type World } from '../../src/sim/world';
import { saveWorld } from '../../src/save/snapshot';
import { compressSave } from '../../src/save/compress';

export function busyCity(size: MapSize): World {
  const world = generateWorld(7, size);
  // Roads every 7 tiles each way, rail every 35 rows, a motorway down one side.
  for (let y = 3; y < size; y += 7)
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y }, to: { x: size - 1, y } });
  for (let x = 3; x < size; x += 7)
    applyCommand(world, { type: 'placeRoad', from: { x, y: 0 }, to: { x, y: size - 1 } });
  for (let y = 20; y < size; y += 35)
    applyCommand(world, { type: 'placeRail', from: { x: 0, y }, to: { x: size - 1, y } });
  const zones = [Zone.Residential, Zone.Commercial, Zone.Industrial] as const;
  let n = 0;
  for (let i = 0; i < world.zone.length; i++) {
    if (world.road[i] || world.rail[i] || world.building[i] || world.terrain[i] === Terrain.Water)
      continue;
    n += 1;
    // Leave some land as forest and grass; zone and build up the rest.
    if (n % 9 === 0) continue;
    const zone = zones[(i * 7 + (i >> 5)) % 3]!;
    world.terrain[i] = Terrain.Grass;
    world.zone[i] = zone;
    world.building[i] = zone;
    world.lot[i] = i + 1;
    world.lotSize[i] = 1;
    world.lotDepth[i] = 1;
    world.level[i] = 1 + ((i * 13) % 3);
    world.density[i] = (i * 5) % 4 === 0 ? Density.High : Density.Low;
  }
  return world;
}

describe('the Explore performance city', () => {
  it('builds, full of Buildings', async () => {
    const world = busyCity(64);
    let buildings = 0;
    for (let i = 0; i < world.building.length; i++)
      if (world.building[i] !== BuildingKind.None) buildings += 1;
    expect(buildings).toBeGreaterThan(1000);
    if (!process.env['EXPLORE_FIXTURE']) return;
    mkdirSync('bench-results', { recursive: true });
    for (const size of [128, 256] as const) {
      const bytes = await compressSave(saveWorld(busyCity(size)));
      writeFileSync(`bench-results/explore-city-${size}.citybuilder`, bytes);
    }
  });
});
