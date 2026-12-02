/**
 * Power plant and water pump types (PRD §5.5; glossary: Power plant, Water pump). Every plant feeds
 * the power lines, cables and Buildings it touches with its `capacity`; every pump feeds the roads
 * and water pipes it touches. They differ in size, price, upkeep, pollution and where they may go.
 * Every figure is a whole number (ADR-0002); the schema is checked at build time by
 * `validateUtilityTypes`.
 *
 * The first entry of each list is the original utility (`powerPlant`, a coal-fired station, and
 * `waterPump`, a riverside pump house), so saves and key bindings that name them keep working.
 *
 * This file has no runtime imports, so the build-time check can load it directly with Node.
 */
import type { Footprint } from './services.ts';

export const POWER_PLANT_IDS = [
  'powerPlant',
  'dieselGenerator',
  'windTurbine',
  'windFarm',
  'solarFarm',
  'gasPowerStation',
  'biomassPowerStation',
  'energyFromWaste',
  'geothermalPowerStation',
  'tidalPowerStation',
  'hydroelectricPowerStation',
  'solarTower',
  'nuclearPowerStation',
  'fusionReactor',
] as const;
export type PowerPlantId = (typeof POWER_PLANT_IDS)[number];

export const WATER_PUMP_IDS = [
  'waterPump',
  'windPump',
  'rainwaterTanks',
  'boreholePump',
  'waterTower',
  'intakeTower',
  'pumpingStation',
  'desalinationPlant',
  'treatmentWorks',
] as const;
export type WaterPumpId = (typeof WATER_PUMP_IDS)[number];

export interface PowerPlantType {
  readonly id: PowerPlantId;
  /** Name shown in the tool palette and the query panel. */
  readonly name: string;
  /** What it is, for the tool hint ("Burns gas; ..."). */
  readonly blurb: string;
  readonly footprint: Footprint;
  /** Power units it supplies every Month while it works. */
  readonly capacity: number;
  /** Price to build, charged to the city's funds when it is placed. */
  readonly cost: number;
  /** Charged at every Month boundary. */
  readonly upkeep: number;
  /** Air pollution on its footprint (0 for clean plants), fading to nothing beyond the range. */
  readonly pollution: number;
  readonly pollutionRange: number;
  /** True when it has a chimney that smokes while it works. */
  readonly smoke: boolean;
  /** True when it must be placed right beside water (for cooling water or to turn the tide). */
  readonly nearWater: boolean;
  /** The population the city needs before it can be built (0: always available). */
  readonly unlockPopulation: number;
}

/**
 * Where a pump's water comes from: `surface` pumps draw from the river, lake or sea beside them,
 * so they must be placed next to water; `ground` pumps draw from wells or rain and go anywhere.
 */
export type WaterSource = 'surface' | 'ground';

export interface WaterPumpType {
  readonly id: WaterPumpId;
  readonly name: string;
  readonly blurb: string;
  readonly footprint: Footprint;
  /** Water units it supplies every Month. */
  readonly capacity: number;
  readonly cost: number;
  readonly upkeep: number;
  readonly source: WaterSource;
  readonly unlockPopulation: number;
}

