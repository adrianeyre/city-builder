/**
 * Checks shared by the Planned city tests (PRD M8, ADR-0015): every rule a laid-out city must meet,
 * on its own map, whatever the Seed.
 */
import { expect } from 'vitest';
import { BRIDGE_TYPES } from '../../src/data/transport';
import { ELEVATION, ROAD_ACCESS_RANGE } from '../../src/sim/balance';
import { rectTouchesRoad } from '../../src/sim/commands';
import { bridgeTiles, bridgeTypeAt, deckNetworkAt, touchesMotorway } from '../../src/sim/networks';
import { portalTarget } from '../../src/sim/tunnels';
import { District, type PlannedLayout } from '../../src/sim/planned';
import {
  footprintOf,
  needsRoadAccess,
  placeableNameOf,
  powerPlantTypeOf,
  serviceTypeOf,
  SERVICE_CATEGORIES,
  COVERAGE_LAYERS,
} from '../../src/sim/placeables';
import { updateServices } from '../../src/sim/systems/services';
import { roadDistances, updateUtilities } from '../../src/sim/systems/utilities';
import {
  BuildingKind,
  cloneWorld,
  MAX_LEVEL,
  NEIGHBOURS,
  Terrain,
  Zone,
  type World,
} from '../../src/sim/world';

/**
 * 4-connected pieces of a network, its tunnels included: a tunnel's ends meet the line above at
 * its Tunnel entrances, which are the tiles beside it.
 */
