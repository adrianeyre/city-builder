/**
 * Notifications (PRD §4.1 UI, §7 Feedback: "every failure state surfaces a plain-language
 * notification with a 'show me' button"). At each Month boundary the simulation looks at the city
 * and reports problems and milestones as data. A notification about a place carries a tile, so
 * the HUD can jump the camera there.
 *
 * Each condition has a key. A notification is raised when its key becomes active, and not again
 * while the condition lasts, so the feed is not flooded every Month. The bankruptcy countdown is
 * the exception: its key changes every Month, because the Months left are the news.
 */
import { LEISURE_IDS, LEISURE_TYPES } from '../../data/leisure';
import { PARK_IDS, PARK_TYPES } from '../../data/parks';
import { scenarioById } from '../../data/scenarios';
import { AIRPORT_TYPE } from '../../data/transport';
import { BANKRUPTCY, NOTIFICATIONS } from '../balance';
import { isBankrupt } from '../commands';
import { serviceTypeOf } from '../placeables';
import {
  budgetExpenses,
  budgetIncome,
  isGrowable,
  tilePos,
  type TilePos,
  type World,
} from '../world';
import type { CityTotals } from './buildings';
import type { GrowthReport } from './growth';
import { LOAD_SCALE } from './services';
import type { UtilityStats } from './utilities';

/** How serious a notification is: a milestone, a problem, or a threat to the city. */
export type Severity = 'info' | 'warning' | 'danger';

export interface Notification {
  /** Unique within a Simulation, increasing. */
  readonly id: number;
  /** The Tick it was raised on. */
  readonly tick: number;
  /** The condition it reports, for example `power` or `unlock:airport`. */
  readonly key: string;
  readonly severity: Severity;
  readonly message: string;
  /** Where the problem is, for the "Show me" button; null for city-wide news. */
  readonly tile: TilePos | null;
}

