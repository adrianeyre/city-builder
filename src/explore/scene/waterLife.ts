/**
 * Life on the water (`waters.ts`, `swimming.ts`): the Explorer wading with a splash through ponds
 * and swimming in pools (or floating in a rubber ring), the swimmers in the pools, and the
 * splashes and ripples of everyone in the water.
 */
import type { Group, Mesh, MeshStandardMaterial } from 'three';
import type { ExplorerManifest } from '../manifest';
import { advanceStroke, randomFrom, stepSwimmers, type SwimStyle, type Swimmer } from '../swimming';
import { waterAt, type PlacedWater } from '../waters';
import type { ModelLibrary } from './models';
import { Splashes } from './splashes';
import { RING_COLOURS, ringMesh, SwimmerCrowd } from './swimmers';

/** Where someone is in the water, as the Explorer's posing needs it. */
export interface InWater {
  readonly water: PlacedWater;
  /** Swimming (a pool) or wading (a pond). */
  readonly kind: PlacedWater['kind'];
  readonly style: SwimStyle;
  readonly phase: number;
}

/** Someone walking about who may be in water (a Visitor). */
interface Wader {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly speed: number;
  readonly id: number;
}

export class WaterLife {
  readonly splashes = new Splashes();
  readonly waters: readonly PlacedWater[];
  readonly swimmers: Swimmer[];
  private readonly crowd: SwimmerCrowd | null;
  private readonly rand: () => number;
  private phase = 0;
  private splashTimer = 0;
  private rippleTimer = 0;
  private waderTimers = new Map<number, number>();
  /** The Explorer's ring while they float in one, else null. */
  private ring: Mesh | null = null;
  private here: InWater | null = null;

  constructor(
    world: Group,
    waters: readonly PlacedWater[],
    swimmers: Swimmer[],
    art: ExplorerManifest | null,
    library: ModelLibrary,
    materials: { solid: MeshStandardMaterial; clear: MeshStandardMaterial } | null,
    seed: number,
  ) {
    this.waters = waters;
    this.swimmers = swimmers;
    this.rand = randomFrom(seed ^ 0x77a7e5);
    this.crowd =
      art && materials && swimmers.length > 0
        ? new SwimmerCrowd(swimmers, art, library, materials)
        : null;
    if (this.crowd) world.add(this.crowd.root);
    world.add(this.splashes.root);
  }

  /** The water at a point near height `y`, if any. */
  at(x: number, z: number, y: number): PlacedWater | null {
    return waterAt(this.waters, x, z, y, 1.2, 0.25);
  }

  /** Whether a visitor may walk at (x, z): not into water too deep to stand in. */
  walkable(x: number, z: number, y: number): boolean {
    const w = waterAt(this.waters, x, z, y, 2.5, 0.6);
    return !w || w.kind !== 'swim';
  }

  /** Whether the Explorer floats in a rubber ring. */
  get inRing(): boolean {
    return this.ring !== null;
  }

  /** Where the Explorer is in the water now (after `explorer`). */
  get explorerIn(): InWater | null {
    return this.here;
  }

  /** Gets the Explorer into a ring (in a pool), or out of it. Returns whether they are in one. */
  toggleRing(world: Group): boolean {
    if (this.ring) {
      this.ring.removeFromParent();
      this.ring.geometry.dispose();
      (this.ring.material as MeshStandardMaterial).dispose();
      this.ring = null;
      return false;
    }
    if (this.here?.kind !== 'swim') return false;
    this.ring = ringMesh(RING_COLOURS[Math.floor(this.rand() * RING_COLOURS.length)]!);
    world.add(this.ring);
    return true;
  }

