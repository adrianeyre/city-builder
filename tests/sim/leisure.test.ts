/** Leisure venues: #40 football stadium (and the shared venue model), #41 ice rink. */
import { describe, expect, it } from 'vitest';
import { LEISURE_IDS, LEISURE_TYPES, type LeisureType } from '../../src/data/leisure';
import { validateLeisureTypes } from '../../src/data/validate';
import { BUILDINGS } from '../../src/sim/balance';
import { applyCommand, lockedReason, placementProblem } from '../../src/sim/commands';
import { upkeepOf, PLACEABLE_KINDS } from '../../src/sim/placeables';
import { Simulation } from '../../src/sim/simulation';
import { updateLayers } from '../../src/sim/systems/layers';
import { updateServices } from '../../src/sim/systems/services';
import { BuildingKind, tileIndex, type World } from '../../src/sim/world';
import { addLot, flatWorld, runMonths } from './helpers';

const at = (world: World, x: number, y: number): number => tileIndex(world, x, y);

/** A world with a road along row 20 and `homes` 1x1 homes far from where the venue goes. */
function town(homes: number, size = 64): World {
  const world = flatWorld(size);
  applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 20 }, to: { x: size - 1, y: 20 } });
  for (let k = 0; k < homes; k++) addLot(world, k % size, size - 1 - Math.floor(k / size), 1, 1);
  return world;
}

const unlockHomes = (id: keyof typeof LEISURE_TYPES): number =>
  LEISURE_TYPES[id].unlockPopulation / BUILDINGS.residentsPerTile;

describe('leisure venue data (#40, #41)', () => {
  it('defines footprint, unlock population, effects, cost and upkeep', () => {
    expect(LEISURE_IDS.slice(0, 2)).toEqual(['footballStadium', 'iceRink']);
    expect(LEISURE_IDS).toHaveLength(27);
    expect(LEISURE_TYPES.footballStadium.footprint).toEqual({ w: 8, h: 10 });
    expect(validateLeisureTypes()).toEqual([]);
    const { footballStadium: stadium, iceRink: rink } = LEISURE_TYPES;
    // The ice rink is smaller than the stadium, with its own unlock, effects, cost and upkeep.
    expect(rink.footprint.w * rink.footprint.h).toBeLessThan(
      stadium.footprint.w * stadium.footprint.h,
    );
    expect(rink.unlockPopulation).not.toBe(stadium.unlockPopulation);
    expect(rink.effects).not.toEqual(stadium.effects);
    expect(rink.cost).toBeLessThan(stadium.cost);
    expect(rink.upkeep).toBeLessThan(stadium.upkeep);
  });

  it('rejects bad values', () => {
    const broken: Record<string, LeisureType> = {
      ...LEISURE_TYPES,
      iceRink: {
        ...LEISURE_TYPES.iceRink,
        unlockPopulation: -1,
        effects: { ...LEISURE_TYPES.iceRink.effects, noise: 500 },
      },
    };
    expect(validateLeisureTypes(broken)).toEqual([
      expect.stringContaining('leisure.iceRink.unlockPopulation'),
      expect.stringContaining('leisure.iceRink.effects.noise'),
    ]);
  });
});

describe('unlocking by population (#40, #41)', () => {
  it('is locked below the milestone, with the reason, and placeable at it', () => {
    for (const id of LEISURE_IDS) {
      const need = LEISURE_TYPES[id].unlockPopulation;
      expect(lockedReason(id, need - 1)).toBe(
        `Unlocks at ${need.toLocaleString('en-GB')} residents`,
      );
      expect(lockedReason(id, need)).toBeNull();
      const locked = town(unlockHomes(id) - 1);
      const { h } = LEISURE_TYPES[id].footprint;
      expect(placementProblem(locked, id, { x: 4, y: 20 - h })).toMatch(/^Unlocks at/);
      const open = town(unlockHomes(id));
      expect(placementProblem(open, id, { x: 4, y: 20 - h })).toBeNull();
      expect(placementProblem(open, id, { x: 4, y: 2 })).toBe('Needs a road along one side');
    }
    expect(lockedReason('fireStation', 0)).toBeNull();
  });

  it('the simulation refuses a locked venue', () => {
    const sim = new Simulation(town(0));
    const patch = sim.execute({ type: 'placeBuilding', kind: 'iceRink', at: { x: 4, y: 14 } });
    expect(patch.indices).toEqual([]);
  });
});