export const POWER_PLANT_TYPES: Readonly<Record<PowerPlantId, PowerPlantType>> = {
  powerPlant: {
    id: 'powerPlant',
    name: 'Coal power station',
    blurb: 'Burns coal: cheap, steady power, but it pollutes',
    footprint: { w: 2, h: 2 },
    capacity: 400,
    cost: 4000,
    upkeep: 150,
    pollution: 40,
    pollutionRange: 6,
    smoke: true,
    nearWater: false,
    unlockPopulation: 0,
  },
  dieselGenerator: {
    id: 'dieselGenerator',
    name: 'Diesel generator',
    blurb: 'A small, cheap stopgap that pollutes',
    footprint: { w: 1, h: 1 },
    capacity: 100,
    cost: 900,
    upkeep: 50,
    pollution: 20,
    pollutionRange: 4,
    smoke: true,
    nearWater: false,
    unlockPopulation: 0,
  },
  windTurbine: {
    id: 'windTurbine',
    name: 'Wind turbine',
    blurb: 'Clean power from a single turbine',
    footprint: { w: 1, h: 1 },
    capacity: 60,
    cost: 1200,
    upkeep: 10,
    pollution: 0,
    pollutionRange: 1,
    smoke: false,
    nearWater: false,
    unlockPopulation: 0,
  },
  windFarm: {
    id: 'windFarm',
    name: 'Wind farm',
    blurb: 'Clean power from a field of turbines',
    footprint: { w: 3, h: 3 },
    capacity: 320,
    cost: 5500,
    upkeep: 50,
    pollution: 0,
    pollutionRange: 1,
    smoke: false,
    nearWater: false,
    unlockPopulation: 0,
  },
  solarFarm: {
    id: 'solarFarm',
    name: 'Solar farm',
    blurb: 'Clean power from rows of solar panels',
    footprint: { w: 3, h: 3 },
    capacity: 260,
    cost: 5000,
    upkeep: 30,
    pollution: 0,
    pollutionRange: 1,
    smoke: false,
    nearWater: false,
    unlockPopulation: 0,
  },
  gasPowerStation: {
    id: 'gasPowerStation',
    name: 'Gas power station',
    blurb: 'Burns gas: plenty of power, with less pollution than coal',
    footprint: { w: 3, h: 2 },
    capacity: 900,
    cost: 9000,
    upkeep: 250,
    pollution: 30,
    pollutionRange: 5,
    smoke: true,
    nearWater: false,
    unlockPopulation: 1000,
  },
  biomassPowerStation: {
    id: 'biomassPowerStation',
    name: 'Biomass power station',
    blurb: 'Burns wood pellets and crop waste; some pollution',
    footprint: { w: 3, h: 3 },
    capacity: 650,
    cost: 7500,
    upkeep: 220,
    pollution: 30,
    pollutionRange: 5,
    smoke: true,
    nearWater: false,
    unlockPopulation: 1000,
  },
  energyFromWaste: {
    id: 'energyFromWaste',
    name: 'Energy-from-waste plant',
    blurb: "Burns the city's rubbish for power; some pollution",
    footprint: { w: 3, h: 3 },
    capacity: 500,
    cost: 8000,
    upkeep: 180,
    pollution: 25,
    pollutionRange: 5,
    smoke: true,
    nearWater: false,
    unlockPopulation: 1500,
  },
  geothermalPowerStation: {
    id: 'geothermalPowerStation',
    name: 'Geothermal power station',
    blurb: 'Steam from deep underground: almost clean power',
    footprint: { w: 3, h: 3 },
    capacity: 800,
    cost: 11000,
    upkeep: 160,
    pollution: 5,
    pollutionRange: 3,
    smoke: false,
    nearWater: false,
    unlockPopulation: 2500,
  },
  tidalPowerStation: {
    id: 'tidalPowerStation',
    name: 'Tidal power station',
    blurb: 'Clean power from the tide; must be beside water',
    footprint: { w: 2, h: 2 },
    capacity: 600,
    cost: 9500,
    upkeep: 120,
    pollution: 0,
    pollutionRange: 1,
    smoke: false,
    nearWater: true,
    unlockPopulation: 2000,
  },
  hydroelectricPowerStation: {
    id: 'hydroelectricPowerStation',
    name: 'Hydroelectric power station',
    blurb: 'Clean power from flowing water; must be beside water',
    footprint: { w: 3, h: 2 },
    capacity: 1000,
    cost: 12000,
    upkeep: 140,
    pollution: 0,
    pollutionRange: 1,
    smoke: false,
    nearWater: true,
    unlockPopulation: 2000,
  },
  solarTower: {
    id: 'solarTower',
    name: 'Solar power tower',
    blurb: 'Mirrors focus the sun on a tower: clean power',
    footprint: { w: 4, h: 4 },
    capacity: 900,
    cost: 15000,
    upkeep: 180,
    pollution: 0,
    pollutionRange: 1,
    smoke: false,
    nearWater: false,
    unlockPopulation: 4000,
  },
  nuclearPowerStation: {
    id: 'nuclearPowerStation',
    name: 'Nuclear power station',
    blurb: 'Huge, clean, dear power; needs cooling water beside it',
    footprint: { w: 4, h: 4 },
    capacity: 3000,
    cost: 35000,
    upkeep: 900,
    pollution: 0,
    pollutionRange: 1,
    smoke: false,
    nearWater: true,
    unlockPopulation: 6000,
  },
  fusionReactor: {
    id: 'fusionReactor',
    name: 'Fusion reactor',
    blurb: 'The most power of all, and the dearest',
    footprint: { w: 5, h: 5 },
    capacity: 8000,
    cost: 90000,
    upkeep: 2200,
    pollution: 0,
    pollutionRange: 1,
    smoke: false,
    nearWater: false,
    unlockPopulation: 9000,
  },
};

