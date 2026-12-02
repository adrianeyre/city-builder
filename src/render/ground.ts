/**
 * Ground and road layers (PRD §6.6 layers 1 and 2), cached per 16x16-tile chunk in render
 * textures. A chunk is re-rendered only when a tile in it (or a road neighbour) changed, or when
 * the zoom bucket changes its texture resolution. Chunks outside the view are culled, and the
 * least recently seen chunk textures are released to bound GPU memory.
 */
import { controlAt, TrafficControl } from '../sim/trafficControl';
import { crossingKindOf } from './signals';
import {
  BufferImageSource,
  Container,
  Graphics,
  Matrix,
  MeshSimple,
  Rectangle,
  RenderTexture,
  Sprite,
  Texture,
  type Renderer,
  type Spritesheet,
} from 'pixi.js';
import { ELEVATION } from '../sim/balance';
import { deckNetworkAt } from '../sim/networks';
import { portalTarget } from '../sim/tunnels';
import { NEIGHBOURS, Terrain } from '../sim/world';
import type { TileMirror } from '../worker/mirror';
import {
  crossingFrame,
  pedCrossingRoadFrame,
  junctionFrame,
  roundaboutFrame,
  signalsRoadFrame,
  motorwayFrame,
  railFrame,
  roadFrame,
  roadMask,
} from './autotile';
import { atlasRevision } from './atlas';
import { zoneFrame } from './frames';
import { GRASS_FRAMES, grassFrame } from './seasons';
import { waterTintTexels } from './waterDepth';
import type { Season } from '../sim/tick';
import { ZOOM_LEVELS } from './camera';
import { chunkBounds, chunkGrid, CHUNK_SIZE, dirtyChunksForTiles, type ChunkGrid } from './chunks';
import type { ViewTransform } from './orientation';
import {
  HEIGHT_STEP,
  project,
  rectsIntersect,
  TILE_H,
  TILE_W,
  type ScreenRect,
} from './projection';

import { rampDirection, type RampDirection } from './ramps';
import { variantFor } from './variant';
export { rampDirection, type RampDirection };

/** Cliff face colours: the down-right faces are in shade, the down-left ones in the light. */
const CLIFF = {
  shade: 0x7d5f42,
  light: 0xa3805a,
  strata: 0x5e4630,
  lip: 0x6f9f4c,
} as const;

/** The open water tile. */
const WATER_FRAME = 'terrain/water_l1_1x1_a';

/** Surf along the waterline: a bright line at the shore and a fainter ripple just offshore. */
const FOAM = {
  colour: 0xf4fbff,
  line: { inset: 0.035, width: 1.6, alpha: 0.75 },
  ripple: { inset: 0.12, width: 1.2, alpha: 0.28 },
} as const;

/**
 * How far (in tiles) each chunk's depth tint reaches past its own tiles. Chunks are rasterised
 * into separate textures, so without a little overlap a hairline of untinted water can show along
 * their diagonal edges; this is about a pixel, too little for the doubled tint to be seen.
 */
const TINT_OVERLAP = 0.02;

/** A Tunnel entrance's arch, cut into the foot of a rock face (ADR-0013). */
const PORTAL = {
  mouth: 0x1b1714,
  stone: 0xd9ccb4,
  /** Steps of rock face the arch stands in: as many as a Tunnel entrance needs. */
  steps: ELEVATION.tunnelFaceSteps,
} as const;

/** Most chunk textures kept alive at once (visible chunks are never evicted). */
const MAX_CACHED_CHUNKS = 48;
/** Chunks just outside the view are rendered ahead of time, at most this many per frame. */
const PREFETCH_PER_FRAME = 1;
/** How far beyond the view (as a fraction of its size) chunks are prefetched. */
const PREFETCH_MARGIN = 0.5;

/** A chunk of the view: `x0`, `y0` are view tiles (see `orientation.ts`). */
interface Chunk {
  readonly index: number;
  readonly x0: number;
  readonly y0: number;
  bounds: ScreenRect;
  readonly sprite: Sprite;
  texture: RenderTexture | null;
  resolution: number;
  dirty: boolean;
  lastSeen: number;
}

export interface GroundStats {
  readonly chunks: number;
  readonly visible: number;
  readonly cached: number;
  /** Chunk renders since the layer was created. */
  readonly renders: number;
}

export { variantFor } from './variant';

/** Texture resolution for a zoom: the smallest discrete zoom level at or above it. */
export function resolutionForZoom(zoom: number): number {
  for (const level of ZOOM_LEVELS) if (zoom <= level + 1e-6) return level;
  return ZOOM_LEVELS[ZOOM_LEVELS.length - 1]!;
}

