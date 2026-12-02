/**
 * The world scene: ground chunks, objects and overlays under one camera transform. It reads tile
 * data only from the `TileMirror`, which is fed by worker diffs.
 */
import { Container, type Renderer, type Spritesheet } from 'pixi.js';
import type { TilePos } from '../sim/world';
import type { TileMirror } from '../worker/mirror';
import { Camera } from './camera';
import { EffectsLayer } from './effects';
import { WaterShimmer } from './waterShimmer';
import type { DisasterInfo } from '../worker/protocol';
import { GroundLayer } from './ground';
import { HeatmapLayer } from './heatmapLayer';
import { IndicatorLayer } from './indicators';
import { ObjectLayerView, type BuildingPlacement } from './objects';
import { ViewTransform, turned, type Rotation } from './orientation';
import { OverlayLayer } from './overlay';
import { PeopleLayer } from './people';
import { UndergroundLayer } from './underground';
import { UnservedZoneLayer } from './unserved';
import { Spotlight } from './spotlight';
import { VehicleLayer } from './vehicles';
import type { Season } from '../sim/tick';
import {
  project,
  tileBlockBounds,
  unproject,
  unprojectAt,
  type ScreenPoint,
  type ScreenRect,
} from './projection';

/** Extra world pixels around the view in which objects stay unculled (tall sprites, smooth pans). */
const CULL_MARGIN = 256;

/** The layers that draw the city's tiles, rebuilt whenever the view turns. */
interface TileLayers {
  readonly ground: GroundLayer;
  readonly objects: ObjectLayerView;
  readonly indicators: IndicatorLayer;
  readonly vehicles: VehicleLayer;
  readonly people: PeopleLayer;
  readonly heatmap: HeatmapLayer;
  readonly effects: EffectsLayer;
}

export class WorldView {
  readonly root = new Container({ label: 'world' });
  readonly camera = new Camera();
  private layers: TileLayers;
  private readonly shimmer = new WaterShimmer();
  readonly overlay = new OverlayLayer();
  /** Water pipes and power cables, shown in the underground view (ADR-0011). */
  readonly underground: UndergroundLayer;
  /** Zoned tiles with no power or water, shaded on the surface and underground. */
  readonly unserved: UnservedZoneLayer;
  /** What a notification's "Show me" points at. */
  readonly spotlight: Spotlight;
  private readonly renderer: Renderer;
  private readonly sheet: Spritesheet;
  private readonly mirror: TileMirror;
  /** How the map is turned (see `orientation.ts`). */
  private viewTransform: ViewTransform;
  /** Buildings added directly (the debug depth scene), redrawn when the view turns. */
  private readonly extraBuildings: BuildingPlacement[] = [];
  private disasters: readonly DisasterInfo[] = [];
  /** The season the ground and trees are drawn for. */
  private season: Season = 'summer';
  private maxElevation: number;
  private readonly systemReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** The player's reduced-motion setting: true or false, or null to follow the system. */
  private reducedMotionSetting: boolean | null = null;

  constructor(renderer: Renderer, sheet: Spritesheet, mirror: TileMirror, rotation: Rotation = 0) {
    this.renderer = renderer;
    this.sheet = sheet;
    this.mirror = mirror;
    this.maxElevation = mirror.maxElevation();
    this.viewTransform = new ViewTransform(rotation, mirror.width, mirror.height);
    this.underground = new UndergroundLayer(mirror, this.viewTransform);
    this.unserved = new UnservedZoneLayer(mirror, this.viewTransform);
    this.spotlight = new Spotlight(this.viewTransform);
    this.layers = this.buildLayers();
    this.root.addChild(
      this.underground.container,
      this.overlay.container,
      this.spotlight.container,
    );
    this.camera.centerOn(this.worldPoint(mirror.width / 2, mirror.height / 2));
  }

  get ground(): GroundLayer {
    return this.layers.ground;
  }

  get objects(): ObjectLayerView {
    return this.layers.objects;
  }

  get indicators(): IndicatorLayer {
    return this.layers.indicators;
  }

  get vehicles(): VehicleLayer {
    return this.layers.vehicles;
  }

  /** People walking the pavements. */
  get people(): PeopleLayer {
    return this.layers.people;
  }

  get heatmap(): HeatmapLayer {
    return this.layers.heatmap;
  }

  get effects(): EffectsLayer {
    return this.layers.effects;
  }

  /** Quarter turns the map is turned clockwise on screen. */
  get rotation(): Rotation {
    return this.viewTransform.rotation;
  }

  get view(): ViewTransform {
    return this.viewTransform;
  }

