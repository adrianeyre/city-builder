/** Advisors (M6, PRD §3 pillar 3): plain-language advice that says where, why and what to do. */
import { describe, expect, it } from 'vitest';
import { regionOf, regionPhrase } from '../../src/sim/regions';
import { adviseCity } from '../../src/sim/systems/advisors';
import { cityTotals } from '../../src/sim/systems/buildings';
import { updateLayers } from '../../src/sim/systems/layers';
import { updateUtilities } from '../../src/sim/systems/utilities';
import { BuildingKind, GameMode, tileIndex, type World } from '../../src/sim/world';
import { buildCity } from './city';
import { addLot, flatWorld, runMonths } from './helpers';

function advise(world: World) {
  const utilities = updateUtilities(world);
  updateLayers(world);
  return adviseCity(world, cityTotals(world), utilities);
}

describe('regions', () => {
  it('names the part of the map as the player sees it on screen', () => {
    const world = flatWorld(30);
    expect(regionOf(world, 0, 0)).toBe('north');
    expect(regionOf(world, 29, 29)).toBe('south');
    expect(regionOf(world, 29, 0)).toBe('east');
    expect(regionOf(world, 0, 29)).toBe('west');
    expect(regionOf(world, 15, 15)).toBe('centre');
    expect(regionPhrase('east')).toBe('the east side');
    expect(regionPhrase('north-west')).toBe('the north-west');
  });
});

describe('advisors', () => {
  it('say which part of the city industry is polluting, and what to do', () => {
    const world = flatWorld(30);
    // Homes and heavy industry side by side in the east (high x, low y on screen's right).
    for (let y = 0; y < 6; y += 2) addLot(world, 22, y, 2, BuildingKind.Residential);
    for (let y = 0; y < 6; y += 3) addLot(world, 25, y, 3, BuildingKind.Industrial);
    const advice = advise(world);
    const pollution = advice.find((a) => a.topic === 'pollution')!;
    expect(pollution.message).toMatch(/^Industry in the (north-)?east/);
    expect(pollution.message).toMatch(/homes in the (north-)?east/);
    expect(pollution.message).toMatch(/parks/);
    expect(pollution.tile).toBeGreaterThanOrEqual(0);
  });

  it('put missing power and water first, with the fix', () => {
    const world = flatWorld(16);
    addLot(world, 4, 4, 2, BuildingKind.Residential);
    const advice = advise(world);
    expect(advice[0]!.topic).toBe('power');
    expect(advice[0]!.message).toMatch(/power plant/);
    expect(advice.map((a) => a.topic)).toContain('water');
  });

  it('warn about money with the months left and the biggest expense', () => {
    const world = flatWorld(16);
    addLot(world, 2, 2, 4, BuildingKind.Hospital);
    world.funds = 1000;
    const money = advise(world).find((a) => a.topic === 'money')!;
    expect(money.message).toMatch(/loses £\d+ a month/);
    expect(money.message).toMatch(/service buildings/);
    world.mode = GameMode.Sandbox;
    expect(advise(world).some((a) => a.topic === 'money')).toBe(false);
  });

  it('point at crime hot spots without police', () => {
    const world = flatWorld(24);
    for (let x = 0; x + 3 <= 24; x += 3)
      for (let y = 0; y + 3 <= 9; y += 3) addLot(world, x, y, 3, BuildingKind.Commercial);
    world.density.fill(1);
    const crime = advise(world).find((a) => a.topic === 'crime');
    expect(crime?.message).toMatch(/police station/);
  });

  it('are ranked most severe first, and a healthy city has little to say', () => {
    const sim = buildCity();
    runMonths(sim, 6);
    const advice = sim.advice;
    for (let k = 1; k < advice.length; k++)
      expect(advice[k - 1]!.severity).toBeGreaterThanOrEqual(advice[k]!.severity);
    expect(advice.some((a) => a.topic === 'power' || a.topic === 'water')).toBe(false);
    expect(advice.every((a) => a.tile < sim.world.width * sim.world.height)).toBe(true);
    expect(tileIndex(sim.world, 0, 0)).toBe(0);
  });
});
