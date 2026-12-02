/**
 * The query tool (PRD §4.1 UI: "query tool showing tile details"). Pure: turns the main-thread
 * mirror's Layers for one tile into rows for the query panel, so it is unit-tested headless.
 */
import { FIRE, OUTAGE } from '../data/disasters';
import {
  AIRPORT_TYPE,
  BUS_STOP_TYPE,
  JUNCTION_TYPE,
  NETWORK_TYPES,
  STATION_TYPE,
  TRAFFIC_CONTROL_TYPES,
} from '../data/transport';
import { rectTouchesRoad } from '../sim/commands';
import { bridgeTypeAt, isLevelCrossing, onGround } from '../sim/networks';
import {
  isPowerPlantKind,
  leisureTypeOf,
  parkTypeOf,
  powerPlantTypeOf,
  serviceTypeOf,
  waterPumpTypeOf,
} from '../sim/placeables';
import { lotJobs, lotResidents, lotTax } from '../sim/systems/buildings';
import { LOAD_SCALE, serviceStrength } from '../sim/systems/services';
import { roadCapacity } from '../sim/systems/traffic';
import { controlAt, controlId } from '../sim/trafficControl';
import { explainTile, type Explanation } from './explain';
import { formatCount, formatMoney } from './format';
import type { HeatmapId } from '../render/heatmap';
import {
  BuildingKind,
  Density,
  inBounds,
  lotOrigin,
  MAX_LEVEL,
  MIN_LEVEL,
  Terrain,
  tileIndex,
  Zone,
  type World,
} from '../sim/world';

export interface QueryRow {
  readonly label: string;
  readonly value: string;
  /** Marks a value the player should act on (unpowered, over capacity, ...). */
  readonly warn?: boolean;
}

/** Capacity use of a Service building, for the query panel and tests. */
export interface CapacityUse {
  /** Residents in its Coverage, shared with overlapping buildings of the same category. */
  readonly served: number;
  readonly capacity: number;
  /** Load as a percentage of capacity (may exceed 100). */
  readonly percent: number;
  /** Coverage strength, 0 to 100: below 100 when over capacity, 0 when not operating. */
  readonly strength: number;
}

export interface QueryInfo {
  readonly x: number;
  readonly y: number;
  readonly title: string;
  readonly capacity: CapacityUse | null;
  readonly rows: readonly QueryRow[];
  /** Why the tile has its Layer values, the active heatmap's Layer first (empty on water). */
  readonly explanations: readonly Explanation[];
  /** A failed power plant that can be repaired now, at this fee; null otherwise. */
  readonly repair: { readonly x: number; readonly y: number; readonly cost: number } | null;
}

const ZONE_NAMES: Record<number, string> = {
  [Zone.None]: 'None',
  [Zone.Residential]: 'Residential',
  [Zone.Commercial]: 'Commercial',
  [Zone.Industrial]: 'Industrial',
};

const LEVEL_NAMES: Record<number, string> = { 1: 'Small', 2: 'Medium', 3: 'Large' };

const BUILDING_NAMES: Record<number, string> = {
  [BuildingKind.Residential]: 'Homes',
  [BuildingKind.Commercial]: 'Shops and offices',
  [BuildingKind.Industrial]: 'Industry',
  [BuildingKind.Station]: STATION_TYPE.name,
  [BuildingKind.Airport]: AIRPORT_TYPE.name,
  [BuildingKind.BusStop]: BUS_STOP_TYPE.name,
  [BuildingKind.Rubble]: 'Rubble',
};

/** The title of a tile with no Building: what network, crossing or Bridge is on it. */
function networkTitle(world: World, i: number, water: boolean): string {
  const bridge = bridgeTypeAt(world, i);
  if (bridge) return bridge.name;
  if (isLevelCrossing(world, i)) return 'Level crossing';
  if (world.junction[i]) return JUNCTION_TYPE.name;
  if (world.tunnelPortal[i]) return 'Tunnel entrance';
  const control = controlId(controlAt(world, i));
  if (control) return TRAFFIC_CONTROL_TYPES[control].name;
  if (world.motorway[i]) return 'Motorway';
  if (world.rail[i]) return 'Rail track';
  if (world.road[i]) return 'Road';
  return water ? 'Water' : 'Open land';
}

