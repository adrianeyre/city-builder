/**
 * The animals of the zoo, the farms, the aquarium, the ponds and the parks, alive: each starts
 * where the art modelled it (`bakedPeople.ts` finds them) and lives there, wandering its
 * enclosure, grazing, swimming its pond or pool, fluttering round its flower beds. Fish swim in
 * the koi ponds, and now and then one jumps out of a duck pond. Pure, so it is unit-tested;
 * `scene/wildlife.ts` draws them (`scene/fauna`).
 */
import type { BakedAnimal, BakedButterfly, BakedSpecies } from './bakedPeople';
import type { Placement } from './placements';
import { randomFrom } from './swimming';
import { pointOn, waterAt, type PlacedWater } from './waters';

/** Every kind of creature, as `scene/fauna` draws them. */
export type CreatureSpecies = BakedSpecies | 'koi' | 'fish' | 'butterfly';

/** What a creature is doing (as `scene/fauna`'s motions). */
export type CreatureMotion = 'idle' | 'walk' | 'run' | 'swim' | 'fly' | 'graze' | 'jump';

export interface Creature {
  readonly id: number;
  readonly species: CreatureSpecies;
  /** A coat or breed for the art (a horse's bay), if the model showed one. */
  readonly variant: string | undefined;
  readonly seed: number;
  /** Where it lives: the middle of its wander, and how far it goes from it (metres). */
  home: { x: number; y: number; z: number };
  /** Ridden by the Explorer: they move it, not its habits. */
  mounted: boolean;
  readonly range: number;
  /** Its pond or pool, for those that swim. */
  readonly water: PlacedWater | null;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  motion: CreatureMotion;
  /** Where it is going, and seconds left of what it is doing before it decides again. */
  target: { x: number; z: number } | null;
  wait: number;
  /** A fish's jump: seconds into it (or -1 when not jumping) and where it goes. */
  jump: { t: number; from: { x: number; z: number }; to: { x: number; z: number } } | null;
  /** A butterfly's flight: its own phase. */
  readonly phase: number;
}

/** How each species lives: how far it wanders, how fast, and how long it stands about. */
const HABITS: Record<
  CreatureSpecies,
  { range: number; walk: number; run: number; rest: [number, number]; graze: number; runs: number }
> = {
  giraffe: { range: 9, walk: 1.2, run: 4, rest: [4, 12], graze: 0.5, runs: 0.05 },
  elephant: { range: 8, walk: 1.1, run: 2.5, rest: [5, 14], graze: 0.5, runs: 0.03 },
  monkey: { range: 4, walk: 0.9, run: 3, rest: [1, 5], graze: 0.1, runs: 0.35 },
  penguin: { range: 3, walk: 0.45, run: 0.8, rest: [2, 8], graze: 0, runs: 0.15 },
  seal: { range: 4, walk: 0.5, run: 1, rest: [3, 9], graze: 0, runs: 0.1 },
  horse: { range: 5, walk: 1.4, run: 5, rest: [5, 14], graze: 0.6, runs: 0.05 },
  pony: { range: 5, walk: 1.1, run: 4, rest: [5, 14], graze: 0.6, runs: 0.08 },
  cow: { range: 6, walk: 0.9, run: 2.5, rest: [6, 16], graze: 0.7, runs: 0.02 },
  sheep: { range: 6, walk: 0.8, run: 3, rest: [4, 12], graze: 0.7, runs: 0.12 },
  pig: { range: 4, walk: 0.7, run: 2.5, rest: [4, 12], graze: 0.6, runs: 0.1 },
  goat: { range: 5, walk: 0.9, run: 3.5, rest: [3, 9], graze: 0.5, runs: 0.2 },
  dog: { range: 11, walk: 1.3, run: 5.5, rest: [1, 5], graze: 0.15, runs: 0.55 },
  duck: { range: 3, walk: 0.4, run: 0.9, rest: [2, 7], graze: 0.3, runs: 0.05 },
  hen: { range: 3, walk: 0.45, run: 1.6, rest: [1, 4], graze: 0.6, runs: 0.12 },
  koi: { range: 6, walk: 0.25, run: 0.7, rest: [1, 4], graze: 0, runs: 0.1 },
  fish: { range: 6, walk: 0.3, run: 1, rest: [6, 14], graze: 0, runs: 0 },
  butterfly: { range: 2.5, walk: 0.9, run: 1.6, rest: [0, 0], graze: 0, runs: 0 },
};

/** The species that swim when they are on water. */
const SWIMS = new Set<CreatureSpecies>(['duck', 'penguin', 'seal', 'koi', 'fish']);

/** How long a fish's jump takes (seconds), and how high and far it goes (metres). */
export const JUMP = { time: 0.85, height: 0.55, length: 1.1 } as const;

/** What the art modelled at a Building, in its model space. */
export interface ModelFauna {
  readonly animals: readonly BakedAnimal[];
  readonly butterflies: readonly BakedButterfly[];
}

