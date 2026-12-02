/**
 * Schema checks for the data files (PRD §6.3: "data-driven content with typed schemas"). The types
 * catch shape errors at compile time; these checks catch bad values (a zero range, a footprint that
 * does not fit the Lot layers, a negative upkeep). `scripts/validate-data.ts` runs them at build
 * time, and the unit tests run them too.
 */
import { DISASTER_IDS, DISASTER_TYPES, FLOOD, type DisasterType } from './disasters.ts';
import { LEISURE_IDS, LEISURE_TYPES, type LeisureType } from './leisure.ts';
import { PARK_IDS, PARK_TYPES, type ParkType } from './parks.ts';
import { SCENARIOS, type Scenario } from './scenarios.ts';
import {
  POWER_PLANT_IDS,
  POWER_PLANT_TYPES,
  WATER_PUMP_IDS,
  WATER_PUMP_TYPES,
  type PowerPlantType,
  type WaterPumpType,
} from './utilities.ts';
import { SERVICE_IDS, SERVICE_TYPES, type Footprint, type ServiceType } from './services.ts';
import {
  AIRPORT_TYPE,
  BUS_STOP_TYPE,
  BRIDGE_IDS,
  BRIDGE_TYPES,
  JUNCTION_TYPE,
  TRAFFIC_CONTROL_IDS,
  TRAFFIC_CONTROL_TYPES,
  NETWORK_IDS,
  NETWORK_TYPES,
  STATION_TYPE,
  type AirportType,
  type BridgeType,
  type NetworkType,
  type StationType,
} from './transport.ts';

const CATEGORIES = new Set(['fire', 'police', 'health', 'education']);
/** Footprint sides are stored in Uint8 Lot layers, and sprites must fit the 2048 px atlas. */
const MAX_FOOTPRINT_SIDE = 12;
/** Effects are added to Layers with these maximum values. */
const MAX_HAPPINESS = 100;
const MAX_LAND_VALUE = 255;
const MAX_NOISE = 100;
const MAX_TRAFFIC = 255;

function wholeNumber(
  errors: string[],
  where: string,
  value: unknown,
  min: number,
  max = Infinity,
): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    errors.push(
      `${where} must be a whole number from ${min}${max === Infinity ? ' up' : ` to ${max}`}, got ${String(value)}`,
    );
  }
}

function checkFootprint(errors: string[], where: string, footprint: Footprint | undefined): void {
  if (!footprint || typeof footprint !== 'object') {
    errors.push(`${where}.footprint is missing`);
    return;
  }
  wholeNumber(errors, `${where}.footprint.w`, footprint.w, 1, MAX_FOOTPRINT_SIDE);
  wholeNumber(errors, `${where}.footprint.h`, footprint.h, 1, MAX_FOOTPRINT_SIDE);
}

function checkName(errors: string[], where: string, name: unknown): void {
  if (typeof name !== 'string' || name.trim() === '') errors.push(`${where}.name is empty`);
}

/** Problems with the Service building types, or an empty list when they are valid. */
export function validateServiceTypes(
  types: Readonly<Record<string, ServiceType>> = SERVICE_TYPES,
  ids: readonly string[] = SERVICE_IDS,
): string[] {
  const errors: string[] = [];
  for (const id of ids) if (!types[id]) errors.push(`Service type ${id} is not defined`);
  for (const [key, type] of Object.entries(types)) {
    const where = `services.${key}`;
    if (!ids.includes(key)) errors.push(`${where} is not a known service id`);
    if (type.id !== key) errors.push(`${where}.id must be "${key}", got "${type.id}"`);
    checkName(errors, where, type.name);
    if (!CATEGORIES.has(type.category))
      errors.push(`${where}.category "${type.category}" is not a service category`);
    checkFootprint(errors, where, type.footprint);
    wholeNumber(errors, `${where}.range`, type.range, 1, 64);
    wholeNumber(errors, `${where}.capacity`, type.capacity, 1);
    wholeNumber(errors, `${where}.cost`, type.cost, 0);
    wholeNumber(errors, `${where}.upkeep`, type.upkeep, 0);
  }
  return errors;
}

