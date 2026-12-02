/**
 * Service buildings (#33 framework; #34 fire station, #35 police station, #36 clinic, #37 hospital,
 * #38 school): data, placement, Coverage and capacity, upkeep and the Layers they change.
 */
import { describe, expect, it } from 'vitest';
import { SERVICE_IDS, SERVICE_TYPES, type ServiceType } from '../../src/data/services';
import { validateAllData, validateServiceTypes } from '../../src/data/validate';
import { SERVICES } from '../../src/sim/balance';
import { applyCommand, placementProblem } from '../../src/sim/commands';
import { footprintOf, PLACEABLE_KINDS, upkeepOf } from '../../src/sim/placeables';
import { Simulation } from '../../src/sim/simulation';
import { cityTotals } from '../../src/sim/systems/buildings';
import { baseCrime, baseFireRisk, updateLayers } from '../../src/sim/systems/layers';
import { settleBudget } from '../../src/sim/systems/monthly';
import { budgetExpenses, budgetIncome } from '../../src/sim/world';
import {
  forEachInRange,
  LOAD_SCALE,
  serviceStrength,
  updateServices,
} from '../../src/sim/systems/services';
import { BuildingKind, cloneWorld, tileIndex, worldsEqual, type World } from '../../src/sim/world';
import { addLot, addWater, flatWorld, runMonths } from './helpers';

const at = (world: World, x: number, y: number): number => tileIndex(world, x, y);

/** A flat world with a road along row 10, all the way across. */
function roadWorld(size = 48): World {
  const world = flatWorld(size);
  applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 10 }, to: { x: size - 1, y: 10 } });
  return world;
}

/** Where each Service building goes in a row along the road at y = 10: one tile apart. */
function serviceRow(x0 = 2): Map<(typeof SERVICE_IDS)[number], number> {
  const row = new Map<(typeof SERVICE_IDS)[number], number>();
  let x = x0;
  for (const id of SERVICE_IDS) {
    row.set(id, x);
    x += SERVICE_TYPES[id].footprint.w + 1;
  }
  return row;
}
/** A road long enough for the whole row. */
const ROW_WORLD = 136;

/** Places a Service building with a Command and returns its Lot origin. */
function place(world: World, kind: keyof typeof PLACEABLE_KINDS, x: number, y: number): number {
  const patch = applyCommand(world, { type: 'placeBuilding', kind, at: { x, y } });
  expect(patch.indices.length, `${kind} at ${x},${y}`).toBeGreaterThan(0);
  return at(world, x, y);
}

/** Fills a rectangle with 1x1 homes (10 residents each). */
function homes(world: World, x0: number, y0: number, x1: number, y1: number): number {
  let count = 0;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      addLot(world, x, y, 1, BuildingKind.Residential);
      count += 1;
    }
  return count;
}

describe('service types are data (#33)', () => {
  it('defines every service with a footprint, range, capacity, cost and upkeep', () => {
    expect(SERVICE_IDS.slice(0, 5)).toEqual([
      'fireStation',
      'policeStation',
      'clinic',
      'hospital',
      'school',
    ]);
    expect(SERVICE_IDS).toHaveLength(29);
    for (const id of SERVICE_IDS) {
      const type = SERVICE_TYPES[id];
      expect(type.range, id).toBeGreaterThan(0);
      expect(type.capacity, id).toBeGreaterThan(0);
      expect(type.upkeep, id).toBeGreaterThan(0);
      expect(type.cost, id).toBeGreaterThan(0);
    }
    expect(validateAllData()).toEqual([]);
  });

  it('rejects bad values at build time', () => {
    const broken: Record<string, ServiceType> = {
      ...SERVICE_TYPES,
      clinic: { ...SERVICE_TYPES.clinic, range: 0, footprint: { w: 2, h: 0 }, upkeep: -5 },
      hospital: { ...SERVICE_TYPES.hospital, id: 'clinic', capacity: 1.5 },
    };
    const errors = validateServiceTypes(broken);
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('services.clinic.range'),
        expect.stringContaining('services.clinic.footprint.h'),
        expect.stringContaining('services.clinic.upkeep'),
        expect.stringContaining('services.hospital.id'),
        expect.stringContaining('services.hospital.capacity'),
      ]),
    );
    const { school: _school, ...missing } = SERVICE_TYPES;
    expect(validateServiceTypes(missing)).toContain('Service type school is not defined');
  });

  it('has a clinic that is smaller and cheaper than the hospital, with a shorter range (#36, #37)', () => {
    const { clinic, hospital } = SERVICE_TYPES;
    expect(clinic.range).toBeLessThan(hospital.range);
    expect(clinic.capacity).toBeLessThan(hospital.capacity);
    expect(clinic.cost).toBeLessThan(hospital.cost);
    expect(clinic.upkeep).toBeLessThan(hospital.upkeep);
    expect(clinic.footprint.w * clinic.footprint.h).toBeLessThan(
      hospital.footprint.w * hospital.footprint.h,
    );
  });
});

