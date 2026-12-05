/**
 * Effects in the 3D city (#115): the particles of every smoke, fire and sparks source, the
 * flickering light a fire throws on the street round it, and the chaos monster stomping on the
 * spot. Under reduced motion nothing moves: the particles stand still where they were (a few
 * seconds' worth are made at once if there were none), the lights hold steady and the monster
 * stands.
 */
import { Color, PointLight, Vector3, type Camera, type Material, type Object3D } from 'three';
import {
  MAX_PARTICLES,
  ParticleSim,
  PREWARM_SECONDS,
  sourceInRange,
  type EffectSource,
  type Viewpoint,
} from '../effects';
import type { ModelEntry } from '../manifest';
import type { PreparedModel } from './models';
import { ParticleLayer } from './particles';
import { VehicleRig } from './vehicles';

/** Fire lights: at most this many fires light their surroundings at once (the nearest). */
const FIRE_LIGHTS = 2;
/** The chaos monster's two walking frames swap this often (seconds) as it stomps on the spot. */
const STOMP = 0.55;

export interface MonsterModels {
  readonly frames: readonly { model: PreparedModel; entry: ModelEntry | undefined }[];
  /** Where it stands (metres) and which way it faces. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

export class EffectsRig {
  private readonly sim: ParticleSim;
  private readonly layer: ParticleLayer;
  private readonly sources: readonly EffectSource[];
  private readonly fires: readonly EffectSource[];
  private readonly lights: PointLight[] = [];
  private readonly monster: { rigs: VehicleRig[]; x: number; y: number; z: number } | null;
  private stompTimer = 0;
  private stompFrame = 0;
  private time = 0;
  private warmed = false;
  private readonly parent: Object3D;

  constructor(
    parent: Object3D,
    sources: readonly EffectSource[],
    seed: number,
    monster: MonsterModels | null,
    materials: { solid: Material; clear: Material },
  ) {
    this.parent = parent;
    this.sources = sources;
    this.fires = sources.filter((s) => s.kind === 'fire');
    this.sim = new ParticleSim(seed ^ 0x5eed);
    this.layer = new ParticleLayer(parent, MAX_PARTICLES);
    // A fixed number of lights for the whole visit (adding one later would rebuild every shader).
    if (this.fires.length > 0)
      for (let k = 0; k < Math.min(FIRE_LIGHTS, this.fires.length); k++) {
        const light = new PointLight(0xff8a3a, 0, 55, 2);
        light.name = `fire-light-${k}`;
        parent.add(light);
        this.lights.push(light);
      }
    if (monster && monster.frames.length > 0) {
      const rigs = monster.frames.map((f, k) => {
        const rig = new VehicleRig(f.model, f.entry, materials.solid, materials.clear);
        rig.pose(monster.x, monster.y, monster.z, monster.yaw, 0, 0, 0, 0);
        rig.root.visible = k === 0;
        rig.root.traverse((o) => {
          o.castShadow = true;
          o.receiveShadow = true;
        });
        rig.root.name = `monster-${k}`;
        parent.add(rig.root);
        return rig;
      });
      this.monster = { rigs, x: monster.x, y: monster.y, z: monster.z };
    } else this.monster = null;
  }

  /** A gun's muzzle blast at (x, y, z), firing along the unit (dx, dy, dz). */
  blast(x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
    this.sim.blast(x, y, z, dx, dy, dz);
  }

  /** A rocket's exhaust (or, `up`, a balloon's burner) for `dt` seconds at `power` (0 to 1). */
  exhaust(x: number, y: number, z: number, power: number, dt: number, up = false): void {
    this.sim.exhaust(x, y, z, power, dt, up);
  }

  /** Particles alive, sources and whether the monster is out (for the debug hooks). */
  get stats(): { particles: number; sources: number; fires: number; monster: boolean } {
    return {
      particles: this.sim.count,
      sources: this.sources.length,
      fires: this.fires.length,
      monster: this.monster !== null,
    };
  }

  /**
   * Advances `dt` seconds (none under reduced motion) and fills the draws. `range` is how far away
   * sources still emit, in metres.
   */
  update(
    dt: number,
    camera: Camera,
    range: number,
    reduced: boolean,
    fog: { colour: Color; density: number },
  ): void {
    const eye = camera.position;
    const dir = camera.getWorldDirection(new Vector3());
    const flat = Math.hypot(dir.x, dir.z) || 1;
    const view: Viewpoint = { x: eye.x, y: eye.y, z: eye.z, fx: dir.x / flat, fz: dir.z / flat };

    // Smoke columns are already standing when Explore opens (and when motion is reduced).
    if (!this.warmed) {
      this.warmed = true;
      const step = 1 / 15;
      for (let t = 0; t < PREWARM_SECONDS; t += step)
        this.sim.update(step, this.sources, view, range);
    }
    const step = reduced ? 0 : dt;
    this.time += step;
    this.sim.update(step, this.sources, view, range);

    // The monster stomps on the spot, raising dust with each foot.
    const m = this.monster;
    if (m && !reduced) {
      this.stompTimer += dt;
      if (this.stompTimer >= STOMP) {
        this.stompTimer -= STOMP;
        this.stompFrame = 1 - this.stompFrame;
        m.rigs.forEach((r, k) => (r.root.visible = k === this.stompFrame % m.rigs.length));
        this.sim.dust(m.x, m.y, m.z, 8);
      }
    }

    // The nearest fires light the street, flickering.
    if (this.lights.length > 0) {
      const near = this.fires
        .filter((f) => sourceInRange(f, view, range))
        .map((f) => ({ f, d: (f.x - eye.x) ** 2 + (f.z - eye.z) ** 2 }))
        .sort((a, b) => a.d - b.d);
      this.lights.forEach((light, k) => {
        const hit = near[k];
        if (!hit) {
          light.intensity = 0;
          return;
        }
        const f = hit.f;
        light.position.set(f.x, f.y + Math.max(2.5, f.height * 0.45), f.z);
        const t = this.time * 9 + k * 13.7;
        const flicker = reduced
          ? 1
          : 0.78 + 0.14 * Math.sin(t) + 0.08 * Math.sin(t * 2.37 + 1.3) + 0.06 * Math.sin(t * 5.1);
        light.intensity = (160 + f.height * 6) * flicker;
      });
    }

    this.layer.update(this.sim.particles, camera, fog);
  }

  dispose(): void {
    this.layer.dispose();
    for (const l of this.lights) {
      this.parent.remove(l);
      l.dispose();
    }
    for (const r of this.monster?.rigs ?? []) r.dispose();
  }
}
