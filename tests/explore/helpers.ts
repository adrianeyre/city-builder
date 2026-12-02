/** Small hand-built cities for the Explore tests. */
import { City3D } from '../../src/explore/city';
import { Obstacles, rasterizeFootprint, type Footprint } from '../../src/explore/occupancy';
import { METRES_PER_TILE } from '../../src/explore/units';
import { moveWorldOf, type MoveWorld } from '../../src/explore/walker';
import { createWorld, tileIndex, type World } from '../../src/sim/world';

export const M = METRES_PER_TILE;

export function flat(width = 8, height = width, seed = 7): World {
  return createWorld(width, height, seed);
}

/** Sets a Layer value on a list of tiles. */
export function paint(
  world: World,
  layer: 'road' | 'rail' | 'motorway' | 'junction' | 'roadTunnel' | 'railTunnel',
  tiles: readonly [number, number][],
): void {
  for (const [x, y] of tiles) world[layer][tileIndex(world, x, y)] = 1;
}

/** Tiles from (x0, y) to (x1, y) inclusive. */
export function row(x0: number, x1: number, y: number): [number, number][] {
  const out: [number, number][] = [];
  for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) out.push([x, y]);
  return out;
}

export function col(x: number, y0: number, y1: number): [number, number][] {
  const out: [number, number][] = [];
  for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) out.push([x, y]);
  return out;
}

/** Triangles of a closed box from (x0, 0, z0) to (x1, h, z1), as xyz triples. */
export function boxTriangles(x0: number, z0: number, x1: number, z1: number, h: number): number[] {
  const v = [
    [x0, 0, z0],
    [x1, 0, z0],
    [x1, 0, z1],
    [x0, 0, z1],
    [x0, h, z0],
    [x1, h, z0],
    [x1, h, z1],
    [x0, h, z1],
  ] as const;
  const faces = [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ];
  const out: number[] = [];
  for (const [a, b, c, d] of faces) for (const k of [a, b, c, a, c, d]) out.push(...v[k!]!);
  return out;
}

export function boxFootprint(w: number, d: number, h: number, inset = 0): Footprint {
  return rasterizeFootprint(boxTriangles(inset, inset, w - inset, d - inset, h), null, w, d);
}

export interface TestCity {
  readonly city: City3D;
  readonly obstacles: Obstacles;
  readonly move: MoveWorld;
}

export function cityOf(world: World): TestCity {
  const city = new City3D(world);
  const obstacles = new Obstacles(world.width, world.height, M);
  return { city, obstacles, move: moveWorldOf(city, obstacles, M) };
}

/** Centre of tile (x, y) in metres. */
export function centre(x: number, y: number): { x: number; z: number } {
  return { x: (x + 0.5) * M, z: (y + 0.5) * M };
}
