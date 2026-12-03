/**
 * Draws the Visitors (`visitors.ts`) nearest the Explorer: each is a Pedestrian's body (the
 * Explorer's own art, dressed at random and merged into one skinned mesh, `pedestrians.ts`), so a
 * visitor is as detailed as the Explorer and one draw. Standing, they hold the pose of what they
 * are doing; walking, they take the Explorer's walk cycle; sitting, they sit on their seat as a
 * rider sits a bench (`riding.ts`). Bodies are built a few a frame as people come near, and freed
 * as they go out of range.
 */
import type { Group, MeshStandardMaterial } from 'three';
import { resolveLook } from '../look';
import type { ExplorerManifest } from '../manifest';
import { pedestrianLook, seeded } from '../pedestrianLook';
import { ridePose, type Ride } from '../riding';
import { visitorPose, type Visitor, type VisitorLife } from '../visitors';
import { loadLook } from './figure';
import type { ModelLibrary } from './models';
import { PedestrianBody } from './pedestrians';

/** Visitors are drawn within this distance of the Explorer (metres). */
export const VISITOR_RADIUS = 65;
/** Only the nearest few cast shadows. */
const SHADOWED = 10;
/** Bodies built each frame at most (each takes a few milliseconds). */
const BUILDS_PER_FRAME = 2;

/** How someone sits on a bench or chair whose top is `seat` metres up: hands in the lap. */
export function seatRide(seat: number): Ride {
  const hip = seat + 0.08;
  return {
    style: 'seated',
    hip: [0, hip],
    grips: [0.3, hip + 0.1],
    feet: [0.44, 0.09],
    side: 0,
  };
}

export class VisitorCrowd {
  private readonly bodies = new Map<number, PedestrianBody>();
  private readonly loading = new Set<number>();
  private readonly ready: number[] = [];
  private readonly world: Group;
  private readonly life: VisitorLife;
  private readonly art: ExplorerManifest;
  private readonly library: ModelLibrary;
  private readonly materials: { solid: MeshStandardMaterial; clear: MeshStandardMaterial };
  private disposed = false;
  /** Indoors nobody carries an umbrella (or anything else). */
  private readonly indoors: boolean;

  constructor(
    world: Group,
    life: VisitorLife,
    art: ExplorerManifest,
    library: ModelLibrary,
    materials: { solid: MeshStandardMaterial; clear: MeshStandardMaterial },
    indoors = false,
  ) {
    this.indoors = indoors;
    this.world = world;
    this.life = life;
    this.art = art;
    this.library = library;
    this.materials = materials;
  }

  /** How many are drawn now. */
  get drawn(): number {
    let n = 0;
    for (const b of this.bodies.values()) if (b.root.visible) n += 1;
    return n;
  }

  /** Whether a visitor's body is drawn (so it stands in the way). */
  shown(id: number): boolean {
    return this.bodies.get(id)?.root.visible ?? false;
  }

  /** The look a visitor wears: a passer-by's, but empty-handed indoors or dancing, cheering or playing. */
  private lookOf(v: Visitor) {
    const look = pedestrianLook(this.art, seeded(v.seed));
    const busy =
      this.indoors ||
      v.mood === 'party' ||
      v.mood === 'sport' ||
      v.mood === 'music' ||
      v.mood === 'exercise';
    return resolveLook(busy ? { ...look, held: null } : look, this.art);
  }

  /** Draws up to `cap` of the visitors nearest `focus`, posed at `time` seconds. */
  update(time: number, focus: { x: number; z: number }, cap: number): void {
    const near: { v: Visitor; d: number }[] = [];
    if (cap > 0)
      for (const v of this.life.visitors) {
        const d = Math.hypot(v.x - focus.x, v.z - focus.z);
        if (d <= VISITOR_RADIUS) near.push({ v, d });
      }
    near.sort((a, b) => a.d - b.d);
    const keep = near.slice(0, cap);
    const ids = new Set(keep.map((n) => n.v.id));
    for (const [id, body] of this.bodies)
      if (!ids.has(id)) {
        body.dispose();
        this.bodies.delete(id);
      }
    // Build waiting bodies (their art loaded), nearest first.
    let built = 0;
    while (this.ready.length > 0 && built < BUILDS_PER_FRAME) {
      const id = this.ready.shift()!;
      if (!ids.has(id) || this.bodies.has(id)) continue;
      const v = this.life.visitors[id]!;
      const body = PedestrianBody.create(
        this.art,
        this.lookOf(v),
        this.library,
        this.materials,
        (v.seed % 997) / 997,
      );
      built += 1;
      if (!body) continue;
      body.root.scale.setScalar(v.scale);
      this.world.add(body.root);
      this.bodies.set(id, body);
    }
    keep.forEach(({ v }, k) => {
      const body = this.bodies.get(v.id);
      if (!body) {
        if (!this.loading.has(v.id)) {
          this.loading.add(v.id);
          void loadLook(this.art, this.lookOf(v), this.library).then(() => {
            this.loading.delete(v.id);
            if (!this.disposed) this.ready.push(v.id);
          });
        }
        return;
      }
      body.shadows = k < SHADOWED;
      this.pose(body, v, time);
    });
  }

  private pose(body: PedestrianBody, v: Visitor, time: number): void {
    body.root.visible = v.act !== 'inside';
    if (!body.root.visible) return;
    body.root.rotation.set(0, v.yaw, 0);
    if (v.seat !== null) {
      // On the seat: the root goes where the seat shape puts the hips on it.
      const s = v.scale;
      const r = ridePose(seatRide((v.seat - v.y) / s), body.buildEntry, 0);
      body.root.position.set(v.x, v.y + r.z * s, v.z);
      body.pose(visitorPose(v, time, r.pose));
      return;
    }
    body.root.position.set(v.x, v.y, v.z);
    if (v.act === 'walk' && v.speed > 0.05) body.animate(v.moved, v.speed, v.headYaw);
    else body.pose(visitorPose(v, time));
  }

  dispose(): void {
    this.disposed = true;
    for (const body of this.bodies.values()) body.dispose();
    this.bodies.clear();
  }
}
