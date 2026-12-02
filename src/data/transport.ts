/**
 * Transport data (PRD §4.3, decisions 30 to 33; glossary: Rail network, Motorway network,
 * Junction, Station, Bridge, Bridge type, Span, Airport). Every figure is a whole number
 * (ADR-0002). The schema is checked by `validateTransportTypes`, which runs at build time
 * (`pnpm data:check`) and in the unit tests.
 *
 * This file has no runtime imports, so the build-time check can load it directly with Node.
 */
import type { Footprint } from './services.ts';

/** The three networks a player draws: roads, passenger rail and motorways. */
export const NETWORK_IDS = ['road', 'rail', 'motorway'] as const;
export type NetworkId = (typeof NETWORK_IDS)[number];

export interface NetworkType {
  readonly id: NetworkId;
  readonly name: string;
  /** Price to build one tile on land, charged to the city's funds. */
  readonly costPerTile: number;
  /**
   * Charged per tile at every Month boundary. Roads have none here: their maintenance is
   * `MAINTENANCE.roadPerTile` in `balance.ts`, part of the monthly budget.
   */
  readonly upkeepPerTile: number;
  /**
   * Trips a tile carries in a Month before it is congested. The traffic Layer shows load as a
   * percentage of this. Rail carries passengers between Stations and has no road capacity.
   */
  readonly capacity: number;
}

export const NETWORK_TYPES: Readonly<Record<NetworkId, NetworkType>> = {
  road: { id: 'road', name: 'Road', costPerTile: 10, upkeepPerTile: 0, capacity: 200 },
  rail: { id: 'rail', name: 'Rail', costPerTile: 40, upkeepPerTile: 1, capacity: 2000 },
  motorway: {
    id: 'motorway',
    name: 'Motorway',
    costPerTile: 60,
    upkeepPerTile: 2,
    capacity: 1200,
  },
};

/** Land value a long, showy Bridge type adds around it, like a landmark. */
export interface LandmarkBonus {
  /** Land value added next to the bridge (0 to 255 scale), fading to nothing at `range`. */
  readonly landValue: number;
  readonly range: number;
}

export interface BridgeType {
  readonly id: BridgeId;
  readonly name: string;
  /** The network the bridge carries. Each Bridge type belongs to exactly one network. */
  readonly network: NetworkId;
  /** The longest Span (tiles between its two ends on land) this type can cross. */
  readonly maxSpan: number;
  /** Price per bridged tile, on top of the network's own cost. */
  readonly costPerTile: number;
  /** Charged per bridged tile at every Month boundary. */
  readonly upkeepPerTile: number;
  /** Long showy types raise land value nearby; null for plain ones. */
  readonly landmark: LandmarkBonus | null;
}

/** Every Bridge type, grouped by network: 4 road, 3 motorway and 3 rail (decision 32). */
export const BRIDGE_IDS = [
  'beam',
  'arch',
  'truss',
  'suspension',
  'concreteViaduct',
  'cableStayed',
  'steelSuspension',
  'brickArchViaduct',
  'steelTruss',
  'cantilever',
] as const;
export type BridgeId = (typeof BRIDGE_IDS)[number];

