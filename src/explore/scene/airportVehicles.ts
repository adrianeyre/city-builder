/**
 * The Airport's ground vehicles, the fuel tanker (bowser) and the baggage tug, made drivable.
 *
 * The art exports them as part of the Airport's own model (`buildings/airport_l1_6x10_a`), so Explore
 * could only draw them. When that model loads, `splitAirport` cuts each one out of it (the
 * triangles inside its box, by their materials) into a vehicle model of its own, facing +x round
 * the tile centre with its wheels kept apart to turn, as the fleet's vehicles are. They are parked
 * back where they stood (`withAirportVehicles` adds them to the manifest as the Airport's props),
 * so the apron looks the same until the player drives one away. The tug's three baggage carts are
 * cut out the same way, each a model of its own parked behind it: they are not driven, but towed
 * (`AIRPORT_TOW`, see `towing.ts`), so the train follows the tug round corners.
 *
 * Should the art ever export them as vehicles in their own right, drop this module.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix3,
  Mesh,
  Object3D,
  Vector3,
  type Material,
} from 'three';
import type { Manifest, ModelEntry } from '../manifest';
import type { CartSpec, TowSpec } from '../towing';
import { isScenery, vehicleFinish } from './vehicleFinish';

/** The Airport's frame and its model files, as the manifest names them. */
export const AIRPORT_FRAME = 'buildings/airport_l1_6x10_a';

/** Where a fleet vehicle's model has its tyres' ground and its centre (the tile centre). */
const VEHICLE_GROUND = 0.083;
const VEHICLE_CENTRE = 6.5;

export interface AirportVehicle {
  /** The fleet model id: its prefix gives it a kind's handling (`truck-`, `tractor-`). */
  readonly model: string;
  /** Where it stands in the Airport's model space (metres): the box round it. */
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
  /** The height its tyres stand on in the Airport's model. */
  readonly ground: number;
}

/** The baggage tug, and where its hitch is (the first cart's drawbar eye, x in the Airport's model). */
const TUG = 'tractor-airport-tug';
const TUG_MIN_X = 31.9;
const TUG_MAX_X = 35.05;
/** The carts' drawbar eyes are this far apart (each cart's length, eye to eye). */
const CART_PITCH = 3.25;
/** Where each cart's triangles end (x in the Airport's model): the next one's begin there. */
const CART_ENDS = [38.55, 41.8, 45.1] as const;

/** The baggage carts behind the tug, first (nearest the tug) first. */
const CARTS: readonly AirportVehicle[] = CART_ENDS.map((end, k) => ({
  model: `trailer-airport-cart-${k + 1}`,
  min: [k === 0 ? TUG_MAX_X : CART_ENDS[k - 1]!, 0.2, 55.0],
  max: [end, 2.6, 56.8],
  ground: 0.3,
}));

/** All face -x on the apron (their cabs towards the terminal); the carts trail behind the tug. */
export const AIRPORT_VEHICLES: readonly AirportVehicle[] = [
  { model: 'truck-airport-fuel', min: [35.3, 0.2, 29.5], max: [44.2, 3.9, 32.9], ground: 0.3 },
  { model: TUG, min: [TUG_MIN_X, 0.2, 55.0], max: [TUG_MAX_X, 2.6, 56.8], ground: 0.3 },
  ...CARTS,
];

/**
 * The tug's train of carts, as the art has it: the tug's hitch is the first cart's drawbar eye,
 * and on each cart the axles stand 1.28 m and 2.98 m back from its eye (the tyres' centres).
 */
export const AIRPORT_TOW: TowSpec & { readonly tug: string } = {
  tug: TUG,
  hitch: TUG_MAX_X - (TUG_MIN_X + TUG_MAX_X) / 2,
  carts: CARTS.map((c, k): CartSpec => {
    const eye = TUG_MAX_X + k * CART_PITCH;
    return {
      model: c.model,
      centre: (c.min[0] + c.max[0]) / 2 - eye,
      front: 1.28,
      rear: 2.98,
      tow: CART_PITCH,
    };
  }),
};

/** What a vehicle model tows, if anything. */
export function towFor(model: string): (TowSpec & { readonly tug: string }) | null {
  return model === AIRPORT_TOW.tug ? AIRPORT_TOW : null;
}

