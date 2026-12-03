/**
 * Lofted parts for the fauna: smooth tubes swept along a curve through a few stations, each with
 * its own cross-section (width, height above and below the spine, squareness and cup). Lower legs,
 * tails, ears, beaks, fish bodies and fins are lofts: they are thin or flat, so a sculpted field
 * would need tiny cells to hold them, while a loft holds them crisply with few triangles.
 *
 * Every part leaves here with the same attributes as the sculpted bodies (`position`, `normal`,
 * `color`, `uv`, `pat`, `skinIndex`, `skinWeight`) so the parts of one material merge into one
 * skinned mesh. A loft is skinned along its length: each bone takes over at a point along it, with
 * a soft blend either side, so a tail or a fish's body bends smoothly through its joints.
 */
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Matrix4,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import type { Vec3 } from './sdf';

/** One cross-section along a loft. */
export interface Station {
  /** Centre of the section. */
  readonly p: Vec3;
  /** Half-width across the side direction. */
  readonly w: number;
  /** Half-height above the spine (along the section's up), and below it (default `h`). */
  readonly h: number;
  readonly hb?: number;
  /** Superellipse exponent: 2 is an ellipse, higher is boxier, below 2 is pinched. */
  readonly sq?: number;
  /** Bends the section into a cup (positive curls the edges up). */
  readonly cup?: number;
}

export interface SkinAlong {
  /** Bone indices, in order along the loft. */
  readonly bones: readonly number[];
  /** Where each bone takes over, 0..1 along the loft (the first is ignored). */
  readonly at: readonly number[];
  /** Half-width of the blend around each change-over (0..1 of the length). */
  readonly blend?: number;
}

export interface LoftOptions {
  readonly radial?: number;
  readonly steps?: number;
  readonly capStart?: boolean;
  readonly capEnd?: boolean;
  /** Reference side direction; the section's width lies along it. Default +x. */
  readonly side?: Vec3;
  /** Vertex colour (linear): fixed, or from position along (0..1), around (0..1, 0 = up) and point. */
  readonly colour: Color | ((along: number, around: number, p: Vector3) => Color);
  readonly skin: number | SkinAlong;
  readonly pattern?: number;
  /** Repeats of the uv along and around. */
  readonly uvScale?: readonly [number, number];
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

interface Sample {
  p: Vector3;
  w: number;
  h: number;
  hb: number;
  sq: number;
  cup: number;
}

function interpolate(stations: readonly Station[], steps: number): Sample[] {
  const out: Sample[] = [];
  const n = stations.length;
  const S = (i: number): Station => stations[Math.max(0, Math.min(n - 1, i))]!;
  for (let i = 0; i < n - 1; i++) {
    const a = S(i - 1);
    const b = S(i);
    const c = S(i + 1);
    const d = S(i + 2);
    const last = i === n - 2;
    for (let s = 0; s < steps + (last ? 1 : 0); s++) {
      const t = s / steps;
      const f = (k: (st: Station) => number): number => catmull(k(a), k(b), k(c), k(d), t);
      out.push({
        p: new Vector3(
          f((x) => x.p[0]),
          f((x) => x.p[1]),
          f((x) => x.p[2]),
        ),
        w: Math.max(
          1e-4,
          f((x) => x.w),
        ),
        h: Math.max(
          1e-4,
          f((x) => x.h),
        ),
        hb: Math.max(
          1e-4,
          f((x) => x.hb ?? x.h),
        ),
        sq: f((x) => x.sq ?? 2),
        cup: f((x) => x.cup ?? 0),
      });
    }
  }
  return out;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Skin weights for a point `t` (0..1) along a skinned chain: bone index → weight. */
export function chainWeights(skin: SkinAlong, t: number): Map<number, number> {
  const blend = skin.blend ?? 0.06;
  const w = new Map<number, number>();
  // The share of each bone is the step up at its change-over minus the next bone's step up.
  let prev = 1;
  for (let i = skin.bones.length - 1; i >= 0; i--) {
    const at = i === 0 ? -1 : skin.at[i]!;
    const share = i === 0 ? 1 : smoothstep(at - blend, at + blend, t);
    const own = Math.max(0, Math.min(prev, share));
    const bi = skin.bones[i]!;
    w.set(bi, (w.get(bi) ?? 0) + own);
    prev -= own;
    if (prev <= 0) break;
  }
  return w;
}

/** Adds skin, colour, uv and pattern attributes to a plain geometry so it can join a merge. */
export function finishPart(
  geometry: BufferGeometry,
  colour: Color | ((p: Vector3, n: Vector3, i: number) => Color),
  skin: number | ((p: Vector3, i: number) => Map<number, number>),
  pattern = 0,
): BufferGeometry {
  const g = geometry.index ? geometry : indexed(geometry);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const nrm = g.getAttribute('normal');
  const count = pos.count;
  const color = new Float32Array(count * 3);
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  const p = new Vector3();
  const n = new Vector3();
  for (let i = 0; i < count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nrm, i);
    const c = typeof colour === 'function' ? colour(p, n, i) : colour;
    color.set([c.r, c.g, c.b], i * 3);
    if (typeof skin === 'number') {
      skinIndex[i * 4] = skin;
      skinWeight[i * 4] = 1;
    } else {
      const entries = [...skin(p, i).entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const total = entries.reduce((s, [, w]) => s + w, 0) || 1;
      entries.forEach(([b, w], s) => {
        skinIndex[i * 4 + s] = b;
        skinWeight[i * 4 + s] = w / total;
      });
      if (entries.length === 0) skinWeight[i * 4] = 1;
    }
  }
  g.setAttribute('color', new Float32BufferAttribute(color, 3));
  if (!g.getAttribute('uv'))
    g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(count * 2), 2));
  g.setAttribute('pat', new Float32BufferAttribute(new Float32Array(count).fill(pattern), 1));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndex, 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(skinWeight, 4));
  for (const name of Object.keys(g.attributes)) {
    if (!KEEP.has(name)) g.deleteAttribute(name);
  }
  return g;
}

