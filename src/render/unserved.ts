/**
 * Unserved Zones: every zoned tile the Power or Water network does not reach is shaded, on the
 * surface and in the underground view, so the player can see at a glance which Zones still need a
 * power line or cable, or a road or pipe from a pump.
 *
 * The `powered` and `watered` Layers are Coverage on an empty tile and service on a Building (see
 * `sim/systems/utilities.ts`), so this covers zoned tiles waiting to grow as well as the growable
 * Buildings already on them. A tile with no power is shaded yellow (the colour of cables and the
 * power badge), one with no water blue (pipes and the water badge), and one with neither red.
 */
import { Container, Graphics } from 'pixi.js';
import { BuildingKind, isGrowable, type World } from '../sim/world';
import type { TileMirror } from '../worker/mirror';
import { ViewTransform } from './orientation';
import { tileCorners } from './projection';

export interface UnservedTile {
  /** Tile index. */
  readonly index: number;
  /** True when the Power network does not reach the tile. */
  readonly power: boolean;
  /** True when the Water network does not reach the tile. */
  readonly water: boolean;
}

export const UNSERVED_COLOURS = {
  power: 0xffd23c,
  water: 0x5ab8ff,
  both: 0xff5a4d,
} as const;

/** Shortest time between redraws while the city changes, in milliseconds. */
const REDRAW_EVERY_MS = 250;

/**
 * Zoned tiles without power, water or both, in tile order. Only empty zoned tiles and growable
 * Buildings count: a Zone under a placed Building (a pump, a school) is not waiting to grow.
 */
export function unservedZones(
  world: Pick<World, 'zone' | 'building' | 'powered' | 'watered'>,
): UnservedTile[] {
  const out: UnservedTile[] = [];
  const { zone, building, powered, watered } = world;
  for (let i = 0; i < zone.length; i++) {
    if (zone[i] === 0) continue;
    const kind = building[i]!;
    if (kind !== BuildingKind.None && !isGrowable(kind)) continue;
    const power = powered[i] === 0;
    const water = watered[i] === 0;
    if (power || water) out.push({ index: i, power, water });
  }
  return out;
}

/** The colour a tile is shaded for what it lacks. */
export function unservedColour(tile: Pick<UnservedTile, 'power' | 'water'>): number {
  if (tile.power && tile.water) return UNSERVED_COLOURS.both;
  return tile.power ? UNSERVED_COLOURS.power : UNSERVED_COLOURS.water;
}

export class UnservedZoneLayer {
  readonly container = new Container({ label: 'unserved-zones' });
  private readonly graphics = new Graphics();
  private readonly mirror: TileMirror;
  private view: ViewTransform;
  private drawnVersion = -1;
  private drawnAt = -Infinity;
  /** A digest of the tiles last drawn, so an unchanged set is not redrawn. */
  private drawnKey = '';
  private tiles: UnservedTile[] = [];

  constructor(mirror: TileMirror, view: ViewTransform) {
    this.mirror = mirror;
    this.view = view;
    this.container.eventMode = 'none';
    this.container.addChild(this.graphics);
  }

  /** Zoned tiles currently shaded (for tests and the smoke test). */
  entries(): readonly UnservedTile[] {
    return this.tiles;
  }

  /** Draws in a new view (after the map turns). */
  setView(view: ViewTransform): void {
    this.view = view;
    this.drawnVersion = -1;
    this.drawnKey = '';
  }

  /**
   * Redraws when the city has changed since it was drawn. In the underground view the surface is
   * faded, so the shading is stronger there.
   */
  update(underground: boolean, now: number): void {
    this.container.alpha = underground ? 1 : 0.75;
    const version = this.mirror.version;
    if (version === this.drawnVersion) return;
    // A first draw is immediate; later changes are batched, since diffs arrive every Tick.
    if (this.drawnVersion !== -1 && now - this.drawnAt < REDRAW_EVERY_MS) return;
    this.drawnVersion = version;
    this.drawnAt = now;
    const tiles = unservedZones(this.mirror.tiles);
    const key = tiles.map((t) => `${t.index}${t.power ? 'p' : ''}${t.water ? 'w' : ''}`).join(',');
    if (key === this.drawnKey) return;
    this.drawnKey = key;
    this.tiles = tiles;
    this.draw();
  }

  private draw(): void {
    const g = this.graphics;
    g.clear();
    const world = this.mirror.tiles;
    const width = world.width;
    for (const tile of this.tiles) {
      const x = tile.index % width;
      const y = (tile.index - x) / width;
      const cell = this.view.cell(x, y);
      const corners = tileCorners(cell.x, cell.y, world.elevation[tile.index]!);
      const colour = unservedColour(tile);
      g.poly(corners.flatMap((c) => [c.sx, c.sy]))
        .fill({ color: colour, alpha: 0.3 })
        .stroke({ color: colour, width: 1.5, alpha: 0.85, alignment: 0.5 });
    }
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
