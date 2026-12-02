/**
 * A flat city with an observation wheel, a funfair, a velodrome, the amphitheatre ruins and a
 * Japanese garden along a road, for the rides and entrances tests. Built with the game's own code
 * (a Sandbox city) and saved as a `.citybuilder` file in memory.
 */
import { compressSave } from '../../src/save/compress';
import { saveWorld } from '../../src/save/snapshot';
import { applyCommand } from '../../src/sim/commands';
import { createWorld, GameMode, Terrain } from '../../src/sim/world';

/** Each Building's top-left tile: the first three north of the road, the others south of it. */
export const WHEEL = { x: 6, y: 11 } as const;
export const FUNFAIR = { x: 12, y: 11 } as const;
export const VELODROME = { x: 18, y: 11 } as const;
export const AMPHITHEATRE = { x: 6, y: 16 } as const;
export const GARDEN = { x: 12, y: 16 } as const;
export const ROAD_Y = 15;

export async function ridesCity(): Promise<Buffer> {
  const size = 64;
  const w = createWorld(size, size, 5);
  (w as { funds: number }).funds = 1_000_000;
  (w as { mode: GameMode }).mode = GameMode.Sandbox;
  for (let i = 0; i < size * size; i++) {
    w.terrain[i] = Terrain.Grass;
    w.elevation[i] = 0;
  }
  applyCommand(w, { type: 'placeRoad', from: { x: 4, y: ROAD_Y }, to: { x: 30, y: ROAD_Y } });
  applyCommand(w, { type: 'placeBuilding', kind: 'observationWheel', at: WHEEL });
  applyCommand(w, { type: 'placeBuilding', kind: 'funfair', at: FUNFAIR });
  applyCommand(w, { type: 'placeBuilding', kind: 'velodrome', at: VELODROME });
  applyCommand(w, { type: 'placeBuilding', kind: 'amphitheatre', at: AMPHITHEATRE });
  applyCommand(w, { type: 'placeBuilding', kind: 'japaneseGarden', at: GARDEN });
  return Buffer.from(await compressSave(saveWorld(w)));
}