const KEEP = new Set(['position', 'normal', 'color', 'uv', 'pat', 'skinIndex', 'skinWeight']);

function indexed(geometry: BufferGeometry): BufferGeometry {
  const count = geometry.getAttribute('position').count;
  geometry.setIndex([...Array(count).keys()]);
  return geometry;
}

/** A tube swept through `stations`, skinned along its length. */
export function loft(stations: readonly Station[], opts: LoftOptions): BufferGeometry {
  const radial = opts.radial ?? 12;
  const steps = opts.steps ?? 4;
  const samples = interpolate(stations, steps);
  const rings = samples.length;
  const sideRef = new Vector3(...(opts.side ?? [1, 0, 0]));
  const cols = radial + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const along: number[] = [];
  const around: number[] = [];
  // Arc length for an even `along`.
  const lengths = [0];
  for (let r = 1; r < rings; r++) {
    lengths.push(lengths[r - 1]! + samples[r]!.p.distanceTo(samples[r - 1]!.p));
  }
  const total = lengths[rings - 1]! || 1;
  const [uRep, vRep] = opts.uvScale ?? [1, 1];
  const tangent = new Vector3();
  const side = new Vector3();
  const up = new Vector3();
  for (let r = 0; r < rings; r++) {
    const s = samples[r]!;
    const prev = samples[Math.max(0, r - 1)]!.p;
    const next = samples[Math.min(rings - 1, r + 1)]!.p;
    tangent.subVectors(next, prev).normalize();
    side.copy(sideRef).addScaledVector(tangent, -sideRef.dot(tangent));
    if (side.lengthSq() < 1e-6) side.set(0, 0, 1).addScaledVector(tangent, -tangent.z);
    side.normalize();
    up.crossVectors(tangent, side).normalize();
    for (let c = 0; c < cols; c++) {
      const a = (c / radial) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const e = 2 / s.sq;
      const x = Math.sign(sa) * Math.abs(sa) ** e;
      const y0 = Math.sign(ca) * Math.abs(ca) ** e;
      const y = (y0 >= 0 ? y0 * s.h : y0 * s.hb) + s.cup * x * x * s.h;
      const px = s.p.x + side.x * x * s.w + up.x * y;
      const py = s.p.y + side.y * x * s.w + up.y * y;
      const pz = s.p.z + side.z * x * s.w + up.z * y;
      positions.push(px, py, pz);
      const t = lengths[r]! / total;
      uvs.push(t * uRep, (c / radial) * vRep);
      along.push(t);
      around.push(c / radial);
    }
  }
  const index: number[] = [];
  for (let r = 0; r < rings - 1; r++) {
    for (let c = 0; c < radial; c++) {
      const a = r * cols + c;
      const b = a + cols;
      // Wound so the outside faces out: (side, up, along) is right-handed.
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const capAt = (r: number, flip: boolean): void => {
    const s = samples[r]!;
    const centre = positions.length / 3;
    positions.push(s.p.x, s.p.y, s.p.z);
    const t = r === 0 ? 0 : 1;
    uvs.push(t * uRep, 0);
    along.push(t);
    around.push(0);
    for (let c = 0; c < radial; c++) {
      const a = r * cols + c;
      if (flip) index.push(centre, a + 1, a);
      else index.push(centre, a, a + 1);
    }
  };
  if (opts.capStart) capAt(0, false);
  if (opts.capEnd) capAt(rings - 1, true);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  weldSeam(g, rings, cols);
  const skin = opts.skin;
  const colour = opts.colour;
  return finishPart(
    g,
    typeof colour === 'function' ? (p, _n, i) => colour(along[i]!, around[i]!, p) : colour,
    typeof skin === 'number' ? skin : (_p, i) => chainWeights(skin, along[i]!),
    opts.pattern ?? 0,
  );
}

/** Averages the normals of the duplicated seam column so the tube shades without a line. */
function weldSeam(g: BufferGeometry, rings: number, cols: number): void {
  const n = g.getAttribute('normal');
  const v = new Vector3();
  const w = new Vector3();
  for (let r = 0; r < rings; r++) {
    const a = r * cols;
    const b = a + cols - 1;
    v.fromBufferAttribute(n, a);
    w.fromBufferAttribute(n, b);
    v.add(w).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
  n.needsUpdate = true;
}

/** Moves a finished part (positions and normals). */
export function transformPart(g: BufferGeometry, m: Matrix4): BufferGeometry {
  g.applyMatrix4(m);
  return g;
}

/** A smooth ellipsoid (for eyes, pads and the like), as a lofted tube with closed ends. */
export function blob(
  centre: Vec3,
  radii: Vec3,
  colour: Color,
  bone: number,
  segments = 12,
  axis: Vec3 = [0, 0, 1],
): BufferGeometry {
  const stations: Station[] = [];
  const ax = new Vector3(...axis).normalize();
  const rings = Math.max(4, Math.round(segments / 2));
  for (let i = 0; i <= rings; i++) {
    const a = (i / rings) * Math.PI;
    const t = -Math.cos(a);
    const r = Math.max(1e-3, Math.sin(a));
    stations.push({
      p: [
        centre[0] + ax.x * t * radii[2],
        centre[1] + ax.y * t * radii[2],
        centre[2] + ax.z * t * radii[2],
      ],
      w: radii[0] * r,
      h: radii[1] * r,
    });
  }
  return loft(stations, {
    radial: segments,
    steps: 2,
    capStart: true,
    capEnd: true,
    colour,
    skin: bone,
  });
}
