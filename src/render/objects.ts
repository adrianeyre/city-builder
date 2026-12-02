/**
 * Object layer (PRD §6.6 layer 3): trees and buildings as sprites with depth keys, never baked into
 * chunk textures. Objects live in a `DepthSortedList` and are inserted at their sorted position,
 * so nothing is re-sorted per frame. Multi-tile buildings are drawn as half-tile-wide slices
 * (see `depth.ts`). Objects outside the view are culled, and the see-through toggle fades objects
 * in front of the cursor.
 */
import { Container, Rectangle, Sprite, Texture, type Renderer, type Spritesheet } from 'pixi.js';
import { isPowerPlantKind } from '../sim/placeables';
import { controlAt, TrafficControl } from '../sim/trafficControl';
import { BuildingKind, NEIGHBOURS, Terrain } from '../sim/world';
import type { TileMirror } from '../worker/mirror';
import { approachTexture } from './approachTexture';
import {
  crossingFrame,
  motorwayFrame,
  railFrame,
  roadFrame,
  roadMask,
  pedCrossingFrame,
  speedCameraFrame,
  speedCameraVanFrame,
  streetLightFrame,
  trafficLightsFrame,
} from './autotile';
import { approachView, deckPiece, deckView } from './bridges';
import { bridgeFrame, buildingFrame, floodWallFrame, powerLineFrame, stationFrame } from './frames';
import {
  compareDepth,
  DepthSortedList,
  footprintKey,
  footprintSlices,
  ObjectLayer,
  type DepthKey,
  type Footprint,
} from './depth';
import { variantFor } from './ground';
import { GRASS_FRAMES, grassFrame, seasonalFrame, TREE_FRAMES } from './seasons';
import {
  crossingKindOf,
  crossingPhase,
  signalPhase,
  streetLightSide,
  viewPhase,
  type CrossingKind,
} from './signals';
import type { Season } from '../sim/tick';
import type { ViewTransform } from './orientation';
import { project, rectsIntersect, TILE_W, type ScreenPoint, type ScreenRect } from './projection';

/** Width of one depth slice in sprite pixels: half a tile, the width of one screen half-column. */
const SLICE_W = TILE_W / 2;
/** Alpha of objects faded by the see-through toggle. */
export const SEE_THROUGH_ALPHA = 0.25;

/** A Building drawn from the mirror, keyed by its Lot origin tile. */
interface LotView {
  /** Kind, size and frame: if any of these change, the Building is redrawn. */
  readonly signature: string;
  readonly drawables: readonly Drawable[];
  readonly tiles: readonly number[];
}

interface Drawable {
  /** All slices of one building share a group, so they fade together. */
  readonly group: number;
  readonly sprite: Sprite;
  readonly key: DepthKey;
  /** Screen bounds, for culling and see-through; a tree's change with the season. */
  bounds: ScreenRect;
}

/**
 * A moving object (a train, a plane, a person), re-keyed as it crosses tiles. Its display object is
 * usually one sprite; a person is a container of tinted layers.
 */
export interface MovingDrawable<T extends Container = Sprite> {
  readonly sprite: T;
  key: DepthKey;
  bounds: ScreenRect;
  readonly group: number;
}

export interface BuildingPlacement {
  readonly footprint: Footprint;
  readonly frame: string;
}

export class ObjectLayerView {
  readonly container = new Container({ label: 'objects' });
  private readonly sorted = new DepthSortedList<Drawable | MovingDrawable<Container>>();
  private readonly trees = new Map<number, Drawable>();
  private readonly lines = new Map<number, { frame: string; drawable: Drawable }>();
  private readonly walls = new Map<number, { frame: string; drawable: Drawable }>();
  /**
   * Street furniture on road tiles, keyed by tile (ADR-0017, ADR-0018): traffic lights' poles,
   * speed cameras, crossings' signals and beacons, and street lights. `key` says what is drawn
   * (the frame changes with the phase for lights and crossings); `phased` how its phase is found.
   */
  private readonly signals = new Map<
    number,
    {
      key: string;
      phased: 'junction' | CrossingKind | null;
      frame: (phase: number) => string;
      phase: number;
      drawable: Drawable;
    }
  >();
  /** Seconds of play the traffic lights are showing (see `setSignalTime`). */
  private signalSeconds = 0;
  private readonly decks = new Map<number, { frame: string; drawable: Drawable }>();
  /** Bridge Approaches, keyed by tile, and their ramp textures, keyed by look. */
  private readonly approaches = new Map<number, { look: string; drawable: Drawable }>();
  private readonly approachTextures = new Map<string, Texture>();
  private readonly lots = new Map<number, LotView>();
  /** Which Lot origin each drawn Building tile belongs to. */
  private readonly tileLot = new Map<number, number>();
  private readonly sliceTextures = new Map<string, Texture>();
  private readonly sheet: Spritesheet;
  private readonly mirror: TileMirror;
  /** Where each city tile is drawn (see `orientation.ts`); depth keys are in view tiles. */
  private readonly view: ViewTransform;
  private readonly renderer: Renderer;
  private nextGroup = 0;
  /** The season trees and Approach grass are drawn for (see `seasons.ts`). */
  private season: Season = 'summer';

