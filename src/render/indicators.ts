/**
 * Utility indicators (PRD §5.5): a badge floats over every Building that is unpowered (a yellow
 * lightning bolt) or unwatered (a blue drop). Drawn above the objects, one badge group per Lot.
 */
import { Container, Graphics, type Spritesheet } from 'pixi.js';
import { isGrowable } from '../sim/world';
import type { TileMirror } from '../worker/mirror';
import { buildingFrame } from './frames';
import { variantFor } from './ground';
import type { ViewTransform } from './orientation';
import { project } from './projection';

export interface IndicatorNeeds {
  readonly power: boolean;
  readonly water: boolean;
}

/** Which badges a Lot origin needs. Only Buildings that use utilities get badges. */
export function indicatorNeeds(mirror: TileMirror, origin: number): IndicatorNeeds | null {
  const tiles = mirror.tiles;
  if (tiles.lot[origin] !== origin + 1) return null;
  if (!isGrowable(tiles.building[origin]!)) return null;
  const power = tiles.powered[origin] === 0;
  const water = tiles.watered[origin] === 0;
  return power || water ? { power, water } : null;
}

const BADGE_R = 11;

function drawPowerBadge(g: Graphics, cx: number, cy: number): void {
  g.circle(cx, cy, BADGE_R).fill({ color: 0x1d2329, alpha: 0.85 });
  g.circle(cx, cy, BADGE_R).stroke({ color: 0xffd23c, width: 2 });
  g.poly([
    cx + 2,
    cy - 8,
    cx - 5,
    cy + 1,
    cx - 0.5,
    cy + 1,
    cx - 2,
    cy + 8,
    cx + 5,
    cy - 1,
    cx + 0.5,
    cy - 1,
  ]).fill(0xffd23c);
}

function drawWaterBadge(g: Graphics, cx: number, cy: number): void {
  g.circle(cx, cy, BADGE_R).fill({ color: 0x1d2329, alpha: 0.85 });
  g.circle(cx, cy, BADGE_R).stroke({ color: 0x5ab8ff, width: 2 });
  g.moveTo(cx, cy - 8)
    .bezierCurveTo(cx + 2, cy - 4, cx + 6, cy, cx + 6, cy + 2.5)
    .arc(cx, cy + 2.5, 6, 0, Math.PI)
    .bezierCurveTo(cx - 6, cy, cx - 2, cy - 4, cx, cy - 8)
    .fill(0x5ab8ff);
}

export class IndicatorLayer {
  readonly container = new Container({ label: 'indicators' });
  private readonly badges = new Map<
    number,
    { readonly key: string; readonly graphics: Graphics }
  >();
  private readonly sheet: Spritesheet;
  private readonly mirror: TileMirror;
  private readonly view: ViewTransform;
  private badgeScale = 1;

  constructor(sheet: Spritesheet, mirror: TileMirror, view: ViewTransform) {
    this.sheet = sheet;
    this.mirror = mirror;
    this.view = view;
    this.container.eventMode = 'none';
  }

  /** Number of Lots currently showing a badge (for tests and the smoke test). */
  get count(): number {
    return this.badges.size;
  }

  /** Lot origins showing badges, with the badges they show. */
  entries(): { origin: number; power: boolean; water: boolean }[] {
    return [...this.badges.entries()].map(([origin, { key }]) => ({
      origin,
      power: key.includes('p'),
      water: key.includes('w'),
    }));
  }

  /** Refreshes the badges of every Lot that touches one of these tiles. */
  syncTiles(tileIndices: Iterable<number>): void {
    const origins = new Set<number>();
    const lot = this.mirror.tiles.lot;
    for (const index of tileIndices) {
      if (lot[index]! > 0) origins.add(lot[index]! - 1);
      if (this.badges.has(index)) origins.add(index);
    }
    for (const origin of origins) this.syncLot(origin);
  }

  private syncLot(origin: number): void {
    const needs = indicatorNeeds(this.mirror, origin);
    const key = needs ? `${needs.power ? 'p' : ''}${needs.water ? 'w' : ''}` : '';
    const existing = this.badges.get(origin);
    if ((existing?.key ?? '') === key) return;
    if (existing) {
      existing.graphics.destroy();
      this.badges.delete(origin);
    }
    if (!needs) return;
    const tiles = this.mirror.tiles;
    const width = this.mirror.width;
    const x = origin % width;
    const y = Math.floor(origin / width);
    const size = tiles.lotSize[origin]!;
    const depth = tiles.lotDepth[origin]!;
    const z = this.mirror.elevationAt(x, y);
    const base = buildingFrame(tiles.building[origin]!, size, variantFor(x, y, 7));
    const frame = base ? this.view.frame(base) : null;
    const height = frame ? (this.sheet.textures[frame]?.height ?? 64) : 64;
    // Over the Lot as it is drawn in this view.
    const r = this.view.rect(x, y, size, depth);
    const bottom = project(r.x + r.w, r.y + r.h, z);
    const centre = project(r.x + r.w / 2, r.y + r.h / 2, z);
    const g = new Graphics();
    const badges = [
      needs.power ? drawPowerBadge : null,
      needs.water ? drawWaterBadge : null,
    ].filter((draw) => draw !== null);
    // Drawn around (0, 0) with the bottom of the badges at the origin, so the badges can keep a
    // constant size on screen at every zoom level.
    badges.forEach((draw, i) =>
      draw(g, (i - (badges.length - 1) / 2) * (BADGE_R * 2 + 4), -BADGE_R - 2),
    );
    g.position.set(centre.sx, bottom.sy - height);
    g.scale.set(this.badgeScale);
    this.container.addChild(g);
    this.badges.set(origin, { key, graphics: g });
  }

  /**
   * Keeps badges the same size on screen at every zoom, and pulses them gently so they catch the
   * eye (unless the player prefers reduced motion). `timeMs` is any monotonic clock.
   */
  update(timeMs: number, zoom: number, reducedMotion = false): void {
    const scale = 1 / Math.max(zoom, 0.01);
    if (scale !== this.badgeScale) {
      this.badgeScale = scale;
      for (const { graphics } of this.badges.values()) graphics.scale.set(scale);
    }
    this.container.alpha = reducedMotion ? 1 : 0.75 + 0.25 * Math.sin(timeMs / 300);
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
