/**
 * Overlay layer (PRD §6.6 layer 5): the hover highlight and tool previews, drawn as diamonds on
 * top of the world.
 */
import { Container, Graphics } from 'pixi.js';
import type { TilePos } from '../sim/world';
import type { ReachTile } from './coverage';
import { ViewTransform } from './orientation';
import { tileCorners } from './projection';

export interface PreviewTile extends TilePos {
  /** False when the tool cannot act here (for example a Span too long for the Bridge type). */
  readonly valid: boolean;
  /** True on a tile that a network tool would bridge (drawn with a raised outline). */
  readonly bridge?: boolean;
}

export type PreviewKind =
  | 'road'
  | 'powerLine'
  | 'bulldoze'
  | 'residential'
  | 'commercial'
  | 'industrial'
  | 'powerPlant'
  | 'waterPump'
  | 'service'
  | 'leisure'
  | 'rail'
  | 'motorway'
  | 'junction'
  | 'station'
  | 'airport'
  | 'park'
  | 'busStop'
  | 'floodWall'
  | 'waterPipe'
  | 'powerCable'
  | 'raiseLand'
  | 'lowerLand'
  | 'rockFace'
  | 'tunnelEntrance'
  | 'trafficLights'
  | 'roundabout'
  | 'speedCamera'
  | 'speedCameraVan'
  | 'zebraCrossing'
  | 'pelicanCrossing'
  | 'puffinCrossing'
  | 'toucanCrossing'
  | 'pegasusCrossing'
  | 'centralReservation'
  | 'roadTunnel'
  | 'railTunnel';

const COLOURS = {
  hover: 0xffffff,
  road: 0x7fd0ff,
  powerLine: 0xffd23c,
  bulldoze: 0xff9a3c,
  residential: 0x57c26a,
  commercial: 0x4f9be8,
  industrial: 0xe8b04a,
  powerPlant: 0xffd23c,
  waterPump: 0x5ab8ff,
  service: 0x8fe3ff,
  leisure: 0xd59bff,
  rail: 0xc9a27a,
  motorway: 0x9fb6ff,
  junction: 0x9fb6ff,
  station: 0xff8f6b,
  airport: 0xb8e986,
  park: 0x7ee08a,
  busStop: 0xffc76b,
  floodWall: 0xc7ccd1,
  waterPipe: 0x5ab8ff,
  powerCable: 0xffd23c,
  raiseLand: 0xa8e06b,
  lowerLand: 0xc9935a,
  rockFace: 0xb08a64,
  tunnelEntrance: 0xe0c38c,
  trafficLights: 0x7fd0ff,
  roundabout: 0x7fd0ff,
  speedCamera: 0xffd23c,
  speedCameraVan: 0xffd23c,
  zebraCrossing: 0xffffff,
  pelicanCrossing: 0xffffff,
  puffinCrossing: 0xffffff,
  toucanCrossing: 0xffffff,
  pegasusCrossing: 0xffffff,
  centralReservation: 0xffffff,
  roadTunnel: 0xc8ccd4,
  railTunnel: 0xc9a27a,
  bridge: 0xfff3a0,
  invalid: 0xff4d4d,
  reach: 0x3fd7c5,
  reachPreview: 0xffffff,
} as const satisfies Record<
  PreviewKind | 'hover' | 'invalid' | 'reach' | 'reachPreview' | 'bridge',
  number
>;

/** How far above the tile a bridged preview tile's deck outline is drawn (screen pixels). */
const BRIDGE_LIFT = 30;

export class OverlayLayer {
  readonly container = new Container({ label: 'overlay' });
  private readonly reach = new Graphics();
  private readonly reachPreview = new Graphics();
  private readonly preview = new Graphics();
  private readonly hover = new Graphics();
  private reachKey: string | null = null;
  private reachPreviewKey: string | null = null;
  /** Tiles are given in city coordinates and drawn where this view puts them. */
  private view = new ViewTransform(0, 1, 1);

  constructor() {
    this.container.eventMode = 'none';
    this.container.addChild(this.reach, this.reachPreview, this.preview, this.hover);
  }

  /**
   * Shades the reach of existing Service buildings or Leisure venues, more strongly where their
   * Coverage is stronger. Only redrawn when `key` changes; `tiles` is only called then.
   */
  setReach(
    key: string | null,
    tiles: () => readonly ReachTile[],
    elevationAt: (x: number, y: number) => number,
  ): void {
    if (key === this.reachKey) return;
    this.reachKey = key;
    this.reach.clear();
    if (key === null) return;
    for (const tile of tiles()) {
      this.diamond(this.reach, tile, elevationAt(tile.x, tile.y)).fill({
        color: COLOURS.reach,
        alpha: 0.06 + (0.24 * tile.strength) / 100,
      });
    }
  }

  /** Outlines the reach a building placed under the cursor would have. */
  setReachPreview(
    key: string | null,
    tiles: () => readonly ReachTile[],
    elevationAt: (x: number, y: number) => number,
  ): void {
    if (key === this.reachPreviewKey) return;
    this.reachPreviewKey = key;
    this.reachPreview.clear();
    if (key === null) return;
    for (const tile of tiles()) {
      this.diamond(this.reachPreview, tile, elevationAt(tile.x, tile.y)).fill({
        color: COLOURS.reachPreview,
        alpha: 0.1,
      });
    }
  }

  /** Draws in a new view: the shading of reach is redrawn on its next update. */
  setView(view: ViewTransform): void {
    this.view = view;
    this.reachKey = null;
    this.reachPreviewKey = null;
    this.reach.clear();
    this.reachPreview.clear();
    this.preview.clear();
    this.hover.clear();
  }

  private corners(tile: TilePos, z: number) {
    const cell = this.view.cell(tile.x, tile.y);
    return tileCorners(cell.x, cell.y, z);
  }

  private diamond(g: Graphics, tile: TilePos, z: number): Graphics {
    const corners = this.corners(tile, z);
    return g.poly(corners.flatMap((c) => [c.sx, c.sy]));
  }

  setHover(tile: TilePos | null, z: number): void {
    this.hover.clear();
    if (!tile) return;
    this.diamond(this.hover, tile, z)
      .fill({ color: COLOURS.hover, alpha: 0.18 })
      .stroke({ color: COLOURS.hover, width: 2, alpha: 0.9, alignment: 0.5 });
  }

  setPreview(
    kind: PreviewKind | null,
    tiles: readonly PreviewTile[],
    elevationAt: (x: number, y: number) => number,
  ): void {
    this.preview.clear();
    if (!kind) return;
    for (const tile of tiles) {
      const colour = tile.valid ? COLOURS[kind] : COLOURS.invalid;
      this.diamond(this.preview, tile, elevationAt(tile.x, tile.y))
        .fill({ color: colour, alpha: 0.35 })
        .stroke({ color: colour, width: 1.5, alpha: 0.8 });
      // A bridged tile also shows its deck, raised above what it crosses.
      if (tile.bridge && tile.valid) {
        const corners = this.corners(tile, elevationAt(tile.x, tile.y));
        this.preview
          .poly(corners.flatMap((c) => [c.sx, c.sy - BRIDGE_LIFT]))
          .stroke({ color: COLOURS.bridge, width: 2, alpha: 0.95 });
      }
    }
  }
}