/** Whether a model is a towed cart (pulled, never driven). */
export function isTowedCart(model: string): boolean {
  return AIRPORT_TOW.carts.some((c) => c.model === model);
}

/** The file the vehicle's model is prepared under (cut from the Airport's, never downloaded). */
export function airportVehicleFile(model: string): string {
  return `derived/${model}.glb`;
}

/** A vehicle's centre on the apron (x, z). */
function centreOf(v: AirportVehicle): { x: number; z: number } {
  return { x: (v.min[0] + v.max[0]) / 2, z: (v.min[2] + v.max[2]) / 2 };
}

/**
 * From the Airport's model space to the vehicle's: turned half round about its centre (it faces
 * -x there, +x here), its centre on the tile centre and its tyres on the fleet's ground.
 */
export function toVehicleSpace(v: AirportVehicle, p: Vector3): Vector3 {
  const c = centreOf(v);
  return p.set(
    VEHICLE_CENTRE - (p.x - c.x),
    p.y - v.ground + VEHICLE_GROUND,
    VEHICLE_CENTRE - (p.z - c.z),
  );
}

/**
 * The manifest with the Airport's ground vehicles in it: a vehicle entry for each, and each parked
 * where it stood as one of the Airport's props. Unchanged when the manifest has no Airport.
 */
export function withAirportVehicles(manifest: Manifest): Manifest {
  const airport = manifest.models.get(AIRPORT_FRAME);
  if (!airport) return manifest;
  const models = new Map(manifest.models);
  const props = [...(airport.props ?? [])];
  for (const v of AIRPORT_VEHICLES) {
    const lo = toVehicleSpace(v, new Vector3(v.max[0], v.ground, v.max[2]));
    const hi = toVehicleSpace(v, new Vector3(v.min[0], v.max[1], v.min[2]));
    const entry: ModelEntry = {
      file: airportVehicleFile(v.model),
      yaw: 0,
      bounds: [
        [lo.x, lo.y, lo.z],
        [hi.x, hi.y, hi.z],
      ],
      bytes: 0,
      triangles: 0,
      anchor: [VEHICLE_CENTRE, 0, VEHICLE_CENTRE],
    };
    models.set(`vehicles/${v.model}_l1_1x1_xp`, entry);
    const c = centreOf(v);
    // Facing -x (yaw 0 faces +z); its tyres stand on the ground it stood on.
    props.push({ model: v.model, at: [c.x, v.ground - VEHICLE_GROUND, c.z], yaw: -Math.PI / 2 });
  }
  models.set(AIRPORT_FRAME, { ...airport, props });
  return { ...manifest, models };
}

/** Flat ground markings that may lie inside a box: left in the Airport's model. */
export const GROUND =
  /^(lawn|grass|asphalt|tarmac|concrete|line_|paint_(white|yellow)|custom_pad|custom_glow_(rwy|appr))/;
/** A triangle lower than this everywhere is lying on the apron (metres above its ground). */
export const FLAT = 0.04;
/** The parts of a wheel, gathered into its own node to turn. */
const WHEEL = /^(custom_)?(tyre|steel_wheel|hub_grey|rubber)/;

export interface Taken {
  readonly material: Material;
  /** Unindexed positions and normals, in the vehicle's space. */
  readonly positions: number[];
  readonly normals: number[];
}

/**
 * Cuts the Airport's ground vehicles out of its loaded model `root` (the full model or its
 * distance copy): their triangles leave the Airport's meshes, and come back as each vehicle's
 * model (keyed by its file), with its wheels as `wheel_*` nodes, front pair first. With
 * `keep` false the triangles are only removed (the distance copy's are too rough to drive).
 */