  constructor(sheet: Spritesheet, mirror: TileMirror, view: ViewTransform, renderer: Renderer) {
    this.renderer = renderer;
    this.sheet = sheet;
    this.mirror = mirror;
    this.view = view;
    this.container.interactiveChildren = false;
  }

  get count(): number {
    return this.sorted.length;
  }

  /** Draw order, back to front (for tests and debugging). */
  drawOrder(): readonly { key: DepthKey; bounds: ScreenRect }[] {
    return this.sorted.values();
  }

  private insert(drawable: Drawable): void {
    const index = this.sorted.insert(drawable.key, drawable);
    this.container.addChildAt(drawable.sprite, index);
  }

  private remove(drawable: Drawable): void {
    if (this.sorted.removeWithKey(drawable.key, drawable) !== -1)
      this.container.removeChild(drawable.sprite);
    drawable.sprite.destroy();
  }

  /** Adds a moving object at its depth; `move` re-sorts it, `removeMoving` takes it away. */
  addMoving<T extends Container = Sprite>(
    sprite: T,
    key: DepthKey,
    bounds: ScreenRect,
  ): MovingDrawable<T> {
    const moving: MovingDrawable<T> = { sprite, key, bounds, group: this.nextGroup++ };
    this.container.addChildAt(sprite, this.sorted.insert(key, moving));
    return moving;
  }

  /** Updates a moving object's bounds, and its draw position only when its depth key changed. */
  move(moving: MovingDrawable<Container>, key: DepthKey, bounds: ScreenRect): void {
    moving.bounds = bounds;
    if (compareDepth(key, moving.key) === 0) return;
    if (this.sorted.removeWithKey(moving.key, moving) !== -1)
      this.container.removeChild(moving.sprite);
    moving.key = key;
    this.container.addChildAt(moving.sprite, this.sorted.insert(key, moving));
  }

  removeMoving(moving: MovingDrawable<Container>): void {
    if (this.sorted.removeWithKey(moving.key, moving) !== -1)
      this.container.removeChild(moving.sprite);
  }

