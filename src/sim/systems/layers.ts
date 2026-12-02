/**
 * Layers (PRD §5.6): fire risk, crime, air pollution, noise, traffic, land value and happiness,
 * recomputed from the map at every Month boundary (and when a Simulation starts), after the
 * Service building Coverage. Integer maths over flat typed arrays, in a fixed order.
 *
 * - Fire risk and crime start from a base set by each Building's kind, Lot size and density, and
 *   fire and police Coverage remove part of it.
 * - Pollution comes from industry, power plants and congested roads; noise from industry, Leisure
 *   venues, the Airport (heavy, over a wide radius), motorways and congested roads. All of them
 *   fade linearly with distance from their source.
 * - Traffic: commuter and shopping trips assigned to roads, motorways and rail (`traffic.ts`),
 *   shown as a percentage of each tile's capacity, plus the load Leisure venues add to the roads
 *   near them. Rail tiles and Stations get their ridership.
 * - Land value: open land, water views, education Coverage, Leisure venues, parks and landmarks,
 *   and the long, showy Bridge types (like a landmark) raise it; pollution, crime and noise lower
 *   it.
 * - Happiness: health Coverage, Leisure venues, parks and landmarks, and low taxes raise it;
 *   pollution, crime, noise and high taxes lower it, and health Coverage offsets part of
 *   pollution's cost.
 *
 * Every spreading source is listed once, by `forEachSource`, so `explain.ts` can break a tile's
 * value down into the same parts the simulation added up.
 */
import { controlNoiseReduction, isCrossingCode } from '../trafficControl';
import { AIRPORT_TYPE, NETWORK_TYPES } from '../../data/transport';
import { DENSITY, LAYERS, SERVICES, TAX, TRAFFIC } from '../balance';
import { bridgeTypeAt } from '../networks';
import { leisureTypeOf, parkTypeOf, powerPlantTypeOf } from '../placeables';
import { BuildingKind, Density, NEIGHBOURS, Terrain, type World } from '../world';
import { forEachInRange } from './services';
import { computeTraffic, congestion, roadCapacity } from './traffic';

/** The Layers that spreading sources add to. */
export type SourceTarget = 'pollution' | 'noise' | 'traffic' | 'happiness' | 'landValue';

/** One spreading source: `amount` on its footprint, fading to nothing beyond `range`. */
export interface LayerSource {
  readonly target: SourceTarget;
  /** What the source is, in plain language ("Industry", "Congested road", ...). */
  readonly label: string;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly amount: number;
  readonly range: number;
  /** Only road tiles receive it (venue traffic). */
  readonly onlyRoads?: boolean;
}

export const SOURCE_LABELS = {
  industry: 'Industry',
  powerPlant: 'Power plant',
  airport: 'Airport',
  motorway: 'Motorway',
  congestion: 'Congested roads',
  parks: 'Parks',
  landmarks: 'Landmarks',
  speedCameras: 'Speed cameras',
  crossings: 'Crossings',
} as const;

/** What a source adds to a tile `dx`, `dy` tiles from its footprint (0 beyond its range). */
export function falloff(amount: number, range: number, dx: number, dy: number): number {
  if (dx * dx + dy * dy > range * range) return 0;
  const d = dx > dy ? dx : dy;
  return Math.floor((amount * (range + 1 - d)) / (range + 1));
}

/** Extra noise or pollution from a road tile at `percent` of its capacity (0 within capacity). */
export function congestionAmount(percent: number, atDoubleCapacity: number): number {
  return percent > 100 ? Math.floor(((percent - 100) * atDoubleCapacity) / 100) : 0;
}

/**
 * Calls `visit` for every spreading source on the map, in a fixed order. Sources that add to
 * `traffic` come first: congestion sources read the traffic Layer, so `updateLayers` sets it
 * before asking for them (`congestion: true`).
 */
