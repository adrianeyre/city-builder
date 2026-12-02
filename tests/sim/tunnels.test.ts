/** Rock faces, Tunnel entrances and road and rail tunnels (ADR-0013). */
import { describe, expect, it } from 'vitest';
import { COSTS, ELEVATION, MAINTENANCE } from '../../src/sim/balance';
import {
  applyCommand,
  commandCost,
  isCommand,
  terraformPlan,
  undergroundProblem,
  type TerraformCommand,
} from '../../src/sim/commands';
import { migrateSave, loadWorld, saveWorld } from '../../src/save/snapshot';
import { Simulation } from '../../src/sim/simulation';
import { networkCosts } from '../../src/sim/systems/buildings';
import { computeTraffic } from '../../src/sim/systems/traffic';
import {
  facedByPortal,
  portalTarget,
  rockFaceDirection,
  tunnelEntranceProblem,
} from '../../src/sim/tunnels';
import { BuildingKind, cloneWorld, tileIndex, worldsEqual, type World } from '../../src/sim/world';
import { addLot, flatWorld } from './helpers';

const at = (x: number, y: number) => ({ x, y });
const terraform = (
  x: number,
  y: number,
  direction: 'raise' | 'lower',
  cliff = false,
  x1 = x,
  y1 = y,
): TerraformCommand => ({
  type: 'terraform',
  from: at(x, y),
  to: at(x1, y1),
  direction,
  ...(cliff && { cliff: true }),
});
const z = (world: World, x: number, y: number): number => world.elevation[tileIndex(world, x, y)]!;

/** Raises a whole column x of the map with the rock face tool, `steps` times. */
function rockWall(world: World, x: number, steps: number): void {
  for (let k = 0; k < steps; k++)
    applyCommand(world, terraform(x, 0, 'raise', true, x, world.height - 1));
}

describe('rock faces', () => {
  it('raises a single tile more than one step above its neighbours', () => {
    const world = flatWorld(8);
    for (let k = 0; k < 3; k++) applyCommand(world, terraform(3, 3, 'raise', true));
    expect(z(world, 3, 3)).toBe(3);
    expect(z(world, 2, 3)).toBe(0);
    expect(z(world, 3, 4)).toBe(0);
  });

  it('stops the plain raise tool at one step, but not the rock face tool', () => {
    const world = flatWorld(8);
    applyCommand(world, terraform(3, 3, 'raise'));
    const plan = terraformPlan(world, at(3, 3), at(3, 3), 'raise');
    expect(plan.tiles).toEqual([]);
    expect(plan.problems.get(tileIndex(world, 3, 3))).toMatch(/Too steep/);
    expect(terraformPlan(world, at(3, 3), at(3, 3), 'raise', true).tiles).toEqual([
      tileIndex(world, 3, 3),
    ]);
  });

  it('goes up to the rock face height limit, and charges like earthworks', () => {
    const world = flatWorld(8);
    const funds = world.funds;
    for (let k = 0; k < ELEVATION.maxRockSteps + 2; k++)
      applyCommand(world, terraform(3, 3, 'raise', true));
    expect(z(world, 3, 3)).toBe(ELEVATION.maxRockSteps);
    expect(world.funds).toBe(funds - ELEVATION.maxRockSteps * COSTS.terraformPerTile);
    expect(
      terraformPlan(world, at(3, 3), at(3, 3), 'raise', true).problems.get(tileIndex(world, 3, 3)),
    ).toBe(`The land is as high as it goes (${ELEVATION.maxRockSteps} steps)`);
  });

  it('lets the plain tools work beside a rock face when they make it no steeper', () => {
    const world = flatWorld(8);
    for (let k = 0; k < 3; k++) applyCommand(world, terraform(3, 3, 'raise', true));
    // Raising the foot of the face makes it lower, so it is allowed.
    applyCommand(world, terraform(4, 3, 'raise'));
    expect(z(world, 4, 3)).toBe(1);
    // Lowering the rock itself makes it lower too.
    applyCommand(world, terraform(3, 3, 'lower'));
    expect(z(world, 3, 3)).toBe(2);
    // Raising the rock with the plain tool would make it steeper still.
    expect(terraformPlan(world, at(3, 3), at(3, 3), 'raise').tiles).toEqual([]);
  });

  it('round-trips through isCommand', () => {
    expect(isCommand(terraform(1, 1, 'raise', true))).toBe(true);
    expect(isCommand({ ...terraform(1, 1, 'raise'), cliff: 'yes' })).toBe(false);
  });
});

