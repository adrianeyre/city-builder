/**
 * Draws the swimmers (`swimming.ts`) near the Explorer as Pedestrian bodies lying in the water,
 * swimming the crawl, treading water or floating in rubber rings, and the rings themselves.
 * Also hangs a ring round the Explorer when they get into one.
 */
import {
  Euler,
  Group,
  Mesh,
  MeshStandardMaterial,
  TorusGeometry,
  Vector3,
  type MeshStandardMaterial as Material,
} from 'three';
import { resolveLook } from '../look';
import type { ExplorerManifest } from '../manifest';
import { pedestrianLook, seeded } from '../pedestrianLook';
import { RING, swimBody, type SwimStyle, type Swimmer } from '../swimming';
import { loadLook } from './figure';
import type { ModelLibrary } from './models';
import { PedestrianBody } from './pedestrians';

/** Swimmers are drawn within this distance of the Explorer (metres). */
const RADIUS = 70;
const BUILDS_PER_FRAME = 2;

/** The rings' colours: pink, teal, yellow and orange, as the art's own. */
export const RING_COLOURS = [0xf06fa0, 0x2fb5a8, 0xf4c430, 0xf08a2c] as const;

/** A rubber ring's mesh, lying flat with its middle at the origin. */
export function ringMesh(colour: number): Mesh {
  const g = new TorusGeometry(RING.radius, RING.tube, 12, 28);
  g.rotateX(Math.PI / 2);
  const m = new Mesh(g, new MeshStandardMaterial({ color: colour, roughness: 0.35 }));
  m.castShadow = true;
  m.name = 'rubber-ring';
  return m;
}

/** Puts a body's root where a style places it, its middle at (x, z), the water's surface at `y`. */
export function placeSwimmer(
  root: Group,
  style: SwimStyle,
  phase: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
  scale: number,
  time: number,
): ReturnType<typeof swimBody> {
  const body = swimBody(style, phase);
  const bob = 0.03 * Math.sin(time * 2.1 + x);
  root.rotation.set(body.pitch, yaw, 0, 'YXZ');
  // The root is at the feet: pitched forward it lies behind the body's middle.
  const back = new Vector3(0, 1.05 * scale, 0).applyEuler(new Euler(body.pitch, yaw, 0, 'YXZ'));
  const ahead = body.back > 0 ? back.setY(0) : new Vector3();
  root.position.set(x - ahead.x, y - body.depth * scale + bob, z - ahead.z);
  return body;
}

export class SwimmerCrowd {
  readonly root = new Group();
  private readonly bodies = new Map<number, PedestrianBody>();
  private readonly rings = new Map<number, Mesh>();
  private readonly loading = new Set<number>();
  private readonly ready: number[] = [];
  private disposed = false;

  private readonly swimmers: readonly Swimmer[];
  private readonly art: ExplorerManifest;
  private readonly library: ModelLibrary;
  private readonly materials: { solid: Material; clear: Material };

  constructor(
    swimmers: readonly Swimmer[],
    art: ExplorerManifest,
    library: ModelLibrary,
    materials: { solid: Material; clear: Material },
  ) {
    this.swimmers = swimmers;
    this.art = art;
    this.library = library;
    this.materials = materials;
    this.root.name = 'swimmers';
  }

  private lookOf(s: Swimmer) {
    const look = pedestrianLook(this.art, seeded(s.seed));
    return resolveLook({ ...look, held: null }, this.art);
  }

  /** Draws up to `cap` of the swimmers nearest `focus`. */
  update(time: number, focus: { x: number; z: number }, cap: number): void {
    const near = this.swimmers
      .map((s) => ({ s, d: Math.hypot(s.x - focus.x, s.z - focus.z) }))
      .filter((n) => n.d < RADIUS)
      .sort((a, b) => a.d - b.d)
      .slice(0, cap);
    const ids = new Set(near.map((n) => n.s.id));
    for (const [id, body] of this.bodies)
      if (!ids.has(id)) {
        body.dispose();
        this.bodies.delete(id);
      }
    let built = 0;
    while (this.ready.length > 0 && built < BUILDS_PER_FRAME) {
      const id = this.ready.shift()!;
      const s = this.swimmers[id];
      if (!s || !ids.has(id) || this.bodies.has(id)) continue;
      const body = PedestrianBody.create(
        this.art,
        this.lookOf(s),
        this.library,
        this.materials,
        (s.seed % 997) / 997,
      );
      built += 1;
      if (!body) continue;
      body.root.scale.setScalar(s.scale);
      this.root.add(body.root);
      this.bodies.set(id, body);
    }
    for (const { s } of near) {
      if (s.ring >= 0 && !this.rings.has(s.id)) {
        const ring = ringMesh(RING_COLOURS[s.ring % RING_COLOURS.length]!);
        this.rings.set(s.id, ring);
        this.root.add(ring);
      }
      const ring = this.rings.get(s.id);
      if (ring) {
        ring.position.set(s.x, s.water.y + 0.04 + 0.03 * Math.sin(time * 2.1 + s.x), s.z);
        ring.rotation.set(0.05 * Math.sin(time * 1.3 + s.z), 0, 0.05 * Math.cos(time * 1.1 + s.x));
      }
      const body = this.bodies.get(s.id);
      if (!body) {
        if (!this.loading.has(s.id)) {
          this.loading.add(s.id);
          void loadLook(this.art, this.lookOf(s), this.library).then(() => {
            this.loading.delete(s.id);
            if (!this.disposed) this.ready.push(s.id);
          });
        }
        continue;
      }
      const style: SwimStyle = s.style === 'crawl' && s.speed < 0.3 ? 'tread' : s.style;
      const b = placeSwimmer(body.root, style, s.phase, s.x, s.water.y, s.z, s.yaw, s.scale, time);
      body.pose(b.pose);
    }
  }

  /** Positions of the swimmers drawn now, and whether each is moving (for splashes). */
  *drawn(): Generator<Swimmer> {
    for (const id of this.bodies.keys()) yield this.swimmers[id]!;
  }

  dispose(): void {
    this.disposed = true;
    for (const b of this.bodies.values()) b.dispose();
    for (const r of this.rings.values()) {
      r.geometry.dispose();
      (r.material as MeshStandardMaterial).dispose();
    }
    this.root.removeFromParent();
  }
}
