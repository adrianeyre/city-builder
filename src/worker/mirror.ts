/**
 * The main thread's copy of tile data, built only from diffs sent by the worker. The renderer
 * reads tiles from here and never from worker state (PRD §6.3).
 */
import {
  createWorld,
  inBounds,
  LAYER_NAMES,
  lotTiles,
  tileIndex,
  tilePos,
  type TilePos,
  type World,
} from '../sim/world';
import { decodeTileDiff } from './diff';

export class TileMirror {
  /** Uses the World shape for convenience; only the Layers are meaningful on the main thread. */
  readonly tiles: World;
  /** Goes up by one with every applied diff, so derived views can cache against it. */
  version = 0;

  constructor(width: number, height: number, seed: number) {
    this.tiles = createWorld(width, height, seed);
  }

  get width(): number {
    return this.tiles.width;
  }

  get height(): number {
    return this.tiles.height;
  }

  inBounds(x: number, y: number): boolean {
    return inBounds(this.tiles, x, y);
  }

  index(x: number, y: number): number {
    return tileIndex(this.tiles, x, y);
  }

  terrainAt(x: number, y: number): number {
    return this.tiles.terrain[tileIndex(this.tiles, x, y)]!;
  }

  roadAt(x: number, y: number): boolean {
    return this.inBounds(x, y) && this.tiles.road[tileIndex(this.tiles, x, y)] === 1;
  }

  railAt(x: number, y: number): boolean {
    return this.inBounds(x, y) && this.tiles.rail[tileIndex(this.tiles, x, y)] === 1;
  }

  motorwayAt(x: number, y: number): boolean {
    return this.inBounds(x, y) && this.tiles.motorway[tileIndex(this.tiles, x, y)] === 1;
  }

  junctionAt(x: number, y: number): boolean {
    return this.inBounds(x, y) && this.tiles.junction[tileIndex(this.tiles, x, y)] === 1;
  }

  /** The `bridge` Layer value (Bridge type code, 0 for none); 0 off the map. */
  bridgeAt(x: number, y: number): number {
    return this.inBounds(x, y) ? this.tiles.bridge[tileIndex(this.tiles, x, y)]! : 0;
  }

  powerLineAt(x: number, y: number): boolean {
    return this.inBounds(x, y) && this.tiles.powerLine[tileIndex(this.tiles, x, y)] === 1;
  }

  zoneAt(x: number, y: number): number {
    return this.inBounds(x, y) ? this.tiles.zone[tileIndex(this.tiles, x, y)]! : 0;
  }

  buildingAt(x: number, y: number): number {
    return this.inBounds(x, y) ? this.tiles.building[tileIndex(this.tiles, x, y)]! : 0;
  }

  /**
   * The tiles of whatever stands on tile (x, y): every tile of a Building's Lot, or the tile
   * alone. Nothing off the map.
   */
  thingAt(x: number, y: number): TilePos[] {
    if (!this.inBounds(x, y)) return [];
    const world = this.tiles;
    const origin = world.lot[tileIndex(world, x, y)]! - 1;
    if (origin < 0) return [{ x, y }];
    return lotTiles(world, origin).map((i) => tilePos(world, i));
  }

  /** Elevation of a tile; off-map tiles count as flat. */
  elevationAt(x: number, y: number): number {
    return this.inBounds(x, y) ? this.tiles.elevation[tileIndex(this.tiles, x, y)]! : 0;
  }

  /** Highest elevation on the map, used to bound picking searches. */
  maxElevation(): number {
    let max = 0;
    for (const value of this.tiles.elevation) if (value > max) max = value;
    return max;
  }

  /** Applies an encoded diff and returns the indices of the tiles it touched. */
  applyDiff(buffer: ArrayBuffer): Uint32Array {
    const diff = decodeTileDiff(buffer);
    for (const name of LAYER_NAMES) {
      const target = this.tiles[name];
      const source = diff.layers[name];
      for (let i = 0; i < diff.count; i++) target[diff.indices[i]!] = source[i]!;
    }
    this.version += 1;
    return diff.indices;
  }
}
