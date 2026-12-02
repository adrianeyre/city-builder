/**
 * A flat city with an airport, an air ambulance base, a Police headquarters and a Hospital beside a
 * road, for the flying tests: the airport's airliners, light aircraft and police helicopter, the air
 * ambulance on its pad, and the helicopters on the two rooftop helipads.
 * Built with the game's own code (a Sandbox city, so the airport needs no population) and saved as a
 * `.citybuilder` file in memory.
 */
import { compressSave } from '../../src/save/compress';
import { saveWorld } from '../../src/save/snapshot';
import { applyCommand } from '../../src/sim/commands';
import { createWorld, GameMode, Terrain } from '../../src/sim/world';

/** The airport's top-left tile (6 by 10 tiles) and the air ambulance base's (2 by 2). */
export const AIRPORT = { x: 24, y: 20 } as const;
export const AIR_AMBULANCE = { x: 34, y: 30 } as const;
/** The Police headquarters' (3 by 3) and the Hospital's (4 by 4), south of the road at y 32. */
export const POLICE_HQ = { x: 24, y: 33 } as const;
export const HOSPITAL = { x: 28, y: 33 } as const;
/** A road along the west of both. */
export const ROAD_X = 23;

export async function airCity(): Promise<Buffer> {
  const size = 64;
  const w = createWorld(size, size, 5);
  (w as { funds: number }).funds = 1_000_000;
  (w as { mode: GameMode }).mode = GameMode.Sandbox;
  // Open, level grass everywhere: room to take off and land.
  for (let i = 0; i < size * size; i++) {
    w.terrain[i] = Terrain.Grass;
    w.elevation[i] = 0;
  }
  applyCommand(w, { type: 'placeRoad', from: { x: ROAD_X, y: 4 }, to: { x: ROAD_X, y: 60 } });
  applyCommand(w, { type: 'placeRoad', from: { x: ROAD_X, y: 32 }, to: { x: 40, y: 32 } });
  applyCommand(w, { type: 'placeBuilding', kind: 'airport', at: { x: AIRPORT.x, y: AIRPORT.y } });
  applyCommand(w, {
    type: 'placeBuilding',
    kind: 'airAmbulanceBase',
    at: { x: AIR_AMBULANCE.x, y: AIR_AMBULANCE.y },
  });
  // Rooftop helipads, each with its helicopter.
  applyCommand(w, {
    type: 'placeBuilding',
    kind: 'policeHeadquarters',
    at: { x: POLICE_HQ.x, y: POLICE_HQ.y },
  });
  applyCommand(w, {
    type: 'placeBuilding',
    kind: 'hospital',
    at: { x: HOSPITAL.x, y: HOSPITAL.y },
  });
  return Buffer.from(await compressSave(saveWorld(w)));
}