export function splitAirport(root: Object3D, keep = true): Map<string, Object3D> {
  root.updateMatrixWorld(true);
  const taken = AIRPORT_VEHICLES.map(() => [] as Taken[]);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const centroid = new Vector3();
  const normal = new Matrix3();
  const meshes: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh) meshes.push(o as Mesh);
  });
  for (const mesh of meshes) {
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material;
    const name = material?.name ?? '';
    const g = mesh.geometry as BufferGeometry;
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    if (!pos) continue;
    const index = g.index;
    const count = index ? index.count : pos.count;
    const vertex = (k: number): number => (index ? index.getX(k) : k);
    normal.getNormalMatrix(mesh.matrixWorld);
    const kept: number[] = [];
    let removed = false;
    const buckets = new Map<number, Taken>();
    for (let t = 0; t < count; t += 3) {
      a.fromBufferAttribute(pos, vertex(t)).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(pos, vertex(t + 1)).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(pos, vertex(t + 2)).applyMatrix4(mesh.matrixWorld);
      centroid.copy(a).add(b).add(c).divideScalar(3);
      const top = Math.max(a.y, b.y, c.y);
      const k = AIRPORT_VEHICLES.findIndex(
        (v) =>
          centroid.x >= v.min[0] &&
          centroid.x <= v.max[0] &&
          centroid.y >= v.min[1] &&
          centroid.y <= v.max[1] &&
          centroid.z >= v.min[2] &&
          centroid.z <= v.max[2] &&
          !(GROUND.test(name) && top < v.ground + FLAT) &&
          !isScenery(name),
      );
      if (k < 0) {
        kept.push(vertex(t), vertex(t + 1), vertex(t + 2));
        continue;
      }
      removed = true;
      if (!keep) continue;
      const v = AIRPORT_VEHICLES[k]!;
      let bucket = buckets.get(k);
      if (!bucket) {
        bucket = { material, positions: [], normals: [] };
        buckets.set(k, bucket);
        taken[k]!.push(bucket);
      }
      for (const [p, j] of [
        [a, t],
        [b, t + 1],
        [c, t + 2],
      ] as const) {
        const q = toVehicleSpace(v, p.clone());
        bucket.positions.push(q.x, q.y, q.z);
        if (nor) {
          // Turned half round, as the positions are.
          const n = new Vector3().fromBufferAttribute(nor, vertex(j)).applyMatrix3(normal);
          n.normalize();
          bucket.normals.push(-n.x, n.y, -n.z);
        }
      }
    }
    if (removed) g.setIndex(kept);
  }
  const out = new Map<string, Object3D>();
  if (!keep) return out;
  AIRPORT_VEHICLES.forEach((v, k) => {
    if (taken[k]!.length > 0)
      out.set(airportVehicleFile(v.model), vehicleScene(vehicleFinish(taken[k]!)));
  });
  return out;
}

function geometryOf(positions: number[], normals: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  if (normals.length === positions.length)
    g.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  else g.computeVertexNormals();
  return g;
}

/** One wheel's triangles (positions in the vehicle's space), by material. */
interface Wheel {
  readonly min: Vector3;
  readonly max: Vector3;
  readonly parts: { material: Material; positions: number[]; normals: number[] }[];
}

/** A vehicle's model: its body, and each wheel as a `wheel_*` node about its centre. */
export function vehicleScene(parts: readonly Taken[]): Object3D {
  const scene = new Group();
  const body = new Group();
  body.name = 'model';
  scene.add(body);
  // Wheel triangles, gathered into wheels: those touching (within 6 cm) are one wheel.
  const tris: { material: Material; p: number[]; n: number[]; c: Vector3 }[] = [];
  for (const part of parts) {
    const wheel = WHEEL.test(part.material.name);
    if (!wheel) {
      body.add(new Mesh(geometryOf(part.positions, part.normals), part.material));
      continue;
    }
    for (let i = 0; i < part.positions.length; i += 9) {
      const p = part.positions.slice(i, i + 9);
      const n = part.normals.slice(i, i + 9);
      const c = new Vector3(
        (p[0]! + p[3]! + p[6]!) / 3,
        (p[1]! + p[4]! + p[7]!) / 3,
        (p[2]! + p[5]! + p[8]!) / 3,
      );
      tris.push({ material: part.material, p, n, c });
    }
  }
  const wheels = gatherWheels(tris);
  // Front pair first (the vehicle faces +x), each pair left (-z) then right.
  wheels.sort((u, w) => w.max.x + w.min.x - (u.max.x + u.min.x));
  const frontX = wheels.length ? (wheels[0]!.min.x + wheels[0]!.max.x) / 2 : 0;
  const front = wheels.filter((w) => Math.abs((w.min.x + w.max.x) / 2 - frontX) < 0.3);
  const rear = wheels.filter((w) => !front.includes(w));
  const named: [string, Wheel][] = [];
  const pairs = (list: Wheel[], prefix: string): void => {
    const byAxle: Wheel[][] = [];
    for (const w of list) {
      const x = (w.min.x + w.max.x) / 2;
      const axle = byAxle.find((ws) => Math.abs((ws[0]!.min.x + ws[0]!.max.x) / 2 - x) < 0.3);
      if (axle) axle.push(w);
      else byAxle.push([w]);
    }
    byAxle.forEach((ws, k) => {
      ws.sort((u, w) => u.min.z + u.max.z - (w.min.z + w.max.z));
      ws.forEach((w, s) => {
        const side = ws.length === 2 ? (s === 0 ? 'l' : 'r') : `${s}`;
        named.push([`wheel_${prefix}${side}${k === 0 ? '' : k + 1}`, w]);
      });
    });
  };
  pairs(front, 'f');
  pairs(rear, 'r');
  for (const [name, w] of named) {
    const node = new Group();
    node.name = name;
    const centre = new Vector3().addVectors(w.min, w.max).multiplyScalar(0.5);
    node.position.copy(centre);
    for (const part of w.parts) {
      const p = part.positions.map((value, i) => value - centre.getComponent(i % 3));
      node.add(new Mesh(geometryOf(p, part.normals), part.material));
    }
    scene.add(node);
  }
  scene.updateMatrixWorld(true);
  return scene;
}

