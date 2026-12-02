/**
 * Draws the people and riders moving round Buildings (`actors.ts`) near the Explorer: walkers and
 * joggers are Figures dressed in the crowd's looks, walking with the Explorer's own walk cycle;
 * riders sit their Figure on a fleet vehicle (`riding.ts`) whose wheels turn. Only the nearest
 * few are drawn, each a handful of draw calls; the rest carry on along their paths unseen.
 */
import { type Group, type Material, Vector3 } from 'three';
import { moverAt, type Mover } from '../actors';
import type { ExplorerManifest, ModelEntry } from '../manifest';
import type { ResolvedLook } from '../look';
import { GEAR, rideFor, ridePose, riderPlacement } from '../riding';
import { ExplorerFigure } from './figure';
import type { ModelLibrary } from './models';
import { vehicleFrame, VehicleRig } from './vehicles';

/** People are drawn within this distance of the Explorer (metres). */
export const CROWD_RADIUS = 70;
/** A walker waits rather than walk through the Explorer closer than this (metres). */
const PERSONAL_SPACE = 0.9;

interface Active {
  readonly mover: Mover;
  readonly figure: ExplorerFigure;
  readonly rig: VehicleRig | null;
  /** Metres travelled since it was drawn, on top of where the clock put it. */
  travelled: number;
  base: number;
  wheelTurn: number;
  shadow: boolean;
}

/** Only the nearest few people cast shadows (each shadow is another draw per part). */
const SHADOWED = 4;

/** Wheel radius (metres) of a ridden model, to turn its wheels as it rolls. */
function wheelRadius(model: string): number {
  if (model.startsWith('gokart-')) return 0.16;
  if (model === 'bicycle-bmx') return 0.255;
  return 0.34;
}

export class Crowd {
  private readonly active = new Map<number, Active>();
  private readonly world: Group;
  private readonly movers: readonly Mover[];
  private readonly library: ModelLibrary;
  private readonly models: ReadonlyMap<string, ModelEntry>;
  private readonly art: ExplorerManifest;
  private readonly looks: readonly ResolvedLook[];
  private readonly solid: Material;
  private readonly clear: Material;
  private readonly eye = new Vector3();

  constructor(
    world: Group,
    movers: readonly Mover[],
    library: ModelLibrary,
    models: ReadonlyMap<string, ModelEntry>,
    art: ExplorerManifest,
    looks: readonly ResolvedLook[],
    materials: { solid: Material; clear: Material },
  ) {
    this.world = world;
    this.movers = movers;
    this.library = library;
    this.models = models;
    this.art = art;
    this.looks = looks;
    this.solid = materials.solid;
    this.clear = materials.clear;
  }

  /** How many are drawn now. */
  get drawn(): number {
    return this.active.size;
  }

  /**
   * Moves everyone on to `time` seconds, drawing up to `cap` of those nearest (x, z). `explorer`
   * is where the Explorer stands, for walkers to wait for.
   */
  update(
    time: number,
    dt: number,
    focus: { x: number; z: number },
    cap: number,
    camera: Vector3,
    explorer: { x: number; z: number } | null,
  ): void {
    // Who is near enough: the clock's place for those not drawn, their own for those drawn.
    const near: { m: Mover; d: number }[] = [];
    if (cap > 0 && this.looks.length > 0)
      for (const m of this.movers) {
        const a = this.active.get(m.id);
        const p = moverAt(m, a ? a.base + a.travelled : m.speed * time);
        const d = Math.hypot(p.x - focus.x, p.z - focus.z);
        if (d <= CROWD_RADIUS) near.push({ m, d });
      }
    near.sort((a, b) => a.d - b.d);
    const keep = new Set(near.slice(0, cap).map((n) => n.m.id));
    for (const [id, a] of this.active)
      if (!keep.has(id)) {
        this.drop(a);
        this.active.delete(id);
      }
    for (const id of keep)
      if (!this.active.has(id)) {
        const a = this.add(this.movers[id]!, time);
        if (a) this.active.set(id, a);
      }

    const shadowed = new Set(near.slice(0, Math.min(cap, SHADOWED)).map((n) => n.m.id));
    for (const [id, a] of this.active) {
      const on = shadowed.has(id);
      if (on !== a.shadow) {
        a.figure.shadows = on;
        a.shadow = on;
      }
    }
    this.eye.copy(camera);
    for (const a of this.active.values()) {
      const m = a.mover;
      let step = m.speed * dt;
      if (explorer && m.kind !== 'ride') {
        // Wait for the Explorer rather than walk through them.
        const ahead = moverAt(m, a.base + a.travelled + 0.6);
        if (Math.hypot(ahead.x - explorer.x, ahead.z - explorer.z) < PERSONAL_SPACE) step = 0;
      }
      a.travelled += step;
      const p = moverAt(m, a.base + a.travelled);
      if (a.rig) {
        a.wheelTurn += step / wheelRadius(m.model!);
        a.rig.pose(p.x, p.y, p.z, p.yaw, p.pitch, 0, a.wheelTurn, 0);
        a.rig.setDetail(this.eye);
        const ride = rideFor(m.model!);
        if (ride) {
          const r = ridePose(ride, a.figure.buildEntry, a.wheelTurn / GEAR);
          // On the seat, pitched with the vehicle over the jumps as its rig is.
          const at = riderPlacement(r, { ...p, roll: 0 });
          a.figure.root.position.set(at.x, at.y, at.z);
          a.figure.root.rotation.set(at.rx, at.ry, at.rz, 'YXZ');
          a.figure.ride(r.pose);
        }
      } else {
        a.figure.root.position.set(p.x, p.y, p.z);
        a.figure.root.rotation.set(0, p.yaw, 0, 'YXZ');
        a.figure.animate(step, step > 0 ? m.speed : 0);
      }
    }
  }

  private add(m: Mover, time: number): Active | null {
    const look = this.looks[m.look % this.looks.length]!;
    const figure = new ExplorerFigure();
    if (!figure.dress(this.art, look, this.library)) {
      figure.dispose();
      return null;
    }
    let rig: VehicleRig | null = null;
    if (m.kind === 'ride' && m.model) {
      const entry = this.models.get(vehicleFrame(m.model));
      const prepared = entry ? this.library.get(entry.file) : undefined;
      if (!entry || !prepared) {
        figure.dispose();
        return null;
      }
      const lod = entry.lod ? this.library.get(entry.lod) : undefined;
      rig = new VehicleRig(prepared, entry, this.solid, this.clear, lod);
      this.world.add(rig.root);
    }
    figure.compact(false);
    this.world.add(figure.root);
    return {
      mover: m,
      figure,
      rig,
      travelled: 0,
      base: m.speed * time,
      wheelTurn: 0,
      shadow: false,
    };
  }

  private drop(a: Active): void {
    a.figure.dispose();
    a.rig?.root.removeFromParent();
    a.rig?.dispose();
  }

  dispose(): void {
    for (const a of this.active.values()) this.drop(a);
    this.active.clear();
  }
}
