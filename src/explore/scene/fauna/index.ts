/**
 * Explore's animals: procedurally sculpted, skinned and animated in code, for the zoo, the farms,
 * the stables and racecourse, the ponds and the flower beds. `createAnimal` gives one animal; the
 * caller places it (the root's origin is on the ground under the body's centre, facing +z, in
 * metres) and calls `update` every frame with how it is moving, and the animal animates itself to
 * match: legs step without sliding, heads look round, tails swish, ducks paddle and dabble, fish
 * swim and leap, butterflies flutter.
 *
 * Animals of the same species and variant share their geometry, materials and textures (counted,
 * and freed when the last one is disposed). Every variation is seeded: the same seed always gives
 * the same animal.
 *
 * Origins by motion: on land the feet are on y = 0. Swimming ducks, seals and penguins float with
 * the water surface at y = 0 (the animal sinks to its waterline as it changes to 'swim'). Fish are
 * centred on their origin (place it at depth); a butterfly is centred on its body (place it in the
 * air). A fish's 'jump' is a pose: the caller moves it along the arc.
 */
import { Box3, Group, Vector3 } from 'three';
import type { Built } from './build';
import { buildBird } from './birds';
import { buildMonkey } from './monkey';
import { buildSeal } from './seal';
import { buildHorse, type HorseCoat, type HorseTack } from './equids';
import { buildDog, type DogBreed } from './dog';
import { buildCow, buildGoat, buildPig, buildSheep } from './farm';
import { buildFish, type FishKind } from './fish';
import { buildButterfly } from './insects';
import type { ButterflyKind } from './textures';
import { buildElephant, buildGiraffe } from './zoo';
import { approach, clamp, type Animator, type Motion } from './motion';
import { acquire, disposeBlueprint, instantiate, release } from './rig';
import { hashString, makeRng, pick } from './rng';

export type { Motion } from './motion';

export type Species =
  | 'giraffe'
  | 'elephant'
  | 'monkey'
  | 'penguin'
  | 'seal'
  | 'horse'
  | 'pony'
  | 'cow'
  | 'sheep'
  | 'pig'
  | 'goat'
  | 'dog'
  | 'duck'
  | 'hen'
  | 'koi'
  | 'fish'
  | 'tropical'
  | 'butterfly';

export interface Animal {
  /** Origin at ground under the body centre (feet on y = 0); faces +z; metres. */
  readonly root: Group;
  readonly species: Species;
  readonly variant: string;
  /**
   * Nose-to-tail length (along z) and overall height in metres, measured from this animal's
   * variant at rest and its own size, for collision and spacing.
   */
  readonly length: number;
  readonly height: number;
  /** Advances the animation by dt seconds at `speed` m/s in `motion`; `time` is a clock for idles. */
  update(dt: number, motion: Motion, speed: number, time: number): void;
  dispose(): void;
}

export interface SpeciesInfo {
  /** Typical nose-to-tail length and overall height (metres) before the ±8% per-animal size. */
  readonly length: number;
  readonly height: number;
  /** Comfortable walking and running speeds (m/s). */
  readonly walk: number;
  readonly run: number;
  readonly motions: readonly Motion[];
}