/** Problems with the Leisure venue types, or an empty list when they are valid. */
export function validateLeisureTypes(
  types: Readonly<Record<string, LeisureType>> = LEISURE_TYPES,
  ids: readonly string[] = LEISURE_IDS,
): string[] {
  const errors: string[] = [];
  for (const id of ids) if (!types[id]) errors.push(`Leisure venue ${id} is not defined`);
  for (const [key, type] of Object.entries(types)) {
    const where = `leisure.${key}`;
    if (!ids.includes(key)) errors.push(`${where} is not a known leisure venue id`);
    if (type.id !== key) errors.push(`${where}.id must be "${key}", got "${type.id}"`);
    checkName(errors, where, type.name);
    checkFootprint(errors, where, type.footprint);
    wholeNumber(errors, `${where}.unlockPopulation`, type.unlockPopulation, 0);
    wholeNumber(errors, `${where}.range`, type.range, 1, 64);
    wholeNumber(errors, `${where}.cost`, type.cost, 0);
    wholeNumber(errors, `${where}.upkeep`, type.upkeep, 0);
    const effects = type.effects;
    if (!effects || typeof effects !== 'object') {
      errors.push(`${where}.effects is missing`);
      continue;
    }
    wholeNumber(errors, `${where}.effects.happiness`, effects.happiness, 0, MAX_HAPPINESS);
    wholeNumber(errors, `${where}.effects.landValue`, effects.landValue, 0, MAX_LAND_VALUE);
    wholeNumber(errors, `${where}.effects.noise`, effects.noise, 0, MAX_NOISE);
    wholeNumber(errors, `${where}.effects.noiseRange`, effects.noiseRange, 1, 64);
    wholeNumber(errors, `${where}.effects.traffic`, effects.traffic, 0, MAX_TRAFFIC);
    wholeNumber(errors, `${where}.effects.trafficRange`, effects.trafficRange, 1, 64);
  }
  return errors;
}

export interface TransportData {
  readonly networks: Readonly<Record<string, NetworkType>>;
  readonly bridges: Readonly<Record<string, BridgeType>>;
  readonly station: StationType;
  readonly airport: AirportType;
}

const TRANSPORT: TransportData = {
  networks: NETWORK_TYPES,
  bridges: BRIDGE_TYPES,
  station: STATION_TYPE,
  airport: AIRPORT_TYPE,
};

