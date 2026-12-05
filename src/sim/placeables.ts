/**
 * Player-placed Buildings: utilities, Service buildings, Leisure venues, Stations and the Airport.
 * Maps each serialisable name to its `BuildingKind` and to its data (footprint, range, capacity,
 * upkeep, unlock).
 */
import { LEISURE_IDS, LEISURE_TYPES, type LeisureId, type LeisureType } from '../data/leisure';
import { PARK_IDS, PARK_TYPES, type ParkId, type ParkType } from '../data/parks';
import { AIRPORT_TYPE, BUS_STOP_TYPE, STATION_TYPE } from '../data/transport';
import {
  POWER_PLANT_IDS,
  POWER_PLANT_TYPES,
  WATER_PUMP_IDS,
  WATER_PUMP_TYPES,
  type PowerPlantId,
  type PowerPlantType,
  type WaterPumpId,
  type WaterPumpType,
} from '../data/utilities';
import {
  SERVICE_IDS,
  SERVICE_TYPES,
  type Footprint,
  type ServiceCategory,
  type ServiceId,
  type ServiceType,
} from '../data/services';
import { BuildingKind, type PlaceableKind } from './world';

/** Player-placed Buildings, by their serialisable name. */
export const PLACEABLE_KINDS = {
  powerPlant: BuildingKind.PowerPlant,
  waterPump: BuildingKind.WaterPump,
  fireStation: BuildingKind.FireStation,
  policeStation: BuildingKind.PoliceStation,
  clinic: BuildingKind.Clinic,
  hospital: BuildingKind.Hospital,
  school: BuildingKind.School,
  footballStadium: BuildingKind.FootballStadium,
  iceRink: BuildingKind.IceRink,
  station: BuildingKind.Station,
  airport: BuildingKind.Airport,
  busStop: BuildingKind.BusStop,
  smallPark: BuildingKind.SmallPark,
  plaza: BuildingKind.Plaza,
  largePark: BuildingKind.LargePark,
  monument: BuildingKind.Monument,
  clockTower: BuildingKind.ClockTower,
  observationWheel: BuildingKind.ObservationWheel,
  fireHeadquarters: BuildingKind.FireHeadquarters,
  firePost: BuildingKind.FirePost,
  policeHeadquarters: BuildingKind.PoliceHeadquarters,
  policeBox: BuildingKind.PoliceBox,
  courthouse: BuildingKind.Courthouse,
  prison: BuildingKind.Prison,
  ambulanceStation: BuildingKind.AmbulanceStation,
  careHome: BuildingKind.CareHome,
  pharmacy: BuildingKind.Pharmacy,
  library: BuildingKind.Library,
  nursery: BuildingKind.Nursery,
  college: BuildingKind.College,
  university: BuildingKind.University,
  playground: BuildingKind.Playground,
  picnicArea: BuildingKind.PicnicArea,
  communityGarden: BuildingKind.CommunityGarden,
  splashPad: BuildingKind.SplashPad,
  basketballCourt: BuildingKind.BasketballCourt,
  allotments: BuildingKind.Allotments,
  skatePark: BuildingKind.SkatePark,
  tennisCourts: BuildingKind.TennisCourts,
  bowlingGreen: BuildingKind.BowlingGreen,
  duckPond: BuildingKind.DuckPond,
  roseGarden: BuildingKind.RoseGarden,
  bandstand: BuildingKind.Bandstand,
  wildflowerMeadow: BuildingKind.WildflowerMeadow,
  dogPark: BuildingKind.DogPark,
  rockGarden: BuildingKind.RockGarden,
  hedgeMaze: BuildingKind.HedgeMaze,
  townHall: BuildingKind.TownHall,
  cathedral: BuildingKind.Cathedral,
  parishChurch: BuildingKind.ParishChurch,
  castleKeep: BuildingKind.CastleKeep,
  windmill: BuildingKind.Windmill,
  lighthouse: BuildingKind.Lighthouse,
  pagoda: BuildingKind.Pagoda,
  memorialArch: BuildingKind.MemorialArch,
  broadcastTower: BuildingKind.BroadcastTower,
  observatory: BuildingKind.Observatory,
  palmHouse: BuildingKind.PalmHouse,
  cinema: BuildingKind.Cinema,
  theatre: BuildingKind.Theatre,
  concertHall: BuildingKind.ConcertHall,
  museum: BuildingKind.Museum,
  artGallery: BuildingKind.ArtGallery,
  aquarium: BuildingKind.Aquarium,
  zoo: BuildingKind.Zoo,
  lido: BuildingKind.Lido,
  bowlingAlley: BuildingKind.BowlingAlley,
  funfair: BuildingKind.Funfair,
  fireTrainingGround: BuildingKind.FireTrainingGround,
  fireWatchtower: BuildingKind.FireWatchtower,
  mountedPolice: BuildingKind.MountedPolice,
  policeTrainingCollege: BuildingKind.PoliceTrainingCollege,
  dentalSurgery: BuildingKind.DentalSurgery,
  childrensHospital: BuildingKind.ChildrensHospital,
  airAmbulanceBase: BuildingKind.AirAmbulanceBase,
  secondarySchool: BuildingKind.SecondarySchool,
  artSchool: BuildingKind.ArtSchool,
  researchInstitute: BuildingKind.ResearchInstitute,
  conservatoire: BuildingKind.Conservatoire,
  sportsCentre: BuildingKind.SportsCentre,
  velodrome: BuildingKind.Velodrome,
  racecourse: BuildingKind.Racecourse,
  golfCourse: BuildingKind.GolfCourse,
  arcade: BuildingKind.Arcade,
  casino: BuildingKind.Casino,
  nightclub: BuildingKind.Nightclub,
  planetarium: BuildingKind.Planetarium,
  scienceCentre: BuildingKind.ScienceCentre,
  operaHouse: BuildingKind.OperaHouse,
  waterPark: BuildingKind.WaterPark,
  climbingCentre: BuildingKind.ClimbingCentre,
  cricketGround: BuildingKind.CricketGround,
  goKartTrack: BuildingKind.GoKartTrack,
  circusTent: BuildingKind.CircusTent,
  tankMuseum: BuildingKind.TankMuseum,
  rocketPad: BuildingKind.RocketPad,
  balloonField: BuildingKind.BalloonField,
  watersportsLake: BuildingKind.WatersportsLake,
  dodgems: BuildingKind.Dodgems,
  motocross: BuildingKind.Motocross,
  miniatureRailway: BuildingKind.MiniatureRailway,
  zipWire: BuildingKind.ZipWire,
  aerodrome: BuildingKind.Aerodrome,
  monsterTruckArena: BuildingKind.MonsterTruckArena,
  fountain: BuildingKind.Fountain,
  japaneseGarden: BuildingKind.JapaneseGarden,
  sculptureGarden: BuildingKind.SculptureGarden,
  boatingLake: BuildingKind.BoatingLake,
  miniGolf: BuildingKind.MiniGolf,
  outdoorGym: BuildingKind.OutdoorGym,
  adventurePlayground: BuildingKind.AdventurePlayground,
  orchard: BuildingKind.Orchard,
  cityFarm: BuildingKind.CityFarm,
  arboretum: BuildingKind.Arboretum,
  bmxTrack: BuildingKind.BmxTrack,
  butterflyHouse: BuildingKind.ButterflyHouse,
  victoryColumn: BuildingKind.VictoryColumn,
  obelisk: BuildingKind.Obelisk,
  abbeyRuins: BuildingKind.AbbeyRuins,
  stoneCircle: BuildingKind.StoneCircle,
  marketCross: BuildingKind.MarketCross,
  observationTower: BuildingKind.ObservationTower,
  mosque: BuildingKind.Mosque,
  synagogue: BuildingKind.Synagogue,
  hinduTemple: BuildingKind.HinduTemple,
  biodome: BuildingKind.Biodome,
  statelyHome: BuildingKind.StatelyHome,
  amphitheatre: BuildingKind.Amphitheatre,
  dieselGenerator: BuildingKind.DieselGenerator,
  windTurbine: BuildingKind.WindTurbine,
  windFarm: BuildingKind.WindFarm,
  solarFarm: BuildingKind.SolarFarm,
  gasPowerStation: BuildingKind.GasPowerStation,
  biomassPowerStation: BuildingKind.BiomassPowerStation,
  energyFromWaste: BuildingKind.EnergyFromWaste,
  geothermalPowerStation: BuildingKind.GeothermalPowerStation,
  tidalPowerStation: BuildingKind.TidalPowerStation,
  hydroelectricPowerStation: BuildingKind.HydroelectricPowerStation,
  solarTower: BuildingKind.SolarTower,
  nuclearPowerStation: BuildingKind.NuclearPowerStation,
  fusionReactor: BuildingKind.FusionReactor,
  windPump: BuildingKind.WindPump,
  rainwaterTanks: BuildingKind.RainwaterTanks,
  boreholePump: BuildingKind.BoreholePump,
  waterTower: BuildingKind.WaterTower,
  intakeTower: BuildingKind.IntakeTower,
  pumpingStation: BuildingKind.PumpingStation,
  desalinationPlant: BuildingKind.DesalinationPlant,
  treatmentWorks: BuildingKind.TreatmentWorks,
} as const satisfies Record<string, PlaceableKind>;
export type PlaceableName = keyof typeof PLACEABLE_KINDS;

