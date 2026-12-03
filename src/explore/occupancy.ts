/**
 * What stands in the way in Explore: a top-down grid of 0.5 m cells per model, worked out from the
 * model's own triangles, so the Explorer walks round a Building's walls, through its open gardens
 * and under its canopies, and a car stops at a wall but not at a kerb. Pure (no Three.js): the
 * renderer passes the triangles of each GLB once, and tests pass hand-built boxes.
 *
 * A cell records two things: whether any geometry crosses the height band where a body is (from
 * knee to head height; a separate, lower band for vehicles), and the height of the highest
 * geometry in it, which the third-person camera uses to stay out of walls.
 */

/** Cell size in metres. */
export const CELL = 0.5;

/**
 * Height bands (metres above the model's ground) that block walkers and vehicles. Anything lower
 * than the walker's band (a platform, kerb, plinth, step or bench) is a floor the Explorer steps
 * up onto instead (see `FLOOR_MAX`).
 */
export const BANDS = {
  walker: { low: 1.15, high: 1.9 },
  vehicle: { low: 0.4, high: 1.6 },
} as const;

/** The highest model floor the Explorer can step or climb up onto (a station platform). */
export const FLOOR_MAX = 1.1;

/** How high a model floor the Explorer climbs onto from where they stand (a platform's edge). */
export const FLOOR_STEP = 1.15;

/**
 * How far above the floor in its cell geometry may reach and still be stepped over (a kerb, a
 * rail, a low edging). Anything taller below the walker's band (a fence, a railing, a bollard, a
 * low wall) blocks, unless it is the edge of a floor to climb onto (a platform).
 */
export const STEP_OVER = 0.55;

/**
 * The least area (square metres) of level surface in a cell for it to be a floor to stand on:
 * a fence's top rail or a post's cap is not one, a platform, a step or a bench seat is.
 */
export const FLOOR_AREA = 0.05;

/**
 * Raised walkable surfaces (decks) above `FLOOR_MAX`: a garden's arched bridge, a ride's boarding
 * platform, the steps up to it, a velodrome's banking. Each cell keeps the lowest level surface
 * between `FLOOR_MAX` and `DECK_MAX` as its deck. The Explorer reaches a deck only by steps of
 * up to `DECK_STEP` from the surface next to it (a ramp or a stair), never by climbing up a
 * wall, and while on it they are blocked by what stands on the deck (its railings, a wall)
 * rather than by the deck itself.
 */
export const DECK_MAX = 8;
export const DECK_STEP = 0.6;
/** Height bins (metres) the level surfaces above `FLOOR_MAX` are gathered into. */
const DECK_BIN = 0.5;
/** The share of the walker's radius tested against what stands on a deck (see `deckHits`). */
const DECK_INSET = 0.5;
const DECK_BINS = Math.ceil((DECK_MAX - FLOOR_MAX) / DECK_BIN);

/** Height bins (metres) the level surfaces in a cell are gathered into. */
const BIN = 0.05;
const BINS = Math.ceil(FLOOR_MAX / BIN) + 1;

export const BLOCK_WALKER = 1;
export const BLOCK_VEHICLE = 2;

/** One model's collision grid, in its own coordinates (x and z from 0 at its footprint corner). */
export interface Footprint {
  /** Cells along x and along z. */
  readonly cols: number;
  readonly rows: number;
  /** Origin of cell (0, 0) in model metres (models may reach a little past their footprint). */
  readonly x0: number;
  readonly z0: number;
  /** `BLOCK_WALKER | BLOCK_VEHICLE` bits per cell. */
  readonly blocks: Uint8Array;
  /** Highest geometry in each cell, metres above the model's ground. */
  readonly top: Float32Array;
  /** Highest geometry up to `FLOOR_MAX` in each cell: a floor to stand on (0 for none). */
  readonly floor: Float32Array;
  /** Each cell's deck (see `DECK_MAX`), metres above the model's ground, 0 for none. */
  readonly deck: Float32Array;
  /** Whether geometry stands in a walker's way on each cell's deck. */
  readonly deckBlocks: Uint8Array;
  /** Whether any cell has a deck. */
  readonly hasDeck: boolean;
}

/**
 * Clips a polygon (flat xyz triples) to the half space where coordinate `axis` (0 x, 1 y, 2 z)
 * is >= `at` (keep 'above') or <= `at` ('below').
 */