  /** Builds every tile layer for the current view, under the overlay, and syncs it to the mirror. */
  private buildLayers(): TileLayers {
    const { renderer, sheet, mirror } = this;
    const view = this.viewTransform;
    const objects = new ObjectLayerView(sheet, mirror, view, renderer);
    const layers: TileLayers = {
      ground: new GroundLayer(renderer, sheet, mirror, view),
      objects,
      indicators: new IndicatorLayer(sheet, mirror, view),
      vehicles: new VehicleLayer(sheet, mirror, objects, view),
      people: new PeopleLayer(sheet, mirror, objects, view),
      heatmap: new HeatmapLayer(mirror, view),
      effects: new EffectsLayer(sheet, mirror, view),
    };
    // Set before the first sync, so trees are made in the season's frames from the start.
    layers.ground.setSeason(this.season);
    layers.objects.setSeason(this.season);
    this.root.addChildAt(layers.ground.container, 0);
    this.root.addChildAt(layers.objects.container, 1);
    this.root.addChildAt(layers.effects.container, 2);
    this.root.addChildAt(layers.vehicles.sky, 3);
    this.root.addChildAt(layers.heatmap.container, 4);
    this.root.addChildAt(layers.indicators.container, 5);
    // Under the utility badges, over the Buildings, and under the pipes and cables.
    this.root.addChildAt(this.unserved.container, 5);
    this.overlay.setView(view);
    this.underground.setView(view);
    this.unserved.setView(view);
    this.spotlight.setView(view);
    this.camera.setBounds(tileBlockBounds(0, 0, view.width, view.height));
    const all = allIndices(mirror.width * mirror.height);
    layers.objects.syncTiles(all);
    layers.indicators.syncTiles(all);
    for (const building of this.extraBuildings) layers.objects.addBuilding(building);
    layers.vehicles.setDisasters(this.disasters);
    return layers;
  }

  /** Draws the grass and trees for a season (see `seasons.ts`). */
  setSeason(season: Season): void {
    if (season === this.season) return;
    this.season = season;
    this.layers.ground.setSeason(season);
    this.layers.objects.setSeason(season);
  }

  /**
   * Turns the map by `turns` quarter turns (positive is clockwise on screen) round the point at the
   * centre of the screen, which stays where it is. Every tile layer is rebuilt for the new view;
   * the heatmap shown and the zoom carry over.
   */
  rotate(turns: number): void {
    this.setRotation(turned(this.rotation, turns));
  }

  setRotation(rotation: Rotation): void {
    if (rotation === this.rotation) return;
    const centre = this.logicalAtScreenCentre();
    const heatmap = this.layers.heatmap.heatmap;
    this.destroyLayers();
    this.viewTransform = new ViewTransform(rotation, this.mirror.width, this.mirror.height);
    this.layers = this.buildLayers();
    this.layers.heatmap.setHeatmap(heatmap);
    this.camera.centerOn(this.worldPoint(centre.x, centre.y));
  }

  /** The city point (fractional tiles, on the ground) at the centre of the screen. */
  private logicalAtScreenCentre(): { x: number; y: number } {
    const { width, height } = this.camera.viewport;
    const world = this.camera.screenToWorld(width / 2, height / 2);
    const tile = this.pick(width / 2, height / 2);
    const z = tile ? this.mirror.elevationAt(tile.x, tile.y) : 0;
    const p = unprojectAt(world.sx, world.sy, z);
    return this.viewTransform.logicalPoint(p.x, p.y);
  }

  /** World-screen point of a city point (fractional tiles) at elevation z, in the current view. */
  worldPoint(x: number, y: number, z = 0): ScreenPoint {
    const p = this.viewTransform.point(x, y);
    return project(p.x, p.y, z);
  }

  private destroyLayers(): void {
    const l = this.layers;
    l.people.destroy();
    l.vehicles.destroy();
    l.effects.destroy();
    l.objects.destroy();
    l.indicators.destroy();
    l.ground.destroy();
    l.heatmap.container.destroy({ children: true });
  }

  /** Applies the effect of a diff that touched these tiles. */
  tilesChanged(indices: ArrayLike<number>): void {
    const list = Array.from(indices);
    this.ground.markTilesDirty(list);
    this.heatmap.markTilesDirty(list);
    this.objects.syncTiles(list);
    this.indicators.syncTiles(list);
    this.maxElevation = this.mirror.maxElevation();
  }

  /** True when motion should be reduced: the player's setting, or else the system preference. */
  get reducedMotion(): boolean {
    return this.reducedMotionSetting ?? this.systemReducedMotion.matches;
  }

  setReducedMotion(setting: boolean | null): void {
    this.reducedMotionSetting = setting;
  }

  /** The disasters under way, for what the renderer draws of them (the chaos monster). */
  setDisasters(disasters: readonly DisasterInfo[]): void {
    this.disasters = disasters;
    this.vehicles.setDisasters(disasters);
  }

  /** Adds Buildings with footprints in view tiles (the debug depth scene). */
  addBuildings(buildings: readonly BuildingPlacement[]): void {
    for (const building of buildings) {
      this.extraBuildings.push(building);
      this.objects.addBuilding(building);
    }
  }