  /**
   * The Explorer in the water this frame (at `x, y, z` heading `yaw`, having moved `moved` metres
   * at `speed`): how they are in it, with their splashes and ripples. Null on dry land.
   */
  explorer(
    x: number,
    y: number,
    z: number,
    yaw: number,
    moved: number,
    speed: number,
    dt: number,
    time: number,
  ): InWater | null {
    const water = this.at(x, z, y);
    if (!water) {
      if (this.ring) this.toggleRing(this.splashes.root.parent as Group);
      this.here = null;
      return null;
    }
    const style: SwimStyle =
      water.kind === 'wade' ? 'tread' : this.ring ? 'ring' : speed > 0.3 ? 'crawl' : 'tread';
    this.phase = advanceStroke(this.phase, moved, dt, style);
    this.here = { water, kind: water.kind, style, phase: this.phase };
    if (this.ring) {
      this.ring.position.set(x, water.y + 0.04 + 0.03 * Math.sin(time * 2.1), z);
      this.ring.rotation.set(0.05 * Math.sin(time * 1.3), 0, 0.05 * Math.cos(time * 1.1));
    }
    // Splashes: a wader's every step, a swimmer's every arm, and ripples spreading behind.
    this.splashTimer -= dt;
    this.rippleTimer -= dt;
    if (speed > 0.3 && this.splashTimer <= 0) {
      const wading = water.kind === 'wade';
      this.splashTimer = wading
        ? 0.36 / Math.max(0.6, speed / 1.4)
        : STROKE_HALF / Math.max(0.5, speed);
      const ahead = wading ? 0.15 : style === 'crawl' ? 0.9 : 0.3;
      this.splashes.splash(
        x + (this.rand() - 0.5) * 0.3 + Math.sin(yaw) * ahead,
        water.y,
        z + (this.rand() - 0.5) * 0.3 + Math.cos(yaw) * ahead,
        wading ? 12 : 9,
        wading ? 1.9 : 1.5,
      );
    }
    if (this.rippleTimer <= 0) {
      this.rippleTimer = speed > 0.3 ? 0.35 : 1.3;
      this.splashes.ripple(x, water.y, z, speed > 0.3 ? 1.4 : 1.1, speed > 0.3 ? 1.2 : 2);
    }
    return this.here;
  }

  /** Moves the swimmers on and draws them; splashes round everyone moving in the water. */
  update(
    dt: number,
    time: number,
    focus: { x: number; z: number },
    cap: number,
    explorer: { x: number; z: number } | null,
    waders: Iterable<Wader>,
  ): void {
    stepSwimmers(
      this.swimmers,
      dt,
      this.rand,
      explorer ? (x, z) => Math.hypot(x - explorer.x, z - explorer.z) < 1.2 : undefined,
    );
    this.crowd?.update(time, focus, cap);
    if (this.crowd)
      for (const s of this.crowd.drawn()) {
        let t = (this.waderTimers.get(-1 - s.id) ?? this.rand()) - dt;
        if (t <= 0) {
          const moving = s.speed > 0.3;
          t = moving ? 0.4 + this.rand() * 0.2 : 1.6 + this.rand();
          if (moving && s.style === 'crawl')
            this.splashes.splash(
              s.x + Math.sin(s.yaw) * 0.8,
              s.water.y,
              s.z + Math.cos(s.yaw) * 0.8,
              7,
              1.3,
            );
          this.splashes.ripple(s.x, s.water.y, s.z, moving ? 1.3 : 1, 1.6);
        }
        this.waderTimers.set(-1 - s.id, t);
      }
    for (const v of waders) {
      if (Math.hypot(v.x - focus.x, v.z - focus.z) > 45) continue;
      const w = waterAt(this.waters, v.x, v.z, v.y, 1.2, 0.4);
      if (!w) continue;
      let t = (this.waderTimers.get(v.id) ?? this.rand() * 0.4) - dt;
      if (t <= 0) {
        const moving = v.speed > 0.3;
        t = moving ? 0.34 + this.rand() * 0.1 : 1.8 + this.rand();
        if (moving) this.splashes.splash(v.x, w.y, v.z, 10, 1.7);
        this.splashes.ripple(v.x, w.y, v.z, moving ? 1.2 : 0.9, 1.5);
      }
      this.waderTimers.set(v.id, t);
    }
    this.splashes.update(dt);
  }

  dispose(): void {
    if (this.ring) {
      this.ring.geometry.dispose();
      (this.ring.material as MeshStandardMaterial).dispose();
      this.ring.removeFromParent();
    }
    this.crowd?.dispose();
    this.splashes.dispose();
  }
}

/** Seconds between a swimmer's splashing arms at 1 m/s. */
const STROKE_HALF = 1.1;