export function forEachSource(
  world: World,
  visit: (source: LayerSource) => void,
  options: { readonly buildings?: boolean; readonly congestion?: boolean } = {},
): void {
  const n = world.width * world.height;
  const { width } = world;
  if (options.buildings !== false) {
    for (let origin = 0; origin < n; origin++) {
      if (world.lot[origin] !== origin + 1) continue;
      const kind = world.building[origin]!;
      const x0 = origin % width;
      const y0 = (origin - x0) / width;
      const w = world.lotSize[origin]!;
      const h = world.lotDepth[origin]!;
      const x1 = x0 + w - 1;
      const y1 = y0 + h - 1;
      const at = { x0, y0, x1, y1 };
      if (kind === BuildingKind.Industrial) {
        const high = world.density[origin] === Density.High;
        const pollution = LAYERS.industryPollution * w;
        visit({
          target: 'pollution',
          label: SOURCE_LABELS.industry,
          ...at,
          amount: high ? Math.floor((pollution * DENSITY.pollutionPercent) / 100) : pollution,
          range: LAYERS.industryPollutionRange,
        });
        visit({
          target: 'noise',
          label: SOURCE_LABELS.industry,
          ...at,
          amount: LAYERS.industryNoise * w,
          range: LAYERS.industryNoiseRange,
        });
      } else if (powerPlantTypeOf(kind)) {
        const plant = powerPlantTypeOf(kind)!;
        if (plant.pollution > 0)
          visit({
            target: 'pollution',
            label: plant.name,
            ...at,
            amount: plant.pollution,
            range: plant.pollutionRange,
          });
      } else if (kind === BuildingKind.Airport) {
        visit({
          target: 'noise',
          label: SOURCE_LABELS.airport,
          ...at,
          amount: AIRPORT_TYPE.noise,
          range: AIRPORT_TYPE.noiseRange,
        });
      } else if (parkTypeOf(kind)) {
        const park = parkTypeOf(kind)!;
        const label = park.landmark ? SOURCE_LABELS.landmarks : SOURCE_LABELS.parks;
        visit({ target: 'happiness', label, ...at, amount: park.happiness, range: park.range });
        visit({ target: 'landValue', label, ...at, amount: park.landValue, range: park.range });
      } else {
        const venue = leisureTypeOf(kind);
        if (!venue) continue;
        const { effects, range, name } = venue;
        visit({ target: 'happiness', label: name, ...at, amount: effects.happiness, range });
        visit({ target: 'landValue', label: name, ...at, amount: effects.landValue, range });
        visit({
          target: 'noise',
          label: name,
          ...at,
          amount: effects.noise,
          range: effects.noiseRange,
        });
        visit({
          target: 'traffic',
          label: name,
          ...at,
          amount: effects.traffic,
          range: effects.trafficRange,
          onlyRoads: true,
        });
      }
    }
    for (let i = 0; i < n; i++) {
      if (world.motorway[i] !== 1) continue;
      const x = i % width;
      const y = (i - x) / width;
      visit({
        target: 'noise',
        label: SOURCE_LABELS.motorway,
        x0: x,
        y0: y,
        x1: x,
        y1: y,
        amount: TRAFFIC.motorwayNoise,
        range: TRAFFIC.motorwayNoiseRange,
      });
    }
    // Speed cameras, crossings and central reservations slow the traffic past them, so the street
    // round them is quieter (ADR-0017, ADR-0018).
    for (let i = 0; i < n; i++) {
      if (world.trafficControl[i] === 0) continue;
      const quieter = controlNoiseReduction(world, i);
      if (!quieter) continue;
      const x = i % width;
      const y = (i - x) / width;
      visit({
        target: 'noise',
        label: isCrossingCode(world.trafficControl[i]!)
          ? SOURCE_LABELS.crossings
          : SOURCE_LABELS.speedCameras,
        x0: x,
        y0: y,
        x1: x,
        y1: y,
        amount: -quieter.amount,
        range: quieter.range,
      });
    }
  }
  if (options.congestion !== false) {
    for (let i = 0; i < n; i++) {
      if (world.road[i] !== 1) continue;
      const percent = world.traffic[i]!;
      if (percent <= 100) continue;
      const x = i % width;
      const y = (i - x) / width;
      const at = { x0: x, y0: y, x1: x, y1: y, range: TRAFFIC.congestionRange };
      const label = SOURCE_LABELS.congestion;
      const noise = congestionAmount(percent, TRAFFIC.congestionNoise);
      const pollution = congestionAmount(percent, TRAFFIC.congestionPollution);
      if (noise > 0) visit({ target: 'noise', label, ...at, amount: noise });
      if (pollution > 0) visit({ target: 'pollution', label, ...at, amount: pollution });
    }
  }
}