export const SPECIES_INFO: Record<Species, SpeciesInfo> = {
  giraffe: {
    length: 3.2,
    height: 5.2,
    walk: 1.4,
    run: 9,
    motions: ['idle', 'walk', 'run', 'graze'],
  },
  elephant: {
    length: 4.5,
    height: 3.5,
    walk: 1.3,
    run: 4,
    motions: ['idle', 'walk', 'run', 'graze'],
  },
  monkey: { length: 0.75, height: 0.9, walk: 1, run: 3.5, motions: ['idle', 'walk', 'run'] },
  penguin: {
    length: 0.38,
    height: 0.72,
    walk: 0.5,
    run: 0.9,
    motions: ['idle', 'walk', 'run', 'swim'],
  },
  seal: { length: 1.7, height: 0.42, walk: 0.6, run: 1.2, motions: ['idle', 'walk', 'swim'] },
  horse: {
    length: 2.5,
    height: 2.2,
    walk: 1.6,
    run: 11,
    motions: ['idle', 'walk', 'run', 'graze'],
  },
  pony: {
    length: 1.85,
    height: 1.45,
    walk: 1.2,
    run: 6,
    motions: ['idle', 'walk', 'run', 'graze'],
  },
  cow: { length: 2.6, height: 1.6, walk: 1.1, run: 4, motions: ['idle', 'walk', 'run', 'graze'] },
  sheep: {
    length: 1.3,
    height: 0.95,
    walk: 0.9,
    run: 4,
    motions: ['idle', 'walk', 'run', 'graze'],
  },
  pig: { length: 1.45, height: 0.85, walk: 0.8, run: 3, motions: ['idle', 'walk', 'run', 'graze'] },
  goat: { length: 1.25, height: 1.1, walk: 1, run: 4.5, motions: ['idle', 'walk', 'run', 'graze'] },
  dog: { length: 1.15, height: 0.78, walk: 1.3, run: 6, motions: ['idle', 'walk', 'run'] },
  duck: {
    length: 0.58,
    height: 0.42,
    walk: 0.5,
    run: 1,
    motions: ['idle', 'walk', 'run', 'swim', 'fly'],
  },
  hen: { length: 0.38, height: 0.42, walk: 0.5, run: 2, motions: ['idle', 'walk', 'run', 'graze'] },
  koi: { length: 0.5, height: 0.17, walk: 0.3, run: 1.2, motions: ['idle', 'swim', 'jump'] },
  fish: { length: 0.35, height: 0.13, walk: 0.3, run: 1.2, motions: ['idle', 'swim', 'jump'] },
  tropical: { length: 0.18, height: 0.13, walk: 0.15, run: 0.6, motions: ['idle', 'swim', 'jump'] },
  butterfly: { length: 0.06, height: 0.05, walk: 0.8, run: 2, motions: ['idle', 'fly'] },
};

/** The named variants of each species (an animal with no variant picks one by its seed). */
export const VARIANTS: Record<Species, readonly string[]> = {
  giraffe: ['reticulated'],
  elephant: ['african'],
  monkey: ['chimp'],
  penguin: ['gentoo', 'king'],
  seal: ['harbour', 'grey'],
  horse: [
    'bay',
    'black',
    'grey',
    'chestnut',
    'bay-saddled',
    'black-saddled',
    'grey-saddled',
    'chestnut-saddled',
    'police',
  ],
  pony: ['bay', 'black', 'grey', 'chestnut'],
  cow: ['holstein', 'hereford'],
  sheep: ['white', 'blackface'],
  pig: ['pink', 'spotted'],
  goat: ['white', 'brown'],
  dog: ['labrador-golden', 'labrador-black', 'dalmatian', 'collie'],
  duck: ['drake', 'hen'],
  hen: ['brown', 'white'],
  koi: ['kohaku', 'sanke', 'showa', 'ogon'],
  fish: ['roach', 'carp'],
  tropical: ['clownfish', 'bluetang', 'yellowtang', 'angelfish'],
  butterfly: ['redadmiral', 'peacock', 'morpho', 'brimstone', 'cabbagewhite'],
};

/** Where the water surface sits (model space y) when the animal floats, for 'swim'. */
const WATERLINE: Partial<Record<Species, number>> = { duck: 0.15, penguin: 0.4, seal: 0.3 };

const COATS: readonly HorseCoat[] = ['bay', 'black', 'grey', 'chestnut'];

function resolveVariant(species: Species, variant: string | undefined, seed: number): string {
  const list = VARIANTS[species];
  const rng = makeRng(seed ^ 0x2f6b);
  if (!variant) return pick(rng, list);
  // A pony saddled to ride: 'bay-tacked'.
  if (species === 'pony') {
    const [coat, tack] = variant.split('-');
    if (tack === 'tacked' && COATS.includes(coat as HorseCoat)) return variant;
  }
  if (species === 'horse') {
    // Coat and tack in any order: 'bay', 'saddled', 'grey-saddled', 'police', 'black police',
    // 'bay-tacked' (saddled to ride out).
    const tokens = variant.toLowerCase().split(/[-\s_,]+/);
    const coat =
      COATS.find((c) => tokens.includes(c)) ??
      (tokens.includes('police') ? pick(rng, ['bay', 'black', 'grey'] as const) : pick(rng, COATS));
    if (tokens.includes('police')) return `${coat}-police`;
    if (tokens.includes('saddled') || tokens.includes('race')) return `${coat}-saddled`;
    if (tokens.includes('tacked') || tokens.includes('riding')) return `${coat}-tacked`;
    return coat;
  }
  return list.includes(variant) ? variant : pick(rng, list);
}

