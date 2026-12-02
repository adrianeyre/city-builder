/**
 * Seeded terrain generator (PRD §4.1, §4.2): grass, water bodies and trees, plus stepped hills in
 * the Elevation layer. The same Seed always produces the same map. Integer maths only (ADR-0002).
 */
import { ELEVATION, FLAT_ELEVATION, MAP_SIZES, TERRAIN, type MapSize } from '../balance';
import { createRng, deriveSeed, type Seed } from '../rng';
import { createWorld, Terrain, type World } from '../world';

/** Salts that give each terrain feature its own independent random stream. */
const SALT = {
  coarseWater: 1,
  fineWater: 2,
  forest: 3,
  treeScatter: 4,
  forestDetail: 5,
  hills: 6,
} as const;

export function isMapSize(value: number): value is MapSize {
  return (MAP_SIZES as readonly number[]).includes(value);
}

/**
 * Smoothed 2D value noise in `[0, 255]`. Random integers sit on a lattice every `spacing` tiles and
 * are blended with an integer smoothstep. All intermediate values stay well below 2^53, so the
 * maths is exact.
 */
export function valueNoise(width: number, height: number, spacing: number, seed: Seed): Uint8Array {
  const rng = createRng(seed);
  const latticeW = Math.floor(width / spacing) + 2;
  const latticeH = Math.floor(height / spacing) + 2;
  const lattice = new Uint8Array(latticeW * latticeH);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng.nextInt(256);

  const s3 = spacing * spacing * spacing;
  // smoothstep(f / spacing) * spacing^3 = f^2 * (3 * spacing - 2 * f)
  const weights = new Array<number>(spacing);
  for (let f = 0; f < spacing; f++) weights[f] = f * f * (3 * spacing - 2 * f);

  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const gy = Math.floor(y / spacing);
    const wy = weights[y % spacing]!;
    for (let x = 0; x < width; x++) {
      const gx = Math.floor(x / spacing);
      const wx = weights[x % spacing]!;
      const a = lattice[gy * latticeW + gx]!;
      const b = lattice[gy * latticeW + gx + 1]!;
      const c = lattice[(gy + 1) * latticeW + gx]!;
      const d = lattice[(gy + 1) * latticeW + gx + 1]!;
      const top = a * (s3 - wx) + b * wx;
      const bottom = c * (s3 - wx) + d * wx;
      out[y * width + x] = Math.floor((top * (s3 - wy) + bottom * wy) / (s3 * s3));
    }
  }
  return out;
}

/** Counts water tiles in the 8-neighbourhood; off-map neighbours count as the tile itself. */
function waterNeighbours(
  water: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
): number {
  let count = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      const inside = nx >= 0 && ny >= 0 && nx < width && ny < height;
      count += inside ? water[ny * width + nx]! : water[y * width + x]!;
    }
  }
  return count;
}

function smoothWater(water: Uint8Array, width: number, height: number): Uint8Array {
  const next = new Uint8Array(water.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const n = waterNeighbours(water, width, height, x, y);
      next[i] = n >= 5 ? 1 : n <= 2 ? 0 : water[i]!;
    }
  }
  return next;
}

function nearWater(
  water: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  range: number,
): boolean {
  for (let dy = -range; dy <= range; dy++) {
    for (let dx = -range; dx <= range; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < width && ny < height && water[ny * width + nx] === 1)
        return true;
    }
  }
  return false;
}

/** Steps from each tile to the nearest water tile (4-neighbour walk), capped at 255. */
function distanceToWater(water: Uint8Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(water.length).fill(255);
  const queue = new Int32Array(water.length);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < water.length; i++)
    if (water[i] === 1) {
      out[i] = 0;
      queue[tail++] = i;
    }
  while (head < tail) {
    const i = queue[head++]!;
    const x = i % width;
    const y = (i - x) / width;
    const d = out[i]!;
    if (d >= 254) continue;
    for (const [dx, dy] of [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if (out[j] !== 255) continue;
      out[j] = d + 1;
      queue[tail++] = j;
    }
  }
  return out;
}

/**
 * Stepped hills: hill noise lifts land in whole steps, the shore stays at water level, and no two
 * neighbouring tiles differ by more than one step (each tile is lowered to at most one step above
 * its lowest neighbour, until nothing changes).
 */
