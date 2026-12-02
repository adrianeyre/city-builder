/**
 * The spotlight: what a notification's "Show me" points at. Every tile of the thing it is about
 * (a whole Building's Lot, or one tile) gets a pulsing outline, and a bouncing arrow hangs over it,
 * so the player can tell which one it is. It fades after `SPOTLIGHT_MS`, or when cleared.
 */
import { Container, Graphics } from 'pixi.js';
import type { TilePos } from '../sim/world';
import { ViewTransform } from './orientation';
import { tileCorners } from './projection';

/** How long the spotlight stays, in milliseconds. */
export const SPOTLIGHT_MS = 8000;
/** The last second fades out. */
const FADE_MS = 1000;
const COLOUR = 0xffd23c;
const EDGE = 0x1a1a1a;
/** Arrow size and bounce in screen pixels, whatever the zoom. */
const ARROW_W = 34;
const ARROW_H = 40;
const BOUNCE = 14;
/** Height of the arrow's tip above the tiles in world pixels: above all but the tallest sprites. */
const ARROW_LIFT = 150;

export class Spotlight {
  readonly container = new Container({ label: 'spotlight' });
  private readonly outline = new Graphics();
  private readonly arrow = new Graphics();
  private view: ViewTransform;
  private tiles: readonly TilePos[] = [];
  private others: readonly TilePos[] = [];
  private elevationAt: (x: number, y: number) => number = () => 0;
  private startedAt = 0;
  /** Where the arrow points: the top of the spotlit tiles on screen. */
  private tip = { sx: 0, sy: 0 };

  constructor(view: ViewTransform) {
    this.view = view;
    this.container.eventMode = 'none';
    this.container.visible = false;
    this.container.addChild(this.outline, this.arrow);
    this.drawArrow();
  }

  /** The tiles spotlit now (with the arrow over them), or none. */
  get shown(): readonly TilePos[] {
    return this.container.visible ? this.tiles : [];
  }

  /** The other tiles outlined now, or none. */
  get outlined(): readonly TilePos[] {
    return this.container.visible ? this.others : [];
  }

  /**
   * Spotlights `tiles` from `now`, with the arrow over them, and outlines `others` more lightly
   * (the rest of what the notification is about).
   */
  show(
    tiles: readonly TilePos[],
    others: readonly TilePos[],
    elevationAt: (x: number, y: number) => number,
    now: number,
  ): void {
    this.tiles = tiles;
    this.others = others;
    this.elevationAt = elevationAt;
    this.startedAt = now;
    this.container.visible = tiles.length > 0;
    this.redraw();
  }

  clear(): void {
    this.tiles = [];
    this.others = [];
    this.container.visible = false;
    this.outline.clear();
  }

  /** Draws in a new view (after the map turns). */
  setView(view: ViewTransform): void {
    this.view = view;
    this.redraw();
  }

  private corners(tile: TilePos) {
    const cell = this.view.cell(tile.x, tile.y);
    return tileCorners(cell.x, cell.y, this.elevationAt(tile.x, tile.y));
  }

  private redraw(): void {
    this.outline.clear();
    if (this.tiles.length === 0) return;
    for (const tile of this.others) {
      this.outline
        .poly(this.corners(tile).flatMap((c) => [c.sx, c.sy]))
        .fill({ color: COLOUR, alpha: 0.15 })
        .stroke({ color: COLOUR, width: 2, alpha: 0.8, alignment: 0.5 });
    }
    // The arrow points at the top of the main tiles, centred across them.
    let top = Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const tile of this.tiles) {
      const corners = this.corners(tile);
      this.outline
        .poly(corners.flatMap((c) => [c.sx, c.sy]))
        .fill({ color: COLOUR, alpha: 0.3 })
        .stroke({ color: COLOUR, width: 4, alpha: 1, alignment: 0.5 });
      for (const c of corners) {
        top = Math.min(top, c.sy);
        minX = Math.min(minX, c.sx);
        maxX = Math.max(maxX, c.sx);
      }
    }
    this.tip = { sx: (minX + maxX) / 2, sy: top };
  }

  private drawArrow(): void {
    this.arrow
      .poly([-ARROW_W / 2, -ARROW_H, ARROW_W / 2, -ARROW_H, 0, 0])
      .fill({ color: COLOUR })
      .stroke({ color: EDGE, width: 3 });
  }

  /**
   * Animates the pulse and bounce (held still under reduced motion) and keeps the arrow the same
   * size on screen at every zoom. Ends the spotlight once its time is up.
   */
  update(now: number, zoom: number, reducedMotion: boolean): void {
    if (!this.container.visible) return;
    const age = now - this.startedAt;
    if (age >= SPOTLIGHT_MS) {
      this.clear();
      return;
    }
    const fade = Math.min(1, (SPOTLIGHT_MS - age) / FADE_MS);
    const phase = reducedMotion ? 0 : Math.sin((age / 1000) * Math.PI * 2);
    this.outline.alpha = fade * (reducedMotion ? 1 : 0.65 + 0.35 * phase);
    const scale = 1 / Math.max(zoom, 0.25);
    this.arrow.scale.set(scale);
    this.arrow.alpha = fade;
    this.arrow.position.set(
      this.tip.sx,
      this.tip.sy - ARROW_LIFT - (reducedMotion ? 0 : BOUNCE * Math.abs(phase)) * scale,
    );
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
