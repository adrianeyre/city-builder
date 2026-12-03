/**
 * Sculpting animal bodies as signed distance fields. A body is a list of soft primitives (round
 * cones and ellipsoids) blended together with a smooth minimum, the way a sculptor builds up clay:
 * the barrel, the hindquarters, the shoulder, the neck and the head flow into one another with no
 * seams, which is what makes the silhouettes read as organic rather than as shapes glued together.
 *
 * The field is turned into a mesh with surface nets (one vertex per cell the surface crosses,
 * then pulled exactly onto the surface with Newton steps) and normals from the field's gradient,
 * so the shading is smooth however coarse the cells. Each primitive belongs to a bone, and each
 * vertex is skinned to the bones of the primitives it is near, so the body bends smoothly where
 * the neck meets the chest or the thigh meets the flank. Primitives can also carry a tag (for
 * colour regions such as a white blaze or a pale belly) and a noise bump (for wool).
 */
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Uint16BufferAttribute,
  Vector3,
} from 'three';

export type Vec3 = readonly [number, number, number];

interface PrimBase {
  /** The bone the primitive moves with. */
  readonly bone: string;
  /** Blend radius into what came before (metres); 0 is a hard union. */
  readonly k?: number;
  /** Carve this primitive away instead of adding it. */
  readonly sub?: boolean;
  /** A colour region name, read back by the colouring callback. */
  readonly tag?: string;
  /** Noise displacement amplitude (metres) and feature size (metres), for wool and lumps. */
  readonly bump?: number;
  readonly bumpSize?: number;
}

/** A round cone: a capsule whose radius tapers from `ra` at `a` to `rb` at `b`. */
export interface ConePrim extends PrimBase {
  readonly kind: 'cone';
  readonly a: Vec3;
  readonly b: Vec3;
  readonly ra: number;
  readonly rb: number;
  /** Squash across the body (x) to make deep, narrow necks and faces; 1 is round. */
  readonly sx?: number;
}

/** An ellipsoid, optionally turned (Euler XYZ, radians). */
export interface EllPrim extends PrimBase {
  readonly kind: 'ell';
  readonly c: Vec3;
  readonly r: Vec3;
  readonly rot?: Vec3;
}

export type Prim = ConePrim | EllPrim;

export function cone(
  bone: string,
  a: Vec3,
  b: Vec3,
  ra: number,
  rb: number,
  extra: Partial<Omit<ConePrim, 'kind' | 'a' | 'b' | 'ra' | 'rb' | 'bone'>> = {},
): ConePrim {
  return { kind: 'cone', bone, a, b, ra, rb, ...extra };
}

export function ell(
  bone: string,
  c: Vec3,
  r: Vec3,
  extra: Partial<Omit<EllPrim, 'kind' | 'c' | 'r' | 'bone'>> = {},
): EllPrim {
  return { kind: 'ell', bone, c, r, ...extra };
}

/** The same primitive on the other side of the body: x negated and the bone renamed. */
export function mirrorPrim(p: Prim, rename: (bone: string) => string): Prim {
  const m = (v: Vec3): Vec3 => [-v[0], v[1], v[2]];
  if (p.kind === 'cone') return { ...p, a: m(p.a), b: m(p.b), bone: rename(p.bone) };
  const rot = p.rot;
  return {
    ...p,
    c: m(p.c),
    bone: rename(p.bone),
    ...(rot ? { rot: [rot[0], -rot[1], -rot[2]] as Vec3 } : {}),
  };
}

/** Swaps a trailing `L` for `R` in a bone name (and back). */
export function swapSide(bone: string): string {
  if (bone.endsWith('L')) return `${bone.slice(0, -1)}R`;
  if (bone.endsWith('R')) return `${bone.slice(0, -1)}L`;
  return bone;
}

