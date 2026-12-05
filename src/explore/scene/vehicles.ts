/**
 * Vehicles in the 3D city: the player's vehicle and ambient traffic as rigs whose wheels turn and
 * steer, parked vehicles as instanced whole models, and trains as one object per car. Vehicle GLBs
 * face +x and stand round the tile centre (`anchor`); here every vehicle faces +z at yaw 0 like
 * the Explorer, so each rig turns its model a quarter turn.
 */
import {
  BufferGeometry,
  CircleGeometry,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VEHICLE_SPECS, vehicleKind, type VehicleSpec } from '../driving';
import { AIRCRAFT_SPECS, aircraftType } from '../flying';
import type { ModelEntry } from '../manifest';
import { meshesOf } from './figure';
import { STAND_NODE, foldTurn } from './kickstand';
import { LightBar } from './lightBar';
import type { ModelLibrary, PreparedModel } from './models';
import { GEAR } from '../riding';

/** The fleet model id of a frame name's family (`car-hatch-red` from `vehicles/car-hatch-red_...`). */
export function vehicleFrame(model: string): string {
  return model === 'train' || model === 'bus'
    ? `vehicles/${model}_l1_1x1_x`
    : `vehicles/${model}_l1_1x1_xp`;
}

/** How wide a bicycle is to what it bumps into (metres). */
export const BICYCLE_WIDTH = 0.42;

/** A vehicle's size and handling, from its kind and its model's own bounds when known. */
export function specFor(model: string, entry: ModelEntry | undefined): VehicleSpec {
  const air = aircraftType(model);
  if (air) {
    // Aircraft: their length from the model; their width the fuselage's (people walk under the
    // wings and the rotor), and the handling is `flying.ts`'s.
    const a = AIRCRAFT_SPECS[air];
    const length = entry ? entry.bounds[1][0] - entry.bounds[0][0] : a.length;
    return {
      ...VEHICLE_SPECS.van,
      length: Math.min(length, a.length + 1),
      width: a.bodyWidth,
      wheelbase: a.wheelbase,
    };
  }
  const kind = vehicleKind(model);
  const base = VEHICLE_SPECS[kind];
  if (!entry) return base;
  const [lo, hi] = entry.bounds;
  const length = hi[0] - lo[0];
  const width = hi[2] - lo[2];
  if (!(length > 1 && width > 0.5 && length < 30)) return base;
  // A bicycle's handlebars ride over a cycle stand's hoop beside it: it is as wide as its wheels
  // and the rider's knees, so one parked between stands can be wheeled out.
  const across = kind === 'bicycle' ? Math.min(width, BICYCLE_WIDTH) : width;
  return { ...base, length, width: across, wheelbase: Math.max(1.2, length * 0.6) };
}

/** How a model sits in a rig: its anchor goes to the rig's origin, and +x turns to face +z. */
function placeModel(entry: ModelEntry | undefined, model: PreparedModel): Matrix4 {
  const anchor = entry?.anchor ?? [
    (model.min.x + model.max.x) / 2,
    0,
    (model.min.z + model.max.z) / 2,
  ];
  return new Matrix4()
    .makeRotationY(-Math.PI / 2)
    .multiply(new Matrix4().makeTranslation(-anchor[0], -anchor[1], -anchor[2]));
}

/**
 * Vehicles nearer than this (metres) draw in full detail; further off, their distance copy (about a
 * fifth of the triangles, opaque glass, no interior) when the manifest lists one.
 */
export const VEHICLE_LOD_DISTANCE = 45;

/**
 * Parts that turn on aircraft, by node name, and the axis each turns about in the model's frame
 * (the vehicle faces +x, y is up, z runs across it).
 */
const SPINNER_AXES: readonly [RegExp, 'x' | 'y' | 'z'][] = [
  [/^rotor$/, 'y'],
  [/^tail_rotor$/, 'z'],
  [/^(prop|fan_.*)$/, 'x'],
];

function spinAxis(name: string): 'x' | 'y' | 'z' | null {
  for (const [re, axis] of SPINNER_AXES) if (re.test(name)) return axis;
  return null;
}

/** A tank's turret: it turns about its ring (the node's origin), its gun pointing along +x. */
export const TURRET_NODE = 'turret';

