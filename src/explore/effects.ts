/**
 * Effects in Explore (#115): smoke from industry and power plants, fires, sparks at a failed power
 * plant and the chaos monster, matching what the map view draws (`src/render/effects.ts`,
 * `src/render/vehicles.ts`). The sim is paused, so nothing spreads or goes out: each source just
 * animates in place. Floods and rubble are geometry (`scene/terrain.ts`, the Rubble model).
 *
 * Pure, with no Three.js: `effectSources` finds every source in the paused city, and
 * `ParticleSim` runs the particles (seeded, so tests are repeatable). `scene/particles.ts` draws
 * them. Sources further than the effect range from the camera emit nothing, and the particles have
 * a fixed budget, so effects cost the same in a city of any size.
 */
import { powerPlantTypeOf } from '../sim/placeables';
import { BuildingKind, type DisasterId, type DisasterPhase } from '../sim/world';
import type { City3D } from './city';
import { METRES_PER_TILE } from './units';

const M = METRES_PER_TILE;

export type SourceKind = 'chimney' | 'fire' | 'sparks';

/** Somewhere effects come from, in metres. */
export interface EffectSource {
  readonly kind: SourceKind;
  readonly x: number;
  /** Where the effect starts: a chimney's top, the foot of a fire. */
  readonly y: number;
  readonly z: number;
  /** How far across the source spreads (a fire's footprint, a chimney's mouth). */
  readonly radius: number;
  /** A fire: how tall the burning Building is, so flames climb it. */
  readonly height: number;
  /** The tile it is on. */
  readonly tile: number;
}

/** A disaster under way, as the game passes it to Explore (`DisasterInfo`). */
export interface ExploreDisaster {
  readonly type: DisasterId;
  readonly phase: DisasterPhase;
  readonly x: number;
  readonly y: number;
}

