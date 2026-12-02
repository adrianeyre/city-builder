/**
 * Ground chunking (PRD §6.6): the ground is split into 16x16-tile chunks, each cached as a render
 * texture, re-rendered only when dirty and drawn only when visible.
 */
import { tileBlockBounds, type ScreenRect } from './projection';

export const CHUNK_SIZE = 16;

export interface ChunkGrid {
  readonly columns: number;
  readonly rows: number;
}

export function chunkGrid(width: number, height: number): ChunkGrid {
  return { columns: Math.ceil(width / CHUNK_SIZE), rows: Math.ceil(height / CHUNK_SIZE) };
}

export function chunkIndexOfTile(grid: ChunkGrid, x: number, y: number): number {
  return Math.floor(y / CHUNK_SIZE) * grid.columns + Math.floor(x / CHUNK_SIZE);
}

/** World-screen bounds of a chunk, padded upwards by `padTop` for elevated tiles. */
export function chunkBounds(
  grid: ChunkGrid,
  chunk: number,
  mapWidth: number,
  mapHeight: number,
  padTop = 0,
): ScreenRect {
  const cx = chunk % grid.columns;
  const cy = Math.floor(chunk / grid.columns);
  const x0 = cx * CHUNK_SIZE;
  const y0 = cy * CHUNK_SIZE;
  return tileBlockBounds(
    x0,
    y0,
    Math.min(CHUNK_SIZE, mapWidth - x0),
    Math.min(CHUNK_SIZE, mapHeight - y0),
    padTop,
  );
}

/**
 * Chunks to re-render after some tiles changed. A tile's neighbours are included because road
 * auto-tiling depends on them.
 */
export function dirtyChunksForTiles(
  grid: ChunkGrid,
  mapWidth: number,
  mapHeight: number,
  tileIndices: Iterable<number>,
): Set<number> {
  const dirty = new Set<number>();
  for (const index of tileIndices) {
    const x = index % mapWidth;
    const y = Math.floor(index / mapWidth);
    for (const [dx, dy] of [
      [0, 0],
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < mapWidth && ny < mapHeight)
        dirty.add(chunkIndexOfTile(grid, nx, ny));
    }
  }
  return dirty;
}