describe('Tunnel entrances', () => {
  /** A road running east into a rock face three steps high at x = 5. */
  function roadToRock(): World {
    const world = flatWorld(10);
    rockWall(world, 5, 3);
    applyCommand(world, { type: 'placeRoad', from: at(0, 4), to: at(4, 4) });
    return world;
  }

  it('goes on a road at the foot of a rock face, facing into it', () => {
    const sim = new Simulation(roadToRock());
    const world = sim.world;
    expect(rockFaceDirection(world, 4, 4)).toBe(1);
    const before = cloneWorld(world);
    const command = { type: 'placeTunnelPortal', at: at(4, 4) } as const;
    expect(isCommand(command)).toBe(true);
    expect(commandCost(world, command)).toBe(COSTS.tunnelPortal);
    const funds = world.funds;
    sim.execute(command);
    expect(world.funds).toBe(funds - COSTS.tunnelPortal);
    const i = tileIndex(world, 4, 4);
    expect(world.tunnelPortal[i]).toBe(2);
    expect(portalTarget(world, i)).toBe(tileIndex(world, 5, 4));
    expect(facedByPortal(world, tileIndex(world, 5, 4))).toBe(true);
    expect(tunnelEntranceProblem(world, 4, 4)).toBe('There is already a tunnel entrance here');
    sim.undo();
    expect(worldsEqual(world, before)).toBe(true);
  });

  it('needs a road or rail, and a rock face at least two steps high', () => {
    const world = roadToRock();
    expect(tunnelEntranceProblem(world, 4, 6)).toMatch(/on a road or railway/);
    // A one-step slope is not a rock face.
    const gentle = flatWorld(10);
    applyCommand(gentle, terraform(5, 0, 'raise', false, 5, 9));
    applyCommand(gentle, { type: 'placeRoad', from: at(0, 4), to: at(4, 4) });
    expect(tunnelEntranceProblem(gentle, 4, 4)).toMatch(/rock face at least 2 steps high/);
    expect(commandCost(gentle, { type: 'placeTunnelPortal', at: at(4, 4) })).toBe(0);
    // Rail works too.
    applyCommand(world, { type: 'placeRail', from: at(0, 7), to: at(4, 7) });
    expect(tunnelEntranceProblem(world, 4, 7)).toBeNull();
  });

  it('keeps its rock face from being reshaped, and goes with its road', () => {
    const world = roadToRock();
    applyCommand(world, { type: 'placeTunnelPortal', at: at(4, 4) });
    const plan = terraformPlan(world, at(5, 4), at(5, 4), 'lower');
    expect(plan.problems.get(tileIndex(world, 5, 4))).toBe(
      'A tunnel entrance is cut into this rock face',
    );
    expect(terraformPlan(world, at(5, 4), at(5, 4), 'raise', true).tiles).toEqual([]);
    applyCommand(world, { type: 'bulldoze', from: at(4, 4), to: at(4, 4) });
    expect(world.tunnelPortal[tileIndex(world, 4, 4)]).toBe(0);
    expect(world.road[tileIndex(world, 4, 4)]).toBe(0);
  });
});