/** The top of a model where smoke leaves it, in world metres. */
export interface Chimney {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** What the scene knows of a placed Building: its chimney tops and its roof height. */
export interface BuildingShape {
  /** Chimney tops (world metres); empty when the model has none the scene could find. */
  readonly chimneys: readonly Chimney[];
  /** The model's highest point above its ground, in metres. */
  readonly height: number;
}

/** The Layers effects read (all part of a World, and of Explore's copy of it). */
export type EffectTiles = Pick<
  City3D['tiles'],
  'width' | 'height' | 'building' | 'lot' | 'lotSize' | 'lotDepth' | 'powered'
> & {
  readonly fire: Uint8Array;
  readonly flood: Uint8Array;
  readonly outage: Uint8Array;
};

/** True when the Building at a Lot origin smokes in the map view while it works. */
function smokes(kind: number): boolean {
  return kind === BuildingKind.Industrial || powerPlantTypeOf(kind)?.smoke === true;
}

/**
 * Every effect source in the paused city, by the map view's rules: a fire on each burning tile; a
 * chimney on each working industrial Building (powered) and smoking power plant (not failed); and
 * sparks at each failed power plant. `shapeOf` gives a Lot's chimney tops and height (from its
 * model); without one, smoke rises from the top middle of the Lot.
 */
export function effectSources(
  city: Pick<City3D, 'width' | 'height' | 'level'> & { readonly tiles: EffectTiles },
  shapeOf: (lot: number) => BuildingShape | null = () => null,
): EffectSource[] {
  const t = city.tiles;
  const { width } = city;
  const out: EffectSource[] = [];
  const lotOf = (i: number): number => (t.lot[i]! > 0 ? t.lot[i]! - 1 : i);
  for (let i = 0; i < width * city.height; i++) {
    const x = i % width;
    const y = (i - x) / width;
    const ground = city.level(i);
    if (t.fire[i]! > 0) {
      const shape = t.building[i] !== BuildingKind.None ? shapeOf(lotOf(i)) : null;
      out.push({
        kind: 'fire',
        x: (x + 0.5) * M,
        y: ground,
        z: (y + 0.5) * M,
        radius: M * 0.38,
        height: Math.max(3, Math.min(shape?.height ?? 6, 40)),
        tile: i,
      });
    }
    if (t.lot[i] !== i + 1) continue;
    const kind = t.building[i]!;
    if (!smokes(kind)) continue;
    // A burning Lot's smoke is the fire's own.
    if (t.fire[i]! > 0) continue;
    const failed = t.outage[i] === 1;
    if (kind === BuildingKind.Industrial && t.powered[i] === 0) continue;
    const w = t.lotSize[i]!;
    const d = t.lotDepth[i]!;
    const shape = shapeOf(i);
    const tops: readonly Chimney[] =
      shape && shape.chimneys.length > 0
        ? shape.chimneys
        : [
            {
              x: (x + w / 2) * M,
              y: ground + (shape?.height ?? 8 + 4 * Math.max(w, d)),
              z: (y + d / 2) * M,
            },
          ];
    if (failed) {
      // A failed plant's machinery sparks low down, by the plant's middle.
      out.push({
        kind: 'sparks',
        x: (x + w / 2) * M,
        y: ground + Math.min(6, Math.max(2.5, (shape?.height ?? 10) * 0.2)),
        z: (y + d / 2) * M,
        radius: 2.5,
        height: 0,
        tile: i,
      });
      continue;
    }
    for (const c of tops)
      out.push({
        kind: 'chimney',
        x: c.x,
        y: c.y,
        z: c.z,
        radius: 0.9,
        height: 0,
        tile: i,
      });
  }
  return out;
}

/** The chaos monster's tile, when it is out (the map view shows it only while it strikes). */
export function monsterTile(
  disasters: readonly ExploreDisaster[],
): { x: number; y: number } | null {
  const m = disasters.find((d) => d.type === 'monster' && d.phase === 'impact');
  return m ? { x: m.x, y: m.y } : null;
}

/** Indices of every flooded tile. */
export function floodedTiles(tiles: Pick<EffectTiles, 'flood'>): number[] {
  const out: number[] = [];
  for (let i = 0; i < tiles.flood.length; i++) if (tiles.flood[i] === 1) out.push(i);
  return out;
}

// Particles --------------------------------------------------------------------------------------

/**
 * How a particle is drawn: `smoke` and `soot` (dark fire smoke) and `dust` are blended over the
 * scene; `flame`, `ember`, `spark` and `glow` add light.
 */
export type ParticleKind = 'smoke' | 'soot' | 'dust' | 'flame' | 'ember' | 'spark' | 'glow';

/** Additive (light-emitting) kinds, drawn in their own pass. */
export const ADDITIVE: ReadonlySet<ParticleKind> = new Set(['flame', 'ember', 'spark', 'glow']);

export interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Seconds lived, and seconds it lives. */
  age: number;
  life: number;
  /** Size (metres across) at birth and at death. */
  size0: number;
  size1: number;
  /** Turn (radians) and how fast it turns. */
  rot: number;
  spin: number;
  /** Which of the texture's variants it shows, 0 or 1. */
  variant: number;
  /** 0 to 1, a per-particle random for colour variety. */
  shade: number;
}

/** Most particles alive at once. */
export const MAX_PARTICLES = 2400;
/** Seconds of history simulated when effects start, so smoke columns are already standing. */
export const PREWARM_SECONDS = 9;

/** The breeze (metres a second) that leans every smoke column the same way. */
export const WIND = { x: 1.1, z: 0.45 } as const;

/** Where the camera is and which way it faces, for culling. */
export interface Viewpoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Unit vector along the view, on the ground plane. */
  readonly fx: number;
  readonly fz: number;
}