export function generateElevation(
  water: Uint8Array,
  width: number,
  height: number,
  seed: Seed,
): Int16Array {
  const hills = valueNoise(width, height, ELEVATION.noiseSpacing, seed);
  const shore = distanceToWater(water, width, height);
  const out = new Int16Array(width * height);
  for (let i = 0; i < out.length; i++) {
    if (water[i] === 1 || shore[i]! <= ELEVATION.shoreFlat) {
      out[i] = FLAT_ELEVATION;
      continue;
    }
    const n = hills[i]!;
    const steps =
      n < ELEVATION.base ? 0 : 1 + Math.floor((n - ELEVATION.base) / ELEVATION.stepNoise);
    out[i] = FLAT_ELEVATION + Math.min(steps, ELEVATION.maxSteps);
  }
  // Relax: a tile may stand at most one step above its lowest 4-neighbour. Lowering only, so it
  // converges; each sweep can only lower values, which are bounded below by the water level.
  for (let changed = true; changed;) {
    changed = false;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        let lowest = out[i]!;
        if (x > 0) lowest = Math.min(lowest, out[i - 1]!);
        if (x < width - 1) lowest = Math.min(lowest, out[i + 1]!);
        if (y > 0) lowest = Math.min(lowest, out[i - width]!);
        if (y < height - 1) lowest = Math.min(lowest, out[i + width]!);
        if (out[i]! > lowest + 1) {
          out[i] = lowest + 1;
          changed = true;
        }
      }
    }
  }
  return out;
}

/** Generates a starting World for a Seed and map size. */
export function generateWorld(seed: Seed, size: MapSize): World {
  if (!isMapSize(size)) throw new RangeError(`Unsupported map size ${String(size)}`);
  const width = size;
  const height = size;
  const world = createWorld(width, height, seed);

  const coarse = valueNoise(
    width,
    height,
    TERRAIN.coarseNoiseSpacing,
    deriveSeed(seed, SALT.coarseWater),
  );
  const fine = valueNoise(
    width,
    height,
    TERRAIN.fineNoiseSpacing,
    deriveSeed(seed, SALT.fineWater),
  );
  let water: Uint8Array = new Uint8Array(width * height);
  for (let i = 0; i < water.length; i++) {
    const n = (coarse[i]! * TERRAIN.coarseWeight + fine[i]! * (4 - TERRAIN.coarseWeight)) >> 2;
    water[i] = n < TERRAIN.waterThreshold ? 1 : 0;
  }
  for (let pass = 0; pass < TERRAIN.waterSmoothingPasses; pass++)
    water = smoothWater(water, width, height);

  const forestBase = valueNoise(
    width,
    height,
    TERRAIN.fineNoiseSpacing * 2,
    deriveSeed(seed, SALT.forest),
  );
  const forestDetail = valueNoise(
    width,
    height,
    TERRAIN.fineNoiseSpacing / 2,
    deriveSeed(seed, SALT.forestDetail),
  );
  const scatter = createRng(deriveSeed(seed, SALT.treeScatter));
  const elevation = generateElevation(water, width, height, deriveSeed(seed, SALT.hills));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      world.elevation[i] = elevation[i]!;
      if (water[i] === 1) {
        world.terrain[i] = Terrain.Water;
        continue;
      }
      // Always draw from the scatter stream so tree placement does not depend on branch order.
      const forestRoll = scatter.nextInt(100);
      const loneRoll = scatter.nextInt(1000);
      const forest = (forestBase[i]! * 3 + forestDetail[i]!) >> 2;
      const isForest = forest > TERRAIN.forestThreshold && forestRoll < TERRAIN.forestTreeChance;
      const isLoneTree = loneRoll < TERRAIN.loneTreeChancePerMille;
      const clearOfShore = !nearWater(water, width, height, x, y, TERRAIN.shoreClearance);
      world.terrain[i] = (isForest || isLoneTree) && clearOfShore ? Terrain.Trees : Terrain.Grass;
    }
  }
  return world;
}

/** Compact text picture of a world (`~` water, `T` trees, `.` grass, `#` road), for snapshots. */
export function renderAscii(world: World): string {
  const rows: string[] = [];
  for (let y = 0; y < world.height; y++) {
    let row = '';
    for (let x = 0; x < world.width; x++) {
      const i = y * world.width + x;
      if (world.road[i] === 1) row += '#';
      else if (world.terrain[i] === Terrain.Water) row += '~';
      else if (world.terrain[i] === Terrain.Trees) row += 'T';
      else row += '.';
    }
    rows.push(row);
  }
  return rows.join('\n');
}
