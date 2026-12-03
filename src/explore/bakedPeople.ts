/**
 * People and bicycles modelled into a Building's own geometry (the art's "people and props",
 * materials `custom_pp_*`). Left in the model they would stand frozen; instead, when a Building
 * loads, its baked people are found here and cut out of it, so live Visitors (`visitors.ts`) can
 * stand where they stood, and its bicycles become ones the Explorer can ride.
 *
 * The art merges every person into one mesh per material, so they are told apart by geometry:
 * the triangles of each material are joined into pieces by the corners they share, and pieces
 * whose boxes touch are one figure (a head on its neck, an arm at its side). A figure with eyes is
 * a person: the eyes sit on the front of the head, so the way from the head's middle to them is
 * the way the person faces, and how far the knees reach forward of the head tells someone sitting
 * from someone standing. A figure with tyres and no eyes is a bicycle; anything else (horses and
 * their riders, swimmers, people lying down) stays in the model. Pure, so it is unit-tested; the
 * renderer (`scene/models.ts`) passes each mesh's triangles in model space.
 */

/** The triangles of one material of a model, unindexed xyz triples in model space (metres). */
export interface BakedMesh {
  readonly material: string;
  readonly positions: ArrayLike<number>;
}

/** A person found in a model, in its model space. */
export interface BakedPerson {
  /** Where their feet are (x, z) and the ground under them (y). */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Which way they face (radians, 0 facing +z, as a mover's yaw). */
  readonly yaw: number;
  /** How tall they stand compared with the Explorer's average build (1 is 1.75 m). */
  readonly scale: number;
  /** Sitting: the height of their seat (y, model space); null standing. */
  readonly seat: number | null;
}

/** A bicycle found in a model: its centre on the ground, and its heading (either way along it). */
export interface BakedBike {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

export interface BakedScan {
  readonly people: readonly BakedPerson[];
  readonly bikes: readonly BakedBike[];
  /** Riders taken out with their bicycles. */
  readonly riders: number;
  /** Per mesh (as passed), which of its triangles were taken out (1) and which stay (0). */
  readonly taken: readonly Uint8Array[];
}

/** The art's people-and-props materials. */
export const BAKED_PREFIX = 'custom_pp_';

/** Whether a material belongs to the art's people and props. */
export function isBakedMaterial(name: string): boolean {
  return name.startsWith(BAKED_PREFIX);
}

const isEye = (m: string): boolean => /^custom_pp_eye/.test(m);
/** Skin: people have it, the animals the art also models with eyes (penguins, seals) do not. */
const isSkin = (m: string): boolean => /^custom_pp_skin/.test(m);
const isBikePart = (m: string): boolean => /^custom_pp_(tyre|bike_|chain)/.test(m);
/** Animals, and the saddles of horses ridden: kept in the model, rider and all. */
const isAnimal = (m: string): boolean => /^custom_pp_an_/.test(m);

/** The Explorer's average eye height (metres): `DEFAULT_BUILD`'s neck plus 12 cm. */
const EYE_HEIGHT = 1.62;
/** The eye height above the hip joints when sitting upright (`DEFAULT_BUILD`). */
const EYE_OVER_HIP = 0.69;

interface Piece {
  readonly mesh: number;
  readonly triangles: number[];
  min: [number, number, number];
  max: [number, number, number];
}

/**
 * Finds the people and bicycles among a model's meshes. Only meshes with baked materials are
 * looked at; every other mesh keeps all its triangles.
 */
export function scanBaked(meshes: readonly BakedMesh[]): BakedScan {
  const taken = meshes.map((m) => new Uint8Array(Math.floor(m.positions.length / 9)));
  const pieces: Piece[] = [];
  meshes.forEach((m, k) => {
    if (isBakedMaterial(m.material)) pieces.push(...piecesOf(m.positions, k));
  });
  const figures = groupPieces(pieces, TOUCH);
  const people: BakedPerson[] = [];
  const bikes: BakedBike[] = [];
  let riders = 0;
  const take = (figure: readonly Piece[]): void => {
    for (const p of figure) for (const t of p.triangles) taken[p.mesh]![t] = 1;
  };
  // A bicycle's tubes, wheels and bars are modelled apart with small gaps between: what is left
  // after the people is joined again across those gaps.
  const loose: Piece[] = [];
  for (const figure of figures) {
    const all = [...new Set(figure.map((p) => meshes[p.mesh]!.material))];
    if (all.some(isAnimal)) continue;
    if (!all.some(isEye)) {
      loose.push(...figure);
      continue;
    }
    // Eyes but no skin: an animal the art gives eyes (a penguin, a seal).
    if (!all.some(isSkin)) continue;
    // A rider on a bicycle (the BMX track's, frozen mid-course): taken out, as the Building's own
    // riders (its `actors`) ride the course.
    if (all.some(isBikePart)) {
      riders += 1;
      take(figure);
      continue;
    }
    const found = peopleOf(figure, meshes);
    // Someone in it is not standing or sitting (lying down, swimming): all left as modelled.
    if (!found) continue;
    people.push(...found);
    take(figure);
  }
  for (const figure of groupPieces(loose, BIKE_GAP)) {
    if (!figure.some((p) => isBikePart(meshes[p.mesh]!.material))) continue;
    const bike = bikeOf(figure, meshes);
    if (!bike) continue;
    bikes.push(bike);
    take(figure);
  }
  return { people, bikes, riders, taken };
}

/** A mesh's triangles joined into pieces by the corners they share (to the millimetre). */
function piecesOf(positions: ArrayLike<number>, mesh: number): Piece[] {
  const count = Math.floor(positions.length / 9);
  const parent = Int32Array.from({ length: count }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const corner = new Map<string, number>();
  for (let t = 0; t < count; t++)
    for (let c = 0; c < 3; c++) {
      const o = t * 9 + c * 3;
      const key = `${Math.round(positions[o]! * 1000)},${Math.round(positions[o + 1]! * 1000)},${Math.round(positions[o + 2]! * 1000)}`;
      const other = corner.get(key);
      if (other === undefined) corner.set(key, t);
      else {
        const a = find(t);
        const b = find(other);
        if (a !== b) parent[a] = b;
      }
    }
  const byRoot = new Map<number, Piece>();
  for (let t = 0; t < count; t++) {
    const r = find(t);
    let piece = byRoot.get(r);
    if (!piece) {
      piece = {
        mesh,
        triangles: [],
        min: [Infinity, Infinity, Infinity],
        max: [-Infinity, -Infinity, -Infinity],
      };
      byRoot.set(r, piece);
    }
    piece.triangles.push(t);
    for (let c = 0; c < 9; c++) {
      const v = positions[t * 9 + c]!;
      const axis = c % 3;
      if (v < piece.min[axis]!) piece.min[axis] = v;
      if (v > piece.max[axis]!) piece.max[axis] = v;
    }
  }
  return [...byRoot.values()];
}

/** How near (metres) two pieces' boxes must come to be one figure, and one bicycle. */
const TOUCH = 0.012;
const BIKE_GAP = 0.45;

/** Pieces whose boxes come within `gap` of each other, joined into figures. */
function groupPieces(pieces: readonly Piece[], gap: number): Piece[][] {
  const parent = pieces.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  // A coarse grid on the ground so only neighbours are compared: each piece is in every cell its
  // box, grown by the gap, covers, so any two within the gap share a cell.
  const CELL = 1;
  const grid = new Map<string, number[]>();
  pieces.forEach((p, i) => {
    const x0 = Math.floor((p.min[0] - gap) / CELL);
    const x1 = Math.floor((p.max[0] + gap) / CELL);
    const z0 = Math.floor((p.min[2] - gap) / CELL);
    const z1 = Math.floor((p.max[2] + gap) / CELL);
    for (let gx = x0; gx <= x1; gx++)
      for (let gz = z0; gz <= z1; gz++) {
        const key = `${gx},${gz}`;
        const list = grid.get(key);
        if (list) list.push(i);
        else grid.set(key, [i]);
      }
  });
  for (const list of grid.values())
    for (let a = 0; a < list.length; a++)
      for (let b = a + 1; b < list.length; b++) {
        const p = pieces[list[a]!]!;
        const q = pieces[list[b]!]!;
        if (
          p.min[0] - gap <= q.max[0] &&
          q.min[0] - gap <= p.max[0] &&
          p.min[1] - gap <= q.max[1] &&
          q.min[1] - gap <= p.max[1] &&
          p.min[2] - gap <= q.max[2] &&
          q.min[2] - gap <= p.max[2]
        ) {
          const ra = find(list[a]!);
          const rb = find(list[b]!);
          if (ra !== rb) parent[ra] = rb;
        }
      }
  const out = new Map<number, Piece[]>();
  pieces.forEach((p, i) => {
    const r = find(i);
    const list = out.get(r);
    if (list) list.push(p);
    else out.set(r, [p]);
  });
  return [...out.values()];
}

/** Every vertex of a figure's pieces, with whether it is an eye's. */
function* verticesOf(
  figure: readonly Piece[],
  meshes: readonly BakedMesh[],
): Generator<[number, number, number, boolean]> {
  for (const p of figure) {
    const m = meshes[p.mesh]!;
    const eye = isEye(m.material);
    for (const t of p.triangles)
      for (let c = 0; c < 3; c++) {
        const o = t * 9 + c * 3;
        yield [m.positions[o]!, m.positions[o + 1]!, m.positions[o + 2]!, eye];
      }
  }
}

/**
 * The people in a figure: usually one, but people standing close (holding hands, arm in arm)
 * touch, so each pair of eyes is a head, and every vertex belongs to the head nearest it.
 */
function peopleOf(figure: readonly Piece[], meshes: readonly BakedMesh[]): BakedPerson[] | null {
  const eyePieces = figure.filter((p) => isEye(meshes[p.mesh]!.material));
  // Eyes of one head lie within a hand's breadth of each other.
  const heads: { x: number; y: number; z: number; n: number }[] = [];
  for (const p of eyePieces) {
    const cx = (p.min[0] + p.max[0]) / 2;
    const cy = (p.min[1] + p.max[1]) / 2;
    const cz = (p.min[2] + p.max[2]) / 2;
    const head = heads.find((h) => Math.hypot(h.x / h.n - cx, h.z / h.n - cz) < 0.14);
    if (head) {
      head.x += cx;
      head.y += cy;
      head.z += cz;
      head.n += 1;
    } else heads.push({ x: cx, y: cy, z: cz, n: 1 });
  }
  const eyes = heads.map((h) => ({ x: h.x / h.n, y: h.y / h.n, z: h.z / h.n }));
  if (eyes.length === 0) return null;
  // Each vertex to its nearest head (across the ground).
  const own = eyes.map(() => [] as [number, number, number][]);
  for (const [x, y, z, eye] of verticesOf(figure, meshes)) {
    if (eye) continue;
    let best = 0;
    let bestD = Infinity;
    eyes.forEach((e, k) => {
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    });
    own[best]!.push([x, y, z]);
  }
  const out: BakedPerson[] = [];
  for (const [k, e] of eyes.entries()) {
    const person = personOf(e, own[k]!);
    if (!person) return null;
    out.push(person);
  }
  return out;
}

/** One person from where their eyes are and the rest of their vertices. */
function personOf(
  eye: { x: number; y: number; z: number },
  vertices: readonly [number, number, number][],
): BakedPerson | null {
  if (vertices.length < 12) return null;
  let ground = Infinity;
  for (const v of vertices) ground = Math.min(ground, v[1]);
  const eyeHeight = eye.y - ground;
  // Lying down, or in the water to the shoulders: left as modelled.
  if (eyeHeight < 0.7 || eyeHeight > 2.3) return null;
  // The head's middle: everything about the eyes' height, near them.
  let hx = 0;
  let hz = 0;
  let hn = 0;
  for (const [x, y, z] of vertices)
    if (Math.abs(y - eye.y) < 0.12 && Math.hypot(x - eye.x, z - eye.z) < 0.2) {
      hx += x;
      hz += z;
      hn += 1;
    }
  if (hn === 0) return null;
  hx /= hn;
  hz /= hn;
  let fx = eye.x - hx;
  let fz = eye.z - hz;
  const fl = Math.hypot(fx, fz);
  if (fl < 0.005) return null;
  fx /= fl;
  fz /= fl;
  // Knees: how far forward of the head the legs reach between shin and thigh height.
  let knee = 0;
  let kn = 0;
  for (const [x, y, z] of vertices) {
    const h = y - ground;
    if (h > 0.3 && h < 0.62) {
      knee += (x - hx) * fx + (z - hz) * fz;
      kn += 1;
    }
  }
  const forward = kn > 0 ? knee / kn : 0;
  const seated = forward > 0.16 && eyeHeight < 1.45;
  if (seated) {
    // A seated adult's eyes stand about 1.2 m over the floor; their size from that.
    const scale = clamp(eyeHeight / 1.2, 0.6, 1.15);
    return {
      x: hx,
      y: ground,
      z: hz,
      yaw: Math.atan2(fx, fz),
      scale,
      seat: eye.y - EYE_OVER_HIP * scale,
    };
  }
  return {
    x: hx,
    y: ground,
    z: hz,
    yaw: Math.atan2(fx, fz),
    scale: clamp(eyeHeight / EYE_HEIGHT, 0.55, 1.15),
    seat: null,
  };
}

/**
 * A bicycle from its figure: its long axis across the ground is its heading, and its chain (which
 * runs back from the cranks to the back wheel) says which end is the back.
 */
function bikeOf(figure: readonly Piece[], meshes: readonly BakedMesh[]): BakedBike | null {
  let n = 0;
  let mx = 0;
  let mz = 0;
  let ground = Infinity;
  const points: [number, number][] = [];
  const chain: [number, number][] = [];
  for (const p of figure) {
    const m = meshes[p.mesh]!;
    const isChain = /^custom_pp_chain/.test(m.material);
    for (const t of p.triangles)
      for (let c = 0; c < 3; c++) {
        const o = t * 9 + c * 3;
        const x = m.positions[o]!;
        const z = m.positions[o + 2]!;
        mx += x;
        mz += z;
        n += 1;
        ground = Math.min(ground, m.positions[o + 1]!);
        points.push([x, z]);
        if (isChain) chain.push([x, z]);
      }
  }
  if (n < 12) return null;
  mx /= n;
  mz /= n;
  // Principal axis of the points across the ground.
  let sxx = 0;
  let szz = 0;
  let sxz = 0;
  for (const [x, z] of points) {
    sxx += (x - mx) ** 2;
    szz += (z - mz) ** 2;
    sxz += (x - mx) * (z - mz);
  }
  const angle = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  let ax = Math.cos(angle);
  let az = Math.sin(angle);
  // Long enough to be a bicycle (wheels and frame, about 1.7 m).
  let lo = Infinity;
  let hi = -Infinity;
  for (const [x, z] of points) {
    const d = (x - mx) * ax + (z - mz) * az;
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  if (hi - lo < 1.1 || hi - lo > 2.6) return null;
  const c = (lo + hi) / 2;
  const cx = mx + ax * c;
  const cz = mz + az * c;
  if (chain.length > 0) {
    let back = 0;
    for (const [x, z] of chain) back += (x - cx) * ax + (z - cz) * az;
    if (back > 0) {
      ax = -ax;
      az = -az;
    }
  }
  return { x: cx, y: ground, z: cz, yaw: Math.atan2(ax, az) };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** The fleet bicycles a baked bicycle becomes, picked by its place among a Building's bikes. */
export const BAKED_BIKE_MODELS: readonly string[] = [
  'bicycle-red',
  'bicycle-blue',
  'bicycle-green',
  'bicycle-black',
  'bicycle-hire',
];

/** A Building's baked bicycles as vehicles parked where they stood (its `props`). */
export function bikeProps(
  bikes: readonly BakedBike[],
): { model: string; at: [number, number, number]; yaw: number }[] {
  return bikes.map((b, k) => ({
    model: BAKED_BIKE_MODELS[k % BAKED_BIKE_MODELS.length]!,
    at: [b.x, b.y, b.z],
    yaw: b.yaw,
  }));
}
