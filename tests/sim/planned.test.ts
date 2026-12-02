/**
 * Planned cities (PRD §4.4, M8, decision 53, ADR-0015): "Create City" lays a working city out from
 * the Seed while founding. These tests check the layout's result against the acceptance criteria
 * across many seeds on every map size, rather than trusting the layout code.
 */
import { describe, expect, it } from 'vitest';
import { LEISURE_IDS } from '../../src/data/leisure';
import { PARK_IDS, PARK_TYPES } from '../../src/data/parks';
import { ECONOMY, MAP_SIZES, PLANNED, TICKS_PER_MONTH, type MapSize } from '../../src/sim/balance';
import { foundCity, plannedFunds } from '../../src/sim/city';
import { layOutPlannedCity, type PlannedLayout } from '../../src/sim/planned';
import { PLACEABLE_KINDS, serviceTypeOf } from '../../src/sim/placeables';
import { Simulation } from '../../src/sim/simulation';
import { cityTotals } from '../../src/sim/systems/buildings';
import { generateWorld } from '../../src/sim/systems/terrain';
import { loadWorld, saveWorld, SAVE_VERSION } from '../../src/save/snapshot';
import {
  BuildingKind,
  cloneWorld,
  createWorld,
  GameMode,
  hashWorld,
  NEIGHBOURS,
  Terrain,
  tileIndex,
  worldsEqual,
  Zone,
  type World,
} from '../../src/sim/world';
import { checkPlannedCity, coverPercent, networkPieces, origins } from './planned';

const SEEDS: Record<MapSize, readonly number[]> = {
  64: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 42, 1234, 99999, 4000000000],
  128: [1, 2, 3, 7, 21, 77, 2024, 3141592653],
  256: [1, 5, 31337],
};

/**
 * Seeds of awkward maps, found by scanning each size: the most water (the 64 map of seed 40 is
 * two-thirds water and has little grass), cities spread over two or three land masses joined by
 * Bridges (seed 149's 64 map also needs many Bridges over its lakes), and the hilliest.
 */
const AWKWARD: Record<MapSize, { water: number[]; islands: number[]; hills: number[] }> = {
  64: { water: [40, 221, 236], islands: [17, 38, 43, 149], hills: [215, 73, 28] },
  128: { water: [52, 24], islands: [52, 41, 40], hills: [36, 22] },
  256: { water: [16], islands: [12, 5], hills: [9] },
};
const POOREST = 40;

interface Planned {
  readonly world: World;
  readonly original: World;
  readonly layout: PlannedLayout;
}

function plan(seed: number, size: MapSize): Planned {
  return planOn(generateWorld(seed, size));
}

function planOn(original: World): Planned {
  const world = cloneWorld(original);
  const layout = layOutPlannedCity(world);
  return { world, original, layout };
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1]!;
}

/** Building kinds of the extras on the map (parks, landmarks, Leisure venues). */
function extras(world: World): number[] {
  const parkKinds = new Set<number>(PARK_IDS.map((id) => PLACEABLE_KINDS[id]));
  const leisureKinds = new Set<number>(LEISURE_IDS.map((id) => PLACEABLE_KINDS[id]));
  return origins(world)
    .map((o) => world.building[o]!)
    .filter((k) => parkKinds.has(k) || leisureKinds.has(k))
    .sort((a, b) => a - b);
}

/** Land masses (4-connected land) of a map: a label per tile (-1 on water) and their grass. */
function landMasses(world: World): { label: Int32Array; grass: number[] } {
  const { width, height } = world;
  const label = new Int32Array(width * height).fill(-1);
  const grass: number[] = [];
  for (let start = 0; start < label.length; start++) {
    if (label[start] !== -1 || world.terrain[start] === Terrain.Water) continue;
    const id = grass.length;
    let count = 0;
    const stack = [start];
    label[start] = id;
    while (stack.length > 0) {
      const i = stack.pop()!;
      if (world.terrain[i] === Terrain.Grass) count++;
      const x = i % width;
      const y = (i - x) / width;
      for (const n of NEIGHBOURS) {
        const nx = x + n.x;
        const ny = y + n.y;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = ny * width + nx;
        if (label[j] === -1 && world.terrain[j] !== Terrain.Water) {
          label[j] = id;
          stack.push(j);
        }
      }
    }
    grass.push(count);
  }
  return { label, grass };
}