function clipAxis(poly: number[], axis: 0 | 1 | 2, at: number, keep: 'above' | 'below'): number[] {
  const out: number[] = [];
  const n = poly.length / 3;
  const inside = (v: number): boolean => (keep === 'above' ? v >= at : v <= at);
  for (let k = 0; k < n; k++) {
    const a = k * 3;
    const b = ((k + 1) % n) * 3;
    const av = poly[a + axis]!;
    const bv = poly[b + axis]!;
    const ain = inside(av);
    const bin = inside(bv);
    if (ain) out.push(poly[a]!, poly[a + 1]!, poly[a + 2]!);
    if (ain !== bin) {
      const t = (at - av) / (bv - av);
      for (let c = 0; c < 3; c++) out.push(poly[a + c]! + (poly[b + c]! - poly[a + c]!) * t);
    }
  }
  return out;
}

/** Clips a polygon to y >= `at` (keep 'above') or y <= `at` ('below'). */
function clipY(poly: number[], at: number, keep: 'above' | 'below'): number[] {
  return clipAxis(poly, 1, at, keep);
}

/** A polygon clipped to the column over the rectangle [x0, x1] x [z0, z1]. */
function clipRect(poly: number[], x0: number, z0: number, x1: number, z1: number): number[] {
  let p = clipAxis(poly, 0, x0, 'above');
  if (p.length >= 9) p = clipAxis(p, 0, x1, 'below');
  if (p.length >= 9) p = clipAxis(p, 2, z0, 'above');
  if (p.length >= 9) p = clipAxis(p, 2, z1, 'below');
  return p.length >= 9 ? p : [];
}

/** Area of a polygon's xz projection. */
function areaXZ(poly: number[]): number {
  let a = 0;
  const n = poly.length / 3;
  for (let k = 0; k < n; k++) {
    const b = ((k + 1) % n) * 3;
    a += poly[k * 3]! * poly[b + 2]! - poly[b]! * poly[k * 3 + 2]!;
  }
  return Math.abs(a) / 2;
}

/** Highest y of a polygon. */
function maxY(poly: number[]): number {
  let m = -Infinity;
  for (let k = 1; k < poly.length; k += 3) m = Math.max(m, poly[k]!);
  return m;
}

/** Calls `each` with every cell a polygon's xz projection reaches and the polygon clipped to it. */
function eachCell(
  poly: number[],
  fp: { cols: number; rows: number; x0: number; z0: number },
  each: (cell: number, part: number[]) => void,
): void {
  if (poly.length < 9) return;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let k = 0; k < poly.length; k += 3) {
    minX = Math.min(minX, poly[k]!);
    maxX = Math.max(maxX, poly[k]!);
    minZ = Math.min(minZ, poly[k + 2]!);
    maxZ = Math.max(maxZ, poly[k + 2]!);
  }
  const c0 = Math.max(0, Math.floor((minX - fp.x0) / CELL));
  const c1 = Math.min(fp.cols - 1, Math.floor((maxX - fp.x0) / CELL));
  const r0 = Math.max(0, Math.floor((minZ - fp.z0) / CELL));
  const r1 = Math.min(fp.rows - 1, Math.floor((maxZ - fp.z0) / CELL));
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const x0 = fp.x0 + c * CELL;
      const z0 = fp.z0 + r * CELL;
      const part = c0 === c1 && r0 === r1 ? poly : clipRect(poly, x0, z0, x0 + CELL, z0 + CELL);
      if (part.length >= 9) each(r * fp.cols + c, part);
    }
}

