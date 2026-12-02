/**
 * Draws the city's placed models (#106): repeated models are instanced, near ones in full detail
 * casting shadows, distant Buildings and trees with their simplified stand-ins, and nothing beyond
 * the draw distance (hidden in the fog). Placements are grouped into chunks of 16 x 16 tiles; the
 * instance lists are refilled only when the camera has moved or turned enough to change which
 * chunks are near, far, in view or out of it.
 */
import {
  Box3,
  Frustum,
  InstancedMesh,
  Matrix4,
  PerspectiveCamera,
  Sphere,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Material,
  type Object3D,
} from 'three';
import type { ModelEntry } from '../manifest';
import type { Placement } from '../placements';
import { METRES_PER_TILE } from '../units';
import type { ModelLibrary, Part } from './models';

const M = METRES_PER_TILE;
export const CHUNK_TILES = 16;

/** Distances (metres) at which detail drops: full models within `near`, nothing past `far`. */
export interface DrawDistances {
  readonly near: number;
  readonly far: number;
}

/** The world matrix of a placement, with the manifest's own turn for shared files. */
export function placementMatrix(
  p: Placement,
  entry: ModelEntry | undefined,
  out = new Matrix4(),
): Matrix4 {
  const m = out.identity();
  // Read right to left: shift the pivot to the origin, turn the shared file, scale, turn, shear,
  // then move into place.
  const toPivot = new Matrix4().makeTranslation(-p.pivot[0], 0, -p.pivot[1]);
  const fileYaw = entry?.yaw ?? 0;
  if (fileYaw) {
    const [lo, hi] = entry!.bounds;
    const cx = (lo[0] + hi[0]) / 2;
    const cz = (lo[2] + hi[2]) / 2;
    const turn = new Matrix4()
      .makeTranslation(cx, 0, cz)
      .multiply(new Matrix4().makeRotationY((fileYaw * Math.PI) / 2))
      .multiply(new Matrix4().makeTranslation(-cx, 0, -cz));
    toPivot.multiply(turn);
  }
  const scale = new Matrix4().makeScale(p.scale, p.scale * p.sy, p.scale);
  const rotate = new Matrix4().makeRotationY(p.yaw);
  // y' = y + sx * x + sz * z (x and z relative to the origin).
  const shear = new Matrix4().set(1, 0, 0, 0, p.sx, 1, p.sz, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  const move = new Matrix4().makeTranslation(p.x, p.y, p.z);
  m.multiply(move).multiply(shear).multiply(rotate).multiply(scale).multiply(toPivot);
  return m;
}

interface Group {
  readonly frame: string;
  readonly entry: ModelEntry;
  /** Instance matrices, 16 floats each, and the chunk of each instance. */
  readonly matrices: Float32Array;
  readonly chunks: Int32Array;
  readonly meshes: {
    near: InstancedMesh[];
    far: InstancedMesh[];
  };
  /** Whether distant instances use a simplified stand-in. */
  readonly lod: boolean;
  readonly kind: Placement['kind'];
  /** The model's bounding sphere: centre (model space) and radius, for culling each instance. */
  readonly centre: Vector3;
  readonly radius: number;
}

export interface InstanceStats {
  readonly groups: number;
  readonly near: number;
  readonly far: number;
  readonly drawCalls: number;
}

function meshesFor(
  part: Part,
  count: number,
  solid: Material,
  clear: Material,
  shadows: boolean,
  parent: Object3D,
): InstancedMesh[] {
  const out: InstancedMesh[] = [];
  const add = (geometry: BufferGeometry, material: Material, isClear: boolean): void => {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = shadows && !isClear;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    if (isClear) mesh.renderOrder = 2;
    parent.add(mesh);
    out.push(mesh);
  };
  if (part.solid) add(part.solid, solid, false);
  if (part.clear) add(part.clear, clear, true);
  for (const t of part.textured) add(t.geometry, t.material, false);
  return out;
}

export class InstanceSet {
  private readonly groups: Group[] = [];
  private readonly chunkBoxes: Box3[] = [];
  private readonly chunkCols: number;
  private readonly frustum = new Frustum();
  private readonly lastPos = new Vector3(Infinity, 0, 0);
  private lastYaw = Infinity;
  private lastPitch = Infinity;
  private readonly visible: Uint8Array;
  stats: InstanceStats = { groups: 0, near: 0, far: 0, drawCalls: 0 };
  /** Per chunk: (group index, instance index) pairs of everything placed in it. */
  private readonly chunkEntries: Int32Array[] = [];
  private nearCounts = new Int32Array(0);
  private farCounts = new Int32Array(0);

  constructor(
    placements: readonly Placement[],
    models: ReadonlyMap<string, ModelEntry>,
    library: ModelLibrary,
    materials: { solid: Material; clear: Material; zone: Material },
    parent: Object3D,
    mapWidth: number,
    mapHeight: number,
  ) {
    this.chunkCols = Math.ceil(mapWidth / CHUNK_TILES);
    const chunkRows = Math.ceil(mapHeight / CHUNK_TILES);
    for (let r = 0; r < chunkRows; r++)
      for (let c = 0; c < this.chunkCols; c++)
        this.chunkBoxes.push(
          new Box3(
            new Vector3(c * CHUNK_TILES * M - 20, -30, r * CHUNK_TILES * M - 20),
            new Vector3((c + 1) * CHUNK_TILES * M + 20, 160, (r + 1) * CHUNK_TILES * M + 20),
          ),
        );
    this.visible = new Uint8Array(this.chunkBoxes.length);
    const byFrame = new Map<string, Placement[]>();
    for (const p of placements) {
      const list = byFrame.get(p.frame);
      if (list) list.push(p);
      else byFrame.set(p.frame, [p]);
    }
    const m = new Matrix4();
    for (const [frame, list] of byFrame) {
      const entry = models.get(frame);
      if (!entry) continue;
      const full = library.get(entry.file);
      if (!full) continue;
      const lodModel = entry.lod ? library.get(entry.lod) : undefined;
      const matrices = new Float32Array(list.length * 16);
      const chunks = new Int32Array(list.length);
      list.forEach((p, k) => {
        placementMatrix(p, entry, m).toArray(matrices, k * 16);
        const tx = p.tile % mapWidth;
        const ty = (p.tile - tx) / mapWidth;
        chunks[k] = Math.floor(ty / CHUNK_TILES) * this.chunkCols + Math.floor(tx / CHUNK_TILES);
      });
      // Low, flat things (zone tints, ground networks' paint) cast no useful shadow.
      const shadows = p0Shadows(list[0]!.kind);
      const clear = list[0]!.kind === 'zone' ? materials.zone : materials.clear;
      const near = meshesFor(full.body, list.length, materials.solid, clear, shadows, parent);
      const far = lodModel
        ? meshesFor(lodModel.body, list.length, materials.solid, materials.clear, false, parent)
        : [];
      this.groups.push({
        frame,
        entry,
        matrices,
        chunks,
        meshes: { near, far },
        lod: !!lodModel,
        centre: full.min.clone().add(full.max).multiplyScalar(0.5),
        radius: full.min.distanceTo(full.max) / 2,
        kind: list[0]!.kind,
      });
    }
    this.indexChunks();
  }

  private indexChunks(): void {
    const lists: number[][] = this.chunkBoxes.map(() => []);
    this.groups.forEach((g, gi) => {
      for (let k = 0; k < g.chunks.length; k++) lists[g.chunks[k]!]?.push(gi, k);
    });
    this.chunkEntries.length = 0;
    for (const l of lists) this.chunkEntries.push(Int32Array.from(l));
    this.nearCounts = new Int32Array(this.groups.length);
    this.farCounts = new Int32Array(this.groups.length);
  }

  /** Frames that are placed but had no model to draw (for the debug hooks). */
  static missing(
    placements: readonly Placement[],
    models: ReadonlyMap<string, ModelEntry>,
  ): string[] {
    return [...new Set(placements.map((p) => p.frame))].filter((f) => !models.has(f)).sort();
  }

  /**
   * Refills the instance lists for a camera at `pos`, when it has moved or turned enough. Returns
   * true when anything changed.
   */
  update(
    camera: Camera,
    pos: Vector3,
    yaw: number,
    pitch: number,
    distances: DrawDistances,
    force = false,
  ): boolean {
    const moved = pos.distanceTo(this.lastPos) > 3;
    const turned = Math.abs(yaw - this.lastYaw) > 0.08 || Math.abs(pitch - this.lastPitch) > 0.08;
    if (!force && !moved && !turned) return false;
    this.lastPos.copy(pos);
    this.lastYaw = yaw;
    this.lastPitch = pitch;
    camera.updateMatrixWorld();
    const projection = new Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    this.frustum.setFromProjectionMatrix(projection);
    // Each instance is culled against a slightly wider view, so small turns between refills
    // never show a gap at the edges.
    const wide = (camera as PerspectiveCamera).isPerspectiveCamera
      ? (() => {
          const c = camera as PerspectiveCamera;
          const w = new PerspectiveCamera(
            Math.min(c.fov + 24, 150),
            c.aspect * 1.15,
            c.near,
            c.far,
          );
          w.matrixWorld.copy(c.matrixWorld);
          w.matrixWorldInverse.copy(c.matrixWorldInverse);
          return new Frustum().setFromProjectionMatrix(
            new Matrix4().multiplyMatrices(w.projectionMatrix, w.matrixWorldInverse),
          );
        })()
      : this.frustum;
    const sphere = new Sphere();
    const tmp = new Matrix4();
    const far2 = distances.far * distances.far;
    // Chunk visibility: 0 hidden, 1 near, 2 far. Chunks right round the camera always count (for
    // shadows cast from behind it).
    const closest = new Vector3();
    for (let c = 0; c < this.chunkBoxes.length; c++) {
      const box = this.chunkBoxes[c]!;
      box.clampPoint(pos, closest);
      const d = Math.hypot(closest.x - pos.x, closest.z - pos.z);
      if (d > distances.far) this.visible[c] = 0;
      else if (d > 60 && !this.frustum.intersectsBox(box)) this.visible[c] = 0;
      else this.visible[c] = d <= distances.near ? 1 : 2;
    }
    // Only the visible chunks' instances are visited: each chunk lists (group, instance) pairs.
    const n = this.nearCounts.fill(0);
    const f = this.farCounts.fill(0);
    for (let c = 0; c < this.visible.length; c++) {
      const v = this.visible[c]!;
      if (v === 0) continue;
      const entries = this.chunkEntries[c]!;
      for (let e = 0; e < entries.length; e += 2) {
        const gi = entries[e]!;
        const k = entries[e + 1]!;
        const g = this.groups[gi]!;
        const src = g.matrices.subarray(k * 16, k * 16 + 16);
        // Full detail within the group's own near distance (trees drop to stand-ins sooner).
        const dx = src[12]! - pos.x;
        const dz = src[14]! - pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > far2) continue;
        // Rock faces, their lips and retaining walls are only modelled up close; further off the
        // ground's own textured cliffs behind them look the same.
        if (CLOSE_ONLY.has(g.kind) && d2 > CLOSE_ONLY_DISTANCE * CLOSE_ONLY_DISTANCE) continue;
        // Out of view and more than 40 m away (nearer things may cast shadows into view).
        if (d2 > 1600) {
          sphere.center.copy(g.centre).applyMatrix4(tmp.fromArray(src));
          sphere.radius = g.radius * Math.max(1, tmp.getMaxScaleOnAxis());
          if (!wide.intersectsSphere(sphere)) continue;
        }
        const nearDist = g.kind === 'tree' ? distances.near * 0.4 : distances.near;
        if (!g.lod || d2 < nearDist * nearDist) {
          for (const mesh of g.meshes.near) mesh.instanceMatrix.array.set(src, n[gi]! * 16);
          n[gi] = n[gi]! + 1;
        } else {
          for (const mesh of g.meshes.far) mesh.instanceMatrix.array.set(src, f[gi]! * 16);
          f[gi] = f[gi]! + 1;
        }
      }
    }
    let near = 0;
    let far = 0;
    let draws = 0;
    const publish = (mesh: InstancedMesh, count: number): void => {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, count * 16);
      if (count > 0) draws += 1;
    };
    this.groups.forEach((g, gi) => {
      for (const mesh of g.meshes.near) publish(mesh, n[gi]!);
      if (g.lod) for (const mesh of g.meshes.far) publish(mesh, f[gi]!);
      near += n[gi]!;
      far += f[gi]!;
    });
    this.stats = { groups: this.groups.length, near, far, drawCalls: draws };
    return true;
  }

  /** Every frame drawn, with how many instances it has in all. */
  counts(): Map<string, number> {
    return new Map(this.groups.map((g) => [g.frame, g.chunks.length]));
  }

  /** Removes the meshes (their geometries belong to the model library). */
  dispose(): void {
    for (const g of this.groups)
      for (const mesh of [...g.meshes.near, ...g.meshes.far]) {
        mesh.removeFromParent();
        mesh.dispose();
      }
    this.groups.length = 0;
  }
}

/** Kinds drawn only within `CLOSE_ONLY_DISTANCE` metres. */
const CLOSE_ONLY: ReadonlySet<Placement['kind']> = new Set(['rock', 'lip', 'wall']);
const CLOSE_ONLY_DISTANCE = 160;

function p0Shadows(kind: Placement['kind']): boolean {
  return kind !== 'zone' && kind !== 'network' && kind !== 'tunnel' && kind !== 'lip';
}
