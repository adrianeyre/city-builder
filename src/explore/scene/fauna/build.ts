/**
 * The common shape of a species build: the blueprint every animal of that kind shares, how to
 * animate one, and the facts the game reads (size, how deep it floats). Also the helpers every
 * builder uses to turn a sculpted field plus lofted parts into per-material skinned meshes.
 */
import type { BufferGeometry, Material } from 'three';
import type { Animator } from './motion';
import { BoneList, makeBlueprint, type Blueprint, type RigInstance } from './rig';
import { compileField, meshField, type Field, type Prim, type SdfMeshOptions } from './sdf';

export interface Built {
  readonly blueprint: Blueprint;
  readonly animate: (rig: RigInstance, seed: number) => Animator;
  /** Materials and textures to free with the blueprint. */
  readonly owned: ReadonlyArray<{ dispose(): void }>;
}

/** Parts grouped by material while building. */
export class PartSet {
  private readonly groups = new Map<Material, { parts: BufferGeometry[]; castShadow: boolean }>();

  add(material: Material, ...parts: BufferGeometry[]): void {
    const g = this.groups.get(material) ?? { parts: [], castShadow: true };
    g.parts.push(...parts);
    this.groups.set(material, g);
  }

  noShadow(material: Material): void {
    const g = this.groups.get(material);
    if (g) g.castShadow = false;
  }

  blueprint(bones: BoneList): Blueprint {
    return makeBlueprint(
      bones,
      [...this.groups.entries()].map(([material, g]) => ({
        material,
        parts: g.parts,
        castShadow: g.castShadow,
      })),
    );
  }

  get materials(): Material[] {
    return [...this.groups.keys()];
  }
}

/** Compiles and meshes a sculpted body in one go. */
export function sculpt(
  prims: readonly Prim[],
  bones: BoneList,
  opts: Omit<SdfMeshOptions, 'bones'>,
): { field: Field; geometry: BufferGeometry } {
  const field = compileField(prims);
  const geometry = meshField(field, { ...opts, bones: bones.names });
  return { field, geometry };
}
