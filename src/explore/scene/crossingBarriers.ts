/**
 * Level crossing barriers in Explore (see `crossings.ts`): a post on the kerb of each road
 * approach with a red and white arm that swings down across the left-hand half of the road, and
 * a pair of red lamps that flash in turn while the barriers are lowering or down. A handful of
 * small meshes for each crossing, sharing their geometry and materials.
 */
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import type { City3D } from '../city';
import { barriersOf, CROSSING, type Crossings } from '../crossings';

/** How far up the arm stands when raised (radians): nearly upright. */
const RAISED = Math.PI * 0.47;
/** Stripes along an arm. */
const STRIPES = 6;
/** Lamp flashes a second (each lamp lit half the time, in turn). */
const FLASH_RATE = 1.5;

interface Arm {
  readonly tile: number;
  readonly swing: Group;
  readonly lamps: [Mesh, Mesh];
}

export class CrossingBarriers {
  readonly root = new Group();
  private readonly arms: Arm[] = [];
  private readonly geometry = new BoxGeometry(1, 1, 1);
  private readonly post = new MeshStandardMaterial({ color: 0xd8d8d2, roughness: 0.6 });
  private readonly red = new MeshStandardMaterial({ color: 0xc41e1e, roughness: 0.5 });
  private readonly white = new MeshStandardMaterial({ color: 0xf4f4ef, roughness: 0.5 });
  private readonly backing = new MeshStandardMaterial({ color: 0x151515, roughness: 0.8 });
  private readonly lit = new MeshBasicMaterial({ color: 0xff2a10, toneMapped: false });
  private readonly dark = new MeshBasicMaterial({ color: 0x2a0505 });

  constructor(crossings: Crossings, city: City3D) {
    this.root.name = 'crossing-barriers';
    for (const c of crossings.list)
      for (const b of barriersOf(c)) {
        const y = city.groundHeight(b.x, b.z);
        const base = new Group();
        base.position.set(b.x, y, b.z);
        // Local +x along the arm when down.
        base.rotation.y = Math.atan2(-b.az, b.ax);
        this.root.add(base);
        const post = this.box(0.22, CROSSING.pivot + 0.6, 0.22, this.post);
        post.position.set(-0.15, (CROSSING.pivot + 0.6) / 2, 0);
        base.add(post);
        // The lamps face along the road (local z), towards the traffic, above the post.
        const board = this.box(0.7, 0.32, 0.08, this.backing);
        board.position.set(-0.15, CROSSING.pivot + 0.75, 0);
        base.add(board);
        const lamps: Mesh[] = [];
        for (const side of [-1, 1]) {
          const lamp = this.box(0.16, 0.16, 0.14, this.dark);
          lamp.position.set(-0.15 + side * 0.2, CROSSING.pivot + 0.75, 0);
          base.add(lamp);
          lamps.push(lamp);
        }
        const swing = new Group();
        swing.position.set(0, CROSSING.pivot, 0);
        base.add(swing);
        const step = CROSSING.arm / STRIPES;
        for (let k = 0; k < STRIPES; k++) {
          const stripe = this.box(step, 0.1, 0.08, k % 2 === 0 ? this.red : this.white);
          stripe.position.set((k + 0.5) * step, 0, 0);
          swing.add(stripe);
        }
        swing.rotation.z = RAISED;
        this.arms.push({ tile: c.tile, swing, lamps: [lamps[0]!, lamps[1]!] });
      }
  }

  private box(w: number, h: number, d: number, material: MeshStandardMaterial | MeshBasicMaterial) {
    const m = new Mesh(this.geometry, material);
    m.scale.set(w, h, d);
    m.castShadow = true;
    return m;
  }

  /** Swings each arm to its crossing's state and flashes the lamps, `seconds` into the visit. */
  update(crossings: Crossings, seconds: number, reduced: boolean): void {
    const phase = Math.floor(seconds * FLASH_RATE * 2) % 2;
    for (const a of this.arms) {
      const c = crossings.get(a.tile);
      if (!c) continue;
      // Ease in and out of the swing.
      const t = c.down * c.down * (3 - 2 * c.down);
      a.swing.rotation.z = RAISED * (1 - t);
      const warning = c.wanted || c.down > 0;
      // Under reduced motion both lamps stay lit instead of flashing.
      a.lamps[0].material = warning && (reduced || phase === 0) ? this.lit : this.dark;
      a.lamps[1].material = warning && (reduced || phase === 1) ? this.lit : this.dark;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    for (const m of [this.post, this.red, this.white, this.backing, this.lit, this.dark])
      m.dispose();
    this.root.removeFromParent();
  }
}
