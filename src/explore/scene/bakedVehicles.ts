/**
 * Vehicles the art modelled into a Building's own geometry, made drivable: the tug in the Air
 * ambulance base's hangar and the fuel bowser on its apron, the Mounted police's horsebox, and the
 * patrol cars on the Police college's skid pan. Left in the model they could only be looked at.
 *
 * As the Airport's ground vehicles are (`airportVehicles.ts`), each is cut out of its Building's
 * model when it loads (the triangles inside its box, wheels kept apart to turn) into a vehicle model
 * of its own, facing +x round the tile centre, and parked back where it stood as one of the
 * Building's props. Unlike the Airport's, these stand at angles (the skid pan's cars), so each box
 * is turned: its centre, the way the vehicle faces, its length and width, measured from the art
 * (the wheels' spread gives the heading, the headlamps which end is the front). Anyone modelled
 * sitting in one (a driver) goes with neither the vehicle nor the Building.
 */
import { BufferGeometry, Matrix3, Mesh, Vector3, type Material, type Object3D } from 'three';
import type { Manifest, ModelEntry } from '../manifest';
import type { TowSpec } from '../towing';
import { isBakedMaterial } from '../bakedPeople';
import { FLAT, GROUND, vehicleScene, type Taken } from './airportVehicles';
import { isScenery, vehicleFinish } from './vehicleFinish';

/** A lake's water, its edge and the path and piles by it: never part of a boat. */
const WATER = /^custom_(lp_lake|gravel|lp_stone_trim|timber_pile)/;
/** Where a fleet vehicle's model has its tyres' ground and its centre (the tile centre). */
const VEHICLE_GROUND = 0.083;
const VEHICLE_CENTRE = 6.5;
/** How far past the body (metres) a box reaches, to take mirrors and lamps whole. */
const MARGIN = 0.12;

export interface BakedVehicle {
  /** The Building's frame it is modelled in. */
  readonly frame: string;
  /** Its model id: the prefix gives it a kind's handling (`car-`, `truck-`, `tractor-`). */
  readonly model: string;
  /** Its middle across the ground, in the Building's model space (metres). */
  readonly centre: readonly [number, number];
  /** The way it faces: radians from +x towards +z in the Building's model space. */
  readonly forward: number;
  readonly length: number;
  readonly width: number;
  /**
   * The height its tyres stand on (a boat's: the waterline), and the top of it (a beacon, a roof).
   */
  readonly ground: number;
  readonly top: number;
  /** A boat's keel, under its waterline (the box reaches down to it); else its tyres' ground. */
  readonly bottom?: number;
  /**
   * Cut out and not brought back: the Building has a better model of it as one of its props
   * (the racecourse's motorhomes and horse van), so the art's own is only removed.
   */
  readonly replaced?: true;
}

/** The boating lake, and the height of its water in its model. */
export const BOATING_LAKE = 'buildings/boatinglake_l1_3x3_a';
export const LAKE_WATER = 0.32;

