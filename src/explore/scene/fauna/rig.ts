/**
 * Turns an animal's parts into something that can be put in the scene many times over. A species
 * builds a blueprint once: its bones in their rest pose (positions only; every bone starts
 * unrotated) and one merged, skinned geometry per material. Each animal is then just a fresh set
 * of bones and skinned meshes that share the blueprint's geometry and materials, so sixty ducks
 * cost sixty small skeletons, not sixty copies of the duck.
 *
 * Blueprints and materials live in a module-level cache with reference counts: the first animal
 * of a kind builds it, the last one to be disposed frees it.
 */
import {
  Bone,
  type BufferGeometry,
  Group,
  type Material,
  Matrix4,
  Skeleton,
  SkinnedMesh,
  Sphere,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Vec3 } from './sdf';

export interface BoneDef {
  readonly name: string;
  readonly parent: string | null;
  /** Rest position in the model's space (metres, +z forward, y up). */
  readonly pos: Vec3;
}

export interface MeshDef {
  readonly geometry: BufferGeometry;
  readonly material: Material;
  readonly castShadow: boolean;
}

export interface Blueprint {
  readonly bones: readonly BoneDef[];
  readonly meshes: readonly MeshDef[];
  readonly boneInverses: readonly Matrix4[];
  readonly sphere: Sphere;
  readonly triangles: number;
}

/** Bone names in order, with a lookup from name to index. */
export class BoneList {
  readonly defs: BoneDef[] = [];
  private readonly index = new Map<string, number>();

  add(name: string, parent: string | null, pos: Vec3): number {
    if (this.index.has(name)) throw new Error(`duplicate bone ${name}`);
    if (parent !== null && !this.index.has(parent)) throw new Error(`unknown parent ${parent}`);
    this.index.set(name, this.defs.length);
    this.defs.push({ name, parent, pos });
    return this.defs.length - 1;
  }

  /** The index of a bone; throws if there is none (a builder mistake). */
  of(name: string): number {
    const i = this.index.get(name);
    if (i === undefined) throw new Error(`unknown bone ${name}`);
    return i;
  }

  pos(name: string): Vec3 {
    return this.defs[this.of(name)]!.pos;
  }

  get names(): string[] {
    return this.defs.map((d) => d.name);
  }
}

/** Merges the parts that share a material into one geometry. */
export function mergeParts(parts: readonly BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts as BufferGeometry[], false);
  if (!merged) throw new Error('fauna parts do not share attributes');
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/** Packs bones and per-material parts into a blueprint. */
export function makeBlueprint(
  bones: BoneList,
  groups: ReadonlyArray<{ parts: BufferGeometry[]; material: Material; castShadow?: boolean }>,
): Blueprint {
  const meshes: MeshDef[] = [];
  const sphere = new Sphere();
  let triangles = 0;
  for (const g of groups) {
    if (g.parts.length === 0) continue;
    const geometry = mergeParts(g.parts);
    triangles += (geometry.index?.count ?? 0) / 3;
    if (geometry.boundingSphere) {
      if (sphere.isEmpty()) sphere.copy(geometry.boundingSphere);
      else sphere.union(geometry.boundingSphere);
    }
    meshes.push({ geometry, material: g.material, castShadow: g.castShadow ?? true });
  }
  // Generous, so a raised head or swinging tail is never culled.
  sphere.radius *= 1.35;
  const boneInverses = bones.defs.map((d) =>
    new Matrix4().makeTranslation(-d.pos[0], -d.pos[1], -d.pos[2]),
  );
  return { bones: bones.defs, meshes, boneInverses, sphere, triangles };
}

export function disposeBlueprint(bp: Blueprint): void {
  for (const m of bp.meshes) m.geometry.dispose();
}

/** One animal's skeleton and meshes. */
export interface RigInstance {
  /** Holds the skeleton and meshes, in model space. */
  readonly group: Group;
  readonly bones: ReadonlyMap<string, Bone>;
  /** Each bone's rest position relative to its parent. */
  readonly rest: ReadonlyMap<string, Vector3>;
  readonly meshes: readonly SkinnedMesh[];
}

export function instantiate(bp: Blueprint): RigInstance {
  const group = new Group();
  const bones = new Map<string, Bone>();
  const rest = new Map<string, Vector3>();
  const list: Bone[] = [];
  for (const d of bp.bones) {
    const bone = new Bone();
    bone.name = d.name;
    const parent = d.parent === null ? null : bp.bones.find((b) => b.name === d.parent);
    const local = new Vector3(...d.pos);
    if (parent) local.sub(new Vector3(...parent.pos));
    bone.position.copy(local);
    rest.set(d.name, local.clone());
    if (d.parent === null) group.add(bone);
    else bones.get(d.parent)!.add(bone);
    bones.set(d.name, bone);
    list.push(bone);
  }
  const skeleton = new Skeleton(
    list,
    bp.boneInverses.map((m) => m.clone()),
  );
  const meshes: SkinnedMesh[] = [];
  const identity = new Matrix4();
  for (const m of bp.meshes) {
    const mesh = new SkinnedMesh(m.geometry, m.material);
    mesh.bind(skeleton, identity);
    mesh.castShadow = m.castShadow;
    mesh.receiveShadow = false;
    mesh.boundingSphere = bp.sphere.clone();
    group.add(mesh);
    meshes.push(mesh);
  }
  return { group, bones, rest, meshes };
}

// --- Shared, reference-counted cache ------------------------------------------------------------

interface Entry {
  value: unknown;
  refs: number;
  dispose: () => void;
}

const cache = new Map<string, Entry>();

/** The cached value for `key`, building it on first use; each call must be paired with a release. */
export function acquire<T>(key: string, build: () => T, dispose: (value: T) => void): T {
  const hit = cache.get(key);
  if (hit) {
    hit.refs++;
    return hit.value as T;
  }
  const value = build();
  cache.set(key, { value, refs: 1, dispose: () => dispose(value) });
  return value;
}

export function release(key: string): void {
  const hit = cache.get(key);
  if (!hit) return;
  hit.refs--;
  if (hit.refs <= 0) {
    hit.dispose();
    cache.delete(key);
  }
}

/** How many shared things are alive (for tests). */
export function cacheSize(): number {
  return cache.size;
}