/** Problems with the networks, Bridge types, Station, Junction and Airport, or an empty list. */
export function validateTransportTypes(data: TransportData = TRANSPORT): string[] {
  const errors: string[] = [];
  const networks = NETWORK_IDS as readonly string[];
  for (const id of networks) if (!data.networks[id]) errors.push(`Network ${id} is not defined`);
  for (const [key, type] of Object.entries(data.networks)) {
    const where = `networks.${key}`;
    if (!networks.includes(key)) errors.push(`${where} is not a known network id`);
    if (type.id !== key) errors.push(`${where}.id must be "${key}", got "${type.id}"`);
    checkName(errors, where, type.name);
    wholeNumber(errors, `${where}.costPerTile`, type.costPerTile, 0);
    wholeNumber(errors, `${where}.upkeepPerTile`, type.upkeepPerTile, 0);
    wholeNumber(errors, `${where}.capacity`, type.capacity, 1);
  }

  const bridges = BRIDGE_IDS as readonly string[];
  for (const id of bridges) if (!data.bridges[id]) errors.push(`Bridge type ${id} is not defined`);
  if (Object.keys(data.bridges).length > 254)
    errors.push('At most 254 Bridge types fit the Uint8 bridge Layer');
  for (const [key, type] of Object.entries(data.bridges)) {
    const where = `bridges.${key}`;
    if (!bridges.includes(key)) errors.push(`${where} is not a known Bridge type id`);
    if (type.id !== key) errors.push(`${where}.id must be "${key}", got "${type.id}"`);
    checkName(errors, where, type.name);
    if (!networks.includes(type.network))
      errors.push(`${where}.network "${type.network}" is not a network`);
    wholeNumber(errors, `${where}.maxSpan`, type.maxSpan, 1, 64);
    wholeNumber(errors, `${where}.costPerTile`, type.costPerTile, 0);
    wholeNumber(errors, `${where}.upkeepPerTile`, type.upkeepPerTile, 0);
    if (type.landmark !== null) {
      if (typeof type.landmark !== 'object') {
        errors.push(`${where}.landmark must be an object or null`);
      } else {
        wholeNumber(
          errors,
          `${where}.landmark.landValue`,
          type.landmark.landValue,
          1,
          MAX_LAND_VALUE,
        );
        wholeNumber(errors, `${where}.landmark.range`, type.landmark.range, 1, 64);
      }
    }
  }
  for (const network of networks) {
    if (!Object.values(data.bridges).some((b) => b.network === network))
      errors.push(`Network ${network} has no Bridge type`);
  }

  const { station, airport } = data;
  checkName(errors, 'station', station.name);
  checkFootprint(errors, 'station', station.footprint);
  if (station.footprint.w !== 1 || station.footprint.h !== 1)
    errors.push('station.footprint must be 1x1: a Station sits on one straight track tile');
  wholeNumber(errors, 'station.capacity', station.capacity, 1);
  wholeNumber(errors, 'station.cost', station.cost, 0);
  wholeNumber(errors, 'station.upkeep', station.upkeep, 0);

  checkName(errors, 'junction', JUNCTION_TYPE.name);
  wholeNumber(errors, 'junction.cost', JUNCTION_TYPE.cost, 0);
  wholeNumber(errors, 'junction.upkeep', JUNCTION_TYPE.upkeep, 0);

  for (const id of TRAFFIC_CONTROL_IDS) {
    const type = TRAFFIC_CONTROL_TYPES[id];
    const where = `trafficControls.${id}`;
    if (!type) {
      errors.push(`Traffic control ${id} is not defined`);
      continue;
    }
    if (type.id !== id) errors.push(`${where}.id must be "${id}", got "${type.id}"`);
    checkName(errors, where, type.name);
    wholeNumber(errors, `${where}.cost`, type.cost, 0);
    wholeNumber(errors, `${where}.upkeep`, type.upkeep, 0);
    wholeNumber(errors, `${where}.capacityBonusPercent`, type.capacityBonusPercent, 0, 400);
    wholeNumber(errors, `${where}.noiseReduction`, type.noiseReduction, 0, MAX_NOISE);
    wholeNumber(errors, `${where}.noiseRange`, type.noiseRange, 0, 64);
  }

  checkName(errors, 'airport', airport.name);
  checkFootprint(errors, 'airport', airport.footprint);
  wholeNumber(errors, 'airport.unlockPopulation', airport.unlockPopulation, 0);
  wholeNumber(errors, 'airport.demand.commercial', airport.demand?.commercial, 0, 100);
  wholeNumber(errors, 'airport.demand.industrial', airport.demand?.industrial, 0, 100);
  wholeNumber(errors, 'airport.noise', airport.noise, 0, MAX_NOISE);
  wholeNumber(errors, 'airport.noiseRange', airport.noiseRange, 1, 64);
  wholeNumber(errors, 'airport.cost', airport.cost, 0);
  wholeNumber(errors, 'airport.upkeep', airport.upkeep, 0);
  return errors;
}