/** Happiness added to every tile by the tax rate: negative above the neutral rate. */
export function taxHappiness(taxRate: number): number {
  return (TAX.neutralRate - taxRate) * TAX.happinessPerPoint;
}

interface Accumulators {
  readonly pollution: Int32Array;
  readonly noise: Int32Array;
  readonly traffic: Int32Array;
  readonly happiness: Int32Array;
  readonly landValue: Int32Array;
  /** The strongest landmark Bridge bonus reaching each tile (bonuses do not add up). */
  readonly bridgeBonus: Int32Array;
  readonly waterDistance: Uint8Array;
  readonly queue: Int32Array;
}

const scratchByWorld = new WeakMap<World, Accumulators>();

function scratchFor(world: World): Accumulators {
  let scratch = scratchByWorld.get(world);
  if (!scratch) {
    const n = world.width * world.height;
    scratch = {
      pollution: new Int32Array(n),
      noise: new Int32Array(n),
      traffic: new Int32Array(n),
      happiness: new Int32Array(n),
      landValue: new Int32Array(n),
      bridgeBonus: new Int32Array(n),
      waterDistance: new Uint8Array(n),
      queue: new Int32Array(n),
    };
    scratchByWorld.set(world, scratch);
  }
  return scratch;
}

/**
 * Adds `amount` to `target` on every tile within `range` of the footprint, fading linearly with
 * the Chebyshev distance: full strength on and next to the footprint, nothing beyond `range`.
 */
export function spread(
  world: World,
  target: Int32Array,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  amount: number,
  range: number,
  onlyRoads = false,
): void {
  forEachInRange(world, x0, y0, x1, y1, range, (i, dx, dy) => {
    if (onlyRoads && world.road[i] !== 1) return;
    target[i] = target[i]! + falloff(amount, range, dx, dy);
  });
}

/** Base fire risk of tile `i` before fire Coverage. */
export function baseFireRisk(world: World, i: number): number {
  const kind = world.building[i]!;
  if (kind === BuildingKind.None || kind === BuildingKind.Rubble || parkTypeOf(kind)) return 0;
  const step = world.lotSize[i]! - 1;
  const dense = world.density[i] === Density.High ? DENSITY.fireRiskBonus : 0;
  switch (kind) {
    case BuildingKind.Residential:
      return LAYERS.fireRiskResidential + step * LAYERS.fireRiskPerLotStep + dense;
    case BuildingKind.Commercial:
      return LAYERS.fireRiskCommercial + step * LAYERS.fireRiskPerLotStep + dense;
    case BuildingKind.Industrial:
      return LAYERS.fireRiskIndustrial + step * LAYERS.fireRiskPerLotStep + dense;
    default:
      return LAYERS.fireRiskOther;
  }
}

/** Base crime of tile `i` before police Coverage. */
export function baseCrime(world: World, i: number): number {
  const step = world.lotSize[i]! - 1;
  const dense = world.density[i] === Density.High ? DENSITY.crimeBonus : 0;
  switch (world.building[i]) {
    case BuildingKind.Residential:
      return LAYERS.crimeResidential + step * LAYERS.crimePerLotStep + dense;
    case BuildingKind.Commercial:
      return LAYERS.crimeCommercial + step * LAYERS.crimePerLotStep + dense;
    case BuildingKind.Industrial:
      return LAYERS.crimeIndustrial + step * LAYERS.crimePerLotStep + dense;
    default:
      return 0;
  }
}

