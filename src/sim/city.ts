/**
 * Founding a city (the new-city dialog and the scenario picker): a generated map plus the game
 * mode and options, or a Scenario's fixed map, funds and goals. A free city can be a Planned city,
 * laid out from the Seed as it is founded (ADR-0015).
 */
import { scenarioById } from '../data/scenarios';
import { ECONOMY, PLANNED, type MapSize } from './balance';
import { layOutPlannedCity } from './planned';
import type { Seed } from './rng';
import { cityTotals } from './systems/buildings';
import { generateWorld } from './systems/terrain';
import { GameMode, NEW_CITY_OPTIONS, type CityOptions, type World } from './world';

export interface CitySetup {
  readonly seed: Seed;
  readonly size: MapSize;
  readonly mode?: GameMode;
  readonly options?: CityOptions;
  /** A Scenario id: its seed, size, funds and disasters replace the ones above. */
  readonly scenario?: string;
  /** "Create City": lay a Planned city out on the map (ignored for a Scenario). */
  readonly planned?: boolean;
}

/**
 * Starting funds of a Planned city in Standard mode: enough to pay its monthly upkeep for
 * `PLANNED.fundedMonths` with no tax income, and never less than the usual starting funds.
 */
export function plannedFunds(world: World): number {
  return Math.max(PLANNED.fundedMonths * cityTotals(world).upkeep, ECONOMY.startingFunds);
}

/** A new city for the setup. Throws for an unknown Scenario. */
export function foundCity(setup: CitySetup): World {
  if (setup.scenario !== undefined) {
    const scenario = scenarioById(setup.scenario);
    if (!scenario) throw new Error(`Unknown scenario ${setup.scenario}`);
    const world = generateWorld(scenario.seed, scenario.size);
    world.mode = GameMode.Standard;
    world.funds = scenario.startingFunds;
    world.options = { disasters: scenario.randomDisasters, monster: false };
    world.scenario = { id: scenario.id, status: 'active', endedAtMonth: 0 };
    return world;
  }
  const world = generateWorld(setup.seed, setup.size);
  world.mode = setup.mode ?? GameMode.Standard;
  world.options = { ...(setup.options ?? NEW_CITY_OPTIONS) };
  if (setup.planned) {
    layOutPlannedCity(world);
    if (world.mode === GameMode.Standard) world.funds = plannedFunds(world);
  }
  return world;
}
