/**
 * A small city with a raised plateau and roads climbing onto it, for the Explore ramp tests: one
 * road turns a corner at the foot of the hill, one meets it at a T-junction, and one climbs it in
 * a straight line. Built with the game's own code and saved as a `.citybuilder` file in memory.
 */
import { compressSave } from '../../src/save/compress';
import { saveWorld } from '../../src/save/snapshot';
import { applyCommand } from '../../src/sim/commands';
import { createWorld, Terrain } from '../../src/sim/world';

/** The plateau: tiles with x >= PLATEAU.x0 and PLATEAU.y0 <= y <= PLATEAU.y1 stand one step up. */
export const PLATEAU = { x0: 34, y0: 20, y1: 44 } as const;
/** The corner at the foot of the hill: the road comes up from the south and turns east, uphill. */
export const CORNER = { x: 33, y: 26 } as const;
/** The T-junction at the foot of the hill: a north-south road with a branch east, uphill. */
export const JUNCTION = { x: 33, y: 34 } as const;
/** A straight road climbing the hill, west to east. */
export const STRAIGHT = { y: 40 } as const;

export async function hillCity(): Promise<Buffer> {
  const size = 64;
  const w = createWorld(size, size, 7);
  (w as { funds: number }).funds = 1_000_000;
  for (let y = 10; y < 54; y++)
    for (let x = 14; x < 54; x++) {
      const i = y * size + x;
      w.terrain[i] = Terrain.Grass;
      w.elevation[i] = x >= PLATEAU.x0 && y >= PLATEAU.y0 && y <= PLATEAU.y1 ? 1 : 0;
    }
  const road = (from: { x: number; y: number }, to: { x: number; y: number }): void => {
    applyCommand(w, { type: 'placeRoad', from, to });
  };
  // Corner: north along x = 33 to the corner, then east up onto the plateau.
  road({ x: CORNER.x, y: CORNER.y + 4 }, CORNER);
  road(CORNER, { x: CORNER.x + 6, y: CORNER.y });
  // T-junction: a north-south road past the hill's foot with a branch east, uphill.
  road({ x: JUNCTION.x, y: JUNCTION.y - 3 }, { x: JUNCTION.x, y: JUNCTION.y + 3 });
  road(JUNCTION, { x: JUNCTION.x + 6, y: JUNCTION.y });
  // Straight: west to east up the hill.
  road({ x: 26, y: STRAIGHT.y }, { x: 40, y: STRAIGHT.y });
  return Buffer.from(await compressSave(saveWorld(w)));
}
