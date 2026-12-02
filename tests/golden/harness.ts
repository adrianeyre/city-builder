/**
 * Golden-seed regression harness (PRD §9): run a fixed Seed and Command list headlessly for N
 * Months, and record key metrics at checkpoints. The recorded metrics are compared with committed
 * snapshot files, so any change to simulation results must be deliberate: update them with
 * `pnpm golden:update` and review the diff.
 */
import { TICKS_PER_MONTH } from '../../src/sim/balance';
import type { Command } from '../../src/sim/commands';
import type { MapSize } from '../../src/sim/balance';
import { Simulation } from '../../src/sim/simulation';
import { generateWorld } from '../../src/sim/systems/terrain';
import { Density, hashWorld, type Budget, type World } from '../../src/sim/world';

/** Layers summed into each checkpoint. */
const LAYER_TOTALS = [
  'fireCover',
  'policeCover',
  'healthCover',
  'educationCover',
  'fireRisk',
  'crime',
  'pollution',
  'noise',
  'traffic',
  'landValue',
  'happiness',
  'ridership',
] as const;

function layerTotals(world: World): Record<(typeof LAYER_TOTALS)[number], number> {
  const totals = {} as Record<(typeof LAYER_TOTALS)[number], number>;
  for (const name of LAYER_TOTALS) {
    let sum = 0;
    for (const v of world[name]) sum += v;
    totals[name] = sum;
  }
  return totals;
}

export interface GoldenScenario {
  readonly name: string;
  readonly seed: number;
  readonly size: MapSize;
  /** Issued in order before the first Tick. */
  readonly commands: readonly Command[];
  /** Months after which metrics are recorded (ascending); the run ends at the last one. */
  readonly checkpoints: readonly number[];
}

export interface GoldenCheckpoint {
  readonly month: number;
  readonly tick: number;
  readonly population: number;
  readonly jobs: { readonly commercial: number; readonly industrial: number };
  readonly demand: {
    readonly residential: number;
    readonly commercial: number;
    readonly industrial: number;
  };
  readonly buildings: {
    readonly residential: number;
    readonly commercial: number;
    readonly industrial: number;
    readonly powerPlants: number;
    readonly waterPumps: number;
    readonly services: number;
    readonly leisureVenues: number;
    readonly stations: number;
    readonly airports: number;
  };
  /** Funds after the last Month's budget, and the upkeep due next Month. */
  readonly funds: number;
  readonly upkeep: number;
  /** The tax rate, the last Month's budget, and Months in debt. */
  readonly taxRate: number;
  readonly lastBudget: Budget;
  readonly monthsInDebt: number;
  /** Growable Buildings by level (1, 2, 3) and at high density. */
  readonly levels: { readonly small: number; readonly medium: number; readonly large: number };
  readonly highDensity: number;
  /** Totals of the Layers over every tile, so a change to any one of them shows by name. */
  readonly layers: Readonly<Record<(typeof LAYER_TOTALS)[number], number>>;
  /** Growable Buildings by Lot size: 1x1, 2x2, 3x3. */
  readonly lots: { readonly '1x1': number; readonly '2x2': number; readonly '3x3': number };
  readonly power: { readonly supply: number; readonly demand: number; readonly unserved: number };
  readonly water: { readonly supply: number; readonly demand: number; readonly unserved: number };
  /** Hash of the full world state, so changes no metric captures still show up. */
  readonly worldHash: string;
}

export interface GoldenResult {
  readonly scenario: string;
  readonly seed: number;
  readonly size: number;
  /** Tiles each Command changed: catches a Command silently becoming a no-op. */
  readonly commandEffects: readonly number[];
  readonly checkpoints: readonly GoldenCheckpoint[];
}

function levelCounts(world: World): Pick<GoldenCheckpoint, 'levels' | 'highDensity'> {
  const byLevel = [0, 0, 0, 0];
  let highDensity = 0;
  for (let i = 0; i < world.lot.length; i++) {
    if (world.lot[i] !== i + 1 || world.level[i] === 0) continue;
    byLevel[world.level[i]!] = byLevel[world.level[i]!]! + 1;
    if (world.density[i] === Density.High) highDensity += 1;
  }
  return { levels: { small: byLevel[1]!, medium: byLevel[2]!, large: byLevel[3]! }, highDensity };
}

export function runGolden(scenario: GoldenScenario): GoldenResult {
  const sim = new Simulation(generateWorld(scenario.seed, scenario.size));
  // Tiles each Command changed (a tax-rate change, which changes no tile, counts as one).
  const commandEffects = scenario.commands.map((command) => {
    const patch = sim.execute(command);
    return patch.indices.length || (patch.scalars ? 1 : 0);
  });
  const checkpoints: GoldenCheckpoint[] = [];
  let month = 0;
  for (const checkpoint of scenario.checkpoints) {
    while (month < checkpoint) {
      for (let t = 0; t < TICKS_PER_MONTH; t++) sim.tick();
      month += 1;
    }
    const s = sim.stats;
    checkpoints.push({
      month,
      tick: sim.world.tick,
      population: s.population,
      jobs: { commercial: s.commercialJobs, industrial: s.industrialJobs },
      demand: { ...s.demand },
      buildings: { ...s.buildings },
      funds: s.funds,
      upkeep: s.upkeep,
      taxRate: sim.world.taxRate,
      lastBudget: sim.world.lastBudget,
      monthsInDebt: sim.world.monthsInDebt,
      ...levelCounts(sim.world),
      layers: layerTotals(sim.world),
      lots: { '1x1': s.lotsBySize[1], '2x2': s.lotsBySize[2], '3x3': s.lotsBySize[3] },
      power: { ...s.utilities.power },
      water: { ...s.utilities.water },
      worldHash: hashWorld(sim.world).toString(16).padStart(8, '0'),
    });
  }
  return {
    scenario: scenario.name,
    seed: scenario.seed,
    size: scenario.size,
    commandEffects,
    checkpoints,
  };
}
