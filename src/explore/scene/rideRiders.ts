/**
 * The people on the rides: the coaster's train full of riders (throwing their arms up on the
 * drops), and people going down the helter-skelter one after another on their mats. Each is a
 * Pedestrian body (`pedestrians.ts`) posed as the Explorer is on a ride (`riding.ts`).
 */
import { Group, Quaternion, Vector3, type MeshStandardMaterial } from 'three';
import type { Pose } from '../gait';
import { resolveLook } from '../look';
import type { ExplorerManifest } from '../manifest';
import { pedestrianLook, seeded } from '../pedestrianLook';
import { CoasterRide, EXPLORER_SEAT, SEATS, SlideRide } from '../rides';
import { ridePose, type Ride } from '../riding';
import { loadLook } from './figure';
import type { ModelLibrary } from './models';
import { PedestrianBody } from './pedestrians';
import type { PlacedRide } from './rides';

/** Riders are drawn on rides within this distance (metres). */
const RADIUS = 140;
const BUILDS_PER_FRAME = 2;

/** Arms thrown up in the air. */
export function armsUp(pose: Pose, time: number): Pose {
  const wave = 0.15 * Math.sin(time * 7);
  return {
    ...pose,
    shoulderL: 2.85 + wave,
    shoulderR: 2.85 - wave,
    elbowL: 0.25,
    elbowR: 0.25,
    raiseL: 0.35,
    raiseR: 0.35,
  };
}

interface Seat {
  readonly key: string;
  readonly seed: number;
  /** Where the hips go and the turn, in the ride's Building space; null when nobody is there. */
  place(): { at: Vector3; turn: Quaternion; up: boolean } | null;
  readonly shape: Ride;
}

export class RideRiders {
  readonly root = new Group();
  private readonly bodies = new Map<string, PedestrianBody>();
  private readonly loading = new Set<string>();
  private readonly ready: string[] = [];
  private disposed = false;
  private readonly rides: readonly PlacedRide[];
  private readonly art: ExplorerManifest;
  private readonly library: ModelLibrary;
  private readonly materials: { solid: MeshStandardMaterial; clear: MeshStandardMaterial };
  private readonly seed: number;

  constructor(
    rides: readonly PlacedRide[],
    art: ExplorerManifest,
    library: ModelLibrary,
    materials: { solid: MeshStandardMaterial; clear: MeshStandardMaterial },
    seed: number,
  ) {
    this.rides = rides;
    this.art = art;
    this.library = library;
    this.materials = materials;
    this.seed = seed;
    this.root.name = 'ride-riders';
  }

  private seatsOf(r: PlacedRide, k: number): Seat[] {
    const out: Seat[] = [];
    const st = r.state;
    if (st instanceof CoasterRide) {
      for (let car = 0; car < st.spec.cars; car++)
        for (let seat = 0; seat < 4; seat++) {
          // Most seats taken; the Explorer's kept for them.
          const mine = car === EXPLORER_SEAT.car && seat === EXPLORER_SEAT.seat;
          const h = ((this.seed + k * 131 + car * 17 + seat * 7) * 2654435761) >>> 0;
          if (mine || h % 10 < 2) continue;
          out.push({
            key: `c${k}-${car}-${seat}`,
            seed: h,
            shape: SEATS.car,
            place: () => {
              const { at, turn } = st.seat(car, seat);
              return { at, turn, up: st.plunging && h % 3 !== 0 };
            },
          });
        }
    } else if (st instanceof SlideRide) {
      for (const o of st.others) {
        const h = ((this.seed + k * 977 + o.id * 7919) * 2654435761) >>> 0;
        out.push({
          key: `s${k}-${o.id}`,
          seed: h,
          shape: st.seatShape,
          place: () => {
            if (o.phase !== 'slide' || o.s >= st.track.length) return null;
            const { at, turn } = st.pose(o.s, o.speed);
            return { at, turn, up: o.whee };
          },
        });
      }
    }
    return out;
  }

  private lookOf(seed: number) {
    const look = pedestrianLook(this.art, seeded(seed));
    return resolveLook({ ...look, held: null }, this.art);
  }

  /** Seats the riders on the rides near `focus`, posed at `time`. */
  update(time: number, focus: { x: number; z: number }): void {
    const seen = new Set<string>();
    this.rides.forEach((r, k) => {
      const e = r.matrix.elements;
      if (Math.hypot(e[12]! - focus.x, e[14]! - focus.z) > RADIUS) return;
      for (const seat of this.seatsOf(r, k)) {
        const place = seat.place();
        if (!place) continue;
        seen.add(seat.key);
        const body = this.bodies.get(seat.key);
        if (!body) {
          this.want(seat.key, seat.seed);
          continue;
        }
        const pose = ridePose(seat.shape, body.buildEntry, 0);
        const turn = r.turn.clone().multiply(place.turn);
        const at = place.at.clone().applyMatrix4(r.matrix);
        const off = new Vector3(-pose.side, pose.z, pose.f).applyQuaternion(turn);
        body.root.quaternion.copy(turn);
        body.root.position.copy(at).add(off);
        body.root.visible = true;
        body.pose(place.up ? armsUp(pose.pose, time + seat.seed) : pose.pose);
      }
    });
    for (const [key, body] of this.bodies)
      if (!seen.has(key)) {
        body.dispose();
        this.bodies.delete(key);
      }
    let built = 0;
    while (this.ready.length > 0 && built < BUILDS_PER_FRAME) {
      const [key = '', seedText = '0'] = this.ready.shift()!.split(':');
      if (this.bodies.has(key) || !seen.has(key)) continue;
      const seed = Number(seedText);
      const body = PedestrianBody.create(
        this.art,
        this.lookOf(seed),
        this.library,
        this.materials,
        (seed % 997) / 997,
      );
      built += 1;
      if (!body) continue;
      body.root.visible = false;
      this.root.add(body.root);
      this.bodies.set(key, body);
    }
  }

  private want(key: string, seed: number): void {
    if (this.loading.has(key)) return;
    this.loading.add(key);
    void loadLook(this.art, this.lookOf(seed), this.library).then(() => {
      this.loading.delete(key);
      if (!this.disposed) this.ready.push(`${key}:${seed}`);
    });
  }

  dispose(): void {
    this.disposed = true;
    for (const b of this.bodies.values()) b.dispose();
    this.bodies.clear();
    this.root.removeFromParent();
  }
}