describe('placement (#33)', () => {
  it('needs a road along one side, and explains why not', () => {
    const world = roadWorld();
    expect(placementProblem(world, 'fireStation', { x: 5, y: 2 })).toBe(
      'Needs a road along one side',
    );
    // A road diagonally off a corner does not count.
    applyCommand(world, { type: 'placeRoad', from: { x: 7, y: 1 }, to: { x: 7, y: 1 } });
    expect(placementProblem(world, 'fireStation', { x: 5, y: 2 })).toBe(
      'Needs a road along one side',
    );
    for (const id of SERVICE_IDS) {
      const { h } = SERVICE_TYPES[id].footprint;
      expect(placementProblem(world, id, { x: 20, y: 10 - h }), id).toBeNull();
      expect(placementProblem(world, id, { x: 20, y: 11 }), id).toBeNull();
    }
    expect(placementProblem(world, 'school', { x: 20, y: 9 })).toBe(
      'Clear the road, rail or power line first',
    );
  });

  it('places the whole footprint as one Lot, and bulldozing any tile removes it', () => {
    const world = roadWorld();
    const origin = place(world, 'hospital', 4, 6);
    for (let y = 6; y < 10; y++)
      for (let x = 4; x < 8; x++) {
        expect(world.building[at(world, x, y)]).toBe(BuildingKind.Hospital);
        expect(world.lot[at(world, x, y)]).toBe(origin + 1);
      }
    expect(world.lotSize[origin]).toBe(4);
    expect(world.lotDepth[origin]).toBe(4);
    applyCommand(world, { type: 'bulldoze', from: { x: 7, y: 9 }, to: { x: 7, y: 9 } });
    expect(world.building.every((k) => k === BuildingKind.None)).toBe(true);
  });

  it('is undone exactly', () => {
    const sim = new Simulation(roadWorld(ROW_WORLD));
    sim.world.funds = 1_000_000;
    const before = cloneWorld(sim.world);
    const row = serviceRow();
    for (const id of SERVICE_IDS)
      sim.execute({
        type: 'placeBuilding',
        kind: id,
        at: { x: row.get(id)!, y: 11 },
      });
    while (sim.undo());
    expect(worldsEqual(sim.world, before)).toBe(true);
  });
});

describe('coverage and capacity (#33)', () => {
  it('reaches every tile within range of the footprint, by straight-line distance', () => {
    const world = flatWorld(40);
    const reached = new Set<number>();
    forEachInRange(world, 10, 10, 11, 11, 3, (i) => reached.add(i));
    expect(reached.has(at(world, 14, 10))).toBe(true); // 3 to the right
    expect(reached.has(at(world, 15, 10))).toBe(false); // 4 to the right
    expect(reached.has(at(world, 13, 13))).toBe(true); // 2 and 2: 8 <= 9
    expect(reached.has(at(world, 14, 14))).toBe(false); // 3 and 3: 18 > 9
    expect(reached.has(at(world, 10, 10))).toBe(true); // inside
  });

  it('serves the residents in range at full strength while within capacity', () => {
    const world = roadWorld();
    const origin = place(world, 'clinic', 10, 8);
    const count = homes(world, 12, 4, 15, 7); // 16 homes, 160 residents, within range 10
    const [result] = updateServices(world);
    expect(result!.load).toBe(count * 10 * LOAD_SCALE);
    expect(world.serviceLoad[origin]).toBe(count * 10 * LOAD_SCALE);
    expect(result!.strength).toBe(100);
    expect(world.healthCover[at(world, 12, 4)]).toBe(100);
    expect(world.healthCover[at(world, 30, 30)]).toBe(0); // out of range
  });

  it('weakens in proportion when the residents in range exceed its capacity', () => {
    const world = roadWorld();
    place(world, 'clinic', 10, 8);
    // The clinic serves 800 residents; fill its range with 1,280 of them.
    homes(world, 5, 0, 16, 7); // 960 residents, all within range
    const residents = cityTotals(world).population;
    expect(residents).toBeGreaterThan(800);
    const [result] = updateServices(world);
    expect(result!.load).toBe(residents * LOAD_SCALE);
    const expected = Math.floor((800 * LOAD_SCALE * 100) / (residents * LOAD_SCALE));
    expect(result!.strength).toBe(expected);
    expect(result!.strength).toBeLessThan(100);
    expect(world.healthCover[at(world, 12, 4)]).toBe(expected);
    expect(serviceStrength(1600 * LOAD_SCALE, 800)).toBe(50);
    expect(serviceStrength(800 * LOAD_SCALE, 800)).toBe(100);
    expect(serviceStrength(3 * 800 * LOAD_SCALE, 800)).toBe(33);
  });

  it('does not work without a road along one side', () => {
    const world = roadWorld();
    const origin = place(world, 'fireStation', 10, 8);
    homes(world, 12, 4, 13, 5);
    applyCommand(world, { type: 'bulldoze', from: { x: 0, y: 10 }, to: { x: 47, y: 10 } });
    const [result] = updateServices(world);
    expect(result!.operating).toBe(false);
    expect(result!.strength).toBe(0);
    expect(world.serviceLoad[origin]).toBe(0);
    expect(world.fireCover.every((v) => v === 0)).toBe(true);
  });

  it('shares residents between overlapping buildings of a category, never counting them twice', () => {
    const world = roadWorld();
    const a = place(world, 'policeStation', 10, 8);
    const b = place(world, 'policeStation', 14, 8);
    const count = homes(world, 12, 4, 13, 7); // reached by both
    updateServices(world);
    expect(world.serviceLoad[a]! + world.serviceLoad[b]!).toBe(count * 10 * LOAD_SCALE);
    expect(world.serviceLoad[a]).toBe(world.serviceLoad[b]);
    expect(world.policeCover[at(world, 12, 4)]).toBe(100);
  });
});