/** A small, fast seeded random generator (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Whether a source should emit, seen from `view`: within `range`, and not well behind. */
export function sourceInRange(s: EffectSource, view: Viewpoint, range: number): boolean {
  const dx = s.x - view.x;
  const dz = s.z - view.z;
  const d2 = dx * dx + dz * dz;
  if (d2 > range * range) return false;
  // Behind the camera and not close: its particles would never be seen (a tall column behind
  // still shows when the player turns, which takes long enough for it to refill).
  const ahead = dx * view.fx + dz * view.fz;
  return ahead > -60 || d2 < 60 * 60;
}

/**
 * The particles of every source in range: emitted at fixed rates (scaled by the frame time),
 * moved, and retired when they die. Capped at `MAX_PARTICLES`; when full, new ones are skipped,
 * fires first keeping their flames.
 */
export class ParticleSim {
  readonly particles: Particle[] = [];
  private readonly pool: Particle[] = [];
  private readonly random: () => number;
  private readonly max: number;
  /** Per source: the fraction of a particle owed for each emission stream. */
  private readonly debt = new Map<EffectSource, Float64Array>();
  /** Per sparks source: seconds to the next burst. */
  private readonly nextBurst = new Map<EffectSource, number>();
  private time = 0;

  constructor(seed: number, max = MAX_PARTICLES) {
    this.random = seededRandom(seed);
    this.max = max;
  }

  get count(): number {
    return this.particles.length;
  }

  private spawn(p: Omit<Particle, 'age' | 'variant' | 'shade' | 'rot'> & { rot?: number }): void {
    if (this.particles.length >= this.max) return;
    const r = this.random;
    const q = this.pool.pop() ?? ({} as Particle);
    Object.assign(q, p);
    q.age = 0;
    q.rot = p.rot ?? r() * Math.PI * 2;
    q.variant = r() < 0.5 ? 0 : 1;
    q.shade = r();
    this.particles.push(q);
  }

  /** Emits `rate` particles a second over `dt` from stream `k` of `s`, calling `make` for each. */
  private emit(s: EffectSource, k: number, rate: number, dt: number, make: () => void): void {
    let debt = this.debt.get(s);
    if (!debt) {
      debt = new Float64Array(6);
      // Sources start part-way through a puff so they do not pulse in step.
      for (let j = 0; j < debt.length; j++) debt[j] = this.random();
      this.debt.set(s, debt);
    }
    debt[k]! += rate * dt;
    while (debt[k]! >= 1) {
      debt[k]! -= 1;
      make();
    }
  }

  /** A puff of dust at a point (the chaos monster's stomp). */
  dust(x: number, y: number, z: number, count = 10): void {
    const r = this.random;
    for (let n = 0; n < count; n++) {
      const a = r() * Math.PI * 2;
      const v = 1.5 + r() * 2.5;
      this.spawn({
        kind: 'dust',
        x: x + Math.cos(a) * 2,
        y: y + 0.3,
        z: z + Math.sin(a) * 2,
        vx: Math.cos(a) * v,
        vy: 0.6 + r() * 0.8,
        vz: Math.sin(a) * v,
        life: 1.8 + r() * 1.2,
        size0: 1.6 + r(),
        size1: 4.5 + r() * 2,
        spin: (r() - 0.5) * 0.6,
      });
    }
  }

  /** A gun's blast: a tongue of flame out of the muzzle along (dx, dy, dz) and a cloud of smoke. */
  blast(x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
    const r = this.random;
    for (let n = 0; n < 10; n++) {
      const v = 6 + r() * 10;
      this.spawn({
        kind: 'flame',
        x,
        y,
        z,
        vx: dx * v + (r() - 0.5) * 2,
        vy: dy * v + (r() - 0.5) * 2,
        vz: dz * v + (r() - 0.5) * 2,
        life: 0.12 + r() * 0.12,
        size0: 1.6 + r(),
        size1: 0.4,
        spin: 0,
      });
    }
    for (let n = 0; n < 16; n++) {
      const v = 2 + r() * 7;
      this.spawn({
        kind: 'smoke',
        x: x + dx * 0.5,
        y,
        z: z + dz * 0.5,
        vx: dx * v + (r() - 0.5) * 2.5,
        vy: dy * v + 0.3 + r() * 0.8,
        vz: dz * v + (r() - 0.5) * 2.5,
        life: 2.5 + r() * 2,
        size0: 0.8 + r() * 0.6,
        size1: 4 + r() * 2.5,
        spin: (r() - 0.5) * 0.5,
      });
    }
  }

