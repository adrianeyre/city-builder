/**
 * Loads the GLB models Explore needs (ADR-0014) and prepares them for drawing. Each model's parts
 * are merged into one geometry per kind of surface, with the material's colour, roughness,
 * metalness, glow and surface class baked into vertex attributes, so a whole Building is a single
 * instanced draw (see `cityMaterial.ts`). Textured parts (the ground, water and rock) keep their
 * own materials. Named nodes the game moves (wheels, train cars, the Explorer's body parts) are
 * kept apart.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Material,
  Matrix3,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Texture,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  beaconLamps,
  isBeaconMaterial,
  lampBoxes,
  type BeaconLamp,
  type LampBox,
} from '../beacons';
import { isFlashMaterial } from '../speedCameras';
import { signalLensOf, type SignalLens } from '../signalLenses';
import type { ModelEntry } from '../manifest';
import { isSoftPlanting, surfaceClass } from './surfaces';
import { cutBaked, mayHavePeople, type BakedFound } from './bakedCut';
import { inSheets, levelSheets, waterSheets } from './waters';
import { courseFromRing, type Course, type RailGap } from '../racing';
import { cutRailGap } from './railGap';
import { cutGate, hasGate } from './gates';
import type { ModelGate } from '../gates';
import type { ModelWater } from '../waters';
import { cutKickstand, hasKickstand } from './kickstand';
import { jointMap } from './skinJoints';

/** Geometry of one kind of surface in a model, with colour and surface attributes baked in. */
export interface Part {
  readonly solid: BufferGeometry | null;
  /** See-through parts (tints, water features), drawn after everything else. */
  readonly clear: BufferGeometry | null;
  /** Parts with their own textures, as loaded. */
  readonly textured: readonly { geometry: BufferGeometry; material: Material }[];
  /**
   * Runs of `solid`'s vertices (first, end) that are soft planting (grass, flowers, crops): stood
   * on but walked through. Only for unindexed parts.
   */
  readonly soft?: readonly (readonly [number, number])[];
}

/** A model ready to draw: its whole body, and any named parts kept apart. */
export interface PreparedModel {
  readonly url: string;
  readonly body: Part;
  /** Named nodes kept apart (wheels, cars, body parts), each relative to its node's origin. */
  readonly nodes: ReadonlyMap<string, { part: Part; origin: Vector3 }>;
  /** A vehicle's blue lamps (police, ambulance and fire), found from their glow; none elsewhere. */
  readonly beacons?: readonly BeaconLamp[];
  /** A traffic lights model's lenses, found from their materials; none elsewhere. */
  readonly signals?: readonly SignalLens[];
  /** A speed camera model's flash lenses (one per camera), found from their material. */
  readonly flashes?: readonly LampBox[];
  /** Model-space bounds. */
  readonly min: Vector3;
  readonly max: Vector3;
  readonly triangles: number;
}

/** Glazed walls with no room modelled behind them: drawn solid. */
export function isCurtainWall(material: string): boolean {
  return /aqua_glass/.test(material);
}

/** The key speed cameras' flash lenses are gathered under. */
const FLASH_KEY = 'flash';

const tmpColor = new Color();
const tmpNormal = new Matrix3();

interface Bucket {
  positions: number[];
  normals: number[];
  colors: number[];
  surfaces: number[];
  uvs: number[] | null;
  /** Triangle indices, when the model is kept indexed (see `PrepareOptions.indexed`). */
  indices: number[] | null;
  /**
   * Skinned people's art: each vertex's four joints (indices into `SKIN_JOINTS`) and weights.
   * Kept only while every mesh in the bucket has them (`skinned`); null once one has not.
   */
  joints: number[] | null;
  weights: number[] | null;
  /** Whether any mesh has gone into the bucket yet (the first decides whether it is skinned). */
  started: boolean;
}

function bucket(indexed = false): Bucket {
  return {
    positions: [],
    normals: [],
    colors: [],
    surfaces: [],
    uvs: null,
    indices: indexed ? [] : null,
    joints: null,
    weights: null,
    started: false,
  };
}

