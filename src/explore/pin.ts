/**
 * Where the Explorer starts when the Explorer pin is dropped (#107). A dropped tile the Explorer
 * cannot stand on (a Building, water, the top of a Rock face) moves them to the nearest tile they
 * can. Pure, so it is unit-tested without the renderer, and cheap enough to run while the pin is
 * dragged.
 */
import { BuildingKind, NEIGHBOURS, Terrain, type TilePos, type World } from '../sim/world';

export type PinTiles = Pick<World, 'width' | 'height' | 'terrain' | 'elevation' | 'building'>;

/**
 * Buildings the Explorer may start on: open spaces with nothing in the middle of the tile to stand
 * in (they still walk round anything modelled there).
 */
const OPEN_KINDS: ReadonlySet<number> = new Set([
  BuildingKind.Plaza,
  BuildingKind.SmallPark,
  BuildingKind.LargePark,
  BuildingKind.PicnicArea,
  BuildingKind.WildflowerMeadow,
  BuildingKind.Rubble,
]);

/** True when the tile stands more than one step above a neighbour: the top of a Rock face. */
export function isRockTop(tiles: PinTiles, x: number, y: number): boolean {
  const z = tiles.elevation[y * tiles.width + x]!;
  return NEIGHBOURS.some((n) => {
    const nx = x + n.x;
    const ny = y + n.y;
    if (nx < 0 || ny < 0 || nx >= tiles.width || ny >= tiles.height) return false;
    return z - tiles.elevation[ny * tiles.width + nx]! > 1;
  });
}

/** Whether the Explorer can start on tile (x, y). */
export function walkableTile(tiles: PinTiles, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= tiles.width || y >= tiles.height) return false;
  const i = y * tiles.width + x;
  if (tiles.terrain[i] === Terrain.Water) return false;
  const kind = tiles.building[i]!;
  if (kind !== BuildingKind.None && !OPEN_KINDS.has(kind)) return false;
  return !isRockTop(tiles, x, y);
}

/**
 * The walkable tile nearest (x, y): itself when it is walkable, otherwise the closest by straight
 * distance (ties go to the lower y, then the lower x). A point off the map is first brought onto
 * its nearest edge tile. Null when no tile on the map is walkable.
 */
export function nearestWalkableTile(tiles: PinTiles, x: number, y: number): TilePos | null {
  const cx = Math.min(Math.max(Math.round(x), 0), tiles.width - 1);
  const cy = Math.min(Math.max(Math.round(y), 0), tiles.height - 1);
  if (walkableTile(tiles, cx, cy)) return { x: cx, y: cy };
  const maxRing = Math.max(tiles.width, tiles.height);
  let best: TilePos | null = null;
  let bestD = Infinity;
  for (let ring = 1; ring <= maxRing; ring++) {
    // Any tile in a later ring is at least `ring` away, so stop once that is no better.
    if (best && ring > Math.sqrt(bestD) + 1) break;
    for (let dy = -ring; dy <= ring; dy++)
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const tx = cx + dx;
        const ty = cy + dy;
        if (!walkableTile(tiles, tx, ty)) continue;
        const d = dx * dx + dy * dy;
        if (d < bestD || (d === bestD && best && (ty < best.y || (ty === best.y && tx < best.x)))) {
          best = { x: tx, y: ty };
          bestD = d;
        }
      }
  }
  return best;
}