  /** City tile under a viewport pixel, accounting for elevation, or null if off the map. */
  pick(px: number, py: number): TilePos | null {
    const world = this.camera.screenToWorld(px, py);
    const view = this.viewTransform;
    const cell = unproject(world.sx, world.sy, {
      width: view.width,
      height: view.height,
      maxElevation: this.maxElevation,
      elevationAt: (vx, vy) => {
        const { x, y } = view.logicalCell(vx, vy);
        return this.mirror.elevationAt(x, y);
      },
    });
    return cell ? view.logicalCell(cell.x, cell.y) : null;
  }

  /** World-screen point at the centre of city tile (x, y). */
  private tileCentre(x: number, y: number): ScreenPoint {
    return this.worldPoint(x + 0.5, y + 0.5, this.mirror.elevationAt(x, y));
  }

  /** Centres the camera on a tile (the notifications' "Show me"). */
  showTile(x: number, y: number): void {
    this.camera.centerOn(this.tileCentre(x, y));
  }

  /**
   * "Show me": centres the camera on the tile and spotlights what is there (every tile of a
   * Building's Lot, or the tile alone) with an arrow over it, so the player can tell which one the
   * notification means. `others` are outlined too: the rest of the Buildings it is about.
   */
  showMe(x: number, y: number, others: readonly TilePos[] = []): void {
    this.showTile(x, y);
    this.spotlight.show(
      this.mirror.thingAt(x, y),
      others,
      (tx, ty) => this.mirror.elevationAt(tx, ty),
      performance.now(),
    );
  }

  /** Viewport pixel at the centre of a tile (used by the e2e smoke test). */
  tileToViewport(x: number, y: number): { px: number; py: number } {
    return this.camera.worldToScreen(this.tileCentre(x, y));
  }

  /** Draws one frame: applies the camera, culls and re-renders dirty visible chunks. */
  render(
    cursor: ScreenPoint | null,
    hovered: TilePos | null,
    seeThrough: boolean,
    underground = false,
  ): void {
    const { camera } = this;
    const { width, height } = camera.viewport;
    this.root.scale.set(camera.zoom);
    this.root.position.set(width / 2 - camera.x * camera.zoom, height / 2 - camera.y * camera.zoom);
    const view = camera.visibleRect();
    this.ground.update(view, camera.zoom);
    this.heatmap.update(view);
    const padded: ScreenRect = {
      x: view.x - CULL_MARGIN,
      y: view.y - CULL_MARGIN,
      width: view.width + CULL_MARGIN * 2,
      height: view.height + CULL_MARGIN * 2,
    };
    const now = performance.now();
    const reduced = this.reducedMotion;
    // The water shimmer shader runs over the ground on screen, and stops under reduced motion.
    if (reduced) {
      if (this.ground.container.filters) this.ground.container.filters = null;
    } else {
      // Its area is the ground's bounds: only the chunks in view are visible, so it stays close
      // to the screen.
      this.shimmer.update(now);
      if (!this.ground.container.filters) this.ground.container.filters = [this.shimmer.filter];
    }
    this.vehicles.update(now, reduced);
    // Traffic lights change on a clock of their own, paused or not (ADR-0017).
    this.objects.setSignalTime(now / 1000);
    this.people.update(now, reduced, camera.zoom);
    // See-through fades what stands in front of the hovered tile on screen, so in view tiles.
    const hoveredCell = hovered ? this.viewTransform.cell(hovered.x, hovered.y) : null;
    this.objects.update(
      padded,
      cursor,
      hoveredCell ? hoveredCell.x + hoveredCell.y : null,
      seeThrough,
    );
    this.effects.update(now, view, reduced);
    this.indicators.update(now, camera.zoom, reduced);
    // The underground view fades the surface so pipes and cables stand out (ADR-0011).
    this.ground.container.alpha = underground ? 0.45 : 1;
    this.objects.container.alpha = underground ? 0.15 : 1;
    this.effects.container.visible = !underground;
    this.vehicles.sky.visible = !underground;
    this.indicators.container.visible = !underground;
    this.unserved.update(underground, now);
    this.underground.update(underground, now);
    this.spotlight.update(now, camera.zoom, reduced);
  }

  destroy(): void {
    this.ground.destroy();
    this.people.destroy();
    this.vehicles.destroy();
    this.effects.destroy();
    this.shimmer.destroy();
    this.objects.destroy();
    this.indicators.destroy();
    this.underground.destroy();
    this.unserved.destroy();
    this.spotlight.destroy();
    // The heatmap's chunks are children of the root, destroyed with it.
    this.root.destroy({ children: true });
  }
}

function allIndices(count: number): number[] {
  const out = new Array<number>(count);
  for (let i = 0; i < count; i++) out[i] = i;
  return out;
}