/** True where anything of the city stands on tile `i`. */
function built(world: World, i: number): boolean {
  return (
    world.road[i] === 1 ||
    world.rail[i] === 1 ||
    world.zone[i] !== Zone.None ||
    world.building[i] !== BuildingKind.None
  );
}

describe('Planned city layout (#127 to #131)', () => {
  for (const size of MAP_SIZES)
    describe(`${size}x${size} maps`, () => {
      const covers: number[] = [];

      it.each(SEEDS[size])(
        'seed %i: one Road and Rail network, Stations, six zones, utilities and Coverage',
        (seed) => {
          const { world, original, layout } = plan(seed, size);
          checkPlannedCity(world, original, layout);
          const cover = coverPercent(world, layout);
          covers.push(cover);
          // About 75% of the reachable grass is zoned or road. Small maps with many trees or
          // little land lose more of it to buildings, which are sized for the city fully grown.
          expect(cover, `seed ${seed}`).toBeGreaterThanOrEqual(55);
          expect(cover, `seed ${seed}`).toBeLessThanOrEqual(85);
        },
        60_000,
      );

      it('zones and roads cover about 75% of the reachable grass, seed for seed', () => {
        expect(covers).toHaveLength(SEEDS[size].length);
        expect(median(covers)).toBeGreaterThanOrEqual(65);
        expect(median(covers)).toBeLessThanOrEqual(80);
      });
    });

  it('lays out a commercial core with homes around it and industry beyond the rail', () => {
    for (const seed of [1, 2, 3]) {
      const { world, layout } = plan(seed, 128);
      // Average distance from the core of each district's zoned tiles.
      const sum = new Map<number, [number, number]>();
      for (let i = 0; i < world.zone.length; i++) {
        if (world.zone[i] === Zone.None) continue;
        const x = i % world.width;
        const dx = x - layout.core.x;
        const dy = (i - x) / world.width - layout.core.y;
        const key = world.zone[i]! * 2 + world.density[i]!;
        const [total, count] = sum.get(key) ?? [0, 0];
        sum.set(key, [total + dx * dx + dy * dy, count + 1]);
      }
      const mean = (zone: number, density: number): number => {
        const [total, count] = sum.get(zone * 2 + density)!;
        return total / count;
      };
      expect(mean(Zone.Commercial, 1)).toBeLessThan(mean(Zone.Commercial, 0));
      expect(mean(Zone.Commercial, 0)).toBeLessThan(mean(Zone.Residential, 1));
      expect(mean(Zone.Residential, 1)).toBeLessThan(mean(Zone.Residential, 0));
      // Industry sits on one side of the core, beyond the rail: further out than the shops.
      expect(mean(Zone.Commercial, 1)).toBeLessThan(mean(Zone.Industrial, 0));
    }
  });

  it('moves the core and the industry side with the Seed', () => {
    const cores = new Set<string>();
    const sides = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { world, layout } = plan(seed, 64);
      cores.add(`${layout.core.x},${layout.core.y}`);
      let ix = 0;
      let iy = 0;
      for (let i = 0; i < world.zone.length; i++)
        if (world.zone[i] === Zone.Industrial) {
          const x = i % world.width;
          ix += x - layout.core.x;
          iy += (i - x) / world.width - layout.core.y;
        }
      sides.add(
        Math.abs(ix) > Math.abs(iy) ? (ix > 0 ? 'east' : 'west') : iy > 0 ? 'south' : 'north',
      );
    }
    expect(cores.size).toBeGreaterThan(4);
    expect(sides.size).toBeGreaterThan(1);
  });

  it('has more Stations and Bus stops on larger maps', () => {
    const count = (world: World, kind: number): number =>
      origins(world).filter((o) => world.building[o] === kind).length;
    const small = plan(7, 64).world;
    const large = plan(7, 256).world;
    expect(count(large, BuildingKind.Station)).toBeGreaterThan(count(small, BuildingKind.Station));
    expect(count(large, BuildingKind.BusStop)).toBeGreaterThan(count(small, BuildingKind.BusStop));
  }, 60_000);
});