  /**
   * An engine's exhaust for `dt` seconds at `power` (0 to 1): a rocket's flame and smoke pouring
   * down from (x, y, z), or (`up`) a balloon burner's flame roaring up into its envelope.
   */
  exhaust(x: number, y: number, z: number, power: number, dt: number, up = false): void {
    if (power <= 0.02) return;
    const r = this.random;
    const flames = (up ? 40 : 70) * power * dt;
    const n = Math.floor(flames) + (r() < flames % 1 ? 1 : 0);
    for (let k = 0; k < n; k++)
      this.spawn({
        kind: 'flame',
        x: x + (r() - 0.5) * (up ? 0.2 : 0.8),
        y,
        z: z + (r() - 0.5) * (up ? 0.2 : 0.8),
        vx: (r() - 0.5) * 1.2,
        vy: up ? 4 + r() * 3 : -(14 + r() * 10) * (0.5 + power * 0.5),
        vz: (r() - 0.5) * 1.2,
        life: up ? 0.35 + r() * 0.2 : 0.25 + r() * 0.2,
        size0: up ? 0.7 + r() * 0.4 : 1.6 + r() * 1.2,
        size1: up ? 0.25 : 0.6,
        spin: 0,
      });
    if (up) return;
    const puffs = 30 * power * dt;
    const m = Math.floor(puffs) + (r() < puffs % 1 ? 1 : 0);
    for (let k = 0; k < m; k++)
      this.spawn({
        kind: 'smoke',
        x: x + (r() - 0.5),
        y: y - 2,
        z: z + (r() - 0.5),
        vx: (r() - 0.5) * 6,
        vy: -2 - r() * 3,
        vz: (r() - 0.5) * 6,
        life: 4 + r() * 3,
        size0: 2 + r(),
        size1: 9 + r() * 5,
        spin: (r() - 0.5) * 0.4,
      });
  }