/** Nodes that stay with the body when a vehicle is drawn whole (parked). */
function movingPart(name: string): boolean {
  return (
    name.startsWith('wheel_') ||
    name === 'crank' ||
    name === STAND_NODE ||
    name === TURRET_NODE ||
    spinAxis(name) !== null
  );
}

/**
 * The most a rotor, propeller or fan is drawn turning in one frame (radians). A four-blade rotor
 * looks the same every quarter turn, so a step of more than an eighth of a turn (0.785) reads as
 * turning backwards, and a quarter turn as standing still: at 6 turns a second that happens at
 * 30 or 24 frames a second. Kept under that, the blades always read as turning forwards.
 */
export const MAX_BLADE_STEP = 0.6;

/**
 * The angle to draw a spinning part at this frame: `drawn` moved on by `delta` radians (times
 * `ratio`, for a tail rotor geared faster than the main one), but never more than
 * `MAX_BLADE_STEP`, and never backwards. Pure.
 */
export function bladeAngle(drawn: number, delta: number, ratio = 1): number {
  return drawn + Math.min(MAX_BLADE_STEP, Math.max(0, delta * ratio));
}

/** The see-through disc a rotor or propeller makes when it turns fast. */
const BLUR = new MeshBasicMaterial({
  color: 0x2a2d31,
  transparent: true,
  opacity: 0,
  depthWrite: false,
  side: DoubleSide,
});

/** A spinning part: its pivot, axis, and the blur disc it shows at speed. */
interface Spinner {
  readonly pivot: Object3D;
  readonly axis: 'x' | 'y' | 'z';
  readonly blur: Mesh | null;
}

/** A model's body and wheels, placed in a rig's frame. */
class RigDetail {
  readonly inner = new Group();
  readonly wheels: { pivot: Object3D; spin: Object3D; front: boolean }[] = [];
  /** A bicycle's chainring, cranks and pedals, turning with the wheels through the gears. */
  readonly crank: Object3D | null = null;
  /** A bicycle's kickstand, and the turn that folds it up (null without one). */
  readonly stand: { pivot: Object3D; up: Quaternion } | null = null;
  /** An aircraft's rotors, propeller or engine fans. */
  readonly spinners: Spinner[] = [];
  /** A tank's turret, and its gun's muzzle in the turret's own frame. */
  readonly turret: { pivot: Object3D; muzzle: Vector3 } | null = null;

  constructor(
    model: PreparedModel,
    entry: ModelEntry | undefined,
    material: Material,
    clear: Material,
  ) {
    const inner = this.inner;
    inner.matrixAutoUpdate = false;
    inner.matrix.copy(placeModel(entry, model));
    for (const mesh of meshesOf(model.body, material, clear)) inner.add(mesh);
    const wheelNames =
      entry?.wheels ?? [...model.nodes.keys()].filter((n) => n.startsWith('wheel_'));
    wheelNames.forEach((name, k) => {
      const node = model.nodes.get(name);
      if (!node) return;
      const pivot = new Group();
      pivot.position.copy(node.origin);
      const spin = new Group();
      pivot.add(spin);
      for (const mesh of meshesOf(node.part, material, clear)) spin.add(mesh);
      inner.add(pivot);
      // The first pair listed are the front wheels.
      const front = entry?.steering ? entry.steering.includes(name) : k < 2 || /_f[lr]$/.test(name);
      this.wheels.push({ pivot, spin, front });
    });
    const crank = model.nodes.get('crank');
    if (crank) {
      const pivot = new Group();
      pivot.position.copy(crank.origin);
      for (const mesh of meshesOf(crank.part, material, clear)) pivot.add(mesh);
      inner.add(pivot);
      this.crank = pivot;
    }
    const stand = model.nodes.get(STAND_NODE);
    if (stand?.part.solid) {
      const pivot = new Group();
      pivot.position.copy(stand.origin);
      for (const mesh of meshesOf(stand.part, material, clear)) pivot.add(mesh);
      inner.add(pivot);
      // Its foot: the far end from the pivot.
      const pos = stand.part.solid.getAttribute('position');
      const tip = new Vector3();
      const p = new Vector3();
      for (let k = 0; k < pos.count; k++) {
        p.fromBufferAttribute(pos, k);
        if (p.lengthSq() > tip.lengthSq()) tip.copy(p);
      }
      this.stand = { pivot, up: foldTurn(tip) };
    }
    const turret = model.nodes.get(TURRET_NODE);
    if (turret) {
      const pivot = new Group();
      pivot.position.copy(turret.origin);
      for (const mesh of meshesOf(turret.part, material, clear)) pivot.add(mesh);
      inner.add(pivot);
      // The muzzle: the point of the turret furthest along the gun.
      const muzzle = new Vector3(-Infinity, 0, 0);
      const pos = turret.part.solid?.getAttribute('position');
      const p = new Vector3();
      if (pos)
        for (let k = 0; k < pos.count; k++) {
          p.fromBufferAttribute(pos, k);
          if (p.x > muzzle.x) muzzle.copy(p);
        }
      if (!Number.isFinite(muzzle.x)) muzzle.set(0, 0, 0);
      this.turret = { pivot, muzzle };
    }
    for (const [name, { part, origin }] of model.nodes) {
      const axis = spinAxis(name);
      if (!axis) continue;
      const pivot = new Group();
      pivot.position.copy(origin);
      for (const mesh of meshesOf(part, material, clear)) pivot.add(mesh);
      inner.add(pivot);
      this.spinners.push({ pivot, axis, blur: blurDisc(part, axis, pivot) });
    }
  }
}