describe('upkeep (#33)', () => {
  it('is charged at every Month boundary for every Service building', () => {
    const sim = new Simulation(roadWorld(ROW_WORLD));
    sim.world.funds = 1_000_000;
    const row = serviceRow();
    for (const id of SERVICE_IDS)
      sim.execute({
        type: 'placeBuilding',
        kind: id,
        at: { x: row.get(id)!, y: 11 },
      });
    const upkeep = SERVICE_IDS.reduce((sum, id) => sum + SERVICE_TYPES[id].upkeep, 0);
    expect(cityTotals(sim.world).budget.expenses.services).toBe(upkeep);
    let funds = sim.world.funds;
    for (let month = 0; month < 3; month++) {
      runMonths(sim, 1);
      const { lastBudget } = sim.world;
      expect(lastBudget.expenses.services).toBe(upkeep);
      expect(sim.world.funds).toBe(funds + budgetIncome(lastBudget) - budgetExpenses(lastBudget));
      funds = sim.world.funds;
    }
    expect(sim.stats.funds).toBe(funds);
    // Nothing is charged part-way through a Month.
    sim.tick();
    expect(sim.world.funds).toBe(funds);
  });

  it('comes from the data', () => {
    for (const id of SERVICE_IDS)
      expect(upkeepOf(PLACEABLE_KINDS[id])).toBe(SERVICE_TYPES[id].upkeep);
    const world = roadWorld();
    place(world, 'hospital', 4, 6);
    const funds = world.funds;
    const budget = settleBudget(world);
    expect(budget.expenses.services).toBe(SERVICE_TYPES.hospital.upkeep);
    expect(world.funds).toBe(funds + budgetIncome(budget) - budgetExpenses(budget));
  });
});

/** Layer value at (x, y) before and after a Service building of `kind` is placed nearby. */
function layerEffect(
  kind: keyof typeof PLACEABLE_KINDS,
  layer: 'fireRisk' | 'crime' | 'happiness' | 'landValue',
  setup: (world: World) => void = () => {},
): { before: number; after: number; world: World } {
  const world = roadWorld();
  homes(world, 12, 4, 15, 7);
  addLot(world, 17, 4, 3, BuildingKind.Industrial);
  setup(world);
  updateServices(world);
  updateLayers(world);
  const probe = at(world, 13, 5);
  const before = world[layer][probe]!;
  place(world, kind, 7, 10 - footprintOf(kind).h);
  updateServices(world);
  updateLayers(world);
  return { before, after: world[layer][probe]!, world };
}

describe('fire station (#34)', () => {
  it('lowers fire risk within its Coverage, and not outside it', () => {
    const { before, after, world } = layerEffect('fireStation', 'fireRisk');
    expect(before).toBe(baseFireRisk(world, at(world, 13, 5)));
    expect(after).toBe(Math.floor((before * (100 - SERVICES.fireRiskReductionPercent)) / 100));
    expect(after).toBeLessThan(before);
    // Industry far away keeps its full risk.
    const far = roadWorld();
    addLot(far, 40, 40, 1, BuildingKind.Industrial);
    place(far, 'fireStation', 2, 8);
    updateServices(far);
    updateLayers(far);
    expect(far.fireRisk[at(far, 40, 40)]).toBe(baseFireRisk(far, at(far, 40, 40)));
  });
});

