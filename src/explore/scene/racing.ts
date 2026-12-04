/**
 * Draws the races (`racing.ts`): each runner a racehorse from the animal kit (`scene/fauna`) in
 * its saddle cloth, ridden by a jockey in racing silks and a skull cap, crouched up in short
 * stirrups over its withers. Also seats the Explorer on a horse they ride (`horseSeat`).
 */
import { Group, Vector3, type MeshStandardMaterial } from 'three';
import type { Pose } from '../gait';
import { resolveLook } from '../look';
import type { ExplorerManifest } from '../manifest';
import { pedestrianLook, seeded } from '../pedestrianLook';
import type { Race } from '../racing';
import { ridePose, type Ride } from '../riding';
import { createAnimal, SPECIES_INFO, type Animal } from './fauna';
import { loadLook } from './figure';
import type { ModelLibrary } from './models';
import { PedestrianBody } from './pedestrians';

/** Races are drawn within this distance of the Explorer (metres). */
const RADIUS = 170;

/** Racing silks: bright body colours and contrasting sleeves and caps. */
const SILKS = [
  ['#d62828', '#ffffff'],
  ['#1d4ed8', '#facc15'],
  ['#15803d', '#ffffff'],
  ['#f59e0b', '#111827'],
  ['#7c3aed', '#f472b6'],
  ['#111827', '#f97316'],
  ['#0ea5e9', '#1e3a8a'],
  ['#ffffff', '#dc2626'],
  ['#e11d48', '#0f766e'],
] as const;

/**
 * How someone sits a horse of height `height` (metres to the top of its head): a jockey crouched
 * high in short stirrups, hands up the neck; or the Explorer sat deep in the saddle, feet in the
 * stirrups and hands low on the reins over the withers, legs out round the barrel (about 0.28 m
 * each side of the spine at its widest, narrowing to the belly) and down the flanks, not through
 * the horse.
 */
export function horseSeat(
  height: number,
  jockey: boolean,
  species: 'horse' | 'pony' = 'horse',
): Ride {
  const k = height / SPECIES_INFO[species].height;
  const saddle = (species === 'pony' ? 1.14 : 1.6) * k;
  return jockey
    ? {
        style: 'astride',
        hip: [0.02 * k, saddle + 0.24],
        grips: [0.62 * k, saddle + 0.16],
        feet: [0.16 * k, saddle - 0.44],
        side: 0,
      }
    : {
        style: 'astride',
        hip: [0.06 * k, saddle + 0.1],
        grips: [0.42 * k, saddle + 0.16],
        feet: [0.14 * k, saddle - 0.52 * k],
        side: 0,
        spread: 0.56,
        tuck: 0.3,
      };
}

/** The rise and fall of a horse's back at `speed` (metres), for the rider to move with. */
export function gaitBob(speed: number, time: number): number {
  if (speed < 0.3) return 0;
  const stride = speed < 3 ? 1.6 : speed < 6 ? 2.6 : 3.2;
  const amp = speed < 3 ? 0.015 : speed < 6 ? 0.05 : 0.035;
  return amp * Math.sin(time * (speed / stride) * Math.PI * 2);
}

/** A jockey's crouch: leant well forward over the withers, elbows bent. */
function crouch(pose: Pose, speed: number, time: number): Pose {
  const push = speed > 6 ? 0.25 * Math.sin(time * (speed / 3.2) * Math.PI * 2) : 0;
  return { ...pose, lean: Math.max(pose.lean, 0.95) + push * 0.15, headPitch: -0.55 };
}

interface Runner {
  horse: Animal;
  jockey: PedestrianBody | null;
}

/** One racecourse's meeting, drawn. */
export class RaceMeeting {
  readonly root = new Group();
  readonly race: Race;
  private readonly runners = new Map<number, Runner>();
  private readonly art: ExplorerManifest;
  private readonly library: ModelLibrary;
  private readonly materials: { solid: MeshStandardMaterial; clear: MeshStandardMaterial };
  private loading = false;
  private looks: ReturnType<typeof resolveLook>[] = [];

