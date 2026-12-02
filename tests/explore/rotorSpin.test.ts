import { describe, expect, it } from 'vitest';
import { bladeAngle, MAX_BLADE_STEP } from '../../src/explore/scene/vehicles';

/** A four-blade rotor looks the same every quarter turn. */
const REPEAT = Math.PI / 2;

describe('rotor drawing', () => {
  it('follows a slow rotor exactly', () => {
    expect(bladeAngle(1, 0.2)).toBeCloseTo(1.2, 9);
    expect(bladeAngle(0, 0.1, 4.3)).toBeCloseTo(0.43, 9);
  });

  it('never steps far enough in a frame to look backwards or still', () => {
    expect(MAX_BLADE_STEP).toBeLessThan(REPEAT / 2);
    // A rotor at full speed (6 turns a second) at 30 and 24 frames a second, and its tail rotor.
    for (const fps of [60, 30, 24]) {
      const delta = (6 * Math.PI * 2) / fps;
      for (const ratio of [1, 4.3]) {
        const step = bladeAngle(0, delta, ratio);
        expect(step).toBeGreaterThan(0);
        expect(step).toBeLessThanOrEqual(MAX_BLADE_STEP);
      }
    }
  });

  it('never turns backwards', () => {
    expect(bladeAngle(2, -0.5)).toBe(2);
  });
});