/** Whether a convex polygon's xz projection overlaps the rectangle [x0, x1] x [z0, z1]. */
function overlapsRect(poly: number[], x0: number, z0: number, x1: number, z1: number): boolean {
  const n = poly.length / 3;
  // Separating axes: the rectangle's two, then each polygon edge's normal.
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let k = 0; k < n; k++) {
    const x = poly[k * 3]!;
    const z = poly[k * 3 + 2]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  if (maxX < x0 || minX > x1 || maxZ < z0 || minZ > z1) return false;
  const rect = [x0, z0, x1, z0, x1, z1, x0, z1];
  for (let k = 0; k < n; k++) {
    const ax = poly[k * 3]!;
    const az = poly[k * 3 + 2]!;
    const b = ((k + 1) % n) * 3;
    const nx = -(poly[b + 2]! - az);
    const nz = poly[b]! - ax;
    if (nx === 0 && nz === 0) continue;
    let pMin = Infinity;
    let pMax = -Infinity;
    for (let j = 0; j < n; j++) {
      const d = poly[j * 3]! * nx + poly[j * 3 + 2]! * nz;
      if (d < pMin) pMin = d;
      if (d > pMax) pMax = d;
    }
    let rMin = Infinity;
    let rMax = -Infinity;
    for (let j = 0; j < 4; j++) {
      const d = rect[j * 2]! * nx + rect[j * 2 + 1]! * nz;
      if (d < rMin) rMin = d;
      if (d > rMax) rMax = d;
    }
    if (pMax < rMin || rMax < pMin) return false;
  }
  return true;
}

/** Marks every cell a convex polygon's xz projection touches. */
function markPolygon(
  poly: number[],
  fp: { cols: number; rows: number; x0: number; z0: number },
  mark: (cell: number) => void,
): void {
  if (poly.length < 6) return;
  const n = poly.length / 3;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let k = 0; k < n; k++) {
    minX = Math.min(minX, poly[k * 3]!);
    maxX = Math.max(maxX, poly[k * 3]!);
    minZ = Math.min(minZ, poly[k * 3 + 2]!);
    maxZ = Math.max(maxZ, poly[k * 3 + 2]!);
  }
  const c0 = Math.max(0, Math.floor((minX - fp.x0) / CELL));
  const c1 = Math.min(fp.cols - 1, Math.floor((maxX - fp.x0) / CELL));
  const r0 = Math.max(0, Math.floor((minZ - fp.z0) / CELL));
  const r1 = Math.min(fp.rows - 1, Math.floor((maxZ - fp.z0) / CELL));
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const x0 = fp.x0 + c * CELL;
      const z0 = fp.z0 + r * CELL;
      if (c0 === c1 && r0 === r1) mark(r * fp.cols + c);
      else if (overlapsRect(poly, x0, z0, x0 + CELL, z0 + CELL)) mark(r * fp.cols + c);
    }
}

/**
 * Builds a model's collision grid from its triangles (`positions` as xyz triples in metres,
 * `index` optional). `width` and `depth` are its footprint in metres; geometry a little outside it
 * (eaves, balconies) is kept.
 *
 * A cell's floor is the highest level surface in it, up to `FLOOR_MAX`, with at least
 * `FLOOR_AREA` of it (or the edge of such a floor next door: a platform's lip). It blocks the
 * Explorer when geometry crosses the walker's band, or when anything below the band stands more
 * than `STEP_OVER` above its floor (a fence or a railing round a garden, a bollard). Triangles
 * flagged in `soft` (one flag per triangle: grass, flowers, crops) are floors and tops but never
 * block.
 */