/** A condition found on the map: raised as a Notification when its key becomes active. */
export interface Finding {
  readonly key: string;
  readonly severity: Severity;
  readonly message: string;
  readonly tile: number;
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`;
}

/** The first growable Building's origin for which `test` holds, or -1. */
function firstBuilding(world: World, test: (origin: number) => boolean): number {
  for (let i = 0; i < world.lot.length; i++)
    if (world.lot[i] === i + 1 && isGrowable(world.building[i]!) && test(i)) return i;
  return -1;
}

/** Everything worth telling the player about the city right now (after a Month's systems ran). */
export function findConditions(
  world: World,
  totals: CityTotals,
  utilities: UtilityStats,
  growth: GrowthReport,
): Finding[] {
  const found: Finding[] = [];
  const { power, water } = utilities;
  if (power.unserved > 0) {
    const short = power.demand > power.supply;
    found.push({
      key: 'power',
      severity: 'warning',
      message: `${plural(power.unserved, 'building has', 'buildings have')} no power. ${
        short
          ? `The city needs ${power.demand} but only ${power.supply} is supplied: build another power plant.`
          : 'Connect them to a power plant with power lines or underground power cables.'
      }`,
      tile: firstBuilding(world, (i) => world.powered[i] === 0),
    });
  }
  if (water.unserved > 0) {
    const short = water.demand > water.supply;
    found.push({
      key: 'water',
      severity: 'warning',
      message: `${plural(water.unserved, 'building has', 'buildings have')} no water. ${
        short
          ? `The city needs ${water.demand} but only ${water.supply} is pumped: build another water pump.`
          : 'Roads and underground water pipes carry water: connect them to a pump.'
      }`,
      tile: firstBuilding(world, (i) => world.watered[i] === 0),
    });
  }

  // The most overloaded Service building.
  let worstService = -1;
  let worstPercent = 100;
  for (let i = 0; i < world.lot.length; i++) {
    if (world.lot[i] !== i + 1) continue;
    const type = serviceTypeOf(world.building[i]!);
    if (!type) continue;
    const percent = Math.floor((world.serviceLoad[i]! * 100) / (type.capacity * LOAD_SCALE));
    if (percent > worstPercent) {
      worstPercent = percent;
      worstService = i;
    }
  }
  if (worstService >= 0) {
    const name = serviceTypeOf(world.building[worstService]!)!.name;
    found.push({
      key: 'service',
      severity: 'warning',
      message: `${name} is over capacity (${worstPercent}%), so its cover is weaker. Build another nearby.`,
      tile: worstService,
    });
  }

  let congested = 0;
  let worstRoad = -1;
  for (let i = 0; i < world.traffic.length; i++) {
    if (world.road[i] !== 1 || world.traffic[i]! <= 100) continue;
    congested += 1;
    if (worstRoad < 0 || world.traffic[i]! > world.traffic[worstRoad]!) worstRoad = i;
  }
  if (congested >= NOTIFICATIONS.congestedTiles) {
    found.push({
      key: 'congestion',
      severity: 'warning',
      message: `${plural(congested, 'road tile is', 'road tiles are')} over capacity. Congestion adds noise and pollution: add another route, rail or a motorway.`,
      tile: worstRoad,
    });
  }

  if (growth.removed > 0) {
    found.push({
      key: 'decay',
      severity: 'warning',
      message: `${plural(growth.removed, 'building was', 'buildings were')} abandoned this month. Buildings need road access, power and water, and leave when crime is high or demand collapses.`,
      tile: growth.removedAt,
    });
  }

  const net = budgetIncome(totals.budget) - budgetExpenses(totals.budget);
  if (world.monthsInDebt > 0) {
    const left = BANKRUPTCY.graceMonths - world.monthsInDebt + 1;
    found.push(
      isBankrupt(world)
        ? {
            key: 'bankrupt',
            severity: 'danger',
            message: 'The city is bankrupt: its funds stayed below zero for too long.',
            tile: -1,
          }
        : {
            key: `debt:${world.monthsInDebt}`,
            severity: 'danger',
            message: `The city is in debt. Raise taxes or cut costs: ${plural(left, 'month', 'months')} left before bankruptcy.`,
            tile: -1,
          },
    );
  } else if (net < 0 && world.funds < -net * NOTIFICATIONS.lowFundsMonths) {
    found.push({
      key: 'lowFunds',
      severity: 'warning',
      message: `Funds are running low: the city loses money every month. Raise taxes or cut costs.`,
      tile: -1,
    });
  }

  for (const id of LEISURE_IDS) {
    const type = LEISURE_TYPES[id];
    if (totals.population >= type.unlockPopulation)
      found.push({
        key: `unlock:${id}`,
        severity: 'info',
        message: `${type.name} unlocked: the city has ${type.unlockPopulation.toLocaleString('en-GB')} residents.`,
        tile: -1,
      });
  }
  for (const id of PARK_IDS) {
    const type = PARK_TYPES[id];
    if (type.unlockPopulation > 0 && totals.population >= type.unlockPopulation)
      found.push({
        key: `unlock:${id}`,
        severity: 'info',
        message: `${type.name} unlocked: the city has ${type.unlockPopulation.toLocaleString('en-GB')} residents.`,
        tile: -1,
      });
  }
  const scenario = world.scenario;
  const scenarioData = scenario ? scenarioById(scenario.id) : null;
  if (scenario && scenarioData && scenario.status !== 'active') {
    found.push(
      scenario.status === 'won'
        ? {
            key: 'scenario:won',
            severity: 'info',
            message: `Scenario complete: ${scenarioData.name}! Every goal was met. The city is yours to keep building.`,
            tile: -1,
          }
        : {
            key: 'scenario:lost',
            severity: 'danger',
            message: `Time is up for ${scenarioData.name}: not every goal was met. Keep building, or try the scenario again.`,
            tile: -1,
          },
    );
  }
  if (totals.population >= AIRPORT_TYPE.unlockPopulation)
    found.push({
      key: 'unlock:airport',
      severity: 'info',
      message: `${AIRPORT_TYPE.name} unlocked: the city has ${AIRPORT_TYPE.unlockPopulation.toLocaleString('en-GB')} residents.`,
      tile: -1,
    });
  return found;
}

/**
 * Turns the conditions found at each Month boundary into Notifications, raising each only when it
 * becomes active. Not part of the World: after a load, it starts from the loaded city's state.
 */
export class Notifier {
  private active = new Set<string>();
  private wasInDebt = false;
  private nextId = 1;

  /** Raises a Notification at once (a disaster changing phase), whatever was raised before. */
  announce(world: World, f: Finding): Notification {
    return {
      id: this.nextId++,
      tick: world.tick,
      key: f.key,
      severity: f.severity,
      message: f.message,
      tile: f.tile >= 0 ? tilePos(world, f.tile) : null,
    };
  }

  /** Marks the conditions that already hold as seen, without raising them (a city just loaded). */
  prime(world: World, findings: readonly Finding[]): void {
    this.active = new Set(findings.map((f) => f.key));
    this.wasInDebt = world.monthsInDebt > 0;
  }

  /** The Notifications to raise for this Month's findings. */
  update(world: World, findings: readonly Finding[]): Notification[] {
    const raised: Notification[] = [];
    const next = new Set<string>();
    const raise = (f: Omit<Finding, 'tile'> & { tile: number }): void => {
      raised.push({
        id: this.nextId++,
        tick: world.tick,
        key: f.key,
        severity: f.severity,
        message: f.message,
        tile: f.tile >= 0 ? tilePos(world, f.tile) : null,
      });
    };
    for (const f of findings) {
      next.add(f.key);
      if (!this.active.has(f.key)) raise(f);
    }
    const inDebt = world.monthsInDebt > 0;
    if (this.wasInDebt && !inDebt)
      raise({
        key: 'recovered',
        severity: 'info',
        message: 'The city is out of debt.',
        tile: -1,
      });
    this.wasInDebt = inDebt;
    this.active = next;
    return raised;
  }
}
