/**
 * A small city with a disaster of every kind under way, for the Explore effects test: a burning
 * row of homes, a flooded street, a failed coal power station, a working one, and the chaos
 * monster out. Built with the game's own code and saved as a `.citybuilder` file in memory.
 */
import { compressSave } from '../../src/save/compress';
import { saveWorld } from '../../src/save/snapshot';
import { applyCommand } from '../../src/sim/commands';
import { BuildingKind, createWorld, Terrain, Zone } from '../../src/sim/world';

/** Where the Explorer starts: the middle of the road between it all. */
export const EFFECTS_START = { x: 32, y: 32 };

export async function effectsCity(): Promise<Buffer> {
  const size = 64;
  const o = 16;
  const w = createWorld(size, size, 11);
  (w as { funds: number }).funds = 1_000_000;
  applyCommand(w, { type: 'placeRoad', from: { x: 0, y: 32 }, to: { x: size - 1, y: 32 } });
  applyCommand(w, { type: 'placeRoad', from: { x: 32, y: 0 }, to: { x: 32, y: size - 1 } });
  applyCommand(w, { type: 'placeBuilding', kind: 'powerPlant', at: { x: 10 + o, y: 11 + o } });
  applyCommand(w, { type: 'placeBuilding', kind: 'powerPlant', at: { x: 20 + o, y: 11 + o } });
  // A row of homes, burning, south of the road.
  for (let x = 10 + o; x < 15 + o; x++) {
    const i = (17 + o) * size + x;
    w.zone[i] = Zone.Residential;
    w.building[i] = BuildingKind.Residential;
    w.lot[i] = i + 1;
    w.lotSize[i] = 1;
    w.lotDepth[i] = 1;
    w.level[i] = 2;
    w.fire[i] = 6;
  }
  // Rubble where the fire has already been.
  for (const x of [8 + o, 9 + o]) {
    const i = (17 + o) * size + x;
    w.building[i] = BuildingKind.Rubble;
    w.lot[i] = i + 1;
    w.lotSize[i] = 1;
    w.lotDepth[i] = 1;
  }
  // The east plant has failed.
  for (let y = 11 + o; y < 15 + o; y++)
    for (let x = 20 + o; x < 24 + o; x++) w.outage[y * size + x] = 1;
  // A flooded patch south-east.
  for (let y = 18 + o; y < 23 + o; y++)
    for (let x = 17 + o; x < 23 + o; x++) {
      const i = y * size + x;
      if (w.terrain[i] !== Terrain.Water) w.flood[i] = 1;
    }
  w.disasters.push({
    id: 1,
    type: 'fire',
    phase: 'impact',
    ticksLeft: 30,
    x: 28,
    y: 33,
    tx: 28,
    ty: 33,
  });
  w.disasters.push({
    id: 2,
    type: 'outage',
    phase: 'impact',
    ticksLeft: 20,
    x: 36,
    y: 27,
    tx: 36,
    ty: 27,
  });
  w.disasters.push({
    id: 3,
    type: 'flood',
    phase: 'impact',
    ticksLeft: 20,
    x: 35,
    y: 36,
    tx: 35,
    ty: 36,
  });
  w.disasters.push({
    id: 4,
    type: 'monster',
    phase: 'impact',
    ticksLeft: 150,
    x: 32,
    y: 40,
    tx: 32,
    ty: 63,
  });
  return Buffer.from(await compressSave(saveWorld(w)));
}