/** A blur disc the size of a spinning part's sweep, across its axis (none for small fans). */
function blurDisc(part: { solid: BufferGeometry | null }, axis: 'x' | 'y' | 'z', pivot: Object3D) {
  const g = part.solid;
  if (!g) return null;
  g.computeBoundingBox();
  const box = g.boundingBox!;
  const reach = (k: 'x' | 'y' | 'z'): number =>
    Math.max(Math.abs(box.min[k]), Math.abs(box.max[k]));
  const across = (['x', 'y', 'z'] as const).filter((k) => k !== axis);
  const radius = Math.max(reach(across[0]!), reach(across[1]!));
  if (radius < 0.7) return null;
  const disc = new Mesh(new CircleGeometry(radius, 48), BLUR.clone());
  if (axis === 'y') disc.rotation.x = -Math.PI / 2;
  else if (axis === 'x') disc.rotation.y = Math.PI / 2;
  disc.renderOrder = 3;
  disc.visible = false;
  pivot.parent?.add(disc);
  disc.position.copy(pivot.position);
  // Sits in the blades' plane, at their centre.
  const mid = (box.min[axis] + box.max[axis]) / 2;
  disc.position[axis] += mid;
  return disc;
}

/** A vehicle the player can see move: body and wheels, and its distance copy when it has one. */
export class VehicleRig {
  readonly root = new Group();
  private readonly full: RigDetail;
  private readonly far: RigDetail | null;
  private readonly lamps: NonNullable<PreparedModel['beacons']>;
  private readonly place: Matrix4;
  /** The blue lights, built when they first go on (null until then, or without a light bar). */
  private lightBar: LightBar | null = null;
  /** The rotor's turn at the last frame, and the angles its main and tail blades are drawn at. */
  private lastTurn: number | null = null;
  private drawnMain = 0;
  private drawnTail = 0;

  constructor(
    model: PreparedModel,
    entry: ModelEntry | undefined,
    material: Material,
    clear: Material,
    lod?: PreparedModel,
  ) {
    this.lamps = model.beacons ?? [];
    this.place = placeModel(entry, model);
    this.full = new RigDetail(model, entry, material, clear);
    this.root.add(this.full.inner);
    this.far = lod ? new RigDetail(lod, entry, material, clear) : null;
    if (this.far) {
      this.far.inner.visible = false;
      this.root.add(this.far.inner);
    }
  }

  /** Whether the full model is showing (not the distance copy). */
  get detailed(): boolean {
    return this.full.inner.visible;
  }

  /** Shows the full model within `VEHICLE_LOD_DISTANCE` of `eye`, else the distance copy. */
  setDetail(eye: Vector3, distance = VEHICLE_LOD_DISTANCE): void {
    if (!this.far) return;
    const near = this.root.position.distanceToSquared(eye) < distance * distance;
    this.full.inner.visible = near;
    this.far.inner.visible = !near;
  }

