/**
 * The skate park's gear (`skateGear.ts`): gliding with momentum (pushing up to a top speed,
 * carving round, rolling on, braking), speed gained down a ramp and lost up one, the poses, and the
 * gear lying at a skate park to take.
 */
import { describe, expect, it } from 'vitest';
import {
  GEAR_SPEC,
  GEARS,
  gearBody,
  gearNear,
  glide,
  placeGear,
  rampSpeed,
} from '../../src/explore/skateGear';

const run = (steps: number, f: (v: [number, number]) => [number, number]): [number, number] => {
  let v: [number, number] = [0, 0];
  for (let k = 0; k < steps; k++) v = f(v);
  return v;
};

describe('glide', () => {
  for (const gear of GEARS) {
    it(`pushes a ${gear} up to its top speed, faster than walking`, () => {
      const v = run(1200, ([vx, vz]) => glide(vx, vz, 0, 1, false, gear, 1 / 60));
      expect(Math.hypot(...v)).toBeCloseTo(GEAR_SPEC[gear].top, 1);
      expect(GEAR_SPEC[gear].top).toBeGreaterThan(1.5);
    });
  }
  it('rolls on with the keys let go, slowing gently', () => {
    const [vx, vz] = glide(0, 5, 0, 0, false, 'skateboard', 1);
    expect(Math.hypot(vx, vz)).toBeGreaterThan(4.5);
    expect(Math.hypot(vx, vz)).toBeLessThan(5);
  });
  it('carves round rather than turning on the spot', () => {
    const [vx, vz] = glide(0, 5, 1, 0, false, 'skateboard', 1 / 60);
    const heading = Math.atan2(vx, vz);
    expect(heading).toBeGreaterThan(0);
    expect(heading).toBeLessThan(0.1);
  });
  it('brakes when pointed back against the roll', () => {
    const [vx, vz] = glide(0, 5, 0, -1, false, 'scooter', 0.5);
    expect(vz).toBeGreaterThan(0);
    expect(Math.hypot(vx, vz)).toBeLessThan(3);
  });
  it('goes faster pushing hard', () => {
    const v = run(1500, ([vx, vz]) => glide(vx, vz, 0, 1, true, 'skates', 1 / 60));
    expect(Math.hypot(...v)).toBeCloseTo(GEAR_SPEC.skates.boost, 1);
  });
});

describe('rampSpeed', () => {
  it('gains speed down a ramp and loses it up one', () => {
    expect(rampSpeed(3, -1)).toBeGreaterThan(3);
    expect(rampSpeed(3, 0.2)).toBeLessThan(3);
    expect(rampSpeed(1, 2)).toBe(0);
  });
});

describe('poses', () => {
  it('rides a skateboard side-on and turns square to the way when pushing', () => {
    expect(gearBody('skateboard', 0, 3, 0).turn).toBeGreaterThan(1.2);
    expect(gearBody('skateboard', 0, 3, 1).turn).toBeLessThan(0.5);
  });
  it('keeps both hands on a scooter’s bars', () => {
    const p = gearBody('scooter', 0.3, 3, 1).pose;
    expect(p.shoulderL).toBeGreaterThan(0.5);
    expect(p.shoulderR).toBeGreaterThan(0.5);
  });
  it('pushes each skate out to the side in turn', () => {
    const a = gearBody('skates', 0.25, 4, 1).pose;
    const b = gearBody('skates', 0.75, 4, 1).pose;
    expect(a.spreadL!).toBeGreaterThan(a.spreadR!);
    expect(b.spreadR!).toBeGreaterThan(b.spreadL!);
  });
});

describe('placeGear', () => {
  const park = {
    kind: 'building',
    frame: 'buildings/skatepark_l1_2x2_a',
    x: 50,
    y: 0,
    z: 50,
    yaw: 0,
    pivot: [0, 0] as const,
    scale: 1,
  };
  it('lays a skateboard, a scooter and skates at each skate park only', () => {
    const spots = placeGear([park, { ...park, frame: 'buildings/zoo_l1_5x5_a' }]);
    expect(spots.map((s) => s.gear)).toEqual(['skateboard', 'scooter', 'skates']);
  });
  it('finds the gear within reach, but not gear taken', () => {
    const spots = placeGear([park]);
    const s = spots[0]!;
    expect(gearNear(spots, s.x + 0.5, s.z, 0)).toBe(s);
    s.taken = true;
    expect(gearNear(spots, s.x + 0.5, s.z, 0)?.gear).not.toBe('skateboard');
  });
});
