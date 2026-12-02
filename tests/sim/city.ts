/**
 * A small, fully serviced test city on a flat hand-built map: a lake down the west edge, a road
 * along row 4 with a water pump on the shore, a power plant in the north-east fed by a power line
 * along the road, and zones south of the road.
 */
import type { Command } from '../../src/sim/commands';
import { Simulation } from '../../src/sim/simulation';
import { Zone, type World } from '../../src/sim/world';
import { addWater, flatWorld } from './helpers';

export const CITY_SIZE = 24;

export const CITY_COMMANDS: readonly Command[] = [
  { type: 'placeRoad', from: { x: 1, y: 4 }, to: { x: 22, y: 4 } },
  { type: 'placeBuilding', kind: 'waterPump', at: { x: 1, y: 3 } },
  { type: 'placeBuilding', kind: 'powerPlant', at: { x: 20, y: 0 } },
  { type: 'placePowerLine', from: { x: 21, y: 2 }, to: { x: 21, y: 4 } },
  { type: 'placePowerLine', from: { x: 2, y: 4 }, to: { x: 21, y: 4 } },
  { type: 'paintZone', from: { x: 3, y: 5 }, to: { x: 10, y: 7 }, zone: Zone.Residential },
  { type: 'paintZone', from: { x: 11, y: 5 }, to: { x: 15, y: 7 }, zone: Zone.Commercial },
  { type: 'paintZone', from: { x: 16, y: 5 }, to: { x: 22, y: 7 }, zone: Zone.Industrial },
];

export function cityWorld(seed = 1): World {
  const world = flatWorld(CITY_SIZE, CITY_SIZE, seed);
  addWater(world, 0, 0, 0, CITY_SIZE - 1);
  return world;
}

export function buildCity(seed = 1): Simulation {
  const sim = new Simulation(cityWorld(seed));
  for (const command of CITY_COMMANDS) sim.execute(command);
  return sim;
}
