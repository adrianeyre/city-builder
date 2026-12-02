/**
 * The underground view (ADR-0011): water pipes and power cables drawn over the faded surface, with
 * the pumps and plants that feed them outlined so the player can see what to connect. Road and
 * rail tunnels (ADR-0013) show here too, with each Tunnel entrance marked and joined to the tunnel
 * tile it leads into.
 *
 * A pipe or cable is drawn bright where its tile is served (`watered` or `powered`) and dim where
 * it is not, so a dry or dead stretch shows at a glance. A tunnel is bright where an entrance
 * leads into it, and dim where it is cut off.
 */
import { Container, Graphics } from 'pixi.js';
import { isPowerPlantKind, isWaterPumpKind } from '../sim/placeables';
import { portalTarget } from '../sim/tunnels';
import { NEIGHBOURS, type World } from '../sim/world';
import type { TileMirror } from '../worker/mirror';
import { ViewTransform } from './orientation';
import { tileCenter, tileCorners } from './projection';

const COLOURS = {
  pipe: 0x4fb3ff,
  pipeDry: 0x52667a,
  cable: 0xffd23c,
  cableDead: 0x7a6a3a,
  pump: 0x4fb3ff,
  plant: 0xffd23c,
  roadTunnel: 0xd8dce4,
  roadTunnelCut: 0x6a6e76,
  railTunnel: 0xe0a066,
  railTunnelCut: 0x7a5a3e,
  portal: 0xfff3c4,
} as const;

/** Screen-pixel offset of cables from pipes, so both show on a shared tile. */
const CABLE_OFFSET = 10;
/** Screen-pixel offsets of road and rail tunnels, so all four networks show on a shared tile. */
const ROAD_TUNNEL_OFFSET = 20;
const RAIL_TUNNEL_OFFSET = 30;
/** Shortest time between redraws while the city changes, in milliseconds. */
const REDRAW_EVERY_MS = 250;

export class UndergroundLayer {
  readonly container = new Container({ label: 'underground' });
  private readonly graphics = new Graphics();
  private readonly mirror: TileMirror;
  private view: ViewTransform;
  private drawnVersion = -1;
  private drawnAt = -Infinity;

  constructor(mirror: TileMirror, view: ViewTransform) {
    this.mirror = mirror;
    this.view = view;
    this.container.eventMode = 'none';
    this.container.visible = false;
    this.container.addChild(this.graphics);
  }

  /** Draws in a new view (after the map turns). */
  setView(view: ViewTransform): void {
    this.view = view;
    this.drawnVersion = -1;
  }

  /** Shows or hides the layer, redrawing it when the city has changed since it was drawn. */
  update(shown: boolean, now: number): void {
    this.container.visible = shown;
    if (!shown) return;
    const version = this.mirror.version;
    if (version === this.drawnVersion) return;
    // A first draw is immediate; later changes are batched, since diffs arrive every Tick.
    if (this.drawnVersion !== -1 && now - this.drawnAt < REDRAW_EVERY_MS) return;
    this.drawnVersion = version;
    this.drawnAt = now;
    this.draw();
  }

