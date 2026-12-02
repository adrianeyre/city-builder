/**
 * City links (PRD §4.2: "shareable city seed"): the URL parameters that found a city, written by
 * the new-city dialog and the Share button, and read back when the page opens. Pure, so it is
 * unit-tested.
 */
import { scenarioById } from '../data/scenarios';
import type { MapSize } from '../sim/balance';
import type { Seed } from '../sim/rng';
import { GameMode, NEW_CITY_OPTIONS, type CityOptions } from '../sim/world';

/** The settings a new city starts from (also what a shared link carries). */
export interface CitySetupParams {
  readonly seed: Seed;
  readonly size: MapSize;
  readonly mode: GameMode;
  readonly options: CityOptions;
  /** "Create City": lay a Planned city out on the map (ADR-0015). */
  readonly planned?: boolean;
}

/** URL search parameters for a new city or a shared link. */
export function setupParams(setup: CitySetupParams): Record<string, string> {
  return {
    seed: String(setup.seed),
    size: String(setup.size),
    mode: setup.mode === GameMode.Sandbox ? 'sandbox' : 'standard',
    disasters: setup.options.disasters ? '1' : '0',
    monster: setup.options.monster ? '1' : '0',
    // Only a Planned city says so, so older links read the same.
    ...(setup.planned === true && { planned: '1' }),
  };
}

/**
 * The mode, disaster options, Scenario and "Create City" in a link (defaults where a parameter is
 * missing). A Scenario is never planned.
 */
export function parseSetup(params: URLSearchParams): {
  mode: GameMode;
  options: CityOptions;
  scenario: string | null;
  planned: boolean;
} {
  const flag = (name: string, fallback: boolean): boolean =>
    params.has(name) ? params.get(name) === '1' : fallback;
  const scenario = params.get('scenario');
  const known = scenario && scenarioById(scenario) ? scenario : null;
  return {
    mode: params.get('mode') === 'sandbox' ? GameMode.Sandbox : GameMode.Standard,
    options: {
      disasters: flag('disasters', NEW_CITY_OPTIONS.disasters),
      monster: flag('monster', NEW_CITY_OPTIONS.monster),
    },
    scenario: known,
    planned: known === null && params.get('planned') === '1',
  };
}
