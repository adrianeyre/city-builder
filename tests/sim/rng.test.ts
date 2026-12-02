import { describe, expect, it } from 'vitest';
import { createRng, deriveSeed, toSeed } from '../../src/sim/rng';

describe('seeded PRNG', () => {
  it('produces the same sequence for the same Seed', () => {
    const a = createRng(1234);
    const b = createRng(1234);
    const seqA = Array.from({ length: 100 }, () => a.nextU32());
    const seqB = Array.from({ length: 100 }, () => b.nextU32());
    expect(seqA).toEqual(seqB);
  });

  it('is pinned to known values so engine or refactor drift is caught', () => {
    const rng = createRng(42);
    expect(Array.from({ length: 5 }, () => rng.nextU32())).toMatchSnapshot();
  });

  it('produces different sequences for different Seeds', () => {
    const a = createRng(1);
    const b = createRng(2);
    expect(Array.from({ length: 10 }, () => a.nextU32())).not.toEqual(
      Array.from({ length: 10 }, () => b.nextU32()),
    );
  });

  it('returns unsigned 32-bit integers', () => {
    const rng = createRng(7);
    for (let i = 0; i < 1000; i++) {
      const v = rng.nextU32();
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(2 ** 32);
    }
  });

  it('nextInt stays in range and covers it roughly uniformly', () => {
    const rng = createRng(99);
    const counts = new Array<number>(10).fill(0);
    for (let i = 0; i < 20_000; i++) {
      const v = rng.nextInt(10);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(10);
      counts[v]! += 1;
    }
    for (const c of counts) expect(c).toBeGreaterThan(1700);
  });

  it('nextRange is inclusive and chance respects its odds', () => {
    const rng = createRng(5);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) seen.add(rng.nextRange(3, 6));
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
    expect(rng.chance(0, 10)).toBe(false);
    expect(rng.chance(10, 10)).toBe(true);
  });

  it('rejects invalid ranges', () => {
    expect(() => createRng(1).nextInt(0)).toThrow(RangeError);
    expect(() => createRng(1).nextInt(1.5)).toThrow(RangeError);
  });

  it('can be resumed from a saved state', () => {
    const rng = createRng(77);
    rng.nextU32();
    const resumed = createRng(0, rng.getState());
    expect(resumed.nextU32()).toBe(rng.nextU32());
  });

  it('derives independent, stable sub-seeds', () => {
    expect(deriveSeed(10, 1)).toBe(deriveSeed(10, 1));
    expect(deriveSeed(10, 1)).not.toBe(deriveSeed(10, 2));
    expect(toSeed(-1)).toBe(0xffffffff);
  });
});
