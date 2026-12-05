import { describe, expect, it } from 'vitest';
import { flightKeys, flightKeysTitle } from '../../src/explore/flightKeys';

describe('flight key card', () => {
  it('lists a plane’s throttle, pitch, bank and brakes', () => {
    const rows = flightKeys('plane');
    expect(flightKeysTitle('plane')).toBe('Flying the plane');
    expect(rows.find((r) => r.action.startsWith('Throttle'))!.keys).toEqual(['W', 'S']);
    expect(rows.find((r) => r.action.startsWith('Nose'))!.keys).toEqual(['↑', '↓']);
    expect(rows.find((r) => r.action.startsWith('Bank'))!.keys).toEqual(['A', 'D']);
    expect(rows.find((r) => r.action === 'Wheel brakes')!.keys).toEqual(['Space']);
  });

  it('lists a helicopter’s climb, forwards and turn, without a throttle', () => {
    const rows = flightKeys('helicopter');
    expect(flightKeysTitle('helicopter')).toBe('Flying the helicopter');
    expect(rows.find((r) => r.action.startsWith('Climb'))!.keys).toEqual(['↑', '↓']);
    expect(rows.find((r) => r.action.startsWith('Fly forwards'))!.keys).toEqual(['W', 'S']);
    expect(rows.find((r) => r.action.startsWith('Turn'))!.keys).toEqual(['A', 'D']);
    expect(rows.some((r) => r.action.startsWith('Throttle'))).toBe(false);
  });

  it('ends with getting out, the camera and the way back, each action once', () => {
    for (const kind of ['plane', 'helicopter'] as const) {
      const actions = flightKeys(kind).map((r) => r.action);
      expect(new Set(actions).size).toBe(actions.length);
      expect(actions.slice(-3)).toEqual([
        'Get out (on the ground)',
        'First or third person',
        'Back to the map',
      ]);
    }
  });

  it('names a rocket and a balloon, with their own words for climbing', () => {
    expect(flightKeysTitle('helicopter', 'rocket-pad-white')).toBe('Flying the rocket');
    expect(flightKeysTitle('helicopter', 'balloon-hot-union')).toBe('Flying the balloon');
    expect(flightKeysTitle('helicopter', 'heli-police')).toBe('Flying the helicopter');
    expect(flightKeys('helicopter', 'rocket-pad-white')[0]!.action).toMatch(/engines/);
    expect(flightKeys('helicopter', 'balloon-hot-union')[0]!.action).toMatch(/burner/);
    expect(
      flightKeys('helicopter', 'balloon-hot-union')
        .slice(-3)
        .map((r) => r.action),
    ).toEqual(['Get out (on the ground)', 'First or third person', 'Back to the map']);
  });
});
