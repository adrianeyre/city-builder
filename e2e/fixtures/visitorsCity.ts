/**
 * A flat city of Buildings with people and vehicles at them, along one road: a Nightclub with its
 * queue, a bandstand, a cricket ground, a library with bicycles at its racks, an air ambulance base
 * and a mounted police station, for the Visitors, vehicles and ways-in tests. Built with the game's
 * own code (a Sandbox city) and saved as a `.citybuilder` file in memory.
 */
import { compressSave } from '../../src/save/compress';
import { saveWorld } from '../../src/save/snapshot';
import { applyCommand } from '../../src/sim/commands';
import { createWorld, GameMode, Terrain } from '../../src/sim/world';

/** Each Building's top-left tile: north of the road, then south of it. */
export const NIGHTCLUB = { x: 6, y: 13 } as const;
export const BANDSTAND = { x: 10, y: 13 } as const;
export const LIBRARY = { x: 14, y: 13 } as const;
export const AIR_AMBULANCE = { x: 18, y: 13 } as const;
export const MOUNTED_POLICE = { x: 6, y: 16 } as const;
export const CRICKET = { x: 12, y: 16 } as const;
export const ROAD_Y = 15;

export async function visitorsCity(): Promise<Buffer> {
  const size = 64;
  const w = createWorld(size, size, 5);
  (w as { funds: number }).funds = 1_000_000;
  (w as { mode: GameMode }).mode = GameMode.Sandbox;
  for (let i = 0; i < size * size; i++) {
    w.terrain[i] = Terrain.Grass;
    w.elevation[i] = 0;
  }
  applyCommand(w, { type: 'placeRoad', from: { x: 4, y: ROAD_Y }, to: { x: 30, y: ROAD_Y } });
  // Each Building's front row stands beside the road (2x2 ones end on y = 14).
  applyCommand(w, { type: 'placeBuilding', kind: 'nightclub', at: NIGHTCLUB });
  applyCommand(w, { type: 'placeBuilding', kind: 'bandstand', at: BANDSTAND });
  applyCommand(w, { type: 'placeBuilding', kind: 'library', at: LIBRARY });
  applyCommand(w, {
    type: 'placeBuilding',
    kind: 'airAmbulanceBase',
    at: AIR_AMBULANCE,
  });
  applyCommand(w, { type: 'placeBuilding', kind: 'mountedPolice', at: MOUNTED_POLICE });
  applyCommand(w, { type: 'placeBuilding', kind: 'cricketGround', at: CRICKET });
  return Buffer.from(await compressSave(saveWorld(w)));
}