function toGeometry(b: Bucket): BufferGeometry | null {
  if (b.positions.length === 0) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(b.positions), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(b.normals), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(b.colors), 3));
  g.setAttribute('surface', new BufferAttribute(new Float32Array(b.surfaces), 4));
  if (b.joints && b.weights) {
    g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(b.joints), 4));
    g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(b.weights), 4));
  }
  if (b.indices) {
    const big = b.positions.length / 3 > 65535;
    g.setIndex(
      new BufferAttribute(big ? new Uint32Array(b.indices) : new Uint16Array(b.indices), 1),
    );
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** The glow a material gives off, as a share of its own colour. */
function glowOf(m: MeshStandardMaterial): number {
  const e = m.emissive;
  const lum = (e.r + e.g + e.b) / 3;
  return lum * (m.emissiveIntensity ?? 1) * 2.2;
}

/**
 * Appends one mesh's triangles (non-indexed) in the space of `base` to the right bucket. Textured
 * meshes are cloned as they are instead.
 */
function addMesh(
  mesh: Mesh,
  base: Matrix4,
  solid: Bucket,
  clear: Bucket,
  textured: { geometry: BufferGeometry; material: Material }[],
  beacons?: number[],
  signals?: Map<string, number[]>,
  soft?: [number, number][],
  joints?: Uint8Array,
): number {
  const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as
    MeshStandardMaterial | undefined;
  const geometry = mesh.geometry as BufferGeometry;
  const matrix = new Matrix4().copy(base).multiply(mesh.matrixWorld);
  tmpNormal.getNormalMatrix(matrix);
  if (material?.map) {
    const g = unquantized(geometry.clone());
    g.applyMatrix4(matrix);
    textured.push({ geometry: g, material });
    const n = g.index ? g.index.count : g.attributes['position']!.count;
    return n / 3;
  }
  const pos = geometry.attributes['position']!;
  const nor = geometry.attributes['normal'];
  const col = geometry.attributes['color'];
  const index = geometry.index;
  const count = index ? index.count : pos.count;
  const name = material?.name ?? '';
  // A Building's curtain wall (the aquarium's) is glazing with nothing modelled behind it: drawn
  // as see-through it showed an empty shell, so it is drawn as solid, reflective glass.
  const transparent =
    !!material && (material.transparent || material.opacity < 0.99) && !isCurtainWall(name);
  const out = transparent ? clear : solid;
  const base3 = material?.color ?? new Color(1, 1, 1);
  const rough = material?.roughness ?? 0.8;
  const metal = material?.metalness ?? 0;
  const glow = material ? glowOf(material) : 0;
  const cls = surfaceClass(name);
  const alpha = material?.opacity ?? 1;
  const v = new Vector3();
  const n = new Vector3();
  let lamp = beacons && isBeaconMaterial(name) ? beacons : null;
  const lens = signals ? signalLensOf(name) : null;
  // Traffic lights' lenses and speed cameras' flash lenses, gathered by kind.
  const key = lens ? `${lens.colour}_${lens.axis}` : isFlashMaterial(name) ? FLASH_KEY : null;
  if (key && signals) {
    lamp = signals.get(key) ?? [];
    signals.set(key, lamp);
  }
  // Indexed buckets take each vertex once and the triangles as indices into them.
  const indexed = out.indices !== null;
  if (soft && !indexed && out === solid && isSoftPlanting(name)) {
    const first = out.positions.length / 3;
    soft.push([first, first + count]);
  }
  if (indexed) {
    const first = out.positions.length / 3;
    for (let k = 0; k < count; k++) out.indices!.push(first + (index ? index.getX(k) : k));
  }
  const vertices = indexed ? pos.count : count;
  // Skinned people's art: a bucket stays skinned only while every mesh in it is.
  const skinIndex = geometry.attributes['_joints'];
  const skinWeight = geometry.attributes['_weights'];
  const skinned = !!(joints && skinIndex && skinWeight && indexed);
  if (!out.started) {
    out.started = true;
    if (skinned) {
      out.joints = [];
      out.weights = [];
    }
  } else if (!skinned) {
    out.joints = null;
    out.weights = null;
  }
  if (out.joints && out.weights && skinIndex && skinWeight && joints)
    for (let k = 0; k < vertices; k++)
      for (let c = 0; c < 4; c++) {
        out.joints.push(joints[skinIndex.getComponent(k, c)] ?? 0);
        out.weights.push(skinWeight.getComponent(k, c));
      }
  for (let k = 0; k < vertices; k++) {
    const i = indexed ? k : index ? index.getX(k) : k;
    v.fromBufferAttribute(pos, i).applyMatrix4(matrix);
    out.positions.push(v.x, v.y, v.z);
    lamp?.push(v.x, v.y, v.z);
    if (nor) n.fromBufferAttribute(nor, i).applyMatrix3(tmpNormal).normalize();
    else n.set(0, 1, 0);
    out.normals.push(n.x, n.y, n.z);
    tmpColor.copy(base3);
    if (col && material?.vertexColors)
      tmpColor.multiply(new Color(col.getX(i), col.getY(i), col.getZ(i)));
    out.colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    // A see-through part keeps its opacity where solid ones keep their glow.
    out.surfaces.push(rough, metal, transparent ? alpha : glow, cls);
  }
  // Recompute flat normals for meshes exported without any.
  return count / 3;
}

/**
 * The geometry with its positions and normals as plain floats. Quantized GLBs store them as
 * normalized integers (-1 to 1) under a scaled node; transforming those in place would clamp every
 * vertex back into -1 to 1 and shrink the model (a 13 m Rock face to a 2 m block).
 */
export function unquantized(g: BufferGeometry): BufferGeometry {
  for (const name of ['position', 'normal']) {
    const a = g.getAttribute(name);
    if (!a || (a.array instanceof Float32Array && !a.normalized && 'isBufferAttribute' in a))
      continue;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++)
      for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
    g.setAttribute(name, new BufferAttribute(out, a.itemSize));
  }
  return g;
}