/** What runs under a Bridge deck, for the query panel. */
function underneath(world: World, i: number, water: boolean): string {
  const under = (['road', 'rail', 'motorway'] as const).filter((n) => onGround(world, n, i));
  const names = { road: 'a road', rail: 'rail track', motorway: 'a motorway' };
  if (under.length > 0) return under.map((n) => names[n]).join(' and ');
  return water ? 'Water' : 'Open land';
}

function buildingName(kind: number): string {
  return (
    serviceTypeOf(kind)?.name ??
    leisureTypeOf(kind)?.name ??
    parkTypeOf(kind)?.name ??
    powerPlantTypeOf(kind)?.name ??
    waterPumpTypeOf(kind)?.name ??
    BUILDING_NAMES[kind] ??
    'Building'
  );
}

/** True if a road touches the Lot whose origin is `origin` (Service buildings need one). */
function lotTouchesRoad(world: World, origin: number): boolean {
  const x = origin % world.width;
  const y = Math.floor(origin / world.width);
  return rectTouchesRoad(world, { x, y }, world.lotSize[origin]!, world.lotDepth[origin]!);
}

/** Capacity use of the Service building whose Lot origin is `origin`, or null. */
export function capacityUse(world: World, origin: number): CapacityUse | null {
  const type = serviceTypeOf(world.building[origin]!);
  if (!type || world.lot[origin] !== origin + 1) return null;
  const load = world.serviceLoad[origin]!;
  const operating = lotTouchesRoad(world, origin);
  return {
    served: Math.round(load / LOAD_SCALE),
    capacity: type.capacity,
    percent: Math.round((load * 100) / (type.capacity * LOAD_SCALE)),
    strength: operating ? serviceStrength(load, type.capacity) : 0,
  };
}

