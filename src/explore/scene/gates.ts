/**
 * Cuts swinging gates out of Buildings' models as they load (`gates.ts`), and draws them hung on
 * their hinges. The dog park's inner gate is modelled shut across its double gate's pen: its leaf
 * (frame and mesh, between its two posts) is cut out to a `gate` node, so the fence's collision has
 * a gap there and the leaf is drawn, swung as far open as it is, by `GateRigs`.
 */
import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  type Material,
  type Object3D,
} from 'three';
import { Vector3 } from 'three';
import { leafYaw, type Gate, type ModelGate } from '../gates';
import { meshesOf } from './figure';
import type { PreparedModel } from './models';

/** The node a gate's leaf is cut out to (kept apart from the body by `VEHICLE_NODES`). */
export const GATE_NODE = 'gate';

/**
 * Where each family's shut gate is (model space, metres): its leaf's box, hinged at its low-z
 * end, opening towards +x (into the double gate's pen, away from the dogs).
 */
const GATES: Readonly<Record<string, { x: [number, number]; z: [number, number]; y: number }>> = {
  dogpark: { x: [21.02, 21.1], z: [22.43, 24.16], y: 0.22 },
};

/** Whether a model file is a Building's full model with a gate to cut out. */
export function hasGate(file: string): boolean {
  const m = /buildings\/([a-z]+)_[^/]*\.glb$/.exec(file);
  return !!m && !file.endsWith('.lod.glb') && m[1]! in GATES;
}

/** Cuts the gate's leaf out of a loaded model into a `gate` node on its hinge; null if none. */
export function cutGate(root: Object3D, file: string): ModelGate | null {
  const family = /buildings\/([a-z]+)_/.exec(file)?.[1];
  const box = family ? GATES[family] : undefined;
  if (!box) return null;
  root.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh) meshes.push(o as Mesh);
  });
  const v = new Vector3();
  const inside = (x: number, y: number, z: number): boolean =>
    x >= box.x[0] && x <= box.x[1] && z >= box.z[0] && z <= box.z[1] && y >= box.y;
  const pieces: { material: Material; positions: number[] }[] = [];
  let minY = Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const mesh of meshes) {
    const g = mesh.geometry as BufferGeometry;
    const pos = g.getAttribute('position');
    if (!pos) continue;
    const index = g.index;
    const count = index ? index.count : pos.count;
    const kept: number[] = [];
    const positions: number[] = [];
    for (let t = 0; t + 2 < count; t += 3) {
      const corners: number[] = [];
      let all = true;
      for (let c = 0; c < 3; c++) {
        v.fromBufferAttribute(pos, index ? index.getX(t + c) : t + c).applyMatrix4(
          mesh.matrixWorld,
        );
        corners.push(v.x, v.y, v.z);
        if (!inside(v.x, v.y, v.z)) all = false;
      }
      if (!all) {
        for (let c = 0; c < 3; c++) kept.push(index ? index.getX(t + c) : t + c);
        continue;
      }
      positions.push(...corners);
      for (let c = 0; c < 3; c++) {
        minY = Math.min(minY, corners[c * 3 + 1]!);
        minZ = Math.min(minZ, corners[c * 3 + 2]!);
        maxZ = Math.max(maxZ, corners[c * 3 + 2]!);
      }
    }
    if (positions.length === 0) continue;
    g.setIndex(kept);
    if (kept.length === 0) mesh.visible = false;
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material;
    pieces.push({ material, positions });
  }
  if (pieces.length === 0) return null;
  const hinge = new Vector3((box.x[0] + box.x[1]) / 2, minY, minZ);
  const gate = new Group();
  gate.name = GATE_NODE;
  gate.position.copy(hinge);
  for (const p of pieces) {
    const local = p.positions.map(
      (c, k) => c - (k % 3 === 0 ? hinge.x : k % 3 === 1 ? hinge.y : hinge.z),
    );
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(local, 3));
    g.computeVertexNormals();
    gate.add(new Mesh(g, p.material));
  }
  root.add(gate);
  gate.updateMatrixWorld(true);
  return { hinge: [hinge.x, hinge.y, hinge.z], length: maxZ - minZ, yaw: 0, swing: 1 };
}

/** The gates' leaves, drawn hung on their hinges and swung as far open as each is. */
export class GateRigs {
  readonly root = new Group();
  private readonly leaves = new Map<number, Group>();

  constructor(
    gates: readonly Gate[],
    modelOf: (gate: Gate) => PreparedModel | undefined,
    solid: Material,
    clear: Material,
  ) {
    this.root.name = 'gates';
    for (const g of gates) {
      const part = modelOf(g)?.nodes.get(GATE_NODE)?.part;
      if (!part) continue;
      const leaf = new Group();
      for (const mesh of meshesOf(part, solid, clear)) leaf.add(mesh);
      leaf.position.set(g.x, g.y, g.z);
      leaf.scale.setScalar(g.scale);
      this.root.add(leaf);
      this.leaves.set(g.id, leaf);
    }
  }

  update(gates: readonly Gate[]): void {
    for (const g of gates) {
      const leaf = this.leaves.get(g.id);
      // Shut, the leaf lies as modelled (turned with its Building); open, it swings on round.
      if (leaf) leaf.rotation.y = g.turn + (leafYaw(g) - g.yaw);
    }
  }

  dispose(): void {
    this.root.removeFromParent();
  }
}
