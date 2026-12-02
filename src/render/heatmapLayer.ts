/**
 * Draws the active heatmap (`heatmap.ts`) as tinted diamonds over the map (PRD §6.6 layer 5). The
 * map is split into the same 16x16 chunks as the ground; a chunk is redrawn only when one of its
 * tiles changes (Layers change at Month boundaries) and drawn only when it is on screen.
 */
import { Container, Graphics } from 'pixi.js';
import type { TileMirror } from '../worker/mirror';
import { chunkBounds, chunkGrid, chunkIndexOfTile, CHUNK_SIZE, type ChunkGrid } from './chunks';
import { HEATMAPS, tileHeatColour, type HeatmapId } from './heatmap';
import type { ViewTransform } from './orientation';
import { HEIGHT_STEP, tileCorners, type ScreenRect } from './projection';

const ALPHA = 0.6;

function intersects(a: ScreenRect, b: ScreenRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

export class HeatmapLayer {
  readonly container = new Container({ label: 'heatmap' });
  private readonly mirror: TileMirror;
  /** Chunks are blocks of view tiles (see `orientation.ts`). */
  private readonly view: ViewTransform;
  private readonly grid: ChunkGrid;
  private readonly chunks: Graphics[] = [];
  private readonly dirty = new Set<number>();
  private active: HeatmapId | null = null;

  constructor(mirror: TileMirror, view: ViewTransform) {
    this.mirror = mirror;
    this.view = view;
    this.container.eventMode = 'none';
    this.container.visible = false;
    this.grid = chunkGrid(view.width, view.height);
    for (let c = 0; c < this.grid.columns * this.grid.rows; c++) {
      const g = new Graphics();
      g.visible = false;
      this.chunks.push(g);
      this.container.addChild(g);
    }
  }

  get heatmap(): HeatmapId | null {
    return this.active;
  }

  /** Shows a heatmap (redrawing every chunk), or hides the overlay with null. */
  setHeatmap(id: HeatmapId | null): void {
    if (id === this.active) return;
    this.active = id;
    this.container.visible = id !== null;
    for (let c = 0; c < this.chunks.length; c++) this.dirty.add(c);
  }

  markTilesDirty(indices: Iterable<number>): void {
    const { width } = this.mirror;
    for (const i of indices) {
      const cell = this.view.cell(i % width, Math.floor(i / width));
      this.dirty.add(chunkIndexOfTile(this.grid, cell.x, cell.y));
    }
  }

  /** Redraws dirty chunks on screen, and shows only the chunks on screen. */
  update(view: ScreenRect): void {
    if (this.active === null) return;
    const { width, height } = this.view;
    const padTop = this.mirror.maxElevation() * HEIGHT_STEP;
    for (let c = 0; c < this.chunks.length; c++) {
      const visible = intersects(chunkBounds(this.grid, c, width, height, padTop), view);
      const g = this.chunks[c]!;
      g.visible = visible;
      if (visible && this.dirty.has(c)) {
        this.draw(c, g);
        this.dirty.delete(c);
      }
    }
  }

  private draw(chunk: number, g: Graphics): void {
    g.clear();
    if (this.active === null) return;
    const info = HEATMAPS[this.active];
    const world = this.mirror.tiles;
    const { view } = this;
    const x0 = (chunk % this.grid.columns) * CHUNK_SIZE;
    const y0 = Math.floor(chunk / this.grid.columns) * CHUNK_SIZE;
    for (let vy = y0; vy < Math.min(y0 + CHUNK_SIZE, view.height); vy++) {
      for (let vx = x0; vx < Math.min(x0 + CHUNK_SIZE, view.width); vx++) {
        const i = view.logicalIndex(vx, vy);
        const colour = tileHeatColour(info, world, i);
        if (colour === null) continue;
        const corners = tileCorners(vx, vy, world.elevation[i]!);
        g.poly(corners.flatMap((p) => [p.sx, p.sy])).fill({ color: colour, alpha: ALPHA });
      }
    }
  }
}
