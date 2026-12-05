/**
 * Draws the people and riders moving round Buildings (`actors.ts`) near the Explorer: walkers and
 * joggers are Figures dressed in the crowd's looks, walking with the Explorer's own walk cycle;
 * riders sit their Figure on a fleet vehicle (`riding.ts`) whose wheels turn. Only the nearest
 * few are drawn, each a handful of draw calls; the rest carry on along their paths unseen.
 */
import { type Group, type Material, Vector3 } from 'three';
import { moverAt, type Mover } from '../actors';
import { bumpSpeeds, contactOf, followStep, gapAhead, KART_RADIUS, type Body } from '../bumps';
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
  /** Pace as a share of its own (slowed by a bump, shoved on by one from behind; back to 1). */
  pace: number;
  /** Knocked off its line by a bump (metres, world x and z), easing back. */
  offX: number;
  offZ: number;
}

/** What a bump did to the player's vehicle: pushed it clear (metres) and its new speed. */
export interface VehicleBump {
  readonly dx: number;
  readonly dz: number;
  readonly speed: number;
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

  /** The people on foot drawn now: where each is. */
  get walkers(): { x: number; z: number }[] {
    const out: { x: number; z: number }[] = [];
    for (const a of this.active.values())
      if (!a.rig) out.push({ x: a.figure.root.position.x, z: a.figure.root.position.z });
    return out;
  }

  /** The riders drawn now: where each is (as drawn) and what it rides. */
  get riders(): { x: number; z: number; yaw: number; model: string }[] {
    const out: { x: number; z: number; yaw: number; model: string }[] = [];
    for (const a of this.active.values())
      if (a.rig && a.mover.model)
        out.push({
          x: a.rig.root.position.x,
          z: a.rig.root.position.z,
          yaw: a.rig.root.rotation.y,
          model: a.mover.model,
        });
    return out;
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
    vehicle: Body | null = null,
  ): VehicleBump | null {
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
    // Riders queue behind the one ahead of them on their line rather than drive through it.
    const riders = [...this.active.values()].filter((a) => a.rig);
    const at = new Map(riders.map((a) => [a, moverAt(a.mover, a.base + a.travelled)] as const));
    const ahead = new Map<Active, number>();
    for (const a of riders) {
      const p = at.get(a)!;
      let best = Infinity;
      for (const b of riders) {
        if (b === a) continue;
        const q = at.get(b)!;
        const gap = gapAhead(
          { x: p.x + a.offX, z: p.z + a.offZ, yaw: p.yaw },
          { x: q.x + b.offX, z: q.z + b.offZ, yaw: q.yaw },
        );
        if (gap < best) best = gap;
      }
      ahead.set(a, best);
    }
    let bump: VehicleBump | null = null;
    let player = vehicle;
    for (const a of this.active.values()) {
      const m = a.mover;
      a.pace += (1 - a.pace) * Math.min(1, dt * 0.8);
      const ease = Math.min(1, dt * 1.5);
      a.offX -= a.offX * ease;
      a.offZ -= a.offZ * ease;
      let step = m.speed * a.pace * dt;
      const gap = ahead.get(a);
      if (gap !== undefined && gap < Infinity) step = followStep(step, gap);
      if (a.rig && player) {
        // Slow for the player's vehicle just ahead on the line.
        const next = moverAt(m, a.base + a.travelled + 1.8);
        if (Math.hypot(next.x + a.offX - player.x, next.z + a.offZ - player.z) < KART_RADIUS * 2)
          step = Math.min(step, Math.max(0, player.speed * Math.cos(player.yaw - next.yaw) * dt));
      }
      if (explorer && m.kind !== 'ride') {
        // Wait for the Explorer rather than walk through them.
        const ahead = moverAt(m, a.base + a.travelled + 0.6);
        if (Math.hypot(ahead.x - explorer.x, ahead.z - explorer.z) < PERSONAL_SPACE) step = 0;
      }
      a.travelled += step;
      let p = moverAt(m, a.base + a.travelled);
      if (a.rig && player) {
        const me: Body = {
          x: p.x + a.offX,
          z: p.z + a.offZ,
          yaw: p.yaw,
          speed: dt > 0 ? step / dt : 0,
          r: KART_RADIUS,
        };
        const c = contactOf(player, me);
        if (c) {
          const [ps, ms] = bumpSpeeds(player, me, c);
          // Each pushed half the overlap apart; the rider knocked off its line, eased back later.
          a.offX += c.nx * c.overlap * 0.5;
          a.offZ += c.nz * c.overlap * 0.5;
          a.pace = Math.max(0.15, Math.min(1.8, ms / Math.max(0.1, m.speed)));
          const dx: number = (bump?.dx ?? 0) - c.nx * c.overlap * 0.5;
          const dz: number = (bump?.dz ?? 0) - c.nz * c.overlap * 0.5;
          bump = { dx, dz, speed: ps };
          player = {
            ...player,
            x: player.x - c.nx * c.overlap * 0.5,
            z: player.z - c.nz * c.overlap * 0.5,
            speed: ps,
          };
        }
      }
      if (a.offX !== 0 || a.offZ !== 0) p = { ...p, x: p.x + a.offX, z: p.z + a.offZ };
      if (a.rig) {
        a.wheelTurn += step / wheelRadius(m.model!);
        a.rig.pose(p.x, p.y, p.z, p.yaw, p.pitch, 0, a.wheelTurn, 0);
        a.rig.setDetail(this.eye);
        const ride = rideFor(m.model!);
        // A driver shut in a cab (a monster truck's) is not drawn.
        a.figure.root.visible = ride !== null;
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
    return bump;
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
      pace: 1,
      offX: 0,
      offZ: 0,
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
