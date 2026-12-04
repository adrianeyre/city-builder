/**
 * Cuts a gap in a racecourse's outer rail (`racing.ts`, `chooseRailGap`) out of its loaded GLB,
 * before the model is merged for drawing and its footprint is taken for collision: the rail's
 * posts and boards, the hedge behind them and any marker boards there leave the model's meshes, so
 * the Explorer can ride (or walk) off the course and out into the city.
 */
import { Vector3, type BufferGeometry, type Material, type Mesh, type Object3D } from 'three';
import {
  chooseRailGap,
  courseAt,
  courseFrame,
  inRailGap,
  type Course,
  type RailGap,
} from '../racing';

/** What a rail gap takes out: the white rail, the hedge along it and the red marker boards. */
const CUT = /^(paint_white|hedge|paint_red)$/;
/** Heights (metres over the turf) of what stands in the way: from knee height to over a rider. */
const BODY = [0.15, 2.2] as const;
/** Edges are tested every so often along their length, so a long rail board is caught. */
const STEP = 0.4;

/** Cuts the gap out of a racecourse model (in model space); null, leaving it whole, if none fits. */
export function cutRailGap(root: Object3D, course: Course): RailGap | null {
  root.updateMatrixWorld(true);
  const meshes: { mesh: Mesh; cut: boolean; tris: Float32Array }[] = [];
  const v = new Vector3();
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as
      Material | undefined;
    const g = mesh.geometry as BufferGeometry;
    const pos = g.getAttribute('position');
    if (!pos) return;
    const index = g.index;
    const count = index ? index.count : pos.count;
    const tris = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      v.fromBufferAttribute(pos, index ? index.getX(k) : k).applyMatrix4(mesh.matrixWorld);
      tris[k * 3] = v.x;
      tris[k * 3 + 1] = v.y;
      tris[k * 3 + 2] = v.z;
      minX = Math.min(minX, v.x);
      maxX = Math.max(maxX, v.x);
      minZ = Math.min(minZ, v.z);
      maxZ = Math.max(maxZ, v.z);
    }
    meshes.push({ mesh, cut: CUT.test(material?.name ?? ''), tris });
  });
  if (meshes.length === 0) return null;

  // What stands at body height: each triangle by its middle.
  const things: { x: number; z: number; cut: boolean }[] = [];
  for (const { cut, tris } of meshes)
    for (let k = 0; k + 8 < tris.length; k += 9) {
      const y = (tris[k + 1]! + tris[k + 4]! + tris[k + 7]!) / 3 - course.y;
      if (y < BODY[0] || y > BODY[1]) continue;
      things.push({
        x: (tris[k]! + tris[k + 3]! + tris[k + 6]!) / 3,
        z: (tris[k + 2]! + tris[k + 5]! + tris[k + 8]!) / 3,
        cut,
      });
    }
  const gap = chooseRailGap(course, things, { minX, maxX, minZ, maxZ });
  if (!gap) return null;

  // Out with every rail, hedge and board triangle that reaches into the gap.
  const mid = courseAt(course, gap.s, (gap.from + gap.to) / 2);
  const reach = gap.half + gap.to;
  const touches = (tris: Float32Array, k: number): boolean => {
    for (let e = 0; e < 3; e++) {
      const a = k + e * 3;
      const b = k + ((e + 1) % 3) * 3;
      const ax = tris[a]!;
      const az = tris[a + 2]!;
      const bx = tris[b]!;
      const bz = tris[b + 2]!;
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / STEP));
      for (let t = 0; t <= steps; t++) {
        const x = ax + ((bx - ax) * t) / steps;
        const z = az + ((bz - az) * t) / steps;
        if (Math.hypot(x - mid.x, z - mid.z) > reach) continue;
        if (inRailGap(course, gap, courseFrame(course, x, z))) return true;
      }
    }
    return false;
  };
  for (const { mesh, cut, tris } of meshes) {
    if (!cut) continue;
    const g = mesh.geometry as BufferGeometry;
    const index = g.index;
    const kept: number[] = [];
    let taken = 0;
    for (let k = 0, t = 0; k + 8 < tris.length; k += 9, t++) {
      const top = Math.max(tris[k + 1]!, tris[k + 4]!, tris[k + 7]!) - course.y;
      if (top > 0.05 && top < 3.5 && touches(tris, k)) {
        taken += 1;
        continue;
      }
      for (let c = 0; c < 3; c++) kept.push(index ? index.getX(t * 3 + c) : t * 3 + c);
    }
    if (taken === 0) continue;
    g.setIndex(kept);
    if (kept.length === 0) mesh.visible = false;
  }
  return gap;
}
