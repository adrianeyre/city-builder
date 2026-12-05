/**
 * A flat city of the ten attraction venues along one road, for the venue tests: north of the road
 * the tank museum, rocket pad, balloon field, watersports lake, dodgems and motocross track; south
 * of it the miniature railway, zip wire, aerodrome and monster-truck arena. Built with the game's
 * own code (a Sandbox city) and saved as a `.citybuilder` file in memory.
 */
import { compressSave } from '../../src/save/compress';
import { saveWorld } from '../../src/save/snapshot';
import { applyCommand } from '../../src/sim/commands';
import { createWorld, GameMode, Terrain } from '../../src/sim/world';

export const ROAD_Y = 32;

/** Each Building's kind, top-left tile and footprint (tiles along x and y). */
export const VENUES = {
  tankMuseum: { kind: 'tankMuseum', x: 2, y: ROAD_Y - 4, w: 5, h: 4 },
  rocketPad: { kind: 'rocketPad', x: 9, y: ROAD_Y - 4, w: 4, h: 4 },
  balloonField: { kind: 'balloonField', x: 15, y: ROAD_Y - 4, w: 4, h: 4 },
  watersportsLake: { kind: 'watersportsLake', x: 21, y: ROAD_Y - 4, w: 4, h: 4 },
  dodgems: { kind: 'dodgems', x: 27, y: ROAD_Y - 2, w: 3, h: 2 },
  motocross: { kind: 'motocross', x: 32, y: ROAD_Y - 4, w: 5, h: 4 },
  miniatureRailway: { kind: 'miniatureRailway', x: 2, y: ROAD_Y + 1, w: 4, h: 4 },
  zipWire: { kind: 'zipWire', x: 8, y: ROAD_Y + 1, w: 4, h: 2 },
  aerodrome: { kind: 'aerodrome', x: 14, y: ROAD_Y + 1, w: 6, h: 3 },
  monsterTruckArena: { kind: 'monsterTruckArena', x: 22, y: ROAD_Y + 1, w: 5, h: 4 },
} as const;

export type Venue = keyof typeof VENUES;

export async function venuesCity(): Promise<Buffer> {
  const size = 64;
  const w = createWorld(size, size, 5);
  (w as { funds: number }).funds = 10_000_000;
  (w as { mode: GameMode }).mode = GameMode.Sandbox;
  for (let i = 0; i < size * size; i++) {
    w.terrain[i] = Terrain.Grass;
    w.elevation[i] = 0;
  }
  applyCommand(w, { type: 'placeRoad', from: { x: 1, y: ROAD_Y }, to: { x: 40, y: ROAD_Y } });
  for (const v of Object.values(VENUES)) {
    applyCommand(w, { type: 'placeBuilding', kind: v.kind, at: { x: v.x, y: v.y } });
  }
  return Buffer.from(await compressSave(saveWorld(w)));
}