/** Adds the mirror image of every primitive that is off the midline. */
export function withMirrors(prims: readonly Prim[]): Prim[] {
  const out: Prim[] = [];
  for (const p of prims) {
    out.push(p);
    const x = p.kind === 'cone' ? Math.max(Math.abs(p.a[0]), Math.abs(p.b[0])) : Math.abs(p.c[0]);
    if (x > 1e-4) out.push(mirrorPrim(p, swapSide));
  }
  return out;
}

// --- Evaluation ---------------------------------------------------------------------------------

interface Compiled {
  readonly dist: (x: number, y: number, z: number) => number;
  readonly min: [number, number, number];
  readonly max: [number, number, number];
  readonly k: number;
  readonly sub: boolean;
  readonly bone: string;
  readonly tag: string;
}

function smin(a: number, b: number, k: number): number {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

function hash3(i: number, j: number, k: number): number {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in [-1, 1]. */
export function noise3(x: number, y: number, z: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const fx = x - i;
  const fy = y - j;
  const fz = z - k;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
  const x00 = lerp(hash3(i, j, k), hash3(i + 1, j, k), u);
  const x10 = lerp(hash3(i, j + 1, k), hash3(i + 1, j + 1, k), u);
  const x01 = lerp(hash3(i, j, k + 1), hash3(i + 1, j, k + 1), u);
  const x11 = lerp(hash3(i, j + 1, k + 1), hash3(i + 1, j + 1, k + 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w) * 2 - 1;
}

function compileCone(p: ConePrim): (x: number, y: number, z: number) => number {
  const [ax, ay, az] = p.a;
  const bax = p.b[0] - ax;
  const bay = p.b[1] - ay;
  const baz = p.b[2] - az;
  const l2 = Math.max(1e-9, bax * bax + bay * bay + baz * baz);
  const rr = p.ra - p.rb;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const r1 = p.ra;
  const r2 = p.rb;
  const sx = p.sx ?? 1;
  const cx = (p.a[0] + p.b[0]) / 2;
  return (x0, y, z) => {
    const x = sx === 1 ? x0 : cx + (x0 - cx) / sx;
    const pax = x - ax;
    const pay = y - ay;
    const paz = z - az;
    const yy = pax * bax + pay * bay + paz * baz;
    const zz = yy - l2;
    const qx = pax * l2 - bax * yy;
    const qy = pay * l2 - bay * yy;
    const qz = paz * l2 - baz * yy;
    const x2 = qx * qx + qy * qy + qz * qz;
    const y2 = yy * yy * l2;
    const z2 = zz * zz * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    let d: number;
    if (Math.sign(zz) * a2 * z2 > k) d = Math.sqrt(x2 + z2) * il2 - r2;
    else if (Math.sign(yy) * a2 * y2 < k) d = Math.sqrt(x2 + y2) * il2 - r1;
    else d = (Math.sqrt(Math.max(0, x2 * a2 * il2)) + yy * rr) * il2 - r1;
    return sx < 1 ? d * sx : d;
  };
}

/** Rotation matrix (row-major) for Euler XYZ, as three.js composes it. */
function eulerMatrix(rot: Vec3): number[] {
  const [a, b, c] = rot;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const cb = Math.cos(b);
  const sb = Math.sin(b);
  const cc = Math.cos(c);
  const sc = Math.sin(c);
  return [
    cb * cc,
    -cb * sc,
    sb,
    ca * sc + sa * sb * cc,
    ca * cc - sa * sb * sc,
    -sa * cb,
    sa * sc - ca * sb * cc,
    sa * cc + ca * sb * sc,
    ca * cb,
  ];
}

function compileEll(p: EllPrim): (x: number, y: number, z: number) => number {
  const [cx, cy, cz] = p.c;
  const [rx, ry, rz] = p.r;
  const m = p.rot ? eulerMatrix(p.rot) : null;
  return (x, y, z) => {
    let px = x - cx;
    let py = y - cy;
    let pz = z - cz;
    if (m) {
      // Local = transpose(M) * p.
      const lx = m[0]! * px + m[3]! * py + m[6]! * pz;
      const ly = m[1]! * px + m[4]! * py + m[7]! * pz;
      const lz = m[2]! * px + m[5]! * py + m[8]! * pz;
      px = lx;
      py = ly;
      pz = lz;
    }
    const ax = px / rx;
    const ay = py / ry;
    const az = pz / rz;
    const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    const bx = px / (rx * rx);
    const by = py / (ry * ry);
    const bz = pz / (rz * rz);
    const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
    if (k1 < 1e-9) return -Math.min(rx, ry, rz);
    return (k0 * (k0 - 1)) / k1;
  };
}

function compile(p: Prim): Compiled {
  const base = p.kind === 'cone' ? compileCone(p) : compileEll(p);
  const bump = p.bump ?? 0;
  const freq = 1 / (p.bumpSize ?? 0.05);
  const dist =
    bump > 0
      ? (x: number, y: number, z: number): number =>
          base(x, y, z) - bump * (0.5 + 0.5 * noise3(x * freq, y * freq, z * freq))
      : base;
  const k = p.k ?? 0;
  let min: [number, number, number];
  let max: [number, number, number];
  if (p.kind === 'cone') {
    const r = Math.max(p.ra, p.rb);
    min = [
      Math.min(p.a[0], p.b[0]) - r,
      Math.min(p.a[1], p.b[1]) - r,
      Math.min(p.a[2], p.b[2]) - r,
    ];
    max = [
      Math.max(p.a[0], p.b[0]) + r,
      Math.max(p.a[1], p.b[1]) + r,
      Math.max(p.a[2], p.b[2]) + r,
    ];
  } else {
    const r = p.rot ? Math.max(...p.r) : 0;
    const e = p.rot ? [r, r, r] : p.r;
    min = [p.c[0] - e[0]!, p.c[1] - e[1]!, p.c[2] - e[2]!];
    max = [p.c[0] + e[0]!, p.c[1] + e[1]!, p.c[2] + e[2]!];
  }
  // Generous: the blend only stops mattering well past k, and the estimates are not exact.
  const pad = 2 * k + bump + 0.02;
  for (let i = 0; i < 3; i++) {
    min[i] = min[i]! - pad;
    max[i] = max[i]! + pad;
  }
  return { dist, min, max, k, sub: p.sub === true, bone: p.bone, tag: p.tag ?? '' };
}

/** A compiled field: its distance function and bounds. */
export interface Field {
  readonly prims: readonly Compiled[];
  readonly min: Vec3;
  readonly max: Vec3;
  distance(x: number, y: number, z: number): number;
}

export function compileField(prims: readonly Prim[]): Field {
  const compiled = prims.map(compile);
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const c of compiled) {
    if (c.sub) continue;
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i]!, c.min[i]!);
      max[i] = Math.max(max[i]!, c.max[i]!);
    }
  }
  return {
    prims: compiled,
    min,
    max,
    distance(x, y, z) {
      let d = 1e9;
      // No culling here: the distance estimates are not exact, so skipping a primitive outside
      // its box leaves small steps in the field that show as dents in the shading.
      for (const c of compiled) {
        const di = c.dist(x, y, z);
        d = c.sub ? smax(d, -di, c.k) : smin(d, di, c.k);
      }
      return d;
    },
  };
}

