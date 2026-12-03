/**
 * Draws the rides' moving parts (`rides.ts`): the observation wheels' rims and capsules, the
 * carousels, the drop towers' gondolas and the coaster trains. Each part's model is one instanced
 * mesh for the whole city, its instances placed every frame from the ride's state and its
 * Building's matrix.
 */
import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import type { ModelEntry, RideSpec } from '../manifest';
import type { Placement } from '../placements';
import { createRide, MAT, MAT_FRAME, type RideState } from '../rides';
import { placementMatrix } from './instances';
import type { Part, PreparedModel } from './models';

/** A ride where it stands in the city. */
export interface PlacedRide {
  readonly state: RideState;
  readonly placement: Placement;
  /** The Building's world matrix, and its turn. */
  readonly matrix: Matrix4;
  readonly turn: Quaternion;
}

/** The rides placed in a city: the Buildings with rides recorded in the manifest. */
export function placedRides(
  placements: readonly Placement[],
  models: ReadonlyMap<string, ModelEntry>,
  seed = 0,
): PlacedRide[] {
  const out: PlacedRide[] = [];
  for (const p of placements) {
    if (p.kind !== 'building') continue;
    const entry = models.get(p.frame);
    for (const spec of entry?.rides ?? []) {
      const matrix = placementMatrix(p, entry);
      const turn = new Quaternion();
      matrix.decompose(new Vector3(), turn, new Vector3());
      out.push({ state: createRide(spec, seed + p.tile + out.length), placement: p, matrix, turn });
    }
  }
  return out;
}

/** Every model a ride needs (its parts). */
export function rideFrames(specs: readonly RideSpec[]): string[] {
  return [...new Set(specs.flatMap((s) => Object.values(s.parts)))];
}

export class RideRigs {
  readonly root = new Group();
  readonly rides: readonly PlacedRide[];
  private readonly meshes = new Map<string, InstancedMesh[]>();
  private readonly tmp = new Matrix4();

  constructor(
    rides: readonly PlacedRide[],
    model: (frame: string) => PreparedModel | undefined,
    solid: Material,
    clear: Material,
  ) {
    this.rides = rides;
    this.root.name = 'rides';
    // How many of each part are drawn at once.
    const counts = new Map<string, number>();
    for (const r of rides)
      for (const pose of r.state.parts()) counts.set(pose.frame, (counts.get(pose.frame) ?? 0) + 1);
    // Every helter-skelter has mats for those going down it (one each, at most five at once).
    const slides = rides.filter((r) => r.state.spec.kind === 'slide').length;
    if (slides > 0) this.meshes.set(MAT_FRAME, [this.matMesh(slides * 5)]);
    for (const [frame, count] of counts) {
      if (frame === MAT_FRAME) continue;
      const prepared = model(frame);
      if (prepared) this.meshes.set(frame, this.meshesFor(prepared.body, count, solid, clear));
    }
    this.update(0);
  }

  /** The coir mats: a slab of woven brown fibre, its corners rounded off. */
  private matMesh(count: number): InstancedMesh {
    const g = new BoxGeometry(MAT.width, MAT.thick, MAT.length, 1, 1, 4);
    const mesh = new InstancedMesh(
      g,
      new MeshStandardMaterial({ color: 0x9a6b3a, roughness: 0.95 }),
      count,
    );
    mesh.name = 'slide-mats';
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    this.root.add(mesh);
    return mesh;
  }

  private meshesFor(part: Part, count: number, solid: Material, clear: Material): InstancedMesh[] {
    const out: InstancedMesh[] = [];
    const add = (geometry: Part['solid'], material: Material, isClear: boolean): void => {
      if (!geometry) return;
      const mesh = new InstancedMesh(geometry, material, count);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = !isClear;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      if (isClear) mesh.renderOrder = 2;
      this.root.add(mesh);
      out.push(mesh);
    };
    add(part.solid, solid, false);
    add(part.clear, clear, true);
    for (const t of part.textured) add(t.geometry, t.material, false);
    return out;
  }

  /** Runs every ride on by `dt` seconds and places their parts. */
  update(dt: number): void {
    for (const list of this.meshes.values()) for (const m of list) m.count = 0;
    for (const r of this.rides) {
      r.state.update(dt);
      for (const pose of r.state.parts()) {
        const list = this.meshes.get(pose.frame);
        if (!list || list[0]!.count >= list[0]!.instanceMatrix.count) continue;
        this.tmp.multiplyMatrices(r.matrix, pose.matrix);
        for (const m of list) {
          m.setMatrixAt(m.count, this.tmp);
          m.count += 1;
        }
      }
    }
    for (const list of this.meshes.values())
      for (const m of list) m.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const list of this.meshes.values()) for (const m of list) m.dispose();
    this.meshes.clear();
    this.root.removeFromParent();
  }
}

/** A point in a ride's Building space, in the world. */
export function rideToWorld(r: PlacedRide, local: Vector3): Vector3 {
  return local.clone().applyMatrix4(r.matrix);
}