/** Everything the query panel shows about tile (x, y), or null when it is off the map. */
export function describeTile(
  world: World,
  x: number,
  y: number,
  heatmap: HeatmapId | null = null,
): QueryInfo | null {
  if (!inBounds(world, x, y)) return null;
  const i = tileIndex(world, x, y);
  const rows: QueryRow[] = [];
  const kind = world.building[i]!;
  const water = world.terrain[i] === Terrain.Water;
  let title = networkTitle(world, i, water);
  let capacity: CapacityUse | null = null;
  let repair: QueryInfo['repair'] = null;
  if (world.fire[i]! > 0)
    rows.push({
      label: 'Fire',
      value: `Burning: about ${world.fire[i]} of ${FIRE.burnTicks} days left before it burns out`,
      warn: true,
    });
  if (world.flood[i] === 1)
    rows.push({ label: 'Flood', value: 'Under water until the flood goes down', warn: true });
  if (world.floodWall[i] === 1) {
    title = 'Flood wall';
    rows.push({ label: 'Flood wall', value: 'Floods never pass it' });
  }
  const under = [
    world.waterPipe[i] === 1 && 'a water pipe',
    world.powerCable[i] === 1 && 'a power cable',
    world.roadTunnel[i] === 1 && 'a road tunnel',
    world.railTunnel[i] === 1 && 'a rail tunnel',
  ].filter((part): part is string => typeof part === 'string');
  if (under.length > 0) {
    const last = under.pop()!;
    rows.push({
      label: 'Underground',
      value: under.length > 0 ? `${under.join(', ')} and ${last}` : last,
    });
  }
  if (world.tunnelPortal[i] !== 0) {
    const into = [world.road[i] === 1 && 'road', world.rail[i] === 1 && 'rail']
      .filter(Boolean)
      .join(' and ');
    rows.push({ label: 'Tunnel', value: `Leads the ${into} into the rock face beside it` });
  }
  if (world.road[i] === 1 && world.busRiders[i]! > 0)
    rows.push({ label: 'Bus riders', value: `${formatCount(world.busRiders[i]!)} a month` });
  const bridge = bridgeTypeAt(world, i);
  if (bridge && kind === BuildingKind.None) {
    rows.push({ label: 'Carries', value: NETWORK_TYPES[bridge.network].name });
    rows.push({ label: 'Over', value: underneath(world, i, water) });
    rows.push({ label: 'Maximum span', value: `${bridge.maxSpan} tiles` });
    rows.push({ label: 'Upkeep', value: `${formatMoney(bridge.upkeepPerTile)} a tile a month` });
    if (bridge.landmark)
      rows.push({ label: 'Landmark', value: `Land value +${bridge.landmark.landValue} nearby` });
  }
  if (isLevelCrossing(world, i))
    rows.push({
      label: 'Road capacity',
      value: 'Lowered by the level crossing',
      warn: true,
    });
  const control = controlId(controlAt(world, i));
  if (control) {
    const type = TRAFFIC_CONTROL_TYPES[control];
    if (type.capacityBonusPercent > 0)
      rows.push({
        label: 'Road capacity',
        value: `Raised ${type.capacityBonusPercent}% by the ${control === 'lights' ? 'traffic lights' : 'roundabout'}`,
      });
    if (type.noiseReduction > 0)
      rows.push({
        label: type.name,
        value: `Traffic slows past it: noise -${type.noiseReduction} here, less within ${type.noiseRange} tiles`,
      });
    rows.push({ label: 'Upkeep', value: `${formatMoney(type.upkeep)} a month` });
  }
  if (world.road[i] || world.motorway[i]) {
    const capacity = world.road[i] ? roadCapacity(world, i) : NETWORK_TYPES.motorway.capacity;
    const load = Math.floor((world.traffic[i]! * capacity) / 100);
    rows.push({
      label: 'Traffic',
      value: `${world.traffic[i]}% of capacity (about ${formatCount(load)} of ${formatCount(capacity)} trips a month)`,
      warn: world.traffic[i]! > 100,
    });
  }
  if (world.rail[i] && kind === BuildingKind.None)
    rows.push({ label: 'Ridership', value: `${formatCount(world.ridership[i]!)} a month` });

  if (kind !== BuildingKind.None) {
    const origin = lotOrigin(world, i);
    title = buildingName(kind);
    const service = serviceTypeOf(kind);
    const venue = leisureTypeOf(kind);
    const park = parkTypeOf(kind);
    if (kind === BuildingKind.Rubble) {
      rows.push({
        label: 'Rubble',
        value: 'Left by a disaster. Bulldoze it to rebuild sooner, or the city clears it',
        warn: true,
      });
    } else if (park) {
      rows.push({
        label: 'Effects',
        value: `Land value +${park.landValue}, happiness +${park.happiness} nearby`,
      });
      rows.push({ label: 'Range', value: `${park.range} tiles` });
      rows.push({ label: 'Upkeep', value: `${formatMoney(park.upkeep)} a month` });
    } else if (kind === BuildingKind.BusStop) {
      const riders = world.busRiders[origin]!;
      const percent = Math.round((riders * 100) / BUS_STOP_TYPE.capacity);
      rows.push({
        label: 'Ridership',
        value: `${formatCount(riders)} boarding or leaving a month (${percent}% of ${formatCount(BUS_STOP_TYPE.capacity)})`,
        warn: percent > 100,
      });
      rows.push({ label: 'Upkeep', value: `${formatMoney(BUS_STOP_TYPE.upkeep)} a month` });
    } else if (powerPlantTypeOf(kind) || waterPumpTypeOf(kind)) {
      const plant = powerPlantTypeOf(kind);
      const pump = waterPumpTypeOf(kind);
      rows.push({
        label: 'Supplies',
        value: plant
          ? `${formatCount(plant.capacity)} power a month`
          : `${formatCount(pump!.capacity)} water a month`,
      });
      if (plant && plant.pollution > 0)
        rows.push({
          label: 'Pollution',
          value: `${plant.pollution} up to ${plant.pollutionRange} tiles away`,
        });
      rows.push({ label: 'Upkeep', value: `${formatMoney((plant ?? pump)!.upkeep)} a month` });
    }
    if (isPowerPlantKind(kind) && world.outage[origin] === 1) {
      rows.push({
        label: 'Power outage',
        value: 'Failed: it supplies nothing until it is repaired',
        warn: true,
      });
      repair = {
        x: origin % world.width,
        y: Math.floor(origin / world.width),
        cost: OUTAGE.repairCost,
      };
    }
    if (service) {
      capacity = capacityUse(world, origin);
      const use = capacity!;
      const operating = lotTouchesRoad(world, origin);
      rows.push({
        label: 'Capacity use',
        value: `${use.served.toLocaleString('en-GB')} / ${use.capacity.toLocaleString('en-GB')} residents (${use.percent}%)`,
        warn: use.percent > 100,
      });
      rows.push({
        label: 'Coverage strength',
        value: operating ? `${use.strength}%` : 'Not working: no road along any side',
        warn: !operating || use.strength < 100,
      });
      rows.push({ label: 'Range', value: `${service.range} tiles` });
      rows.push({ label: 'Upkeep', value: `${formatMoney(service.upkeep)} a month` });
    } else if (venue) {
      rows.push({
        label: 'Effects',
        value: `Happiness +${venue.effects.happiness}, land value +${venue.effects.landValue}, noise +${venue.effects.noise} nearby`,
      });
      rows.push({ label: 'Range', value: `${venue.range} tiles` });
      rows.push({ label: 'Upkeep', value: `${formatMoney(venue.upkeep)} a month` });
    } else if (kind === BuildingKind.Station) {
      const riders = world.ridership[origin]!;
      const percent = Math.round((riders * 100) / STATION_TYPE.capacity);
      rows.push({
        label: 'Ridership',
        value: `${formatCount(riders)} boarding or leaving a month (${percent}% of ${formatCount(STATION_TYPE.capacity)})`,
        warn: percent > 100,
      });
      rows.push({
        label: 'Road access',
        value: lotTouchesRoad(world, origin) ? 'Yes' : 'No: trips cannot reach it',
        warn: !lotTouchesRoad(world, origin),
      });
      rows.push({ label: 'Upkeep', value: `${formatMoney(STATION_TYPE.upkeep)} a month` });
    } else if (kind === BuildingKind.Airport) {
      const working = lotTouchesRoad(world, origin);
      rows.push({
        label: 'Effects',
        value: working
          ? `Commercial demand +${AIRPORT_TYPE.demand.commercial}, industrial +${AIRPORT_TYPE.demand.industrial}; noise +${AIRPORT_TYPE.noise} up to ${AIRPORT_TYPE.noiseRange} tiles away`
          : 'Not working: no road along any side',
        warn: !working,
      });
      rows.push({ label: 'Upkeep', value: `${formatMoney(AIRPORT_TYPE.upkeep)} a month` });
    } else if (
      kind === BuildingKind.Residential ||
      kind === BuildingKind.Commercial ||
      kind === BuildingKind.Industrial
    ) {
      const level = world.level[origin]! || MIN_LEVEL;
      rows.push({
        label: 'Building level',
        value: `${LEVEL_NAMES[level] ?? 'Small'} (level ${level} of ${MAX_LEVEL})`,
      });
      rows.push({
        label: 'Density',
        value: world.density[origin] === Density.High ? 'High' : 'Low',
      });
      if (kind === BuildingKind.Residential)
        rows.push({ label: 'Residents', value: formatCount(lotResidents(world, origin)) });
      else rows.push({ label: 'Jobs', value: formatCount(lotJobs(world, origin)) });
      rows.push({ label: 'Tax', value: `${formatMoney(lotTax(world, origin))} a month` });
      rows.push({
        label: 'Power',
        value: world.powered[i] ? 'Yes' : 'No',
        warn: !world.powered[i],
      });
      rows.push({
        label: 'Water',
        value: world.watered[i] ? 'Yes' : 'No',
        warn: !world.watered[i],
      });
    }
  }
  if (!water) {
    const zone = ZONE_NAMES[world.zone[i]!] ?? 'None';
    const dense = world.zone[i] !== Zone.None && world.density[i] === Density.High;
    rows.push({ label: 'Zone', value: dense ? `${zone}, high density` : zone });
    rows.push({ label: 'Land value', value: `${world.landValue[i]}` });
    rows.push({ label: 'Happiness', value: `${world.happiness[i]}` });
    rows.push({ label: 'Crime', value: `${world.crime[i]}` });
    rows.push({ label: 'Fire risk', value: `${world.fireRisk[i]}` });
    rows.push({ label: 'Pollution', value: `${world.pollution[i]}` });
    rows.push({ label: 'Noise', value: `${world.noise[i]}` });
    rows.push({
      label: 'Coverage',
      value: `Fire ${world.fireCover[i]}%, police ${world.policeCover[i]}%, health ${world.healthCover[i]}%, school ${world.educationCover[i]}%`,
    });
  }
  if (!water) rows.push({ label: 'Height', value: `${world.elevation[i]} steps above water` });
  const explanations = water ? [] : explainTile(world, x, y, heatmap);
  return { x, y, title, capacity, rows, explanations, repair };
}
