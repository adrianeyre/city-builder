/**
 * Plain-language names for parts of the map, as the player sees it on screen: tile (0, 0) is the
 * top corner, so "north" is the top of the screen and "east" its right-hand side. Used by
 * notifications and advisors ("Industry is polluting the east side").
 */
import type { World } from './world';

export type Region =
  | 'north'
  | 'north-east'
  | 'east'
  | 'south-east'
  | 'south'
  | 'south-west'
  | 'west'
  | 'north-west'
  | 'centre';

/** The part of the map tile (x, y) is in, by thirds of the screen across and down. */
export function regionOf(world: Pick<World, 'width' | 'height'>, x: number, y: number): Region {
  const { width, height } = world;
  // Screen x grows with x - y, screen y with x + y. Compare in thirds, with integer maths.
  const across = 3 * (x - y + height - 1); // 0 .. 3 * (width + height - 2)
  const down = 3 * (x + y); // 0 .. 3 * (width + height - 2)
  const span = width + height - 2;
  const col = across < span ? 0 : across < 2 * span ? 1 : 2;
  const row = down < span ? 0 : down < 2 * span ? 1 : 2;
  const names: readonly (readonly Region[])[] = [
    ['north-west', 'north', 'north-east'],
    ['west', 'centre', 'east'],
    ['south-west', 'south', 'south-east'],
  ];
  return names[row]![col]!;
}

/** "the east side", "the centre", "the north-west". */
export function regionPhrase(region: Region): string {
  if (region === 'centre') return 'the centre';
  return region.includes('-') ? `the ${region}` : `the ${region} side`;
}