  /** Places the vehicle and turns its wheels (`turn` radians rolled, `steer` radians to the right). */
  pose(
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    roll: number,
    turn: number,
    steer: number,
  ): void {
    this.root.position.set(x, y, z);
    this.root.rotation.set(0, 0, 0);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.y = yaw;
    this.root.rotation.x = -pitch;
    this.root.rotation.z = roll;
    for (const detail of this.far ? [this.full, this.far] : [this.full])
      for (const w of detail.wheels) {
        // In the model's frame the vehicle faces +x and its axles run along z.
        w.spin.rotation.z = -turn;
        w.pivot.rotation.y = w.front ? -steer : 0;
      }
    for (const detail of this.far ? [this.full, this.far] : [this.full])
      if (detail.crank) detail.crank.rotation.z = -turn / GEAR;
  }

  /** Folds a bicycle's kickstand up (being ridden) or puts it down (left standing). */
  setStand(up: boolean): void {
    for (const detail of this.far ? [this.full, this.far] : [this.full]) {
      const s = detail.stand;
      if (!s) continue;
      if (up) s.pivot.quaternion.copy(s.up);
      else s.pivot.quaternion.identity();
    }
  }

  /** Whether the vehicle has a turret to turn (a tank). */
  get hasTurret(): boolean {
    return this.full.turret !== null;
  }

  /**
   * Turns a tank's turret `yaw` radians from straight ahead (positive to the left) and pushes its
   * gun `recoil` metres back.
   */
  aim(yaw: number, recoil = 0): void {
    for (const detail of this.far ? [this.full, this.far] : [this.full]) {
      const t = detail.turret;
      if (!t) continue;
      t.pivot.rotation.y = yaw;
      t.pivot.children.forEach((c) => (c.position.x = -recoil));
    }
  }

  /** Where a tank's gun's muzzle is in the world, and the way it points (unit), or null. */
  muzzle(): { at: Vector3; dir: Vector3 } | null {
    const t = this.full.turret;
    if (!t) return null;
    this.root.updateMatrixWorld(true);
    const at = t.pivot.localToWorld(t.muzzle.clone());
    const back = t.pivot.localToWorld(t.muzzle.clone().setX(t.muzzle.x - 1));
    return { at, dir: at.clone().sub(back).normalize() };
  }

  /** Whether the vehicle has rotors, a propeller or fans to turn (it is an aircraft). */
  get spins(): boolean {
    return this.full.spinners.length > 0;
  }

  /**
   * Turns an aircraft's rotors, propeller and fans on as far as `turn` radians has moved since the
   * last frame (capped so they never strobe); at `speed` (0 to 1) above about half, a see-through
   * disc fades in over the blades.
   */
  spin(turn: number, speed: number): void {
    const fade = Math.max(0, Math.min(1, (speed - 0.45) / 0.45));
    // Drawn a frame at a time, no faster than the eye can follow (see `MAX_BLADE_STEP`).
    const delta = this.lastTurn === null ? 0 : turn - this.lastTurn;
    this.lastTurn = turn;
    this.drawnMain = bladeAngle(this.drawnMain, delta);
    // The tail rotor turns faster than the main one, as it does.
    this.drawnTail = bladeAngle(this.drawnTail, delta, 4.3);
    for (const detail of this.far ? [this.full, this.far] : [this.full])
      for (const s of detail.spinners) {
        s.pivot.rotation[s.axis] = s.axis === 'z' ? this.drawnTail : this.drawnMain;
        if (s.blur) {
          s.blur.visible = fade > 0;
          (s.blur.material as MeshBasicMaterial).opacity = 0.32 * fade;
        }
      }
  }

  /** Whether the vehicle has blue lights (and a siren) to switch on. */
  get hasLights(): boolean {
    return this.lamps.length > 0;
  }

  /** Whether its lights are showing. */
  get lightsOn(): boolean {
    return this.lightBar?.on ?? false;
  }

  /** Flashes its light bar (`t` seconds since it went on), or switches it off. */
  lights(on: boolean, t: number, reduced: boolean): void {
    if (this.lamps.length === 0) return;
    if (on && !this.lightBar) {
      this.lightBar = new LightBar(this.lamps, this.place);
      this.root.add(this.lightBar.root);
    }
    this.lightBar?.update(on, t, reduced);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.lightBar?.dispose();
    this.lightBar = null;
    for (const detail of this.far ? [this.full, this.far] : [this.full])
      for (const s of detail.spinners)
        if (s.blur) {
          s.blur.geometry.dispose();
          (s.blur.material as Material).dispose();
        }
  }
}