/** Problems with the bus stop, or an empty list. */
export function validateBusStop(stop = BUS_STOP_TYPE): string[] {
  const errors: string[] = [];
  checkName(errors, 'busStop', stop.name);
  checkFootprint(errors, 'busStop', stop.footprint);
  if (stop.footprint.w !== 1 || stop.footprint.h !== 1)
    errors.push('busStop.footprint must be 1x1');
  wholeNumber(errors, 'busStop.capacity', stop.capacity, 1);
  wholeNumber(errors, 'busStop.busOccupancy', stop.busOccupancy, 1, 200);
  wholeNumber(errors, 'busStop.cost', stop.cost, 0);
  wholeNumber(errors, 'busStop.upkeep', stop.upkeep, 0);
  return errors;
}

/** Problems with the park and landmark types, or an empty list. */
export function validateParkTypes(
  types: Readonly<Record<string, ParkType>> = PARK_TYPES,
  ids: readonly string[] = PARK_IDS,
): string[] {
  const errors: string[] = [];
  for (const id of ids) if (!types[id]) errors.push(`Park type ${id} is not defined`);
  for (const [key, type] of Object.entries(types)) {
    const where = `parks.${key}`;
    if (!ids.includes(key)) errors.push(`${where} is not a known park id`);
    if (type.id !== key) errors.push(`${where}.id must be "${key}", got "${type.id}"`);
    checkName(errors, where, type.name);
    if (typeof type.landmark !== 'boolean') errors.push(`${where}.landmark must be true or false`);
    checkFootprint(errors, where, type.footprint);
    wholeNumber(errors, `${where}.range`, type.range, 1, 64);
    wholeNumber(errors, `${where}.landValue`, type.landValue, 0, MAX_LAND_VALUE);
    wholeNumber(errors, `${where}.happiness`, type.happiness, 0, MAX_HAPPINESS);
    wholeNumber(errors, `${where}.unlockPopulation`, type.unlockPopulation, 0);
    wholeNumber(errors, `${where}.cost`, type.cost, 0);
    wholeNumber(errors, `${where}.upkeep`, type.upkeep, 0);
  }
  return errors;
}

/** Air pollution is added to a Uint8 Layer. */
const MAX_POLLUTION = 255;

/** Problems with the power plant and water pump types, or an empty list when they are valid. */
export function validateUtilityTypes(
  plants: Readonly<Record<string, PowerPlantType>> = POWER_PLANT_TYPES,
  pumps: Readonly<Record<string, WaterPumpType>> = WATER_PUMP_TYPES,
  plantIds: readonly string[] = POWER_PLANT_IDS,
  pumpIds: readonly string[] = WATER_PUMP_IDS,
): string[] {
  const errors: string[] = [];
  for (const id of plantIds) if (!plants[id]) errors.push(`Power plant ${id} is not defined`);
  for (const id of pumpIds) if (!pumps[id]) errors.push(`Water pump ${id} is not defined`);
  const common = (where: string, key: string, type: PowerPlantType | WaterPumpType): void => {
    if (type.id !== key) errors.push(`${where}.id must be "${key}", got "${type.id}"`);
    checkName(errors, where, type.name);
    if (typeof type.blurb !== 'string' || type.blurb.trim() === '')
      errors.push(`${where}.blurb is empty`);
    checkFootprint(errors, where, type.footprint);
    wholeNumber(errors, `${where}.capacity`, type.capacity, 1);
    wholeNumber(errors, `${where}.cost`, type.cost, 0);
    wholeNumber(errors, `${where}.upkeep`, type.upkeep, 0);
    wholeNumber(errors, `${where}.unlockPopulation`, type.unlockPopulation, 0);
  };
  for (const [key, type] of Object.entries(plants)) {
    const where = `powerPlants.${key}`;
    if (!plantIds.includes(key)) errors.push(`${where} is not a known power plant id`);
    common(where, key, type);
    wholeNumber(errors, `${where}.pollution`, type.pollution, 0, MAX_POLLUTION);
    wholeNumber(errors, `${where}.pollutionRange`, type.pollutionRange, 1, 64);
    if (typeof type.smoke !== 'boolean') errors.push(`${where}.smoke must be true or false`);
    if (typeof type.nearWater !== 'boolean')
      errors.push(`${where}.nearWater must be true or false`);
  }
  for (const [key, type] of Object.entries(pumps)) {
    const where = `waterPumps.${key}`;
    if (!pumpIds.includes(key)) errors.push(`${where} is not a known water pump id`);
    common(where, key, type);
    if (type.source !== 'surface' && type.source !== 'ground')
      errors.push(`${where}.source must be "surface" or "ground", got "${String(type.source)}"`);
  }
  return errors;
}