  private draw(): void {
    const g = this.graphics;
    g.clear();
    const world = this.mirror.tiles;
    const { width, height } = world;
    const roadLinked = linkedTunnels(world, world.roadTunnel, world.road);
    const railLinked = linkedTunnels(world, world.railTunnel, world.rail);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const kind = world.building[i];
        if ((isWaterPumpKind(kind!) || isPowerPlantKind(kind!)) && world.lot[i] === i + 1)
          this.outlineLot(world, i, isWaterPumpKind(kind!) ? COLOURS.pump : COLOURS.plant);
        if (world.waterPipe[i] === 1)
          this.network(
            world,
            world.waterPipe,
            x,
            y,
            0,
            world.watered[i] === 1 ? COLOURS.pipe : COLOURS.pipeDry,
          );
        if (world.powerCable[i] === 1)
          this.network(
            world,
            world.powerCable,
            x,
            y,
            CABLE_OFFSET,
            world.powered[i] === 1 ? COLOURS.cable : COLOURS.cableDead,
          );
        if (world.roadTunnel[i] === 1)
          this.network(
            world,
            world.roadTunnel,
            x,
            y,
            ROAD_TUNNEL_OFFSET,
            roadLinked[i] === 1 ? COLOURS.roadTunnel : COLOURS.roadTunnelCut,
          );
        if (world.railTunnel[i] === 1)
          this.network(
            world,
            world.railTunnel,
            x,
            y,
            RAIL_TUNNEL_OFFSET,
            railLinked[i] === 1 ? COLOURS.railTunnel : COLOURS.railTunnelCut,
          );
        if (world.tunnelPortal[i] !== 0) this.portal(world, x, y);
      }
    }
  }

  /**
   * A Tunnel entrance: its tile outlined, and a link to the tile it leads into at the level of
   * each tunnel network it can join (road, rail or both).
   */
  private portal(world: World, x: number, y: number): void {
    const i = y * world.width + x;
    const target = portalTarget(world, i);
    const cell = this.view.cell(x, y);
    this.graphics
      .poly(tileCorners(cell.x, cell.y, world.elevation[i]!).flatMap((c) => [c.sx, c.sy]))
      .fill({ color: COLOURS.portal, alpha: 0.3 })
      .stroke({ color: COLOURS.portal, width: 3, alpha: 1 });
    if (target < 0) return;
    const tx = target % world.width;
    const ty = (target - tx) / world.width;
    const links = [
      [world.road[i] === 1, ROAD_TUNNEL_OFFSET, COLOURS.roadTunnel],
      [world.rail[i] === 1, RAIL_TUNNEL_OFFSET, COLOURS.railTunnel],
    ] as const;
    for (const [has, lift, colour] of links) {
      if (!has) continue;
      const here = this.centre(world, x, y, lift);
      const there = this.centre(world, tx, ty, lift);
      this.graphics
        .moveTo(here.sx, here.sy)
        .lineTo(there.sx, there.sy)
        .stroke({ color: colour, width: 4, alpha: 0.9, cap: 'round' });
      this.graphics.circle(here.sx, here.sy, 5).fill({ color: COLOURS.portal, alpha: 1 });
    }
  }

  /** The centre of tile (x, y) on screen, at its elevation, lifted by `lift` pixels. */
  private centre(world: World, x: number, y: number, lift: number) {
    const cell = this.view.cell(x, y);
    const p = tileCenter(cell.x, cell.y, world.elevation[y * world.width + x]!);
    return { sx: p.sx, sy: p.sy - lift };
  }

  /** One tile of a pipe or cable: a node, and a segment to each neighbour east and south. */
  private network(
    world: World,
    layer: Uint8Array,
    x: number,
    y: number,
    lift: number,
    colour: number,
  ): void {
    const g = this.graphics;
    const here = this.centre(world, x, y, lift);
    g.circle(here.sx, here.sy, 7).fill({ color: colour, alpha: 0.95 });
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= world.width || ny >= world.height) continue;
      if (layer[ny * world.width + nx] !== 1) continue;
      const there = this.centre(world, nx, ny, lift);
      g.moveTo(here.sx, here.sy)
        .lineTo(there.sx, there.sy)
        .stroke({ color: colour, width: 8, alpha: 0.95, cap: 'round' });
    }
  }

  private outlineLot(world: World, origin: number, colour: number): void {
    const w = world.lotSize[origin]!;
    const h = world.lotDepth[origin]!;
    const ox = origin % world.width;
    const oy = (origin - ox) / world.width;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const x = ox + dx;
        const y = oy + dy;
        const cell = this.view.cell(x, y);
        const corners = tileCorners(cell.x, cell.y, world.elevation[y * world.width + x]!);
        this.graphics
          .poly(corners.flatMap((c) => [c.sx, c.sy]))
          .fill({ color: colour, alpha: 0.35 })
          .stroke({ color: colour, width: 3, alpha: 1 });
      }
    }
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}

/**
 * 1 on every tunnel tile connected (through other tiles of the same tunnel Layer) to a Tunnel
 * entrance whose tile has the matching surface network, else 0.
 */
export function linkedTunnels(
  world: Pick<World, 'width' | 'height' | 'tunnelPortal'>,
  tunnel: Uint8Array,
  surface: Uint8Array,
): Uint8Array {
  const { width, height } = world;
  const linked = new Uint8Array(width * height);
  const queue: number[] = [];
  for (let i = 0; i < linked.length; i++) {
    if (world.tunnelPortal[i] === 0 || surface[i] !== 1) continue;
    const target = portalTarget(world, i);
    if (target >= 0 && tunnel[target] === 1 && linked[target] === 0) {
      linked[target] = 1;
      queue.push(target);
    }
  }
  while (queue.length > 0) {
    const i = queue.pop()!;
    const x = i % width;
    const y = (i - x) / width;
    for (const n of NEIGHBOURS) {
      const nx = x + n.x;
      const ny = y + n.y;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if (tunnel[j] === 1 && linked[j] === 0) {
        linked[j] = 1;
        queue.push(j);
      }
    }
  }
  return linked;
}