describe('road and rail tunnels', () => {
  it('lay under anything, charge per tile, cost upkeep and clear in the underground view', () => {
    const sim = new Simulation(flatWorld(10));
    const world = sim.world;
    rockWall(world, 5, 3);
    addLot(world, 2, 2, 1, BuildingKind.Residential);
    const before = cloneWorld(world);
    const command = { type: 'placeRoadTunnel', from: at(0, 2), to: at(9, 2) } as const;
    expect(isCommand(command)).toBe(true);
    expect(commandCost(world, command)).toBe(10 * COSTS.roadTunnelPerTile);
    const upkeep = networkCosts(world).transport;
    sim.execute(command);
    expect(world.roadTunnel[tileIndex(world, 5, 2)]).toBe(1);
    // The surface is untouched: the Building and the rock stay.
    expect(world.building[tileIndex(world, 2, 2)]).toBe(BuildingKind.Residential);
    expect(world.road[tileIndex(world, 5, 2)]).toBe(0);
    expect(networkCosts(world).transport).toBe(upkeep + 10 * MAINTENANCE.roadTunnelPerTile);
    expect(undergroundProblem(world, 'placeRoadTunnel', 3, 2)).toBe(
      'A road tunnel is already here',
    );
    // A rail tunnel may share the tile.
    expect(undergroundProblem(world, 'placeRailTunnel', 3, 2)).toBeNull();
    // Bulldozing the surface leaves it; bulldozing in the underground view clears it.
    applyCommand(world, { type: 'bulldoze', from: at(0, 2), to: at(9, 2) });
    expect(world.roadTunnel[tileIndex(world, 5, 2)]).toBe(1);
    applyCommand(world, { type: 'bulldoze', from: at(4, 2), to: at(6, 2), underground: true });
    expect(world.roadTunnel[tileIndex(world, 5, 2)]).toBe(0);
    expect(world.roadTunnel[tileIndex(world, 3, 2)]).toBe(1);
    sim.undo();
    sim.undo();
    sim.undo();
    expect(worldsEqual(world, before)).toBe(true);
  });

  /**
   * Homes in the west and shops in the east of a 24x12 map, cut in two by a rock wall three steps
   * high along x = 11 that no road can climb.
   */
  function dividedWorld(): World {
    const world = flatWorld(24, 12);
    rockWall(world, 11, 3);
    addLot(world, 2, 0, 3, BuildingKind.Residential);
    addLot(world, 19, 0, 3, BuildingKind.Commercial);
    return world;
  }

  it('carry road traffic under a rock face between two Tunnel entrances', () => {
    const world = dividedWorld();
    applyCommand(world, { type: 'placeRoad', from: at(0, 4), to: at(23, 4) });
    // The road cannot climb the rock face, so the two halves are not joined.
    expect(world.road[tileIndex(world, 11, 4)]).toBe(0);
    expect(computeTraffic(world).routed).toBe(0);
    applyCommand(world, { type: 'placeTunnelPortal', at: at(10, 4) });
    applyCommand(world, { type: 'placeTunnelPortal', at: at(12, 4) });
    // An entrance on its own leads nowhere.
    expect(computeTraffic(world).routed).toBe(0);
    applyCommand(world, { type: 'placeRoadTunnel', from: at(11, 4), to: at(11, 4) });
    const result = computeTraffic(world);
    expect(result.routed).toBeGreaterThan(0);
    expect(result.unrouted).toBe(0);
    // The road on each entrance carries the trips through the tunnel.
    expect(result.roadLoad[tileIndex(world, 10, 4)]).toBeGreaterThan(0);
    expect(result.roadLoad[tileIndex(world, 12, 4)]).toBeGreaterThan(0);
  });

  it('only join the surface at an entrance, not at every road they pass under', () => {
    const world = dividedWorld();
    // Two separate roads, and a road tunnel under both of them along y = 4 with no entrances.
    applyCommand(world, { type: 'placeRoad', from: at(0, 4), to: at(10, 4) });
    applyCommand(world, { type: 'placeRoad', from: at(12, 4), to: at(23, 4) });
    applyCommand(world, { type: 'placeRoadTunnel', from: at(0, 4), to: at(23, 4) });
    expect(computeTraffic(world).routed).toBe(0);
  });

  it('carry trains under a rock face between two rail Tunnel entrances', () => {
    const world = dividedWorld();
    // Two roads that never meet, each with a Station on its own stretch of track.
    applyCommand(world, { type: 'placeRoad', from: at(0, 4), to: at(9, 4) });
    applyCommand(world, { type: 'placeRoad', from: at(13, 4), to: at(23, 4) });
    applyCommand(world, { type: 'placeRail', from: at(1, 5), to: at(10, 5) });
    applyCommand(world, { type: 'placeRail', from: at(12, 5), to: at(22, 5) });
    applyCommand(world, { type: 'placeBuilding', kind: 'station', at: at(5, 5) });
    applyCommand(world, { type: 'placeBuilding', kind: 'station', at: at(18, 5) });
    expect(computeTraffic(world).routed).toBe(0);
    applyCommand(world, { type: 'placeTunnelPortal', at: at(10, 5) });
    applyCommand(world, { type: 'placeTunnelPortal', at: at(12, 5) });
    applyCommand(world, { type: 'placeRailTunnel', from: at(11, 5), to: at(11, 5) });
    const result = computeTraffic(world);
    expect(result.routed).toBeGreaterThan(0);
    expect(result.stationRiders[tileIndex(world, 5, 5)]).toBeGreaterThan(0);
    expect(result.stationRiders[tileIndex(world, 18, 5)]).toBeGreaterThan(0);
    // A road tunnel is no use to a train.
    const roadOnly = dividedWorld();
    for (const command of [
      { type: 'placeRoad', from: at(0, 4), to: at(9, 4) },
      { type: 'placeRoad', from: at(13, 4), to: at(23, 4) },
      { type: 'placeRail', from: at(1, 5), to: at(10, 5) },
      { type: 'placeRail', from: at(12, 5), to: at(22, 5) },
      { type: 'placeBuilding', kind: 'station', at: at(5, 5) },
      { type: 'placeBuilding', kind: 'station', at: at(18, 5) },
      { type: 'placeTunnelPortal', at: at(10, 5) },
      { type: 'placeTunnelPortal', at: at(12, 5) },
      { type: 'placeRoadTunnel', from: at(11, 5), to: at(11, 5) },
    ] as const)
      applyCommand(roadOnly, command);
    expect(computeTraffic(roadOnly).routed).toBe(0);
  });

  it('save and load, and an older save loads with none', () => {
    const world = dividedWorld();
    applyCommand(world, { type: 'placeRoad', from: at(0, 4), to: at(10, 4) });
    applyCommand(world, { type: 'placeTunnelPortal', at: at(10, 4) });
    applyCommand(world, { type: 'placeRoadTunnel', from: at(11, 4), to: at(13, 4) });
    applyCommand(world, { type: 'placeRailTunnel', from: at(11, 6), to: at(13, 6) });
    expect(worldsEqual(loadWorld(saveWorld(world)), world)).toBe(true);

    const save = saveWorld(world);
    const layers = { ...save.layers };
    delete layers.roadTunnel;
    delete layers.railTunnel;
    delete layers.tunnelPortal;
    const migrated = migrateSave({ ...save, version: 5, layers });
    const loaded = loadWorld(migrated);
    expect(loaded.roadTunnel.every((v) => v === 0)).toBe(true);
    expect(loaded.tunnelPortal.every((v) => v === 0)).toBe(true);
    expect(loaded.road[tileIndex(world, 10, 4)]).toBe(1);
  });
});