describe('police station (#35)', () => {
  it('lowers crime within its Coverage', () => {
    const { before, after, world } = layerEffect('policeStation', 'crime');
    expect(before).toBe(baseCrime(world, at(world, 13, 5)));
    expect(after).toBe(Math.floor((before * (100 - SERVICES.crimeReductionPercent)) / 100));
  });
});

describe('clinic (#36) and hospital (#37)', () => {
  it('health Coverage from a clinic raises happiness', () => {
    const { before, after } = layerEffect('clinic', 'happiness');
    expect(after).toBeGreaterThan(before);
    expect(after - before).toBeGreaterThanOrEqual(SERVICES.healthHappiness);
  });

  it('health Coverage offsets the happiness cost of air pollution', () => {
    // The probe sits right next to a factory, so it is polluted.
    const { before, after, world } = layerEffect('clinic', 'happiness');
    expect(world.pollution[at(world, 13, 5)]).toBeGreaterThan(0);
    const clean = layerEffect('clinic', 'happiness', (w) => {
      // Remove the factory: no pollution, so health only adds its flat bonus.
      for (let y = 4; y < 7; y++)
        for (let x = 17; x < 20; x++) {
          const i = at(w, x, y);
          w.building[i] = 0;
          w.lot[i] = 0;
          w.lotSize[i] = 0;
          w.lotDepth[i] = 0;
        }
    });
    expect(after - before).toBeGreaterThan(clean.after - clean.before);
  });

  it('hospital Coverage, capacity and upkeep come from the data', () => {
    const world = roadWorld(64);
    const origin = place(world, 'hospital', 30, 6);
    const [result] = updateServices(world);
    expect(result!.capacity).toBe(SERVICE_TYPES.hospital.capacity);
    expect(world.healthCover[at(world, 30 + 3 + 24, 9)]).toBe(100); // exactly at range
    expect(world.healthCover[at(world, 30 + 3 + 25, 9)]).toBe(0);
    expect(upkeepOf(world.building[origin]!)).toBe(SERVICE_TYPES.hospital.upkeep);
  });

  it('clinic and hospital Coverage combine without double counting', () => {
    const world = roadWorld();
    const clinic = place(world, 'clinic', 10, 8);
    const hospital = place(world, 'hospital', 14, 6);
    const count = homes(world, 11, 4, 13, 5); // reached by both
    updateServices(world);
    // Every resident counts once in total, half against each building.
    expect(world.serviceLoad[clinic]! + world.serviceLoad[hospital]!).toBe(count * 10 * LOAD_SCALE);
    // Both at full strength: health Coverage is 100, not 200.
    expect(world.healthCover[at(world, 12, 4)]).toBe(100);
    updateLayers(world);
    const both = world.happiness[at(world, 12, 4)]!;
    const alone = roadWorld();
    place(alone, 'hospital', 14, 6);
    homes(alone, 11, 4, 13, 5);
    updateServices(alone);
    updateLayers(alone);
    expect(both).toBe(alone.happiness[at(alone, 12, 4)]);
  });
});

describe('school (#38)', () => {
  it('education Coverage raises land value', () => {
    const { before, after } = layerEffect('school', 'landValue');
    expect(after - before).toBe(SERVICES.educationLandValue);
  });

  it('water views raise land value too, and water tiles have none', () => {
    const world = roadWorld();
    addWater(world, 0, 0, 3, 3);
    updateServices(world);
    updateLayers(world);
    expect(world.landValue[at(world, 0, 0)]).toBe(0);
    expect(world.landValue[at(world, 5, 1)]).toBeGreaterThan(world.landValue[at(world, 30, 30)]!);
  });
});

describe('measurable outcomes (epic #6)', () => {
  it('a serviced town is safer and happier than the same town without services', () => {
    const run = (withServices: boolean): World => {
      const world = roadWorld(48);
      homes(world, 4, 4, 30, 9);
      addLot(world, 32, 4, 3, BuildingKind.Industrial);
      const sim = new Simulation(world);
      if (withServices)
        for (const id of SERVICE_IDS)
          sim.execute({
            type: 'placeBuilding',
            kind: id,
            at: { x: 2 + SERVICE_IDS.indexOf(id) * 8, y: 11 },
          });
      runMonths(sim, 1);
      return sim.world;
    };
    const sum = (w: World, layer: 'crime' | 'fireRisk' | 'happiness' | 'landValue'): number =>
      w[layer].reduce((s, v) => s + v, 0);
    const plain = run(false);
    const served = run(true);
    expect(sum(served, 'crime')).toBeLessThan(sum(plain, 'crime'));
    expect(sum(served, 'fireRisk')).toBeLessThan(sum(plain, 'fireRisk'));
    expect(sum(served, 'happiness')).toBeGreaterThan(sum(plain, 'happiness'));
    expect(sum(served, 'landValue')).toBeGreaterThan(sum(plain, 'landValue'));
  });
});