describe('Rail lines, the motorway and tunnels in a Planned city', () => {
  /** Straight rail lines (rows and columns with a run of track, tunnels included, of 8 or more). */
  function railLines(world: World): number {
    const { width, height } = world;
    const on = (x: number, y: number): boolean => {
      const i = tileIndex(world, x, y);
      return world.rail[i] === 1 || world.railTunnel[i] === 1;
    };
    let lines = 0;
    for (const rows of [true, false]) {
      const across = rows ? height : width;
      const along = rows ? width : height;
      for (let a = 0; a < across; a++) {
        let run = 0;
        let longest = 0;
        for (let b = 0; b < along; b++) {
          run = (rows ? on(b, a) : on(a, b)) ? run + 1 : 0;
          longest = Math.max(longest, run);
        }
        if (longest >= 8) lines++;
      }
    }
    return lines;
  }

  const count = (layer: Uint8Array): number => layer.reduce((sum, v) => sum + (v ? 1 : 0), 0);
  let fourLines = 0;

  for (const size of MAP_SIZES)
    it.each(SEEDS[size])(
      `${size} map, seed %i: several rail lines, a motorway with junctions, and road and rail tunnels`,
      (seed) => {
        const { world } = plan(seed, size);
        // Rail lines across and along the city (four where the land allows: see below).
        const lines = railLines(world);
        expect(lines, `seed ${seed}`).toBeGreaterThanOrEqual(2);
        if (lines >= 4) fourLines++;
        // A motorway across the map (at least half of it), two tiles wide, joined to the roads.
        expect(count(world.motorway), `seed ${seed}`).toBeGreaterThanOrEqual(size);
        expect(count(world.junction), `seed ${seed}`).toBeGreaterThan(0);
        // Roads and rail tunnelled through hills, with an entrance at each end.
        expect(count(world.roadTunnel), `seed ${seed}`).toBeGreaterThan(0);
        expect(count(world.railTunnel), `seed ${seed}`).toBeGreaterThan(0);
        expect(count(world.tunnelPortal), `seed ${seed}`).toBeGreaterThanOrEqual(4);
      },
      60_000,
    );

  it('lays two lines across the city and two along it on most maps, a loop round the core', () => {
    const maps = MAP_SIZES.reduce((sum, size) => sum + SEEDS[size].length, 0);
    expect(fourLines * 100).toBeGreaterThanOrEqual(maps * 75);
  });

  it('has more tunnels and junctions on larger maps', () => {
    const small = plan(7, 64).world;
    const large = plan(7, 256).world;
    expect(count(large.tunnelPortal)).toBeGreaterThan(count(small.tunnelPortal));
    expect(count(large.junction)).toBeGreaterThan(count(small.junction));
  }, 60_000);

  it('lays no motorway on a map where it would cut the city off from its land', () => {
    // The poorest map: whatever it lays, it still meets every rule (checked above); and where a
    // motorway is laid, the city keeps every zone kind the city without one has.
    const { world, original, layout } = plan(POOREST, 64);
    checkPlannedCity(world, original, layout, { poor: true });
  });
});

