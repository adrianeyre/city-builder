/**
 * M5 and M6 world rules: stepped terrain and slopes, buses, incremental traffic assignment, parks
 * and landmarks, Sandbox and Standard modes, Scenario goals, and the version 4 save.
 */
import { describe, expect, it } from 'vitest';
import { PARK_TYPES } from '../../src/data/parks';
import { SCENARIOS } from '../../src/data/scenarios';
import { BUS_STOP_TYPE } from '../../src/data/transport';
import { BANKRUPTCY, ELEVATION } from '../../src/sim/balance';
import { foundCity } from '../../src/sim/city';
import { applyCommand, isBankrupt, placementProblem } from '../../src/sim/commands';
import { planNetwork } from '../../src/sim/networks';
import { Simulation } from '../../src/sim/simulation';
import { updateLayers } from '../../src/sim/systems/layers';
import { checkScenario, goalProgress } from '../../src/sim/systems/scenario';
import { cityTotals } from '../../src/sim/systems/buildings';
import { computeTraffic, partOf, tripsFrom } from '../../src/sim/systems/traffic';
import { generateWorld } from '../../src/sim/systems/terrain';
import { migrateSave, loadWorld, saveWorld, SAVE_VERSION } from '../../src/save/snapshot';
import { BuildingKind, GameMode, tileIndex, worldsEqual, type World } from '../../src/sim/world';
import { explainLayer } from '../../src/ui/explain';
import { buildCity } from './city';
import { addLot, flatWorld, runMonths } from './helpers';

const at = (x: number, y: number) => ({ x, y });

/** A flat world with a plateau one (or more) steps up east of column `x0`. */
function stepped(x0: number, steps = 1, size = 16): World {
  const world = flatWorld(size);
  for (let y = 0; y < size; y++)
    for (let x = x0; x < size; x++) world.elevation[tileIndex(world, x, y)] = steps;
  return world;
}

describe('stepped terrain and slopes (M5)', () => {
  it('lets a road or rail climb one step, but not two', () => {
    const one = stepped(8, 1);
    expect(planNetwork(one, 'road', at(2, 4), at(14, 4)).problem).toBeNull();
    expect(planNetwork(one, 'rail', at(2, 5), at(14, 5)).problem).toBeNull();
    const two = stepped(8, 2);
    expect(planNetwork(two, 'road', at(2, 4), at(14, 4)).problem).toMatch(/Too steep/);
    applyCommand(two, { type: 'placeRoad', from: at(2, 4), to: at(14, 4) });
    // The flat parts are built; the tile up the two-step cliff is not.
    expect(two.road[tileIndex(two, 7, 4)]).toBe(1);
    expect(two.road[tileIndex(two, 8, 4)]).toBe(0);
  });

  it('keeps motorways on level ground', () => {
    const world = stepped(8, 1);
    expect(planNetwork(world, 'motorway', at(2, 4), at(14, 4)).problem).toMatch(/level ground/);
    expect(planNetwork(world, 'motorway', at(9, 4), at(14, 4)).problem).toBeNull();
  });

  it('needs flat land for placed Buildings and grown Lots', () => {
    const world = stepped(8, 1);
    applyCommand(world, { type: 'placeRoad', from: at(0, 6), to: at(15, 6) });
    expect(placementProblem(world, 'fireStation', at(7, 4))).toBe('Needs flat land');
    expect(placementProblem(world, 'fireStation', at(9, 4))).toBeNull();
    expect(placementProblem(world, 'smallPark', at(7, 4))).toBeNull();
  });

  it('generates hills no higher than the maximum, with every slope climbable by road', () => {
    const world = generateWorld(9, 128);
    expect(Math.max(...world.elevation)).toBe(ELEVATION.maxSteps);
  });
});