/**
 * A whole vehicle at rest (body and wheels) as one geometry per kind of surface: `solid`, and
 * `clear` for its glass, for instancing parked vehicles.
 */
export function wholeGeometry(
  model: PreparedModel,
  entry: ModelEntry | undefined,
): { solid: BufferGeometry | null; clear: BufferGeometry | null } {
  const place = placeModel(entry, model);
  const merge = (
    pick: (p: PreparedModel['body']) => BufferGeometry | null,
  ): BufferGeometry | null => {
    const parts: BufferGeometry[] = [];
    const body = pick(model.body);
    if (body) parts.push(body.clone().applyMatrix4(place));
    for (const [name, { part, origin }] of model.nodes) {
      const g = pick(part);
      if (movingPart(name) && g)
        parts.push(
          g
            .clone()
            .applyMatrix4(
              new Matrix4()
                .copy(place)
                .multiply(new Matrix4().makeTranslation(origin.x, origin.y, origin.z)),
            ),
        );
    }
    if (parts.length === 0) return null;
    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return merged;
  };
  return { solid: merge((p) => p.solid), clear: merge((p) => p.clear) };
}

interface ParkedModel {
  /** Full detail: solid and see-through (glass) parts. */
  readonly near: InstancedMesh[];
  /** The distance copy, when the model has one. */
  readonly far: InstancedMesh[];
  readonly list: { x: number; y: number; z: number; yaw: number; roll?: number }[];
}

/**
 * Parked vehicles: instanced meshes per model (full detail with its glass near the camera, the
 * distance copy further off), refilled when the parked set changes or the camera moves on.
 */
export class ParkedVehicles {
  private readonly models = new Map<string, ParkedModel>();
  private readonly geometries: BufferGeometry[] = [];
  private readonly parent: Object3D;
  private readonly material: Material;
  private readonly clear: Material | null;
  private readonly lastEye = new Vector3(Infinity, 0, 0);

  constructor(parent: Object3D, material: Material, clear?: Material) {
    this.parent = parent;
    this.material = material;
    this.clear = clear ?? null;
  }

