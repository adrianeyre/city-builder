/**
 * The 2:1 isometric projection (PRD §6.6). `project()` and its inverse `unproject()` are the only
 * code that knows how logical tile coordinates map to the screen. Everything else (chunks, sprites,
 * picking, camera bounds) goes through them, so camera rotation can be added later in one place.
 *
 *   sx = (x - y) * TILE_W / 2
 *   sy = (x + y) * TILE_H / 2 - z * HEIGHT_STEP
 *
 * Tile (x, y) covers the logical square [x, x+1) x [y, y+1); its top corner is project(x, y), its
 * bottom corner project(x + 1, y + 1) and its centre project(x + 0.5, y + 0.5).
 */

/** Width and height of one tile diamond at 1x, in world pixels. */
export const TILE_W = 128;
export const TILE_H = 64;
/** Screen pixels one elevation step raises a tile. */
export const HEIGHT_STEP = 16;

const HALF_W = TILE_W / 2;
const HALF_H = TILE_H / 2;

export interface ScreenPoint {
  readonly sx: number;
  readonly sy: number;
}

export interface LogicalPoint {
  readonly x: number;
  readonly y: number;
}

/** Maps a logical point (fractional tiles are fine) at elevation `z` to world-screen pixels. */
export function project(x: number, y: number, z = 0): ScreenPoint {
  return { sx: (x - y) * HALF_W, sy: (x + y) * HALF_H - z * HEIGHT_STEP };
}

/** Exact inverse of `project()` for a known elevation: screen pixels to a fractional logical point. */
export function unprojectAt(sx: number, sy: number, z = 0): LogicalPoint {
  const a = sx / HALF_W; // x - y
  const b = (sy + z * HEIGHT_STEP) / HALF_H; // x + y
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

/** The four corners of a tile's top face, clockwise from the top corner. */
export function tileCorners(
  x: number,
  y: number,
  z = 0,
): [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint] {
  return [project(x, y, z), project(x + 1, y, z), project(x + 1, y + 1, z), project(x, y + 1, z)];
}

/** Centre of a tile's top face. */
export function tileCenter(x: number, y: number, z = 0): ScreenPoint {
  return project(x + 0.5, y + 0.5, z);
}

/** What picking needs to know about the map. */
export interface PickTerrain {
  readonly width: number;
  readonly height: number;
  elevationAt(x: number, y: number): number;
  /** Highest elevation anywhere on the map (bounds the search). */
  readonly maxElevation: number;
}

/**
 * Screen-to-tile picking that accounts for Elevation (PRD §6.6). An elevated tile is drawn higher
 * up the screen, so the tile under a point may be in front of the flat-ground candidate. We test
 * the flat candidate and its neighbours towards the viewer, and return the front-most tile whose
 * top face contains the point, or null if the point is off the map.
 */
export function unproject(sx: number, sy: number, terrain: PickTerrain): LogicalPoint | null {
  const flat = unprojectAt(sx, sy, 0);
  const fx = Math.floor(flat.x);
  const fy = Math.floor(flat.y);
  // Raising a tile by z moves it up by z * HEIGHT_STEP, i.e. by that many half-rows of x + y.
  const reach = Math.ceil((terrain.maxElevation * HEIGHT_STEP) / HALF_H);

  let best: LogicalPoint | null = null;
  let bestDepth = -Infinity;
  let bestZ = -Infinity;
  for (let dy = -1; dy <= reach + 1; dy++) {
    for (let dx = -1; dx <= reach + 1; dx++) {
      const x = fx + dx;
      const y = fy + dy;
      if (x < 0 || y < 0 || x >= terrain.width || y >= terrain.height) continue;
      const z = terrain.elevationAt(x, y);
      const p = unprojectAt(sx, sy, z);
      if (Math.floor(p.x) !== x || Math.floor(p.y) !== y) continue;
      const depth = x + y;
      if (depth > bestDepth || (depth === bestDepth && z > bestZ)) {
        best = { x, y };
        bestDepth = depth;
        bestZ = z;
      }
    }
  }
  return best;
}

/** Axis-aligned world-screen rectangle. */
export interface ScreenRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Screen bounds of a block of tiles, padded upwards for elevation and tall sprites. */
export function tileBlockBounds(
  x0: number,
  y0: number,
  width: number,
  height: number,
  padTop = 0,
): ScreenRect {
  const left = project(x0, y0 + height).sx;
  const right = project(x0 + width, y0).sx;
  const top = project(x0, y0).sy - padTop;
  const bottom = project(x0 + width, y0 + height).sy;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function rectsIntersect(a: ScreenRect, b: ScreenRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
