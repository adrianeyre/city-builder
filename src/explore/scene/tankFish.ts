/**
 * Fish in the aquarium's tanks (`interior.ts`): tropical fish from the animal kit (`scene/fauna`)
 * swimming round each tank in loops of their own, turning, rising and dipping, a shoal or two
 * keeping together.
 */
import { Group, type Matrix4 } from 'three';
import { createAnimal, type Animal } from './fauna';

/** Scrambles a number's bits (so neighbouring fish differ in every way). */
function mix(n: number): number {
  let h = n | 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A tank's water: its middle and size in its item's frame, and the frame in the room. */
export interface TankWater {
  readonly frame: Matrix4;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly d: number;
}

interface Swimmer {
  readonly animal: Animal;
  readonly rx: number;
  readonly rz: number;
  readonly y: number;
  readonly bob: number;
  readonly speed: number;
  readonly phase: number;
  readonly dir: 1 | -1;
}

/** The fish swimming in a room's tanks. */
export class TankFish {
  readonly root = new Group();
  private readonly fish: Swimmer[] = [];
  private last = -1;

  constructor(tanks: readonly TankWater[], seed: number) {
    this.root.name = 'tank-fish';
    tanks.forEach((t, k) => {
      const tank = new Group();
      tank.matrixAutoUpdate = false;
      tank.matrix.copy(t.frame);
      this.root.add(tank);
      const count = Math.max(4, Math.min(9, Math.round(t.w * t.d * 3)));
      // One kind as a shoal in each tank, a few others besides.
      const kinds = ['clownfish', 'bluetang', 'yellowtang', 'angelfish'];
      const shoal = kinds[(seed + k) % kinds.length]!;
      for (let j = 0; j < count; j++) {
        const s = mix(seed * 7919 + k * 131 + j * 31);
        const r = ((s % 1000) / 1000) * 0.5 + 0.5;
        const animal = createAnimal('tropical', s, j < count / 2 ? shoal : kinds[s % kinds.length]);
        animal.root.scale.setScalar(2.4 + ((s >> 6) % 10) * 0.08);
        tank.add(animal.root);
        this.fish.push({
          animal,
          rx: (t.w / 2 - 0.2) * r,
          rz: Math.max(0.05, (t.d / 2 - 0.15) * (0.4 + (0.6 * ((s >> 4) % 100)) / 100)),
          y: t.y + (((s >> 8) % 100) / 100 - 0.5) * (t.h * 0.6),
          bob: 0.04 + ((s >> 12) % 10) * 0.008,
          speed: 0.18 + ((s >> 3) % 10) * 0.025,
          phase: j < count / 2 ? (j / count) * 1.2 : ((s >> 5) % 628) / 100,
          dir: j < count / 2 || s % 2 === 0 ? 1 : -1,
        });
      }
    });
  }

  /** How many fish there are. */
  get count(): number {
    return this.fish.length;
  }

  update(time: number, reduced: boolean): void {
    const dt = this.last < 0 ? 0 : Math.min(0.1, time - this.last);
    this.last = time;
    const t = reduced ? 0 : time;
    for (const f of this.fish) {
      const r = Math.max(f.rx, f.rz);
      const a = f.phase + (f.dir * t * f.speed) / Math.max(0.2, r);
      const x = Math.cos(a) * f.rx;
      const z = Math.sin(a) * f.rz;
      // Along the loop: the tangent of the ellipse.
      const tx = -Math.sin(a) * f.rx * f.dir;
      const tz = Math.cos(a) * f.rz * f.dir;
      f.animal.root.position.set(x, f.y + Math.sin(t * 0.9 + f.phase * 3) * f.bob, z);
      f.animal.root.rotation.set(0, Math.atan2(tx, tz), 0);
      f.animal.update(dt, 'swim', reduced ? 0 : f.speed, t);
    }
  }

  dispose(): void {
    for (const f of this.fish) f.animal.dispose();
    this.fish.length = 0;
    this.root.removeFromParent();
  }
}
