/** A stable per-tile variant pick, shared by the map and Explore (pure, no Pixi). */

/** Picks a tile variant deterministically from its position. */
export function variantFor(x: number, y: number, count: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) % count;
}