/**
 * The surface point found by marching from `from` along `dir` (which should start outside the
 * body and point into it). Used to seat eyes, nostrils and ears exactly on the skin.
 */
export function surfacePoint(field: Field, from: Vec3, dir: Vec3, maxDistance = 2): Vector3 {
  const d = new Vector3(...dir).normalize();
  const p = new Vector3(...from);
  let travelled = 0;
  for (let i = 0; i < 200 && travelled < maxDistance; i++) {
    const dist = field.distance(p.x, p.y, p.z);
    if (Math.abs(dist) < 1e-4) break;
    const step = Math.max(Math.min(dist, 0.05), -0.05) * 0.8;
    p.addScaledVector(d, step);
    travelled += Math.abs(step);
  }
  return p;
}

/** The field's outward normal at a point. */
export function fieldNormal(field: Field, p: Vector3, h = 1e-3): Vector3 {
  const f = (x: number, y: number, z: number): number => field.distance(x, y, z);
  return new Vector3(
    f(p.x + h, p.y, p.z) - f(p.x - h, p.y, p.z),
    f(p.x, p.y + h, p.z) - f(p.x, p.y - h, p.z),
    f(p.x, p.y, p.z + h) - f(p.x, p.y, p.z - h),
  ).normalize();
}

// --- Meshing ------------------------------------------------------------------------------------