export function rasterizeFootprint(
  positions: ArrayLike<number>,
  index: ArrayLike<number> | null,
  width: number,
  depth: number,
  soft?: ArrayLike<number>,
): Footprint {
  const margin = 2;
  const x0 = -margin;
  const z0 = -margin;
  const cols = Math.ceil((width + 2 * margin) / CELL);
  const rows = Math.ceil((depth + 2 * margin) / CELL);
  const cells = cols * rows;
  const blocks = new Uint8Array(cells);
  const top = new Float32Array(cells);
  const floor = new Float32Array(cells);
  // Level surface area and its highest point per cell and height bin, and the highest geometry
  // below the walker's band per cell.
  const binArea = new Float32Array(cells * BINS);
  const binTop = new Float32Array(cells * BINS);
  const low = new Float32Array(cells);
  // Level surface area and its highest point per cell and deck bin.
  const deckArea = new Float32Array(cells * DECK_BINS);
  const deckTop = new Float32Array(cells * DECK_BINS);
  const fp = { cols, rows, x0, z0 };
  const count = index ? index.length : positions.length / 3;
  const tri: number[] = [];
  for (let t = 0; t + 2 < count; t += 3) {
    tri.length = 0;
    let triTop = -Infinity;
    for (let k = 0; k < 3; k++) {
      const v = (index ? index[t + k]! : t + k) * 3;
      const y = positions[v + 1]!;
      tri.push(positions[v]!, y, positions[v + 2]!);
      if (y > triTop) triTop = y;
    }
    if (triTop > 0.05)
      markPolygon(tri, fp, (cell) => {
        if (triTop > top[cell]!) top[cell] = triTop;
      });
    const isSoft = soft !== undefined && soft[t / 3] === 1;
    const triLow = Math.min(tri[1]!, tri[4]!, tri[7]!);
    if (triTop > 0.12 && triLow < BANDS.walker.low) {
      // Everything from just off the ground to the walker's band.
      const below = clipY(clipY(tri, 0.12, 'above'), BANDS.walker.low, 'below');
      // Level surfaces (either winding) are floors.
      const level = isLevel(tri);
      // Soft blades and stalks are walked through, and are no floor.
      if (!isSoft || level)
        eachCell(below, fp, (cell, part) => {
          const h = maxY(part);
          if (!isSoft && h > low[cell]!) low[cell] = h;
          if (!level || h > FLOOR_MAX) return;
          const k = cell * BINS + Math.min(BINS - 1, Math.floor(h / BIN));
          binArea[k] = binArea[k]! + areaXZ(part);
          if (h > binTop[k]!) binTop[k] = h;
        });
    }
    if (!isSoft && triTop > FLOOR_MAX && triLow <= DECK_MAX && isLevel(tri))
      eachCell(clipY(tri, FLOOR_MAX, 'above'), fp, (cell, part) => {
        const h = maxY(part);
        if (h <= FLOOR_MAX || h > DECK_MAX) return;
        const k =
          cell * DECK_BINS + Math.min(DECK_BINS - 1, Math.floor((h - FLOOR_MAX) / DECK_BIN));
        deckArea[k] = deckArea[k]! + areaXZ(part);
        if (h > deckTop[k]!) deckTop[k] = h;
      });
    if (isSoft) continue;
    for (const [bit, band] of [
      [BLOCK_WALKER, BANDS.walker],
      [BLOCK_VEHICLE, BANDS.vehicle],
    ] as const) {
      const clipped = clipY(clipY(tri, band.low, 'above'), band.high, 'below');
      markPolygon(clipped, fp, (cell) => {
        blocks[cell] = blocks[cell]! | bit;
      });
    }
  }
  // Each cell's own floor: the highest bin with enough level surface in it and the one below.
  const own = new Float32Array(cells);
  for (let cell = 0; cell < cells; cell++)
    for (let b = BINS - 1; b >= 0; b--) {
      const k = cell * BINS + b;
      const area = binArea[k]! + (b > 0 ? binArea[k - 1]! : 0);
      if (binArea[k]! > 0 && area >= FLOOR_AREA) {
        own[cell] = binTop[k]!;
        break;
      }
    }
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const cell = r * cols + c;
      let f = own[cell]!;
      const h = low[cell]!;
      // The lip of a floor next door, at that floor's height, is part of it.
      if (h > f + STEP_OVER)
        for (let dr = -1; dr <= 1 && h > f + STEP_OVER; dr++)
          for (let dc = -1; dc <= 1; dc++) {
            const rr = r + dr;
            const cc = c + dc;
            if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
            const n = own[rr * cols + cc]!;
            if (n > 0 && Math.abs(n - h) <= 0.1) {
              f = Math.max(f, Math.min(n, h));
              break;
            }
          }
      floor[cell] = f;
      if (h > f + STEP_OVER) blocks[cell] = blocks[cell]! | BLOCK_WALKER;
    }
  // Each cell's deck: the lowest bin with enough level surface in it and the one above.
  const deck = new Float32Array(cells);
  let hasDeck = false;
  for (let cell = 0; cell < cells; cell++)
    for (let b = 0; b < DECK_BINS; b++) {
      const k = cell * DECK_BINS + b;
      const area = deckArea[k]! + (b + 1 < DECK_BINS ? deckArea[k + 1]! : 0);
      if (deckArea[k]! > 0 && area >= FLOOR_AREA) {
        deck[cell] = deckTop[k]!;
        hasDeck = true;
        break;
      }
    }
  // What stands on each deck: geometry from a step above it to the top of the walker's band.
  const deckBlocks = new Uint8Array(cells);
  if (hasDeck)
    for (let t = 0; t + 2 < count; t += 3) {
      if (soft !== undefined && soft[t / 3] === 1) continue;
      tri.length = 0;
      let triTop = -Infinity;
      for (let k = 0; k < 3; k++) {
        const v = (index ? index[t + k]! : t + k) * 3;
        const y = positions[v + 1]!;
        tri.push(positions[v]!, y, positions[v + 2]!);
        if (y > triTop) triTop = y;
      }
      if (triTop <= FLOOR_MAX + STEP_OVER) continue;
      eachCell(tri, fp, (cell, part) => {
        const d = deck[cell]!;
        if (d <= 0 || deckBlocks[cell]) return;
        const band = clipY(clipY(part, d + STEP_OVER, 'above'), d + BANDS.walker.high, 'below');
        if (band.length >= 9) deckBlocks[cell] = 1;
      });
    }
  return { cols, rows, x0, z0, blocks, top, floor, deck, deckBlocks, hasDeck };
}

