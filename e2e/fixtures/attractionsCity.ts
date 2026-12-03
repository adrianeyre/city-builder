/**
 * A flat city of attractions along one road, for the attraction tests: north of the road the
 * velodrome, circus, zoo, skate park, duck pond, Japanese garden, go-kart track, water park and
 * aquarium; south of it the racecourse, funfair, football stadium, ice rink and lido. Along a second
 * road to the north: the windmill, observation tower, dog park, city farm, arboretum, butterfly
 * house and boating lake. Built with the
 * game's own code (a Sandbox city) and saved as a `.citybuilder` file in memory.
 */
import { compressSave } from '../../src/save/compress';
import { saveWorld } from '../../src/save/snapshot';
import { applyCommand } from '../../src/sim/commands';
import { createWorld, GameMode, Terrain } from '../../src/sim/world';

export const ROAD_Y = 40;
/** A second road, north, for the parks, farm and towers. */
export const ROAD2_Y = 14;

/** Each Building's kind, top-left tile and footprint (tiles along x and y). */
export const ATTRACTIONS = {
  velodrome: { kind: 'velodrome', x: 4, y: ROAD_Y - 4, w: 5, h: 4 },
  circus: { kind: 'circusTent', x: 11, y: ROAD_Y - 3, w: 3, h: 3 },
  zoo: { kind: 'zoo', x: 16, y: ROAD_Y - 5, w: 5, h: 5 },
  skatePark: { kind: 'skatePark', x: 23, y: ROAD_Y - 2, w: 2, h: 2 },
  duckPond: { kind: 'duckPond', x: 27, y: ROAD_Y - 2, w: 2, h: 2 },
  garden: { kind: 'japaneseGarden', x: 31, y: ROAD_Y - 3, w: 3, h: 3 },
  goKart: { kind: 'goKartTrack', x: 36, y: ROAD_Y - 4, w: 4, h: 4 },
  waterPark: { kind: 'waterPark', x: 42, y: ROAD_Y - 5, w: 5, h: 5 },
  aquarium: { kind: 'aquarium', x: 49, y: ROAD_Y - 3, w: 3, h: 3 },
  lido: { kind: 'lido', x: 37, y: ROAD_Y + 1, w: 3, h: 3 },
  racecourse: { kind: 'racecourse', x: 4, y: ROAD_Y + 1, w: 8, h: 6 },
  funfair: { kind: 'funfair', x: 14, y: ROAD_Y + 1, w: 4, h: 4 },
  stadium: { kind: 'footballStadium', x: 20, y: ROAD_Y + 1, w: 8, h: 10 },
  iceRink: { kind: 'iceRink', x: 30, y: ROAD_Y + 1, w: 5, h: 6 },
  windmill: { kind: 'windmill', x: 4, y: ROAD2_Y - 2, w: 2, h: 2 },
  obsTower: { kind: 'observationTower', x: 8, y: ROAD2_Y - 2, w: 2, h: 2 },
  dogPark: { kind: 'dogPark', x: 12, y: ROAD2_Y - 2, w: 2, h: 2 },
  cityFarm: { kind: 'cityFarm', x: 16, y: ROAD2_Y - 3, w: 3, h: 3 },
  arboretum: { kind: 'arboretum', x: 21, y: ROAD2_Y - 3, w: 3, h: 3 },
  butterflyHouse: { kind: 'butterflyHouse', x: 26, y: ROAD2_Y - 2, w: 2, h: 2 },
  boatingLake: { kind: 'boatingLake', x: 30, y: ROAD2_Y - 3, w: 3, h: 3 },
} as const;

export type Attraction = keyof typeof ATTRACTIONS;

export async function attractionsCity(): Promise<Buffer> {
  const size = 64;
  const w = createWorld(size, size, 5);
  (w as { funds: number }).funds = 10_000_000;
  (w as { mode: GameMode }).mode = GameMode.Sandbox;
  for (let i = 0; i < size * size; i++) {
    w.terrain[i] = Terrain.Grass;
    w.elevation[i] = 0;
  }
  applyCommand(w, { type: 'placeRoad', from: { x: 2, y: ROAD_Y }, to: { x: 56, y: ROAD_Y } });
  applyCommand(w, { type: 'placeRoad', from: { x: 2, y: ROAD2_Y }, to: { x: 40, y: ROAD2_Y } });
  for (const a of Object.values(ATTRACTIONS)) {
    applyCommand(w, { type: 'placeBuilding', kind: a.kind, at: { x: a.x, y: a.y } });
  }
  return Buffer.from(await compressSave(saveWorld(w)));
}