  private meshes(
    geometry: { solid: BufferGeometry | null; clear: BufferGeometry | null },
    count: number,
  ): InstancedMesh[] {
    const out: InstancedMesh[] = [];
    if (geometry.solid) {
      const mesh = new InstancedMesh(geometry.solid, this.material, count);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      out.push(mesh);
    }
    if (geometry.clear && this.clear) {
      const mesh = new InstancedMesh(geometry.clear, this.clear, count);
      mesh.renderOrder = 2;
      out.push(mesh);
    }
    for (const mesh of out) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.parent.add(mesh);
    }
    return out;
  }

  /** Draws `vehicles` (all of them, replacing what was drawn), detailed near `eye`. */
  set(
    vehicles: readonly {
      model: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      /** Right-side-down roll (radians): a car half up on the pavement leans to the road. */
      roll?: number;
    }[],
    library: ModelLibrary,
    models: ReadonlyMap<string, ModelEntry>,
    eye?: Vector3,
  ): void {
    const byModel = new Map<string, (typeof vehicles)[number][]>();
    for (const v of vehicles) {
      const list = byModel.get(v.model);
      if (list) list.push(v);
      else byModel.set(v.model, [v]);
    }
    for (const [model, p] of this.models) if (!byModel.has(model)) p.list.length = 0;
    for (const [model, list] of byModel) {
      let p = this.models.get(model);
      const capacity = p?.near[0]?.instanceMatrix.count ?? p?.far[0]?.instanceMatrix.count ?? 0;
      if (!p || capacity < list.length) {
        const entry = models.get(vehicleFrame(model));
        const prepared = entry ? library.get(entry.file) : undefined;
        if (!prepared) continue;
        const lod = entry?.lod ? library.get(entry.lod) : undefined;
        for (const mesh of [...(p?.near ?? []), ...(p?.far ?? [])]) {
          mesh.removeFromParent();
          mesh.dispose();
        }
        const whole = wholeGeometry(prepared, entry);
        const far = lod ? wholeGeometry(lod, entry) : null;
        for (const g of [whole.solid, whole.clear, far?.solid, far?.clear])
          if (g) this.geometries.push(g);
        const count = Math.max(8, list.length * 2);
        p = {
          near: this.meshes(whole, count),
          far: far ? this.meshes({ solid: far.solid, clear: null }, count) : [],
          list: [],
        };
        this.models.set(model, p);
      }
      p.list.length = 0;
      p.list.push(...list);
    }
    this.lastEye.set(Infinity, 0, 0);
    this.update(eye ?? new Vector3(), !eye);
  }

  /**
   * Re-sorts the parked vehicles into full detail and distance copies for an eye at `eye`, when it
   * has moved a few metres (or always, with `allNear` drawing everything in full).
   */
  update(eye: Vector3, allNear = false): void {
    if (!allNear && eye.distanceToSquared(this.lastEye) < 9) return;
    this.lastEye.copy(eye);
    const m = new Matrix4();
    const at = new Vector3();
    const euler = new Euler();
    const d2 = VEHICLE_LOD_DISTANCE * VEHICLE_LOD_DISTANCE;
    for (const p of this.models.values()) {
      let n = 0;
      let f = 0;
      for (const v of p.list) {
        at.set(v.x, v.y, v.z);
        // Turned as a vehicle's rig is: yaw, then roll.
        euler.set(0, v.yaw, v.roll ?? 0, 'YXZ');
        m.makeRotationFromEuler(euler).setPosition(at);
        const near = allNear || p.far.length === 0 || at.distanceToSquared(eye) < d2;
        if (near) {
          for (const mesh of p.near) mesh.setMatrixAt(n, m);
          n += 1;
        } else {
          for (const mesh of p.far) mesh.setMatrixAt(f, m);
          f += 1;
        }
      }
      for (const mesh of p.near) {
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
      }
      for (const mesh of p.far) {
        mesh.count = f;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    for (const p of this.models.values())
      for (const mesh of [...p.near, ...p.far]) {
        mesh.removeFromParent();
        mesh.dispose();
      }
    this.models.clear();
    for (const g of this.geometries) g.dispose();
    this.geometries.length = 0;
  }
}

/** A train's cars as objects, posed from the track, each with its distance copy if it has one. */
export class TrainRig {
  readonly root = new Group();
  private readonly cars: Group[] = [];
  private readonly details: { full: Group; far: Group | null }[] = [];

  constructor(
    model: PreparedModel,
    carNodes: readonly string[],
    material: Material,
    clear: Material,
    lod?: PreparedModel,
  ) {
    const inner = (m: PreparedModel, name: string): Group => {
      const node = m.nodes.get(name);
      const g = new Group();
      // Car nodes face +x with their origin at the car's centre on the railhead.
      g.rotation.y = -Math.PI / 2;
      const parts = node ? meshesOf(node.part, material, clear) : meshesOf(m.body, material, clear);
      for (const mesh of parts) g.add(mesh);
      return g;
    };
    for (const name of carNodes) {
      const car = new Group();
      const full = inner(model, name);
      car.add(full);
      const far = lod && lod.nodes.has(name) ? inner(lod, name) : null;
      if (far) {
        far.visible = false;
        car.add(far);
      }
      this.root.add(car);
      this.cars.push(car);
      this.details.push({ full, far });
    }
  }

  pose(cars: readonly { x: number; y: number; z: number; yaw: number; pitch: number }[]): void {
    cars.forEach((p, k) => {
      const car = this.cars[k];
      if (!car) return;
      car.position.set(p.x, p.y, p.z);
      car.rotation.order = 'YXZ';
      car.rotation.set(-p.pitch, p.yaw, 0);
    });
  }

  /** Each car in full detail within `distance` of `eye`, else its distance copy. */
  setDetail(eye: Vector3, distance = VEHICLE_LOD_DISTANCE * 1.4): void {
    this.cars.forEach((car, k) => {
      const d = this.details[k]!;
      if (!d.far) return;
      const near = car.position.distanceToSquared(eye) < distance * distance;
      d.full.visible = near;
      d.far.visible = !near;
    });
  }

  dispose(): void {
    this.root.removeFromParent();
  }
}
