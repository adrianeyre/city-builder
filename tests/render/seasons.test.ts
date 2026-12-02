import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { calendarDate, seasonAt, seasonOf, SEASONS, shiftSeason } from '../../src/sim/tick';
import { TICKS_PER_MONTH } from '../../src/sim/balance';
import { GRASS_FRAMES, grassFrame, seasonalFrame, TREE_FRAMES } from '../../src/render/seasons';

describe('seasons', () => {
  it('follow the meteorological calendar', () => {
    const byMonth = Array.from({ length: 12 }, (_, m) => seasonOf(m));
    expect(byMonth).toEqual([
      'winter',
      'winter',
      'spring',
      'spring',
      'spring',
      'summer',
      'summer',
      'summer',
      'autumn',
      'autumn',
      'autumn',
      'winter',
    ]);
  });

  it('turn as the ticks pass, year after year', () => {
    // A new city opens on 1 June: summer.
    expect(seasonAt(0)).toBe('summer');
    expect(seasonAt(3 * TICKS_PER_MONTH)).toBe('autumn');
    expect(seasonAt(6 * TICKS_PER_MONTH + 4)).toBe('winter');
    const nextYearSpring = 9 * TICKS_PER_MONTH;
    expect(calendarDate(nextYearSpring).year).toBe(2);
    expect(seasonAt(nextYearSpring)).toBe('spring');
    expect(seasonAt(12 * TICKS_PER_MONTH)).toBe('summer');
  });
});

describe('seasonal frames', () => {
  it('keep summer as the base art and name the others after it', () => {
    expect(seasonalFrame('trees/tree_l1_1x1_d', 'summer')).toBe('trees/tree_l1_1x1_d');
    expect(seasonalFrame('trees/tree_l1_1x1_d', 'winter')).toBe('trees/tree-winter_l1_1x1_d');
    expect(grassFrame(1, 'autumn')).toBe('terrain/grass-autumn_l1_1x1_b');
  });

  it('leave frames without seasons alone', () => {
    expect(seasonalFrame('terrain/water_l1_1x1_a', 'winter')).toBe('terrain/water_l1_1x1_a');
    expect(seasonalFrame('roads/road_l1_1x1_m05', 'spring')).toBe('roads/road_l1_1x1_m05');
  });

  it('offer eight trees', () => {
    expect(new Set(TREE_FRAMES).size).toBe(8);
  });

  it('have a sprite for every tree and grass frame in every season, at 1x and 2x', () => {
    for (const base of [...TREE_FRAMES, ...GRASS_FRAMES])
      for (const season of SEASONS)
        for (const scale of [1, 2]) {
          const file = `assets/sprites/${seasonalFrame(base, season)}@${scale}x.png`;
          expect(existsSync(file), file).toBe(true);
        }
  });
});

describe('shiftSeason', () => {
  it('steps through the seasons in order and wraps round', () => {
    expect(shiftSeason('spring', 1)).toBe('summer');
    expect(shiftSeason('autumn', 1)).toBe('winter');
    expect(shiftSeason('winter', 1)).toBe('spring');
    expect(shiftSeason('summer', 0)).toBe('summer');
    expect(shiftSeason('summer', 4)).toBe('summer');
    expect(shiftSeason('spring', -1)).toBe('winter');
    expect(shiftSeason('autumn', 3)).toBe('summer');
  });
});
