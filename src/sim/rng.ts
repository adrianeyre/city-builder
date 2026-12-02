/**
 * Seeded pseudo-random number generator for the simulation.
 *
 * The simulation must never use `Math.random` (it is lint-banned in `/src/sim`). Everything
 * random comes from an `Rng` created from the city's Seed, so the same Seed always produces
 * the same results on every JavaScript engine (ADR-0002).
 *
 * The generator is sfc32 (Small Fast Counting, 32-bit state words), seeded through
 * splitmix32. It uses only 32-bit integer operations, so it is fully deterministic.
 */

/** The value a city is generated from. Always an unsigned 32-bit integer. */
export type Seed = number;

export interface RngState {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
}

export interface Rng {
  /** Next unsigned 32-bit integer in `[0, 2^32)`. */
  nextU32(): number;
  /** Uniform integer in `[0, maxExclusive)`. `maxExclusive` must be in `[1, 2^32]`. */
  nextInt(maxExclusive: number): number;
  /** Uniform integer in `[min, max]` (both inclusive). */
  nextRange(min: number, max: number): number;
  /** True with probability `numerator / denominator` (integers). */
  chance(numerator: number, denominator: number): boolean;
  /** Snapshot of the internal state, for saves and tests. */
  getState(): RngState;
}

/** Normalises any number to a 32-bit unsigned Seed. */
export function toSeed(value: number): Seed {
  return value >>> 0;
}

/** One step of splitmix32, used to expand a single Seed into four state words. */
function splitmix32(state: number): [next: number, output: number] {
  const next = (state + 0x9e3779b9) | 0;
  let z = next;
  z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
  z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
  z ^= z >>> 15;
  return [next, z >>> 0];
}

/** Derives an independent sub-seed (for example one per terrain feature) from a Seed. */
export function deriveSeed(seed: Seed, salt: number): Seed {
  const [state, first] = splitmix32((seed ^ Math.imul(salt | 0, 0x85ebca6b)) | 0);
  const [, second] = splitmix32(state ^ first);
  return second >>> 0;
}

export function createRng(seed: Seed, state?: RngState): Rng {
  let a: number;
  let b: number;
  let c: number;
  let d: number;

  if (state) {
    ({ a, b, c, d } = state);
  } else {
    let s = toSeed(seed) | 0;
    let out: number;
    [s, out] = splitmix32(s);
    a = out | 0;
    [s, out] = splitmix32(s);
    b = out | 0;
    [s, out] = splitmix32(s);
    c = out | 0;
    [, out] = splitmix32(s);
    d = out | 0;
  }

  const nextU32 = (): number => {
    a |= 0;
    b |= 0;
    c |= 0;
    d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  };

  // Warm up fresh generators so that similar seeds diverge quickly (resumed ones are already warm).
  if (!state) for (let i = 0; i < 12; i++) nextU32();

  const nextInt = (maxExclusive: number): number => {
    if (!Number.isInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > 0x1_0000_0000) {
      throw new RangeError(
        `nextInt: maxExclusive must be an integer in [1, 2^32], got ${maxExclusive}`,
      );
    }
    // Rejection sampling avoids modulo bias.
    const limit = 0x1_0000_0000 - (0x1_0000_0000 % maxExclusive);
    let value = nextU32();
    while (value >= limit) value = nextU32();
    return value % maxExclusive;
  };

  return {
    nextU32,
    nextInt,
    nextRange: (min, max) => min + nextInt(max - min + 1),
    chance: (numerator, denominator) => nextInt(denominator) < numerator,
    getState: () => ({ a, b, c, d }),
  };
}
