/**
 * Cuts the people and bicycles modelled into a Building (`bakedPeople.ts`) out of its loaded GLB,
 * before the model is merged for drawing: their triangles leave the Building's meshes, and what
 * was found is returned so Visitors can stand where the people stood and the bicycles can be
 * parked there to ride.
 */
import { Vector3, type BufferGeometry, type Material, type Mesh, type Object3D } from 'three';
import { isBakedMaterial, scanBaked, type BakedMesh, type BakedScan } from '../bakedPeople';

/** What was found in a model (the triangles taken out are gone from it). */
export type BakedFound = Omit<BakedScan, 'taken'>;

/** Whether a model file is a Building's full model (not its distance copy), which may have people. */
export function mayHavePeople(file: string): boolean {
  return file.startsWith('models/buildings/') && !file.endsWith('.lod.glb');
}

/** Takes the people and bicycles out of a loaded model's meshes; null when it has none. */
export function cutBaked(
  root: Object3D,
  isWater?: (x: number, y: number, z: number) => boolean,
): BakedFound | null {
  root.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as
      Material | undefined;
    if (isBakedMaterial(material?.name ?? '')) meshes.push(mesh);
  });
  if (meshes.length === 0) return null;
  const v = new Vector3();
  const baked: BakedMesh[] = meshes.map((mesh) => {
    const g = mesh.geometry as BufferGeometry;
    const pos = g.getAttribute('position');
    const index = g.index;
    const count = index ? index.count : pos.count;
    const out = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      v.fromBufferAttribute(pos, index ? index.getX(k) : k).applyMatrix4(mesh.matrixWorld);
      out[k * 3] = v.x;
      out[k * 3 + 1] = v.y;
      out[k * 3 + 2] = v.z;
    }
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material;
    return { material: material.name, positions: out };
  });
  const scan = scanBaked(baked, isWater);
  meshes.forEach((mesh, k) => {
    const taken = scan.taken[k]!;
    if (!taken.some((t) => t === 1)) return;
    const g = mesh.geometry as BufferGeometry;
    const index = g.index;
    const kept: number[] = [];
    for (let t = 0; t < taken.length; t++) {
      if (taken[t]) continue;
      for (let c = 0; c < 3; c++) kept.push(index ? index.getX(t * 3 + c) : t * 3 + c);
    }
    g.setIndex(kept);
    // Nothing left of it: not drawn at all.
    if (kept.length === 0) mesh.visible = false;
  });
  const { taken: _taken, ...found } = scan;
  void _taken;
  return found;
}