/** A Building's family from its frame (`buildings/zoo_l1_5x5_a` is `zoo`). */
function familyOf(frame: string): string {
  return frame.replace(/^buildings\//, '').split('_')[0] ?? '';
}

/** Ponds stocked with fish: koi in the Japanese garden, a few jumping out of the duck pond. */
const STOCKED: Readonly<Record<string, { species: 'koi' | 'fish'; count: number }>> = {
  japanesegarden: { species: 'koi', count: 7 },
  duckpond: { species: 'fish', count: 2 },
};

/**
 * The creatures at every placed Building, in world metres: the animals the art modelled (all but
 * the racehorses, which race: `racing.ts`), the butterflies, and the fish in stocked ponds.
 */
export function placeCreatures(
  placements: readonly Placement[],
  faunaOf: (frame: string) => ModelFauna | undefined,
  waters: readonly PlacedWater[],
  seed: number,
): Creature[] {
  const out: Creature[] = [];
  const rand = randomFrom(seed ^ 0xfa17a);
  const add = (
    species: CreatureSpecies,
    variant: string | undefined,
    x: number,
    y: number,
    z: number,
    yaw: number,
  ): void => {
    const water = SWIMS.has(species) ? waterAt(waters, x, z, y, 1.5, 0.8) : null;
    const swimming = !!water && species !== 'penguin';
    out.push({
      id: out.length,
      species,
      variant,
      seed: Math.floor(rand() * 1e9),
      home: { x, y, z },
      mounted: false,
      range: HABITS[species].range,
      water,
      x,
      y: water && swimming ? water.y : y,
      z,
      yaw,
      speed: 0,
      motion: species === 'butterfly' ? 'fly' : swimming ? 'swim' : 'idle',
      target: null,
      wait: rand() * 3,
      jump: null,
      phase: rand() * Math.PI * 2,
    });
  };
  for (const p of placements) {
    if (p.kind !== 'building') continue;
    const fauna = faunaOf(p.frame);
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    const world = (b: { x: number; y: number; z: number }) => {
      const lx = (b.x - p.pivot[0]) * p.scale;
      const lz = (b.z - p.pivot[1]) * p.scale;
      return { x: p.x + lx * c + lz * s, y: p.y + b.y * p.scale * p.sy, z: p.z - lx * s + lz * c };
    };
    for (const a of fauna?.animals ?? []) {
      // Racehorses race (`racing.ts`); the rest live here.
      if (a.ridden && (a.species === 'horse' || a.species === 'pony')) continue;
      const w = world(a);
      add(a.species, a.coat ?? undefined, w.x, w.y, w.z, a.yaw + p.yaw);
    }
    for (const b of fauna?.butterflies ?? []) {
      const w = world(b);
      // Down at the flowers, where people see them (the art hangs some high in the glasshouse).
      const y = p.y + Math.min(1.6, Math.max(0.6, (w.y - p.y) * 0.45));
      add('butterfly', b.colour, w.x, y, w.z, rand() * Math.PI * 2);
    }
    const stock = STOCKED[familyOf(p.frame)];
    if (stock) {
      const ponds = waters.filter((w) => w.tile === p.tile).sort((a, b) => b.area - a.area);
      const pond = ponds[0];
      if (pond)
        for (let k = 0; k < stock.count; k++) {
          const at = pointOn(pond, rand, 0.6);
          if (at) add(stock.species, undefined, at.x, pond.y, at.z, rand() * Math.PI * 2);
        }
    }
  }
  return out;
}

/** Where a creature can be: on ground it can stand on, or in its water. */
export type Standable = (x: number, z: number, y: number, r: number) => boolean;

/**
 * Moves every creature on by `dt` seconds. `stand` says where a land animal can walk (inside its
 * fences); `away` is a point they shy from (the Explorer), if any.
 */
export function stepCreatures(
  creatures: readonly Creature[],
  dt: number,
  rand: () => number,
  stand: Standable,
  time: number,
  away?: { x: number; z: number } | null,
): void {
  for (const c of creatures) {
    if (c.mounted) continue;
    if (c.species === 'butterfly') {
      flutter(c, dt, time);
      continue;
    }
    if (c.species === 'fish') {
      leap(c, dt, rand);
      continue;
    }
    const habit = HABITS[c.species];
    const onWater = c.water && (c.motion === 'swim' || c.species !== 'penguin');
    c.wait -= dt;
    if (!c.target) {
      if (c.wait > 0) {
        c.speed = Math.max(0, c.speed - dt * 2);
        if (!onWater && c.motion !== 'graze') c.motion = 'idle';
        continue;
      }
      // Off somewhere else: across the water, or a little way round its home.
      const swim =
        c.water &&
        (c.species !== 'penguin' || rand() < 0.35) &&
        (c.species !== 'duck' || c.motion === 'swim' || rand() < 0.5);
      if (swim && c.water) {
        const t = pointOn(c.water, rand, c.species === 'koi' ? 0.4 : 0.5);
        c.target = t;
        c.motion = 'swim';
      } else {
        const a = rand() * Math.PI * 2;
        const d = (0.3 + rand() * 0.7) * c.range;
        c.target = { x: c.home.x + Math.sin(a) * d, z: c.home.z + Math.cos(a) * d };
        c.motion = rand() < habit.runs ? 'run' : 'walk';
        if (c.water && c.species === 'penguin') c.motion = 'walk';
      }
      if (!c.target) c.wait = 1;
      continue;
    }
    const dx = c.target.x - c.x;
    const dz = c.target.z - c.z;
    const d = Math.hypot(dx, dz);
    let turn = Math.atan2(dx, dz) - c.yaw;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    const rate = c.motion === 'run' ? 2.4 : 1.6;
    c.yaw += Math.max(-rate * dt, Math.min(rate * dt, turn));
    const swimming = c.motion === 'swim';
    const top = swimming ? habit.walk * 1.1 : c.motion === 'run' ? habit.run : habit.walk;
    // Shy of the Explorer close by.
    const shy = away && Math.hypot(away.x - c.x, away.z - c.z) < 1.5 + 0.3 * c.range;
    const want = (shy ? Math.min(habit.run, top * 1.6) : top) * Math.max(0.2, Math.cos(turn));
    c.speed += (want - c.speed) * Math.min(1, dt * 2.5);
    const step = c.speed * dt;
    const nx = c.x + Math.sin(c.yaw) * step;
    const nz = c.z + Math.cos(c.yaw) * step;
    const ok = swimming
      ? !!c.water && !!waterAt([c.water], nx, nz, c.water.y, 0.1, 0.1)
      : stand(nx, nz, c.y, 0.25) && Math.hypot(nx - c.home.x, nz - c.home.z) < c.range * 1.3 + 1;
    if (ok) {
      c.x = nx;
      c.z = nz;
      if (swimming && c.water) c.y = c.species === 'koi' ? c.water.y - 0.18 : c.water.y;
    }
    if (!ok || d < 0.35) {
      c.target = null;
      const [lo, hi] = habit.rest;
      c.wait = lo + rand() * (hi - lo);
      if (!swimming) c.motion = rand() < habit.graze ? 'graze' : 'idle';
      // A penguin that swam gets out again.
      if (swimming && c.species === 'penguin' && rand() < 0.5) c.motion = 'idle';
    }
  }
}

/** A butterfly's flight: loops and figures of eight round its flower, bobbing up and down. */
function flutter(c: Creature, dt: number, time: number): void {
  const t = time * 0.45 + c.phase;
  const r = c.range;
  const x = c.home.x + Math.sin(t) * r * 0.8 + Math.sin(t * 2.3 + c.phase) * r * 0.35;
  const z = c.home.z + Math.sin(t * 2) * r * 0.5 + Math.cos(t * 1.7) * r * 0.3;
  const y =
    c.home.y + 0.35 + 0.45 * Math.sin(t * 1.3 + c.phase * 2) + 0.12 * Math.sin(time * 5 + c.phase);
  const vx = (x - c.x) / Math.max(dt, 1e-3);
  const vz = (z - c.z) / Math.max(dt, 1e-3);
  if (dt > 0 && Math.hypot(vx, vz) > 0.05) c.yaw = Math.atan2(vx, vz);
  c.speed = dt > 0 ? Math.hypot(vx, vz) : 0;
  c.x = x;
  c.y = Math.max(c.home.y + 0.1, y);
  c.z = z;
  c.motion = 'fly';
}

/**
 * A fish in a duck pond: out of sight under the water until, every so often, it jumps clear,
 * arcing up and back in.
 */
function leap(c: Creature, dt: number, rand: () => number): void {
  if (!c.water) return;
  if (c.jump) {
    c.jump.t += dt;
    const f = Math.min(1, c.jump.t / JUMP.time);
    c.x = c.jump.from.x + (c.jump.to.x - c.jump.from.x) * f;
    c.z = c.jump.from.z + (c.jump.to.z - c.jump.from.z) * f;
    c.y = c.water.y - 0.1 + (JUMP.height + 0.1) * 4 * f * (1 - f);
    c.motion = 'jump';
    if (f >= 1) {
      c.jump = null;
      c.wait = HABITS.fish.rest[0] + rand() * (HABITS.fish.rest[1] - HABITS.fish.rest[0]);
      c.motion = 'swim';
      c.y = c.water.y - 0.6;
    }
    return;
  }
  c.wait -= dt;
  c.motion = 'swim';
  c.y = c.water.y - 0.6;
  if (c.wait > 0) return;
  const from = pointOn(c.water, rand, 1);
  if (!from) {
    c.wait = 2;
    return;
  }
  const a = rand() * Math.PI * 2;
  const to = { x: from.x + Math.sin(a) * JUMP.length, z: from.z + Math.cos(a) * JUMP.length };
  if (!waterAt([c.water], to.x, to.z, c.water.y, 0.1, 0.1)) {
    c.wait = 0.5;
    return;
  }
  c.yaw = a;
  c.jump = { t: 0, from, to };
}

/** How high a jumping fish's body pitches (radians, nose up positive) partway through its jump. */
export function jumpPitch(t: number): number {
  const f = Math.min(1, Math.max(0, t / JUMP.time));
  return Math.atan2(4 * JUMP.height * (1 - 2 * f), JUMP.length);
}
