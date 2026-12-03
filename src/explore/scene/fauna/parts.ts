/**
 * Small parts shared by several animals: eyes with a catchlight, lofted lower legs, hooves and
 * paws, ears, and straps or cloths draped over a sculpted body (a horse's bridle and saddle cloth).
 * Each takes the body's distance field where it needs to sit on the skin, so an eye is seated in
 * its socket and a strap hugs the face whatever the head's shape.
 */
import { BufferGeometry, type Color, Float32BufferAttribute, Vector3 } from 'three';
import { blob, finishPart, loft, type Station } from './loft';
import { fieldNormal, surfacePoint, type Field, type Vec3 } from './sdf';

export interface EyeParts {
  readonly eye: BufferGeometry;
  readonly glint: BufferGeometry;
  /** A soft lid round the eye, in the given skin colour (goes with the coat). */
  readonly lid: BufferGeometry;
}

/**
 * An eye seated on the surface: found by marching from `outside` towards `inside`, sunk a little
 * into the skin, with a catchlight towards the front and top.
 */
export function eye(
  field: Field,
  outside: Vec3,
  inside: Vec3,
  radius: number,
  bone: number,
  colour: Color,
  forward: Vec3 = [0, 0.3, 1],
  lidColour: Color = colour,
): EyeParts {
  const dir: Vec3 = [inside[0] - outside[0], inside[1] - outside[1], inside[2] - outside[2]];
  const hit = surfacePoint(field, outside, dir, 3);
  const n = fieldNormal(field, hit);
  const c = hit.clone().addScaledVector(n, -radius * 0.3);
  const eyeGeo = blob([c.x, c.y, c.z], [radius, radius, radius], colour, bone, 14, [n.x, n.y, n.z]);
  const f = new Vector3(...forward).normalize();
  const g = n
    .clone()
    .multiplyScalar(0.8)
    .addScaledVector(f, 0.45)
    .normalize()
    .multiplyScalar(radius * 0.96)
    .add(c);
  const glint = blob(
    [g.x, g.y, g.z],
    [radius * 0.2, radius * 0.2, radius * 0.08],
    colour,
    bone,
    6,
    [n.x, n.y, n.z],
  );
  // The lid: a thin ring round the eye where it meets the skin.
  const u = new Vector3().crossVectors(n, f).normalize();
  const w = new Vector3().crossVectors(n, u).normalize();
  const ringCentre = c.clone().addScaledVector(n, radius * 0.28);
  const ring: Station[] = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const p = ringCentre
      .clone()
      .addScaledVector(u, Math.cos(a) * radius * 0.98)
      .addScaledVector(w, Math.sin(a) * radius * 0.98);
    // Thicker on the upper lid.
    const up = 0.5 + 0.5 * Math.sin(a);
    ring.push({ p: [p.x, p.y, p.z], w: radius * (0.16 + up * 0.1), h: radius * (0.16 + up * 0.1) });
  }
  const lid = loft(ring, { radial: 6, steps: 2, colour: lidColour, skin: bone });
  return { eye: eyeGeo, glint, lid };
}

/** Arc-length position (0..1) of each station along a chain of points. */
export function stationTs(points: readonly Vec3[]): number[] {
  const d = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    d.push(d[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const total = d[d.length - 1]! || 1;
  return d.map((x) => x / total);
}

/**
 * A lofted limb below the sculpted upper leg: from the knee or hock through the fetlock to the
 * foot, skinned to `bones` changing over at the given station indices.
 */
export function limb(
  stations: readonly Station[],
  bones: readonly number[],
  changeAt: readonly number[],
  colour: Color | ((along: number, around: number, p: Vector3) => Color),
  radial = 12,
  pattern = 0,
): BufferGeometry {
  const ts = stationTs(stations.map((s) => s.p));
  return loft(stations, {
    radial,
    pattern,
    steps: 3,
    capStart: true,
    capEnd: true,
    side: [1, 0, 0],
    colour,
    skin: {
      bones,
      at: [0, ...changeAt.map((i) => ts[i]!)],
      blend: 0.05,
    },
  });
}

/** A hoof: a sloped horn cup, wider at the ground, its toe at `toe` (ground contact centre). */
export function hoof(
  toe: Vec3,
  radius: number,
  height: number,
  bone: number,
  colour: Color,
  slope = 0.35,
): BufferGeometry {
  const [x, , z] = toe;
  return loft(
    [
      { p: [x, 0.0, z], w: radius, h: radius * 1.08, hb: radius * 0.88, sq: 2.3 },
      {
        p: [x, height * 0.6, z - height * slope * 0.6],
        w: radius * 0.9,
        h: radius * 0.92,
        hb: radius * 0.8,
        sq: 2.2,
      },
      {
        p: [x, height, z - height * slope],
        w: radius * 0.78,
        h: radius * 0.75,
        hb: radius * 0.72,
        sq: 2.1,
      },
    ],
    {
      radial: 14,
      steps: 2,
      capStart: true,
      capEnd: true,
      side: [1, 0, 0],
      colour,
      skin: bone,
    },
  );
}

/** A cloven hoof (cow, sheep, goat, pig): two toes either side of a cleft. */
export function clovenHoof(
  toe: Vec3,
  radius: number,
  height: number,
  bone: number,
  colour: Color,
): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const x = toe[0] + s * radius * 0.48;
    out.push(
      loft(
        [
          {
            p: [x, 0.0, toe[2] + radius * 0.15],
            w: radius * 0.42,
            h: radius * 1.1,
            hb: radius * 0.8,
          },
          {
            p: [x, 0.003, toe[2] + radius * 0.1],
            w: radius * 0.46,
            h: radius * 1.12,
            hb: radius * 0.85,
          },
          {
            p: [x, height * 0.7, toe[2] - height * 0.2],
            w: radius * 0.4,
            h: radius * 0.8,
            hb: radius * 0.75,
          },
          {
            p: [x, height, toe[2] - height * 0.4],
            w: radius * 0.32,
            h: radius * 0.6,
            hb: radius * 0.6,
          },
        ],
        { radial: 10, steps: 2, capStart: true, capEnd: true, colour, skin: bone },
      ),
    );
  }
  return out;
}