export const BRIDGE_TYPES: Readonly<Record<BridgeId, BridgeType>> = {
  // Road: beam (short, cheap), arch (medium), truss (medium to long), suspension (long, landmark).
  beam: {
    id: 'beam',
    name: 'Beam bridge',
    network: 'road',
    maxSpan: 3,
    costPerTile: 300,
    upkeepPerTile: 4,
    landmark: null,
  },
  arch: {
    id: 'arch',
    name: 'Arch bridge',
    network: 'road',
    maxSpan: 6,
    costPerTile: 500,
    upkeepPerTile: 6,
    landmark: null,
  },
  truss: {
    id: 'truss',
    name: 'Truss bridge',
    network: 'road',
    maxSpan: 10,
    costPerTile: 700,
    upkeepPerTile: 8,
    landmark: null,
  },
  suspension: {
    id: 'suspension',
    name: 'Suspension bridge',
    network: 'road',
    maxSpan: 18,
    costPerTile: 1200,
    upkeepPerTile: 14,
    landmark: { landValue: 25, range: 10 },
  },
  // Motorway: concrete box-girder viaduct (medium), cable-stayed (long, landmark), steel
  // suspension (very long, landmark).
  concreteViaduct: {
    id: 'concreteViaduct',
    name: 'Concrete viaduct',
    network: 'motorway',
    maxSpan: 8,
    costPerTile: 900,
    upkeepPerTile: 12,
    landmark: null,
  },
  cableStayed: {
    id: 'cableStayed',
    name: 'Cable-stayed bridge',
    network: 'motorway',
    maxSpan: 16,
    costPerTile: 1800,
    upkeepPerTile: 20,
    landmark: { landValue: 30, range: 12 },
  },
  steelSuspension: {
    id: 'steelSuspension',
    name: 'Steel suspension bridge',
    network: 'motorway',
    maxSpan: 24,
    costPerTile: 2600,
    upkeepPerTile: 28,
    landmark: { landValue: 40, range: 14 },
  },
  // Rail: brick arch viaduct (short to medium), steel truss (medium), cantilever (long, landmark).
  brickArchViaduct: {
    id: 'brickArchViaduct',
    name: 'Brick arch viaduct',
    network: 'rail',
    maxSpan: 6,
    costPerTile: 600,
    upkeepPerTile: 6,
    landmark: null,
  },
  steelTruss: {
    id: 'steelTruss',
    name: 'Steel truss bridge',
    network: 'rail',
    maxSpan: 10,
    costPerTile: 900,
    upkeepPerTile: 10,
    landmark: null,
  },
  cantilever: {
    id: 'cantilever',
    name: 'Cantilever bridge',
    network: 'rail',
    maxSpan: 18,
    costPerTile: 1600,
    upkeepPerTile: 18,
    landmark: { landValue: 30, range: 12 },
  },
};

/** The Bridge types of one network, in `BRIDGE_IDS` order (shortest span first). */
export function bridgeIdsFor(network: NetworkId): BridgeId[] {
  return BRIDGE_IDS.filter((id) => BRIDGE_TYPES[id].network === network);
}

/** A Station: a building on the Rail network, with road access, where trips switch modes. */
export interface StationType {
  readonly name: string;
  /** Stations sit on one straight track tile. */
  readonly footprint: Footprint;
  /** Boardings plus alightings a Month it handles before it is crowded. */
  readonly capacity: number;
  readonly cost: number;
  readonly upkeep: number;
}

export const STATION_TYPE: StationType = {
  name: 'Station',
  footprint: { w: 1, h: 1 },
  capacity: 1500,
  cost: 3000,
  upkeep: 80,
};

/** A Junction: the slip road that links a road tile to the motorway beside it. */
export interface JunctionType {
  readonly name: string;
  readonly cost: number;
  readonly upkeep: number;
}

export const JUNCTION_TYPE: JunctionType = { name: 'Junction', cost: 500, upkeep: 10 };

/** The Airport (decision 33): one per city, unlocked by population. */
export interface AirportType {
  readonly name: string;
  readonly footprint: Footprint;
  readonly unlockPopulation: number;
  /** Demand added while the airport works (it needs a road along one side). */
  readonly demand: { readonly commercial: number; readonly industrial: number };
  /** Heavy noise next to the airport (0 to 100 scale), fading to nothing at `noiseRange`. */
  readonly noise: number;
  readonly noiseRange: number;
  readonly cost: number;
  readonly upkeep: number;
}

export const AIRPORT_TYPE: AirportType = {
  name: 'Airport',
  footprint: { w: 6, h: 10 },
  unlockPopulation: 5000,
  demand: { commercial: 15, industrial: 20 },
  noise: 70,
  noiseRange: 16,
  cost: 80000,
  upkeep: 1500,
};

/**
 * A bus stop (PRD §4.2: public transport): a small stop beside a road. Trips board a bus at one
 * stop, ride the road network and leave at another. A full bus is one vehicle on the road.
 */
export interface BusStopType {
  readonly name: string;
  readonly footprint: Footprint;
  /** Boardings plus alightings a Month it handles before it is crowded. */
  readonly capacity: number;
  /** Passengers one bus carries: the road load of `busOccupancy` riders is one trip. */
  readonly busOccupancy: number;
  readonly cost: number;
  readonly upkeep: number;
}

export const BUS_STOP_TYPE: BusStopType = {
  name: 'Bus stop',
  footprint: { w: 1, h: 1 },
  capacity: 600,
  busOccupancy: 30,
  cost: 400,
  upkeep: 15,
};

