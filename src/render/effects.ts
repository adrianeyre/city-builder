/**
 * Real-time effects (PRD §6.6 layer 4, decision 25): smoke from industry and power plants, flames
 * and smoke on burning tiles, and glints on water and floods. They are PixiJS particles from the
 * atlas, not pre-rendered frame sequences. Particles are pooled, capped, culled to the view, and
 * switched off under reduced motion. Effects are decoration: they read the mirror and never change
 * the city.
 */
import { Particle, ParticleContainer, type Spritesheet, type Texture } from 'pixi.js';
import { powerPlantTypeOf } from '../sim/placeables';
import { BuildingKind, Terrain } from '../sim/world';
import type { TileMirror } from '../worker/mirror';
import { EFFECT_FRAMES } from './frames';
import { ViewTransform } from './orientation';
import { project, type ScreenRect } from './projection';

/** Most particles alive at once, so effects never cost more than a fixed budget. */
export const MAX_PARTICLES = 600;
/** Most emitters considered per frame (the visible ones nearest the start of the list). */
export const MAX_EMITTERS = 120;
/** How often emitters are rebuilt while the map keeps changing. */
const REBUILD_MS = 500;

export type EmitterKind = 'smoke' | 'fire';

export interface Emitter {
  readonly kind: EmitterKind;
  /** World-screen position the particles start from. */
  readonly sx: number;
  readonly sy: number;
}

interface Live {
  readonly particle: Particle;
  vx: number;
  vy: number;
  /** Seconds left, and the life it started with. */
  life: number;
  readonly total: number;
  readonly kind: 'smoke' | 'flame' | 'glint';
  readonly scale: number;
}

/**
 * Every emitter on the map: a chimney on each industrial Building and power plant, and a fire on
 * each burning tile, placed where `view` draws them. Pure, so it is unit-tested.
 */
export function findEmitters(
  tiles: TileMirror['tiles'],
  view: ViewTransform = new ViewTransform(0, tiles.width, tiles.height),
): Emitter[] {
  const out: Emitter[] = [];
  const { width } = tiles;
  const at = (x: number, y: number, z: number) => {
    const p = view.point(x, y);
    return project(p.x, p.y, z);
  };
  for (let i = 0; i < tiles.building.length; i++) {
    const x = i % width;
    const y = (i - x) / width;
    const z = tiles.elevation[i]!;
    if (tiles.fire[i]! > 0) {
      const c = at(x + 0.5, y + 0.5, z);
      out.push({ kind: 'fire', sx: c.sx, sy: c.sy - 12 });
      continue;
    }
    if (tiles.lot[i] !== i + 1) continue;
    const kind = tiles.building[i];
    if (kind !== BuildingKind.Industrial && !powerPlantTypeOf(kind!)?.smoke) continue;
    if (tiles.powered[i] === 0 && kind === BuildingKind.Industrial) continue;
    if (tiles.outage[i] === 1) continue;
    const w = tiles.lotSize[i]!;
    const h = tiles.lotDepth[i]!;
    const c = at(x + w / 2, y + h / 2, z);
    out.push({ kind: 'smoke', sx: c.sx, sy: c.sy - 40 - 22 * Math.max(w, h) });
  }
  return out;
}

/** Water and flooded tiles (indices), for glints. */
export function findWater(tiles: TileMirror['tiles']): number[] {
  const out: number[] = [];
  for (let i = 0; i < tiles.terrain.length; i++)
    if (tiles.terrain[i] === Terrain.Water || tiles.flood[i] === 1) out.push(i);
  return out;
}

export class EffectsLayer {
  readonly container: ParticleContainer;
  private readonly mirror: TileMirror;
  private readonly view: ViewTransform;
  private readonly textures: Record<'smoke' | 'flame' | 'glint', Texture>;
  private readonly live: Live[] = [];
  private readonly pool: Particle[] = [];
  private emitters: Emitter[] = [];
  private water: number[] = [];
  private builtVersion = -1;
  private lastBuild = -Infinity;
  private lastMs = 0;

  constructor(sheet: Spritesheet, mirror: TileMirror, view: ViewTransform) {
    this.mirror = mirror;
    this.view = view;
    this.textures = {
      smoke: sheet.textures[EFFECT_FRAMES.smoke]!,
      flame: sheet.textures[EFFECT_FRAMES.flame]!,
      glint: sheet.textures[EFFECT_FRAMES.glint]!,
    };
    this.container = new ParticleContainer({
      dynamicProperties: { position: true, vertex: true, color: true, rotation: false, uvs: false },
    });
    this.container.label = 'effects';
  }

  /** Particles alive now (for tests and the debug hooks). */
  get count(): number {
    return this.live.length;
  }

