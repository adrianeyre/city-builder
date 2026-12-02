/** Sound in Explore (#116): what plays underfoot, when steps land, the local ambience and the engine. */
import { describe, expect, it } from 'vitest';
import { City3D } from '../../src/explore/city';
import {
  engineKind,
  engineNote,
  footSurface,
  heelStrikes,
  localAmbience,
  stepLoudness,
} from '../../src/explore/sound';
import { BuildingKind, Terrain } from '../../src/sim/world';
import { centre, flat, paint, row } from './helpers';

describe('footsteps', () => {
  const w = flat(8);
  paint(w, 'road', row(0, 7, 2));
  w.building[4 * 8 + 4] = BuildingKind.Plaza;
  w.building[5 * 8 + 5] = BuildingKind.SmallPark;
  w.flood[6 * 8 + 1] = 1;
  const city = new City3D(w);

  it('sound of the surface underfoot: road, grass, water and hard ground', () => {
    const at = (x: number, y: number, on: 'ground' | 'water' | 'deck' | 'tunnel' = 'ground') => {
      const c = centre(x, y);
      return footSurface(city, on, c.x, c.z);
    };
    expect(at(3, 2)).toBe('road');
    expect(at(1, 1)).toBe('grass');
    expect(at(5, 5)).toBe('grass');
    expect(at(4, 4)).toBe('hard');
    expect(at(1, 6)).toBe('water');
    expect(at(1, 1, 'water')).toBe('water');
    expect(at(3, 2, 'deck')).toBe('hard');
    expect(at(3, 2, 'tunnel')).toBe('hard');
  });

  it('land on each heel strike, two a cycle', () => {
    expect(heelStrikes(0.1, 0.4)).toBe(0);
    expect(heelStrikes(0.4, 0.6)).toBe(1);
    expect(heelStrikes(0.9, 0.05)).toBe(1);
    expect(heelStrikes(0.45, 0.02)).toBe(2);
    expect(stepLoudness(5)).toBeGreaterThan(stepLoudness(1.4));
    expect(stepLoudness(50)).toBeLessThanOrEqual(1);
  });
});

describe('ambience round the Explorer', () => {
  it('hums in built-up streets, sings with birds in the country, and is busy where traffic is', () => {
    const w = flat(20);
    for (let y = 0; y < 10; y++)
      for (let x = 0; x < 20; x++) {
        const i = y * 20 + x;
        w.building[i] = BuildingKind.Commercial;
        w.level[i] = 3;
      }
    for (let y = 12; y < 20; y++)
      for (let x = 0; x < 20; x++) w.terrain[y * 20 + x] = Terrain.Trees;
    paint(w, 'road', row(0, 19, 5));
    for (let x = 0; x < 20; x++) w.traffic[5 * 20 + x] = 200;
    const town = localAmbience(w, 10, 5, 4, 0);
    const country = localAmbience(w, 10, 17, 0, 0);
    expect(town.hum).toBeGreaterThan(country.hum + 0.4);
    expect(country.birds).toBeGreaterThan(town.birds + 0.3);
    expect(town.traffic).toBeGreaterThan(country.traffic + 0.5);
    expect(localAmbience(w, 10, 17, 0, 1).alarm).toBe(1);
    for (const mix of [town, country])
      for (const v of Object.values(mix)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
  });
});

describe('engine', () => {
  it('knows each vehicle kind', () => {
    expect(engineKind('car-hatch-red')).toBe('car');
    expect(engineKind('van-white')).toBe('van');
    expect(engineKind('bus-minibus-blue')).toBe('van');
    expect(engineKind('bus')).toBe('bus');
    expect(engineKind('moto-scooter')).toBe('motorbike');
    expect(engineKind('train')).toBe('train');
  });

  it('idles when stopped, revs through each gear and drops at the change', () => {
    const idle = engineNote('car', 0, 0, 0);
    expect(idle.rpm).toBeGreaterThan(0);
    expect(idle.rpm).toBeLessThan(0.2);
    const endOfFirst = engineNote('car', 4.9, 1, 0);
    const startOfSecond = engineNote('car', 5.2, 1, 0);
    expect(endOfFirst.rpm).toBeGreaterThan(startOfSecond.rpm);
    expect(engineNote('car', 9.5, 1, 0).rpm).toBeGreaterThan(startOfSecond.rpm);
    expect(engineNote('car', 12, 1, 0).load).toBe(1);
    expect(engineNote('car', 12, 0, 1).load).toBe(0);
    // Reversing sounds like first gear.
    expect(engineNote('car', -3, 1, 0).rpm).toBeCloseTo(engineNote('car', 3, 1, 0).rpm);
    expect(engineNote('car', 3, 0, 0).speed).toBe(3);
  });
});
