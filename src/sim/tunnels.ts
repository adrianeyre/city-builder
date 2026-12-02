/**
 * Rock faces, Tunnel entrances and tunnels (ADR-0013; glossary: Rock face, Tunnel, Tunnel
 * entrance).
 *
 * A road or rail tunnel runs under the map in its own Layer (`roadTunnel`, `railTunnel`), laid in
 * the underground view like a water pipe. It takes no room on the surface and links to the surface
 * network only at a Tunnel entrance: a road or rail tile at the foot of a rock face, whose
 * `tunnelPortal` value says which neighbour (the rock face) its tunnel starts under. The road on the
 * entrance's tile joins the road tunnel under that neighbour, and its rail joins the rail tunnel.
 */
import { ELEVATION } from './balance';
import { onGround } from './networks';
import { BuildingKind, inBounds, NEIGHBOURS, Terrain, tileIndex, type World } from './world';

/** The tunnel Layer of each network that can go underground. */
export const TUNNEL_LAYER = { road: 'roadTunnel', rail: 'railTunnel' } as const;
export type TunnelNetwork = keyof typeof TUNNEL_LAYER;

/** True where a road or rail tunnel runs under tile `i`. */
export function hasTunnel(world: Pick<World, 'roadTunnel' | 'railTunnel'>, i: number): boolean {
  return world.roadTunnel[i] === 1 || world.railTunnel[i] === 1;
}

/**
 * The tile the Tunnel entrance on tile `i` leads into (the rock face its tunnel starts under), or
 * -1 when there is no entrance on `i`.
 */
export function portalTarget(
  world: Pick<World, 'width' | 'height' | 'tunnelPortal'>,
  i: number,
): number {
  const code = world.tunnelPortal[i]!;
  if (code === 0) return -1;
  const n = NEIGHBOURS[code - 1];
  if (!n) return -1;
  const x = (i % world.width) + n.x;
  const y = (i - (i % world.width)) / world.width + n.y;
  return inBounds(world, x, y) ? tileIndex(world, x, y) : -1;
}

/** True when a Tunnel entrance beside tile `i` is cut into it, so its land must stay as it is. */
export function facedByPortal(
  world: Pick<World, 'width' | 'height' | 'tunnelPortal'>,
  i: number,
): boolean {
  const x = i % world.width;
  const y = (i - x) / world.width;
  return NEIGHBOURS.some((n) => {
    if (!inBounds(world, x + n.x, y + n.y)) return false;
    return portalTarget(world, tileIndex(world, x + n.x, y + n.y)) === i;
  });
}

/**
 * The direction (`NEIGHBOURS` bit) of the rock face a Tunnel entrance on tile (x, y) would be cut
 * into: the neighbour standing highest above it, at least `ELEVATION.tunnelFaceSteps` steps, the
 * first in `NEIGHBOURS` order on a tie. -1 when no neighbour is high enough.
 */
export function rockFaceDirection(world: World, x: number, y: number): number {
  if (!inBounds(world, x, y)) return -1;
  const z = world.elevation[tileIndex(world, x, y)]!;
  let best = -1;
  let bestRise = ELEVATION.tunnelFaceSteps - 1;
  NEIGHBOURS.forEach((n, bit) => {
    if (!inBounds(world, x + n.x, y + n.y)) return;
    const j = tileIndex(world, x + n.x, y + n.y);
    if (world.terrain[j] === Terrain.Water) return;
    const rise = world.elevation[j]! - z;
    if (rise > bestRise) {
      best = bit;
      bestRise = rise;
    }
  });
  return best;
}

/** Why a Tunnel entrance cannot go on tile (x, y), or null when it can. */
export function tunnelEntranceProblem(world: World, x: number, y: number): string | null {
  if (!inBounds(world, x, y)) return 'Off the map';
  const i = tileIndex(world, x, y);
  if (world.tunnelPortal[i] !== 0) return 'There is already a tunnel entrance here';
  if (!onGround(world, 'road', i) && !onGround(world, 'rail', i))
    return 'Tunnel entrances go on a road or railway at the foot of a rock face';
  if (world.motorway[i] === 1 || world.bridge[i] !== 0 || world.building[i] !== BuildingKind.None)
    return 'Tunnel entrances need a plain road or rail tile, not a bridge, motorway or station';
  if (rockFaceDirection(world, x, y) < 0)
    return `Tunnel entrances need a rock face at least ${ELEVATION.tunnelFaceSteps} steps high beside them: raise one with the rock face tool`;
  return null;
}