export function isPlaceableName(value: unknown): value is PlaceableName {
  return typeof value === 'string' && Object.hasOwn(PLACEABLE_KINDS, value);
}

export function isServiceId(name: string): name is ServiceId {
  return (SERVICE_IDS as readonly string[]).includes(name);
}

export function isLeisureId(name: string): name is LeisureId {
  return (LEISURE_IDS as readonly string[]).includes(name);
}

export function isParkId(name: string): name is ParkId {
  return (PARK_IDS as readonly string[]).includes(name);
}

export function isPowerPlantId(name: string): name is PowerPlantId {
  return (POWER_PLANT_IDS as readonly string[]).includes(name);
}

export function isWaterPumpId(name: string): name is WaterPumpId {
  return (WATER_PUMP_IDS as readonly string[]).includes(name);
}

const NAME_OF_KIND = new Map<number, PlaceableName>(
  Object.entries(PLACEABLE_KINDS).map(([name, kind]) => [kind, name as PlaceableName]),
);

/** The serialisable name of a player-placed Building kind, or null for any other kind. */
export function placeableNameOf(kind: number): PlaceableName | null {
  return NAME_OF_KIND.get(kind) ?? null;
}

/** Footprint of a player-placed Building. */
export function footprintOf(name: PlaceableName): Footprint {
  if (isServiceId(name)) return SERVICE_TYPES[name].footprint;
  if (isLeisureId(name)) return LEISURE_TYPES[name].footprint;
  if (isParkId(name)) return PARK_TYPES[name].footprint;
  if (name === 'station') return STATION_TYPE.footprint;
  if (name === 'busStop') return BUS_STOP_TYPE.footprint;
  if (name === 'airport') return AIRPORT_TYPE.footprint;
  if (isPowerPlantId(name)) return POWER_PLANT_TYPES[name].footprint;
  return WATER_PUMP_TYPES[name as WaterPumpId].footprint;
}

