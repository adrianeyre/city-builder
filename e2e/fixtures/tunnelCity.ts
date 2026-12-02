/**
 * A small city with a hill four steps high and a road tunnel through it, for the Explore tunnel
 * tests. The tunnel is laid as a player drags it, from one entrance's tile to the other's, and the
 * land east of the hill stands a step higher than the land west of it. Built with the game's own
 * code and saved as a `.citybuilder` file in memory.
 */
import { compressSave } from '../../src/save/compress';
import { saveWorld } from '../../src/save/snapshot';
import { applyCommand } from '../../src/sim/commands';
import { createWorld, Terrain } from '../../src/sim/world';

/** The hill: columns x0 to x1, rows y0 to y1, `steps` high. */
export const HILL = { x0: 30, x1: 32, y0: 18, y1: 46, steps: 4 } as const;
/** The road's row, and its Tunnel entrances at the foot of the hill on either side. */
export const ROAD_Y = 32;
export const WEST_ENTRANCE = { x: HILL.x0 - 1, y: ROAD_Y } as const;
export const EAST_ENTRANCE = { x: HILL.x1 + 1, y: ROAD_Y } as const;
/** Elevation of the land east of the hill (the west is at 0). */
export const EAST_LEVEL = 1;

export async function tunnelCity(): Promise<Buffer> {
  const size = 64;
  const w = createWorld(size, size, 7);
  (w as { funds: number }).funds = 1_000_000;
  for (let y = 10; y < 54; y++)
    for (let x = 14; x < 54; x++) {
      const i = y * size + x;
      w.terrain[i] = Terrain.Grass;
      const inHill = x >= HILL.x0 && x <= HILL.x1 && y >= HILL.y0 && y <= HILL.y1;
      w.elevation[i] = inHill ? HILL.steps : x > HILL.x1 ? EAST_LEVEL : 0;
    }
  applyCommand(w, { type: 'placeRoad', from: { x: 18, y: ROAD_Y }, to: WEST_ENTRANCE });
  applyCommand(w, { type: 'placeRoad', from: EAST_ENTRANCE, to: { x: 48, y: ROAD_Y } });
  applyCommand(w, { type: 'placeTunnelPortal', at: WEST_ENTRANCE });
  applyCommand(w, { type: 'placeTunnelPortal', at: EAST_ENTRANCE });
  applyCommand(w, { type: 'placeRoadTunnel', from: WEST_ENTRANCE, to: EAST_ENTRANCE });
  return Buffer.from(await compressSave(saveWorld(w)));
}
