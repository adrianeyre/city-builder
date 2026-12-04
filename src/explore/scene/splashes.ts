/**
 * Splashes on water: droplets thrown up where a foot, an arm or a jumping fish breaks the
 * surface, falling back under gravity, and rings of ripples spreading out and fading. Instanced:
 * one draw for the droplets and one for the rings.
 */
import {
  AdditiveBlending,
  Color,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  RingGeometry,
  Vector3,
} from 'three';

const DROPS = 480;
const RINGS = 140;
const GRAVITY = 9.8;

interface Drop {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  floor: number;
  size: number;
  life: number;
}

interface Ripple {
  x: number;
  y: number;
  z: number;
  size: number;
  age: number;
  span: number;
}

export class Splashes {
  readonly root = new Group();
  private readonly drops: Drop[] = [];
  private readonly ripples: Ripple[] = [];
  private readonly dropMesh: InstancedMesh;
  private readonly ringMesh: InstancedMesh;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly c = new Color();
  private seed = 1;

  constructor() {
    this.root.name = 'splashes';
    this.dropMesh = new InstancedMesh(
      new IcosahedronGeometry(1, 1),
      new MeshStandardMaterial({
        color: 0xe8f6ff,
        roughness: 0.05,
        metalness: 0,
        transparent: true,
        opacity: 0.85,
      }),
      DROPS,
    );
    this.dropMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.dropMesh.frustumCulled = false;
    this.dropMesh.count = 0;
    this.dropMesh.name = 'splash-drops';
    const ring = new RingGeometry(0.86, 1, 40);
    ring.rotateX(-Math.PI / 2);
    this.ringMesh = new InstancedMesh(
      ring,
      new MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
      RINGS,
    );
    this.ringMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.ringMesh.frustumCulled = false;
    this.ringMesh.count = 0;
    this.ringMesh.renderOrder = 3;
    this.ringMesh.name = 'splash-rings';
    // Set a colour on every ring up front so the instance colours exist.
    for (let k = 0; k < RINGS; k++) this.ringMesh.setColorAt(k, this.c.setRGB(0, 0, 0));
    this.root.add(this.dropMesh, this.ringMesh);
  }

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }

  /** Throws up `count` droplets at (x, y, z), the water's surface at `y`, about `force` m/s. */
  splash(x: number, y: number, z: number, count = 10, force = 1.6, spread = 0.18): void {
    for (let k = 0; k < count; k++) {
      if (this.drops.length >= DROPS) this.drops.shift();
      const a = this.rand() * Math.PI * 2;
      const out = (0.25 + this.rand()) * force * 0.45;
      this.drops.push({
        x: x + Math.sin(a) * spread * this.rand(),
        y: y + 0.02,
        z: z + Math.cos(a) * spread * this.rand(),
        vx: Math.sin(a) * out,
        vy: force * (0.6 + this.rand() * 0.7),
        vz: Math.cos(a) * out,
        floor: y,
        size: 0.022 + this.rand() * 0.03,
        life: 2,
      });
    }
  }

  /** A ring of ripples spreading from (x, y, z) to `size` metres across over `span` seconds. */
  ripple(x: number, y: number, z: number, size = 0.9, span = 1.4): void {
    if (this.ripples.length >= RINGS) this.ripples.shift();
    this.ripples.push({ x, y: y + 0.015, z, size, age: 0, span });
  }

  /** How many droplets and rings there are now. */
  get live(): { drops: number; rings: number } {
    return { drops: this.drops.length, rings: this.ripples.length };
  }

  update(dt: number): void {
    let n = 0;
    for (let k = this.drops.length - 1; k >= 0; k--) {
      const d = this.drops[k]!;
      d.vy -= GRAVITY * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.life -= dt;
      if ((d.y < d.floor && d.vy < 0) || d.life <= 0) {
        this.drops.splice(k, 1);
        continue;
      }
    }
    for (const d of this.drops) {
      this.p.set(d.x, d.y, d.z);
      // Stretched along their fall.
      this.s.set(d.size, d.size * (1 + Math.min(1.5, Math.abs(d.vy) * 0.25)), d.size);
      this.m.compose(this.p, this.q.identity(), this.s);
      this.dropMesh.setMatrixAt(n++, this.m);
    }
    this.dropMesh.count = n;
    this.dropMesh.instanceMatrix.needsUpdate = true;
    n = 0;
    for (let k = this.ripples.length - 1; k >= 0; k--) {
      const r = this.ripples[k]!;
      r.age += dt;
      if (r.age >= r.span) this.ripples.splice(k, 1);
    }
    for (const r of this.ripples) {
      const t = r.age / r.span;
      const radius = 0.08 + (r.size / 2) * Math.sqrt(t);
      this.p.set(r.x, r.y, r.z);
      this.s.set(radius, 1, radius);
      this.m.compose(this.p, this.q.identity(), this.s);
      this.ringMesh.setMatrixAt(n, this.m);
      const fade = 0.55 * (1 - t) * (1 - t);
      this.ringMesh.setColorAt(n, this.c.setRGB(fade, fade, fade));
      n += 1;
    }
    this.ringMesh.count = n;
    this.ringMesh.instanceMatrix.needsUpdate = true;
    if (this.ringMesh.instanceColor) this.ringMesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    // An InstancedMesh's own dispose frees its instance matrix and colour buffers.
    this.dropMesh.dispose();
    this.ringMesh.dispose();
    this.dropMesh.geometry.dispose();
    (this.dropMesh.material as MeshStandardMaterial).dispose();
    this.ringMesh.geometry.dispose();
    (this.ringMesh.material as MeshBasicMaterial).dispose();
    this.root.removeFromParent();
  }
}