/** What a colouring callback knows about a vertex. */
export interface VertexInfo {
  readonly p: Vector3;
  readonly n: Vector3;
  /** How much the vertex belongs to primitives with this tag, 0..1. */
  w(tag: string): number;
}

export interface SdfMeshOptions {
  /** Cell size in metres; triangles scale as (area / cell²) × 2. */
  readonly cell: number;
  /** Bone names, in skeleton order. */
  readonly bones: readonly string[];
  /** Skin falloff distance (metres): how far a bone's influence spreads past its primitives. */
  readonly soft?: number;
  /** Colour falloff for tags (metres). */
  readonly tagSoft?: number;
  /** Vertex colour (linear). */
  readonly colour: (v: VertexInfo) => Color;
  /** Pattern amount 0..1 for the patterned coat shader. */
  readonly pattern?: (v: VertexInfo) => number;
  /** Keep only the part of the surface where this is true (for splitting a body by region). */
  readonly keep?: (p: Vector3) => boolean;
}

const CORNERS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [1, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
];
const EDGES: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

/**
 * Meshes a field with surface nets and skins and colours it. The geometry carries `position`,
 * `normal`, `color`, `uv` (unused, zero), `skinIndex`, `skinWeight` and `pat`.
 */
export function meshField(field: Field, opts: SdfMeshOptions): BufferGeometry {
  const cell = opts.cell;
  const pad = cell * 2;
  const ox = field.min[0] - pad;
  const oy = field.min[1] - pad;
  const oz = field.min[2] - pad;
  const nx = Math.ceil((field.max[0] + pad - ox) / cell) + 1;
  const ny = Math.ceil((field.max[1] + pad - oy) / cell) + 1;
  const nz = Math.ceil((field.max[2] + pad - oz) / cell) + 1;
  const values = new Float32Array(nx * ny * nz).fill(1e9);
  const at = (i: number, j: number, k: number): number => i + nx * (j + ny * k);

  // Fill the grid primitive by primitive, in order, over each one's bounds only.
  for (const c of field.prims) {
    const i0 = Math.max(0, Math.floor((c.min[0] - ox) / cell));
    const j0 = Math.max(0, Math.floor((c.min[1] - oy) / cell));
    const k0 = Math.max(0, Math.floor((c.min[2] - oz) / cell));
    const i1 = Math.min(nx - 1, Math.ceil((c.max[0] - ox) / cell));
    const j1 = Math.min(ny - 1, Math.ceil((c.max[1] - oy) / cell));
    const k1 = Math.min(nz - 1, Math.ceil((c.max[2] - oz) / cell));
    for (let k = k0; k <= k1; k++) {
      const z = oz + k * cell;
      if (z < c.min[2] || z > c.max[2]) continue;
      for (let j = j0; j <= j1; j++) {
        const y = oy + j * cell;
        if (y < c.min[1] || y > c.max[1]) continue;
        for (let i = i0; i <= i1; i++) {
          const x = ox + i * cell;
          if (x < c.min[0] || x > c.max[0]) continue;
          const idx = at(i, j, k);
          const di = c.dist(x, y, z);
          const d = values[idx]!;
          values[idx] = c.sub ? smax(d, -di, c.k) : smin(d, di, c.k);
        }
      }
    }
  }

  // The fill above skips primitives outside their boxes, which is cheap but not exact; near the
  // surface (where it matters) recompute exactly. Far out, the skipped terms cannot change a sign.
  let maxK = 0;
  for (const c of field.prims) maxK = Math.max(maxK, c.k);
  const band = maxK * 0.3 + cell * 3;
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const idx = at(i, j, k);
        if (values[idx]! < band)
          values[idx] = field.distance(ox + i * cell, oy + j * cell, oz + k * cell);
      }
    }
  }

  // One vertex per cell the surface passes through.
  const cx = nx - 1;
  const cy = ny - 1;
  const cz = nz - 1;
  const cellVertex = new Int32Array(cx * cy * cz).fill(-1);
  const cellAt = (i: number, j: number, k: number): number => i + cx * (j + cy * k);
  const pos: number[] = [];
  const corner = new Float32Array(8);
  for (let k = 0; k < cz; k++) {
    for (let j = 0; j < cy; j++) {
      for (let i = 0; i < cx; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const o = CORNERS[c]!;
          const v = values[at(i + o[0], j + o[1], k + o[2])]!;
          corner[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let count = 0;
        for (const [a, b] of EDGES) {
          const va = corner[a]!;
          const vb = corner[b]!;
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          const oa = CORNERS[a]!;
          const ob = CORNERS[b]!;
          sx += oa[0] + (ob[0] - oa[0]) * t;
          sy += oa[1] + (ob[1] - oa[1]) * t;
          sz += oa[2] + (ob[2] - oa[2]) * t;
          count++;
        }
        cellVertex[cellAt(i, j, k)] = pos.length / 3;
        pos.push(
          ox + (i + sx / count) * cell,
          oy + (j + sy / count) * cell,
          oz + (k + sz / count) * cell,
        );
      }
    }
  }

  // Pull every vertex exactly onto the surface.
  const h = cell * 0.05;
  const f = (x: number, y: number, z: number): number => field.distance(x, y, z);
  const normals = new Float32Array(pos.length);
  for (let v = 0; v < pos.length; v += 3) {
    const x0 = pos[v]!;
    const y0 = pos[v + 1]!;
    const z0 = pos[v + 2]!;
    let x = x0;
    let y = y0;
    let z = z0;
    for (let it = 0; it < 3; it++) {
      const d = f(x, y, z);
      const gx = (f(x + h, y, z) - f(x - h, y, z)) / (2 * h);
      const gy = (f(x, y + h, z) - f(x, y - h, z)) / (2 * h);
      const gz = (f(x, y, z + h) - f(x, y, z - h)) / (2 * h);
      const g2 = gx * gx + gy * gy + gz * gz;
      if (g2 < 1e-8) break;
      const step = Math.max(-cell, Math.min(cell, d)) / g2;
      x -= gx * step;
      y -= gy * step;
      z -= gz * step;
      // Stay near the cell: in a tight crease a full step can jump to the far wall and fold.
      const ddx = x - x0;
      const ddy = y - y0;
      const ddz = z - z0;
      const moved = Math.hypot(ddx, ddy, ddz);
      const limit = cell * 0.6;
      if (moved > limit) {
        x = x0 + (ddx * limit) / moved;
        y = y0 + (ddy * limit) / moved;
        z = z0 + (ddz * limit) / moved;
        break;
      }
      if (Math.abs(d) < 1e-5) break;
    }
    pos[v] = x;
    pos[v + 1] = y;
    pos[v + 2] = z;
    const gx = f(x + h, y, z) - f(x - h, y, z);
    const gy = f(x, y + h, z) - f(x, y - h, z);
    const gz = f(x, y, z + h) - f(x, y, z - h);
    const g = Math.hypot(gx, gy, gz) || 1;
    normals[v] = gx / g;
    normals[v + 1] = gy / g;
    normals[v + 2] = gz / g;
  }

  // A quad across every grid edge the surface crosses, wound to face outwards.
  const index: number[] = [];
  const quad = (
    a: number,
    b: number,
    c: number,
    d: number,
    axis: number,
    outward: number,
  ): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    const P = (n: number, o: number): number => pos[n * 3 + o]!;
    // Normal of the quad from its diagonals.
    const d1 = [P(c, 0) - P(a, 0), P(c, 1) - P(a, 1), P(c, 2) - P(a, 2)];
    const d2 = [P(d, 0) - P(b, 0), P(d, 1) - P(b, 1), P(d, 2) - P(b, 2)];
    const n = [
      d1[1]! * d2[2]! - d1[2]! * d2[1]!,
      d1[2]! * d2[0]! - d1[0]! * d2[2]!,
      d1[0]! * d2[1]! - d1[1]! * d2[0]!,
    ];
    let q = [a, b, c, d];
    if (n[axis]! * outward < 0) q = [a, d, c, b];
    const [q0, q1, q2, q3] = q as [number, number, number, number];
    const l02 =
      (P(q0, 0) - P(q2, 0)) ** 2 + (P(q0, 1) - P(q2, 1)) ** 2 + (P(q0, 2) - P(q2, 2)) ** 2;
    const l13 =
      (P(q1, 0) - P(q3, 0)) ** 2 + (P(q1, 1) - P(q3, 1)) ** 2 + (P(q1, 2) - P(q3, 2)) ** 2;
    if (l02 <= l13) index.push(q0, q1, q2, q0, q2, q3);
    else index.push(q0, q1, q3, q1, q2, q3);
  };
  for (let k = 1; k < cz; k++) {
    for (let j = 1; j < cy; j++) {
      for (let i = 0; i < cx; i++) {
        const a = values[at(i, j, k)]!;
        const b = values[at(i + 1, j, k)]!;
        if (a < 0 === b < 0) continue;
        quad(
          cellVertex[cellAt(i, j - 1, k - 1)]!,
          cellVertex[cellAt(i, j, k - 1)]!,
          cellVertex[cellAt(i, j, k)]!,
          cellVertex[cellAt(i, j - 1, k)]!,
          0,
          a < 0 ? 1 : -1,
        );
      }
    }
  }
  for (let k = 1; k < cz; k++) {
    for (let j = 0; j < cy; j++) {
      for (let i = 1; i < cx; i++) {
        const a = values[at(i, j, k)]!;
        const b = values[at(i, j + 1, k)]!;
        if (a < 0 === b < 0) continue;
        quad(
          cellVertex[cellAt(i - 1, j, k - 1)]!,
          cellVertex[cellAt(i, j, k - 1)]!,
          cellVertex[cellAt(i, j, k)]!,
          cellVertex[cellAt(i - 1, j, k)]!,
          1,
          a < 0 ? 1 : -1,
        );
      }
    }
  }
  for (let k = 0; k < cz; k++) {
    for (let j = 1; j < cy; j++) {
      for (let i = 1; i < cx; i++) {
        const a = values[at(i, j, k)]!;
        const b = values[at(i, j, k + 1)]!;
        if (a < 0 === b < 0) continue;
        quad(
          cellVertex[cellAt(i - 1, j - 1, k)]!,
          cellVertex[cellAt(i, j - 1, k)]!,
          cellVertex[cellAt(i, j, k)]!,
          cellVertex[cellAt(i - 1, j, k)]!,
          2,
          a < 0 ? 1 : -1,
        );
      }
    }
  }

  return finishField(field, pos, normals, index, opts);
}