  /**
   * Advances `dt` seconds: emits from each source in range of `view` and moves every particle.
   * `range` is in metres.
   */
  update(dt: number, sources: readonly EffectSource[], view: Viewpoint, range: number): void {
    if (dt <= 0) return;
    this.time += dt;
    const r = this.random;
    for (const s of sources) {
      if (!sourceInRange(s, view, range)) continue;
      if (s.kind === 'chimney') this.chimney(s, dt);
      else if (s.kind === 'fire') this.fire(s, dt);
      else this.sparks(s, dt);
    }

    const drag = Math.exp(-dt * 0.55);
    for (let k = this.particles.length - 1; k >= 0; k--) {
      const p = this.particles[k]!;
      p.age += dt;
      if (p.age >= p.life) {
        this.pool.push(p);
        this.particles[k] = this.particles[this.particles.length - 1]!;
        this.particles.pop();
        continue;
      }
      switch (p.kind) {
        case 'smoke':
        case 'soot': {
          // Rises and slows, and the breeze takes it.
          p.vy *= drag;
          p.vx += (WIND.x - p.vx) * Math.min(1, dt * 0.35);
          p.vz += (WIND.z - p.vz) * Math.min(1, dt * 0.35);
          // A little turbulence, so columns billow rather than stack.
          p.vx += (r() - 0.5) * dt * 0.8;
          p.vz += (r() - 0.5) * dt * 0.8;
          break;
        }
        case 'dust':
          p.vx *= Math.exp(-dt * 2.2);
          p.vz *= Math.exp(-dt * 2.2);
          p.vy *= Math.exp(-dt * 1.2);
          break;
        case 'flame':
          // Flames lick up faster as they rise, and sway.
          p.vy += dt * 2.2;
          p.vx += (r() - 0.5) * dt * 3;
          p.vz += (r() - 0.5) * dt * 3;
          break;
        case 'ember':
          p.vx += (r() - 0.5) * dt * 4 + WIND.x * dt * 0.4;
          p.vz += (r() - 0.5) * dt * 4 + WIND.z * dt * 0.4;
          p.vy -= dt * 0.25;
          break;
        case 'spark':
          p.vy -= dt * 9.8;
          break;
        case 'glow':
          break;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.spin * dt;
    }
  }

  private chimney(s: EffectSource, dt: number): void {
    const r = this.random;
    this.emit(s, 0, 3.2, dt, () =>
      this.spawn({
        kind: 'smoke',
        x: s.x + (r() - 0.5) * s.radius,
        y: s.y + 0.2,
        z: s.z + (r() - 0.5) * s.radius,
        vx: (r() - 0.5) * 0.4,
        vy: 2.4 + r() * 1.2,
        vz: (r() - 0.5) * 0.4,
        life: 8 + r() * 3,
        size0: 1.4 + r() * 0.5,
        size1: 9 + r() * 4,
        spin: (r() - 0.5) * 0.25,
      }),
    );
  }

  private fire(s: EffectSource, dt: number): void {
    const r = this.random;
    const spot = (): { x: number; y: number; z: number } => {
      // Flames burst from the walls and roof: anywhere over the footprint, low down more often.
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * s.radius;
      return {
        x: s.x + Math.cos(a) * d,
        y: s.y + s.height * Math.pow(r(), 0.7) * 0.95,
        z: s.z + Math.sin(a) * d,
      };
    };
    // Flames: many short-lived tongues, bigger for taller Buildings.
    const grow = 0.7 + Math.min(s.height, 30) / 20;
    this.emit(s, 0, 34, dt, () => {
      const p = spot();
      this.spawn({
        kind: 'flame',
        ...p,
        vx: (r() - 0.5) * 0.6,
        vy: 1.6 + r() * 1.6,
        vz: (r() - 0.5) * 0.6,
        life: 0.55 + r() * 0.45,
        size0: (2.2 + r() * 1.6) * grow,
        size1: (0.6 + r() * 0.5) * grow,
        rot: (r() - 0.5) * 0.5,
        spin: (r() - 0.5) * 0.8,
      });
    });
    // A warm glow round the base, flickering as glows come and go.
    this.emit(s, 1, 5, dt, () =>
      this.spawn({
        kind: 'glow',
        x: s.x + (r() - 0.5) * s.radius,
        y: s.y + s.height * (0.2 + r() * 0.5),
        z: s.z + (r() - 0.5) * s.radius,
        vx: 0,
        vy: 0.3,
        vz: 0,
        life: 0.6 + r() * 0.4,
        size0: s.radius * 1.8 + s.height * 0.3,
        size1: s.radius * 1.5 + s.height * 0.25,
        spin: 0,
      }),
    );
    // Embers drift up out of it.
    this.emit(s, 2, 9, dt, () => {
      const p = spot();
      this.spawn({
        kind: 'ember',
        ...p,
        vx: (r() - 0.5) * 1.5,
        vy: 3 + r() * 3,
        vz: (r() - 0.5) * 1.5,
        life: 1.8 + r() * 1.6,
        size0: 0.22 + r() * 0.12,
        size1: 0.1,
        spin: 0,
      });
    });
    // A thick column of dark smoke from the top.
    this.emit(s, 3, 5.5, dt, () =>
      this.spawn({
        kind: 'soot',
        x: s.x + (r() - 0.5) * s.radius,
        y: s.y + s.height * 0.9 + 1,
        z: s.z + (r() - 0.5) * s.radius,
        vx: (r() - 0.5) * 0.6,
        vy: 3.2 + r() * 1.6,
        vz: (r() - 0.5) * 0.6,
        life: 9 + r() * 4,
        size0: 3 + r() * 1.5,
        size1: 15 + r() * 6,
        spin: (r() - 0.5) * 0.2,
      }),
    );
  }

  private sparks(s: EffectSource, dt: number): void {
    const r = this.random;
    let wait = this.nextBurst.get(s) ?? r() * 2;
    wait -= dt;
    if (wait <= 0) {
      // A burst of sparks from the failed plant's machinery, with a blue-white flash.
      wait = 0.8 + r() * 2.6;
      const n = 10 + Math.floor(r() * 14);
      for (let k = 0; k < n; k++) {
        const a = r() * Math.PI * 2;
        const v = 2 + r() * 4;
        this.spawn({
          kind: 'spark',
          x: s.x,
          y: s.y,
          z: s.z,
          vx: Math.cos(a) * v,
          vy: 1 + r() * 4,
          vz: Math.sin(a) * v,
          life: 0.4 + r() * 0.5,
          size0: 0.28,
          size1: 0.12,
          spin: 0,
        });
      }
      this.spawn({
        kind: 'glow',
        x: s.x,
        y: s.y,
        z: s.z,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0.18,
        size0: 6,
        size1: 3,
        spin: 0,
      });
    }
    this.nextBurst.set(s, wait);
  }

  /** Forgets every particle (reduced motion switched on, say). */
  clear(): void {
    for (const p of this.particles) this.pool.push(p);
    this.particles.length = 0;
  }
}

/** How a particle looks at its age: size (metres), colour (linear RGB) and opacity. */
export interface ParticleLook {
  readonly size: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Linear RGB colour stops a flame passes through: white-hot, yellow, orange, deep red. */
const FLAME: readonly (readonly [number, number, number])[] = [
  [1.0, 0.78, 0.36],
  [1.0, 0.45, 0.08],
  [0.85, 0.2, 0.03],
  [0.35, 0.05, 0.01],
];

/** The look of particle `p` now. Pure, so the colour ramps are tested. */
export function lookOf(p: Particle): ParticleLook {
  const t = Math.min(1, Math.max(0, p.age / p.life));
  const size = mix(p.size0, p.size1, p.kind === 'smoke' || p.kind === 'soot' ? Math.sqrt(t) : t);
  switch (p.kind) {
    case 'smoke': {
      // Pale grey with a little warmth, thinning as it spreads.
      const v = 0.62 + p.shade * 0.12;
      const a = Math.min(1, t * 8) * Math.pow(1 - t, 1.4) * 0.5;
      return { size, r: v, g: v * 0.98, b: v * 0.95, a };
    }
    case 'soot': {
      // Near-black at the fire, greying as it rises.
      const v = mix(0.05, 0.3, t) + p.shade * 0.05;
      const a = Math.min(1, t * 6) * Math.pow(1 - t, 1.2) * 0.78;
      return { size, r: v, g: v * 0.95, b: v * 0.92, a };
    }
    case 'dust': {
      const a = Math.min(1, t * 5) * (1 - t) * 0.55;
      return { size, r: 0.48, g: 0.42, b: 0.34, a };
    }
    case 'flame': {
      const f = t * (FLAME.length - 1);
      const k = Math.min(FLAME.length - 2, Math.floor(f));
      const u = f - k;
      const c0 = FLAME[k]!;
      const c1 = FLAME[k + 1]!;
      const heat = 1.15 * (1 - t * 0.5);
      const a = Math.min(1, t * 10) * Math.pow(1 - t, 1.3) * 0.8;
      return {
        size,
        r: mix(c0[0], c1[0], u) * heat,
        g: mix(c0[1], c1[1], u) * heat,
        b: mix(c0[2], c1[2], u) * heat,
        a,
      };
    }
    case 'ember': {
      const a = (1 - t) * (0.6 + 0.4 * Math.sin(p.age * 25 + p.shade * 6));
      return { size, r: 3.2, g: 1.3, b: 0.3, a };
    }
    case 'spark': {
      const a = 1 - t;
      return { size, r: 2.6, g: 3, b: 4, a };
    }
    case 'glow': {
      const a = Math.sin(Math.PI * t) * 0.09;
      // Fire glows are orange; a spark's flash (short-lived) is blue-white.
      return p.life < 0.3
        ? { size, r: 1.2, g: 1.6, b: 2.4, a: a * 2 }
        : { size, r: 1.6, g: 0.6, b: 0.14, a };
    }
  }
}

/**
 * Where smoke leaves a model, in its own space: the middles of the separate clusters of its
 * highest geometry (each chimney's mouth). A model whose top is one broad roof (no chimney stands
 * out) gives the middle of that roof. `positions` are xyz triples.
 */
export function chimneyTops(positions: ArrayLike<number>, maxTops = 3): Chimney[] {
  let top = -Infinity;
  for (let k = 1; k < positions.length; k += 3) top = Math.max(top, positions[k]!);
  if (!Number.isFinite(top)) return [];
  // Everything within a metre and a half of the very top, gathered on a 2.5 m grid.
  const CELL = 2.5;
  const cells = new Map<string, { x: number; z: number; n: number; cx: number; cz: number }>();
  for (let k = 0; k + 2 < positions.length; k += 3) {
    if (positions[k + 1]! < top - 1.5) continue;
    const x = positions[k]!;
    const z = positions[k + 2]!;
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const key = `${cx},${cz}`;
    const c = cells.get(key) ?? { x: 0, z: 0, n: 0, cx, cz };
    c.x += x;
    c.z += z;
    c.n += 1;
    cells.set(key, c);
  }
  // Join touching cells into clusters.
  const seen = new Set<string>();
  const clusters: { x: number; z: number; n: number; cells: number }[] = [];
  for (const [key, c] of cells) {
    if (seen.has(key)) continue;
    const cluster = { x: 0, z: 0, n: 0, cells: 0 };
    const stack = [c];
    seen.add(key);
    while (stack.length) {
      const d = stack.pop()!;
      cluster.x += d.x;
      cluster.z += d.z;
      cluster.n += d.n;
      cluster.cells += 1;
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const nk = `${d.cx + dx},${d.cz + dz}`;
          const n = cells.get(nk);
          if (n && !seen.has(nk)) {
            seen.add(nk);
            stack.push(n);
          }
        }
    }
    clusters.push(cluster);
  }
  const middle = (c: { x: number; z: number; n: number }): Chimney => ({
    x: c.x / c.n,
    y: top,
    z: c.z / c.n,
  });
  // A broad flat top is a roof, not chimneys: smoke from its middle. So is a top whose separate
  // points (a plain roof's corners) spread across most of the model.
  const span = (axis: 0 | 2): { all: number; top: number } => {
    let lo = Infinity;
    let hi = -Infinity;
    let tlo = Infinity;
    let thi = -Infinity;
    for (let k = 0; k + 2 < positions.length; k += 3) {
      const v = positions[k + axis]!;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
      if (positions[k + 1]! >= top - 1.5) {
        tlo = Math.min(tlo, v);
        thi = Math.max(thi, v);
      }
    }
    return { all: hi - lo, top: thi - tlo };
  };
  const sx = span(0);
  const sz = span(2);
  const spread = sx.top > 0.75 * sx.all && sz.top > 0.75 * sz.all && sx.all > 4 && sz.all > 4;
  const broad = clusters.length === 1 && clusters[0]!.cells > 6;
  if (broad || (spread && clusters.length >= 3) || clusters.length > maxTops * 2) {
    const all = clusters.reduce((a, c) => ({ x: a.x + c.x, z: a.z + c.z, n: a.n + c.n }), {
      x: 0,
      z: 0,
      n: 0,
    });
    return [middle(all)];
  }
  return clusters
    .sort((a, b) => b.n - a.n)
    .slice(0, maxTops)
    .map(middle);
}
