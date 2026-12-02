/**
 * An emergency vehicle's blue lights, drawn over the blue lamps of its model: each lamp a bright
 * box with a soft blue halo round it, flashing in turn (see `beaconFlash`). Built when the lights
 * first go on, and hidden while they are off so the vehicle looks exactly as modelled.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  RGBAFormat,
  Sprite,
  SpriteMaterial,
  type Matrix4,
} from 'three';
import { beaconFlash, type BeaconLamp } from '../beacons';

/** The lamp's colour lit and dark, and its halo's colour. */
const LIT = new Color(0.32, 0.6, 1);
const DARK = new Color(0.07, 0.17, 0.55);
const HALO = new Color(0.3, 0.55, 1);
/** The halo's width in metres at full brightness, for a lamp `size` metres across. */
function haloSize(size: number): number {
  return Math.min(2.4, 0.9 + size * 3.6);
}
/** Pixels across the halo texture. */
const HALO_PIXELS = 32;

/** A soft round glow, white with its shape in alpha, tinted by the sprite. */
function haloTexture(): DataTexture {
  const n = HALO_PIXELS;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const r = Math.hypot((x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5) * 2;
      const a = Math.max(0, 1 - r) ** 2.2;
      const k = (y * n + x) * 4;
      data[k] = data[k + 1] = data[k + 2] = 255;
      data[k + 3] = Math.round(a * 255);
    }
  const texture = new DataTexture(data, n, n, RGBAFormat);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

interface Lamp {
  readonly bank: 0 | 1;
  readonly size: number;
  readonly material: MeshBasicMaterial;
  readonly halo: Sprite;
}

export class LightBar {
  /** In the model's own frame (the rig's model placement). */
  readonly root = new Group();
  private readonly geometry = new BoxGeometry(1, 1, 1);
  private readonly texture = haloTexture();
  private readonly lamps: Lamp[] = [];
  private readonly materials: (MeshBasicMaterial | SpriteMaterial)[] = [];

  constructor(lamps: readonly BeaconLamp[], place: Matrix4) {
    this.root.matrixAutoUpdate = false;
    this.root.matrix.copy(place);
    this.root.name = 'light-bar';
    for (const lamp of lamps) {
      const [x0, y0, z0] = lamp.min;
      const [x1, y1, z1] = lamp.max;
      const material = new MeshBasicMaterial({ color: DARK.clone(), toneMapped: false });
      const box = new Mesh(this.geometry, material);
      box.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      // A little proud of the modelled lamp, so it covers it.
      box.scale.set(x1 - x0 + 0.016, y1 - y0 + 0.016, z1 - z0 + 0.016);
      const glow = new SpriteMaterial({
        map: this.texture,
        color: HALO,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      });
      const halo = new Sprite(glow);
      halo.position.copy(box.position);
      halo.position.y += 0.04;
      halo.renderOrder = 2;
      this.root.add(box, halo);
      this.lamps.push({
        bank: lamp.bank,
        size: haloSize(Math.max(x1 - x0, z1 - z0)),
        material,
        halo,
      });
      this.materials.push(material, glow);
    }
    this.root.visible = false;
  }

  /** Whether the lights are showing. */
  get on(): boolean {
    return this.root.visible;
  }

  /** Shows the lights flashing `t` seconds after they went on, or hides them. */
  update(on: boolean, t: number, reduced: boolean): void {
    this.root.visible = on;
    if (!on) return;
    const banks = beaconFlash(t, reduced);
    for (const lamp of this.lamps) {
      const b = banks[lamp.bank];
      lamp.material.color.copy(DARK).lerp(LIT, b);
      const size = lamp.size * (0.35 + 0.65 * b);
      lamp.halo.scale.set(size, size, 1);
      (lamp.halo.material as SpriteMaterial).opacity = b;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometry.dispose();
    this.texture.dispose();
    for (const m of this.materials) m.dispose();
  }
}
