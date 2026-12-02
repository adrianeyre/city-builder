/**
 * Depth sorting for the object layer (PRD §6.6). Painter's algorithm: draw back to front by
 * `x + y` of the front-most tile, then elevation, then layer.
 *
 * Multi-tile buildings (2x2, 3x3) are split into vertical slices half a tile wide. Every slice
 * covers one screen "half-column", and within a half-column `x + y` orders tiles exactly from back
 * to front, so keying each slice by the front-most footprint tile in its half-column gives correct
 * overlaps against every neighbour. A single key for the whole building does not (a 1x1 standing
 * just in front of a 3x3's right-hand face would be hidden behind it).
 *
 * Static objects are kept in a `DepthSortedList`: inserting or removing one is a binary search,
 * and nothing is re-sorted per frame.
 */

/**
 * Rendering layers within the object pass, drawn in this order on the same tile: a train at
 * ground level goes under a Station's canopy and under a Bridge deck, and a train on a deck goes
 * on top of it.
 */
export const ObjectLayer = {
  Tree: 0,
  PowerLine: 1,
  Vehicle: 2,
  Building: 3,
  Bridge: 4,
  DeckVehicle: 5,
} as const;
export type ObjectLayer = (typeof ObjectLayer)[keyof typeof ObjectLayer];

export interface Footprint {
  /** Back (top) tile of the footprint. */
  readonly x: number;
  readonly y: number;
  /** Size in tiles along x and y. */
  readonly w: number;
  readonly h: number;
  /** Elevation of the footprint. */
  readonly z: number;
  readonly layer: ObjectLayer;
}

export interface DepthKey {
  /** `x + y` of the front-most tile covered (in this slice). */
  readonly depth: number;
  readonly elevation: number;
  readonly layer: number;
  /** Screen half-column, a deterministic final tie-break. */
  readonly column: number;
}

export function compareDepth(a: DepthKey, b: DepthKey): number {
  return a.depth - b.depth || a.elevation - b.elevation || a.layer - b.layer || a.column - b.column;
}

/** Depth key for a whole footprint, from its front-most tile. */
export function footprintKey(fp: Footprint): DepthKey {
  const fx = fp.x + fp.w - 1;
  const fy = fp.y + fp.h - 1;
  return { depth: fx + fy, elevation: fp.z, layer: fp.layer, column: fx - fy };
}

export interface Slice {
  /** Screen half-column index: it spans world-screen x from column * TILE_W/2 to (column+1) * TILE_W/2. */
  readonly column: number;
  /** Index of the slice from the left edge of the sprite (0-based). */
  readonly offset: number;
  readonly key: DepthKey;
}

/**
 * First (left-most) screen half-column a footprint occupies. Tile (x, y) spans half-columns
 * `x - y - 1` and `x - y`.
 */
export function firstColumn(fp: Pick<Footprint, 'x' | 'y' | 'h'>): number {
  return fp.x - fp.y - fp.h;
}

/** Splits a footprint into `w + h` half-tile-wide slices, each keyed by its own front-most tile. */
export function footprintSlices(fp: Footprint): Slice[] {
  const xmax = fp.x + fp.w - 1;
  const ymax = fp.y + fp.h - 1;
  const dMin = fp.x - ymax;
  const dMax = xmax - fp.y;
  const start = firstColumn(fp);
  const slices: Slice[] = [];
  for (let offset = 0; offset < fp.w + fp.h; offset++) {
    const column = start + offset;
    let depth = -Infinity;
    // Half-column j holds the tiles with x - y equal to j or j + 1.
    for (const d of [column, column + 1]) {
      if (d < dMin || d > dMax) continue;
      const x = Math.min(xmax, ymax + d);
      depth = Math.max(depth, 2 * x - d);
    }
    slices.push({ column, offset, key: { depth, elevation: fp.z, layer: fp.layer, column } });
  }
  return slices;
}

/** A list kept sorted by depth key. Insert and remove are O(log n) searches plus a splice. */
export class DepthSortedList<T> {
  private readonly keys: DepthKey[] = [];
  private readonly items: T[] = [];

  get length(): number {
    return this.items.length;
  }

  at(index: number): T | undefined {
    return this.items[index];
  }

  values(): readonly T[] {
    return this.items;
  }

  /** Index at which an item with this key belongs (after any equal keys). */
  private upperBound(key: DepthKey): number {
    let lo = 0;
    let hi = this.keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (compareDepth(this.keys[mid]!, key) <= 0) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Inserts an item and returns its index (use it for `container.addChildAt`). */
  insert(key: DepthKey, item: T): number {
    const index = this.upperBound(key);
    this.keys.splice(index, 0, key);
    this.items.splice(index, 0, item);
    return index;
  }

  /** Removes an item and returns the index it had, or -1 if it was not present. */
  remove(item: T): number {
    const index = this.items.indexOf(item);
    if (index === -1) return -1;
    this.keys.splice(index, 1);
    this.items.splice(index, 1);
    return index;
  }

  /**
   * Removes an item inserted with `key`, finding it by binary search rather than a scan (moving
   * vehicles do this every time they cross a tile). Returns its index, or -1.
   */
  removeWithKey(key: DepthKey, item: T): number {
    let lo = 0;
    let hi = this.keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (compareDepth(this.keys[mid]!, key) < 0) lo = mid + 1;
      else hi = mid;
    }
    for (let index = lo; index < this.keys.length; index++) {
      if (compareDepth(this.keys[index]!, key) !== 0) break;
      if (this.items[index] === item) {
        this.keys.splice(index, 1);
        this.items.splice(index, 1);
        return index;
      }
    }
    return this.remove(item);
  }

  clear(): void {
    this.keys.length = 0;
    this.items.length = 0;
  }
}
