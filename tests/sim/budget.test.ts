/** Taxes, the tax rate and the monthly budget (#64, PRD §5.7). */
import { POWER_PLANT_TYPES } from '../../src/data/utilities';
import { describe, expect, it } from 'vitest';
import { SERVICE_TYPES } from '../../src/data/services';
import { DEMAND, LEVELS, MAINTENANCE, TAX } from '../../src/sim/balance';
import { applyCommand, clampTaxRate } from '../../src/sim/commands';
import { Simulation } from '../../src/sim/simulation';
import { cityTotals, lotTax } from '../../src/sim/systems/buildings';
import { targetDemand, taxDemand } from '../../src/sim/systems/demand';
import { taxHappiness, updateLayers } from '../../src/sim/systems/layers';
import { settleBudget } from '../../src/sim/systems/monthly';
import {
  budgetExpenses,
  budgetIncome,
  BuildingKind,
  Density,
  tileIndex,
  type World,
} from '../../src/sim/world';
import { budgetTable, formatNet } from '../../src/ui/budget';
import { addLot, flatWorld, runMonths } from './helpers';

const at = (x: number, y: number) => ({ x, y });

/** A home with every tile at the given land value. */
function homeWorld(size: number, landValue: number): { world: World; origin: number } {
  const world = flatWorld(16);
  const origin = addLot(world, 2, 2, size, BuildingKind.Residential);
  for (let i = 0; i < world.level.length; i++) {
    if (world.lot[i] !== 0) world.level[i] = 1;
    world.landValue[i] = landValue;
  }
  return { world, origin };
}

describe('property tax (#64)', () => {
  it('scales with Lot size, land value and the tax rate', () => {
    const { world, origin } = homeWorld(1, 60);
    const tax = lotTax(world, origin);
    expect(tax).toBe(Math.floor(((TAX.valuePerTile + 60) * TAX.defaultRate) / 100));
    expect(lotTax(homeWorld(2, 60).world, homeWorld(2, 60).origin)).toBe(
      Math.floor((4 * (TAX.valuePerTile + 60) * TAX.defaultRate) / 100),
    );
    expect(lotTax(homeWorld(1, 120).world, origin)).toBeGreaterThan(tax);
    expect(lotTax(world, origin, 18)).toBeGreaterThan(tax);
    expect(lotTax(world, origin, 0)).toBe(0);
  });

  it('scales with building level and density', () => {
    const { world, origin } = homeWorld(2, 60);
    const base = lotTax(world, origin);
    for (let i = 0; i < world.level.length; i++) if (world.lot[i]) world.level[i] = 3;
    expect(lotTax(world, origin)).toBe(Math.floor((base * LEVELS.figuresPercent[3]!) / 100));
    for (let i = 0; i < world.level.length; i++) if (world.lot[i]) world.density[i] = Density.High;
    expect(lotTax(world, origin)).toBeGreaterThan(
      Math.floor((base * LEVELS.figuresPercent[3]!) / 100),
    );
  });
});

describe('the monthly budget (#64)', () => {
  it('collects taxes and pays upkeep and maintenance at every Month boundary', () => {
    const world = flatWorld(32);
    applyCommand(world, { type: 'placeRoad', from: at(0, 10), to: at(19, 10) });
    applyCommand(world, { type: 'placePowerLine', from: at(0, 12), to: at(4, 12) });
    applyCommand(world, { type: 'placeBuilding', kind: 'powerPlant', at: at(20, 20) });
    applyCommand(world, { type: 'placeBuilding', kind: 'clinic', at: at(4, 8) });
    addLot(world, 10, 11, 2, BuildingKind.Commercial);
    world.level.fill(0);
    for (let i = 0; i < world.lot.length; i++)
      if (world.building[i] === BuildingKind.Commercial) world.level[i] = 1;
    updateLayers(world);
    const { budget } = cityTotals(world);
    expect(budget.expenses.roads).toBe(20 * MAINTENANCE.roadPerTile);
    expect(budget.expenses.utilities).toBe(
      5 * MAINTENANCE.powerLinePerTile + POWER_PLANT_TYPES.powerPlant.upkeep,
    );
    expect(budget.expenses.services).toBe(SERVICE_TYPES.clinic.upkeep);
    expect(budget.income.commercial).toBe(lotTax(world, tileIndex(world, 10, 11)));
    expect(budget.income.residential).toBe(0);
    const funds = world.funds;
    const settled = settleBudget(world);
    expect(settled).toEqual(budget);
    expect(world.lastBudget).toEqual(budget);
    expect(world.funds).toBe(funds + budgetIncome(budget) - budgetExpenses(budget));
  });

  it('settles once a Month in a running city, matching the projection', () => {
    const sim = new Simulation(flatWorld(16));
    sim.execute({ type: 'placeRoad', from: at(0, 4), to: at(15, 4) });
    const projected = cityTotals(sim.world).budget;
    const funds = sim.world.funds;
    runMonths(sim, 1);
    expect(sim.world.lastBudget).toEqual(projected);
    expect(sim.world.funds).toBe(funds - budgetExpenses(projected) + budgetIncome(projected));
  });

  it('lays the budget out for the panel', () => {
    const table = budgetTable({
      income: { residential: 300, commercial: 200, industrial: 100 },
      expenses: { services: 250, leisure: 0, transport: 50, roads: 20, utilities: 80 },
    });
    expect(table.totalIncome).toBe(600);
    expect(table.totalExpenses).toBe(400);
    expect(table.net).toBe(200);
    expect(table.income.map((r) => r.label)).toEqual([
      'Residential tax',
      'Commercial tax',
      'Industrial tax',
    ]);
    expect(formatNet(200)).toBe('+£200');
    expect(formatNet(-1500)).toBe('-£1,500');
  });
});

describe('the tax rate (#64)', () => {
  it('is set by a Command and kept within its range', () => {
    const world = flatWorld(4);
    expect(world.taxRate).toBe(TAX.defaultRate);
    applyCommand(world, { type: 'setTaxRate', rate: 14 });
    expect(world.taxRate).toBe(14);
    applyCommand(world, { type: 'setTaxRate', rate: 99 });
    expect(world.taxRate).toBe(TAX.maxRate);
    expect(clampTaxRate(-3)).toBe(TAX.minRate);
  });

  it('lowers Demand and happiness above the neutral rate, and raises them below it', () => {
    const inputs = { population: 0, jobs: 0, commercialJobs: 0 };
    const neutral = targetDemand({ ...inputs, taxRate: TAX.neutralRate });
    const high = targetDemand({ ...inputs, taxRate: TAX.neutralRate + 5 });
    const low = targetDemand({ ...inputs, taxRate: TAX.neutralRate - 5 });
    for (const zone of ['residential', 'commercial', 'industrial'] as const) {
      expect(high[zone]).toBe(neutral[zone] - 5 * TAX.demandPerPoint);
      expect(low[zone]).toBe(neutral[zone] + 5 * TAX.demandPerPoint);
    }
    expect(taxDemand(TAX.neutralRate)).toBe(0);
    expect(taxHappiness(TAX.neutralRate + 4)).toBe(-4 * TAX.happinessPerPoint);

    const world = flatWorld(8);
    updateLayers(world);
    const calm = world.happiness[0]!;
    world.taxRate = TAX.maxRate;
    updateLayers(world);
    expect(world.happiness[0]).toBe(calm + taxHappiness(TAX.maxRate));
    expect(DEMAND.max).toBeGreaterThan(0);
  });
});