/** `base` with `coverage` (0 to 100) removing up to `reductionPercent` of it. */
export function reduceBy(base: number, coverage: number, reductionPercent: number): number {
  return Math.floor((base * (10000 - coverage * reductionPercent)) / 10000);
}

export function clamp(value: number, max: number): number {
  return value < 0 ? 0 : value > max ? max : value;
}

/** Steps from each tile to the nearest water tile, up to `range` (255 beyond). */
export function waterDistances(
  world: World,
  out: Uint8Array,
  queue: Int32Array,
  range: number,
): void {
  out.fill(255);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < out.length; i++) {
    if (world.terrain[i] !== Terrain.Water) continue;
    out[i] = 0;
    queue[tail++] = i;
  }
  const { width, height } = world;
  while (head < tail) {
    const i = queue[head++]!;
    const d = out[i]!;
    if (d >= range) continue;
    const x = i % width;
    const y = (i - x) / width;
    for (const n of NEIGHBOURS) {
      const nx = x + n.x;
      const ny = y + n.y;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if (out[j] !== 255) continue;
      out[j] = d + 1;
      queue[tail++] = j;
    }
  }
}

/**
 * Land value a landmark Bridge adds around it: the bonus of the strongest Bridge reaching each
 * tile, fading linearly with distance, so a long Bridge counts once, not once per tile.
 */
export function bridgeLandmarkBonus(world: World, out: Int32Array): void {
  out.fill(0);
  const { width } = world;
  for (let i = 0; i < world.bridge.length; i++) {
    if (world.bridge[i] === 0) continue;
    const landmark = bridgeTypeAt(world, i)?.landmark;
    if (!landmark) continue;
    const x = i % width;
    const y = (i - x) / width;
    const { landValue, range } = landmark;
    forEachInRange(world, x, y, x, y, range, (j, dx, dy) => {
      const d = dx > dy ? dx : dy;
      const value = Math.floor((landValue * (range + 1 - d)) / (range + 1));
      if (value > out[j]!) out[j] = value;
    });
  }
}

/** What nearby places (venues, parks, landmarks) add: one total, or named parts that sum to it. */
export type SourceParts = number | readonly { label: string; amount: number }[];

function sourceParts(sources: SourceParts): { label: string; amount: number }[] {
  return typeof sources === 'number'
    ? [{ label: 'Leisure venues, parks and landmarks', amount: sources }]
    : [...sources];
}

/** Land value of tile `i` from its parts (see `explain.ts`, which lists the same parts). */
export function landValueParts(
  world: World,
  i: number,
  nearWater: boolean,
  sources: SourceParts,
  bridge: number,
  pollution: number,
  crime: number,
  noise: number,
): { label: string; amount: number }[] {
  return [
    { label: 'Open land', amount: LAYERS.landValueBase },
    { label: 'Water view', amount: nearWater ? LAYERS.waterViewBonus : 0 },
    {
      label: 'School',
      amount: Math.floor((world.educationCover[i]! * SERVICES.educationLandValue) / 100),
    },
    ...sourceParts(sources),
    { label: 'Landmark bridge', amount: bridge },
    {
      label: 'Air pollution',
      amount: -Math.floor((pollution * LAYERS.landValuePollutionPercent) / 100),
    },
    { label: 'Crime', amount: -Math.floor((crime * LAYERS.landValueCrimePercent) / 100) },
    { label: 'Noise', amount: -Math.floor((noise * LAYERS.landValueNoisePercent) / 100) },
  ];
}