  private spawn(
    kind: Live['kind'],
    sx: number,
    sy: number,
    vx: number,
    vy: number,
    life: number,
    scale: number,
  ): void {
    if (this.live.length >= MAX_PARTICLES) return;
    const particle =
      this.pool.pop() ?? new Particle({ texture: this.textures[kind], anchorX: 0.5, anchorY: 0.5 });
    particle.texture = this.textures[kind];
    particle.x = sx;
    particle.y = sy;
    particle.alpha = 0;
    particle.scaleX = scale;
    particle.scaleY = scale;
    this.container.addParticle(particle);
    this.live.push({ particle, vx, vy, life, total: life, kind, scale });
  }

  private clear(): void {
    for (const p of this.live) {
      this.container.removeParticle(p.particle);
      this.pool.push(p.particle);
    }
    this.live.length = 0;
  }

  /** Advances the effects to `nowMs`, spawning only inside the view. */
  update(nowMs: number, view: ScreenRect, reducedMotion: boolean): void {
    const dt = Math.min(0.1, Math.max(0, (nowMs - this.lastMs) / 1000));
    this.lastMs = nowMs;
    if (reducedMotion) {
      if (this.live.length > 0) this.clear();
      this.container.visible = false;
      return;
    }
    this.container.visible = true;
    if (this.mirror.version !== this.builtVersion && nowMs - this.lastBuild >= REBUILD_MS) {
      this.builtVersion = this.mirror.version;
      this.lastBuild = nowMs;
      this.emitters = findEmitters(this.mirror.tiles, this.view);
      this.water = findWater(this.mirror.tiles);
    }
    const inView = (sx: number, sy: number): boolean =>
      sx >= view.x - 64 &&
      sx <= view.x + view.width + 64 &&
      sy >= view.y - 128 &&
      sy <= view.y + view.height + 64;

    // Emit: each visible emitter has a chance per frame to puff, scaled by the frame time.
    let considered = 0;
    for (const e of this.emitters) {
      if (!inView(e.sx, e.sy)) continue;
      if (++considered > MAX_EMITTERS) break;
      if (e.kind === 'smoke') {
        if (Math.random() < dt * 2.5)
          this.spawn('smoke', e.sx, e.sy, 6 + Math.random() * 6, -18 - Math.random() * 8, 3, 0.6);
      } else {
        if (Math.random() < dt * 10)
          this.spawn(
            'flame',
            e.sx + (Math.random() - 0.5) * 40,
            e.sy + (Math.random() - 0.5) * 16,
            (Math.random() - 0.5) * 6,
            -30 - Math.random() * 20,
            0.7,
            0.9,
          );
        if (Math.random() < dt * 4)
          this.spawn('smoke', e.sx, e.sy - 20, 8 + Math.random() * 8, -26, 3.5, 0.9);
      }
    }
    // Glints: a few at random on visible water.
    const { width } = this.mirror;
    for (let k = 0; k < 3 && this.water.length > 0; k++) {
      if (Math.random() > dt * 12) continue;
      const i = this.water[Math.floor(Math.random() * this.water.length)]!;
      const x = i % width;
      const y = (i - x) / width;
      const p = this.view.point(x + Math.random(), y + Math.random());
      const c = project(p.x, p.y, this.mirror.elevationAt(x, y));
      if (inView(c.sx, c.sy)) this.spawn('glint', c.sx, c.sy, 0, 0, 0.9, 1);
    }

    // Move, fade and recycle.
    for (let k = this.live.length - 1; k >= 0; k--) {
      const p = this.live[k]!;
      p.life -= dt;
      if (p.life <= 0) {
        this.container.removeParticle(p.particle);
        this.pool.push(p.particle);
        this.live[k] = this.live[this.live.length - 1]!;
        this.live.pop();
        continue;
      }
      const age = 1 - p.life / p.total;
      p.particle.x += p.vx * dt;
      p.particle.y += p.vy * dt;
      if (p.kind === 'smoke') {
        const s = p.scale * (1 + age * 1.6);
        p.particle.scaleX = s;
        p.particle.scaleY = s;
        p.particle.alpha = Math.min(1, age * 6) * (1 - age) * 0.7;
      } else if (p.kind === 'flame') {
        p.particle.alpha = 1 - age;
        const s = p.scale * (1 - age * 0.6);
        p.particle.scaleX = s;
        p.particle.scaleY = s;
      } else {
        // A glint twinkles: in and out.
        p.particle.alpha = Math.sin(age * Math.PI);
      }
    }
  }

  destroy(): void {
    this.clear();
    this.container.destroy({ children: true });
  }
}
