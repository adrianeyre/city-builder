/** Placement costs with full refunds on undo (#63, ADR-0004). */
import { POWER_PLANT_TYPES } from '../../src/data/utilities';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SERVICE_TYPES } from '../../src/data/services';
import { BRIDGE_TYPES, JUNCTION_TYPE, NETWORK_TYPES } from '../../src/data/transport';
import { COSTS } from '../../src/sim/balance';
import {
  applyCommand,
  bulldozeCost,
  chargeFor,
  commandCost,
  type Command,
} from '../../src/sim/commands';
import { Simulation } from '../../src/sim/simulation';
import { generateWorld } from '../../src/sim/systems/terrain';
import { BuildingKind, cloneWorld, Density, worldsEqual, Zone } from '../../src/sim/world';
import { fundsHintFor, toolCostFor } from '../../src/input/controller';
import { addLot, addWater, flatWorld } from './helpers';

const at = (x: number, y: number) => ({ x, y });

describe('what Commands cost', () => {
  it('charges networks per new tile, plus each bridged tile', () => {
    const world = flatWorld(32);
    addWater(world, 10, 0, 11, 31);
    const road: Command = { type: 'placeRoad', from: at(5, 5), to: at(15, 5), bridge: 'beam' };
    const cost = 11 * NETWORK_TYPES.road.costPerTile + 2 * BRIDGE_TYPES.beam.costPerTile;
    expect(commandCost(world, road)).toBe(cost);
    const funds = world.funds;
    applyCommand(world, road);
    expect(world.funds).toBe(funds - cost);
    // Building over existing road costs nothing more.
    expect(commandCost(world, road)).toBe(0);
  });

  it('charges rail and two-tile-wide motorways per tile', () => {
    const world = flatWorld(32);
    expect(commandCost(world, { type: 'placeRail', from: at(2, 2), to: at(9, 2) })).toBe(
      8 * NETWORK_TYPES.rail.costPerTile,
    );
    expect(commandCost(world, { type: 'placeMotorway', from: at(2, 10), to: at(9, 10) })).toBe(
      16 * NETWORK_TYPES.motorway.costPerTile,
    );
  });

  it('charges power lines, zones (by density), utilities, services and Junctions', () => {
    const world = flatWorld(32);
    expect(commandCost(world, { type: 'placePowerLine', from: at(0, 0), to: at(4, 0) })).toBe(
      5 * COSTS.powerLinePerTile,
    );
    const zone: Command = {
      type: 'paintZone',
      from: at(0, 2),
      to: at(2, 3),
      zone: Zone.Residential,
    };
    expect(commandCost(world, zone)).toBe(6 * COSTS.zonePerTile);
    expect(commandCost(world, { ...zone, density: Density.High })).toBe(
      6 * COSTS.highDensityZonePerTile,
    );
    applyCommand(world, zone);
    // Repainting the same Zone changes nothing and costs nothing; switching density costs again.
    expect(commandCost(world, zone)).toBe(0);
    expect(commandCost(world, { ...zone, density: Density.High })).toBe(
      6 * COSTS.highDensityZonePerTile,
    );
    expect(commandCost(world, { type: 'placeBuilding', kind: 'powerPlant', at: at(10, 10) })).toBe(
      POWER_PLANT_TYPES.powerPlant.cost,
    );
    applyCommand(world, { type: 'placeRoad', from: at(0, 20), to: at(31, 20) });
    expect(commandCost(world, { type: 'placeBuilding', kind: 'fireStation', at: at(4, 18) })).toBe(
      SERVICE_TYPES.fireStation.cost,
    );
    // A placement that is not allowed costs nothing, because nothing is built.
    expect(commandCost(world, { type: 'placeBuilding', kind: 'fireStation', at: at(4, 4) })).toBe(
      0,
    );
    applyCommand(world, { type: 'placeMotorway', from: at(0, 21), to: at(31, 21) });
    expect(commandCost(world, { type: 'placeJunction', at: at(5, 20) })).toBe(JUNCTION_TYPE.cost);
    expect(commandCost(world, { type: 'setTaxRate', rate: 12 })).toBe(0);
  });

  it('charges demolition per tile, a whole Building at a time', () => {
    const world = flatWorld(16);
    addLot(world, 4, 4, 3, BuildingKind.Residential);
    applyCommand(world, { type: 'placeRoad', from: at(0, 0), to: at(5, 0) });
    // One tile of the 3x3 Lot removes all nine; the road tiles cost the clearing price.
    expect(bulldozeCost(world, at(4, 4), at(4, 4))).toBe(9 * COSTS.demolishBuildingPerTile);
    expect(bulldozeCost(world, at(0, 0), at(5, 0))).toBe(6 * COSTS.clearPerTile);
    expect(bulldozeCost(world, at(10, 10), at(12, 12))).toBe(0);
  });

  it('refuses building the city cannot afford, but never demolition', () => {
    const world = flatWorld(16);
    addLot(world, 4, 4, 2, BuildingKind.Commercial);
    world.funds = 30;
    const road: Command = { type: 'placeRoad', from: at(0, 0), to: at(9, 0) };
    expect(chargeFor(world, road)).toBe('unaffordable');
    expect(applyCommand(world, road).indices).toHaveLength(0);
    expect(world.funds).toBe(30);
    const bulldoze: Command = { type: 'bulldoze', from: at(4, 4), to: at(4, 4) };
    expect(chargeFor(world, bulldoze)).toBe(0);
    expect(applyCommand(world, bulldoze).indices.length).toBeGreaterThan(0);
    expect(world.funds).toBe(30);
  });

  it('shows the same cost in the HUD, and says when the city cannot afford it', () => {
    const world = flatWorld(16);
    expect(toolCostFor(world, 'road', at(0, 0), at(9, 0))).toBe(
      10 * NETWORK_TYPES.road.costPerTile,
    );
    expect(toolCostFor(world, 'residential', at(0, 2), at(1, 2), { density: Density.High })).toBe(
      2 * COSTS.highDensityZonePerTile,
    );
    expect(toolCostFor(world, 'pan', null, at(1, 1))).toBeNull();
    expect(fundsHintFor(world, 'road', 100, 40)).toBe('Not enough funds: £60 short');
    expect(fundsHintFor(world, 'road', 100, -5)).toBe(
      'The city is in debt: nothing new can be built',
    );
    expect(fundsHintFor(world, 'bulldoze', 100, 40)).toBe(
      'Free: the city cannot afford demolition',
    );
    expect(fundsHintFor(world, 'road', 40, 100)).toBeNull();
  });
});