describe('Founding a Planned city (#127, #133)', () => {
  it('founds the same city from the same Seed, and different cities from different Seeds', () => {
    for (const size of MAP_SIZES) {
      const a = foundCity({ seed: 77, size, planned: true });
      const b = foundCity({ seed: 77, size, planned: true });
      expect(worldsEqual(a, b)).toBe(true);
      expect(hashWorld(a)).toBe(hashWorld(b));
      expect(hashWorld(foundCity({ seed: 78, size, planned: true }))).not.toBe(hashWorld(a));
    }
  }, 60_000);

  it('is the generated map with the layout on it, in the chosen mode and options', () => {
    const options = { disasters: false, monster: true };
    const world = foundCity({ seed: 9, size: 64, mode: GameMode.Sandbox, options, planned: true });
    const { world: expected } = plan(9, 64);
    expected.mode = GameMode.Sandbox;
    expected.options = { ...options };
    expect(worldsEqual(world, expected)).toBe(true);
  });

  it('charges nothing and leaves nothing to undo', () => {
    const sim = new Simulation(foundCity({ seed: 3, size: 64, planned: true }));
    expect(sim.canUndo).toBe(false);
    expect(sim.canRedo).toBe(false);
    expect(sim.world.tick).toBe(0);
  });

  it('starts a Standard city with 24 months of upkeep, and never less than the usual funds', () => {
    for (const size of MAP_SIZES) {
      const world = foundCity({ seed: 21, size, mode: GameMode.Standard, planned: true });
      const upkeep = cityTotals(world).upkeep;
      expect(upkeep).toBeGreaterThan(0);
      expect(world.funds).toBe(Math.max(PLANNED.fundedMonths * upkeep, ECONOMY.startingFunds));
      expect(world.funds).toBe(plannedFunds(world));
    }
    // A map with almost no city still starts with the usual funds.
    const islet = createWorld(64, 64, 1);
    islet.terrain.fill(Terrain.Water);
    expect(plannedFunds(islet)).toBe(ECONOMY.startingFunds);
  }, 60_000);

  it('leaves Sandbox funds, ordinary cities and Scenarios as they were', () => {
    const sandbox = foundCity({ seed: 21, size: 64, mode: GameMode.Sandbox, planned: true });
    expect(sandbox.funds).toBe(ECONOMY.startingFunds);
    const ordinary = foundCity({ seed: 21, size: 64 });
    expect(ordinary.funds).toBe(ECONOMY.startingFunds);
    expect(worldsEqual(ordinary, foundCity({ seed: 21, size: 64, planned: false }))).toBe(true);
    let built = 0;
    for (let i = 0; i < ordinary.road.length; i++)
      if (ordinary.road[i] || ordinary.zone[i]) built++;
    expect(built).toBe(0);
    // A Scenario keeps its own map and funds, even if "Create City" was ticked.
    const scenario = foundCity({ seed: 1, size: 64, scenario: 'flood-plain', planned: true });
    expect(worldsEqual(scenario, foundCity({ seed: 1, size: 64, scenario: 'flood-plain' }))).toBe(
      true,
    );
  });

  it('saves and loads exactly, with no new save version and no "planned" flag', () => {
    const world = foundCity({ seed: 5, size: 128, planned: true });
    const save = saveWorld(world);
    expect(save.version).toBe(SAVE_VERSION);
    // Traffic lights and roundabouts (save version 7) came later; Planned cities added none.
    expect(SAVE_VERSION).toBe(7);
    expect(JSON.stringify(Object.keys(save)).toLowerCase()).not.toContain('planned');
    expect(worldsEqual(loadWorld(JSON.parse(JSON.stringify(save))), world)).toBe(true);
  });
});

