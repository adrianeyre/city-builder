/**
 * The soak test (PRD §8 M3 "Done when: a city can be grown, saved, reloaded and survives a
 * 30-minute soak test without drifting or crashing"; §9, §12).
 *
 * A scripted city is grown headlessly for the in-game time that `minutes` of real play at 4x
 * speed would cover. Two copies run side by side from the same Commands: one never stops, and the
 * other is saved and reloaded (through the full JSON save format) every `reloadEveryMonths`.
 * After every Month both are checked against the world's invariants, and their hashes must match:
 * a reloaded city carries on exactly as one that never stopped. Random disasters and the chaos
 * monster are on, so fires, floods, outages and rubble are soaked too.
 */
import { TICKS_PER_MONTH, TICKS_PER_SECOND_AT_1X, SPEED_MULTIPLIERS } from '../../src/sim/balance';
import type { Command } from '../../src/sim/commands';
import { Simulation } from '../../src/sim/simulation';
import { MONTHLY_SYSTEMS } from '../../src/sim/systems/monthly';
import { cityTotals, lotResidents } from '../../src/sim/systems/buildings';
import { generateWorld } from '../../src/sim/systems/terrain';
import {
  budgetValues,
  Density,
  hashWorld,
  isGrowable,
  LAYER_NAMES,
  MAX_LEVEL,
  MIN_LEVEL,
  Zone,
  type World,
} from '../../src/sim/world';
import { deserialiseSave, serialiseSave } from '../../src/save/snapshot';
import { GOLDEN_SCENARIOS } from '../golden/scenarios';

/** Ticks covered by `minutes` of real time at 4x speed. */
export function soakTicks(minutes: number): number {
  return Math.round(minutes * 60 * TICKS_PER_SECOND_AT_1X * SPEED_MULTIPLIERS['4x']);
}

/** Layers whose values are percentages (0 to 100). */
const PERCENT_LAYERS = [
  'fireCover',
  'policeCover',
  'healthCover',
  'educationCover',
  'fireRisk',
  'crime',
  'pollution',
  'noise',
  'happiness',
] as const;

/** Every broken invariant of the world, as plain-language problems (empty when sound). */
export function checkInvariants(world: World): string[] {
  const problems: string[] = [];
  const n = world.width * world.height;
  if (!Number.isSafeInteger(world.funds)) problems.push(`funds ${world.funds} is not an integer`);
  if (!Number.isSafeInteger(world.monthsInDebt) || world.monthsInDebt < 0)
    problems.push(`monthsInDebt ${world.monthsInDebt}`);
  if (!budgetValues(world.lastBudget).every((v) => Number.isSafeInteger(v) && v >= 0))
    problems.push('the last budget has a negative or non-integer figure');
  for (const name of LAYER_NAMES)
    if (world[name].length !== n) problems.push(`layer ${name} has the wrong length`);
  for (const name of PERCENT_LAYERS)
    for (let i = 0; i < n; i++)
      if (world[name][i]! > 100) {
        problems.push(`${name} is ${world[name][i]} at ${i}`);
        break;
      }
  let population = 0;
  for (let i = 0; i < n; i++) {
    const lot = world.lot[i]!;
    const kind = world.building[i]!;
    if ((lot === 0) !== (kind === 0)) {
      problems.push(`tile ${i} has lot ${lot} but building ${kind}`);
      continue;
    }
    if (world.density[i]! > Density.High)
      problems.push(`tile ${i} has density ${world.density[i]}`);
    if (lot === 0) {
      if (world.level[i] !== 0) problems.push(`empty tile ${i} has level ${world.level[i]}`);
      continue;
    }
    const origin = lot - 1;
    if (world.lot[origin] !== origin + 1 || world.building[origin] !== kind) {
      problems.push(`tile ${i} points at origin ${origin}, which is not its Lot`);
      continue;
    }
    const ox = origin % world.width;
    const oy = (origin - ox) / world.width;
    const x = i % world.width;
    const y = (i - x) / world.width;
    if (x - ox >= world.lotSize[origin]! || y - oy >= world.lotDepth[origin]! || x < ox || y < oy)
      problems.push(`tile ${i} lies outside its Lot`);
    const level = world.level[i]!;
    if (isGrowable(kind)) {
      if (level < MIN_LEVEL || level > MAX_LEVEL)
        problems.push(`Building at ${i} has level ${level}`);
      if (world.zone[i] !== kind) problems.push(`Building at ${i} is not on its own Zone`);
    } else if (level !== 0) problems.push(`placed Building at ${i} has level ${level}`);
    if (i === origin) population += lotResidents(world, origin);
  }
  const totals = cityTotals(world);
  if (totals.population !== population)
    problems.push(`population ${totals.population} does not match the map (${population})`);
  return problems;
}