/** Whether a triangle (xyz triples) is level enough to stand on, either winding. */
function isLevel(tri: number[]): boolean {
  const ux = tri[3]! - tri[0]!;
  const uy = tri[4]! - tri[1]!;
  const uz = tri[5]! - tri[2]!;
  const vx = tri[6]! - tri[0]!;
  const vy = tri[7]! - tri[1]!;
  const vz = tri[8]! - tri[2]!;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  return Math.abs(ny) >= 0.7 * Math.hypot(nx, ny, nz);
}

/** A footprint as placed in the city: offset in world metres and its ground height. */
export interface PlacedFootprint {
  readonly footprint: Footprint;
  /** World position of the model's origin. */
  readonly x: number;
  readonly z: number;
  readonly ground: number;
  /** Quarter turns about +y (as the model is placed), 0 for Buildings. */
  readonly yaw: number;
  /** Which of `BLOCK_WALKER | BLOCK_VEHICLE` it blocks (both when left out). */
  readonly mask?: number;
  /**
   * Whether its floors are stood on (true when left out). A road or railway tile's surface is the
   * ground's own as far as vehicles go, so only its obstacles count for them; people on foot stand
   * on its pavements (`'walker'`).
   */
  readonly floors?: boolean | 'walker';
}

/** A tree trunk (or post) to walk round: a circle in world metres. */
export interface Post {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly ground: number;
  readonly height: number;
}

/**
 * The cell of a placed footprint under world point (x, z), or -1 outside it. Turned models
 * (`yaw`) are looked up in their own coordinates.
 */
export function cellAt(p: PlacedFootprint, x: number, z: number): number {
  let lx = x - p.x;
  let lz = z - p.z;
  // Undo the model's turn: Three.js rotation.y by yaw quarter turns maps (x, z) to
  // (x cos + z sin, -x sin + z cos); invert it.
  for (let k = 0; k < ((p.yaw % 4) + 4) % 4; k++) [lx, lz] = [-lz, lx];
  const fp = p.footprint;
  const c = Math.floor((lx - fp.x0) / CELL);
  const r = Math.floor((lz - fp.z0) / CELL);
  if (c < 0 || r < 0 || c >= fp.cols || r >= fp.rows) return -1;
  return r * fp.cols + c;
}

/**
 * Everything that blocks movement, indexed by tile for quick lookups: placed footprints (by every
 * tile they overlap) and posts.
 */
export class Obstacles {
  private readonly byTile = new Map<number, PlacedFootprint[]>();
  private readonly postsByTile = new Map<number, Post[]>();

  readonly width: number;
  readonly height: number;
  readonly tileSize: number;

  constructor(width: number, height: number, tileSize: number) {
    this.width = width;
    this.height = height;
    this.tileSize = tileSize;
  }

  private key(tx: number, ty: number): number {
    return ty * this.width + tx;
  }

