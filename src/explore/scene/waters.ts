/**
 * Reads the water out of a loaded Building's model (`waters.ts`): each sheet's level triangles,
 * by material and height, in model space.
 */
import { Vector3, type BufferGeometry, type Material, type Mesh, type Object3D } from 'three';
import { inTriangles, waterKindOf, type ModelWater } from '../waters';

/** The water sheets of a loaded model (none when it has no water). */
export function waterSheets(root: Object3D, family: string): ModelWater[] {
  return levelSheets(root, (name) => waterKindOf(family, name) !== null);
}

/**
 * The level sheets of a model's materials that pass `test` (water, a racecourse's turf), each
 * material's triangles grouped by height.
 */
export function levelSheets(root: Object3D, test: (material: string) => boolean): ModelWater[] {
  root.updateMatrixWorld(true);
  const sheets = new Map<string, { material: string; tris: number[]; y: number }>();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as
      Material | undefined;
    const name = material?.name ?? '';
    if (!test(name)) return;
    const g = mesh.geometry as BufferGeometry;
    const pos = g.getAttribute('position');
    if (!pos) return;
    const index = g.index;
    const count = index ? index.count : pos.count;
    for (let k = 0; k + 2 < count; k += 3) {
      a.fromBufferAttribute(pos, index ? index.getX(k) : k).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(pos, index ? index.getX(k + 1) : k + 1).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(pos, index ? index.getX(k + 2) : k + 2).applyMatrix4(mesh.matrixWorld);
      // Level, to within a few centimetres: the surface, not a waterfall or a pool's side.
      if (Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y) > 0.05) continue;
      const y = (a.y + b.y + c.y) / 3;
      const key = `${name}@${Math.round(y * 5)}`;
      let sheet = sheets.get(key);
      if (!sheet) sheets.set(key, (sheet = { material: name, tris: [], y }));
      sheet.tris.push(a.x, a.z, b.x, b.z, c.x, c.z);
      sheet.y = Math.max(sheet.y, y);
    }
  });
  return [...sheets.values()].map((s) => ({
    material: s.material,
    tris: Float32Array.from(s.tris),
    y: s.y,
  }));
}

/** Whether a point in model space is in (or on) one of the sheets: a swimmer, a duck. */
export function inSheets(sheets: readonly ModelWater[], x: number, y: number, z: number): boolean {
  for (const s of sheets)
    if (y < s.y + 0.6 && y > s.y - 2 && inTriangles(s.tris, x, z)) return true;
  return false;
}