/** Problems with the disaster types, or an empty list. */
export function validateDisasterTypes(
  types: Readonly<Record<string, DisasterType>> = DISASTER_TYPES,
  ids: readonly string[] = DISASTER_IDS,
): string[] {
  const errors: string[] = [];
  for (const id of ids) if (!types[id]) errors.push(`Disaster type ${id} is not defined`);
  for (const [key, type] of Object.entries(types)) {
    const where = `disasters.${key}`;
    if (!ids.includes(key)) errors.push(`${where} is not a known disaster id`);
    if (type.id !== key) errors.push(`${where}.id must be "${key}", got "${type.id}"`);
    checkName(errors, where, type.name);
    wholeNumber(errors, `${where}.warningTicks`, type.warningTicks, 1, 1000);
    wholeNumber(errors, `${where}.impactTicks`, type.impactTicks, 1, 1000);
    wholeNumber(errors, `${where}.recoveryTicks`, type.recoveryTicks, 1, 1000);
    wholeNumber(errors, `${where}.chancePerMille`, type.chancePerMille, 0, 1000);
    wholeNumber(errors, `${where}.minPopulation`, type.minPopulation, 0);
  }
  wholeNumber(errors, 'flood.level', FLOOD.level, 1, 8);
  return errors;
}

const GOAL_KINDS = new Set(['population', 'funds', 'happiness', 'jobs', 'positiveBudget']);

/** Problems with the Scenarios, or an empty list. */
export function validateScenarios(scenarios: readonly Scenario[] = SCENARIOS): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const scenario of scenarios) {
    const where = `scenarios.${scenario.id}`;
    if (!/^[a-z][a-z0-9-]*$/.test(scenario.id)) errors.push(`${where}.id must be kebab-case`);
    if (seen.has(scenario.id)) errors.push(`${where} is defined twice`);
    seen.add(scenario.id);
    checkName(errors, where, scenario.name);
    if (typeof scenario.description !== 'string' || scenario.description.trim() === '')
      errors.push(`${where}.description is empty`);
    wholeNumber(errors, `${where}.seed`, scenario.seed, 0, 0xffffffff);
    if (![64, 128, 256].includes(scenario.size))
      errors.push(`${where}.size must be 64, 128 or 256`);
    wholeNumber(errors, `${where}.startingFunds`, scenario.startingFunds, 0);
    wholeNumber(errors, `${where}.months`, scenario.months, 1, 1200);
    if (scenario.goals.length === 0) errors.push(`${where} has no goals`);
    for (const [k, goal] of scenario.goals.entries()) {
      if (!GOAL_KINDS.has(goal.kind)) errors.push(`${where}.goals[${k}].kind is unknown`);
      wholeNumber(errors, `${where}.goals[${k}].target`, goal.target, 0);
    }
    for (const [k, disaster] of scenario.disasters.entries()) {
      if (!(DISASTER_IDS as readonly string[]).includes(disaster.type))
        errors.push(`${where}.disasters[${k}].type is unknown`);
      wholeNumber(errors, `${where}.disasters[${k}].month`, disaster.month, 1, scenario.months);
    }
  }
  return errors;
}

/** Every data problem, across all data files. */
export function validateAllData(): string[] {
  return [
    ...validateServiceTypes(),
    ...validateLeisureTypes(),
    ...validateTransportTypes(),
    ...validateBusStop(),
    ...validateParkTypes(),
    ...validateUtilityTypes(),
    ...validateDisasterTypes(),
    ...validateScenarios(),
  ];
}