describe('Random parks, leisure venues, landmarks and other services (#131)', () => {
  it('gives each Seed its own repeatable mix, with at least one of each kind', () => {
    const mixes = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { world } = plan(seed, 128);
      const mix = extras(world);
      expect(extras(plan(seed, 128).world)).toEqual(mix);
      mixes.add(mix.join());
      const kinds = origins(world).map((o) => world.building[o]!);
      const isPark = (k: number): boolean =>
        PARK_IDS.some((id) => PLACEABLE_KINDS[id] === k && !PARK_TYPES[id].landmark);
      const isLandmark = (k: number): boolean =>
        PARK_IDS.some((id) => PLACEABLE_KINDS[id] === k && PARK_TYPES[id].landmark);
      const isLeisure = (k: number): boolean => LEISURE_IDS.some((id) => PLACEABLE_KINDS[id] === k);
      expect(kinds.some(isPark), `seed ${seed} parks`).toBe(true);
      expect(kinds.some(isLandmark), `seed ${seed} landmarks`).toBe(true);
      expect(kinds.some(isLeisure), `seed ${seed} leisure`).toBe(true);
    }
    expect(mixes.size).toBe(6);
  }, 60_000);

  it('picks a selection, not the whole catalogue, and more on bigger maps', () => {
    const counts = MAP_SIZES.map((size) => extras(plan(31, size).world).length);
    expect(counts[0]).toBeLessThan(counts[1]!);
    expect(counts[1]).toBeLessThan(counts[2]!);
    expect(counts[2]).toBeLessThan(PARK_IDS.length + LEISURE_IDS.length);
    // Other services beyond the core ones appear too.
    const core = new Set([
      'fireStation',
      'fireHeadquarters',
      'policeStation',
      'policeHeadquarters',
    ]);
    const { world } = plan(31, 256);
    const others = origins(world)
      .map((o) => serviceTypeOf(world.building[o]!))
      .filter((t) => t && !core.has(t.id) && t.category !== 'health' && t.category !== 'education');
    expect(others.length).toBeGreaterThan(0);
  }, 60_000);
});

describe('Awkward maps (#132)', () => {
  const cases = MAP_SIZES.flatMap((size) =>
    [...new Set([...AWKWARD[size].water, ...AWKWARD[size].islands, ...AWKWARD[size].hills])].map(
      (seed) => [size, seed] as const,
    ),
  );
  it.each(cases)(
    '%i map, seed %i: still meets every rule',
    (size, seed) => {
      const { world, original, layout } = plan(seed, size);
      checkPlannedCity(world, original, layout, { poor: size === 64 && seed === POOREST });
    },
    60_000,
  );

  it.each(MAP_SIZES)(
    '%i maps: Bridges reach other big land masses, small islands are left alone',
    (size) => {
      let joined = 0;
      for (const seed of AWKWARD[size].islands) {
        const { world, original } = plan(seed, size);
        const { label, grass } = landMasses(original);
        const used = new Set<number>();
        for (let i = 0; i < label.length; i++)
          if (label[i]! >= 0 && built(world, i)) used.add(label[i]!);
        for (const mass of used)
          expect(grass[mass]!, `seed ${seed}`).toBeGreaterThanOrEqual(PLANNED.minIslandGrass);
        if (used.size > 1) joined++;
        expect(networkPieces(world, 'road')).toBe(1);
      }
      expect(joined).toBe(AWKWARD[size].islands.length - (size === 64 ? 1 : 0));
    },
    60_000,
  );

  it('climbs hills on Ramps a step at a time and keeps Buildings level', () => {
    // The rule itself is checked by `checkPlannedCity`; here the roads really do climb.
    for (const size of MAP_SIZES)
      for (const seed of AWKWARD[size].hills) {
        const { world } = plan(seed, size);
        let onHills = 0;
        for (let i = 0; i < world.road.length; i++)
          if (world.road[i] && world.elevation[i]! >= 2) onHills++;
        expect(onHills, `${size} seed ${seed}`).toBeGreaterThan(100);
      }
  }, 60_000);

  /** A water world with grass rectangles (inclusive corners). */
  function islands(size: MapSize, rects: readonly [number, number, number, number][]): World {
    const world = createWorld(size, size, 7);
    world.terrain.fill(Terrain.Water);
    for (const [x0, y0, x1, y1] of rects)
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) world.terrain[tileIndex(world, x, y)] = Terrain.Grass;
    return world;
  }

  it('bridges a narrow strait, but not a wide one or to an islet', () => {
    // A main island, a second one across a 5-tile strait, a third 30 tiles away, an islet nearby.
    const world = islands(128, [
      [4, 4, 60, 123],
      [66, 4, 90, 123],
      [121, 60, 125, 66],
      [62, 2, 63, 3],
    ]);
    const { world: city, original, layout } = planOn(world);
    checkPlannedCity(city, original, layout);
    const { label } = landMasses(original);
    const used = new Set<number>();
    for (let i = 0; i < label.length; i++)
      if (label[i]! >= 0 && built(city, i)) used.add(label[i]!);
    const mass = (x: number, y: number): number => label[tileIndex(original, x, y)]!;
    expect(used.has(mass(10, 10))).toBe(true);
    expect(used.has(mass(70, 10))).toBe(true);
    expect(used.has(mass(122, 61))).toBe(false);
    expect(used.has(mass(62, 2))).toBe(false);
    let bridges = 0;
    for (let i = 0; i < city.bridge.length; i++) if (city.bridge[i]) bridges++;
    expect(bridges).toBeGreaterThan(0);
  });

  it('builds what fits on a map with too little grass, without error', () => {
    for (const size of MAP_SIZES) {
      // A 14x14 island: not even room for every zone and two Stations.
      const { world, original, layout } = planOn(islands(size, [[20, 20, 33, 33]]));
      checkPlannedCity(world, original, layout, { poor: true });
      expect(networkPieces(world, 'road')).toBe(1);
      let zoned = 0;
      for (let i = 0; i < world.zone.length; i++) if (world.zone[i] !== Zone.None) zoned++;
      expect(zoned).toBeGreaterThan(0);
    }
    // No land at all, and a single tile of it: nothing to build, and no error.
    for (const rects of [[], [[30, 30, 30, 30]]] as [number, number, number, number][][]) {
      const { world } = planOn(islands(64, rects));
      expect(origins(world)).toHaveLength(0);
      expect(networkPieces(world, 'road')).toBe(0);
    }
    // The poorest generated map still founds a valid city.
    const poor = plan(POOREST, 64);
    checkPlannedCity(poor.world, poor.original, poor.layout, { poor: true });
  });
});

