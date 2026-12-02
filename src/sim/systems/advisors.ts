/**
 * Advisors (PRD §3 pillar 3, §4.2, §7): the city's top problems in plain language, each saying
 * where it is, what causes it and what to do, for example "Industry is polluting homes in the east
 * side, and residents are leaving. Zone industry further from homes, or put parks between them."
 *
 * Pure: it reads the World and the city's figures, so it runs in the worker after each Month and
 * is unit-tested on hand-built worlds. Advice is ranked by severity (0 to 100).
 */
import { DEMAND, TAX } from '../balance';
import { regionOf, regionPhrase, type Region } from '../regions';
import {
  budgetExpenses,
  budgetIncome,
  BuildingKind,
  GameMode,
  isGrowable,
  type Budget,
  type World,
} from '../world';
import { formatPounds } from '../format';
import { isPowerPlantKind, powerPlantTypeOf } from '../placeables';
import type { CityTotals } from './buildings';
import type { UtilityStats } from './utilities';

export type AdviceTopic =
  | 'pollution'
  | 'noise'
  | 'crime'
  | 'fire'
  | 'traffic'
  | 'unemployment'
  | 'workers'
  | 'happiness'
  | 'power'
  | 'water'
  | 'health'
  | 'education'
  | 'money'
  | 'disaster';

export interface Advice {
  readonly topic: AdviceTopic;
  /** 0 (a nudge) to 100 (urgent). */
  readonly severity: number;
  /** A short heading ("Air pollution"). */
  readonly title: string;
  /** Where, why and what to do, in plain language. */
  readonly message: string;
  /** A tile for "Show me", or -1 for city-wide advice. */
  readonly tile: number;
}

/** Thresholds for advice (Layer values are 0 to 100). */
export const ADVICE = {
  pollutedHome: 40,
  noisyHome: 50,
  crimeHigh: 40,
  fireRiskHigh: 50,
  congested: 100,
  /** Share (percent) of residents without health or school cover before it is worth advice. */
  uncoveredPercent: 40,
  /** Workers per job (percent) beyond which there is unemployment or a worker shortage. */
  imbalancePercent: 130,
  unhappy: 45,
  /** Problems on fewer tiles than this are not worth mentioning. */
  minTiles: 3,
} as const;

interface Hotspot {
  readonly region: Region;
  /** Problem tiles in that region, and in the whole city. */
  readonly count: number;
  readonly total: number;
  /** The worst tile in that region, for "Show me". */
  readonly tile: number;
}

const REGIONS: readonly Region[] = [
  'north-west',
  'north',
  'north-east',
  'west',
  'centre',
  'east',
  'south-west',
  'south',
  'south-east',
];

/**
 * Where tiles passing `test` cluster: the region with the most of them (ties to the earlier
 * region), and its worst tile by `score`. Null when there are too few to matter.
 */
export function hotspot(
  world: World,
  test: (i: number) => boolean,
  score: (i: number) => number,
): Hotspot | null {
  const counts = new Map<Region, number>();
  const worst = new Map<Region, number>();
  let total = 0;
  const { width } = world;
  for (let i = 0; i < world.building.length; i++) {
    if (!test(i)) continue;
    total += 1;
    const x = i % width;
    const region = regionOf(world, x, (i - x) / width);
    counts.set(region, (counts.get(region) ?? 0) + 1);
    const best = worst.get(region);
    if (best === undefined || score(i) > score(best)) worst.set(region, i);
  }
  if (total < ADVICE.minTiles) return null;
  let region: Region = 'centre';
  let count = -1;
  for (const r of REGIONS) {
    const c = counts.get(r) ?? 0;
    if (c > count) {
      count = c;
      region = r;
    }
  }
  return { region, count, total, tile: worst.get(region)! };
}

function isHome(world: World, i: number): boolean {
  return world.building[i] === BuildingKind.Residential;
}

function isGrowableTile(world: World, i: number): boolean {
  return isGrowable(world.building[i]!);
}

/** The region with the most tiles of this Building kind (where the industry is, for example). */
function regionOfKind(world: World, kind: number): Region | null {
  return (
    hotspot(
      world,
      (i) => world.building[i] === kind,
      () => 0,
    )?.region ?? null
  );
}

/** "in the east side" or "across the city" when the problem is everywhere. */
function where(spot: Hotspot): string {
  return spot.count * 3 < spot.total ? 'across the city' : `in ${regionPhrase(spot.region)}`;
}

/** Severity from how many tiles are affected, out of `of`, scaled into a band. */
function scale(count: number, of: number, low: number, high: number): number {
  if (of <= 0) return low;
  return Math.min(high, low + Math.floor(((high - low) * count) / of));
}

function biggestExpense(budget: Budget): string {
  const entries = Object.entries(budget.expenses) as [keyof Budget['expenses'], number][];
  entries.sort((a, b) => b[1] - a[1]);
  const names: Record<keyof Budget['expenses'], string> = {
    services: 'service buildings',
    leisure: 'leisure, parks and landmarks',
    transport: 'transport',
    roads: 'road maintenance',
    utilities: 'utilities',
  };
  return names[entries[0]![0]];
}