export function networkPieces(world: World, layer: 'road' | 'rail'): number {
  const { width, height } = world;
  const tunnel = layer === 'road' ? world.roadTunnel : world.railTunnel;
  const on = (i: number): boolean => world[layer][i] === 1 || tunnel[i] === 1;
  const seen = new Uint8Array(width * height);
  let pieces = 0;
  for (let start = 0; start < seen.length; start++) {
    if (!on(start) || seen[start]) continue;
    pieces++;
    const stack = [start];
    seen[start] = 1;
    while (stack.length > 0) {
      const i = stack.pop()!;
      const x = i % width;
      const y = (i - x) / width;
      for (const n of NEIGHBOURS) {
        const nx = x + n.x;
        const ny = y + n.y;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = ny * width + nx;
        if (on(j) && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
  }
  return pieces;
}

/** Lot origins of every Building on the map. */
export function origins(world: World): number[] {
  const out: number[] = [];
  for (let i = 0; i < world.lot.length; i++) if (world.lot[i] === i + 1) out.push(i);
  return out;
}

/** Tiles zoned for `zone`. */
function zonedCount(world: World, zone: number): number {
  let count = 0;
  for (let i = 0; i < world.zone.length; i++) if (world.zone[i] === zone) count++;
  return count;
}

/** Share (percent) of the reachable grass that is zoned or road. */
export function coverPercent(world: World, layout: PlannedLayout): number {
  let grass = 0;
  let used = 0;
  for (let i = 0; i < world.zone.length; i++) {
    if (!layout.reachableGrass[i]) continue;
    grass++;
    if (world.zone[i] !== Zone.None || world.road[i] === 1) used++;
  }
  return grass === 0 ? 0 : (100 * used) / grass;
}

/** The city fully grown: a 1x1 Building at the highest level on every zoned tile. */
export function fullyGrown(world: World): World {
  const grown = cloneWorld(world);
  for (let i = 0; i < grown.zone.length; i++) {
    if (grown.zone[i] === Zone.None) continue;
    grown.building[i] = grown.zone[i]!;
    grown.lot[i] = i + 1;
    grown.lotSize[i] = 1;
    grown.lotDepth[i] = 1;
    grown.level[i] = MAX_LEVEL;
  }
  return grown;
}

export interface CheckOptions {
  /** A poor map may not fit every zone or two Stations; everything else must still hold. */
  readonly poor?: boolean;
}

/** Every rule of a Planned city (PRD M8 acceptance criteria 1 to 4), checked on `world`. */
export function checkPlannedCity(
  world: World,
  original: World,
  layout: PlannedLayout,
  options: CheckOptions = {},
): void {
  const { width, height } = world;
  const n = width * height;
  const label = `seed ${world.seed} size ${width}`;

  // The map itself: water is left alone, and Elevation but for the motorway's cutting and the
  // tunnels' hills; forests only go under networks.
  for (let i = 0; i < n; i++) {
    expect(world.terrain[i] === Terrain.Water, label).toBe(original.terrain[i] === Terrain.Water);
    if (!layout.reshaped[i]) expect(world.elevation[i], label).toBe(original.elevation[i]);
    if (original.terrain[i] === Terrain.Trees && world.terrain[i] !== Terrain.Trees)
      expect(
        world.road[i] + world.rail[i] + world.motorway[i],
        `${label}: trees cleared at ${i}`,
      ).toBeGreaterThan(0);
    if (world.zone[i] !== Zone.None) expect(original.terrain[i], label).toBe(Terrain.Grass);
    // A Station stands on its rail, which may have cleared trees.
    if (world.building[i] !== BuildingKind.None && world.building[i] !== BuildingKind.Station)
      expect(original.terrain[i], `${label}: building on ${i}`).toBe(Terrain.Grass);
  }

  // 1. One Road network; 2. one Rail network, Stations touching rail and road.
  expect(networkPieces(world, 'road'), label).toBe(1);
  expect(networkPieces(world, 'rail'), label).toBeLessThanOrEqual(1);
  const lots = origins(world);
  const stations = lots.filter((o) => world.building[o] === BuildingKind.Station);
  if (!options.poor) expect(stations.length, label).toBeGreaterThanOrEqual(2);
  for (const o of stations) {
    expect(world.rail[o], label).toBe(1);
    expect(
      rectTouchesRoad(world, { x: o % width, y: (o - (o % width)) / width }, 1, 1),
      label,
    ).toBe(true);
  }

  // No Airport.
  expect(
    lots.some((o) => world.building[o] === BuildingKind.Airport),
    label,
  ).toBe(false);

  // Networks climb one step at a time (a motorway not at all), and Bridges keep within their
  // type's span.
  for (const layer of ['road', 'rail', 'motorway'] as const)
    for (let i = 0; i < n; i++) {
      if (world[layer][i] !== 1 || deckNetworkAt(world, i) === layer) continue;
      const x = i % width;
      const y = (i - x) / width;
      for (const d of NEIGHBOURS) {
        const nx = x + d.x;
        const ny = y + d.y;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = ny * width + nx;
        if (world[layer][j] !== 1 || deckNetworkAt(world, j) === layer) continue;
        expect(
          Math.abs(world.elevation[i]! - world.elevation[j]!),
          `${label}: ${layer} too steep`,
        ).toBeLessThanOrEqual(layer === 'motorway' ? 0 : ELEVATION.maxNetworkStep);
      }
    }
  const bridged = new Set<number>();
  for (let i = 0; i < n; i++) {
    if (world.bridge[i] === 0 || bridged.has(i)) continue;
    const tiles = bridgeTiles(world, i);
    for (const t of tiles) bridged.add(t);
    const type = bridgeTypeAt(world, i)!;
    const network = BRIDGE_TYPES[type.id].network;
    // A motorway Bridge is two tiles wide: each carriageway keeps within the span.
    const span = network === 'motorway' ? tiles.length / 2 : tiles.length;
    expect(span, `${label}: ${type.name}`).toBeLessThanOrEqual(type.maxSpan);
    expect(world[network][i]).toBe(1);
    // Over water, or (for road and rail) a flyover over the motorway.
    if (network === 'motorway')
      expect(
        tiles.some((t) => world.terrain[t] === Terrain.Water),
        label,
      ).toBe(true);
    else
      for (const t of tiles)
        expect(
          world.terrain[t] === Terrain.Water || world.motorway[t] === 1,
          `${label}: bridge over land at ${t}`,
        ).toBe(true);
  }

  // Tunnels run under hills, from one Tunnel entrance to another, and the road's water goes with
  // them.
  for (let i = 0; i < n; i++) {
    if (world.roadTunnel[i] === 1) expect(world.waterPipe[i], label).toBe(1);
    if (world.roadTunnel[i] === 1 || world.railTunnel[i] === 1)
      expect(world.road[i] + world.rail[i] + world.motorway[i], label).toBe(0);
    if (world.tunnelPortal[i] === 0) continue;
    const into = portalTarget(world, i);
    expect(into, label).toBeGreaterThanOrEqual(0);
    expect(world.roadTunnel[into]! + world.railTunnel[into]!, label).toBeGreaterThan(0);
    expect(world.roadTunnel[into], label).toBe(world.road[i]);
    expect(world.railTunnel[into], label).toBe(world.rail[i]);
    expect(
      world.elevation[into]! - world.elevation[i]!,
      `${label}: entrance face too low`,
    ).toBeGreaterThanOrEqual(ELEVATION.tunnelFaceSteps);
  }

  // Junctions stand on plain road beside the motorway.
  for (let i = 0; i < n; i++)
    if (world.junction[i] === 1) {
      expect(world.road[i], label).toBe(1);
      expect(world.rail[i] + world.bridge[i] + world.motorway[i], label).toBe(0);
      expect(touchesMotorway(world, i), label).toBe(true);
    }

  // 3. Every zoned tile has road access.
  const distances = roadDistances(world);
  const zoned: number[] = [];
  for (let i = 0; i < n; i++) if (world.zone[i] !== Zone.None) zoned.push(i);
  for (const i of zoned)
    expect(distances[i], `${label}: no road at ${i}`).toBeLessThanOrEqual(ROAD_ACCESS_RANGE);

  // 4. All six zones, in their districts.
  const kinds = new Set(zoned.map((i) => `${world.zone[i]}:${world.density[i]}`));
  if (!options.poor) expect(kinds.size, label).toBe(6);
  const zoneOf = [
    [Zone.Commercial, 1],
    [Zone.Commercial, 0],
    [Zone.Residential, 1],
    [Zone.Residential, 0],
    [Zone.Industrial, 1],
    [Zone.Industrial, 0],
  ];
  for (const i of zoned) {
    const [zone, density] = zoneOf[layout.district[i]!]!;
    expect([world.zone[i], world.density[i]], label).toEqual([zone, density]);
  }

  // Buildings: level ground, road access where needed, never on a network (bar Stations).
  for (const o of lots) {
    const name = placeableNameOf(world.building[o]!);
    expect(name, label).not.toBeNull();
    const { w, h } = footprintOf(name!);
    const x = o % width;
    const y = (o - x) / width;
    expect([world.lotSize[o], world.lotDepth[o]], label).toEqual([w, h]);
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) {
        const t = o + dy * width + dx;
        expect(world.lot[t], label).toBe(o + 1);
        if (name !== 'station') {
          expect(world.elevation[t], `${label}: ${name} not level`).toBe(world.elevation[o]);
          expect(world.road[t] + world.rail[t], label).toBe(0);
        }
      }
    if (needsRoadAccess(name!))
      expect(rectTouchesRoad(world, { x, y }, w, h), `${label}: ${name}`).toBe(true);
    // Polluting power plants stand in the industrial district.
    const plant = powerPlantTypeOf(world.building[o]!);
    if (plant && plant.pollution > 0)
      expect(
        [District.IndustrialHigh, District.IndustrialLow],
        `${label}: ${plant.name} outside the industry`,
      ).toContain(layout.district[o]);
  }

  // Bus stops: beside a road, in the residential districts.
  const stops = lots.filter((o) => world.building[o] === BuildingKind.BusStop);
  if (!options.poor) expect(stops.length, label).toBeGreaterThan(0);
  // Spread through the homes: about one for every four residential plots (each 72 tiles).
  const homes = zonedCount(world, Zone.Residential);
  if (!options.poor)
    expect(stops.length, `${label}: too few Bus stops`).toBeGreaterThanOrEqual(
      Math.floor(homes / 400),
    );
  for (const o of stops)
    expect([District.ResidentialHigh, District.ResidentialLow], label).toContain(
      layout.district[o],
    );

  // Power, water and every core service reach every zoned tile at founding.
  const now = cloneWorld(world);
  updateUtilities(now);
  updateServices(now);
  for (const i of zoned) {
    expect(now.powered[i], `${label}: no power at ${i}`).toBe(1);
    expect(now.watered[i], `${label}: no water at ${i}`).toBe(1);
    for (const category of SERVICE_CATEGORIES)
      expect(now[COVERAGE_LAYERS[category]][i], `${label}: no ${category} at ${i}`).toBeGreaterThan(
        0,
      );
  }

  // Fully grown, the plants, pumps and core services still serve everyone.
  const grown = fullyGrown(world);
  const stats = updateUtilities(grown);
  expect(stats.power.unserved, `${label}: brownout when grown`).toBe(0);
  expect(stats.water.unserved, `${label}: water shortage when grown`).toBe(0);
  for (const r of updateServices(grown)) {
    const type = serviceTypeOf(grown.building[r.origin]!)!;
    expect(r.operating, label).toBe(true);
    expect(r.strength, `${label}: ${type.name} over capacity when grown`).toBe(100);
  }
  for (const i of zoned)
    for (const category of SERVICE_CATEGORIES)
      expect(grown[COVERAGE_LAYERS[category]][i], `${label}: ${category} when grown`).toBe(100);
}
