/**
 * Camera rotation (ADR-0010): the map can be turned in quarter turns, all the way round. The simulation
 * never knows: it keeps its own tile coordinates, and the renderer draws every tile at its *view*
 * position, the tile it lands on once the map is turned. `project()` and the depth sort then work
 * on view coordinates exactly as they did before rotation existed, so back-to-front order, cliffs on
 * the faces towards the viewer, ramps and half-tile depth slices all stay correct in every view.
 *
 * Rotation `r` is the number of quarter turns the map is turned clockwise on screen (the camera
 * orbits anticlockwise). One quarter turn moves a tile's down-right neighbour (x + 1) to its
 * down-left (view y + 1), so a point (x, y) on a `W` x `H` map lands at (H - y, x) on an `H` x `W`
 * view.
 *
 * Sprites follow one of two rules (see the art repo's `ROTATING`):
 * - Most sprites look the same however the map is turned, given the right variant: auto-tiles use
 *   the variant for the rotated neighbour mask, straight pieces the variant for the rotated axis.
 * - Buildings and the plane were rendered from each side, as `<frame>_r1` to `<frame>_r3`.
 */
import type { TilePos } from '../sim/world';
import type { Axis } from './frames';

/** Quarter turns clockwise on screen. */
export type Rotation = 0 | 1 | 2 | 3;

export const ROTATIONS: readonly Rotation[] = [0, 1, 2, 3];

/** The rotation after turning `turns` quarter turns clockwise (negative is anticlockwise). */
export function turned(rotation: Rotation, turns: number): Rotation {
  return ((((rotation + turns) % 4) + 4) % 4) as Rotation;
}

/** A footprint rectangle: back (top) corner and size in tiles. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Maps tiles, points, neighbour masks, axes and frames from the city to one view of it. */
export class ViewTransform {
  readonly rotation: Rotation;
  /** The city's size in tiles. */
  readonly mapWidth: number;
  readonly mapHeight: number;

  constructor(rotation: Rotation, mapWidth: number, mapHeight: number) {
    this.rotation = rotation;
    this.mapWidth = mapWidth;
    this.mapHeight = mapHeight;
  }

  /** The view's size in tiles: the map's, swapped on a quarter or three-quarter turn. */
  get width(): number {
    return this.rotation % 2 === 0 ? this.mapWidth : this.mapHeight;
  }

  get height(): number {
    return this.rotation % 2 === 0 ? this.mapHeight : this.mapWidth;
  }

  /** A point in the city (fractional tiles) to its point in the view. */
  point(x: number, y: number): TilePos {
    const W = this.mapWidth;
    const H = this.mapHeight;
    switch (this.rotation) {
      case 0:
        return { x, y };
      case 1:
        return { x: H - y, y: x };
      case 2:
        return { x: W - x, y: H - y };
      case 3:
        return { x: y, y: W - x };
    }
  }

  /** A view point back to the city. */
  logicalPoint(vx: number, vy: number): TilePos {
    const W = this.mapWidth;
    const H = this.mapHeight;
    switch (this.rotation) {
      case 0:
        return { x: vx, y: vy };
      case 1:
        return { x: vy, y: H - vx };
      case 2:
        return { x: W - vx, y: H - vy };
      case 3:
        return { x: W - vy, y: vx };
    }
  }

  /** The view tile a city tile is drawn on. */
  cell(x: number, y: number): TilePos {
    const W = this.mapWidth;
    const H = this.mapHeight;
    switch (this.rotation) {
      case 0:
        return { x, y };
      case 1:
        return { x: H - 1 - y, y: x };
      case 2:
        return { x: W - 1 - x, y: H - 1 - y };
      case 3:
        return { x: y, y: W - 1 - x };
    }
  }

  /** The city tile drawn on a view tile. */
  logicalCell(vx: number, vy: number): TilePos {
    const W = this.mapWidth;
    const H = this.mapHeight;
    switch (this.rotation) {
      case 0:
        return { x: vx, y: vy };
      case 1:
        return { x: vy, y: H - 1 - vx };
      case 2:
        return { x: W - 1 - vx, y: H - 1 - vy };
      case 3:
        return { x: W - 1 - vy, y: vx };
    }
  }

  /** Tile index (in the city) of the tile drawn on a view tile. */
  logicalIndex(vx: number, vy: number): number {
    const { x, y } = this.logicalCell(vx, vy);
    return y * this.mapWidth + x;
  }

  /** Index of a city tile's view tile, in a view-sized grid. */
  viewIndex(index: number): number {
    const x = index % this.mapWidth;
    const { x: vx, y: vy } = this.cell(x, (index - x) / this.mapWidth);
    return vy * this.width + vx;
  }

  /** A city footprint (Lot, Airport) as a rectangle in the view. */
  rect(x: number, y: number, w: number, h: number): Rect {
    const a = this.point(x, y);
    const b = this.point(x + w, y + h);
    const x0 = Math.min(a.x, b.x);
    const y0 = Math.min(a.y, b.y);
    return { x: x0, y: y0, w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
  }

  /**
   * A 4-bit neighbour mask (bit 0 north, y - 1, then east, south, west) in the view. A quarter
   * turn moves each neighbour one place clockwise round the bits.
   */
  mask(mask: number): number {
    const r = this.rotation;
    return ((mask << r) | (mask >> (4 - r))) & 0b1111;
  }

  /** A direction (0 north, 1 east, 2 south, 3 west, as ramps and masks number them) in the view. */
  direction<D extends 0 | 1 | 2 | 3>(direction: D): D {
    return ((direction + this.rotation) % 4) as D;
  }

  /** A city axis in the view: a quarter turn swaps x and y. */
  axis(axis: Axis): Axis {
    if (this.rotation % 2 === 0) return axis;
    return axis === 'x' ? 'y' : 'x';
  }

  /**
   * True when a step forwards along a city axis (x + 1 or y + 1) points backwards in the view, so
   * what is "behind" along that axis (a Bridge's start) is in front on screen.
   */
  reverses(axis: Axis): boolean {
    const step = axis === 'x' ? this.point(1, 0) : this.point(0, 1);
    const origin = this.point(0, 0);
    return step.x + step.y < origin.x + origin.y;
  }

  /**
   * Where a `w` x `h` (along city x by y) Building goes when the cursor is on city tile `tile`: the
   * cursor marks the footprint's back corner *on screen*, so a Building grows away from the viewer
   * in every view, as it does unturned. Returns the footprint's back tile in the city.
   */
  placementOrigin(tile: TilePos, w: number, h: number): TilePos {
    const c = this.cell(tile.x, tile.y);
    const [vw, vh] = this.rotation % 2 === 0 ? [w, h] : [h, w];
    const a = this.logicalPoint(c.x, c.y);
    const b = this.logicalPoint(c.x + vw, c.y + vh);
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) };
  }

  /** The frame of a sprite rendered from every side (Buildings, the plane) for this view. */
  frame(name: string): string {
    return this.rotation === 0 ? name : `${name}_r${this.rotation}`;
  }
}