export class GroundLayer {
  readonly container = new Container({ label: 'ground' });
  private readonly grid: ChunkGrid;
  private readonly chunks: Chunk[] = [];
  private readonly renderer: Renderer;
  private readonly sheet: Spritesheet;
  private readonly mirror: TileMirror;
  private readonly view: ViewTransform;
  private frame = 0;
  private renders = 0;
  /** Atlas revision the chunk textures were baked from; a sharper atlas re-renders them all. */
  private atlasRevision = 0;
  /** The season the grass is drawn for (see `seasons.ts`). */
  private season: Season = 'summer';
  private visibleCount = 0;
  /** Reused off-screen container and sprites for rendering chunks, so renders do not allocate. */
  private readonly scratch = new Container();
  private readonly pool: Sprite[] = [];
  /** One-step cliff faces on a tile's down-right (x) and down-left (y) sides, made on first use. */
  private cliffTextures: { x: Texture; y: Texture } | null = null;
  /** Tunnel entrance arches on a down-right (x) or down-left (y) rock face, made on first use. */
  private portalTextures: { x: Texture; y: Texture } | null = null;
  /** Ramp versions of ground frames, by frame and direction, made on first use. */
  private readonly ramps = new Map<string, Texture>();
  /** Which view tiles are open water, as the depth tint was last made for (1 = water). */
  private waterMask: Uint8Array | null = null;
  /** The depth tint, one texel per view tile (see `waterDepth.ts`), made on first use. */
  private waterTint: Texture | null = null;
  /** Frames of the depth tint, one per chunk (see `chunkTint`). */
  private readonly chunkTints = new Map<number, Texture>();
  /** Surf along each side of a water tile (by view neighbour: +x, +y, -x, -y), made on first use. */
  private foamTextures: Texture[] | null = null;
  /** Per tile of the chunk being rendered: 1 when it is drawn as open water in the first pass. */
  private readonly openWater = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);

  constructor(renderer: Renderer, sheet: Spritesheet, mirror: TileMirror, view: ViewTransform) {
    this.renderer = renderer;
    this.sheet = sheet;
    this.mirror = mirror;
    this.view = view;
    this.grid = chunkGrid(view.width, view.height);
    const padTop = this.padTop();
    for (let index = 0; index < this.grid.columns * this.grid.rows; index++) {
      const sprite = new Sprite();
      sprite.visible = false;
      this.container.addChild(sprite);
      this.chunks.push({
        index,
        x0: (index % this.grid.columns) * CHUNK_SIZE,
        y0: Math.floor(index / this.grid.columns) * CHUNK_SIZE,
        bounds: chunkBounds(this.grid, index, view.width, view.height, padTop),
        sprite,
        texture: null,
        resolution: 0,
        dirty: true,
        lastSeen: -1,
      });
    }
  }

  /** Room above each chunk for the highest land: what is there now, or what the player can raise. */
  private padTop(): number {
    return Math.max(this.mirror.maxElevation(), ELEVATION.maxSteps) * HEIGHT_STEP;
  }

  get stats(): GroundStats {
    return {
      chunks: this.chunks.length,
      visible: this.visibleCount,
      cached: this.chunks.filter((c) => c.texture).length,
      renders: this.renders,
    };
  }

  /** Redraws the grass for a new season; chunks re-render as they come into view. */
  setSeason(season: Season): void {
    if (season === this.season) return;
    this.season = season;
    for (const chunk of this.chunks) chunk.dirty = true;
  }

  /** Marks the chunks holding these city tiles (and their road neighbours) for re-rendering. */
  markTilesDirty(tileIndices: Iterable<number>): void {
    const viewIndices: number[] = [];
    let waterChanged = false;
    for (const index of tileIndices) {
      const viewIndex = this.view.viewIndex(index);
      viewIndices.push(viewIndex);
      const water = this.mirror.tiles.terrain[index] === Terrain.Water ? 1 : 0;
      if (this.waterMask && this.waterMask[viewIndex] !== water) waterChanged = true;
    }
    if (waterChanged) {
      // The shore moved: the depth tint changes for tiles around it, so every chunk redraws.
      for (const texture of this.chunkTints.values()) texture.destroy(false);
      this.chunkTints.clear();
      this.waterTint?.destroy(true);
      this.waterTint = null;
      this.waterMask = null;
      for (const chunk of this.chunks) chunk.dirty = true;
      return;
    }
    for (const index of dirtyChunksForTiles(
      this.grid,
      this.view.width,
      this.view.height,
      viewIndices,
    )) {
      this.chunks[index]!.dirty = true;
    }
  }

  /**
   * Culls chunks to the view and re-renders the visible dirty ones. Chunks just outside the view
   * are rendered ahead of time under a small per-frame budget, so panning rarely has to render a
   * chunk on the frame it appears.
   */
  update(view: ScreenRect, zoom: number): void {
    this.frame += 1;
    const revision = atlasRevision(this.sheet);
    if (revision !== this.atlasRevision) {
      this.atlasRevision = revision;
      for (const chunk of this.chunks) chunk.dirty = true;
    }
    const resolution = resolutionForZoom(zoom);
    const ahead: ScreenRect = {
      x: view.x - view.width * PREFETCH_MARGIN,
      y: view.y - view.height * PREFETCH_MARGIN,
      width: view.width * (1 + 2 * PREFETCH_MARGIN),
      height: view.height * (1 + 2 * PREFETCH_MARGIN),
    };
    let visible = 0;
    let prefetchBudget = PREFETCH_PER_FRAME;
    for (const chunk of this.chunks) {
      const isVisible = rectsIntersect(chunk.bounds, view);
      chunk.sprite.visible = isVisible;
      const stale = chunk.dirty || !chunk.texture || chunk.resolution !== resolution;
      if (isVisible) {
        visible += 1;
        chunk.lastSeen = this.frame;
        if (stale) this.renderChunk(chunk, resolution);
      } else if (rectsIntersect(chunk.bounds, ahead)) {
        chunk.lastSeen = this.frame;
        if (stale && prefetchBudget > 0) {
          prefetchBudget -= 1;
          this.renderChunk(chunk, resolution);
        }
      }
    }
    this.visibleCount = visible;
    this.evict();
  }

  /** Tint drawn over an empty zoned tile (Zones under a Building are hidden by it). */
  private zoneTexture(x: number, y: number): Texture | null {
    if (this.mirror.buildingAt(x, y) !== 0) return null;
    const frame = zoneFrame(
      this.mirror.zoneAt(x, y),
      this.mirror.tiles.density[this.mirror.index(x, y)],
    );
    return frame ? this.sheet.textures[frame]! : null;
  }

  /**
   * Frames for one tile's ground, bottom first: grass or water, then a road or motorway at ground
   * level, then rail (over a road it is a Level crossing), then a Junction's slip road. A network
   * on a Bridge deck is drawn by the object layer instead, above what passes under it.
   */
  private groundFrames(x: number, y: number, out: string[]): void {
    out.length = 0;
    const mirror = this.mirror;
    const deck = deckNetworkAt(mirror.tiles, mirror.index(x, y));
    const road = mirror.roadAt(x, y) && deck !== 'road';
    const rail = mirror.railAt(x, y) && deck !== 'rail';
    const motorway = mirror.motorwayAt(x, y) && deck !== 'motorway';
    const i = mirror.index(x, y);
    if (mirror.tiles.flood[i] === 1) {
      // A flood covers the ground and anything on it with water until it recedes.
      out.push('terrain/water_l1_1x1_a');
      return;
    }
    // Auto-tiles are drawn with the variant for their neighbour mask as seen in this view.
    const view = this.view;
    // A road or rail on a Tunnel entrance runs on into the rock face.
    const portal = mirror.tiles.tunnelPortal[i]!;
    const into = portal === 0 ? 0 : 1 << (portal - 1);
    // A junction run by traffic lights or a roundabout has its own road (ADR-0017).
    const control = road ? controlAt(mirror.tiles, i) : TrafficControl.None;
    if (control === TrafficControl.Roundabout)
      out.push(roundaboutFrame(view.mask(roadMask(mirror, x, y))));
    else if (control === TrafficControl.Lights)
      out.push(signalsRoadFrame(view.mask(roadMask(mirror, x, y))));
    else if (crossingKindOf(control)) {
      // A crossing or central reservation has its own road with its markings (ADR-0018).
      const axis = view.axis(roadMask(mirror, x, y) === 0b1010 ? 'x' : 'y');
      out.push(pedCrossingRoadFrame(crossingKindOf(control)!, axis));
    } else if (road) out.push(roadFrame(view.mask(roadMask(mirror, x, y) | into)));
    else if (motorway) out.push(motorwayFrame(view.mask(roadMask(this.motorways, x, y))));
    else if (mirror.terrainAt(x, y) === Terrain.Water) out.push('terrain/water_l1_1x1_a');
    else out.push(grassFrame(variantFor(x, y, GRASS_FRAMES.length), this.season));
    if (rail) {
      const mask = view.mask(roadMask(this.rails, x, y) | into);
      out.push(road ? crossingFrame(mask) : railFrame(mask));
    }
    if (road && mirror.junctionAt(x, y)) {
      let mask = 0;
      NEIGHBOURS.forEach((n, bit) => {
        if (mirror.motorwayAt(x + n.x, y + n.y)) mask |= 1 << bit;
      });
      out.push(junctionFrame(view.mask(mask)));
    }
  }

  /** True when view tile (vx, vy) is water (open water, not a flood). Off the map is false. */
  private viewWater(vx: number, vy: number): boolean {
    if (vx < 0 || vy < 0 || vx >= this.view.width || vy >= this.view.height) return false;
    if (this.waterMask) return this.waterMask[vy * this.view.width + vx] === 1;
    const { x, y } = this.view.logicalCell(vx, vy);
    return this.mirror.terrainAt(x, y) === Terrain.Water;
  }

  /** The depth tint texture over the whole view, rebuilt after the shore changes. */
  private tint(): Texture {
    if (this.waterTint) return this.waterTint;
    const { width, height } = this.view;
    const mask = new Uint8Array(width * height);
    for (let vy = 0; vy < height; vy++) {
      for (let vx = 0; vx < width; vx++) {
        const { x, y } = this.view.logicalCell(vx, vy);
        mask[vy * width + vx] = this.mirror.terrainAt(x, y) === Terrain.Water ? 1 : 0;
      }
    }
    this.waterMask = mask;
    const texels = waterTintTexels(width, height, (vx, vy) => mask[vy * width + vx] === 1);
    this.waterTint = new Texture({
      source: new BufferImageSource({
        resource: texels,
        width,
        height,
        alphaMode: 'premultiplied-alpha',
        scaleMode: 'linear',
      }),
    });
    return this.waterTint;
  }

  /** The part of the depth tint under one chunk's tiles, kept per chunk origin. */
  private chunkTint(x0: number, y0: number, width: number, height: number): Texture {
    const source = this.tint().source;
    const key = y0 * this.view.width + x0;
    let texture = this.chunkTints.get(key);
    if (!texture || texture.source !== source) {
      texture?.destroy(false);
      const o = TINT_OVERLAP;
      texture = new Texture({
        source,
        frame: new Rectangle(x0 - o, y0 - o, width + 2 * o, height + 2 * o),
      });
      this.chunkTints.set(key, texture);
    }
    return texture;
  }

  /**
   * Surf textures, one per side of a tile, drawn once with Graphics and kept. Local origin: the
   * tile's bottom corner; each line runs just inside the side, so it sits on the water.
   */
  private foam(): Texture[] {
    if (this.foamTextures) return this.foamTextures;
    const hw = TILE_W / 2;
    const hh = TILE_H / 2;
    const top: [number, number] = [0, -2 * hh];
    const right: [number, number] = [hw, -hh];
    const bottom: [number, number] = [0, 0];
    const left: [number, number] = [-hw, -hh];
    const centre: [number, number] = [0, -hh];
    // The side towards each view neighbour: +x, +y, -x, -y.
    const sides: [[number, number], [number, number]][] = [
      [bottom, right],
      [bottom, left],
      [top, left],
      [top, right],
    ];
    const toward = (p: [number, number], t: number): [number, number] => [
      p[0] + (centre[0] - p[0]) * t,
      p[1] + (centre[1] - p[1]) * t,
    ];
    this.foamTextures = sides.map(([a, b]) => {
      const g = new Graphics();
      for (const style of [FOAM.ripple, FOAM.line]) {
        const from = toward(a, style.inset);
        const to = toward(b, style.inset);
        g.moveTo(from[0], from[1])
          .lineTo(to[0], to[1])
          .stroke({ color: FOAM.colour, width: style.width, alpha: style.alpha, cap: 'round' });
      }
      const texture = this.renderer.generateTexture({
        target: g,
        frame: new Rectangle(-hw, -2 * hh, TILE_W, TILE_H),
        resolution: 2,
      });
      g.destroy();
      return texture;
    });
    return this.foamTextures;
  }

  /** The cliff face textures, drawn once with Graphics and kept. */
  private cliffs(): { x: Texture; y: Texture } {
    if (this.cliffTextures) return this.cliffTextures;
    const hw = TILE_W / 2;
    const hh = TILE_H / 2;
    const step = HEIGHT_STEP;
    const face = (dir: 1 | -1, fill: number): Texture => {
      // Local origin: the tile's bottom corner. The face hangs one step below the edge from the
      // bottom corner to the right (dir 1) or left (dir -1) corner.
      const g = new Graphics()
        .poly([0, 0, dir * hw, -hh, dir * hw, -hh + step, 0, step])
        .fill(fill)
        .moveTo(0, step * 0.55)
        .lineTo(dir * hw, -hh + step * 0.55)
        .stroke({ color: CLIFF.strata, width: 1, alpha: 0.5 })
        .moveTo(0, 0.5)
        .lineTo(dir * hw, -hh + 0.5)
        .stroke({ color: CLIFF.lip, width: 1.5 });
      const frame =
        dir === 1 ? new Rectangle(0, -hh, hw, hh + step) : new Rectangle(-hw, -hh, hw, hh + step);
      const texture = this.renderer.generateTexture({ target: g, frame, resolution: 2 });
      g.destroy();
      return texture;
    };
    this.cliffTextures = { x: face(1, CLIFF.shade), y: face(-1, CLIFF.light) };
    return this.cliffTextures;
  }

  /**
   * Tunnel entrance arches, drawn once with Graphics and kept. Local origin: the bottom corner of
   * the rock face `PORTAL.steps` steps above the entrance's ground; the arch stands on the ground in
   * the middle of the face, sheared along it like the face itself.
   */
  private portals(): { x: Texture; y: Texture } {
    if (this.portalTextures) return this.portalTextures;
    const hw = TILE_W / 2;
    const hh = TILE_H / 2;
    const tall = HEIGHT_STEP * PORTAL.steps;
    const arch = (dir: 1 | -1): Texture => {
      // A point `u` of the way across the face (0 at the bottom corner) and `v` pixels above the
      // ground.
      const at = (u: number, v: number): number[] => [dir * hw * u, -hh * u + tall - v];
      const points: number[] = [];
      const segments = 12;
      for (let k = 0; k <= segments; k++) {
        const angle = (Math.PI * k) / segments;
        points.push(...at(0.5 + 0.24 * Math.cos(angle), tall * 0.82 * Math.sin(angle)));
      }
      const g = new Graphics()
        .poly(points)
        .fill(PORTAL.mouth)
        .poly(points, false)
        .stroke({ color: PORTAL.stone, width: 2.5 });
      const frame =
        dir === 1 ? new Rectangle(0, -hh, hw, hh + tall) : new Rectangle(-hw, -hh, hw, hh + tall);
      const texture = this.renderer.generateTexture({ target: g, frame, resolution: 2 });
      g.destroy();
      return texture;
    };
    this.portalTextures = { x: arch(1), y: arch(-1) };
    return this.portalTextures;
  }

  /**
   * True when the city tile drawn on view tile (vx + dx, vy + dy) holds a Tunnel entrance cut into
   * the rock face of city tile (x, y).
   */
  private portalInto(
    x: number,
    y: number,
    vx: number,
    vy: number,
    dx: number,
    dy: number,
  ): boolean {
    const nx = vx + dx;
    const ny = vy + dy;
    if (nx >= this.view.width || ny >= this.view.height) return false;
    const cell = this.view.logicalCell(nx, ny);
    return (
      portalTarget(this.mirror.tiles, this.mirror.index(cell.x, cell.y)) === this.mirror.index(x, y)
    );
  }

  /**
   * A ground frame drawn as a ramp rising one step towards `dir`: the frame's diamond mapped onto a
   * sloped quad with a mesh, rendered once to a texture anchored at the tile's bottom corner.
   */
  private ramp(frame: string, dir: RampDirection, sides: boolean): Texture {
    const id = `${frame}#${dir}${sides ? 's' : ''}`;
    let texture = this.ramps.get(id);
    if (texture) return texture;
    const source = this.sheet.textures[frame]!;
    const hw = TILE_W / 2;
    const hh = TILE_H / 2;
    // Corners clockwise from the top: (x, y), (x + 1, y), (x + 1, y + 1), (x, y + 1), relative to
    // the bottom corner, and which of them each direction raises.
    const corners = [
      [0, -2 * hh],
      [hw, -hh],
      [0, 0],
      [-hw, -hh],
    ] as const;
    const raised: Record<RampDirection, readonly number[]> = {
      0: [0, 1],
      1: [1, 2],
      2: [2, 3],
      3: [3, 0],
    };
    const vertices = new Float32Array(8);
    corners.forEach(([cx, cy], k) => {
      vertices[k * 2] = cx;
      vertices[k * 2 + 1] = cy - (raised[dir].includes(k) ? HEIGHT_STEP : 0);
    });
    const uvs = new Float32Array([0.5, 0, 1, 0.5, 0.5, 1, 0, 0.5]);
    const mesh = new MeshSimple({
      texture: source,
      vertices,
      uvs,
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    });
    const target = new Container();
    if (sides) {
      // The triangular faces between the sloped surface and the flat ground, on the two sides
      // that face the viewer (+x shaded, +y lit). Drawn under the surface.
      const g = new Graphics();
      const up = (k: number): [number, number] => [vertices[k * 2]!, vertices[k * 2 + 1]!];
      const base = (k: number): [number, number] => [corners[k]![0], corners[k]![1]];
      const face = (raised: number, other: number, fill: number): void => {
        g.poly([...up(raised), ...base(raised), ...base(other)]).fill(fill);
      };
      // Corner indices: 1 right, 2 bottom, 3 left. Each direction raises two corners.
      if (dir === 0) face(1, 2, CLIFF.shade);
      if (dir === 1) face(2, 3, CLIFF.light);
      if (dir === 2) face(2, 1, CLIFF.shade);
      if (dir === 3) face(3, 2, CLIFF.light);
      target.addChild(g);
    }
    target.addChild(mesh);
    texture = this.renderer.generateTexture({
      target,
      frame: new Rectangle(-hw, -2 * hh - HEIGHT_STEP, TILE_W, TILE_H + HEIGHT_STEP),
      resolution: 2,
    });
    target.destroy({ children: true });
    this.ramps.set(id, texture);
    return texture;
  }

  /** Elevation of view tile (vx, vy); off the map counts as flat. */
  private viewElevation(vx: number, vy: number): number {
    if (vx < 0 || vy < 0 || vx >= this.view.width || vy >= this.view.height) return 0;
    const { x, y } = this.view.logicalCell(vx, vy);
    return this.mirror.elevationAt(x, y);
  }

  /**
   * How many steps view tile (vx, vy) stands above its view neighbour (dx, dy); off the map counts
   * as 0. Cliffs face the viewer, so they are found in view tiles.
   */
  private drop(vx: number, vy: number, dx: number, dy: number): number {
    const z = this.viewElevation(vx, vy);
    const nx = vx + dx;
    const ny = vy + dy;
    if (nx < 0 || ny < 0 || nx >= this.view.width || ny >= this.view.height) return z;
    let below = this.viewElevation(nx, ny);
    // A ramp rising towards this tile covers the top step of the face above it.
    if (this.viewRampAt(nx, ny) === (dx === 1 ? 3 : 0)) below += 1;
    return Math.max(0, z - below);
  }

  /** The ramp direction, as seen in the view, of the tile drawn on view tile (vx, vy). */
  private viewRampAt(vx: number, vy: number): RampDirection | null {
    const { x, y } = this.view.logicalCell(vx, vy);
    const ramp = this.rampAt(x, y);
    return ramp === null ? null : this.view.direction(ramp);
  }

  /** The ramp direction of city tile (x, y) (road first, then rail), or null when it is flat. */
  private rampAt(x: number, y: number): RampDirection | null {
    if (!this.mirror.inBounds(x, y)) return null;
    const elevation = (ex: number, ey: number): number => this.mirror.elevationAt(ex, ey);
    const i = this.mirror.index(x, y);
    if (this.mirror.tiles.bridge[i] !== 0) return null;
    return (
      rampDirection((rx, ry) => this.mirror.roadAt(rx, ry), elevation, x, y) ??
      rampDirection((rx, ry) => this.mirror.railAt(rx, ry), elevation, x, y)
    );
  }

  private readonly rails = { roadAt: (x: number, y: number) => this.mirror.railAt(x, y) };
  private readonly motorways = { roadAt: (x: number, y: number) => this.mirror.motorwayAt(x, y) };
  private readonly frames: string[] = [];

  private renderChunk(chunk: Chunk, resolution: number): void {
    const { bounds } = chunk;
    const scratch = this.scratch;
    let used = 0;
    const view = this.view;
    const x1 = Math.min(chunk.x0 + CHUNK_SIZE, view.width);
    const y1 = Math.min(chunk.y0 + CHUNK_SIZE, view.height);
    /** The next pooled sprite, with any stretch from an earlier draw undone. */
    const next = (): Sprite => {
      let sprite = this.pool[used];
      if (!sprite) {
        sprite = new Sprite();
        this.pool.push(sprite);
        scratch.addChild(sprite);
      }
      used += 1;
      sprite.visible = true;
      sprite.scale.set(1);
      sprite.skew.set(0, 0);
      sprite.rotation = 0;
      return sprite;
    };
    /** Draws a frame anchored at the bottom corner of view tile (vx, vy), at elevation z. */
    const draw = (texture: Texture, vx: number, vy: number, z: number): void => {
      const sprite = next();
      sprite.texture = texture;
      // Sprites are anchored at the bottom corner of their footprint. Pixi only applies a
      // texture's atlas anchor when a Sprite is constructed with it, and these pooled sprites
      // swap textures, so the anchor must be copied on every draw.
      sprite.anchor.copyFrom(texture.defaultAnchor ?? { x: 0, y: 0 });
      const corner = project(vx + 1, vy + 1, z);
      sprite.position.set(corner.sx - bounds.x, corner.sy - bounds.y);
    };
    const drawAt = (
      texture: Texture,
      corner: { sx: number; sy: number },
      anchor: { x: number; y: number },
    ): void => {
      const sprite = next();
      sprite.texture = texture;
      sprite.anchor.copyFrom(anchor);
      sprite.position.set(corner.sx - bounds.x, corner.sy - bounds.y);
    };
    const cliffAnchor = (dir: 1 | -1) => ({
      x: dir === 1 ? 0 : 1,
      y: TILE_H / 2 / (TILE_H / 2 + HEIGHT_STEP),
    });
    // First pass: open water, then its depth tint and surf. Land and everything else is drawn
    // in the second pass, over the tint where it reaches past the waterline.
    const open = this.openWater;
    open.fill(0);
    const waterLevels: number[] = [];
    for (let vy = chunk.y0; vy < y1; vy++) {
      for (let vx = chunk.x0; vx < x1; vx++) {
        if (!this.viewWater(vx, vy) || this.viewRampAt(vx, vy) !== null) continue;
        const { x, y } = view.logicalCell(vx, vy);
        this.groundFrames(x, y, this.frames);
        if (this.frames.length !== 1 || this.frames[0] !== WATER_FRAME) continue;
        open[(vy - chunk.y0) * CHUNK_SIZE + (vx - chunk.x0)] = 1;
        const z = this.mirror.elevationAt(x, y);
        if (!waterLevels.includes(z)) waterLevels.push(z);
        draw(this.sheet.textures[WATER_FRAME]!, vx, vy, z);
      }
    }
    if (waterLevels.length > 0) {
      // One texel per view tile, stretched onto the iso grid: texel (u, v) lands on tile point
      // (u, v), so linear filtering blends the tint between tile centres. Only this chunk's
      // texels are drawn: chunk textures overlap on screen, and a wider tint would be laid twice
      // there. Sampling still reads across the frame's edge, so neighbouring chunks blend.
      const tint = this.chunkTint(chunk.x0, chunk.y0, x1 - chunk.x0, y1 - chunk.y0);
      for (const z of waterLevels) {
        const sprite = next();
        sprite.texture = tint;
        sprite.anchor.set(0, 0);
        const origin = project(chunk.x0 - TINT_OVERLAP, chunk.y0 - TINT_OVERLAP, z);
        sprite.setFromMatrix(
          new Matrix(
            TILE_W / 2,
            TILE_H / 2,
            -TILE_W / 2,
            TILE_H / 2,
            origin.sx - bounds.x,
            origin.sy - bounds.y,
          ),
        );
      }
      const foam = this.foam();
      const sides: readonly (readonly [number, number])[] = [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ];
      for (let vy = chunk.y0; vy < y1; vy++) {
        for (let vx = chunk.x0; vx < x1; vx++) {
          if (open[(vy - chunk.y0) * CHUNK_SIZE + (vx - chunk.x0)] !== 1) continue;
          const { x, y } = view.logicalCell(vx, vy);
          const corner = project(vx + 1, vy + 1, this.mirror.elevationAt(x, y));
          sides.forEach(([dx, dy], k) => {
            const nx = vx + dx;
            const ny = vy + dy;
            // The map's edge is not a shore.
            if (nx < 0 || ny < 0 || nx >= view.width || ny >= view.height) return;
            if (!this.viewWater(nx, ny)) drawAt(foam[k]!, corner, { x: 0.5, y: 1 });
          });
        }
      }
    }
    // Back to front in view tiles; each is drawn from the city tile that lands on it.
    for (let vy = chunk.y0; vy < y1; vy++) {
      for (let vx = chunk.x0; vx < x1; vx++) {
        const { x, y } = view.logicalCell(vx, vy);
        const drawn = open[(vy - chunk.y0) * CHUNK_SIZE + (vx - chunk.x0)] === 1;
        if (drawn) this.frames.length = 0;
        else this.groundFrames(x, y, this.frames);
        const z = this.mirror.elevationAt(x, y);
        // Cliff faces on the sides facing the viewer, one step at a time, top step first.
        const dropX = this.drop(vx, vy, 1, 0);
        const dropY = this.drop(vx, vy, 0, 1);
        if (dropX > 0 || dropY > 0) {
          const cliffs = this.cliffs();
          for (let k = 0; k < dropX; k++)
            drawAt(cliffs.x, project(vx + 1, vy + 1, z - k), cliffAnchor(1));
          for (let k = 0; k < dropY; k++)
            drawAt(cliffs.y, project(vx + 1, vy + 1, z - k), cliffAnchor(-1));
          // A Tunnel entrance at the foot of a face: its arch on the bottom steps.
          const archAnchor = (dir: 1 | -1) => ({
            x: dir === 1 ? 0 : 1,
            y: TILE_H / 2 / (TILE_H / 2 + HEIGHT_STEP * PORTAL.steps),
          });
          if (dropX >= PORTAL.steps && this.portalInto(x, y, vx, vy, 1, 0))
            drawAt(
              this.portals().x,
              project(vx + 1, vy + 1, z - dropX + PORTAL.steps),
              archAnchor(1),
            );
          if (dropY >= PORTAL.steps && this.portalInto(x, y, vx, vy, 0, 1))
            drawAt(
              this.portals().y,
              project(vx + 1, vy + 1, z - dropY + PORTAL.steps),
              archAnchor(-1),
            );
        }
        const ramp = this.viewRampAt(vx, vy);
        if (ramp !== null) {
          const corner = project(vx + 1, vy + 1, z);
          this.frames.forEach((frame, k) =>
            drawAt(this.ramp(frame, ramp, k === 0), corner, { x: 0.5, y: 1 }),
          );
          continue;
        }
        for (const frame of this.frames) draw(this.sheet.textures[frame]!, vx, vy, z);
        const zone = this.zoneTexture(x, y);
        if (zone) draw(zone, vx, vy, z);
      }
    }
    for (let i = used; i < this.pool.length; i++) this.pool[i]!.visible = false;
    if (!chunk.texture || chunk.resolution !== resolution) {
      chunk.texture?.destroy(true);
      chunk.texture = RenderTexture.create({
        width: Math.ceil(bounds.width),
        height: Math.ceil(bounds.height),
        resolution,
        antialias: false,
      });
      chunk.resolution = resolution;
    }
    this.renderer.render({ container: scratch, target: chunk.texture, clear: true });
    chunk.sprite.texture = chunk.texture;
    chunk.sprite.position.set(bounds.x, bounds.y);
    chunk.dirty = false;
    this.renders += 1;
  }

  /** Releases the least recently seen off-screen chunk textures beyond the cache budget. */
  private evict(): void {
    const cached = this.chunks.filter((c) => c.texture && c.lastSeen !== this.frame);
    const visibleCached = this.chunks.filter((c) => c.texture && c.lastSeen === this.frame).length;
    let excess = visibleCached + cached.length - MAX_CACHED_CHUNKS;
    if (excess <= 0) return;
    cached.sort((a, b) => a.lastSeen - b.lastSeen);
    for (const chunk of cached) {
      if (excess-- <= 0) break;
      chunk.texture?.destroy(true);
      chunk.texture = null;
      chunk.sprite.texture = Texture.EMPTY;
    }
  }

  destroy(): void {
    for (const chunk of this.chunks) chunk.texture?.destroy(true);
    for (const texture of this.ramps.values()) texture.destroy(true);
    this.cliffTextures?.x.destroy(true);
    this.cliffTextures?.y.destroy(true);
    for (const texture of this.chunkTints.values()) texture.destroy(false);
    this.waterTint?.destroy(true);
    for (const texture of this.foamTextures ?? []) texture.destroy(true);
    this.portalTextures?.x.destroy(true);
    this.portalTextures?.y.destroy(true);
    this.scratch.destroy({ children: true });
    this.container.destroy({ children: true });
  }
}