/**
 * Wheel triangles gathered into wheels: triangles whose centres lie within a wheel's reach of each
 * other are one wheel, and a run of wheels side by side along x (a tandem axle) is split in two.
 */
function gatherWheels(
  tris: readonly { material: Material; p: number[]; n: number[]; c: Vector3 }[],
): Wheel[] {
  const CELL = 0.12;
  const cells = new Map<string, number[]>();
  const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
  tris.forEach((t, i) => {
    const k = key(Math.floor(t.c.x / CELL), Math.floor(t.c.y / CELL), Math.floor(t.c.z / CELL));
    const list = cells.get(k) ?? [];
    list.push(i);
    cells.set(k, list);
  });
  const seen = new Set<string>();
  const groups: number[][] = [];
  for (const start of cells.keys()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const queue = [start];
    const members: number[] = [];
    while (queue.length) {
      const k = queue.pop()!;
      members.push(...cells.get(k)!);
      const [x, y, z] = k.split(',').map(Number) as [number, number, number];
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const n = key(x + dx, y + dy, z + dz);
            if (cells.has(n) && !seen.has(n)) {
              seen.add(n);
              queue.push(n);
            }
          }
    }
    groups.push(members);
  }
  const wheels: Wheel[] = [];
  for (const members of groups) {
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const i of members) {
      const p = tris[i]!.p;
      for (let j = 0; j < 9; j += 3) {
        min.min(new Vector3(p[j], p[j + 1], p[j + 2]));
        max.max(new Vector3(p[j], p[j + 1], p[j + 2]));
      }
    }
    // Wheels touching along x (a tandem axle): as many as the run is wheels long.
    const height = max.y - min.y;
    const along = Math.max(1, Math.round((max.x - min.x) / Math.max(height, 0.1)));
    for (let s = 0; s < along; s++) {
      const x0 = min.x + ((max.x - min.x) * s) / along;
      const x1 = min.x + ((max.x - min.x) * (s + 1)) / along;
      const mine = members.filter((i) => {
        const x = tris[i]!.c.x;
        return s === along - 1 ? x >= x0 : x >= x0 && x < x1;
      });
      if (mine.length === 0) continue;
      wheels.push(wheelOf(tris, mine));
    }
  }
  return wheels;
}

function wheelOf(
  tris: readonly { material: Material; p: number[]; n: number[] }[],
  members: readonly number[],
): Wheel {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const byMaterial = new Map<
    Material,
    { material: Material; positions: number[]; normals: number[] }
  >();
  for (const i of members) {
    const t = tris[i]!;
    for (let j = 0; j < 9; j += 3) {
      min.min(new Vector3(t.p[j], t.p[j + 1], t.p[j + 2]));
      max.max(new Vector3(t.p[j], t.p[j + 1], t.p[j + 2]));
    }
    const part = byMaterial.get(t.material) ?? { material: t.material, positions: [], normals: [] };
    part.positions.push(...t.p);
    part.normals.push(...t.n);
    byMaterial.set(t.material, part);
  }
  return { min, max, parts: [...byMaterial.values()] };
}