/**
 * A cupped ear on a stalk: from `base` towards `tip`, its hollow facing `facing`. Ears have their
 * own bone so they can flick.
 */
export function ear(
  base: Vec3,
  tip: Vec3,
  width: number,
  thickness: number,
  cup: number,
  bone: number,
  colour: (along: number, around: number) => Color,
  facing: Vec3 = [0, 0, 1],
  shape: readonly number[] = [0.55, 0.95, 1, 0.8, 0.45, 0.04],
): BufferGeometry {
  const axis = new Vector3(tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]);
  const f = new Vector3(...facing);
  // The ear's width lies across both its axis and the way its hollow faces.
  const side = new Vector3().crossVectors(f, axis).normalize();
  const stations: Station[] = shape.map((s, i) => {
    const t = i / (shape.length - 1);
    return {
      p: [base[0] + axis.x * t, base[1] + axis.y * t, base[2] + axis.z * t],
      w: Math.max(0.002, width * s),
      h: thickness,
      cup: cup * (1 - t * 0.6),
    };
  });
  return loft(stations, {
    radial: 12,
    steps: 3,
    capStart: true,
    capEnd: true,
    side: [side.x, side.y, side.z],
    colour: (a, r) => colour(a, r),
    skin: bone,
  });
}

/**
 * A strap or band hugging the body in the plane through `centre` with normal `axis`: found by
 * marching in from outside at angles round the axis, then offset off the skin.
 */
export function band(
  field: Field,
  centre: Vec3,
  axis: Vec3,
  width: number,
  thickness: number,
  colour: Color,
  bone: number | ((p: Vector3) => Map<number, number>),
  arc: readonly [number, number] = [0, Math.PI * 2],
  reference: Vec3 = [0, 1, 0],
  segments = 24,
  /** How far out the rays start: keep it short round a head, or they find the chest below. */
  reach = 1.5,
): BufferGeometry {
  const ax = new Vector3(...axis).normalize();
  const ref = new Vector3(...reference);
  ref.addScaledVector(ax, -ref.dot(ax)).normalize();
  const other = new Vector3().crossVectors(ax, ref).normalize();
  const c = new Vector3(...centre);
  const pts: Vector3[] = [];
  const nrm: Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = arc[0] + ((arc[1] - arc[0]) * i) / segments;
    const d = ref.clone().multiplyScalar(Math.cos(a)).addScaledVector(other, Math.sin(a));
    const from = c.clone().addScaledVector(d, reach);
    const hit = surfacePoint(field, [from.x, from.y, from.z], [-d.x, -d.y, -d.z], reach * 2);
    const n = fieldNormal(field, hit);
    pts.push(hit.addScaledVector(n, thickness * 0.6));
    nrm.push(n);
  }
  return ribbon(pts, nrm, ax, width, thickness, colour, bone);
}

/**
 * A flat strip of the given width along `points`, lying in the surface (its width along `across`,
 * its thickness along each point's normal).
 */
export function ribbon(
  points: readonly Vector3[],
  normals: readonly Vector3[],
  across: Vector3,
  width: number,
  thickness: number,
  colour: Color,
  bone: number | ((p: Vector3) => Map<number, number>),
): BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  const n = points.length;
  // Four corners per section: out-left, out-right, in-right, in-left.
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    const nn = normals[i]!;
    const tangent = points[Math.min(n - 1, i + 1)]!.clone().sub(points[Math.max(0, i - 1)]!);
    const w = new Vector3().crossVectors(nn, tangent).normalize();
    if (w.dot(across) < 0) w.negate();
    const hw = width / 2;
    const ht = thickness / 2;
    for (const [sw, st] of [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ] as const) {
      pos.push(
        p.x + w.x * hw * sw + nn.x * ht * st,
        p.y + w.y * hw * sw + nn.y * ht * st,
        p.z + w.z * hw * sw + nn.z * ht * st,
      );
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < 4; k++) {
      const a = i * 4 + k;
      const b = i * 4 + ((k + 1) % 4);
      index.push(a, b, b + 4, a, b + 4, a + 4);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return finishPart(g, colour, typeof bone === 'number' ? bone : (p) => bone(p));
}
