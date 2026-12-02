/**
 * Tunnel entrance portals in Explore (ADR-0013): the headwall built across the Rock face where a
 * Tunnel entrance is cut into it, with a smooth arched opening the exact shape of the tunnel's
 * lining, so the Explorer sees into the tunnel and out of the far end. Built as part of the
 * ground mesh (see `terrain.ts`), which leaves the cliff open behind the headwall. Pure.
 *
 * A portal is laid out on its face: `u` metres along the tile's edge (0 to a tile), `y` metres up
 * from the entrance's level, and `w` metres out from the rock towards the entrance.
 */
import { portalTarget } from '../sim/tunnels';
import { NEIGHBOURS } from '../sim/world';
import type { City3D } from './city';
import { METRES_PER_TILE, ROCK_DEPTH, STEP_METRES } from './units';

const M = METRES_PER_TILE;

/**
 * The opening, matching the tunnel models' lining: straight walls `halfWidth` either side of the
 * middle up to `spring`, then an elliptical vault up to `crown`.
 */
export const PORTAL_OPENING = { halfWidth: 3.9, spring: 3.0, crown: 5.0 } as const;

/** Most Elevation steps of a Rock face the headwall covers; the rock goes on above it. */
export const PORTAL_MAX_STEPS = 3;

/**
 * How far the headwall stands out from the rock (just in front of the Rock face's relief, which it
 * covers), and how far the arch ring and the pilasters stand proud of it (metres).
 */
const FACE = ROCK_DEPTH + 0.04;
const RING_PROUD = 0.1;
const PILASTER_PROUD = 0.1;
const PILASTER_WIDTH = 0.8;
/** Arch ring thickness at the springing, and the most it may have at the crown. */
const RING_SIDE = 0.55;
const RING_CROWN = 0.55;
/** The coping along the top of a tall headwall. */
const COPING_HEIGHT = 0.35;
const COPING_PROUD = 0.3;
/** How far the headwall reaches back into the rock (hidden; closes its ends). */
const BACK = 0.3;
/** Depth of the blind recess when no tunnel has been bored behind the entrance yet. */
const RECESS = 1.0;
/**
 * Segments round the vault. The tunnel models' vault is the ellipse sampled at 18 evenly spaced
 * points across the opening; the opening follows the same outline, so it never shows past the
 * lining (normals are the ellipse's own, so the soffit still shades as a smooth curve).
 */
const ARCH_SEGMENTS = 17;

/** Kinds of ground vertex the portal adds (see `terrain.ts`, after grass, bed and cliff). */
export const PORTAL_KIND = {
  /** Coursed stone headwall. */
  ashlar: 3,
  /** Smooth dressed stone: coping, pilasters, the recess floor. */
  dressed: 4,
  /** Arch ring and jambs of concrete voussoirs (road tunnels). */
  voussoir: 5,
  /** Arch ring and jambs of brick (rail tunnels). */
  brick: 6,
  /** The dark back of a blind recess. */
  dark: 7,
} as const;

/** A Tunnel entrance's portal: the raised tile it is cut into and the face it is on. */
export interface PortalEdge {
  /** The raised tile (the rock face) and the side of it the entrance is on (`NEIGHBOURS`). */
  readonly tile: number;
  readonly side: number;
  /** The entrance's tile, at the foot of the face. */
  readonly entrance: number;
  readonly network: 'road' | 'rail';
  /** Height of the entrance's ground (the tunnel's floor at the mouth), metres. */
  readonly floor: number;
  /** Elevation steps of the face the headwall covers. */
  readonly steps: number;
  /** Whether a tunnel runs behind it (else the opening is a blind recess). */
  readonly bored: boolean;
  /**
   * Metres the headwall reaches past each end of the edge (before u = 0, after u = a tile) over
   * the neighbouring rock, where that rock's face is as tall: it hides the panels' ends.
   */
  readonly reach: readonly [number, number];
}

/** How far a headwall reaches over a neighbouring face as tall as its own. */
export const PORTAL_REACH = 1.0;

/** The direction (`NEIGHBOURS` bit) along an edge on `side`, from its start corner (u = 0). */
export function alongSide(side: number): number {
  // Side 0 runs west, 1 north, 2 east, 3 south (clockwise round the tile seen from above).
  return [3, 0, 1, 2][side]!;
}

/** Elevation steps of a Rock face a portal's headwall covers. */
export function portalSteps(faceSteps: number): number {
  return Math.max(0, Math.min(faceSteps, PORTAL_MAX_STEPS));
}