/**
 * Traffic controls (ADR-0017): traffic lights and roundabouts, the two ways to run a road junction
 * where three or four roads meet, either letting more traffic through the junction tile before it
 * is congested; and speed cameras and speed camera vans on a straight road, which slow the traffic
 * and so quieten the street round them. British crossings (a zebra, and the signalled pelican,
 * puffin, toucan and pegasus) and a central reservation with its own signalled crossing also go on
 * a straight road: traffic slows for them too, so the street is a little quieter.
 */
export const TRAFFIC_CONTROL_IDS = [
  'lights',
  'roundabout',
  'speedCamera',
  'speedCameraVan',
  'zebra',
  'pelican',
  'puffin',
  'toucan',
  'pegasus',
  'reservation',
] as const;
export type TrafficControlId = (typeof TRAFFIC_CONTROL_IDS)[number];

export interface TrafficControlType {
  readonly id: TrafficControlId;
  readonly name: string;
  readonly cost: number;
  readonly upkeep: number;
  /** Percentage added to the junction tile's road capacity. */
  readonly capacityBonusPercent: number;
  /** Noise taken off the tiles round it (0 to 100 scale), fading to nothing at `noiseRange`. */
  readonly noiseReduction: number;
  readonly noiseRange: number;
}

export const TRAFFIC_CONTROL_TYPES: Readonly<Record<TrafficControlId, TrafficControlType>> = {
  // Lights are cheap to build but use power and need servicing; a roundabout costs more to
  // build, needs little upkeep and keeps traffic moving better.
  lights: {
    id: 'lights',
    name: 'Traffic lights',
    cost: 600,
    upkeep: 12,
    capacityBonusPercent: 50,
    noiseReduction: 0,
    noiseRange: 0,
  },
  roundabout: {
    id: 'roundabout',
    name: 'Roundabout',
    cost: 1500,
    upkeep: 4,
    capacityBonusPercent: 80,
    noiseReduction: 0,
    noiseRange: 0,
  },
  // A camera on each pavement: drivers slow down past it.
  speedCamera: {
    id: 'speedCamera',
    name: 'Speed camera',
    cost: 350,
    upkeep: 3,
    capacityBonusPercent: 0,
    noiseReduction: 12,
    noiseRange: 2,
  },
  // A staffed van parked on the pavement: dearer to run, and drivers slow for it all the same.
  speedCameraVan: {
    id: 'speedCameraVan',
    name: 'Speed camera van',
    cost: 150,
    upkeep: 20,
    capacityBonusPercent: 0,
    noiseReduction: 10,
    noiseRange: 2,
  },
  // Crossings (straight road). Traffic slows for them, so they take a little noise off the street
  // round them; the signalled ones cost more to put up and to keep running.
  zebra: {
    id: 'zebra',
    name: 'Zebra crossing',
    cost: 120,
    upkeep: 2,
    capacityBonusPercent: 0,
    noiseReduction: 3,
    noiseRange: 1,
  },
  pelican: {
    id: 'pelican',
    name: 'Pelican crossing',
    cost: 450,
    upkeep: 8,
    capacityBonusPercent: 0,
    noiseReduction: 4,
    noiseRange: 1,
  },
  puffin: {
    id: 'puffin',
    name: 'Puffin crossing',
    cost: 500,
    upkeep: 8,
    capacityBonusPercent: 0,
    noiseReduction: 4,
    noiseRange: 1,
  },
  toucan: {
    id: 'toucan',
    name: 'Toucan crossing',
    cost: 550,
    upkeep: 9,
    capacityBonusPercent: 0,
    noiseReduction: 4,
    noiseRange: 1,
  },
  pegasus: {
    id: 'pegasus',
    name: 'Pegasus crossing',
    cost: 600,
    upkeep: 10,
    capacityBonusPercent: 0,
    noiseReduction: 4,
    noiseRange: 1,
  },
  // A kerbed island down the middle with lit keep-left bollards, signals on it and a crossing
  // through it: it separates the two streams, so the road takes a little more traffic.
  reservation: {
    id: 'reservation',
    name: 'Central reservation',
    cost: 900,
    upkeep: 10,
    capacityBonusPercent: 10,
    noiseReduction: 5,
    noiseRange: 1,
  },
};