function prepare(
  root: Object3D,
  base: Matrix4,
  skip: (o: Object3D) => boolean,
  indexed = false,
  beacons?: number[],
  signals?: Map<string, number[]>,
  joints?: Uint8Array,
): { part: Part; triangles: number } {
  const solid = bucket(indexed);
  const clear = bucket(indexed);
  const textured: { geometry: BufferGeometry; material: Material }[] = [];
  const soft: [number, number][] = [];
  let triangles = 0;
  const visit = (o: Object3D): void => {
    if (o !== root && skip(o)) return;
    if ((o as Mesh).isMesh)
      triangles += addMesh(o as Mesh, base, solid, clear, textured, beacons, signals, soft, joints);
    for (const c of o.children) visit(c);
  };
  visit(root);
  return {
    part: {
      solid: toGeometry(solid),
      clear: toGeometry(clear),
      textured,
      ...(soft.length ? { soft } : {}),
    },
    triangles,
  };
}

/** Whether a node is one of those kept apart: wheels, train cars, Explorer body parts. */
export type KeepApart = (name: string) => boolean;

/**
 * A vehicle's moving parts: wheels, train cars, a bicycle's crank, and an aircraft's rotors,
 * propeller and engine fans (left in the body, these could never turn).
 */
export const VEHICLE_NODES: KeepApart = (name) =>
  /^(wheel_|car_\d|crank$|stand$|gate$|rotor$|tail_rotor$|prop$|fan_|turret$)/.test(name);

/**
 * Turns a loaded GLB into a prepared model. `indexed` keeps the GLB's indexing (each vertex once,
 * shared by its triangles): the Explorer's smooth bodies and clothes take about a sixth of the
 * memory that way. Buildings stay unindexed, as the collision and chimney code reads them as
 * triangle lists (`partPositions`).
 */
