/**
 * Speed cameras' flashes in Explore (ADR-0017): a bright white box over the flash lens of every
 * camera, dark until a vehicle passes the camera above the limit, then flashing twice (see
 * `speedCameras.ts`). One instanced draw for the whole city.
 */
import {
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Vector3,
} from 'three';
import type { ModelEntry } from '../manifest';
import type { Placement } from '../placements';
import { facesVehicle, flashBrightness, SpeedTrap, type Mover } from '../speedCameras';
import { METRES_PER_TILE } from '../units';
import { placementMatrix } from './instances';
import type { PreparedModel } from './models';

const DARK = new Color(0.04, 0.045, 0.05);
const LIT = new Color(3, 3, 3.2);
/** How far a flash's box stands proud of the modelled lens (metres), so it covers it. */
const PROUD = 0.012;

interface Flash {
  readonly tile: number;
  /** The lens's middle in world metres. */
  readonly x: number;
  readonly z: number;
  /** When it was last set off (seconds), or -Infinity. */
  since: number;
  lit: number;
}

export class SpeedCameraFlashes {
  readonly root = new Group();
  private readonly geometry = new BoxGeometry(1, 1, 1);
  private readonly material = new MeshBasicMaterial({ toneMapped: false });
  private readonly mesh: InstancedMesh | null = null;
  private readonly flashes: Flash[] = [];
  private readonly trap: SpeedTrap;
  private readonly width: number;
  /** Vehicles caught so far (for the debug overlay and tests). */
  caught = 0;

  constructor(
    placements: readonly Placement[],
    entries: ReadonlyMap<string, ModelEntry>,
    model: (entry: ModelEntry) => PreparedModel | undefined,
    width: number,
  ) {
    this.root.name = 'speed-camera-flashes';
    this.width = width;
    const matrices: Matrix4[] = [];
    const place = new Matrix4();
    const local = new Matrix4();
    const centre = new Vector3();
    const tiles: number[] = [];
    for (const p of placements) {
      if (p.kind !== 'camera') continue;
      tiles.push(p.tile);
      const entry = entries.get(p.frame);
      const lenses = entry ? model(entry)?.flashes : undefined;
      if (!lenses) continue;
      placementMatrix(p, entry, place);
      for (const lens of lenses) {
        const [x0, y0, z0] = lens.min;
        const [x1, y1, z1] = lens.max;
        local
          .makeScale(x1 - x0 + PROUD, y1 - y0 + PROUD, z1 - z0 + PROUD)
          .setPosition((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
        const world = place.clone().multiply(local);
        centre.setFromMatrixPosition(world);
        matrices.push(world);
        this.flashes.push({ tile: p.tile, x: centre.x, z: centre.z, since: -Infinity, lit: 0 });
      }
    }
    this.trap = new SpeedTrap(tiles, width);
    if (matrices.length === 0) return;
    const mesh = new InstancedMesh(this.geometry, this.material, matrices.length);
    mesh.name = 'speed-camera-flash';
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    matrices.forEach((m, k) => {
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k, DARK);
    });
    mesh.computeBoundingSphere();
    this.root.add(mesh);
    this.mesh = mesh;
  }

  /** Cameras in all. */
  get count(): number {
    return this.trap.size;
  }

  /**
   * Catches any of `movers` passing a camera above the limit, `seconds` into the visit, sets off
   * the camera facing each one, and draws every flash. Returns the movers caught this frame.
   */
  update(seconds: number, movers: readonly Mover[], reduced: boolean): Mover[] {
    const caught = this.trap.check(movers);
    const M = METRES_PER_TILE;
    for (const { mover, tile } of caught) {
      this.caught += 1;
      const tx = tile % this.width;
      const ty = (tile - tx) / this.width;
      for (const f of this.flashes)
        if (f.tile === tile && facesVehicle(f.x, f.z, (tx + 0.5) * M, (ty + 0.5) * M, mover.yaw))
          f.since = seconds;
    }
    const mesh = this.mesh;
    if (mesh) {
      let dirty = false;
      this.flashes.forEach((f, k) => {
        const lit = flashBrightness(seconds - f.since, reduced);
        if (lit === f.lit) return;
        f.lit = lit;
        mesh.setColorAt(k, lit > 0 ? DARK.clone().lerp(LIT, lit) : DARK);
        dirty = true;
      });
      if (dirty && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return caught.map((c) => c.mover);
  }

  dispose(): void {
    this.mesh?.dispose();
    this.material.dispose();
    this.geometry.dispose();
    this.root.removeFromParent();
  }
}