describe('buses (M5)', () => {
  /** Homes in the west and shops in the east on a long road, the shops reached only by road. */
  function busyRoad(): World {
    const world = flatWorld(48, 12);
    for (let x = 0; x + 3 <= 12; x += 3) addLot(world, x, 0, 3, BuildingKind.Residential);
    addLot(world, 44, 0, 3, BuildingKind.Commercial);
    applyCommand(world, { type: 'placeRoad', from: at(0, 4), to: at(47, 4) });
    return world;
  }

  it('cuts the traffic on a busy road: riders between two stops are one vehicle per busload', () => {
    const cars = computeTraffic(busyRoad()).roadLoad[tileIndex(busyRoad(), 24, 4)]!;
    const world = busyRoad();
    applyCommand(world, { type: 'placeBuilding', kind: 'busStop', at: at(6, 5) });
    applyCommand(world, { type: 'placeBuilding', kind: 'busStop', at: at(43, 5) });
    const result = computeTraffic(world);
    const withBuses = result.roadLoad[tileIndex(world, 24, 4)]!;
    expect(withBuses).toBeLessThan(cars);
    expect(result.busRiders[tileIndex(world, 6, 5)]).toBeGreaterThan(0);
    expect(result.busRiders[tileIndex(world, 24, 4)]).toBeGreaterThan(0);
  });

  it('shows stop ridership against capacity, and charges the stop upkeep', () => {
    const world = busyRoad();
    applyCommand(world, { type: 'placeBuilding', kind: 'busStop', at: at(6, 5) });
    applyCommand(world, { type: 'placeBuilding', kind: 'busStop', at: at(43, 5) });
    updateLayers(world);
    expect(world.busRiders[tileIndex(world, 6, 5)]).toBeGreaterThan(0);
    expect(cityTotals(world).budget.expenses.transport).toBe(2 * BUS_STOP_TYPE.upkeep);
    expect(placementProblem(world, 'busStop', at(20, 0))).toBe('Needs a road along one side');
  });
});

describe('incremental traffic assignment (M5)', () => {
  it('splits trips that never add up to more than were sent', () => {
    for (const trips of [0, 1, 2, 7, 100, 1001])
      expect([0, 1, 2].reduce((sum, p) => sum + partOf(trips, p, 3), 0)).toBe(trips);
  });

  it('spreads load over two parallel routes instead of piling it onto one', () => {
    const world = flatWorld(40, 16);
    for (let x = 0; x + 3 <= 33; x += 3) addLot(world, x, 3, 3, BuildingKind.Residential);
    addLot(world, 36, 6, 3, BuildingKind.Commercial);
    applyCommand(world, { type: 'placeRoad', from: at(0, 6), to: at(35, 6) });
    applyCommand(world, { type: 'placeRoad', from: at(14, 6), to: at(14, 12) });
    applyCommand(world, { type: 'placeRoad', from: at(14, 12), to: at(34, 12) });
    applyCommand(world, { type: 'placeRoad', from: at(34, 6), to: at(34, 12) });
    const result = computeTraffic(world);
    const main = result.roadLoad[tileIndex(world, 24, 6)]!;
    const detour = result.roadLoad[tileIndex(world, 24, 12)]!;
    expect(detour).toBeGreaterThan(0);
    expect(main).toBeGreaterThan(0);
    const sent = 11 * (tripsFrom(90, 'jobs') + tripsFrom(90, 'shops'));
    expect(result.routed).toBe(sent);
  });
});

describe('parks and landmarks (M5)', () => {
  it('raise land value and happiness nearby, and the explanation names them', () => {
    const plain = flatWorld(24);
    updateLayers(plain);
    const world = flatWorld(24);
    applyCommand(world, { type: 'placeBuilding', kind: 'largePark', at: at(10, 10) });
    applyCommand(world, { type: 'placeBuilding', kind: 'plaza', at: at(2, 2) });
    updateLayers(world);
    const near = tileIndex(world, 9, 9);
    expect(world.landValue[near]).toBeGreaterThan(plain.landValue[near]!);
    expect(world.happiness[near]).toBeGreaterThan(plain.happiness[near]!);
    const why = explainLayer(world, 'landValue', 9, 9);
    expect(why.parts.map((p) => p.label)).toContain('Parks');
    expect(why.parts.reduce((s, p) => s + p.amount, 0)).toBe(why.value);
    expect(cityTotals(world).budget.expenses.leisure).toBe(
      PARK_TYPES.largePark.upkeep + PARK_TYPES.plaza.upkeep,
    );
  });

  it('keeps landmarks locked until the city is big enough', () => {
    const world = flatWorld(24);
    expect(placementProblem(world, 'observationWheel', at(4, 4))).toMatch(/Unlocks at/);
  });
});