  private tilesUnder(x0: number, z0: number, x1: number, z1: number): number[] {
    const s = this.tileSize;
    const out: number[] = [];
    const tx0 = Math.max(0, Math.floor(x0 / s));
    const tx1 = Math.min(this.width - 1, Math.floor(x1 / s));
    const ty0 = Math.max(0, Math.floor(z0 / s));
    const ty1 = Math.min(this.height - 1, Math.floor(z1 / s));
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++) out.push(this.key(tx, ty));
    return out;
  }

  addFootprint(p: PlacedFootprint): void {
    const fp = p.footprint;
    const corners: [number, number][] = [
      [fp.x0, fp.z0],
      [fp.x0 + fp.cols * CELL, fp.z0],
      [fp.x0, fp.z0 + fp.rows * CELL],
      [fp.x0 + fp.cols * CELL, fp.z0 + fp.rows * CELL],
    ];
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (const [cx, cz] of corners) {
      let lx = cx;
      let lz = cz;
      for (let k = 0; k < ((p.yaw % 4) + 4) % 4; k++) [lx, lz] = [lz, -lx];
      minX = Math.min(minX, p.x + lx);
      maxX = Math.max(maxX, p.x + lx);
      minZ = Math.min(minZ, p.z + lz);
      maxZ = Math.max(maxZ, p.z + lz);
    }
    for (const k of this.tilesUnder(minX, minZ, maxX, maxZ)) {
      const list = this.byTile.get(k);
      if (list) list.push(p);
      else this.byTile.set(k, [p]);
    }
  }

  addPost(post: Post): void {
    for (const k of this.tilesUnder(
      post.x - post.r,
      post.z - post.r,
      post.x + post.r,
      post.z + post.r,
    )) {
      const list = this.postsByTile.get(k);
      if (list) list.push(post);
      else this.postsByTile.set(k, [post]);
    }
  }

  /**
   * Whether a circle of radius `r` at (x, z), with its feet at `y`, hits anything that blocks
   * `who` ('walker' or 'vehicle'). Things whose ground is far from `y` (a Building on the ground
   * under a Bridge deck, say) are ignored.
   */
  hits(x: number, z: number, y: number, r: number, who: 'walker' | 'vehicle'): boolean {
    const bit = who === 'walker' ? BLOCK_WALKER : BLOCK_VEHICLE;
    const s = this.tileSize;
    const tx = Math.floor(x / s);
    const ty = Math.floor(z / s);
    const seen = new Set<PlacedFootprint | Post>();
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const k = this.key(tx + dx, ty + dy);
        if (tx + dx < 0 || ty + dy < 0 || tx + dx >= this.width || ty + dy >= this.height) continue;
        for (const p of this.byTile.get(k) ?? []) {
          if (seen.has(p)) continue;
          seen.add(p);
          const ry = y - p.ground;
          if (
            bit === BLOCK_WALKER &&
            p.footprint.hasDeck &&
            p.floors !== false &&
            p.floors !== 'walker'
          ) {
            if (ry < -1.2 || ry > DECK_MAX + 1) continue;
            if (this.deckHits(p, x, z, r, ry)) return true;
            continue;
          }
          if (Math.abs(ry) > 1.2) continue;
          if (this.footprintHits(p, x, z, r, bit)) return true;
        }
        for (const post of this.postsByTile.get(k) ?? []) {
          if (seen.has(post)) continue;
          seen.add(post);
          if (y < post.ground - 1.2 || y > post.ground + post.height) continue;
          const d = Math.hypot(x - post.x, z - post.z);
          if (d < r + post.r) return true;
        }
      }
    return false;
  }

  private footprintHits(p: PlacedFootprint, x: number, z: number, r: number, bit: number): boolean {
    // Sample the circle's centre and eight points round its edge.
    const samples = r <= 0 ? 1 : 9;
    for (let k = 0; k < samples; k++) {
      const a = (k / 8) * Math.PI * 2;
      const sx = k === 0 ? x : x + Math.cos(a) * r;
      const sz = k === 0 ? z : z + Math.sin(a) * r;
      const cell = cellAt(p, sx, sz);
      if (cell >= 0 && (p.footprint.blocks[cell]! & bit & (p.mask ?? 0xff)) !== 0) return true;
    }
    return false;
  }

  /**
   * `footprintHits` for a walker whose feet are `ry` above a model with decks: on a cell whose
   * deck they can step onto, what stands on the deck; on the ground, the model as usual; up on a
   * deck beside a cell with none, anything there taller than a step.
   */
  private deckHits(p: PlacedFootprint, x: number, z: number, r: number, ry: number): boolean {
    const fp = p.footprint;
    const onDeck = (cell: number): boolean =>
      fp.deck[cell]! > 0 && ry >= fp.deck[cell]! - DECK_STEP;
    const samples = r <= 0 ? 1 : 9;
    for (let k = 0; k < samples; k++) {
      const a = (k / 8) * Math.PI * 2;
      const dx = k === 0 ? 0 : Math.cos(a);
      const dz = k === 0 ? 0 : Math.sin(a);
      let cell = cellAt(p, x + dx * r, z + dz * r);
      // On a raised walkway (a deck, or a floor rising to one) the body is tested at part of its
      // radius: the cells are coarse, and a railing poking into the next cell would otherwise
      // leave a narrow bridge a lane too tight to keep to.
      if (cell >= 0 && (onDeck(cell) || fp.floor[cell]! >= 0.12))
        cell = cellAt(p, x + dx * r * DECK_INSET, z + dz * r * DECK_INSET);
      if (cell < 0) continue;
      if (onDeck(cell)) {
        if (fp.deckBlocks[cell]) return true;
      } else if (ry <= 1.2) {
        if ((fp.blocks[cell]! & BLOCK_WALKER & (p.mask ?? 0xff)) !== 0) return true;
      } else if (fp.top[cell]! > ry + STEP_OVER) return true;
    }
    return false;
  }

  /**
   * The highest model floor (platform, kerb, step) at (x, z) no more than `reach` above `y`, as a
   * height in metres, or null when there is none.
   */
  floorAt(
    x: number,
    z: number,
    y: number,
    reach: number,
    who: 'walker' | 'vehicle' = 'vehicle',
  ): number | null {
    const s = this.tileSize;
    const tx = Math.floor(x / s);
    const ty = Math.floor(z / s);
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) return null;
    let best: number | null = null;
    for (const p of this.byTile.get(this.key(tx, ty)) ?? []) {
      if (p.floors === false || Math.abs(p.ground - y) > FLOOR_MAX + 0.6) continue;
      const walkway = p.floors === 'walker';
      if (walkway && who !== 'walker') continue;
      const cell = cellAt(p, x, z);
      if (cell < 0) continue;
      const f = p.footprint.floor[cell]!;
      const h = p.ground + f;
      if (f >= 0.12 && h <= y + reach && (best === null || h > best)) best = h;
      // A deck is stepped onto only from just below it (`DECK_STEP`), not climbed like a
      // platform's edge (`reach` allows up to `FLOOR_STEP` above the feet).
      const d = p.footprint.deck[cell]!;
      const hd = p.ground + d;
      if (d > 0 && hd <= y + reach - FLOOR_STEP + DECK_STEP && (best === null || hd > best))
        best = hd;
    }
    return best;
  }

  /**
   * The height of the tallest thing at (x, z) on any ground (a Building, a tree, a post), or
   * -Infinity: what an aircraft overhead must clear.
   */
  heightAt(x: number, z: number): number {
    const s = this.tileSize;
    const tx = Math.floor(x / s);
    const ty = Math.floor(z / s);
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) return -Infinity;
    let best = -Infinity;
    for (const p of this.byTile.get(this.key(tx, ty)) ?? []) {
      const cell = cellAt(p, x, z);
      if (cell >= 0 && p.footprint.top[cell]! > 0)
        best = Math.max(best, p.ground + p.footprint.top[cell]!);
    }
    for (const post of this.postsByTile.get(this.key(tx, ty)) ?? [])
      if (Math.hypot(x - post.x, z - post.z) < post.r)
        best = Math.max(best, post.ground + post.height);
    return best;
  }

  /** The height of the tallest thing at (x, z) whose ground is near `y`, or -Infinity. */
  topAt(x: number, z: number, y: number): number {
    const s = this.tileSize;
    const tx = Math.floor(x / s);
    const ty = Math.floor(z / s);
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) return -Infinity;
    let best = -Infinity;
    for (const p of this.byTile.get(this.key(tx, ty)) ?? []) {
      if (Math.abs(p.ground - y) > 3) continue;
      const cell = cellAt(p, x, z);
      if (cell >= 0 && p.footprint.top[cell]! > 0)
        best = Math.max(best, p.ground + p.footprint.top[cell]!);
    }
    for (const post of this.postsByTile.get(this.key(tx, ty)) ?? [])
      if (Math.hypot(x - post.x, z - post.z) < post.r)
        best = Math.max(best, post.ground + post.height);
    return best;
  }
}