  /**
   * Creates, keeps or removes tree, power-line and Building sprites for the given tiles so they
   * match the mirror. Power lines next to a changed tile are refreshed too, because their wires
   * depend on their neighbours.
   */
  syncTiles(tileIndices: Iterable<number>): void {
    const width = this.mirror.width;
    const lineTiles = new Set<number>();
    const approachTiles = new Set<number>();
    const origins = new Set<number>();
    for (const index of tileIndices) {
      const x = index % width;
      const y = Math.floor(index / width);
      this.syncTree(index, x, y);
      lineTiles.add(index);
      for (const n of NEIGHBOURS)
        if (this.mirror.inBounds(x + n.x, y + n.y))
          lineTiles.add(this.mirror.index(x + n.x, y + n.y));
      // An Approach depends on the tiles up to three away along its line (the Bridge and its axis).
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++)
          if (Math.abs(dx) + Math.abs(dy) <= 3 && this.mirror.inBounds(x + dx, y + dy))
            approachTiles.add(this.mirror.index(x + dx, y + dy));
      const was = this.tileLot.get(index);
      if (was !== undefined) origins.add(was);
      const now = this.mirror.tiles.lot[index]! - 1;
      if (now >= 0) origins.add(now);
    }
    for (const index of lineTiles) {
      this.syncPowerLine(index);
      this.syncFloodWall(index);
      this.syncSignals(index);
      this.syncDeck(index);
    }
    for (const index of approachTiles) this.syncApproach(index);
    for (const origin of origins) this.syncLot(origin);
  }

  /** Adds, replaces or removes the Bridge deck over a tile, to match the mirror. */
  private syncDeck(index: number): void {
    const width = this.mirror.width;
    const x = index % width;
    const y = Math.floor(index / width);
    const deck = deckView(this.mirror.tiles, x, y);
    let frame: string | null = null;
    if (deck) {
      // Drawn as the piece it is on screen: turned round, a Bridge's start can be in front.
      const reversed = this.view.reverses(deck.axis);
      const piece = reversed ? deckPiece(deck.after, deck.before) : deck.piece;
      frame = bridgeFrame(deck.id, this.view.axis(deck.axis), piece);
    }
    const existing = this.decks.get(index);
    if (existing && existing.frame === frame) return;
    if (existing) {
      this.decks.delete(index);
      this.remove(existing.drawable);
    }
    if (frame) {
      const drawable = this.makeTileObject(x, y, frame, ObjectLayer.Bridge);
      this.decks.set(index, { frame, drawable });
      this.insert(drawable);
    }
  }

  /** Adds, replaces or removes the Approach ramp on a tile beside a Bridge, to match the mirror. */
  private syncApproach(index: number): void {
    const x = index % this.mirror.width;
    const y = Math.floor(index / this.mirror.width);
    const approach = approachView(this.mirror.tiles, x, y);
    let look: string | null = null;
    let frames: string[] = [];
    let dir = 0 as 0 | 1 | 2 | 3;
    if (approach && this.mirror.tiles.flood[index] !== 1) {
      frames = this.approachFrames(x, y);
      dir = this.view.direction(approach.dir);
      look = `${frames.join('+')}#${dir}:${approach.low}:${approach.high}`;
    }
    const existing = this.approaches.get(index);
    if (existing && existing.look === look) return;
    if (existing) {
      this.approaches.delete(index);
      this.remove(existing.drawable);
    }
    if (!look || !approach) return;
    let texture = this.approachTextures.get(look);
    if (!texture) {
      const sources = frames.map((frame) => {
        const source = this.sheet.textures[frame];
        if (!source) throw new Error(`Missing atlas frame ${frame}`);
        return source;
      });
      texture = approachTexture(this.renderer, sources, dir, approach.low, approach.high);
      this.approachTextures.set(look, texture);
    }
    const z = this.mirror.elevationAt(x, y);
    const cell = this.view.cell(x, y);
    const corner = project(cell.x + 1, cell.y + 1, z);
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5, 1);
    sprite.position.set(corner.sx, corner.sy);
    const drawable: Drawable = {
      group: this.nextGroup++,
      sprite,
      key: footprintKey({ x: cell.x, y: cell.y, w: 1, h: 1, z, layer: ObjectLayer.Bridge }),
      bounds: {
        x: corner.sx - texture.width / 2,
        y: corner.sy - texture.height,
        width: texture.width,
        height: texture.height,
      },
    };
    this.approaches.set(index, { look, drawable });
    this.insert(drawable);
  }

  /** The ground frames of a tile, bottom first, as the ground layer draws them (see `ground.ts`). */
  private approachFrames(x: number, y: number): string[] {
    const mirror = this.mirror;
    const mask = (has: (mx: number, my: number) => boolean): number =>
      this.view.mask(roadMask({ roadAt: has }, x, y));
    const road = mirror.roadAt(x, y);
    const frames: string[] = [];
    if (road) frames.push(roadFrame(mask((mx, my) => mirror.roadAt(mx, my))));
    else if (mirror.motorwayAt(x, y))
      frames.push(motorwayFrame(mask((mx, my) => mirror.motorwayAt(mx, my))));
    else frames.push(grassFrame(variantFor(x, y, GRASS_FRAMES.length), this.season));
    if (mirror.railAt(x, y)) {
      const rails = mask((mx, my) => mirror.railAt(mx, my));
      frames.push(road ? crossingFrame(rails) : railFrame(rails));
    }
    return frames;
  }

  private syncTree(index: number, x: number, y: number): void {
    const wantsTree =
      this.mirror.terrainAt(x, y) === Terrain.Trees && this.mirror.buildingAt(x, y) === 0;
    const existing = this.trees.get(index);
    if (wantsTree && !existing) {
      const tree = this.makeTree(x, y);
      this.trees.set(index, tree);
      this.insert(tree);
    } else if (!wantsTree && existing) {
      this.trees.delete(index);
      this.remove(existing);
    }
  }

  private syncPowerLine(index: number): void {
    const width = this.mirror.width;
    const x = index % width;
    const y = Math.floor(index / width);
    const existing = this.lines.get(index);
    let frame: string | null = null;
    if (this.mirror.powerLineAt(x, y)) {
      let mask = 0;
      NEIGHBOURS.forEach((n, bit) => {
        const nx = x + n.x;
        const ny = y + n.y;
        if (this.mirror.powerLineAt(nx, ny) || isPowerPlantKind(this.mirror.buildingAt(nx, ny)))
          mask |= 1 << bit;
      });
      frame = powerLineFrame(this.view.mask(mask));
    }
    if (existing && existing.frame === frame) return;
    if (existing) {
      this.lines.delete(index);
      this.remove(existing.drawable);
    }
    if (frame) {
      const drawable = this.makeTileObject(x, y, frame, ObjectLayer.PowerLine);
      this.lines.set(index, { frame, drawable });
      this.insert(drawable);
    }
  }

  /** The phase the furniture on tile `index` shows now, as drawn in this view. */
  private furniturePhase(index: number, phased: 'junction' | CrossingKind | null): number {
    if (phased === null) return 0;
    if (phased === 'junction')
      return viewPhase(signalPhase(this.signalSeconds, index), this.view.rotation);
    return crossingPhase(this.signalSeconds, index, phased);
  }

  /**
   * Adds, replaces or removes the street furniture on a road tile: traffic lights' poles over a
   * junction (one per arm, lit for its phase), speed cameras, a crossing's signals or beacons, or
   * a street light (ADR-0017, ADR-0018).
   */
  private syncSignals(index: number): void {
    const x = index % this.mirror.width;
    const y = Math.floor(index / this.mirror.width);
    const tiles = this.mirror.tiles;
    const flooded = tiles.flood[index] === 1;
    const control = flooded ? TrafficControl.None : controlAt(tiles, index);
    const roads = roadMask(this.mirror, x, y);
    // Cameras and crossings face the road's axis in the view.
    const axis = this.view.axis(roads === 0b1010 ? 'x' : 'y');
    let key: string | null = null;
    let phased: 'junction' | CrossingKind | null = null;
    let frame: (phase: number) => string = () => '';
    const crossing = crossingKindOf(control);
    if (control === TrafficControl.Lights) {
      const mask = this.view.mask(roads);
      key = `lights${mask}`;
      phased = 'junction';
      frame = (phase) => trafficLightsFrame(mask, phase);
    } else if (
      control === TrafficControl.SpeedCamera ||
      control === TrafficControl.SpeedCameraVan
    ) {
      const camera =
        control === TrafficControl.SpeedCamera ? speedCameraFrame(axis) : speedCameraVanFrame(axis);
      key = camera;
      frame = () => camera;
    } else if (crossing) {
      key = `${crossing}${axis}`;
      phased = crossing;
      frame = (phase) => pedCrossingFrame(crossing, axis, phase);
    } else if (
      !flooded &&
      control === TrafficControl.None &&
      tiles.road[index] === 1 &&
      this.plainRoad(index)
    ) {
      const side = streetLightSide(x, y, roads);
      if (side !== null) {
        const viewSide = 31 - Math.clz32(this.view.mask(1 << side));
        const light = streetLightFrame(viewSide);
        key = light;
        frame = () => light;
      }
    }
    const existing = this.signals.get(index);
    if (existing && existing.key === key) return;
    if (existing) {
      this.signals.delete(index);
      this.remove(existing.drawable);
    }
    if (key === null) return;
    const phase = this.furniturePhase(index, phased);
    const drawable = this.makeTileObject(x, y, frame(phase), ObjectLayer.PowerLine);
    this.signals.set(index, { key, phased, frame, phase, drawable });
    this.insert(drawable);
  }

  /** Whether a road tile is plain road: no rail, Bridge, slip road or Tunnel entrance on it. */
  private plainRoad(index: number): boolean {
    const t = this.mirror.tiles;
    return (
      t.rail[index] === 0 &&
      t.bridge[index] === 0 &&
      t.junction[index] === 0 &&
      t.tunnelPortal[index] === 0 &&
      t.motorway[index] === 0
    );
  }

  /**
   * Moves the traffic lights and crossings on to `seconds` of play: each shows the lamps for its
   * phase then. Only the textures change (the frames of one set are the same size).
   */
  setSignalTime(seconds: number): void {
    this.signalSeconds = seconds;
    for (const [index, signal] of this.signals) {
      if (signal.phased === null) continue;
      const phase = this.furniturePhase(index, signal.phased);
      if (phase === signal.phase) continue;
      const frame = signal.frame(phase);
      const texture = this.sheet.textures[frame];
      if (!texture) throw new Error(`Missing atlas frame ${frame}`);
      signal.drawable.sprite.texture = texture;
      signal.phase = phase;
    }
  }

  /** Adds, replaces or removes a flood wall, auto-tiled to the walls beside it. */
  private syncFloodWall(index: number): void {
    const width = this.mirror.width;
    const x = index % width;
    const y = Math.floor(index / width);
    const tiles = this.mirror.tiles;
    const wall = (wx: number, wy: number): boolean =>
      this.mirror.inBounds(wx, wy) && tiles.floodWall[this.mirror.index(wx, wy)] === 1;
    const existing = this.walls.get(index);
    let frame: string | null = null;
    if (wall(x, y)) {
      let mask = 0;
      NEIGHBOURS.forEach((n, bit) => {
        if (wall(x + n.x, y + n.y)) mask |= 1 << bit;
      });
      frame = floodWallFrame(this.view.mask(mask));
    }
    if (existing && existing.frame === frame) return;
    if (existing) {
      this.walls.delete(index);
      this.remove(existing.drawable);
    }
    if (frame) {
      const drawable = this.makeTileObject(x, y, frame, ObjectLayer.PowerLine);
      this.walls.set(index, { frame, drawable });
      this.insert(drawable);
    }
  }

  /** Adds, replaces or removes the Building whose Lot origin is `origin`, to match the mirror. */
  private syncLot(origin: number): void {
    const tiles = this.mirror.tiles;
    const width = this.mirror.width;
    const x = origin % width;
    const y = Math.floor(origin / width);
    const kind = tiles.building[origin]!;
    const size = tiles.lotSize[origin]!;
    const depth = tiles.lotDepth[origin]!;
    const isOrigin = tiles.lot[origin] === origin + 1 && kind !== BuildingKind.None;
    // A Building's frame is the one for its kind, seen from this view's side.
    const base = !isOrigin
      ? null
      : kind === BuildingKind.Station
        ? stationFrame(this.mirror.railAt(x - 1, y) || this.mirror.railAt(x + 1, y) ? 'x' : 'y')
        : buildingFrame(
            kind,
            size,
            variantFor(x, y, 7),
            tiles.density[origin],
            tiles.level[origin],
          );
    const frame = base ? this.view.frame(base) : null;
    const signature = frame ? `${kind}:${size}x${depth}:${frame}` : null;
    const existing = this.lots.get(origin);
    if (existing?.signature === signature) return;
    if (existing) {
      for (const drawable of existing.drawables) this.remove(drawable);
      for (const tile of existing.tiles)
        if (this.tileLot.get(tile) === origin) this.tileLot.delete(tile);
      this.lots.delete(origin);
    }
    if (!frame || !signature) return;
    const z = this.mirror.elevationAt(x, y);
    const rect = this.view.rect(x, y, size, depth);
    const drawables = this.addBuilding({
      footprint: { ...rect, z, layer: ObjectLayer.Building },
      frame,
    });
    const lotTiles: number[] = [];
    for (let dy = 0; dy < depth; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const tile = origin + dy * width + dx;
        lotTiles.push(tile);
        this.tileLot.set(tile, origin);
      }
    }
    this.lots.set(origin, { signature, drawables, tiles: lotTiles });
  }

  /** Lot origins of every Building drawn from the mirror (for indicators and tests). */
  lotOrigins(): IterableIterator<number> {
    return this.lots.keys();
  }

  private treeFrame(x: number, y: number): string {
    return seasonalFrame(TREE_FRAMES[variantFor(x, y, TREE_FRAMES.length)]!, this.season);
  }

  private makeTree(x: number, y: number): Drawable {
    return this.makeTileObject(x, y, this.treeFrame(x, y), ObjectLayer.Tree);
  }

  /**
   * Redraws every tree, and the grass on Bridge Approaches, for a new season. Trees keep their
   * place in the draw order (a tree's depth does not depend on its frame), so only their textures
   * and bounds change.
   */
  setSeason(season: Season): void {
    if (season === this.season) return;
    this.season = season;
    const width = this.mirror.width;
    for (const [index, tree] of this.trees) {
      const x = index % width;
      const y = Math.floor(index / width);
      const frame = this.treeFrame(x, y);
      const texture = this.sheet.textures[frame];
      if (!texture) throw new Error(`Missing atlas frame ${frame}`);
      tree.sprite.texture = texture;
      tree.bounds = {
        x: tree.sprite.position.x - texture.width / 2,
        y: tree.sprite.position.y - texture.height,
        width: texture.width,
        height: texture.height,
      };
    }
    for (const index of [...this.approaches.keys()]) this.syncApproach(index);
  }

  /**
   * A single-tile object sprite (tree or power line) on city tile (x, y), anchored at the bottom
   * corner of the view tile it is drawn on.
   */
  private makeTileObject(x: number, y: number, frame: string, layer: ObjectLayer): Drawable {
    const z = this.mirror.elevationAt(x, y);
    const texture = this.sheet.textures[frame];
    if (!texture) throw new Error(`Missing atlas frame ${frame}`);
    const sprite = new Sprite(texture);
    const cell = this.view.cell(x, y);
    const corner = project(cell.x + 1, cell.y + 1, z);
    sprite.position.set(corner.sx, corner.sy);
    const footprint: Footprint = { x: cell.x, y: cell.y, w: 1, h: 1, z, layer };
    return {
      group: this.nextGroup++,
      sprite,
      key: footprintKey(footprint),
      bounds: {
        x: corner.sx - texture.width / 2,
        y: corner.sy - texture.height,
        width: texture.width,
        height: texture.height,
      },
    };
  }

  private sliceTexture(frame: string, offset: number): Texture {
    const id = `${frame}#${offset}`;
    let texture = this.sliceTextures.get(id);
    if (!texture) {
      const base = this.sheet.textures[frame];
      if (!base) throw new Error(`Missing atlas frame ${frame}`);
      const slice = new Texture({
        source: base.source,
        frame: new Rectangle(
          base.frame.x + offset * SLICE_W,
          base.frame.y,
          SLICE_W,
          base.frame.height,
        ),
        dynamic: true,
      });
      // Follow the atlas frame when a sharper atlas is swapped into it (see `render/atlas.ts`).
      const follow = (): void => {
        slice.frame.x = base.frame.x + offset * SLICE_W;
        slice.frame.y = base.frame.y;
        slice.source = base.source;
        slice.update();
      };
      base.on('update', follow);
      slice.once('destroy', () => base.off('update', follow));
      texture = slice;
      this.sliceTextures.set(id, texture);
    }
    return texture;
  }

  /**
   * Adds a (possibly multi-tile) building as depth-keyed slices, and returns the slices. The
   * footprint is in view tiles.
   */
  addBuilding({ footprint, frame }: BuildingPlacement): Drawable[] {
    const bottom = project(footprint.x + footprint.w, footprint.y + footprint.h, footprint.z);
    const group = this.nextGroup++;
    const added: Drawable[] = [];
    for (const slice of footprintSlices(footprint)) {
      const texture = this.sliceTexture(frame, slice.offset);
      const sprite = new Sprite(texture);
      sprite.anchor.set(0, 1);
      // Half-column j starts where x - y = j on screen.
      const left = project(slice.column, 0).sx;
      sprite.position.set(left, bottom.sy);
      const drawable: Drawable = {
        group,
        sprite,
        key: slice.key,
        bounds: { x: left, y: bottom.sy - texture.height, width: SLICE_W, height: texture.height },
      };
      this.insert(drawable);
      added.push(drawable);
    }
    return added;
  }

  /**
   * Culls objects outside the view and applies the see-through fade: when enabled, objects in front
   * of the hovered tile whose sprite covers the cursor are faded so the ground behind stays visible.
   */
  update(
    view: ScreenRect,
    cursor: ScreenPoint | null,
    hoveredDepth: number | null,
    seeThrough: boolean,
  ): void {
    const fadeActive = seeThrough && cursor !== null && hoveredDepth !== null;
    const faded = new Set<number>();
    const drawables = this.sorted.values();
    for (const { sprite, bounds, key, group } of drawables) {
      sprite.visible = rectsIntersect(bounds, view);
      if (
        fadeActive &&
        sprite.visible &&
        key.depth > hoveredDepth &&
        cursor.sx >= bounds.x &&
        cursor.sx <= bounds.x + bounds.width &&
        cursor.sy >= bounds.y &&
        cursor.sy <= bounds.y + bounds.height
      ) {
        faded.add(group);
      }
    }
    for (const { sprite, group } of drawables)
      sprite.alpha = faded.has(group) ? SEE_THROUGH_ALPHA : 1;
  }

  destroy(): void {
    for (const texture of this.sliceTextures.values()) texture.destroy(false);
    this.container.destroy({ children: true });
    for (const texture of this.approachTextures.values()) texture.destroy(true);
  }
}