/** The scripted city: the serviced lakeside town, plus yearly player-like changes. */
const SCENARIO = GOLDEN_SCENARIOS.find((s) => s.name === 'serviced-town')!;

/**
 * What the player does at the start of each in-game year: taxes up and down, zones repainted, and
 * anything a disaster wrecked rebuilt (the town's own Commands again: whatever still stands is
 * left as it is, so only the missing parts are built).
 */
export function yearlyCommands(year: number): Command[] {
  const taxRate = 10 + (year % 4);
  const density = year % 2 === 0 ? Density.Low : Density.High;
  return [
    ...SCENARIO.commands.filter((c) => c.type !== 'paintZone' && c.type !== 'setTaxRate'),
    { type: 'setTaxRate', rate: taxRate },
    {
      type: 'paintZone',
      from: { x: 16, y: 35 },
      to: { x: 40, y: 39 },
      zone: Zone.Residential,
      density,
    },
    { type: 'placeRoad', from: { x: 14, y: 40 }, to: { x: 42, y: 40 } },
  ];
}

export interface SoakResult {
  readonly ticks: number;
  readonly months: number;
  readonly reloads: number;
  readonly problems: readonly string[];
  /** First Month at which the reloaded copy's hash differed, or null. */
  readonly driftedAtMonth: number | null;
  /** Mean and worst Tick time of the continuous copy, in milliseconds. */
  readonly meanTickMs: number;
  readonly worstTickMs: number;
  readonly population: number;
  readonly funds: number;
  /** Months the city spent in debt, and whether it went bankrupt. */
  readonly monthsInDebt: number;
  readonly bankrupt: boolean;
  /** Disasters that struck during the run. */
  readonly disasters: number;
}

export interface SoakOptions {
  readonly minutes: number;
  readonly reloadEveryMonths: number;
}

function reload(sim: Simulation): Simulation {
  return new Simulation(deserialiseSave(serialiseSave(sim.world)), MONTHLY_SYSTEMS, {
    fresh: false,
  });
}

export function runSoak({ minutes, reloadEveryMonths }: SoakOptions): SoakResult {
  const ticks = soakTicks(minutes);
  // Random disasters and the chaos monster are on, so they are soaked too (M5).
  const world = (): World => {
    const w = generateWorld(SCENARIO.seed, SCENARIO.size);
    w.options = { disasters: true, monster: true };
    return w;
  };
  const steady = new Simulation(world());
  let reloaded = new Simulation(world());
  for (const command of SCENARIO.commands) {
    steady.execute(command);
    reloaded.execute(command);
  }
  const problems: string[] = [];
  let driftedAtMonth: number | null = null;
  let reloads = 0;
  let totalMs = 0;
  let worstMs = 0;
  let monthsInDebt = 0;
  for (let t = 1; t <= ticks; t++) {
    const month = Math.floor((t - 1) / TICKS_PER_MONTH);
    // Each in-game year starts with the player's changes, on both copies.
    if ((t - 1) % (TICKS_PER_MONTH * 12) === 0 && t > 1) {
      for (const command of yearlyCommands(month / 12)) {
        steady.execute(command);
        reloaded.execute(command);
      }
    }
    const start = performance.now();
    const result = steady.tick();
    const elapsed = performance.now() - start;
    totalMs += elapsed;
    if (elapsed > worstMs) worstMs = elapsed;
    reloaded.tick();
    if (!result.monthEnded) continue;
    const monthsDone = month + 1;
    if (steady.world.funds < 0) monthsInDebt += 1;
    for (const problem of checkInvariants(steady.world))
      if (problems.length < 20) problems.push(`month ${monthsDone}: ${problem}`);
    if (monthsDone % reloadEveryMonths === 0) {
      reloaded = reload(reloaded);
      reloads += 1;
    }
    if (driftedAtMonth === null && hashWorld(steady.world) !== hashWorld(reloaded.world))
      driftedAtMonth = monthsDone;
  }
  return {
    ticks,
    months: Math.floor(ticks / TICKS_PER_MONTH),
    reloads,
    problems,
    driftedAtMonth,
    meanTickMs: totalMs / ticks,
    worstTickMs: worstMs,
    population: steady.stats.population,
    funds: steady.world.funds,
    monthsInDebt,
    bankrupt: steady.bankrupt,
    disasters: steady.world.nextDisasterId - 1,
  };
}
