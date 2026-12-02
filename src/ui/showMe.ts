/**
 * What a notification's "Show me" outlines besides the place it names. A shortfall notification
 * names one Building but is about all of them, so every Building without power (or water) is
 * outlined too, and the player can see the whole problem.
 */
import type { Notification } from '../sim/systems/notifications';
import { isGrowable, lotTiles, tilePos, type TilePos, type World } from '../sim/world';

/** Most tiles outlined, so a city-wide blackout does not draw thousands of outlines. */
export const MAX_OUTLINED_TILES = 600;

/** The other tiles to outline for a notification (never the tiles of the one it names). */
export function relatedTiles(
  world: World,
  notification: Pick<Notification, 'key' | 'tile'>,
): TilePos[] {
  const layer =
    notification.key === 'power'
      ? world.powered
      : notification.key === 'water'
        ? world.watered
        : null;
  if (!layer || !notification.tile) return [];
  const { x, y } = notification.tile;
  const named = world.lot[y * world.width + x]! - 1;
  const out: TilePos[] = [];
  for (let i = 0; i < world.lot.length && out.length < MAX_OUTLINED_TILES; i++) {
    if (world.lot[i] !== i + 1 || i === named) continue;
    if (!isGrowable(world.building[i]!) || layer[i] !== 0) continue;
    for (const t of lotTiles(world, i)) out.push(tilePos(world, t));
  }
  return out;
}
