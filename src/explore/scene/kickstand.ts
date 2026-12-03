/**
 * A bicycle's kickstand. The art models it down, in the bicycle's body, so a ridden bicycle would
 * roll along on it. When a bicycle's model loads, the stand (the only part of the body that
 * reaches down to the road: its strut and rubber foot) is cut out into a node of its own, `stand`,
 * pivoting where it bolts on behind the bottom bracket; the rig folds it up along the chainstay
 * while the bicycle is ridden and puts it down again when it is left.
 */
import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  Quaternion,
  Vector3,
  type Material,
  type Object3D,
} from 'three';

/** The node the stand is cut out to (kept apart from the body by `VEHICLE_NODES`). */
export const STAND_NODE = 'stand';

/** Below this height (metres) only the stand reaches: the wheels are nodes of their own. */
const STAND_REACH = 0.16;

/** Whether a model file is a bicycle with a kickstand (the `bicycle-*` fleet, full or distance copy). */
export function hasKickstand(file: string): boolean {
  return /(^|\/)vehicles\/bicycle-/.test(file);
}

/** Whether `o` is `root`'s wheel, crank or other moving node, or inside one. */
function inMovingNode(o: Object3D, root: Object3D): boolean {
  for (let p: Object3D | null = o; p && p !== root; p = p.parent)
    if (/^(wheel_|crank)/.test(p.name)) return true;
  return false;
}

/**
 * Cuts the kickstand out of a loaded bicycle's scene into a `stand` node pivoting at its top.
 * Returns false (and changes nothing) when there is no stand to find.
 */
export function cutKickstand(root: Object3D): boolean {
  root.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh && !inMovingNode(o, root)) meshes.push(o as Mesh);
  });
  const v = new Vector3();
  const pieces: { material: Material; positions: number[] }[] = [];
  let top: Vector3 | null = null;
  for (const mesh of meshes) {
    const g = mesh.geometry as BufferGeometry;
    const pos = g.getAttribute('position');
    if (!pos) continue;
    const index = g.index;
    const count = index ? index.count : pos.count;
    const tris = count / 3;
    const world = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      v.fromBufferAttribute(pos, index ? index.getX(k) : k).applyMatrix4(mesh.matrixWorld);
      world[k * 3] = v.x;
      world[k * 3 + 1] = v.y;
      world[k * 3 + 2] = v.z;
    }
    const low = lowPieces(world, tris);
    if (low.size === 0) continue;
    const positions: number[] = [];
    const kept: number[] = [];
    for (let t = 0; t < tris; t++) {
      if (!low.has(t)) {
        for (let c = 0; c < 3; c++) kept.push(index ? index.getX(t * 3 + c) : t * 3 + c);
        continue;
      }
      for (let c = 0; c < 3; c++) {
        const x = world[(t * 3 + c) * 3]!;
        const y = world[(t * 3 + c) * 3 + 1]!;
        const z = world[(t * 3 + c) * 3 + 2]!;
        positions.push(x, y, z);
        if (!top || y > top.y) top = new Vector3(x, y, z);
      }
    }
    g.setIndex(kept);
    if (kept.length === 0) mesh.visible = false;
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material;
    pieces.push({ material, positions });
  }
  if (!top || pieces.length === 0) return false;
  const stand = new Group();
  stand.name = STAND_NODE;
  stand.position.copy(top);
  for (const p of pieces) {
    const local = p.positions.map(
      (c, k) => c - (k % 3 === 0 ? top.x : k % 3 === 1 ? top.y : top.z),
    );
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(local, 3));
    g.computeVertexNormals();
    stand.add(new Mesh(g, p.material));
  }
  root.add(stand);
  stand.updateMatrixWorld(true);
  return true;
}

/**
 * The triangles of every piece (triangles joined by shared corners) that reaches below
 * `STAND_REACH`, from world-space unindexed positions.
 */
function lowPieces(world: Float32Array, tris: number): Set<number> {
  const parent = Int32Array.from({ length: tris }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const corner = new Map<string, number>();
  for (let t = 0; t < tris; t++)
    for (let c = 0; c < 3; c++) {
      const o = (t * 3 + c) * 3;
      const key = `${Math.round(world[o]! * 1000)},${Math.round(world[o + 1]! * 1000)},${Math.round(world[o + 2]! * 1000)}`;
      const other = corner.get(key);
      if (other === undefined) corner.set(key, t);
      else {
        const a = find(t);
        const b = find(other);
        if (a !== b) parent[a] = b;
      }
    }
  const low = new Set<number>();
  for (let t = 0; t < tris; t++)
    for (let c = 0; c < 3; c++) if (world[(t * 3 + c) * 3 + 1]! < STAND_REACH) low.add(find(t));
  const out = new Set<number>();
  for (let t = 0; t < tris; t++) if (low.has(find(t))) out.add(t);
  return out;
}

/**
 * The turn that folds the stand up: from where it points (down, back and out, from its pivot)
 * to lying back along the chainstay, just under it and tucked in (model space, facing +x).
 */
export function foldTurn(standTip: Vector3): Quaternion {
  const from = standTip.clone().normalize();
  const to = new Vector3(-1, 0.06, 0.02 * Math.sign(standTip.z || -1)).normalize();
  return new Quaternion().setFromUnitVectors(from, to);
}
