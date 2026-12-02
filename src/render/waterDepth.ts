/**
 * Depth and shallows for open water. Every tile gets one texel saying how the water there is
 * tinted: clear turquoise shallows along the shore, deepening through blue to navy offshore. The
 * ground layer stretches this small texture over the map in the iso projection with linear
 * filtering, so the tint blends smoothly from tile to tile instead of stepping, and draws it over
 * the water tiles only (land is drawn on top of it).
 *
 * Land next to water holds the shallows colour too, so the blend reaches its brightest right at
 * the waterline; every other land texel is clear. Off the map counts as water, so a lake running
 * off the edge has no false shore there. Pure, so it is unit-tested.
 */

/** How far (in tiles) the water deepens before it stops getting darker. */
export const WATER_DEPTH_TILES = 5;

/** A tint: colour as 0xrrggbb and how strongly it covers the water (0 to 1). */
interface Tint {
  readonly colour: number;
  readonly alpha: number;
}

const SHALLOWS = 0x7fe3d4;
const MID = 0x1f74b3;
const DEEP = 0x0c3566;

/** The tint at each distance from land: index 0 is land on the waterline, 1 the first water. */
export const WATER_TINTS: readonly Tint[] = [
  { colour: SHALLOWS, alpha: 0.7 },
  { colour: SHALLOWS, alpha: 0.3 },
  { colour: MID, alpha: 0.12 },
  { colour: DEEP, alpha: 0.24 },
  { colour: DEEP, alpha: 0.34 },
  { colour: DEEP, alpha: 0.42 },
];

/**
 * Distance in tiles (8-way, so diagonals count as one) from each water tile to the nearest land,
 * capped at `WATER_DEPTH_TILES`; land is 0. Off the map is water.
 */
export function waterDistances(
  width: number,
  height: number,
  isWater: (x: number, y: number) => boolean,
): Uint8Array {
  const cap = WATER_DEPTH_TILES;
  const distance = new Uint8Array(width * height).fill(cap);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isWater(x, y)) continue;
      const i = y * width + x;
      distance[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const i = queue[head++]!;
    const next = distance[i]! + 1;
    if (next >= cap) continue;
    const x = i % width;
    const y = (i - x) / width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = ny * width + nx;
        if (distance[j]! <= next) continue;
        distance[j] = next;
        queue[tail++] = j;
      }
    }
  }
  return distance;
}

/**
 * The tint texture, as premultiplied RGBA bytes with one texel per tile (row-major, `width` texels
 * across). Land on the waterline gets the shallows; land away from water is clear.
 */
export function waterTintTexels(
  width: number,
  height: number,
  isWater: (x: number, y: number) => boolean,
): Uint8Array {
  const distance = waterDistances(width, height, isWater);
  const texels = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const d = distance[i]!;
    let tint: Tint | null;
    if (d > 0) tint = WATER_TINTS[d]!;
    else tint = besideWater(distance, width, height, i) ? WATER_TINTS[0]! : null;
    if (!tint) continue;
    const a = tint.alpha;
    texels[i * 4] = Math.round(((tint.colour >> 16) & 0xff) * a);
    texels[i * 4 + 1] = Math.round(((tint.colour >> 8) & 0xff) * a);
    texels[i * 4 + 2] = Math.round((tint.colour & 0xff) * a);
    texels[i * 4 + 3] = Math.round(255 * a);
  }
  return texels;
}

/** True when land tile `i` touches water (8-way). Off the map does not count. */
function besideWater(distance: Uint8Array, width: number, height: number, i: number): boolean {
  const x = i % width;
  const y = (i - x) / width;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      if (distance[ny * width + nx]! > 0) return true;
    }
  }
  return false;
}