/** A world with homes around the place a venue goes, before and after it is placed. */
function withVenue(id: keyof typeof LEISURE_TYPES): {
  before: World;
  after: World;
  origin: number;
} {
  const make = (): World => {
    const world = town(unlockHomes(id));
    return world;
  };
  const before = make();
  updateServices(before);
  updateLayers(before);
  const after = make();
  const { h } = LEISURE_TYPES[id].footprint;
  const patch = applyCommand(after, { type: 'placeBuilding', kind: id, at: { x: 4, y: 20 - h } });
  expect(patch.indices.length).toBeGreaterThan(0);
  updateServices(after);
  updateLayers(after);
  return { before, after, origin: at(after, 4, 20 - h) };
}

describe.each(LEISURE_IDS)('%s effects (#40, #41)', (id) => {
  const type = LEISURE_TYPES[id];

  it('raises happiness and land value and adds noise in range, fading with distance', () => {
    const { before, after } = withVenue(id);
    const x = 4 + type.footprint.w; // next to the right-hand side
    const near = at(after, x, 18);
    expect(after.happiness[near]! - before.happiness[near]!).toBeGreaterThan(0);
    expect(after.landValue[near]! - before.landValue[near]!).toBeGreaterThan(0);
    expect(after.noise[near]!).toBeGreaterThan(before.noise[near]!);
    // Further out (both points beyond the noise) the effect is smaller.
    const gain = (x: number): number => {
      const i = at(after, 4 + type.footprint.w + x, 18);
      return after.happiness[i]! - before.happiness[i]!;
    };
    expect(gain(type.range - 1)).toBeLessThan(gain(type.effects.noiseRange + 1));
    expect(gain(type.range - 1)).toBeGreaterThanOrEqual(0);
    const far = at(after, 4 + type.footprint.w + type.range + 1, 18);
    expect(after.happiness[far]).toBe(before.happiness[far]);
    expect(after.landValue[far]).toBe(before.landValue[far]);
    const quiet = at(after, 4 + type.footprint.w + type.effects.noiseRange + 1, 18);
    expect(after.noise[quiet]).toBe(before.noise[quiet]);
  });

  it('adds traffic load to nearby roads only', () => {
    const { before, after } = withVenue(id);
    const road = at(after, 5, 20);
    expect(before.traffic[road]).toBe(0);
    expect(after.traffic[road]).toBeGreaterThan(0);
    expect(after.traffic[at(after, 5, 19)]).toBe(0); // not a road tile
    const farRoad = at(after, 4 + type.footprint.w + type.effects.trafficRange + 1, 20);
    expect(after.traffic[farRoad]).toBe(0);
  });

  it('costs its upkeep every Month', () => {
    const { after, origin } = withVenue(id);
    expect(after.building[origin]).toBe(PLACEABLE_KINDS[id]);
    expect(after.lotSize[origin]).toBe(type.footprint.w);
    expect(after.lotDepth[origin]).toBe(type.footprint.h);
    expect(upkeepOf(after.building[origin]!)).toBe(type.upkeep);
    const sim = new Simulation(after);
    runMonths(sim, 1);
    expect(sim.world.lastBudget.expenses.leisure).toBe(type.upkeep);
  });
});

it('the stadium is a single 8x10 Building', () => {
  const { after, origin } = withVenue('footballStadium');
  let tiles = 0;
  for (let i = 0; i < after.lot.length; i++) if (after.lot[i] === origin + 1) tiles += 1;
  expect(tiles).toBe(80);
  expect(after.building[origin]).toBe(BuildingKind.FootballStadium);
});