/** Lookup tables indexed by Building kind (stored in a Uint8 Layer), for hot per-tile loops. */
const SERVICE_BY_KIND: (ServiceType | null)[] = new Array<ServiceType | null>(256).fill(null);
const LEISURE_BY_KIND: (LeisureType | null)[] = new Array<LeisureType | null>(256).fill(null);
const PARK_BY_KIND: (ParkType | null)[] = new Array<ParkType | null>(256).fill(null);
const PLANT_BY_KIND: (PowerPlantType | null)[] = new Array<PowerPlantType | null>(256).fill(null);
const PUMP_BY_KIND: (WaterPumpType | null)[] = new Array<WaterPumpType | null>(256).fill(null);
const UPKEEP_BY_KIND = new Int32Array(256);
/**
 * Supply by Building kind (0 for anything that is not a plant or pump). The network loops index
 * these directly, once per tile, so they cost no more than the single-kind compares they replace.
 */
export const PLANT_CAPACITY: Readonly<Int32Array> = new Int32Array(256);
export const PUMP_CAPACITY: Readonly<Int32Array> = new Int32Array(256);
for (const id of POWER_PLANT_IDS) {
  PLANT_BY_KIND[PLACEABLE_KINDS[id]] = POWER_PLANT_TYPES[id];
  (PLANT_CAPACITY as Int32Array)[PLACEABLE_KINDS[id]] = POWER_PLANT_TYPES[id].capacity;
}
for (const id of WATER_PUMP_IDS) {
  PUMP_BY_KIND[PLACEABLE_KINDS[id]] = WATER_PUMP_TYPES[id];
  (PUMP_CAPACITY as Int32Array)[PLACEABLE_KINDS[id]] = WATER_PUMP_TYPES[id].capacity;
}
for (const id of SERVICE_IDS) {
  SERVICE_BY_KIND[PLACEABLE_KINDS[id]] = SERVICE_TYPES[id];
  UPKEEP_BY_KIND[PLACEABLE_KINDS[id]] = SERVICE_TYPES[id].upkeep;
}
for (const id of LEISURE_IDS) {
  LEISURE_BY_KIND[PLACEABLE_KINDS[id]] = LEISURE_TYPES[id];
  UPKEEP_BY_KIND[PLACEABLE_KINDS[id]] = LEISURE_TYPES[id].upkeep;
}
for (const id of PARK_IDS) {
  PARK_BY_KIND[PLACEABLE_KINDS[id]] = PARK_TYPES[id];
  UPKEEP_BY_KIND[PLACEABLE_KINDS[id]] = PARK_TYPES[id].upkeep;
}
UPKEEP_BY_KIND[BuildingKind.Station] = STATION_TYPE.upkeep;
UPKEEP_BY_KIND[BuildingKind.BusStop] = BUS_STOP_TYPE.upkeep;
UPKEEP_BY_KIND[BuildingKind.Airport] = AIRPORT_TYPE.upkeep;