describe('undo refunds exactly (#63)', () => {
  it('refunds a Command on undo and charges it again on redo', () => {
    const sim = new Simulation(flatWorld(32));
    const start = sim.world.funds;
    sim.execute({ type: 'placeRoad', from: at(0, 0), to: at(9, 0) });
    sim.execute({ type: 'placeBuilding', kind: 'powerPlant', at: at(3, 3) });
    const spent = 10 * NETWORK_TYPES.road.costPerTile + POWER_PLANT_TYPES.powerPlant.cost;
    expect(sim.world.funds).toBe(start - spent);
    sim.undo();
    expect(sim.world.funds).toBe(start - 10 * NETWORK_TYPES.road.costPerTile);
    sim.undo();
    expect(sim.world.funds).toBe(start);
    sim.redo();
    sim.redo();
    expect(sim.world.funds).toBe(start - spent);
  });

  it('undoes a tax-rate change', () => {
    const sim = new Simulation(flatWorld(8));
    const rate = sim.world.taxRate;
    sim.execute({ type: 'setTaxRate', rate: 15 });
    expect(sim.world.taxRate).toBe(15);
    expect(sim.canUndo).toBe(true);
    sim.undo();
    expect(sim.world.taxRate).toBe(rate);
  });

  const SIZE = 48;
  const tile = fc.record({
    x: fc.integer({ min: -2, max: SIZE + 2 }),
    y: fc.integer({ min: -2, max: SIZE + 2 }),
  });
  const command: fc.Arbitrary<Command> = fc.oneof(
    fc.record({ type: fc.constant('placeRoad' as const), from: tile, to: tile }),
    fc.record({ type: fc.constant('placeRail' as const), from: tile, to: tile }),
    fc.record({ type: fc.constant('placePowerLine' as const), from: tile, to: tile }),
    fc.record({
      type: fc.constant('paintZone' as const),
      from: tile,
      to: tile,
      zone: fc.constantFrom(1 as const, 2 as const, 3 as const),
      density: fc.constantFrom(Density.Low, Density.High),
    }),
    fc.record({
      type: fc.constant('placeBuilding' as const),
      kind: fc.constantFrom('powerPlant' as const, 'waterPump' as const, 'clinic' as const),
      at: tile,
    }),
    fc.record({ type: fc.constant('bulldoze' as const), from: tile, to: tile }),
    fc.record({ type: fc.constant('setTaxRate' as const), rate: fc.integer({ min: -5, max: 30 }) }),
  );

  it('do-then-undo gives back the original world, funds included (property test)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 32 - 1 }),
        fc.integer({ min: 0, max: 20_000 }),
        fc.array(command, { maxLength: 12 }),
        (seed, funds, commands) => {
          const world = generateWorld(seed, 64);
          world.funds = funds;
          const sim = new Simulation(world);
          const original = cloneWorld(sim.world);
          for (const c of commands) {
            const before = sim.world.funds;
            sim.execute(c);
            // Building never takes the city into debt.
            if (c.type !== 'bulldoze')
              expect(sim.world.funds >= 0 || sim.world.funds === before).toBe(true);
          }
          while (sim.undo());
          expect(worldsEqual(sim.world, original)).toBe(true);
        },
      ),
      { numRuns: 60 },
    );
  });
});
