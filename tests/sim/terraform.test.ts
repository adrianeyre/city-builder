/** The terrain tools: raising and lowering bare land one Elevation step at a time. */
import { describe, expect, it } from 'vitest';
import { deserialiseSave, serialiseSave } from '../../src/save/snapshot';
import { COSTS, ELEVATION } from '../../src/sim/balance';
import {
  applyCommand,
  commandCost,
  isCommand,
  terraformPlan,
  terraformTileProblem,
  type TerraformCommand,
} from '../../src/sim/commands';
import { Simulation } from '../../src/sim/simulation';
import { generateWorld } from '../../src/sim/systems/terrain';
import {
  BuildingKind,
  cloneWorld,
  GameMode,
  NEIGHBOURS,
  Terrain,
  tileIndex,
  worldsEqual,
  type World,
} from '../../src/sim/world';
import { addLot, addWater, flatWorld } from './helpers';

const at = (x: number, y: number) => ({ x, y });
const raise = (x: number, y: number, x1 = x, y1 = y): TerraformCommand => ({
  type: 'terraform',
  from: at(x, y),
  to: at(x1, y1),
  direction: 'raise',
});
const lower = (x: number, y: number, x1 = x, y1 = y): TerraformCommand => ({
  type: 'terraform',
  from: at(x, y),
  to: at(x1, y1),
  direction: 'lower',
});
const z = (world: World, x: number, y: number): number => world.elevation[tileIndex(world, x, y)]!;

/** True when no two 4-neighbours on the map differ by more than one step. */
function gentle(world: World): boolean {
  for (let y = 0; y < world.height; y++)
    for (let x = 0; x < world.width; x++)
      for (const n of NEIGHBOURS) {
        const nx = x + n.x;
        const ny = y + n.y;
        if (nx < 0 || ny < 0 || nx >= world.width || ny >= world.height) continue;
        if (Math.abs(z(world, x, y) - z(world, nx, ny)) > 1) return false;
      }
  return true;
}

