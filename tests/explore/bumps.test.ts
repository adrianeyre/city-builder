/**
 * Karts bumping (`bumps.ts`): touching bodies are pushed apart, speeds along the line between them
 * are shared out (a kart run into from behind is shoved on, the one that hit it slows), and riders
 * queue behind the one ahead rather than drive through it.
 */
import { describe, expect, it } from 'vitest';
import { bumpSpeeds, contactOf, followStep, gapAhead, type Body } from '../../src/explore/bumps';

const kart = (x: number, z: number, yaw: number, speed: number): Body => ({
  x,
  z,
  yaw,
  speed,
  r: 0.8,
});

describe('contactOf', () => {
  it('finds no contact between bodies apart', () => {
    expect(contactOf(kart(0, 0, 0, 0), kart(0, 2, 0, 0))).toBeNull();
  });
  it('gives the normal from the first to the second and the overlap', () => {
    const c = contactOf(kart(0, 0, 0, 0), kart(0, 1, 0, 0))!;
    expect(c.nx).toBeCloseTo(0);
    expect(c.nz).toBeCloseTo(1);
    expect(c.overlap).toBeCloseTo(0.6);
  });
  it('pushes bodies on top of each other apart along the first one’s heading', () => {
    const c = contactOf(kart(3, 3, Math.PI / 2, 0), kart(3, 3, 0, 0))!;
    expect(c.nx).toBeCloseTo(1);
    expect(c.overlap).toBeCloseTo(1.6);
  });
});

describe('bumpSpeeds', () => {
  it('slows the kart that runs into the back of another and shoves that one on', () => {
    const a = kart(0, 0, 0, 8);
    const b = kart(0, 1.5, 0, 3);
    const [sa, sb] = bumpSpeeds(a, b, contactOf(a, b)!);
    expect(sa).toBeLessThan(8);
    expect(sb).toBeGreaterThan(3);
    // Momentum is kept between equal masses.
    expect(sa + sb).toBeCloseTo(11);
  });
  it('leaves karts moving apart alone', () => {
    const a = kart(0, 0, 0, 2);
    const b = kart(0, 1.5, 0, 6);
    expect(bumpSpeeds(a, b, contactOf(a, b)!)).toEqual([2, 6]);
  });
  it('stops (and bounces back a little) a kart driven into one standing still head on', () => {
    const a = kart(0, 0, 0, 5);
    const b = kart(0, 1.5, Math.PI, 0);
    const [sa, sb] = bumpSpeeds(a, b, contactOf(a, b)!, 0.35);
    expect(sa).toBeLessThan(5);
    expect(sb).toBeLessThan(0);
  });
});

describe('queueing', () => {
  it('sees a rider ahead on its line going the same way', () => {
    expect(gapAhead({ x: 0, z: 0, yaw: 0 }, { x: 0.3, z: 4, yaw: 0.1 })).toBeCloseTo(4);
  });
  it('ignores riders behind, to the side or coming the other way', () => {
    expect(gapAhead({ x: 0, z: 0, yaw: 0 }, { x: 0, z: -4, yaw: 0 })).toBe(Infinity);
    expect(gapAhead({ x: 0, z: 0, yaw: 0 }, { x: 3, z: 2, yaw: 0 })).toBe(Infinity);
    expect(gapAhead({ x: 0, z: 0, yaw: 0 }, { x: 0, z: 3, yaw: Math.PI })).toBe(Infinity);
  });
  it('closes up to the spacing and no further', () => {
    expect(followStep(0.1, 10)).toBe(0.1);
    expect(followStep(0.1, 2.45)).toBeCloseTo(0.05);
    expect(followStep(0.1, 2)).toBe(0);
  });
});
