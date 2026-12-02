/**
 * The balance pass's scripted player (PRD §10: "balance feels bad"; M6 "balance pass on
 * balance.ts"). On a flat 96x96 map with a lake down the west edge, the player lays a street grid
 * block by block, zones it (homes nearest the lake, shops in the middle, industry to the east),
 * adds pumps and power plants as the city needs them, and places services as it grows, much as a
 * sensible new player would. Every step is a Command, so it runs headless and deterministically.
 */
import { canPlaceBuilding, type Command } from '../../src/sim/commands';
import { TICKS_PER_MONTH } from '../../src/sim/balance';
import { Simulation } from '../../src/sim/simulation';
import { BuildingKind, Density, Zone, type World } from '../../src/sim/world';
import { addWater, flatWorld } from '../sim/helpers';

export const BALANCE_SIZE = 96;
/** The grid: streets every `BLOCK` tiles. */
const BLOCK = 8;

const at = (x: number, y: number) => ({ x, y });

export function balanceWorld(seed = 1): World {
  const world = flatWorld(BALANCE_SIZE, BALANCE_SIZE, seed);
  addWater(world, 0, 0, 2, BALANCE_SIZE - 1);
  return world;
}

/**
 * The Commands for growth stage `stage` (0, 1, 2, ...): one more band of the grid, `BLOCK` rows
 * deep, zoned and supplied. Stage 0 is the starter town.
 */
export function stageCommands(stage: number, dense = false): Command[] {
  const y0 = 4 + stage * BLOCK;
  const y1 = y0 + BLOCK;
  if (y1 >= BALANCE_SIZE - 2) return [];
  const density = dense ? Density.High : Density.Low;
  const commands: Command[] = [
    // Streets: the band's top and bottom, and cross streets every block.
    { type: 'placeRoad', from: at(4, y0), to: at(BALANCE_SIZE - 2, y0) },
    { type: 'placeRoad', from: at(4, y1), to: at(BALANCE_SIZE - 2, y1) },
  ];
  for (let x = 4; x < BALANCE_SIZE - 1; x += BLOCK)
    commands.push({ type: 'placeRoad', from: at(x, y0), to: at(x, y1) });
  // Water from the lake, and power along the streets.
  commands.push({ type: 'placeBuilding', kind: 'waterPump', at: at(3, y0 + 2) });
  commands.push({ type: 'placeBuilding', kind: 'waterPump', at: at(3, y0 + 5) });
  // Power lines along every street of the band (they share the road tiles).
  commands.push({ type: 'placePowerLine', from: at(4, y0), to: at(BALANCE_SIZE - 2, y0) });
  commands.push({ type: 'placePowerLine', from: at(4, y1), to: at(BALANCE_SIZE - 2, y1) });
  for (let x = 4; x < BALANCE_SIZE - 1; x += BLOCK)
    commands.push({ type: 'placePowerLine', from: at(x, y0), to: at(x, y1) });
  commands.push({ type: 'placeBuilding', kind: 'powerPlant', at: at(BALANCE_SIZE - 3, y0 + 1) });
  // Zones in each block: homes west, shops in the middle, industry east (beyond the plant's smoke).
  for (let x = 4; x + BLOCK < BALANCE_SIZE - 1; x += BLOCK) {
    const zone = x < 40 ? Zone.Residential : x < 64 ? Zone.Commercial : Zone.Industrial;
    commands.push({
      type: 'paintZone',
      from: at(x + 1, y0 + 1),
      to: at(x + BLOCK - 1, y1 - 1),
      zone,
      density: zone === Zone.Industrial ? Density.Low : density,
    });
  }
  // Services in the band, beside a street, as a player adds them when the city spreads.
  const services = [
    { kind: 'fireStation', at: at(21, y0 + 1) },
    { kind: 'policeStation', at: at(45, y0 + 1) },
    { kind: 'clinic', at: at(29, y0 + 1) },
    { kind: 'school', at: at(13, y0 + 1) },
  ] as const;
  for (const s of services) commands.push({ type: 'placeBuilding', kind: s.kind, at: s.at });
  if (stage % 2 === 1)
    commands.push({ type: 'placeBuilding', kind: 'smallPark', at: at(6, y0 + 6) });
  return commands;
}

export interface BalanceYear {
  readonly year: number;
  readonly population: number;
  readonly jobs: number;
  readonly funds: number;
  /** Last Month's income minus expenses. */
  readonly net: number;
  readonly happiness: number;
  readonly monthsInDebt: number;
}

/**
 * What a player does when the power or water warning comes up: another plant on the east edge, or
 * another pump on the lake shore, wherever one fits next to the network.
 */