/** The Service building type of a Building kind, or null if it is not a Service building. */
export function serviceTypeOf(kind: number): ServiceType | null {
  return SERVICE_BY_KIND[kind] ?? null;
}

/** The Leisure venue type of a Building kind, or null if it is not a Leisure venue. */
export function leisureTypeOf(kind: number): LeisureType | null {
  return LEISURE_BY_KIND[kind] ?? null;
}

/** The power plant type of a Building kind, or null if it is not a power plant. */
export function powerPlantTypeOf(kind: number): PowerPlantType | null {
  return PLANT_BY_KIND[kind] ?? null;
}

/** True for every kind of power plant (coal, wind, solar, nuclear, ...). */
export function isPowerPlantKind(kind: number): boolean {
  return PLANT_CAPACITY[kind]! > 0;
}

/** Power a plant of this kind supplies (0 if it is not a power plant). */
export function plantCapacityOf(kind: number): number {
  return PLANT_CAPACITY[kind] ?? 0;
}

/** The water pump type of a Building kind, or null if it is not a water pump. */
export function waterPumpTypeOf(kind: number): WaterPumpType | null {
  return PUMP_BY_KIND[kind] ?? null;
}

/** True for every kind of water pump (pump house, borehole, water tower, ...). */
export function isWaterPumpKind(kind: number): boolean {
  return PUMP_CAPACITY[kind]! > 0;
}

/** Water a pump of this kind supplies (0 if it is not a water pump). */
export function pumpCapacityOf(kind: number): number {
  return PUMP_CAPACITY[kind] ?? 0;
}

/** The park or landmark type of a Building kind, or null if it is neither. */
export function parkTypeOf(kind: number): ParkType | null {
  return PARK_BY_KIND[kind] ?? null;
}

/**
 * Monthly upkeep of a Building kind: Service buildings, Leisure venues, parks and landmarks,
 * Stations, bus stops and the Airport (0 for growable Buildings and utilities, whose maintenance
 * is in `balance.ts`).
 */
export function upkeepOf(kind: number): number {
  return UPKEEP_BY_KIND[kind] ?? 0;
}

/**
 * True for Buildings that must touch a road when placed: Service buildings, Leisure venues,
 * Stations, bus stops and the Airport. Parks and landmarks are reached on foot.
 */
export function needsRoadAccess(name: PlaceableName): boolean {
  return (
    isServiceId(name) ||
    isLeisureId(name) ||
    name === 'station' ||
    name === 'busStop' ||
    name === 'airport'
  );
}

/** The population a placeable needs before it unlocks (0 when it is never locked). */
export function unlockPopulationOf(name: PlaceableName): number {
  if (isLeisureId(name)) return LEISURE_TYPES[name].unlockPopulation;
  if (isParkId(name)) return PARK_TYPES[name].unlockPopulation;
  if (name === 'airport') return AIRPORT_TYPE.unlockPopulation;
  if (isPowerPlantId(name)) return POWER_PLANT_TYPES[name].unlockPopulation;
  if (isWaterPumpId(name)) return WATER_PUMP_TYPES[name].unlockPopulation;
  return 0;
}

/** Price to build a placeable, charged to the funds when it is placed. */
export function costOf(name: PlaceableName): number {
  if (isServiceId(name)) return SERVICE_TYPES[name].cost;
  if (isLeisureId(name)) return LEISURE_TYPES[name].cost;
  if (isParkId(name)) return PARK_TYPES[name].cost;
  if (name === 'station') return STATION_TYPE.cost;
  if (name === 'busStop') return BUS_STOP_TYPE.cost;
  if (name === 'airport') return AIRPORT_TYPE.cost;
  if (isPowerPlantId(name)) return POWER_PLANT_TYPES[name].cost;
  return WATER_PUMP_TYPES[name as WaterPumpId].cost;
}

/** Service categories in a fixed order, with the Layer that holds each one's Coverage. */
export const COVERAGE_LAYERS = {
  fire: 'fireCover',
  police: 'policeCover',
  health: 'healthCover',
  education: 'educationCover',
} as const satisfies Record<ServiceCategory, string>;
export const SERVICE_CATEGORIES = Object.keys(COVERAGE_LAYERS) as ServiceCategory[];

export type {
  Footprint,
  LeisureType,
  ParkType,
  PowerPlantType,
  ServiceCategory,
  ServiceType,
  WaterPumpType,
};