export function prepareModel(
  gltf: GLTF,
  url: string,
  keepApart: KeepApart,
  indexed = false,
): PreparedModel {
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  // People's art lists the joints its vertices are skinned to.
  const extras = (gltf.asset as { extras?: { joints?: unknown } } | undefined)?.extras;
  const joints = Array.isArray(extras?.joints) ? jointMap(extras.joints) : undefined;
  const kept = new Map<string, Object3D>();
  scene.traverse((o) => {
    if (
      o !== scene &&
      o.name &&
      keepApart(o.name) &&
      ![...kept.values()].some((k) => isAncestor(k, o))
    )
      kept.set(o.name, o);
  });
  const identity = new Matrix4();
  const lamps: number[] = [];
  const lenses = new Map<string, number[]>();
  const body = prepare(
    scene,
    identity,
    (o) => kept.has(o.name) && kept.get(o.name) === o,
    indexed,
    lamps,
    lenses,
    joints,
  );
  const nodes = new Map<string, { part: Part; origin: Vector3 }>();
  let triangles = body.triangles;
  for (const [name, node] of kept) {
    const origin = new Vector3().setFromMatrixPosition(node.matrixWorld);
    const toLocal = new Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z);
    const p = prepare(node, toLocal, () => false, indexed, undefined, undefined, joints);
    triangles += p.triangles;
    nodes.set(name, { part: p.part, origin });
  }
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  scene.traverse((o) => {
    const g = (o as Mesh).geometry as BufferGeometry | undefined;
    if (!(o as Mesh).isMesh || !g) return;
    g.computeBoundingBox();
    const box = g.boundingBox!.clone().applyMatrix4(o.matrixWorld);
    min.min(box.min);
    max.max(box.max);
  });
  // The loaded originals are no longer needed: everything is copied out.
  disposeObject(scene, true);
  const beacons = beaconLamps(lamps);
  const signals: SignalLens[] = [];
  let flashes: LampBox[] = [];
  for (const [key, positions] of lenses) {
    if (key === FLASH_KEY) {
      flashes = lampBoxes(positions);
      continue;
    }
    const [colour, axis] = key.split('_') as [SignalLens['colour'], SignalLens['axis']];
    for (const box of lampBoxes(positions)) signals.push({ colour, axis, ...box });
  }
  return {
    url,
    body: body.part,
    nodes,
    ...(beacons.length ? { beacons } : {}),
    ...(signals.length ? { signals } : {}),
    ...(flashes.length ? { flashes } : {}),
    min,
    max,
    triangles,
  };
}

function isAncestor(a: Object3D, b: Object3D): boolean {
  for (let p = b.parent; p; p = p.parent) if (p === a) return true;
  return false;
}

/** Frees an object's geometries (and, if asked, materials and their textures). */
export function disposeObject(root: Object3D, materials: boolean): void {
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    if (!materials) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!m) continue;
      for (const value of Object.values(m)) if (value instanceof Texture) value.dispose();
      m.dispose();
    }
  });
}

export function disposePart(part: Part): void {
  part.solid?.dispose();
  part.clear?.dispose();
  for (const t of part.textured) {
    t.geometry.dispose();
    for (const value of Object.values(t.material)) if (value instanceof Texture) value.dispose();
    t.material.dispose();
  }
}

export function disposeModel(model: PreparedModel): void {
  disposePart(model.body);
  for (const { part } of model.nodes.values()) disposePart(part);
}

/** Every vertex position of a part's solid geometry (non-indexed xyz triples). */
export function partPositions(part: Part): Float32Array {
  const a = part.solid?.attributes['position']?.array as Float32Array | undefined;
  return a ?? new Float32Array(0);
}

/**
 * Every triangle of a part as non-indexed xyz triples, for collision: solid, see-through (glass
 * walls and screens block as much as brick) and textured geometry alike. `soft` flags each
 * triangle that is soft planting (see `Part.soft`).
 */
export function collisionTriangles(part: Part): { positions: Float32Array; soft: Uint8Array } {
  const pieces: ArrayLike<number>[] = [];
  const add = (g: BufferGeometry | null): void => {
    const pos = g?.getAttribute('position');
    if (!g || !pos) return;
    const index = g.index;
    if (!index && pos.array instanceof Float32Array && pos.itemSize === 3 && !pos.normalized) {
      pieces.push(pos.array);
      return;
    }
    const count = index ? index.count : pos.count;
    const out = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      const i = index ? index.getX(k) : k;
      out[k * 3] = pos.getX(i);
      out[k * 3 + 1] = pos.getY(i);
      out[k * 3 + 2] = pos.getZ(i);
    }
    pieces.push(out);
  };
  add(part.solid);
  add(part.clear);
  for (const t of part.textured) add(t.geometry);
  const positions = new Float32Array(pieces.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of pieces) {
    positions.set(p, at);
    at += p.length;
  }
  const soft = new Uint8Array(positions.length / 9);
  // The solid geometry comes first, so its vertex runs are the triangles' own.
  for (const [first, end] of part.soft ?? [])
    soft.fill(1, Math.floor(first / 3), Math.ceil(end / 3));
  return { positions, soft };
}

