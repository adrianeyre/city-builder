import { describe, expect, it } from 'vitest';
import { loadSpeedUnit, saveSpeedUnit, showSpeed, unitLabel } from '../../src/ui/speedUnit';

describe('the speedometer unit', () => {
  it('converts km/h to mph and labels each', () => {
    expect(showSpeed(50, 'kmh')).toBe(50);
    expect(showSpeed(50, 'mph')).toBe(31);
    expect(showSpeed(110, 'mph')).toBe(68);
    expect(unitLabel('kmh')).toBe('km/h');
    expect(unitLabel('mph')).toBe('mph');
  });

  it('is remembered, and falls back to km/h without storage', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    expect(loadSpeedUnit(store)).toBe('kmh');
    saveSpeedUnit('mph', store);
    expect(loadSpeedUnit(store)).toBe('mph');
    expect(loadSpeedUnit(null)).toBe('kmh');
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadSpeedUnit(broken)).toBe('kmh');
    expect(() => saveSpeedUnit('mph', broken)).not.toThrow();
  });
});