/** Everything worth advising about, most severe first. */
export function adviseCity(world: World, totals: CityTotals, utilities: UtilityStats): Advice[] {
  const advice: Advice[] = [];
  const homes = (() => {
    let n = 0;
    for (let i = 0; i < world.building.length; i++) if (isHome(world, i)) n += 1;
    return n;
  })();

  // Utilities first: without them nothing grows.
  if (utilities.power.unserved > 0) {
    const spot = hotspot(
      world,
      (i) => isGrowableTile(world, i) && world.powered[i] === 0,
      () => 0,
    );
    const short = utilities.power.demand > utilities.power.supply;
    advice.push({
      topic: 'power',
      severity: 90,
      title: 'Power',
      message: `${utilities.power.unserved.toLocaleString('en-GB')} buildings have no power${spot ? ` (mostly ${where(spot)})` : ''}. ${
        short
          ? 'The city uses more than its plants make: build another power plant.'
          : 'Join them to a plant with power lines, or with underground power cables.'
      } Unpowered buildings are abandoned.`,
      tile: spot?.tile ?? -1,
    });
  }
  if (utilities.water.unserved > 0) {
    const spot = hotspot(
      world,
      (i) => isGrowableTile(world, i) && world.watered[i] === 0,
      () => 0,
    );
    const short = utilities.water.demand > utilities.water.supply;
    advice.push({
      topic: 'water',
      severity: 88,
      title: 'Water',
      message: `${utilities.water.unserved.toLocaleString('en-GB')} buildings have no water${spot ? ` (mostly ${where(spot)})` : ''}. ${
        short
          ? 'Demand is more than the pumps supply: build another water pump by the shore.'
          : 'Roads and underground water pipes carry water: connect them to a pump by road, or lay an underground pipe.'
      }`,
      tile: spot?.tile ?? -1,
    });
  }

  for (const d of world.disasters) {
    if (d.phase === 'recovery') continue;
    const tile = d.y * world.width + d.x;
    const place = regionPhrase(regionOf(world, d.x, d.y));
    const tips: Record<typeof d.type, string> = {
      fire: `A fire is burning in ${place}. Fire stations put it out faster; bulldoze a gap to stop it spreading.`,
      flood: `There is flooding in ${place}. Build flood walls along the shore, and build on higher ground.`,
      outage: `A power plant in ${place} has failed. Repair it from the query panel, or build a second plant.`,
      monster: `A chaos monster is loose in ${place}. Keep money aside to rebuild what it wrecks.`,
    };
    advice.push({
      topic: 'disaster',
      severity: 95,
      title: 'Disaster',
      message: tips[d.type],
      tile,
    });
  }

  // Money.
  if (world.mode !== GameMode.Sandbox) {
    const net = budgetIncome(totals.budget) - budgetExpenses(totals.budget);
    if (net < 0) {
      const months = world.funds > 0 ? Math.floor(world.funds / -net) : 0;
      const severity = world.funds < 0 ? 92 : months < 12 ? 75 : 45;
      const tax =
        world.taxRate < TAX.maxRate
          ? `Raise taxes from ${world.taxRate}% (above ${TAX.neutralRate}% slows growth), or cut costs`
          : 'Cut costs';
      advice.push({
        topic: 'money',
        severity,
        title: 'Money',
        message: `The city loses ${formatPounds(-net)} a month${
          world.funds > 0 ? `; the funds last about ${months} more months` : ''
        }. ${tax}: the biggest expense is ${biggestExpense(totals.budget)}. Growing homes and businesses pay more tax.`,
        tile: -1,
      });
    }
  }

  // Pollution reaching homes, and where it comes from.
  const polluted = hotspot(
    world,
    (i) => isHome(world, i) && world.pollution[i]! >= ADVICE.pollutedHome,
    (i) => world.pollution[i]!,
  );
  if (polluted) {
    const industry = regionOfKind(world, BuildingKind.Industrial);
    const plant =
      hotspot(
        world,
        (i) =>
          isPowerPlantKind(world.building[i]!) &&
          powerPlantTypeOf(world.building[i]!)!.pollution > 0,
        () => 0,
      )?.region ?? null;
    const source = industry
      ? `Industry in ${regionPhrase(industry)}`
      : plant
        ? `The power plant in ${regionPhrase(plant)}`
        : 'Traffic';
    const leaving = world.demand.residential < 0 ? ', and residents are leaving' : '';
    advice.push({
      topic: 'pollution',
      severity: scale(polluted.total, homes, 50, 85),
      title: 'Air pollution',
      message: `${source} is polluting homes ${where(polluted)}${leaving}. Zone industry further from homes, put parks between them, and a clinic or hospital eases the harm.`,
      tile: polluted.tile,
    });
  }

  const noisy = hotspot(
    world,
    (i) => isHome(world, i) && world.noise[i]! >= ADVICE.noisyHome,
    (i) => world.noise[i]!,
  );
  if (noisy)
    advice.push({
      topic: 'noise',
      severity: scale(noisy.total, homes, 30, 60),
      title: 'Noise',
      message: `Homes ${where(noisy)} are noisy, which lowers happiness and land value. Busy roads, motorways, industry, venues and the airport are loud: keep homes back from them, or calm the traffic with buses and rail.`,
      tile: noisy.tile,
    });

  const crime = hotspot(
    world,
    (i) => isGrowableTile(world, i) && world.crime[i]! >= ADVICE.crimeHigh,
    (i) => world.crime[i]!,
  );
  if (crime) {
    const covered = world.policeCover[crime.tile]! >= 50;
    advice.push({
      topic: 'crime',
      severity: scale(crime.total, Math.max(homes, 1), 55, 85),
      title: 'Crime',
      message: `Crime is high ${where(crime)}, and businesses there may be abandoned. ${
        covered
          ? 'The police station there is overloaded: build another nearby.'
          : 'Build a police station within reach of it.'
      }`,
      tile: crime.tile,
    });
  }

  const fire = hotspot(
    world,
    (i) => isGrowableTile(world, i) && world.fireRisk[i]! >= ADVICE.fireRiskHigh,
    (i) => world.fireRisk[i]!,
  );
  if (fire)
    advice.push({
      topic: 'fire',
      severity: scale(fire.total, Math.max(homes, 1), 45, 80),
      title: 'Fire risk',
      message: `Fire risk is high ${where(fire)}: dense buildings and industry catch fire easily. A fire station nearby lowers the risk and puts fires out.`,
      tile: fire.tile,
    });

  const jammed = hotspot(
    world,
    (i) => world.road[i] === 1 && world.traffic[i]! > ADVICE.congested,
    (i) => world.traffic[i]!,
  );
  if (jammed)
    advice.push({
      topic: 'traffic',
      severity: scale(jammed.total, 50, 40, 70),
      title: 'Traffic',
      message: `Roads ${where(jammed)} are over capacity, adding noise and pollution. Add another route, bus stops along busy roads, or a rail line with stations.`,
      tile: jammed.tile,
    });

  // Jobs and workers.
  const workforce = Math.floor((totals.population * DEMAND.workforcePercent) / 100);
  if (workforce > 50 && workforce * 100 > totals.jobs * ADVICE.imbalancePercent)
    advice.push({
      topic: 'unemployment',
      severity: 55,
      title: 'Jobs',
      message: `There are ${workforce.toLocaleString('en-GB')} workers but only ${totals.jobs.toLocaleString('en-GB')} jobs, so people are out of work and fewer will move in. Zone more commercial and industrial land.`,
      tile: -1,
    });
  else if (totals.jobs > 50 && totals.jobs * 100 > Math.max(workforce, 1) * ADVICE.imbalancePercent)
    advice.push({
      topic: 'workers',
      severity: 45,
      title: 'Workers',
      message: `Businesses offer ${totals.jobs.toLocaleString('en-GB')} jobs but only ${workforce.toLocaleString('en-GB')} people can work. Zone more homes.`,
      tile: -1,
    });

  if (totals.population > 0 && totals.residentHappiness < ADVICE.unhappy) {
    const unhappy = hotspot(
      world,
      (i) => isHome(world, i) && world.happiness[i]! < ADVICE.unhappy,
      (i) => 100 - world.happiness[i]!,
    );
    const taxes = world.taxRate > TAX.neutralRate ? ' High taxes make it worse.' : '';
    advice.push({
      topic: 'happiness',
      severity: 70,
      title: 'Happiness',
      message: `Residents are unhappy (${totals.residentHappiness} out of 100)${unhappy ? `, most of all ${where(unhappy)}` : ''}, so fewer people move in. Pollution, crime and noise lower happiness; health care, parks and leisure venues raise it.${taxes}`,
      tile: unhappy?.tile ?? -1,
    });
  }

  // Services residents lack.
  if (homes >= 10) {
    for (const [topic, layer, building] of [
      ['health', 'healthCover', 'a clinic or hospital'],
      ['education', 'educationCover', 'a school'],
    ] as const) {
      const spot = hotspot(
        world,
        (i) => isHome(world, i) && world[layer][i] === 0,
        () => 0,
      );
      if (!spot || spot.total * 100 < homes * ADVICE.uncoveredPercent) continue;
      advice.push({
        topic,
        severity: scale(spot.total, homes, 25, 50),
        title: topic === 'health' ? 'Health care' : 'Education',
        message:
          topic === 'health'
            ? `Many homes ${where(spot)} have no health care. Build ${building} within reach: it raises happiness and eases pollution's harm.`
            : `Many homes ${where(spot)} are out of reach of ${building}. Schools raise land value, so buildings grow bigger.`,
        tile: spot.tile,
      });
    }
  }

  return advice.sort((a, b) => b.severity - a.severity || a.topic.localeCompare(b.topic));
}