/** Skins, colours and packs the meshed surface, dropping unused vertices. */
function finishField(
  field: Field,
  pos: number[],
  normals: Float32Array,
  index: number[],
  opts: SdfMeshOptions,
): BufferGeometry {
  const vertexCount = pos.length / 3;
  const keepVertex = new Uint8Array(vertexCount);
  const p = new Vector3();
  if (opts.keep) {
    for (let v = 0; v < vertexCount; v++) {
      p.set(pos[v * 3]!, pos[v * 3 + 1]!, pos[v * 3 + 2]!);
      keepVertex[v] = opts.keep(p) ? 1 : 0;
    }
  } else keepVertex.fill(1);
  const used = new Int32Array(vertexCount).fill(-1);
  const tris: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]!;
    const b = index[t + 1]!;
    const c = index[t + 2]!;
    if (!keepVertex[a] && !keepVertex[b] && !keepVertex[c]) continue;
    tris.push(a, b, c);
  }
  const order: number[] = [];
  for (const v of tris) {
    if (used[v] === -1) {
      used[v] = order.length;
      order.push(v);
    }
  }
  const n = order.length;
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const color = new Float32Array(n * 3);
  const pat = new Float32Array(n);
  const skinIndex = new Uint16Array(n * 4);
  const skinWeight = new Float32Array(n * 4);
  const boneIndex = new Map(opts.bones.map((b, i) => [b, i]));
  const soft = opts.soft ?? opts.cell * 2;
  const tagSoft = opts.tagSoft ?? opts.cell * 0.8;
  const boneW = new Float32Array(opts.bones.length);
  const tagW = new Map<string, number>();
  const nv = new Vector3();
  let tagTotal = 0;
  const info: VertexInfo = {
    p,
    n: nv,
    w: (tag) => (tagTotal > 0 ? (tagW.get(tag) ?? 0) / tagTotal : 0),
  };
  for (let o = 0; o < n; o++) {
    const v = order[o]!;
    p.set(pos[v * 3]!, pos[v * 3 + 1]!, pos[v * 3 + 2]!);
    nv.set(normals[v * 3]!, normals[v * 3 + 1]!, normals[v * 3 + 2]!);
    position.set([p.x, p.y, p.z], o * 3);
    normal.set([nv.x, nv.y, nv.z], o * 3);
    boneW.fill(0);
    tagW.clear();
    tagTotal = 0;
    for (const c of field.prims) {
      if (c.sub) continue;
      const di = Math.max(0, c.dist(p.x, p.y, p.z));
      const bi = boneIndex.get(c.bone);
      if (bi === undefined) throw new Error(`unknown bone ${c.bone}`);
      boneW[bi] = boneW[bi]! + Math.exp(-di / soft);
      const tw = Math.exp(-di / tagSoft);
      tagW.set(c.tag, (tagW.get(c.tag) ?? 0) + tw);
      tagTotal += tw;
    }
    writeSkin(boneW, skinIndex, skinWeight, o);
    const col = opts.colour(info);
    color.set([col.r, col.g, col.b], o * 3);
    pat[o] = opts.pattern ? opts.pattern(info) : 0;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(color, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array(n * 2), 2));
  geometry.setAttribute('pat', new Float32BufferAttribute(pat, 1));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(skinWeight, 4));
  geometry.setIndex(tris.map((v) => used[v]!));
  return geometry;
}

/** Keeps the four strongest bone weights, normalised, at vertex `o`. */
export function writeSkin(
  boneW: Float32Array,
  skinIndex: Uint16Array,
  skinWeight: Float32Array,
  o: number,
): void {
  const best: Array<[number, number]> = [];
  for (let b = 0; b < boneW.length; b++) {
    const w = boneW[b]!;
    if (w <= 1e-4) continue;
    best.push([b, w]);
  }
  best.sort((x, y) => y[1] - x[1]);
  const top = best.slice(0, 4);
  // Drop the faint tail so a bone's reach ends rather than fades for ever.
  const lead = top[0]?.[1] ?? 1;
  const kept = top.filter(([, w]) => w > lead * 0.04);
  const total = kept.reduce((s, [, w]) => s + w, 0) || 1;
  for (let s = 0; s < 4; s++) {
    const e = kept[s];
    skinIndex[o * 4 + s] = e ? e[0] : 0;
    skinWeight[o * 4 + s] = e ? e[1] / total : s === 0 && kept.length === 0 ? 1 : 0;
  }
}