/** Whether a model file is a go-kart circuit (full or distance model). */
export function isKartTrack(file: string): boolean {
  return /(^|\/)buildings\/gokart_/.test(file);
}

/**
 * Paves a go-kart circuit: the art lays its run-off and infield as lawn, which reads as a field
 * of green round a thin ribbon of track; a karting venue is tarmac all over. The lawn's meshes
 * take the track's own tarmac material (and so its surface and colour).
 */
export function paveKartTrack(root: Object3D): number {
  let tarmac: Material | null = null;
  const lawn: Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const m = mesh.material as Material;
    if (/kart_tarmac/.test(m.name)) tarmac = m;
    else if (/^(lawn|lawn_tile|grass)$/.test(m.name)) lawn.push(mesh);
  });
  if (!tarmac) return 0;
  for (const mesh of lawn) mesh.material = tarmac;
  return lawn.length;
}

/**
 * Fetches and prepares GLB files with a few downloads at once, caching each file. One per Explore
 * visit: `dispose` frees everything it loaded.
 */
export class ModelLibrary {
  private readonly loader: GLTFLoader;
  private readonly ktx2: KTX2Loader;
  private readonly cache = new Map<string, Promise<PreparedModel | null>>();
  private readonly ready = new Map<string, PreparedModel>();
  private readonly base: string;
  private active = 0;
  private readonly queue: (() => void)[] = [];
  private disposed = false;
  /**
   * Models cut out of another file when it loads (`addSplit`): each source file's cutter, and the
   * source each derived file comes from.
   */
  private readonly splits = new Map<string, (root: Object3D) => Map<string, Object3D>>();
  private readonly derivedFrom = new Map<string, string>();
  /** The people and bicycles cut out of each Building's model as it loaded (`bakedCut.ts`). */
  private readonly baked = new Map<string, BakedFound>();
  /** The gates cut out of each Building's model to swing open (`scene/gates.ts`). */
  private readonly gates = new Map<string, ModelGate[]>();
  /** The water sheets of each Building's model (`scene/waters.ts`). */
  private readonly waters = new Map<string, ModelWater[]>();
  /** The course round each racecourse's turf (`racing.ts`). */
  private readonly courses = new Map<string, Course>();
  /** The gap cut in each racecourse's outer rail (`scene/railGap.ts`). */
  private readonly railGaps = new Map<string, RailGap>();
  /** Bytes downloaded so far. */
  bytes = 0;

  constructor(base: string, renderer: WebGLRenderer) {
    this.base = base;
    // Three.js bundles its Basis transcoder with this chunk, so it loads only with Explore.
    this.ktx2 = new KTX2Loader().detectSupport(renderer);
    this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(this.ktx2);
  }

  private async slot<T>(work: () => Promise<T>): Promise<T> {
    if (this.active >= 6) await new Promise<void>((resolve) => this.queue.push(resolve));
    this.active += 1;
    try {
      return await work();
    } finally {
      this.active -= 1;
      this.queue.shift()?.();
    }
  }

  /**
   * Cuts models out of `source` when it loads: `cut` takes them out of its loaded scene and returns
   * them keyed by the file each is then known by (listed in `derived`, never downloaded). Those
   * are prepared as vehicles (wheels kept apart).
   */
  addSplit(
    source: string,
    derived: readonly string[],
    cut: (root: Object3D) => Map<string, Object3D>,
  ): void {
    this.splits.set(source, cut);
    for (const file of derived) this.derivedFrom.set(file, source);
  }