/**
 * PRD M8 acceptance criterion 5: after `GROWTH_MONTHS` simulated Months, residential, commercial
 * and industrial Buildings have all grown, the population is above `GROWTH_POPULATION`, and a
 * Standard city's funds never went negative. Both figures are recorded in PRD M8.
 */
const GROWTH_MONTHS = 12;
const GROWTH_POPULATION = 1000;
const GROWTH_SEEDS: readonly [MapSize, number][] = [
  [64, 1],
  [64, 2],
  [64, 3],
  [64, POOREST],
  [128, 1],
  [128, 2],
  [256, 1],
];

describe('Planned cities grow (#133)', () => {
  it.each(GROWTH_SEEDS)(
    '%i map, seed %i: grows all three zone types and stays solvent',
    (size, seed) => {
      const world = foundCity({
        seed,
        size,
        mode: GameMode.Standard,
        options: { disasters: false, monster: false },
        planned: true,
      });
      const sim = new Simulation(world);
      let lowest = world.funds;
      for (let tick = 0; tick < GROWTH_MONTHS * TICKS_PER_MONTH; tick++) {
        sim.tick();
        lowest = Math.min(lowest, world.funds);
      }
      const { population, buildings } = cityTotals(world);
      expect(buildings.residential).toBeGreaterThan(0);
      expect(buildings.commercial).toBeGreaterThan(0);
      expect(buildings.industrial).toBeGreaterThan(0);
      expect(population).toBeGreaterThan(GROWTH_POPULATION);
      expect(lowest).toBeGreaterThanOrEqual(0);
      expect(sim.bankrupt).toBe(false);
    },
    120_000,
  );
});
