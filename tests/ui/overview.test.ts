import { describe, expect, it } from 'vitest';
import { TICKS_PER_MONTH } from '../../src/sim/balance';
import { BuildingKind, createWorld, Zone } from '../../src/sim/world';
import {
  cityOverview,
  HISTORY_MONTHS,
  landNeeded,
  recordSample,
  type CitySample,
} from '../../src/ui/overview';

describe('city overview', () => {
  it('counts zoned, built and high-density tiles per zone, and averages conditions on built ones', () => {
    const world = createWorld(8, 8, 1);
    // Three residential tiles, one built; one high-density commercial tile, built.
    world.zone.set([Zone.Residential, Zone.Residential, Zone.Residential], 0);
    world.building[0] = BuildingKind.Residential;
    world.lot[0] = 1;
    world.lotSize[0] = 1;
    world.lotDepth[0] = 1;
    world.zone[10] = Zone.Commercial;
    world.density[10] = 1;
    world.building[10] = BuildingKind.Commercial;
    world.lot[10] = 11;
    world.lotSize[10] = 1;
    world.lotDepth[10] = 1;
    world.landValue[0] = 40;
    world.landValue[10] = 60;
    world.crime[0] = 10;

    const overview = cityOverview(world);
    expect(overview.land.residential).toEqual({ zoned: 3, built: 1, high: 0 });
    expect(overview.land.commercial).toEqual({ zoned: 1, built: 1, high: 1 });
    expect(overview.land.industrial).toEqual({ zoned: 0, built: 0, high: 0 });
    expect(overview.conditions).toMatchObject({ landValue: 50, crime: 5 });
    expect(overview.buildings).toEqual([
      { label: 'Homes', count: 1 },
      { label: 'Shops & offices', count: 1 },
    ]);
  });

  it('has no conditions before anything is built', () => {
    expect(cityOverview(createWorld(4, 4, 1)).conditions).toBeNull();
  });

  it('lists the zones in demand, strongest first, ignoring a near-balance', () => {
    expect(landNeeded({ residential: 30, commercial: 80, industrial: -20 })).toEqual([
      'commercial',
      'residential',
    ]);
    expect(landNeeded({ residential: 5, commercial: 0, industrial: -50 })).toEqual([]);
  });
});

describe('overview history', () => {
  const day = (month: number, d = 0): number => month * TICKS_PER_MONTH + d;

  it('keeps one sample a month, the latest kept current', () => {
    let h = recordSample([], day(0), 0, 0);
    h = recordSample(h, day(0, 5), 10, 2);
    expect(h).toEqual([{ month: 0, population: 10, jobs: 2 }]);
    h = recordSample(h, day(1), 20, 4);
    expect(h).toEqual([
      { month: 0, population: 10, jobs: 2 },
      { month: 1, population: 20, jobs: 4 },
    ]);
  });

  it('returns the same history when nothing changed', () => {
    const h = recordSample([], day(2), 10, 2);
    expect(recordSample(h, day(2, 3), 10, 2)).toBe(h);
  });

  it('starts again when the clock goes back (another city)', () => {
    const h = recordSample(recordSample([], day(5), 10, 2), day(6), 11, 2);
    expect(recordSample(h, day(1), 3, 0)).toEqual([{ month: 1, population: 3, jobs: 0 }]);
  });

  it('keeps at most twenty years', () => {
    let h: readonly CitySample[] = [];
    for (let m = 0; m < HISTORY_MONTHS + 10; m++) h = recordSample(h, day(m), m, 0);
    expect(h).toHaveLength(HISTORY_MONTHS);
    expect(h[0]!.month).toBe(10);
  });
});