describe('terraform Command', () => {
  it('raises a tile one step per click and charges per tile', () => {
    const world = flatWorld(8);
    const funds = world.funds;
    const patch = applyCommand(world, raise(3, 3));
    expect(z(world, 3, 3)).toBe(1);
    expect(patch.indices).toEqual([tileIndex(world, 3, 3)]);
    expect(world.funds).toBe(funds - COSTS.terraformPerTile);
  });

  it('lowers raised land back down to water level', () => {
    const world = flatWorld(8);
    applyCommand(world, raise(3, 3));
    applyCommand(world, lower(3, 3));
    expect(z(world, 3, 3)).toBe(0);
    expect(world.terrain[tileIndex(world, 3, 3)]).toBe(Terrain.Grass);
  });

  it('floods land lowered below water level, turning it into water', () => {
    const world = flatWorld(8);
    const i = tileIndex(world, 3, 3);
    world.terrain[i] = Terrain.Trees;
    world.zone[i] = 1;
    const funds = world.funds;
    expect(terraformTileProblem(world, 3, 3, 'lower')).toBeNull();
    expect(applyCommand(world, lower(3, 3)).indices).toEqual([i]);
    expect(world.terrain[i]).toBe(Terrain.Water);
    // Water sits at water level, and nothing can be zoned on it.
    expect(z(world, 3, 3)).toBe(0);
    expect(world.zone[i]).toBe(0);
    expect(world.funds).toBe(funds - COSTS.terraformPerTile);
    expect(terraformTileProblem(world, 3, 3, 'lower')).toBe('Water cannot go any lower');
  });

  it('fills in water raised above water level, turning it into land', () => {
    const world = flatWorld(8);
    addWater(world, 2, 2, 4, 4);
    const i = tileIndex(world, 3, 3);
    const funds = world.funds;
    expect(terraformTileProblem(world, 3, 3, 'raise')).toBeNull();
    expect(applyCommand(world, raise(3, 3)).indices).toEqual([i]);
    // It becomes bare grass at water level, so it lines up with the shore.
    expect(world.terrain[i]).toBe(Terrain.Grass);
    expect(z(world, 3, 3)).toBe(0);
    expect(world.funds).toBe(funds - COSTS.terraformPerTile);
    // Raised again, it climbs like any other land.
    applyCommand(world, raise(3, 3));
    expect(z(world, 3, 3)).toBe(1);
  });

  it('fills in a whole lake at once, and the land beside it rises a step', () => {
    const world = flatWorld(8);
    addWater(world, 2, 2, 4, 4);
    applyCommand(world, raise(1, 1, 5, 5));
    for (let y = 2; y <= 4; y++)
      for (let x = 2; x <= 4; x++) {
        expect(world.terrain[tileIndex(world, x, y)]).toBe(Terrain.Grass);
        expect(z(world, x, y)).toBe(0);
      }
    expect(z(world, 1, 1)).toBe(1);
    expect(gentle(world)).toBe(true);
    // Lowering it again digs the lake back out, round trip.
    applyCommand(world, lower(1, 1, 5, 5));
    applyCommand(world, lower(2, 2, 4, 4));
    expect(world.terrain[tileIndex(world, 3, 3)]).toBe(Terrain.Water);
    expect(z(world, 1, 1)).toBe(0);
  });

  it('keeps a bridge over water, and pipes and cables under it', () => {
    const world = flatWorld(8);
    addWater(world, 0, 0, 7, 0);
    world.bridge[tileIndex(world, 2, 0)] = 1;
    world.road[tileIndex(world, 2, 0)] = 1;
    world.waterPipe[tileIndex(world, 4, 0)] = 1;
    world.powerCable[tileIndex(world, 5, 0)] = 1;
    expect(terraformTileProblem(world, 2, 0, 'raise')).toBe('Clear the bridge first');
    expect(applyCommand(world, raise(0, 0, 7, 0)).indices.map((i) => i % 8)).toEqual([
      0, 1, 3, 4, 5, 6, 7,
    ]);
    expect(world.terrain[tileIndex(world, 2, 0)]).toBe(Terrain.Water);
    expect(world.waterPipe[tileIndex(world, 4, 0)]).toBe(1);
    expect(world.powerCable[tileIndex(world, 5, 0)]).toBe(1);
  });

  it('digs a whole pond at once, but only where the land is at water level', () => {
    const world = flatWorld(8);
    applyCommand(world, raise(1, 1, 5, 5));
    applyCommand(world, raise(2, 2, 4, 4));
    applyCommand(world, lower(0, 0, 6, 6));
    // The outer ring was at water level, so it floods; the raised land steps down a level.
    expect(world.terrain[tileIndex(world, 0, 0)]).toBe(Terrain.Water);
    expect(world.terrain[tileIndex(world, 6, 3)]).toBe(Terrain.Water);
    expect(world.terrain[tileIndex(world, 1, 1)]).toBe(Terrain.Grass);
    expect(z(world, 1, 1)).toBe(0);
    expect(z(world, 3, 3)).toBe(1);
    expect(gentle(world)).toBe(true);
  });

  it('never raises land above the highest step the terrain generator uses', () => {
    const world = flatWorld(12);
    // A pyramid: each ring raised one step more than the ring around it.
    for (let k = 0; k <= 4; k++) applyCommand(world, raise(1 + k, 1 + k, 9 - k, 9 - k));
    expect(applyCommand(world, raise(5, 5)).indices).toEqual([]);
    expect(Math.max(...world.elevation)).toBe(ELEVATION.maxSteps);
    expect(terraformTileProblem(world, 5, 5, 'raise')).toMatch(/as high as it goes/);
    expect(gentle(world)).toBe(true);
  });

  it('refuses a slope steeper than one step between neighbours', () => {
    const world = flatWorld(8);
    applyCommand(world, raise(3, 3));
    expect(applyCommand(world, raise(3, 3)).indices).toEqual([]);
    expect(z(world, 3, 3)).toBe(1);
    expect(
      terraformPlan(world, at(3, 3), at(3, 3), 'raise').problems.get(tileIndex(world, 3, 3)),
    ).toBe('Too steep: raise the land around it first');
    // Raising the ring around it first lets it climb.
    applyCommand(world, raise(2, 2, 4, 4));
    expect(z(world, 3, 3)).toBe(2);
    expect(z(world, 2, 2)).toBe(1);
    // A raised neighbour holds a tile up too.
    expect(applyCommand(world, lower(2, 3)).indices).toEqual([]);
    expect(gentle(world)).toBe(true);
  });

  it('moves a whole rectangle together, as a plateau', () => {
    const world = flatWorld(10);
    applyCommand(world, raise(2, 2, 6, 6));
    applyCommand(world, raise(3, 3, 5, 5));
    expect(z(world, 4, 4)).toBe(2);
    expect(z(world, 2, 2)).toBe(1);
    expect(z(world, 1, 1)).toBe(0);
    // Lowering the plateau's back edge alone would leave the step above it two steps up, so only
    // the corners (which touch no higher ground) move.
    const plan = terraformPlan(world, at(2, 2), at(6, 2), 'lower');
    expect(plan.tiles).toEqual([tileIndex(world, 2, 2), tileIndex(world, 6, 2)]);
    // Lowering everything moves every tile down a step together.
    applyCommand(world, lower(2, 2, 6, 6));
    expect(z(world, 4, 4)).toBe(1);
    expect(z(world, 2, 2)).toBe(0);
    expect(gentle(world)).toBe(true);
  });

  it('only moves bare land and water: not Buildings, rubble, networks, power lines or flood walls', () => {
    const world = flatWorld(12);
    addWater(world, 0, 0, 0, 0);
    addLot(world, 2, 0, 1, BuildingKind.PowerPlant);
    addLot(world, 4, 0, 1, BuildingKind.Rubble);
    world.road[tileIndex(world, 6, 0)] = 1;
    world.rail[tileIndex(world, 7, 0)] = 1;
    world.motorway[tileIndex(world, 8, 0)] = 1;
    world.powerLine[tileIndex(world, 9, 0)] = 1;
    world.floodWall[tileIndex(world, 10, 0)] = 1;
    world.bridge[tileIndex(world, 11, 0)] = 1;
    world.flood[tileIndex(world, 0, 5)] = 1;
    const problem = (x: number, y: number) => terraformTileProblem(world, x, y, 'raise');
    expect(problem(0, 0)).toBeNull();
    expect(terraformTileProblem(world, 0, 0, 'lower')).toBe('Water cannot go any lower');
    expect(problem(2, 0)).toBe('Clear the building first');
    expect(problem(4, 0)).toBe('Clear the rubble first');
    expect(problem(6, 0)).toBe('Clear the road, rail or motorway first');
    expect(problem(7, 0)).toBe('Clear the road, rail or motorway first');
    expect(problem(8, 0)).toBe('Clear the road, rail or motorway first');
    expect(problem(9, 0)).toBe('Clear the power line first');
    expect(problem(10, 0)).toBe('Clear the flood wall first');
    expect(problem(11, 0)).toBe('Clear the road, rail or motorway first');
    expect(problem(0, 5)).toBe('The land is flooded');
    expect(problem(-1, 0)).toBe('Off the map');
    // The water fills in; the rest of the row is built on.
    expect(applyCommand(world, raise(0, 0, 11, 0)).indices.map((i) => i % 12)).toEqual([
      0, 1, 3, 5,
    ]);
  });

  it('keeps zones but clears trees', () => {
    const world = flatWorld(8);
    const i = tileIndex(world, 3, 3);
    world.terrain[i] = Terrain.Trees;
    world.zone[i] = 1;
    applyCommand(world, raise(3, 3));
    expect(world.terrain[i]).toBe(Terrain.Grass);
    expect(world.zone[i]).toBe(1);
  });

  it('may raise the shore one step above the water beside it', () => {
    const world = flatWorld(8);
    addWater(world, 0, 0, 7, 0);
    applyCommand(world, raise(0, 1, 7, 1));
    expect(z(world, 3, 1)).toBe(1);
    expect(z(world, 3, 0)).toBe(0);
  });

  it('costs what it moves, and is refused when the city cannot afford it', () => {
    const world = flatWorld(8);
    expect(commandCost(world, raise(1, 1, 3, 3))).toBe(9 * COSTS.terraformPerTile);
    expect(commandCost(world, lower(1, 1, 3, 3))).toBe(9 * COSTS.terraformPerTile);
    world.funds = COSTS.terraformPerTile - 1;
    expect(applyCommand(world, raise(1, 1)).indices).toEqual([]);
    world.mode = GameMode.Sandbox;
    expect(applyCommand(world, raise(1, 1)).indices).toHaveLength(1);
    expect(world.funds).toBe(COSTS.terraformPerTile - 1);
  });

  it('undoes and redoes exactly, refunding the cost', () => {
    const sim = new Simulation(generateWorld(11, 64));
    const before = cloneWorld(sim.world);
    sim.execute(raise(10, 10, 20, 20));
    sim.execute(lower(30, 30, 40, 40));
    const after = cloneWorld(sim.world);
    expect(gentle(sim.world)).toBe(true);
    while (sim.undo());
    expect(worldsEqual(sim.world, before)).toBe(true);
    while (sim.redo());
    expect(worldsEqual(sim.world, after)).toBe(true);
  });

  it('survives a save and load', () => {
    const world = flatWorld(8);
    applyCommand(world, raise(2, 2, 5, 5));
    applyCommand(world, raise(3, 3));
    const loaded = deserialiseSave(serialiseSave(world));
    expect(z(loaded, 3, 3)).toBe(2);
    expect(worldsEqual(loaded, world)).toBe(true);
  });

  it('crosses the worker boundary as a valid Command', () => {
    expect(isCommand(raise(1, 2, 3, 4))).toBe(true);
    expect(isCommand(lower(1, 2))).toBe(true);
    expect(isCommand({ ...raise(1, 2), direction: 'sideways' })).toBe(false);
    expect(isCommand({ type: 'terraform', from: at(1, 2), direction: 'raise' })).toBe(false);
  });
});