function build(species: Species, variant: string, seed: number): Built {
  switch (species) {
    case 'horse':
    case 'pony': {
      const [coat, tack] = variant.split('-') as [HorseCoat, string | undefined];
      const t: HorseTack =
        tack === 'police'
          ? 'police'
          : tack === 'saddled'
            ? 'race'
            : tack === 'tacked'
              ? 'riding'
              : 'none';
      return buildHorse({ coat, tack: t, pony: species === 'pony', number: 1 + (seed % 9) });
    }
    case 'koi':
    case 'fish':
    case 'tropical':
      return buildFish(variant as FishKind, seed);
    case 'butterfly':
      return buildButterfly(variant as ButterflyKind);
    case 'dog':
      return buildDog(variant as DogBreed);
    case 'giraffe':
      return buildGiraffe();
    case 'elephant':
      return buildElephant();
    case 'cow':
      return buildCow(variant === 'hereford' ? 'hereford' : 'holstein');
    case 'sheep':
      return buildSheep(variant === 'blackface' ? 'blackface' : 'white');
    case 'pig':
      return buildPig(variant === 'spotted' ? 'spotted' : 'pink');
    case 'goat':
      return buildGoat(variant === 'brown' ? 'brown' : 'white');
    case 'duck':
      return buildBird(variant === 'hen' ? 'duck' : 'drake');
    case 'hen':
      return buildBird(variant === 'white' ? 'white' : 'brown');
    case 'seal':
      return buildSeal(variant === 'grey' ? 'grey' : 'harbour');
    case 'monkey':
      return buildMonkey();
    case 'penguin':
      return buildBird(variant === 'king' ? 'king' : 'gentoo');
    default:
      return buildHorse({ coat: 'bay', tack: 'none', pony: false, number: 1 });
  }
}

const extents = new WeakMap<Built, { length: number; height: number }>();

/** The rest-pose length (z) and height (y) of a built variant, measured once. */
function measure(built: Built): { length: number; height: number } {
  let e = extents.get(built);
  if (!e) {
    const box = new Box3();
    for (const m of built.blueprint.meshes) {
      m.geometry.computeBoundingBox();
      if (m.geometry.boundingBox) box.union(m.geometry.boundingBox);
    }
    const size = box.getSize(new Vector3());
    e = { length: size.z, height: size.y };
    extents.set(built, e);
  }
  return e;
}

/**
 * The variant of a horse or pony being ridden: its own coat, saddled and bridled to ride (one
 * already in a race or police saddle keeps it). Other species are unchanged.
 */
export function riddenVariant(species: Species, variant: string | undefined, seed: number): string {
  const v = resolveVariant(species, variant, seed);
  if (species !== 'horse' && species !== 'pony') return v;
  const [coat, tack] = v.split('-');
  return tack || !COATS.includes(coat as HorseCoat) ? v : `${coat}-tacked`;
}

/** Builds one animal. `variant` names a coat, breed or kind (see VARIANTS); omitted, the seed picks. */
export function createAnimal(species: Species, seed: number, variant?: string): Animal {
  const v = resolveVariant(species, variant, seed);
  // Race numbers are part of the cloth texture, so saddled horses share by number; koi come in
  // three patterns of each kind.
  const shareSeed = v.endsWith('saddled') ? seed % 9 : species === 'koi' ? seed % 3 : 0;
  const key = `fauna:${species}:${v}:${shareSeed}`;
  const built = acquire(
    key,
    () => build(species, v, shareSeed),
    (b) => {
      disposeBlueprint(b.blueprint);
      for (const o of b.owned) o.dispose();
    },
  );
  const rig = instantiate(built.blueprint);
  const rng = makeRng(seed ^ hashString(species));
  const scale = 1 + (rng() * 2 - 1) * 0.08;
  rig.group.scale.setScalar(scale);
  const root = new Group();
  root.name = `animal:${species}`;
  root.add(rig.group);
  const animator: Animator = built.animate(rig, seed);
  const info = SPECIES_INFO[species];
  const extent = measure(built);
  const waterline = WATERLINE[species] ?? 0;
  let float = 0;
  let disposed = false;
  return {
    root,
    species,
    variant: v,
    length: extent.length * scale,
    height: extent.height * scale,
    update(dt, motion, speed, time) {
      if (disposed) return;
      // Bad input (a NaN from a caller's maths, a huge frame after a stall) must not break the pose.
      const step = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
      const pace = Number.isFinite(speed) ? clamp(speed, 0, info.run * 1.5) : 0;
      const clock = Number.isFinite(time) ? time : 0;
      float = approach(float, motion === 'swim' ? 1 : 0, 3, step);
      rig.group.position.y = -waterline * scale * float;
      animator.update(step, motion, pace, clock);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      release(key);
    },
  };
}