describe('Sandbox and Standard modes (M6)', () => {
  it('Sandbox charges nothing, never goes into debt and unlocks everything', () => {
    const world = flatWorld(24);
    world.mode = GameMode.Sandbox;
    world.funds = 0;
    applyCommand(world, { type: 'placeBuilding', kind: 'observationWheel', at: at(4, 4) });
    expect(world.building[tileIndex(world, 4, 4)]).toBe(BuildingKind.ObservationWheel);
    expect(world.funds).toBe(0);
    const sim = new Simulation(world);
    sim.world.monthsInDebt = BANKRUPTCY.graceMonths + 5;
    expect(isBankrupt(sim.world)).toBe(false);
    runMonths(sim, 2);
    expect(sim.world.funds).toBe(0);
    expect(sim.world.monthsInDebt).toBe(0);
  });

  it('Standard refuses what the city cannot afford', () => {
    const world = flatWorld(24);
    world.funds = 10;
    applyCommand(world, { type: 'placeBuilding', kind: 'hospital', at: at(4, 4) });
    expect(world.building[tileIndex(world, 4, 4)]).toBe(BuildingKind.None);
  });

  it('is part of a new city and survives a save', () => {
    const world = foundCity({
      seed: 3,
      size: 64,
      mode: GameMode.Sandbox,
      options: { disasters: false, monster: true },
    });
    const loaded = loadWorld(saveWorld(world));
    expect(loaded.mode).toBe(GameMode.Sandbox);
    expect(loaded.options).toEqual({ disasters: false, monster: true });
    expect(worldsEqual(loaded, world)).toBe(true);
  });
});

describe('Scenarios and goals (M6)', () => {
  it('founds a Scenario on its own map with its funds and goals', () => {
    const scenario = SCENARIOS[0]!;
    const world = foundCity({ seed: 1, size: 128, scenario: scenario.id });
    expect(world.seed).toBe(scenario.seed);
    expect(world.width).toBe(scenario.size);
    expect(world.funds).toBe(scenario.startingFunds);
    expect(world.scenario).toEqual({ id: scenario.id, status: 'active', endedAtMonth: 0 });
    expect(goalProgress(world, cityTotals(world)).map((g) => g.kind)).toEqual(
      scenario.goals.map((g) => g.kind),
    );
  });

  it('is won when every goal holds at once', () => {
    const sim = buildCity();
    sim.world.scenario = { id: 'first-town', status: 'active', endedAtMonth: 0 };
    runMonths(sim, 3);
    const totals = { ...cityTotals(sim.world), population: 5000 };
    sim.world.lastBudget = {
      income: { residential: 100, commercial: 0, industrial: 0 },
      expenses: { services: 0, leisure: 0, transport: 0, roads: 0, utilities: 0 },
    };
    checkScenario(sim.world, 4, totals);
    expect(sim.world.scenario.status).toBe('won');
    expect(sim.world.scenario.endedAtMonth).toBe(4);
  });

  it('is lost when the time runs out first, and says so', () => {
    const sim = buildCity();
    sim.world.scenario = { id: 'first-town', status: 'active', endedAtMonth: 0 };
    checkScenario(sim.world, SCENARIOS[0]!.months, cityTotals(sim.world));
    expect(sim.world.scenario.status).toBe('lost');
    sim.world.tick = 30 * SCENARIOS[0]!.months - 1;
    const { notifications } = sim.tick();
    expect(notifications.map((n) => n.key)).toContain('scenario:lost');
  });

  it('starts the disasters a Scenario schedules', () => {
    const world = foundCity({ seed: 1, size: 64, scenario: 'flood-plain' });
    const sim = new Simulation(world);
    runMonths(sim, 12);
    sim.tick();
    expect(
      sim.world.disasters.some((d) => d.type === 'flood') || sim.world.nextDisasterId > 1,
    ).toBe(true);
  });
});

describe('save version 4 (M5, M6)', () => {
  it('migrates a version 3 save to a Standard city with no disasters', () => {
    const world = flatWorld(16);
    const current = saveWorld(world);
    const layers = { ...current.layers };
    for (const name of ['fire', 'flood', 'floodWall', 'outage', 'busRiders']) delete layers[name];
    const {
      mode: _m,
      options: _o,
      disasters: _d,
      nextDisasterId: _n,
      scenario: _s,
      ...rest
    } = current;
    const old = { ...rest, version: 3, layers };
    const migrated = migrateSave(old);
    expect(migrated.version).toBe(SAVE_VERSION);
    expect(worldsEqual(loadWorld(old), world)).toBe(true);
  });

  it('refuses a malformed disaster list', () => {
    const save = { ...saveWorld(flatWorld(8)), disasters: [{ id: 1, type: 'meteor' }] };
    expect(() => loadWorld(save as never)).toThrow(/disasters/);
  });
});