/** Measured from the art (see the module comment). */
export const BAKED_VEHICLES: readonly BakedVehicle[] = [
  {
    frame: 'buildings/airambulance_l1_2x2_a',
    model: 'tractor-hangar-tug',
    centre: [5.419, 12.805],
    forward: 0,
    length: 3.04,
    width: 1.56,
    ground: 0.335,
    top: 2.5,
  },
  {
    frame: 'buildings/airambulance_l1_2x2_a',
    model: 'truck-air-ambulance-fuel',
    centre: [20.342, 15.47],
    forward: 0,
    length: 6.23,
    width: 2.68,
    ground: 0.335,
    top: 3.55,
  },
  {
    frame: 'buildings/mountedpolice_l1_3x2_a',
    model: 'truck-police-horsebox',
    centre: [33.8, 17.91],
    forward: Math.PI / 2,
    length: 8.1,
    width: 2.83,
    ground: 0.318,
    top: 3.97,
  },
  {
    frame: 'buildings/policecollege_l1_3x3_a',
    model: 'car-police-college-1',
    centre: [32.887, 24.534],
    forward: -0.1194,
    length: 4.84,
    width: 2.23,
    ground: 0.31,
    top: 2.04,
  },
  {
    frame: 'buildings/policecollege_l1_3x3_a',
    model: 'car-police-college-2',
    centre: [31.59, 33.829],
    forward: -2.925,
    length: 4.84,
    width: 2.23,
    ground: 0.31,
    top: 2.04,
  },
  {
    frame: 'buildings/circus_l1_3x3_a',
    model: 'truck-circus-wagon',
    centre: [36.68, 11.85],
    // Drawbar first.
    forward: Math.PI / 2,
    length: 8.7,
    width: 3.7,
    ground: 0,
    top: 4.15,
  },
  // The racecourse's two motorhomes and horse van in its car park, replaced by detailed, drivable
  // models of their own (its props `van-motorhome-racecourse`, `motorhome-coachbuilt-gold` and
  // `truck-horsebox-racecourse`).
  ...[
    ['motorhome-racecourse-art-1', 73.0],
    ['motorhome-racecourse-art-2', 83.6],
    ['horsebox-racecourse-art', 94.6],
  ].map(([model, x]): BakedVehicle => ({
    frame: 'buildings/racecourse_l1_8x6_a',
    model: model as string,
    centre: [x as number, 74.4],
    forward: 0,
    length: 7.6,
    width: 2.75,
    ground: 0.22,
    top: 3.1,
    replaced: true,
  })),
  // The farm trailers behind the tractors: towed (`FARM_TOWS`), never driven.
  {
    frame: 'buildings/cityfarm_l1_3x3_a',
    model: 'trailer-farm-hay',
    centre: [8.1, 16.25],
    forward: 0,
    length: 4.7,
    width: 2.5,
    ground: 0,
    top: 1.5,
  },
  {
    frame: 'buildings/orchard_l1_2x2_a',
    model: 'trailer-farm-orchard',
    centre: [8.49, 12.87],
    forward: 0,
    length: 4.7,
    width: 2.5,
    ground: 0,
    top: 1.5,
  },
  // The boating lake's rowing boats at the jetty, and its swan pedalos pulled up on the bank.
  ...(['red', 'blue', 'yellow'] as const).map((colour, k): BakedVehicle => ({
    frame: BOATING_LAKE,
    model: `boat-rowing-${colour}`,
    centre: [22.1 + k * 2.08, 23.725],
    // Bow to the bank, transom to the jetty.
    forward: Math.PI / 2,
    length: 2.95,
    width: 1.3,
    ground: LAKE_WATER,
    bottom: 0.1,
    top: 1,
  })),
  ...[22.09, 25.34].map((x, k): BakedVehicle => ({
    frame: BOATING_LAKE,
    model: `boat-swan-${k + 1}`,
    centre: [x, 27.885],
    forward: 0,
    length: 2.9,
    width: 1.6,
    ground: LAKE_WATER,
    bottom: 0,
    top: 2.4,
  })),
];

/**
 * The farm trailers' tows: each tractor's tow point is the drawbar's eye, 2.35 m behind its
 * middle; a trailer has one axle 2.95 m back from its eye (its drawbar is rigid: the turning
 * point is the eye itself).
 */
export const FARM_TOWS: readonly (TowSpec & { readonly tug: string })[] = [
  'trailer-farm-hay',
  'trailer-farm-orchard',
].map((model) => ({
  tug: 'tractor-green',
  hitch: 2.35,
  carts: [{ model, centre: 2.26, front: 0.05, rear: 2.95, tow: 4.6 }],
}));

/** Whether a model is a farm trailer (towed, never driven). */
export function isFarmTrailer(model: string): boolean {
  return FARM_TOWS.some((t) => t.carts.some((c) => c.model === model));
}

/**
 * The water of a lake in a loaded model (`custom_lp_lake`), as triangles across the ground
 * (x, z of each corner in turn, model space): where a boat floats.
 */
export function lakeTriangles(root: Object3D): Float32Array {
  root.updateMatrixWorld(true);
  const out: number[] = [];
  const v = new Vector3();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material;
    if (!/^custom_lp_lake/.test(material?.name ?? '')) return;
    const g = mesh.geometry as BufferGeometry;
    const pos = g.getAttribute('position');
    const index = g.index;
    const count = index ? index.count : pos.count;
    for (let k = 0; k < count; k++) {
      v.fromBufferAttribute(pos, index ? index.getX(k) : k).applyMatrix4(mesh.matrixWorld);
      out.push(v.x, v.z);
    }
  });
  return new Float32Array(out);
}

/** The file a baked vehicle's model is prepared under (cut from its Building's, never downloaded). */
export function bakedVehicleFile(model: string): string {
  return `derived/${model}.glb`;
}

/** The Buildings' model files that have vehicles to cut out, and the vehicles in each. */
export function bakedVehiclesByFile(manifest: Manifest): Map<string, BakedVehicle[]> {
  const out = new Map<string, BakedVehicle[]>();
  for (const v of BAKED_VEHICLES) {
    const entry = manifest.models.get(v.frame);
    if (!entry) continue;
    const list = out.get(entry.file) ?? [];
    list.push(v);
    out.set(entry.file, list);
  }
  return out;
}

/**
 * A point from the Building's model space to the vehicle's: turned so the vehicle faces +x, its
 * centre on the tile centre and its tyres on the fleet's ground.
 */