  constructor(
    race: Race,
    art: ExplorerManifest,
    library: ModelLibrary,
    materials: { solid: MeshStandardMaterial; clear: MeshStandardMaterial },
  ) {
    this.race = race;
    this.art = art;
    this.library = library;
    this.materials = materials;
    this.root.name = 'race-meeting';
  }

  /** A jockey's look: their silks, white breeches, black boots and a skull cap. */
  private lookOf(seed: number, k: number) {
    const look = pedestrianLook(this.art, seeded(seed));
    const [body, trim] = SILKS[k % SILKS.length]!;
    const slots = { ...look.slots };
    const has = (slot: keyof typeof slots, id: string) =>
      this.art.slots[slot].some((s) => s.id === id) ? id : null;
    slots.top = { style: has('top', 'sports') ?? slots.top.style, colour: body, trim };
    slots.bottom = {
      style: has('bottom', 'leggings') ?? slots.bottom.style,
      colour: '#f5f5f4',
      trim: '#f5f5f4',
    };
    slots.shoes = {
      style: has('shoes', 'boots') ?? slots.shoes.style,
      colour: '#111111',
      trim: '#3f3f46',
    };
    slots.headwear = { style: has('headwear', 'helmet'), colour: trim, trim: body };
    slots.bag = { style: null, colour: body, trim };
    slots.neckwear = { style: null, colour: body, trim };
    slots.wrist = { style: null, colour: body, trim };
    slots.gloves = { style: has('gloves', 'leather'), colour: '#f5f5f4', trim: '#f5f5f4' };
    return resolveLook({ ...look, held: null, slots }, this.art);
  }

  update(dt: number, time: number, focus: { x: number; z: number }): void {
    this.race.update(dt);
    const c = this.race.course.points[0]!;
    const near = Math.hypot(c.x - focus.x, c.z - focus.z) < RADIUS + this.race.course.length / 4;
    this.root.visible = near;
    if (!near) return;
    if (this.looks.length === 0 && !this.loading) {
      this.loading = true;
      const looks = this.race.runners.map((r, k) => this.lookOf(r.seed, k));
      void Promise.all(looks.map((l) => loadLook(this.art, l, this.library))).then(() => {
        this.looks = looks;
      });
    }
    for (const r of this.race.runners) {
      let runner = this.runners.get(r.id);
      if (!runner) {
        const horse = createAnimal('horse', r.seed, `${r.coat}-saddled`);
        this.root.add(horse.root);
        runner = { horse, jockey: null };
        this.runners.set(r.id, runner);
      }
      if (!runner.jockey && this.looks[r.id]) {
        runner.jockey = PedestrianBody.create(
          this.art,
          this.looks[r.id]!,
          this.library,
          this.materials,
          (r.seed % 997) / 997,
        );
        if (runner.jockey) {
          runner.jockey.root.scale.setScalar(0.92);
          this.root.add(runner.jockey.root);
        }
      }
      const at = this.race.where(r);
      const y = this.race.course.y;
      const motion = r.speed < 0.1 ? 'idle' : r.speed < 3 ? 'walk' : 'run';
      runner.horse.root.position.set(at.x, y, at.z);
      runner.horse.root.rotation.set(0, at.yaw, 0);
      runner.horse.update(dt, motion, r.speed, time);
      const j = runner.jockey;
      if (j) {
        const seat = horseSeat(runner.horse.height, true);
        const p = ridePose(seat, j.buildEntry, 0);
        const bob = gaitBob(r.speed, time + r.seed);
        // The body's root, from the horse's ground point and its turn (`riding.ts`).
        const off = new Vector3(-p.side, p.z + bob, p.f).applyAxisAngle(
          new Vector3(0, 1, 0),
          at.yaw,
        );
        j.root.position.set(at.x + off.x, y + off.y, at.z + off.z);
        j.root.rotation.set(0, at.yaw, 0);
        j.pose(crouch(p.pose, r.speed, time + r.seed));
      }
    }
  }

  dispose(): void {
    for (const r of this.runners.values()) {
      r.horse.dispose();
      r.jockey?.dispose();
    }
    this.runners.clear();
    this.root.removeFromParent();
  }
}