/** The portal on side `side` of tile `i`, or null when no Tunnel entrance faces that side. */
export function portalOn(city: City3D, i: number, side: number): PortalEdge | null {
  const t = city.tiles;
  if (city.isWater(i)) return null;
  const tx = i % city.width;
  const ty = (i - tx) / city.width;
  const n = NEIGHBOURS[side]!;
  if (!city.inBounds(tx + n.x, ty + n.y)) return null;
  const j = city.index(tx + n.x, ty + n.y);
  if (portalTarget(t, j) !== i || city.isWater(j)) return null;
  const face = t.elevation[i]! - t.elevation[j]!;
  if (face <= 0) return null;
  const network = t.rail[j] === 1 && t.road[j] !== 1 ? 'rail' : 'road';
  const steps = portalSteps(face);
  // Whether the rock beside the face, the way `bit` goes along it, has a face as tall.
  const tall = (bit: number): boolean => {
    const a = NEIGHBOURS[bit]!;
    const bx = tx + a.x;
    const by = ty + a.y;
    if (!city.inBounds(bx, by) || !city.inBounds(bx + n.x, by + n.y)) return false;
    const k = city.index(bx, by);
    const front = city.index(bx + n.x, by + n.y);
    if (city.isWater(k) || city.isWater(front)) return false;
    return (
      t.elevation[k]! - t.elevation[front]! >= steps &&
      t.elevation[front]! <= t.elevation[j]! &&
      portalTarget(t, front) !== k
    );
  };
  const forward = alongSide(side);
  return {
    tile: i,
    side,
    entrance: j,
    network,
    floor: city.level(j),
    steps,
    bored: city.portalInto(j) === i,
    reach: [tall((forward + 2) % 4) ? PORTAL_REACH : 0, tall(forward) ? PORTAL_REACH : 0],
  };
}

/** Every Tunnel entrance's portal in the city. */
export function portalEdges(city: City3D): PortalEdge[] {
  const out: PortalEdge[] = [];
  for (let i = 0; i < city.width * city.height; i++)
    for (let side = 0; side < 4; side++) {
      const p = portalOn(city, i, side);
      if (p) out.push(p);
    }
  return out;
}

/** Vertex arrays the portal is written into (the ground mesh's own). */
export interface PortalBuffers {
  pos: number[];
  nor: number[];
  uv: number[];
  ground: number[];
}

type V3 = readonly [number, number, number];

/** The vault's outline at sample `k` (0 to `ARCH_SEGMENTS`): metres from the middle, and up. */
function vault(k: number): { d: number; e: number } {
  const { halfWidth } = PORTAL_OPENING;
  const d = -halfWidth + (2 * halfWidth * k) / ARCH_SEGMENTS;
  return { d, e: Math.sqrt(Math.max(0, 1 - (d / halfWidth) ** 2)) };
}

/** Height of the opening's top at `u` metres along the face (the jambs' top outside the vault). */
export function openingTop(u: number): number {
  const { halfWidth, spring, crown } = PORTAL_OPENING;
  const d = u - M / 2;
  if (Math.abs(d) >= halfWidth) return spring;
  const f = ((d + halfWidth) / (2 * halfWidth)) * ARCH_SEGMENTS;
  const k = Math.min(ARCH_SEGMENTS - 1, Math.floor(f));
  const y = (j: number): number => spring + (crown - spring) * vault(j).e;
  return y(k) + (y(k + 1) - y(k)) * (f - k);
}

/**
 * Writes the portal's triangles in world metres. Every triangle is wound so it faces the way its
 * normal says, so the ground material can cull back faces.
 */