export function toBakedVehicleSpace(v: BakedVehicle, p: Vector3): Vector3 {
  const c = Math.cos(v.forward);
  const s = Math.sin(v.forward);
  const dx = p.x - v.centre[0];
  const dz = p.z - v.centre[1];
  return p.set(
    VEHICLE_CENTRE + dx * c + dz * s,
    p.y - v.ground + VEHICLE_GROUND,
    VEHICLE_CENTRE - dx * s + dz * c,
  );
}

/** Whether a point (Building model space) is inside a vehicle's turned box. */
export function insideBakedVehicle(v: BakedVehicle, x: number, y: number, z: number): boolean {
  if (y < (v.bottom ?? v.ground) - 0.05 || y > v.top + 0.05) return false;
  const c = Math.cos(v.forward);
  const s = Math.sin(v.forward);
  const dx = x - v.centre[0];
  const dz = z - v.centre[1];
  return (
    Math.abs(dx * c + dz * s) <= v.length / 2 + MARGIN &&
    Math.abs(-dx * s + dz * c) <= v.width / 2 + MARGIN
  );
}

/**
 * The manifest with the Buildings' baked vehicles in it: a vehicle entry for each, and each parked
 * where it stood as one of its Building's props.
 */
export function withBakedVehicles(manifest: Manifest): Manifest {
  const models = new Map(manifest.models);
  let changed = false;
  for (const v of BAKED_VEHICLES) {
    const building = models.get(v.frame);
    if (!building || v.replaced) continue;
    changed = true;
    const half = { l: v.length / 2, w: v.width / 2 };
    const entry: ModelEntry = {
      file: bakedVehicleFile(v.model),
      yaw: 0,
      bounds: [
        [VEHICLE_CENTRE - half.l, VEHICLE_GROUND, VEHICLE_CENTRE - half.w],
        [VEHICLE_CENTRE + half.l, v.top - v.ground + VEHICLE_GROUND, VEHICLE_CENTRE + half.w],
      ],
      bytes: 0,
      triangles: 0,
      anchor: [VEHICLE_CENTRE, 0, VEHICLE_CENTRE],
    };
    models.set(`vehicles/${v.model}_l1_1x1_xp`, entry);
    // Facing `forward` across the Building's ground; a prop's yaw is 0 facing +z.
    const yaw = Math.atan2(Math.cos(v.forward), Math.sin(v.forward));
    const props = [
      ...(building.props ?? []),
      { model: v.model, at: [v.centre[0], v.ground - VEHICLE_GROUND, v.centre[1]] as const, yaw },
    ];
    models.set(v.frame, { ...building, props });
  }
  return changed ? { ...manifest, models } : manifest;
}

/**
 * Cuts `vehicles` out of their Building's loaded model `root`: their triangles leave its meshes,
 * and come back as each vehicle's model, keyed by its file. People sitting in them go with
 * neither. With `keep` false the triangles are only removed.
 */
export function splitBakedVehicles(
  root: Object3D,
  vehicles: readonly BakedVehicle[],
  keep = true,
): Map<string, Object3D> {
  root.updateMatrixWorld(true);
  const taken = vehicles.map(() => [] as Taken[]);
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
    const person = isBakedMaterial(name) && !/^custom_pp_(tyre|bike_|chain)/.test(name);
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
      const k = vehicles.findIndex(
        (v) =>
          insideBakedVehicle(v, centroid.x, centroid.y, centroid.z) &&
          !(GROUND.test(name) && top < v.ground + FLAT) &&
          // A boat's lake stays where it is, and the scenery round a vehicle.
          !WATER.test(name) &&
          !isScenery(name),
      );
      if (k < 0) {
        kept.push(vertex(t), vertex(t + 1), vertex(t + 2));
        continue;
      }
      removed = true;
      const v = vehicles[k]!;
      if (!keep || person || v.replaced) continue;
      let bucket = buckets.get(k);
      if (!bucket) {
        bucket = { material, positions: [], normals: [] };
        buckets.set(k, bucket);
        taken[k]!.push(bucket);
      }
      const cos = Math.cos(v.forward);
      const sin = Math.sin(v.forward);
      for (const [p, j] of [
        [a, t],
        [b, t + 1],
        [c, t + 2],
      ] as const) {
        const q = toBakedVehicleSpace(v, p.clone());
        bucket.positions.push(q.x, q.y, q.z);
        if (nor) {
          // Turned as the positions are.
          const n = new Vector3().fromBufferAttribute(nor, vertex(j)).applyMatrix3(normal);
          n.normalize();
          bucket.normals.push(n.x * cos + n.z * sin, n.y, -n.x * sin + n.z * cos);
        }
      }
    }
    if (removed) g.setIndex(kept);
  }
  const out = new Map<string, Object3D>();
  if (!keep) return out;
  vehicles.forEach((v, k) => {
    if (taken[k]!.length > 0)
      out.set(bakedVehicleFile(v.model), vehicleScene(vehicleFinish(taken[k]!)));
  });
  return out;
}