/** Happiness of tile `i` from its parts (see `explain.ts`). */
export function happinessParts(
  world: World,
  i: number,
  sources: SourceParts,
  pollution: number,
  crime: number,
  noise: number,
): { label: string; amount: number }[] {
  const health = world.healthCover[i]!;
  const pollutionCost = Math.floor((pollution * LAYERS.happinessPollutionPercent) / 100);
  return [
    { label: 'Baseline', amount: LAYERS.happinessBase },
    { label: 'Health care', amount: Math.floor((health * SERVICES.healthHappiness) / 100) },
    ...sourceParts(sources),
    { label: 'Taxes', amount: taxHappiness(world.taxRate) },
    {
      label: 'Air pollution',
      amount: -reduceBy(pollutionCost, health, SERVICES.healthPollutionOffsetPercent),
    },
    { label: 'Crime', amount: -Math.floor((crime * LAYERS.happinessCrimePercent) / 100) },
    { label: 'Noise', amount: -Math.floor((noise * LAYERS.happinessNoisePercent) / 100) },
  ];
}

function sum(parts: readonly { amount: number }[]): number {
  let total = 0;
  for (const part of parts) total += part.amount;
  return total;
}

/** Recomputes every Layer from the map. Adds every changed tile to `changed`. */
export function updateLayers(world: World, changed?: Set<number>): void {
  const acc = scratchFor(world);
  acc.pollution.fill(0);
  acc.noise.fill(0);
  acc.traffic.fill(0);
  acc.happiness.fill(0);
  acc.landValue.fill(0);
  const n = world.width * world.height;
  const traffic = computeTraffic(world);
  bridgeLandmarkBonus(world, acc.bridgeBonus);
  const add = (source: LayerSource): void =>
    spread(
      world,
      acc[source.target],
      source.x0,
      source.y0,
      source.x1,
      source.y1,
      source.amount,
      source.range,
      source.onlyRoads,
    );
  forEachSource(world, add, { congestion: false });
  waterDistances(world, acc.waterDistance, acc.queue, LAYERS.waterViewRange);

  const set = (layer: Uint8Array | Int32Array, i: number, value: number): void => {
    if (layer[i] !== value) {
      layer[i] = value;
      changed?.add(i);
    }
  };

  // Traffic first: congested roads then add noise and pollution around them.
  for (let i = 0; i < n; i++) {
    let load = 0;
    if (world.road[i] === 1)
      load = congestion(traffic.roadLoad[i]!, roadCapacity(world, i)) + acc.traffic[i]!;
    if (world.motorway[i] === 1)
      load = Math.max(load, congestion(traffic.motorwayLoad[i]!, NETWORK_TYPES.motorway.capacity));
    set(world.traffic, i, clamp(load, 255));
    set(
      world.ridership,
      i,
      world.building[i] === BuildingKind.Station
        ? traffic.stationRiders[i]!
        : world.rail[i] === 1
          ? traffic.railLoad[i]!
          : 0,
    );
    set(world.busRiders, i, traffic.busRiders[i]!);
  }
  forEachSource(world, add, { buildings: false });

  for (let i = 0; i < n; i++) {
    const fireRisk = reduceBy(
      baseFireRisk(world, i),
      world.fireCover[i]!,
      SERVICES.fireRiskReductionPercent,
    );
    const crime = reduceBy(
      baseCrime(world, i),
      world.policeCover[i]!,
      SERVICES.crimeReductionPercent,
    );
    const pollution = clamp(acc.pollution[i]!, 100);
    const noise = clamp(acc.noise[i]!, 100);
    set(world.fireRisk, i, clamp(fireRisk, 100));
    set(world.crime, i, clamp(crime, 100));
    set(world.pollution, i, pollution);
    set(world.noise, i, noise);

    if (world.terrain[i] === Terrain.Water) {
      set(world.landValue, i, 0);
      set(world.happiness, i, 0);
      continue;
    }
    const nearWater = acc.waterDistance[i]! <= LAYERS.waterViewRange;
    const landValue = sum(
      landValueParts(
        world,
        i,
        nearWater,
        acc.landValue[i]!,
        acc.bridgeBonus[i]!,
        pollution,
        crime,
        noise,
      ),
    );
    set(world.landValue, i, clamp(landValue, 255));
    const happiness = sum(happinessParts(world, i, acc.happiness[i]!, pollution, crime, noise));
    set(world.happiness, i, clamp(happiness, 100));
  }
}