export function buildPortal(edge: PortalEdge, out: PortalBuffers, width: number): void {
  const tx = edge.tile % width;
  const ty = (edge.tile - tx) / width;
  const n = NEIGHBOURS[edge.side]!;
  // Along the face: the edge's corners in clockwise order round the tile (seen from above),
  // matching the terrain's skirts: side 0 runs -x, 1 runs -z, 2 runs +x, 3 runs +z.
  const corners: Record<number, [number, number, number, number]> = {
    0: [(tx + 1) * M, ty * M, -1, 0],
    1: [(tx + 1) * M, (ty + 1) * M, 0, -1],
    2: [tx * M, (ty + 1) * M, 1, 0],
    3: [tx * M, ty * M, 0, 1],
  };
  const [ox, oz, ax, az] = corners[edge.side]!;
  const world = (u: number, y: number, w: number): V3 => [
    ox + ax * u + n.x * w,
    edge.floor + y,
    oz + az * u + n.y * w,
  ];
  const dir = (nu: number, ny: number, nw: number): V3 => {
    const x = ax * nu + n.x * nw;
    const z = az * nu + n.y * nw;
    const len = Math.hypot(x, ny, z) || 1;
    return [x / len, ny / len, z / len];
  };
  const vertex = (p: V3, nrm: V3, uv: readonly [number, number], kind: number, shade: number) => {
    out.pos.push(p[0], p[1], p[2]);
    out.nor.push(nrm[0], nrm[1], nrm[2]);
    out.uv.push(uv[0], uv[1]);
    out.ground.push(kind, shade);
  };
  /**
   * A quad of local points (u, y, w) with uvs and either one normal or one per corner, wound to
   * face along the first corner's normal.
   */
  const quad = (
    pts: readonly V3[],
    uvs: readonly (readonly [number, number])[],
    normals: readonly V3[],
    kind: number,
    shade = 1,
  ): void => {
    const p = pts.map(([u, y, w]) => world(u, y, w));
    const nr = normals.map(([u, y, w]) => dir(u, y, w));
    const nAt = (k: number): V3 => nr[Math.min(k, nr.length - 1)]!;
    const emit = (a: number, b: number, c: number): void => {
      const [pa, pb, pc] = [p[a]!, p[b]!, p[c]!];
      const ux = pb[0] - pa[0];
      const uy = pb[1] - pa[1];
      const uz = pb[2] - pa[2];
      const vx = pc[0] - pa[0];
      const vy = pc[1] - pa[1];
      const vz = pc[2] - pa[2];
      const cx = uy * vz - uz * vy;
      const cy = uz * vx - ux * vz;
      const cz = ux * vy - uy * vx;
      // Skip slivers (a vault segment meeting the crown, say).
      if (Math.hypot(cx, cy, cz) < 1e-9) return;
      const want = nAt(a);
      const order = cx * want[0] + cy * want[1] + cz * want[2] >= 0 ? [a, b, c] : [a, c, b];
      for (const k of order) vertex(p[k]!, nAt(k), uvs[k]!, kind, shade);
    };
    emit(0, 1, 2);
    emit(0, 2, 3);
  };
  const flat = (
    pts: readonly V3[],
    normal: V3,
    kind: number,
    uvOf: (p: V3) => [number, number],
    shade = 1,
  ): void => quad(pts, pts.map(uvOf), [normal], kind, shade);

  const { halfWidth, spring, crown } = PORTAL_OPENING;
  const mid = M / 2;
  const H = edge.steps * STEP_METRES;
  const coping = H - crown >= 1.2;
  const wallTop = coping ? H - COPING_HEIGHT : H;
  const ringCrown = Math.max(0.2, Math.min(RING_CROWN, wallTop - crown - 0.03));
  const ringKind = edge.network === 'rail' ? PORTAL_KIND.brick : PORTAL_KIND.voussoir;
  const R = FACE + RING_PROUD;
  const faceUv = (p: V3): [number, number] => [p[0], p[1]];
  const sideUv = (p: V3): [number, number] => [p[2], p[1]];
  const topUv = (p: V3): [number, number] => [p[0], p[2]];

  // Points round the vault from the left springing (k = 0) to the right, `grow` wider and
  // `growCrown` taller for the ring's outer edge.
  const rise = crown - spring;
  const arch = (k: number, grow: number, growCrown: number): [number, number] => {
    const { d, e } = vault(k);
    return [mid + (d * (halfWidth + grow)) / halfWidth, spring + (rise + growCrown) * e];
  };
  // Outward normal of the ellipse there (towards the rock round the opening).
  const archNormal = (k: number): [number, number] => {
    const { d, e } = vault(k);
    return [d / (halfWidth * halfWidth), e / rise];
  };

  // The headwall's face, with the opening left out: plain columns beside it, and columns over
  // the vault from the arch's curve up to the top.
  const left = mid - halfWidth;
  const right = mid + halfWidth;
  const wallFace = (u0: number, y0: number, u1: number, y1: number, top: number): void =>
    flat(
      [
        [u0, y0, FACE],
        [u1, y1, FACE],
        [u1, top, FACE],
        [u0, top, FACE],
      ],
      [0, 0, 1],
      PORTAL_KIND.ashlar,
      faceUv,
    );
  const [reachA, reachB] = edge.reach;
  const startU = -reachA;
  const endU = M + reachB;
  wallFace(startU + PILASTER_WIDTH, 0, left, 0, wallTop);
  wallFace(right, 0, endU - PILASTER_WIDTH, 0, wallTop);
  for (let k = 0; k < ARCH_SEGMENTS; k++) {
    const [u0, y0] = arch(k, 0, 0);
    const [u1, y1] = arch(k + 1, 0, 0);
    wallFace(u0, y0, u1, y1, wallTop);
  }

  // The arch ring: voussoirs round the vault, standing proud of the wall, and the jambs below.
  for (let k = 0; k < ARCH_SEGMENTS; k++) {
    const g0 = RING_SIDE + (ringCrown - RING_SIDE) * vault(k).e;
    const g1 = RING_SIDE + (ringCrown - RING_SIDE) * vault(k + 1).e;
    const [iu0, iy0] = arch(k, 0, 0);
    const [iu1, iy1] = arch(k + 1, 0, 0);
    // The ring's outer edge: an ellipse `RING_SIDE` wider and `ringCrown` taller.
    const [ou0, oy0] = arch(k, RING_SIDE, ringCrown);
    const [ou1, oy1] = arch(k + 1, RING_SIDE, ringCrown);
    // One voussoir per segment, the middle one (the keystone) a little lighter.
    const keystone = k === (ARCH_SEGMENTS - 1) / 2;
    const shade = keystone
      ? 1.1
      : 0.94 + 0.12 * fract(Math.sin(k * 12.9898 + edge.tile) * 43758.5453);
    const t0 = k;
    const t1 = k + 1;
    const v = (t: number): number => t;
    quad(
      [
        [iu0, iy0, R],
        [iu1, iy1, R],
        [ou1, oy1, R],
        [ou0, oy0, R],
      ],
      [
        [v(t0), 0],
        [v(t1), 0],
        [v(t1), g1],
        [v(t0), g0],
      ],
      [[0, 0, 1]],
      ringKind,
      shade,
    );
    // The ring's outer edge, from the wall out to its face.
    const [nu0, ny0] = archNormal(k);
    const [nu1, ny1] = archNormal(k + 1);
    quad(
      [
        [ou0, oy0, FACE],
        [ou1, oy1, FACE],
        [ou1, oy1, R],
        [ou0, oy0, R],
      ],
      [
        [v(t0), 0],
        [v(t1), 0],
        [v(t1), RING_PROUD],
        [v(t0), RING_PROUD],
      ],
      [
        [nu0, ny0, 0],
        [nu1, ny1, 0],
        [nu1, ny1, 0],
        [nu0, ny0, 0],
      ],
      ringKind,
      shade * 0.92,
    );
    // The soffit: the vault's underside from the ring's face back into the tunnel's lining.
    const back = edge.bored ? -0.05 : -RECESS;
    quad(
      [
        [iu0, iy0, R],
        [iu1, iy1, R],
        [iu1, iy1, back],
        [iu0, iy0, back],
      ],
      [
        [v(t0), R],
        [v(t1), R],
        [v(t1), back],
        [v(t0), back],
      ],
      [
        [-nu0, -ny0, 0],
        [-nu1, -ny1, 0],
        [-nu1, -ny1, 0],
        [-nu0, -ny0, 0],
      ],
      ringKind,
      shade * 0.8,
    );
  }
  // Jambs: the ring carried down each side of the opening to the ground.
  for (const [u0, u1, inner, outerSign] of [
    [left - RING_SIDE, left, left, -1],
    [right, right + RING_SIDE, right, 1],
  ] as const) {
    const courses = Math.max(1, Math.round(spring / 0.6));
    for (let c = 0; c < courses; c++) {
      const y0 = (c / courses) * spring;
      const y1 = ((c + 1) / courses) * spring;
      const shade =
        0.94 + 0.12 * fract(Math.sin((c + 31 * outerSign) * 78.233 + edge.tile) * 43758.5453);
      flat(
        [
          [u0, y0, R],
          [u1, y0, R],
          [u1, y1, R],
          [u0, y1, R],
        ],
        [0, 0, 1],
        ringKind,
        // Joints between the courses: the ring's stone count runs up the jamb.
        (p) => [(p[1] / spring) * courses, p[0]],
        shade,
      );
      const outer = outerSign < 0 ? u0 : u1;
      flat(
        [
          [outer, y0, FACE],
          [outer, y1, FACE],
          [outer, y1, R],
          [outer, y0, R],
        ],
        [outerSign, 0, 0],
        ringKind,
        sideUv,
        shade * 0.92,
      );
      // The reveal: the jamb's inner face, back into the tunnel's wall.
      const back = edge.bored ? -0.05 : -RECESS;
      flat(
        [
          [inner, y0, R],
          [inner, y1, R],
          [inner, y1, back],
          [inner, y0, back],
        ],
        [-outerSign, 0, 0],
        ringKind,
        sideUv,
        shade * 0.8,
      );
    }
  }

  // Pilasters framing the headwall at each end, and the headwall's ends against the rock.
  for (const [u0, u1, end, first] of [
    [startU, startU + PILASTER_WIDTH, startU, true],
    [endU - PILASTER_WIDTH, endU, endU, false],
  ] as const) {
    const P = FACE + PILASTER_PROUD;
    flat(
      [
        [u0, 0, P],
        [u1, 0, P],
        [u1, wallTop, P],
        [u0, wallTop, P],
      ],
      [0, 0, 1],
      PORTAL_KIND.dressed,
      faceUv,
      0.97,
    );
    // The pilaster's side facing the opening.
    const inner = first ? u1 : u0;
    flat(
      [
        [inner, 0, FACE],
        [inner, wallTop, FACE],
        [inner, wallTop, P],
        [inner, 0, P],
      ],
      [first ? 1 : -1, 0, 0],
      PORTAL_KIND.dressed,
      sideUv,
      0.9,
    );
    // The end of the headwall (and its pilaster), back to the rock.
    flat(
      [
        [end, 0, -BACK],
        [end, H, -BACK],
        [end, H, P],
        [end, 0, P],
      ],
      [first ? -1 : 1, 0, 0],
      PORTAL_KIND.dressed,
      sideUv,
      0.88,
    );
    if (!coping)
      flat(
        [
          [u0, wallTop, FACE],
          [u1, wallTop, FACE],
          [u1, wallTop, P],
          [u0, wallTop, P],
        ],
        [0, 1, 0],
        PORTAL_KIND.dressed,
        topUv,
      );
  }

  // The top: a coping along a tall headwall, else the wall's own top under the rock's lip.
  if (coping) {
    const c0 = wallTop;
    const c1 = H;
    const front = FACE + COPING_PROUD;
    const a = startU - 0.15;
    const b = endU + 0.15;
    flat(
      [
        [a, c0, front],
        [b, c0, front],
        [b, c1, front],
        [a, c1, front],
      ],
      [0, 0, 1],
      PORTAL_KIND.dressed,
      faceUv,
      1.04,
    );
    flat(
      [
        [a, c1, -BACK],
        [b, c1, -BACK],
        [b, c1, front],
        [a, c1, front],
      ],
      [0, 1, 0],
      PORTAL_KIND.dressed,
      topUv,
      1.08,
    );
    flat(
      [
        [a, c0, FACE],
        [b, c0, FACE],
        [b, c0, front],
        [a, c0, front],
      ],
      [0, -1, 0],
      PORTAL_KIND.dressed,
      topUv,
      0.75,
    );
    for (const [e, s] of [
      [a, -1],
      [b, 1],
    ] as const)
      flat(
        [
          [e, c0, -BACK],
          [e, c1, -BACK],
          [e, c1, front],
          [e, c0, front],
        ],
        [s, 0, 0],
        PORTAL_KIND.dressed,
        sideUv,
        0.95,
      );
  } else {
    flat(
      [
        [startU + PILASTER_WIDTH, H, -BACK],
        [endU - PILASTER_WIDTH, H, -BACK],
        [endU - PILASTER_WIDTH, H, FACE],
        [startU + PILASTER_WIDTH, H, FACE],
      ],
      [0, 1, 0],
      PORTAL_KIND.dressed,
      topUv,
    );
  }

  // A blind recess where no tunnel has been bored yet: a dark back and a floor.
  if (!edge.bored) {
    for (let k = 0; k < ARCH_SEGMENTS; k++) {
      const [u0, y0] = arch(k, 0, 0);
      const [u1, y1] = arch(k + 1, 0, 0);
      flat(
        [
          [u0, 0, -RECESS],
          [u1, 0, -RECESS],
          [u1, y1, -RECESS],
          [u0, y0, -RECESS],
        ],
        [0, 0, 1],
        PORTAL_KIND.dark,
        faceUv,
      );
    }
    flat(
      [
        [left, 0.02, -RECESS],
        [right, 0.02, -RECESS],
        [right, 0.02, R],
        [left, 0.02, R],
      ],
      [0, 1, 0],
      PORTAL_KIND.dressed,
      topUv,
      0.7,
    );
  }
}

function fract(v: number): number {
  return v - Math.floor(v);
}

/** The height above the entrance's level up to which the cliff behind a portal is left open. */
export function portalCliffGap(edge: PortalEdge): number {
  return edge.steps * STEP_METRES;
}
