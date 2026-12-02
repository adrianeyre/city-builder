/** Heatmaps that explain why: Layer breakdowns in the query panel (#73). */
import { describe, expect, it } from 'vitest';
import { LAYERS, SERVICES, TAX } from '../../src/sim/balance';
import { applyCommand } from '../../src/sim/commands';
import { updateLayers } from '../../src/sim/systems/layers';
import { updateServices } from '../../src/sim/systems/services';
import { BuildingKind, Density, tileIndex, type World } from '../../src/sim/world';
import {
  EXPLAINED,
  explainLayer,
  explainTile,
  explanationText,
  isExplained,
} from '../../src/ui/explain';
import { describeTile } from '../../src/ui/query';
import { buildCity } from '../sim/city';
import { addLot, addWater, flatWorld, runMonths } from '../sim/helpers';

const at = (x: number, y: number) => ({ x, y });
const sum = (parts: readonly { amount: number }[]) => parts.reduce((s, p) => s + p.amount, 0);

/** Every explained Layer on every land tile adds up to the tile's value. */
function expectSums(world: World): void {
  for (let y = 0; y < world.height; y++)
    for (let x = 0; x < world.width; x++)
      for (const layer of EXPLAINED) {
        const e = explainLayer(world, layer, x, y);
        expect(sum(e.parts), `${layer} at ${x},${y}`).toBe(e.value);
      }
}

describe('Layer explanations (#73)', () => {
  it('add up to the value on every tile of a grown city', () => {
    const sim = buildCity();
    sim.world.funds = 1_000_000;
    sim.execute({ type: 'placeRoad', from: at(1, 12), to: at(22, 12) });
    sim.execute({ type: 'placeBuilding', kind: 'policeStation', at: at(4, 10) });
    sim.execute({ type: 'placeBuilding', kind: 'fireStation', at: at(8, 10) });
    sim.execute({ type: 'placeBuilding', kind: 'school', at: at(12, 9) });
    sim.execute({ type: 'placeBuilding', kind: 'clinic', at: at(16, 10) });
    sim.execute({ type: 'placeMotorway', from: at(2, 20), to: at(22, 20) });
    sim.execute({ type: 'setTaxRate', rate: 14 });
    runMonths(sim, 6);
    expectSums(sim.world);
  });

  it('name each source near a tile, and what lowers it', () => {
    const world = flatWorld(32);
    addWater(world, 0, 0, 0, 31);
    addLot(world, 10, 10, 2, BuildingKind.Industrial);
    addLot(world, 17, 15, 2, BuildingKind.PowerPlant);
    updateLayers(world);
    const pollution = explainLayer(world, 'pollution', 9, 9);
    expect(pollution.parts.map((p) => p.label)).toEqual(['Industry']);
    const both = explainLayer(world, 'pollution', 13, 14);
    expect(both.parts.map((p) => p.label).sort()).toEqual(['Coal power station', 'Industry']);
    const land = explainLayer(world, 'landValue', 2, 5);
    expect(land.parts[0]).toEqual({ label: 'Open land', amount: LAYERS.landValueBase });
    expect(land.parts).toContainEqual({ label: 'Water view', amount: LAYERS.waterViewBonus });
    const nearIndustry = explainLayer(world, 'landValue', 12, 12);
    expect(nearIndustry.parts.find((p) => p.label === 'Air pollution')!.amount).toBeLessThan(0);
    expectSums(world);
  });

  it('show what police and fire cover take away, and high density adds', () => {
    const world = flatWorld(40);
    applyCommand(world, { type: 'placeRoad', from: at(0, 10), to: at(39, 10) });
    const home = addLot(world, 5, 11, 2, BuildingKind.Residential);
    for (const i of [home, home + 1, home + 40, home + 41]) {
      world.density[i] = Density.High;
      world.level[i] = 1;
    }
    world.funds = 1_000_000;
    applyCommand(world, { type: 'placeBuilding', kind: 'policeStation', at: at(9, 8) });
    updateServices(world);
    updateLayers(world);
    const crime = explainLayer(world, 'crime', 5, 11);
    expect(crime.parts.map((p) => p.label)).toEqual(['Homes here', 'High density', 'Police cover']);
    expect(crime.parts[2]!.amount).toBeLessThan(0);
    expect(sum(crime.parts)).toBe(crime.value);
    const fire = explainLayer(world, 'fireRisk', 5, 11);
    expect(fire.parts.map((p) => p.label)).toEqual(['Homes here', 'High density']);
  });

  it('include schools, health care and taxes', () => {
    const world = flatWorld(16);
    world.educationCover.fill(100);
    world.healthCover.fill(100);
    world.taxRate = TAX.neutralRate + 3;
    updateLayers(world);
    const land = explainLayer(world, 'landValue', 8, 8);
    expect(land.parts).toContainEqual({ label: 'School', amount: SERVICES.educationLandValue });
    const happy = explainLayer(world, 'happiness', 8, 8);
    expect(happy.parts).toContainEqual({ label: 'Health care', amount: SERVICES.healthHappiness });
    expect(happy.parts).toContainEqual({ label: 'Taxes', amount: -3 * TAX.happinessPerPoint });
  });

  it('read as one plain-language sentence', () => {
    expect(
      explanationText({
        layer: 'landValue',
        name: 'Land value',
        value: 62,
        parts: [
          { label: 'Open land', amount: 40 },
          { label: 'Water view', amount: 15 },
          { label: 'School', amount: 20 },
          { label: 'Air pollution', amount: -8 },
          { label: 'Noise', amount: -5 },
        ],
      }),
    ).toBe('Land value 62: open land 40, water view +15, school +20, air pollution −8, noise −5.');
    expect(explanationText({ layer: 'noise', name: 'Noise', value: 0, parts: [] })).toBe(
      'Noise 0: nothing here affects it.',
    );
  });

  it('lead with the active heatmap in the query panel', () => {
    const world = flatWorld(8);
    updateLayers(world);
    expect(explainTile(world, 2, 2, 'noise')[0]!.layer).toBe('noise');
    expect(explainTile(world, 2, 2, null)[0]!.layer).toBe('landValue');
    expect(explainTile(world, 2, 2, 'traffic')[0]!.layer).toBe('landValue');
    expect(isExplained('traffic')).toBe(false);
    expect(describeTile(world, 2, 2, 'crime')!.explanations[0]!.layer).toBe('crime');
    addWater(world, 0, 0, 0, 0);
    expect(describeTile(world, 0, 0)!.explanations).toEqual([]);
    expect(tileIndex(world, 1, 1)).toBe(9);
  });
});