export const WATER_PUMP_TYPES: Readonly<Record<WaterPumpId, WaterPumpType>> = {
  waterPump: {
    id: 'waterPump',
    name: 'Water pump',
    blurb: 'A pump house that draws from the river, lake or sea beside it',
    footprint: { w: 1, h: 1 },
    capacity: 300,
    cost: 800,
    upkeep: 40,
    source: 'surface',
    unlockPopulation: 0,
  },
  windPump: {
    id: 'windPump',
    name: 'Wind pump',
    blurb: 'The wind lifts water from a well: tiny, cheap, goes anywhere',
    footprint: { w: 1, h: 1 },
    capacity: 70,
    cost: 450,
    upkeep: 6,
    source: 'ground',
    unlockPopulation: 0,
  },
  rainwaterTanks: {
    id: 'rainwaterTanks',
    name: 'Rainwater harvesting tanks',
    blurb: 'Catches and stores rain: goes anywhere',
    footprint: { w: 2, h: 2 },
    capacity: 110,
    cost: 700,
    upkeep: 10,
    source: 'ground',
    unlockPopulation: 0,
  },
  boreholePump: {
    id: 'boreholePump',
    name: 'Borehole pump',
    blurb: 'Pumps groundwater from a deep well: goes anywhere',
    footprint: { w: 1, h: 1 },
    capacity: 150,
    cost: 900,
    upkeep: 25,
    source: 'ground',
    unlockPopulation: 0,
  },
  waterTower: {
    id: 'waterTower',
    name: 'Water tower',
    blurb: 'A well and a raised tank that keeps the pressure up: goes anywhere',
    footprint: { w: 1, h: 1 },
    capacity: 220,
    cost: 1400,
    upkeep: 30,
    source: 'ground',
    unlockPopulation: 500,
  },
  intakeTower: {
    id: 'intakeTower',
    name: 'Reservoir intake',
    blurb: 'An intake tower that draws from the water beside it',
    footprint: { w: 1, h: 1 },
    capacity: 450,
    cost: 1300,
    upkeep: 45,
    source: 'surface',
    unlockPopulation: 500,
  },
  pumpingStation: {
    id: 'pumpingStation',
    name: 'Victorian pumping station',
    blurb: 'A grand engine house that draws from the water beside it',
    footprint: { w: 2, h: 2 },
    capacity: 1000,
    cost: 3500,
    upkeep: 90,
    source: 'surface',
    unlockPopulation: 1200,
  },
  desalinationPlant: {
    id: 'desalinationPlant',
    name: 'Desalination plant',
    blurb: 'Makes fresh water from the sea or lake beside it',
    footprint: { w: 3, h: 2 },
    capacity: 1800,
    cost: 9000,
    upkeep: 260,
    source: 'surface',
    unlockPopulation: 2500,
  },
  treatmentWorks: {
    id: 'treatmentWorks',
    name: 'Water treatment works',
    blurb: 'Cleans river water for a whole city',
    footprint: { w: 3, h: 3 },
    capacity: 2500,
    cost: 8000,
    upkeep: 200,
    source: 'surface',
    unlockPopulation: 3000,
  },
};