export function supplyCommands(sim: Simulation): Command[] {
  const { power, water } = sim.stats.utilities;
  const out: Command[] = [];
  const world = sim.world;
  if (power.demand * 100 > power.supply * 85) {
    // Beside the network: a footprint that touches a power line or another plant.
    const conducts = (x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= BALANCE_SIZE || y >= BALANCE_SIZE) return false;
      const i = y * BALANCE_SIZE + x;
      return world.powerLine[i] === 1 || world.building[i] === BuildingKind.PowerPlant;
    };
    search: for (let y = 1; y < BALANCE_SIZE - 2; y++)
      for (let x = BALANCE_SIZE - 3; x > BALANCE_SIZE - 24; x--) {
        const spot = at(x, y);
        if (!canPlaceBuilding(world, 'powerPlant', spot)) continue;
        const edge = [
          [x - 1, y],
          [x - 1, y + 1],
          [x + 2, y],
          [x + 2, y + 1],
          [x, y - 1],
          [x + 1, y - 1],
          [x, y + 2],
          [x + 1, y + 2],
        ] as const;
        if (!edge.some(([ex, ey]) => conducts(ex, ey))) continue;
        out.push({ type: 'placeBuilding', kind: 'powerPlant', at: spot });
        break search;
      }
  }
  if (water.demand * 100 > water.supply * 85)
    for (let y = 1; y < BALANCE_SIZE - 1; y++) {
      const spot = at(3, y);
      if (canPlaceBuilding(world, 'waterPump', spot)) {
        out.push({ type: 'placeBuilding', kind: 'waterPump', at: spot });
        break;
      }
    }
  return out;
}

/** The player's state as the balance city grows: the Simulation and how many bands it has. */
export interface BalanceCity {
  readonly sim: Simulation;
  stage: number;
}

/** A month of the scripted player: run the Month, answer supply warnings, grow when full. */
export function playMonth(city: BalanceCity): void {
  const { sim } = city;
  for (let t = 0; t < TICKS_PER_MONTH; t++) sim.tick();
  for (const command of supplyCommands(sim)) sim.execute(command);
  // Grow when the newest band is mostly built and there is money for it.
  const s = sim.stats;
  const zonedTiles = 9 * (BLOCK - 1) * (BLOCK - 1) * (city.stage + 1);
  const builtTiles = s.lotsBySize[1] + 4 * s.lotsBySize[2] + 9 * s.lotsBySize[3];
  if (builtTiles * 100 >= zonedTiles * 60 && sim.world.funds > 15_000) {
    city.stage += 1;
    for (const command of stageCommands(city.stage, city.stage >= 3)) sim.execute(command);
  }
}

/** A new balance city with its starter town. */
export function foundBalanceCity(seed = 1): BalanceCity {
  const sim = new Simulation(balanceWorld(seed));
  for (const command of stageCommands(0)) sim.execute(command);
  return { sim, stage: 0 };
}

/** The year-end figures of a balance city. */
export function yearFigures(city: BalanceCity, year: number): BalanceYear {
  const { sim } = city;
  const s = sim.stats;
  const b = sim.world.lastBudget;
  const income = b.income.residential + b.income.commercial + b.income.industrial;
  const expenses = Object.values(b.expenses).reduce((a, v) => a + v, 0);
  return {
    year,
    population: s.population,
    jobs: s.jobs,
    funds: sim.world.funds,
    net: income - expenses,
    happiness: s.residentHappiness,
    monthsInDebt: sim.world.monthsInDebt,
  };
}

/** Plays the balance city for `years`, returning each year's figures. */
export function playBalanceCity(years: number, seed = 1): BalanceYear[] {
  const city = foundBalanceCity(seed);
  const out: BalanceYear[] = [];
  for (let year = 1; year <= years; year++) {
    for (let month = 0; month < 12; month++) playMonth(city);
    out.push(yearFigures(city, year));
  }
  return out;
}

/**
 * How the player recovers from a disaster: bulldoze the rubble (so the city can rebuild at once),
 * repair a failed plant, and rebuild whatever was wrecked from the bands built so far.
 */
export function recoveryCommands(city: BalanceCity): Command[] {
  const world = city.sim.world;
  const out: Command[] = [];
  for (let i = 0; i < world.building.length; i++) {
    const x = i % BALANCE_SIZE;
    const y = (i - x) / BALANCE_SIZE;
    if (world.building[i] === BuildingKind.Rubble)
      out.push({ type: 'bulldoze', from: at(x, y), to: at(x, y) });
    else if (world.outage[i] === 1 && world.lot[i] === i + 1)
      out.push({ type: 'repairPlant', at: at(x, y) });
  }
  for (let stage = 0; stage <= city.stage; stage++)
    out.push(...stageCommands(stage, stage >= 3).filter((c) => c.type !== 'paintZone'));
  return out;
}
