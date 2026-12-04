/**
 * Draws the creatures (`wildlife.ts`) near the Explorer with the animal kit (`scene/fauna`):
 * each built as it comes within range and freed as it goes out of it, placed and animated every
 * frame. A jumping fish splashes out of the water and back in. A horse or pony the Explorer
 * rides is saddled and bridled while they ride it.
 */
import { Group } from 'three';
import { createAnimal, riddenVariant, type Animal, type Species } from './fauna';
import type { Splashes } from './splashes';
import { jumpPitch, type Creature } from '../wildlife';

/** Creatures are drawn within this distance (metres); butterflies and fish closer. */
const RADIUS = 110;
const SMALL_RADIUS = 45;
/** Built each frame at most. */
const BUILDS_PER_FRAME = 4;

export class WildlifeLayer {
  readonly root = new Group();
  private readonly animals = new Map<number, Animal>();
  /** Whether each drawn animal was built saddled for riding. */
  private readonly tacked = new Map<number, boolean>();
  private readonly creatures: readonly Creature[];
  private readonly splashes: Splashes | null;
  private readonly jumping = new Set<number>();
  /**
   * The species built ahead of need, one a frame, each kept so its shared geometry stays built:
   * the first of a kind takes tens of milliseconds to sculpt.
   */
  private readonly warm: Animal[] = [];
  private readonly toWarm: { species: Species; seed: number; variant: string | undefined }[];

  constructor(creatures: readonly Creature[], splashes: Splashes | null) {
    this.creatures = creatures;
    this.splashes = splashes;
    this.root.name = 'wildlife';
    const seen = new Set<string>();
    this.toWarm = [];
    for (const c of creatures) {
      const key = `${c.species}:${c.variant ?? c.seed % 4}`;
      if (seen.has(key)) continue;
      seen.add(key);
      this.toWarm.push({ species: c.species as Species, seed: c.seed, variant: c.variant });
    }
  }

  /** A creature's animal, while it is drawn. */
  animalOf(id: number): Animal | undefined {
    return this.animals.get(id);
  }

  /** How many are drawn now. */
  get drawn(): number {
    return this.animals.size;
  }

  update(dt: number, time: number, focus: { x: number; z: number }, cap: number): void {
    let built = 0;
    const next = this.toWarm.shift();
    if (next) {
      const a = createAnimal(next.species, next.seed, next.variant);
      a.root.visible = false;
      this.warm.push(a);
      built += 1;
    }
    const want = new Set<number>();
    const near = this.creatures
      .map((c) => ({ c, d: Math.hypot(c.x - focus.x, c.z - focus.z) }))
      .filter(({ c, d }) => d < (small(c) ? SMALL_RADIUS : RADIUS))
      .sort((a, b) => a.d - b.d)
      .slice(0, cap);
    for (const { c } of near) want.add(c.id);
    for (const [id, a] of this.animals)
      if (!want.has(id)) {
        a.dispose();
        a.root.removeFromParent();
        this.animals.delete(id);
        this.tacked.delete(id);
      }
    for (const { c } of near) {
      let a = this.animals.get(c.id);
      // Saddled while ridden: rebuilt as it is mounted, and back to its own coat when left.
      const ridden = c.mounted;
      if (a && this.tacked.get(c.id) !== ridden) {
        a.dispose();
        this.animals.delete(c.id);
        a = undefined;
      }
      if (!a) {
        // The one ridden is built at once, so it is never missing from under the Explorer.
        if (built >= BUILDS_PER_FRAME && !ridden) continue;
        const species = c.species as Species;
        a = createAnimal(
          species,
          c.seed,
          ridden ? riddenVariant(species, c.variant, c.seed) : c.variant,
        );
        this.tacked.set(c.id, ridden);
        // As big as the art draws them, so they show from the path.
        const grow = GROW[c.species];
        if (grow) a.root.scale.setScalar(grow);
        built += 1;
        this.animals.set(c.id, a);
        this.root.add(a.root);
      }
      a.root.position.set(c.x, c.y, c.z);
      a.root.rotation.set(c.jump ? -jumpPitch(c.jump.t) : 0, c.yaw, 0, 'YXZ');
      // A fish in a duck pond is out of sight until it jumps.
      a.root.visible = c.species !== 'fish' || c.jump !== null;
      a.update(dt, c.motion, c.speed, time);
      this.splashFor(c);
    }
  }

  /** Splashes as a fish leaves the water and as it falls back in. */
  private splashFor(c: Creature): void {
    if (!this.splashes || !c.water || c.species !== 'fish') return;
    const was = this.jumping.has(c.id);
    if (c.jump && !was) {
      this.jumping.add(c.id);
      this.splashes.splash(c.jump.from.x, c.water.y, c.jump.from.z, 14, 2.2, 0.12);
      this.splashes.ripple(c.jump.from.x, c.water.y, c.jump.from.z, 1.6, 1.8);
    } else if (!c.jump && was) {
      this.jumping.delete(c.id);
      this.splashes.splash(c.x, c.water.y, c.z, 18, 2.4, 0.15);
      this.splashes.ripple(c.x, c.water.y, c.z, 2, 2.2);
    }
    if (c.motion === 'swim' && c.species !== 'fish' && Math.random() < 0.01)
      this.splashes.ripple(c.x, c.water.y, c.z, 0.8, 1.6);
  }

  dispose(): void {
    for (const a of this.warm) a.dispose();
    for (const a of this.animals.values()) a.dispose();
    this.animals.clear();
    this.tacked.clear();
    this.root.removeFromParent();
  }
}

/** Creatures drawn larger than life, as the art's own are. */
const GROW: Partial<Record<Creature['species'], number>> = { butterfly: 3.2, fish: 1.5, koi: 1.2 };

/** Small creatures are only worth drawing close by. */
function small(c: Creature): boolean {
  return (
    c.species === 'butterfly' || c.species === 'fish' || c.species === 'koi' || c.species === 'hen'
  );
}