  /**
   * Loads a model file (relative to the manifest), or null when it cannot be loaded. A file is
   * prepared once, the first way it is asked for (`indexed`: see `prepareModel`).
   */
  load(
    file: string,
    keepApart: KeepApart = VEHICLE_NODES,
    indexed = false,
  ): Promise<PreparedModel | null> {
    const cached = this.cache.get(file);
    if (cached) return cached;
    const source = this.derivedFrom.get(file);
    if (source) {
      // Cut out of its source when that loads.
      const derived = this.load(source).then(() => this.ready.get(file) ?? null);
      this.cache.set(file, derived);
      return derived;
    }
    const url = `${this.base}${file}`;
    const promise = this.slot(async () => {
      if (this.disposed) return null;
      try {
        const gltf = await this.loader.loadAsync(url, (event) => {
          if (event.lengthComputable && event.loaded === event.total) this.bytes += event.total;
        });
        if (this.disposed) {
          disposeObject(gltf.scene, true);
          return null;
        }
        const cut = this.splits.get(file);
        if (cut)
          for (const [name, scene] of cut(gltf.scene)) {
            const derived = prepareModel(
              { scene } as unknown as GLTF,
              `${this.base}${name}`,
              VEHICLE_NODES,
            );
            this.ready.set(name, derived);
          }
        // A go-kart circuit is paved all over: its lawn becomes the track's tarmac.
        if (isKartTrack(file)) paveKartTrack(gltf.scene);
        // A bicycle's kickstand is cut out to fold up while it is ridden.
        if (hasKickstand(file)) cutKickstand(gltf.scene);
        // A dog park's inner gate is cut out to swing open (`scene/gates.ts`).
        if (hasGate(file)) {
          const gate = cutGate(gltf.scene, file);
          if (gate) this.gates.set(file, [gate]);
        }
        if (mayHavePeople(file)) {
          const family = (file.split('/').pop() ?? '').split('_')[0] ?? '';
          const sheets = waterSheets(gltf.scene, family);
          if (sheets.length > 0) this.waters.set(file, sheets);
          // A racecourse's turf: the horses race round it (`racing.ts`).
          let course: Course | null = null;
          if (family === 'racecourse') {
            const turf = levelSheets(gltf.scene, (m) => /rc_turf/.test(m));
            const tris = turf.flatMap((t) => [...t.tris]);
            course = courseFromRing(tris, Math.max(0, ...turf.map((t) => t.y)));
            if (course) this.courses.set(file, course);
          }
          const found = cutBaked(gltf.scene, (x, y, z) => inSheets(sheets, x, y, z));
          if (found) this.baked.set(file, found);
          // A gap in the outer rail, to ride off the course (after the people are taken out, so
          // none stands in the way).
          if (course) {
            const gap = cutRailGap(gltf.scene, course);
            if (gap) this.railGaps.set(file, gap);
          }
        }
        const model = prepareModel(gltf, url, keepApart, indexed);
        this.ready.set(file, model);
        return model;
      } catch (error) {
        console.warn(`Explore: could not load ${url}`, error);
        return null;
      }
    });
    this.cache.set(file, promise);
    return promise;
  }

  /** A model already loaded, by its file. */
  get(file: string): PreparedModel | undefined {
    return this.ready.get(file);
  }

  /** The gates cut out of a loaded Building's file to swing open, if any. */
  gatesOf(file: string): readonly ModelGate[] | undefined {
    return this.gates.get(file);
  }

  /** The people and bicycles that were modelled into a loaded Building's file, if any. */
  bakedOf(file: string): BakedFound | undefined {
    return this.baked.get(file);
  }

  /** The racing course round a loaded racecourse's turf, if it has one. */
  courseOf(file: string): Course | undefined {
    return this.courses.get(file);
  }

  /** The gap cut in a loaded racecourse's outer rail, if it has one. */
  railGapOf(file: string): RailGap | undefined {
    return this.railGaps.get(file);
  }

  /** The water sheets of a loaded Building's file, if it has any. */
  watersOf(file: string): readonly ModelWater[] | undefined {
    return this.waters.get(file);
  }

  /** Loads the model for a frame from the manifest (and its distant stand-in when it has one). */
  async loadEntry(entry: ModelEntry, withLod = true): Promise<void> {
    await Promise.all([
      this.load(entry.file),
      ...(withLod && entry.lod ? [this.load(entry.lod)] : []),
    ]);
  }

  dispose(): void {
    this.disposed = true;
    for (const model of this.ready.values()) disposeModel(model);
    this.ready.clear();
    this.cache.clear();
    this.ktx2.dispose();
  }
}
