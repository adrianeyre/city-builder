/**
 * Ambient traffic (#112): a light stream of cars, vans and buses driving the Road and Motorway
 * networks round the Explorer. Decoration only, like the moving vehicles on the map: the sim stays
 * paused. Vehicles keep to the left-hand lane, take corners and junctions (and the Junctions
 * between roads and motorways), keep to their carriageway on the Motorway network, follow ramps,
 * Bridges and Tunnels, stop at red traffic lights, signalled crossings (ADR-0018) and lowered level
 * crossing barriers, drive clockwise round roundabouts (ADR-0017), give way at junctions with no
 * lights or roundabout (stopping at the line until the way is clear; on a T-junction the main road
 * has priority, and turns right across it wait for oncoming traffic), and brake for the Explorer, the player's vehicle and each other. There are
 * more of them where the sim's traffic is heavier, and never more than `TRAFFIC.budget` on the
 * roads. Motorways are busy: they have a budget of their own, `TRAFFIC.motorwayBudget`, filled
 * from about one vehicle per motorway tile in reach. Pure.
 */
import type { City3D, Surface } from './city';
import { CROSSING, type CrossingState } from './crossings';
import { hash01 } from './parking';
import {
  CROSSING_STOP_LINE,
  crossingAspect,
  crossingKindOf,
  crossingPhase,
  islandCentre,
  ringRadius,
  signalAspect,
  signalAxis,
  signalPhase,
  type SignalAspect,
} from '../render/signals';
import { controlAt, roadArms, TrafficControl } from '../sim/trafficControl';
import {
  across,
  makePiece,
  makeRoundaboutPiece,
  opposite,
  pointOn,
  sideNormal,
  turnOf,
  type Piece,
} from './paths';
import { MOTORWAY_SPEED, METRES_PER_TILE, ROAD_SPEED } from './units';

/** A tractor's top speed on the road (metres a second, about 25 mph). */
export const TRACTOR_SPEED = 11;

export const TRAFFIC = {
  /** Most vehicles at once on the roads (Junctions included). */
  budget: 24,
  /** Most vehicles at once on the motorway, on top of the roads' budget. */
  motorwayBudget: 40,
  /** Motorway vehicles called for by each motorway tile in reach. */
  motorwayPerTile: 1,
  /** Vehicles appear between these distances from the Explorer, and go beyond `despawn`. */
  spawnMin: 55,
  spawnMax: 170,
  despawn: 200,
  /** Lane offsets: two-way roads, and one carriageway of a motorway. */
  lane: 1.56,
  motorwayLane: 1.2,
  accel: 2.6,
  brake: 7,
  /** Gap kept to anything ahead, beyond both vehicles' half lengths (metres). */
  gap: 2.5,
  /** Top speed round a roundabout (metres a second). */
  roundaboutSpeed: 6,
  /**
   * Where a stop line is at traffic lights: this far into the junction tile from its edge
   * (metres), as the art paints it (0.29 of a tile from the middle).
   */
  stopLine: (0.5 - 0.29) * METRES_PER_TILE,
  /** Seconds a vehicle stands at a give-way line before it may pull out. */
  giveWayPause: 0.6,
  /**
   * Seconds of clear road a vehicle giving way wants: it waits while traffic with priority is
   * nearer the junction than this (or within `giveWayNear` metres).
   */
  giveWayGap: 4,
  giveWayNear: 8,
} as const;

/**
 * Who gives way where they enter an unsignalled junction: `stop` stands at the line and waits for
 * the way to clear (a side road, or every arm of a crossroads), `yield` (a right turn off the
 * main road) waits only for oncoming traffic, and `priority` drives on.
 */
export type GiveWay = 'stop' | 'yield' | 'priority';

/** What drives in Explore's traffic. */
export type TrafficKind = 'car' | 'van' | 'bus' | 'tractor' | 'motorbike';

/**
 * Traffic models: the fleet's cars, vans, buses and emergency vehicles, and the newest hundred's
 * motorbikes (their riders modelled on them).
 */
export const TRAFFIC_MODELS: readonly { model: string; kind: TrafficKind }[] = [
  { model: 'car-hatch-red', kind: 'car' },
  { model: 'car-hatch-silver', kind: 'car' },
  { model: 'car-saloon-navy', kind: 'car' },
  { model: 'car-saloon-graphite', kind: 'car' },
  { model: 'car-estate-green', kind: 'car' },
  { model: 'car-suv-black', kind: 'car' },
  { model: 'car-suv-copper', kind: 'car' },
  { model: 'car-mpv-skyblue', kind: 'car' },
  { model: 'car-taxi-black', kind: 'car' },
  { model: 'car-electric-white', kind: 'car' },
  { model: 'car-city-blue', kind: 'car' },
  { model: 'car-police', kind: 'car' },
  { model: 'car-pickup-grey', kind: 'car' },
  { model: 'van-panel-white', kind: 'van' },
  { model: 'van-small-blue', kind: 'van' },
  { model: 'van-post-red', kind: 'van' },
  { model: 'van-luton-box', kind: 'van' },
  { model: 'bus-double-red', kind: 'bus' },
  { model: 'bus-single-blue', kind: 'bus' },
  { model: 'bus-minibus', kind: 'van' },
  { model: 'car-police-hatch', kind: 'car' },
  { model: 'car-police-saloon', kind: 'car' },
  { model: 'car-police-suv', kind: 'car' },
  { model: 'car-police-offroad', kind: 'car' },
  { model: 'car-ambulance-estate', kind: 'car' },
  { model: 'car-ambulance-suv', kind: 'car' },
  { model: 'car-ambulance-offroad', kind: 'car' },
  { model: 'van-ambulance', kind: 'van' },
  { model: 'van-ambulance-panel', kind: 'van' },
  { model: 'truck-fire-pump', kind: 'bus' },
  { model: 'truck-fire-rescue', kind: 'bus' },
  { model: 'truck-fire-aerial', kind: 'bus' },
  { model: 'truck-fire-light', kind: 'bus' },
  // The hundred more (`uk_fleet_more`): every one but the motorbikes and cyclists.
  { model: 'car-hatch-orange', kind: 'car' },
  { model: 'car-hatch-hot-white', kind: 'car' },
  { model: 'car-hatch-teal', kind: 'car' },
  { model: 'car-city-yellow', kind: 'car' },
  { model: 'car-city-mint', kind: 'car' },
  { model: 'car-learner-red', kind: 'car' },
  { model: 'car-kei-white', kind: 'car' },
  { model: 'car-kei-red', kind: 'car' },
  { model: 'car-saloon-burgundy', kind: 'car' },
  { model: 'car-saloon-pearl', kind: 'car' },
  { model: 'car-saloon-bronze', kind: 'car' },
  { model: 'car-estate-silver', kind: 'car' },
  { model: 'car-estate-red', kind: 'car' },
  { model: 'car-hearse-black', kind: 'car' },
  { model: 'car-suv-white', kind: 'car' },
  { model: 'car-suv-green', kind: 'car' },
  { model: 'car-suv-navy', kind: 'car' },
  { model: 'car-crossover-red', kind: 'car' },
  { model: 'car-crossover-grey', kind: 'car' },
  { model: 'car-crossover-sand', kind: 'car' },
  { model: 'car-mpv-silver', kind: 'car' },
  { model: 'car-mpv-maroon', kind: 'car' },
  { model: 'car-coupe-blue', kind: 'car' },
  { model: 'car-coupe-white', kind: 'car' },
  { model: 'car-supercar-red', kind: 'car' },
  { model: 'car-supercar-lime', kind: 'car' },
  { model: 'car-muscle-orange', kind: 'car' },
  { model: 'car-roadster-red', kind: 'car' },
  { model: 'car-roadster-silver', kind: 'car' },
  { model: 'car-classic-green', kind: 'car' },
  { model: 'car-vintage-black', kind: 'car' },
  { model: 'car-limo-white', kind: 'car' },
  { model: 'car-taxi-maroon', kind: 'car' },
  { model: 'car-offroad-sand', kind: 'car' },
  { model: 'car-pickup-white', kind: 'car' },
  { model: 'car-electric-blue', kind: 'car' },
  { model: 'van-panel-silver', kind: 'van' },
  { model: 'van-panel-blue', kind: 'van' },
  { model: 'van-utility-yellow', kind: 'van' },
  { model: 'van-highroof-white', kind: 'van' },
  { model: 'van-small-white', kind: 'van' },
  { model: 'van-small-red', kind: 'van' },
  { model: 'van-small-green', kind: 'van' },
  { model: 'van-luton-white', kind: 'van' },
  { model: 'van-luton-green', kind: 'van' },
  { model: 'van-dropside-white', kind: 'van' },
  { model: 'van-tipper-orange', kind: 'van' },
  { model: 'van-refrigerated', kind: 'van' },
  { model: 'van-recovery-yellow', kind: 'van' },
  { model: 'van-camper-blue', kind: 'van' },
  { model: 'bus-double-blue', kind: 'bus' },
  { model: 'bus-double-purple', kind: 'bus' },
  { model: 'bus-double-red-grey', kind: 'bus' },
  { model: 'bus-double-heritage', kind: 'bus' },
  { model: 'bus-single-red', kind: 'bus' },
  { model: 'bus-single-green', kind: 'bus' },
  { model: 'bus-single-purple', kind: 'bus' },
  { model: 'bus-school-yellow', kind: 'bus' },
  { model: 'bus-coach-blue', kind: 'bus' },
  { model: 'bus-coach-silver', kind: 'bus' },
  { model: 'bus-opentop-red', kind: 'bus' },
  { model: 'bus-minibus-white', kind: 'van' },
  { model: 'car-police-unmarked', kind: 'car' },
  { model: 'car-police-estate-silver', kind: 'car' },
  { model: 'car-police-dog', kind: 'car' },
  { model: 'car-police-mpv', kind: 'car' },
  { model: 'van-police-carrier', kind: 'van' },
  { model: 'van-police-custody', kind: 'van' },
  { model: 'car-ambulance-doctor', kind: 'car' },
  { model: 'car-ambulance-hatch', kind: 'car' },
  { model: 'van-ambulance-transport', kind: 'van' },
  { model: 'van-ambulance-hart', kind: 'van' },
  { model: 'car-fire-officer', kind: 'car' },
  { model: 'van-fire-command', kind: 'van' },
  { model: 'truck-fire-water', kind: 'bus' },
  { model: 'truck-fire-hazmat', kind: 'bus' },
  { model: 'car-coastguard', kind: 'car' },
  { model: 'van-traffic-officer', kind: 'van' },
  // The newest hundred (tools/attractions): cars, vans, motorhomes and motorbikes, and five
  // super sports cars.
  { model: 'car-hatchback-blue', kind: 'car' },
  { model: 'car-hatchback-white', kind: 'car' },
  { model: 'car-hatchback-yellow', kind: 'car' },
  { model: 'car-hatchback-lime', kind: 'car' },
  { model: 'car-hatchback-purple', kind: 'car' },
  { model: 'car-hatchback-graphite', kind: 'car' },
  { model: 'car-hatchback-copper', kind: 'car' },
  { model: 'car-executive-black', kind: 'car' },
  { model: 'car-executive-silver', kind: 'car' },
  { model: 'car-executive-white', kind: 'car' },
  { model: 'car-executive-maroon', kind: 'car' },
  { model: 'car-executive-racing', kind: 'car' },
  { model: 'car-executive-sky', kind: 'car' },
  { model: 'car-tourer-blue', kind: 'car' },
  { model: 'car-tourer-black', kind: 'car' },
  { model: 'car-tourer-pearl', kind: 'car' },
  { model: 'car-tourer-olive', kind: 'car' },
  { model: 'car-crossover-teal', kind: 'car' },
  { model: 'car-crossover-orange', kind: 'car' },
  { model: 'car-crossover-silver', kind: 'car' },
  { model: 'car-crossover-burgundy', kind: 'car' },
  { model: 'car-crossover-gold', kind: 'car' },
  { model: 'car-crossover-magenta', kind: 'car' },
  { model: 'car-fastback-red', kind: 'car' },
  { model: 'car-fastback-black', kind: 'car' },
  { model: 'car-fastback-silver', kind: 'car' },
  { model: 'car-fastback-turquoise', kind: 'car' },
  { model: 'car-citycar-red', kind: 'car' },
  { model: 'car-citycar-yellow', kind: 'car' },
  { model: 'car-citycar-sky', kind: 'car' },
  { model: 'car-citycar-pink', kind: 'car' },
  { model: 'car-citycar-white', kind: 'car' },
  { model: 'car-people-white', kind: 'car' },
  { model: 'car-people-navy', kind: 'car' },
  { model: 'car-people-bronze', kind: 'car' },
  { model: 'car-truckster-red', kind: 'car' },
  { model: 'car-truckster-black', kind: 'car' },
  { model: 'car-truckster-sand', kind: 'car' },
  { model: 'car-spyder-blue', kind: 'car' },
  { model: 'car-spyder-yellow', kind: 'car' },
  { model: 'car-spyder-cream', kind: 'car' },
  { model: 'car-gt-orange', kind: 'car' },
  { model: 'car-gt-blue', kind: 'car' },
  { model: 'car-gt-white', kind: 'car' },
  { model: 'car-heritage-blue', kind: 'car' },
  { model: 'car-heritage-cream', kind: 'car' },
  { model: 'car-heritage-maroon', kind: 'car' },
  { model: 'car-explorer-green', kind: 'car' },
  { model: 'car-explorer-sand', kind: 'car' },
  { model: 'car-explorer-white', kind: 'car' },
  { model: 'van-panelvan-red', kind: 'van' },
  { model: 'van-panelvan-silver', kind: 'van' },
  { model: 'van-panelvan-black', kind: 'van' },
  { model: 'van-panelvan-navy', kind: 'van' },
  { model: 'van-hightop-white', kind: 'van' },
  { model: 'van-hightop-grey', kind: 'van' },
  { model: 'van-hightop-yellow', kind: 'van' },
  { model: 'van-compact-orange', kind: 'van' },
  { model: 'van-compact-teal', kind: 'van' },
  { model: 'van-compact-silver', kind: 'van' },
  { model: 'van-compact-navy', kind: 'van' },
  { model: 'van-boxvan-white', kind: 'van' },
  { model: 'van-boxvan-blue', kind: 'van' },
  { model: 'van-boxvan-red', kind: 'van' },
  { model: 'van-kombi-red', kind: 'van' },
  { model: 'van-kombi-teal', kind: 'van' },
  { model: 'motorhome-coachbuilt-blue', kind: 'van' },
  { model: 'motorhome-coachbuilt-red', kind: 'van' },
  { model: 'motorhome-coachbuilt-grey', kind: 'van' },
  { model: 'motorhome-coachbuilt-green', kind: 'van' },
  { model: 'motorhome-coachbuilt-gold', kind: 'van' },
  { model: 'motorhome-aclass-grey', kind: 'van' },
  { model: 'motorhome-aclass-blue', kind: 'van' },
  { model: 'motorhome-aclass-gold', kind: 'van' },
  { model: 'motorhome-highroof-teal', kind: 'van' },
  { model: 'motorhome-highroof-grey', kind: 'van' },
  { model: 'motorhome-highroof-red', kind: 'van' },
  { model: 'motorhome-highroof-blue', kind: 'van' },
  { model: 'moto-superbike-red', kind: 'motorbike' },
  { model: 'moto-superbike-blue', kind: 'motorbike' },
  { model: 'moto-superbike-lime', kind: 'motorbike' },
  { model: 'moto-superbike-white', kind: 'motorbike' },
  { model: 'moto-streetfighter-orange', kind: 'motorbike' },
  { model: 'moto-streetfighter-black', kind: 'motorbike' },
  { model: 'moto-streetfighter-yellow', kind: 'motorbike' },
  { model: 'moto-streetfighter-grey', kind: 'motorbike' },
  { model: 'moto-chopper-black', kind: 'motorbike' },
  { model: 'moto-chopper-maroon', kind: 'motorbike' },
  { model: 'moto-chopper-purple', kind: 'motorbike' },
  { model: 'moto-moped-lime', kind: 'motorbike' },
  { model: 'moto-moped-pink', kind: 'motorbike' },
  { model: 'moto-moped-cream', kind: 'motorbike' },
  { model: 'moto-moped-sky', kind: 'motorbike' },
  { model: 'moto-trail-orange', kind: 'motorbike' },
  { model: 'moto-trail-white', kind: 'motorbike' },
  { model: 'moto-trail-sand', kind: 'motorbike' },
  { model: 'moto-classic-racing', kind: 'motorbike' },
  { model: 'moto-classic-black', kind: 'motorbike' },
  { model: 'moto-touring-navy', kind: 'motorbike' },
  { model: 'moto-touring-silver', kind: 'motorbike' },
  { model: 'car-hyper-wedge-orange', kind: 'car' },
  { model: 'car-hyper-gt-silver', kind: 'car' },
  { model: 'car-hyper-volt-white', kind: 'car' },
  { model: 'car-hyper-track-lime', kind: 'car' },
  { model: 'car-hyper-retro-red', kind: 'car' },
  // Farm tractors: slow, and kept off the motorway.
  { model: 'tractor-red', kind: 'tractor' },
  { model: 'tractor-blue', kind: 'tractor' },
  { model: 'tractor-vintage-grey', kind: 'tractor' },
];

/** A node of the road graph: a tile on the surface (level 0) or in a road tunnel (level 1). */
export type Level = 0 | 1;

/** Whether tile `i` is plain motorway (not a Junction or other road tile on it). */
function onMotorway(t: City3D['tiles'], i: number): boolean {
  return t.motorway[i] === 1 && t.road[i] !== 1;
}

/** Whether road traffic can drive from tile `i` to its neighbour across `side`, and at what level. */
export function roadLink(city: City3D, i: number, level: Level, side: number): Level | null {
  const t = city.tiles;
  const j = across(city.width, city.height, i, side);
  if (j < 0) return null;
  if (level === 1) {
    const here = city.tunnels.get(i);
    if (!here || here.network !== 'road') return null;
    if (city.tunnels.get(j)?.network === 'road') return 1;
    // Out through the entrance whose tunnel starts here.
    if (city.portalInto(j) === i && t.road[j] === 1) return 0;
    return null;
  }
  if (city.portalInto(i) === j && city.tunnels.get(j)?.network === 'road' && t.road[i] === 1)
    return 1;
  const road = (k: number): boolean => t.road[k] === 1;
  const mway = (k: number): boolean => t.motorway[k] === 1;
  if (road(i) && road(j)) return 0;
  if (mway(i) && mway(j)) return 0;
  if ((t.junction[i] === 1 && mway(j)) || (t.junction[j] === 1 && mway(i))) return 0;
  return null;
}

/**
 * On a motorway tile, whether travel leaving by `side` goes the carriageway's way. A motorway is
 * two tiles wide and traffic keeps left, so the tile on the left of a direction carries it: going
 * +x uses the north tile (its motorway partner is to the south). Unknown pairs allow both ways.
 */
export function motorwayAllows(city: City3D, i: number, side: number): boolean {
  const t = city.tiles;
  if (t.motorway[i] !== 1 || t.road[i] === 1) return true;
  const partner = (s: number): boolean => {
    const j = across(city.width, city.height, i, s);
    return j >= 0 && t.motorway[j] === 1;
  };
  // Travel along x (east 1, west 3): partner to the south means this is the +x carriageway.
  if (side === 1 || side === 3) {
    const south = partner(2);
    const north = partner(0);
    if (south === north) return true;
    return south ? side === 1 : side === 3;
  }
  const west = partner(3);
  const east = partner(1);
  if (west === east) return true;
  return west ? side === 2 : side === 0;
}

export interface TrafficVehicle {
  readonly id: number;
  readonly model: string;
  readonly kind: TrafficKind;
  readonly length: number;
  readonly width: number;
  piece: Piece;
  level: Level;
  s: number;
  speed: number;
  x: number;
  z: number;
  y: number;
  /** Heading yaw (0 facing +z). */
  yaw: number;
  /** Wheel spin so far (radians). */
  wheelTurn: number;
  /** The pieces it will take after this one, as far as they are planned. */
  plan?: { piece: Piece; level: Level }[];
  /** Seconds it has stood at a give-way line. */
  waited?: number;
  /** The junction tile it has been let onto (it has given way and may go), or -1. */
  cleared?: number;
  /** Metres it has before it must stop to give way, or Infinity. */
  hold?: number;
  /** The junction (tile, and the side it came in by) it stands waiting at the line of, or null. */
  waitingAt?: { tile: number; from: number } | null;
}

/** Where a vehicle next enters a junction: the tile, its way across, and metres to the line. */
interface Approach {
  readonly tile: number;
  readonly from: number;
  readonly to: number;
  readonly room: number;
}

/**
 * Whether coming in by side `from` and leaving by side `to` turns right: the way out is the way in
 * turned a quarter to the right ((x, z) to (-z, x), as `paths.ts` has it).
 */
function isRightTurn(from: number, to: number): boolean {
  const hin = sideNormal(opposite(from));
  const hout = sideNormal(to);
  return hout.x === -hin.z && hout.z === hin.x;
}

/** Something traffic must not drive into: a circle in world metres. */
export interface Hazard {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

const SIZES = {
  car: { length: 4.3, width: 1.8 },
  van: { length: 5.6, width: 2.0 },
  bus: { length: 11, width: 2.5 },
  tractor: { length: 4.8, width: 2.5 },
  motorbike: { length: 2.2, width: 0.9 },
} as const;

/** The surface a vehicle on `level` drives on at (x, z): its tunnel, or the one nearest `y`. */
function surfaceFor(city: City3D, x: number, z: number, y: number, level: Level): Surface | null {
  const all = city.surfaces(x, z);
  if (level === 1) return all.find((s) => s.kind === 'tunnel') ?? null;
  let best: Surface | null = null;
  for (const s of all)
    if (s.kind !== 'tunnel' && (!best || Math.abs(s.y - y) < Math.abs(best.y - y))) best = s;
  return best;
}

export class Traffic {
  readonly vehicles: TrafficVehicle[] = [];
  /**
   * The level crossing barriers on a tile (see `crossings.ts`): traffic stops short of barriers
   * lowering or down. Null where there are none.
   */
  barriers: ((tile: number) => CrossingState) | null = null;
  private nextId = 1;
  private spawnTick = 0;
  private readonly city: City3D;
  private readonly seed: number;
  /** Seconds of traffic so far: the clock the traffic lights run on (see `signals.ts`). */
  clock = 0;

  constructor(city: City3D, seed: number) {
    this.city = city;
    this.seed = seed;
  }

  /**
   * How many vehicles the roads and motorways round (x, z) call for: more traffic, more vehicles,
   * and the motorway always busy.
   */
  target(x: number, z: number): number {
    const { road, motorway } = this.targets(x, z);
    return road + motorway;
  }

  /** The vehicles called for round (x, z): on the roads, and on the motorway. */
  targets(x: number, z: number): { road: number; motorway: number } {
    const t = this.city.tiles;
    const M = METRES_PER_TILE;
    const r = Math.ceil(TRAFFIC.spawnMax / M);
    const tx = Math.floor(x / M);
    const ty = Math.floor(z / M);
    let roads = 0;
    let load = 0;
    let motorways = 0;
    for (let y = Math.max(0, ty - r); y <= Math.min(this.city.height - 1, ty + r); y++)
      for (let xx = Math.max(0, tx - r); xx <= Math.min(this.city.width - 1, tx + r); xx++) {
        const i = y * this.city.width + xx;
        if (onMotorway(t, i)) {
          motorways += 1;
          continue;
        }
        if (t.road[i] !== 1) continue;
        roads += 1;
        load += t.traffic[i]!;
      }
    const road =
      roads < 3 ? 0 : Math.min(TRAFFIC.budget, Math.floor(roads / 6), Math.round(3 + load / 150));
    const motorway =
      motorways < 3
        ? 0
        : Math.min(TRAFFIC.motorwayBudget, Math.floor(motorways * TRAFFIC.motorwayPerTile));
    return { road, motorway };
  }

  /** Exits from tile `i` entered by `from` at `level`, with the level beyond each. */
  exits(i: number, from: number, level: Level): { side: number; level: Level }[] {
    const out: { side: number; level: Level }[] = [];
    for (let side = 0; side < 4; side++) {
      if (side === from) continue;
      const next = roadLink(this.city, i, level, side);
      if (next === null || !motorwayAllows(this.city, i, side)) continue;
      out.push({ side, level: next });
    }
    return out;
  }

  /** The piece across tile `i` from side `from` to side `to`: round the island on a roundabout. */
  private piece(i: number, from: number, to: number, level: Level): Piece {
    const city = this.city;
    if (level === 0 && controlAt(city.tiles, i) === TrafficControl.Roundabout) {
      const M = METRES_PER_TILE;
      const tx = i % city.width;
      const ty = (i - tx) / city.width;
      const arms = roadArms(city.tiles, i);
      const island = islandCentre(arms);
      return makeRoundaboutPiece(
        city.width,
        i,
        from,
        to,
        this.laneFor(i),
        (tx + 0.5 + island.x) * M,
        (ty + 0.5 + island.y) * M,
        ringRadius(arms) * M,
      );
    }
    return makePiece(city.width, i, from, to, this.laneFor(i));
  }

  /**
   * Metres a vehicle has before it must stop at the traffic lights at the end of its piece, or
   * Infinity when the way ahead is green (or there are no lights). Amber means stop, unless the
   * vehicle is too close to stop in comfort.
   */
  private signalRoom(v: TrafficVehicle): number {
    if (v.level !== 0) return Infinity;
    const city = this.city;
    const front = v.length / 2 + 0.5;
    // Waiting at the stop line, the vehicle's middle can be just inside the signals' tile: it
    // still waits there until its front is over the line.
    const here = this.signalStop(v.piece.tile, v.piece.from);
    let room: number;
    let stop: { line: number; aspect: SignalAspect };
    if (here && v.piece.to !== v.piece.from && v.s + front <= here.line + 0.25) {
      stop = here;
      room = here.line - v.s - front;
    } else {
      const next = across(city.width, city.height, v.piece.tile, v.piece.to);
      if (next < 0 || v.piece.to === v.piece.from) return Infinity;
      const ahead = this.signalStop(next, opposite(v.piece.to));
      if (!ahead) return Infinity;
      stop = ahead;
      room = v.piece.length - v.s + ahead.line - front;
    }
    if (stop.aspect === 'green') return Infinity;
    if (stop.aspect === 'amber') {
      const stopping = (v.speed * v.speed) / (2 * TRAFFIC.brake * 0.7);
      if (stopping > room) return Infinity;
    }
    return room;
  }

  /**
   * The stop line (metres into tile `tile` from its side `side`) and what the signals there show
   * traffic coming in by that side: traffic lights at a junction, or a signalled crossing
   * (ADR-0018); null where there are none.
   */
  private signalStop(tile: number, side: number): { line: number; aspect: SignalAspect } | null {
    const control = controlAt(this.city.tiles, tile);
    if (control === TrafficControl.Lights)
      return {
        line: TRAFFIC.stopLine,
        aspect: signalAspect(signalPhase(this.clock, tile), signalAxis(side)),
      };
    const kind = crossingKindOf(control);
    if (!kind || kind === 'zebra') return null;
    return {
      line: CROSSING_STOP_LINE * METRES_PER_TILE,
      aspect: crossingAspect(crossingPhase(this.clock, tile, kind), kind),
    };
  }

  /**
   * Metres a vehicle has before it must stop at a level crossing's barrier at the start of the
   * next tile, or Infinity when the crossing is clear (or there is none). A vehicle already on the
   * crossing drives on off it; one too close to stop when the barriers start to lower goes on, as
   * at amber.
   */
  private crossingRoom(v: TrafficVehicle): number {
    const barriers = this.barriers;
    if (!barriers || v.level !== 0) return Infinity;
    const city = this.city;
    if (barriers(v.piece.tile) !== 'clear') return Infinity;
    if (v.piece.to === v.piece.from) return Infinity;
    const next = across(city.width, city.height, v.piece.tile, v.piece.to);
    if (next < 0) return Infinity;
    const state = barriers(next);
    if (state === 'clear') return Infinity;
    const into = METRES_PER_TILE / 2 - CROSSING.barrier - CROSSING.stopGap;
    const room = v.piece.length - v.s + into - (v.length / 2 + 0.5);
    if (state === 'lowering') {
      const stopping = (v.speed * v.speed) / (2 * TRAFFIC.brake * 0.7);
      if (stopping > room + 1) return Infinity;
    }
    return room;
  }

  private laneFor(i: number): number {
    const t = this.city.tiles;
    return t.motorway[i] === 1 && t.road[i] !== 1 ? TRAFFIC.motorwayLane : TRAFFIC.lane;
  }

  /** Picks where to go after a piece: straight on mostly, busier roads more often. */
  private nextPiece(
    v: Pick<TrafficVehicle, 'piece' | 'level' | 'kind'>,
    r: number,
  ): { piece: Piece; level: Level } | null {
    const city = this.city;
    const exitSide = v.piece.to;
    const level = roadLink(city, v.piece.tile, v.level, exitSide);
    if (level === null) return null;
    const n = across(city.width, city.height, v.piece.tile, exitSide);
    const from = opposite(exitSide);
    const t = city.tiles;
    // Tractors are not allowed on the motorway: they turn off before a slip road onto it.
    const exits = this.exits(n, from, level).filter(
      (e) =>
        v.kind !== 'tractor' ||
        t.motorway[across(city.width, city.height, n, e.side)] !== 1 ||
        t.road[across(city.width, city.height, n, e.side)] === 1,
    );
    if (exits.length === 0) {
      // A dead end: turn round in the road.
      return { piece: this.piece(n, from, from, level), level };
    }
    let total = 0;
    const weights = exits.map((e) => {
      const j = across(city.width, city.height, n, e.side);
      const w = (turnOf(from, e.side) === 0 ? 3 : 1) * (1 + city.tiles.traffic[j]! / 40);
      total += w;
      return w;
    });
    let pick = r * total;
    let chosen = exits[0]!;
    for (let k = 0; k < exits.length; k++) {
      pick -= weights[k]!;
      if (pick < 0) {
        chosen = exits[k]!;
        break;
      }
    }
    return { piece: this.piece(n, from, chosen.side, level), level };
  }

  /**
   * Puts a new vehicle on a road tile (or, with `motorway`, a motorway tile) between the spawn
   * distances, weighted by traffic.
   */
  private spawn(x: number, z: number, hazards: readonly Hazard[], motorway: boolean): void {
    const city = this.city;
    const t = city.tiles;
    const M = METRES_PER_TILE;
    const candidates: number[] = [];
    let total = 0;
    const r = Math.ceil(TRAFFIC.spawnMax / M);
    const tx = Math.floor(x / M);
    const ty = Math.floor(z / M);
    for (let y = Math.max(0, ty - r); y <= Math.min(city.height - 1, ty + r); y++)
      for (let xx = Math.max(0, tx - r); xx <= Math.min(city.width - 1, tx + r); xx++) {
        const i = y * city.width + xx;
        if (t.road[i] !== 1 && t.motorway[i] !== 1) continue;
        if (onMotorway(t, i) !== motorway) continue;
        // Never on a junction where someone would have had to give way to it.
        if (this.junctionArms(i) !== 0) continue;
        const d = Math.hypot((xx + 0.5) * M - x, (y + 0.5) * M - z);
        if (d < TRAFFIC.spawnMin || d > TRAFFIC.spawnMax) continue;
        candidates.push(i);
        total += 5 + t.traffic[i]!;
      }
    if (candidates.length === 0) return;
    const id = this.nextId++;
    let pick = hash01(this.seed, id, 1) * total;
    let tile = candidates[0]!;
    for (const i of candidates) {
      pick -= 5 + t.traffic[i]!;
      if (pick < 0) {
        tile = i;
        break;
      }
    }
    // Enter from any side the tile connects to, leave by another.
    const sides = [0, 1, 2, 3].filter((s) => roadLink(city, tile, 0, s) !== null);
    if (sides.length === 0) return;
    const from = sides[Math.floor(hash01(this.seed, id, 2) * sides.length)]!;
    const exits = this.exits(tile, from, 0);
    const to =
      exits.length > 0 ? exits[Math.floor(hash01(this.seed, id, 3) * exits.length)]!.side : from;
    if (exits.length > 0 && !motorwayAllows(city, tile, to)) return;
    const m = TRAFFIC_MODELS[Math.floor(hash01(this.seed, id, 4) * TRAFFIC_MODELS.length)]!;
    // Tractors are not allowed on the motorway.
    if (m.kind === 'tractor' && t.motorway[tile] === 1) return;
    const piece = this.piece(tile, from, to, 0);
    const p = pointOn(piece, 0);
    // Never appear on top of anything.
    const size = SIZES[m.kind];
    for (const h of hazards) if (Math.hypot(h.x - p.x, h.z - p.z) < h.r + size.length) return;
    for (const o of this.vehicles)
      if (Math.hypot(o.x - p.x, o.z - p.z) < o.length + size.length) return;
    const s = surfaceFor(city, p.x, p.z, 1e6, 0);
    this.vehicles.push({
      id,
      model: m.model,
      kind: m.kind,
      length: size.length,
      width: size.width,
      piece,
      level: 0,
      s: 0,
      speed: (t.motorway[tile] === 1 ? MOTORWAY_SPEED : ROAD_SPEED) * 0.6,
      x: p.x,
      z: p.z,
      y: s?.y ?? 0,
      yaw: Math.atan2(p.dx, p.dz),
      wheelTurn: 0,
    });
  }

  /** How fast a vehicle may go, given everything ahead of it. */
  private allowed(v: TrafficVehicle, limit: number, hazards: readonly Hazard[]): number {
    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    let speed = limit;
    const check = (x: number, z: number, r: number, half: number, still = false): void => {
      const dx = x - v.x;
      const dz = z - v.z;
      const ahead = dx * fx + dz * fz;
      if (ahead <= -v.length / 4) return;
      const side = Math.abs(dx * fz - dz * fx);
      // Anything right by the nose (round a corner, say) stops the vehicle outright; not a vehicle
      // standing still clear of its lane (waiting at a give-way line, or in the other lane), which
      // is waiting for it to pass.
      const aside = still && side > v.width / 2 + r + 0.3;
      if (!aside && Math.hypot(dx, dz) < v.length / 2 + r + 1.2) {
        speed = 0;
        return;
      }
      if (side > v.width / 2 + r + 0.6) return;
      const room = ahead - v.length / 2 - half - TRAFFIC.gap;
      // Speed from which the vehicle can still stop in the room left (v² = 2ad).
      speed = Math.min(speed, room <= 0 ? 0 : Math.sqrt(2 * TRAFFIC.brake * 0.7 * room));
    };
    for (const h of hazards) check(h.x, h.z, h.r, h.r);
    // A red light or a level crossing's barriers ahead: stop short of them.
    const room = Math.min(this.signalRoom(v), this.crossingRoom(v), v.hold ?? Infinity);
    if (room !== Infinity)
      speed = Math.min(speed, room <= 0 ? 0 : Math.sqrt(2 * TRAFFIC.brake * 0.7 * room));
    for (const o of this.vehicles)
      if (o !== v && Math.abs(o.y - v.y) < 2.5 && !this.waitsFor(o, v))
        check(o.x, o.z, o.width / 2, o.length / 2, o.speed < 0.5);
    return speed;
  }

  /**
   * Whether `o` stands at a junction's give-way line, waiting for `v` to cross the junction or
   * pull off it: `v` is on it (in by another way) or has just left it, so in a lane going out and
   * never into `o`, which waits short of the junction in a lane coming in.
   */
  private waitsFor(o: TrafficVehicle, v: TrafficVehicle): boolean {
    const at = o.waitingAt;
    if (!at || o.speed >= 0.5 || v.level !== 0) return false;
    const p = v.piece;
    if (p.tile === at.tile) return p.from !== at.from;
    return across(this.city.width, this.city.height, p.tile, p.from) === at.tile;
  }

  /**
   * Advances traffic by `dt` seconds round the Explorer at (x, z): spawns towards the target,
   * removes vehicles that wander too far, and brakes for the hazards.
   */
  update(dt: number, x: number, z: number, hazards: readonly Hazard[]): void {
    const city = this.city;
    this.clock += dt;
    for (let k = this.vehicles.length - 1; k >= 0; k--) {
      const v = this.vehicles[k]!;
      if (Math.hypot(v.x - x, v.z - z) > TRAFFIC.despawn) this.vehicles.splice(k, 1);
    }
    this.spawnTick -= dt;
    if (this.spawnTick <= 0) {
      this.spawnTick = 0.4;
      const want = this.targets(x, z);
      let onRoads = 0;
      for (const v of this.vehicles) if (!onMotorway(city.tiles, v.piece.tile)) onRoads += 1;
      const onMotorways = this.vehicles.length - onRoads;
      if (onRoads < want.road) this.spawn(x, z, hazards, false);
      // The motorway fills faster: a few at a time, so it is soon busy.
      for (let k = 0; k < 3 && onMotorways + k < want.motorway; k++)
        this.spawn(x, z, hazards, true);
    }
    this.giveWays(dt, hazards);
    for (const v of this.vehicles) {
      const t = city.tiles;
      const onMotorway = t.motorway[v.piece.tile] === 1 && t.road[v.piece.tile] !== 1;
      let limit = onMotorway ? MOTORWAY_SPEED * 0.85 : ROAD_SPEED * 0.85;
      if (v.kind === 'bus') limit *= 0.8;
      // A tractor on the road keeps to about 25 mph.
      if (v.kind === 'tractor') limit = Math.min(limit, TRACTOR_SPEED);
      // Slow for corners, roundabouts and turning round.
      if (v.level === 0 && controlAt(t, v.piece.tile) === TrafficControl.Roundabout)
        limit = Math.min(limit, TRAFFIC.roundaboutSpeed);
      else if (v.piece.from === v.piece.to) limit = Math.min(limit, 3);
      else if (turnOf(v.piece.from, v.piece.to) !== 0) limit = Math.min(limit, 7);
      const want = this.allowed(v, limit, hazards);
      if (v.speed < want) v.speed = Math.min(want, v.speed + TRAFFIC.accel * dt);
      else v.speed = Math.max(want, v.speed - TRAFFIC.brake * dt);
      v.s += v.speed * dt;
      while (v.s >= v.piece.length) {
        const next = this.planned(v, 0);
        if (!next) {
          v.s = v.piece.length;
          v.speed = 0;
          break;
        }
        v.s -= v.piece.length;
        // Off the junction it was let onto: it gives way afresh next time.
        if (v.piece.tile === v.cleared) v.cleared = -1;
        v.piece = next.piece;
        v.level = next.level;
        v.plan?.shift();
      }
      const p = pointOn(v.piece, v.s);
      v.x = p.x;
      v.z = p.z;
      v.yaw = Math.atan2(p.dx, p.dz);
      const s = surfaceFor(city, p.x, p.z, v.y, v.level);
      if (s) v.y = s.y;
      v.wheelTurn += (v.speed * dt) / 0.33;
    }
  }

  /** The piece a vehicle takes after this one: chosen once, ahead of time, so it can give way. */
  private planned(v: TrafficVehicle, k: number): { piece: Piece; level: Level } | null {
    const plan = (v.plan ??= []);
    while (plan.length <= k) {
      const last = plan[plan.length - 1] ?? v;
      const r = hash01(this.seed, v.id, Math.floor(v.wheelTurn * 7) + plan.length * 131);
      const next = this.nextPiece({ piece: last.piece, level: last.level, kind: v.kind }, r);
      if (!next) return null;
      plan.push(next);
    }
    return plan[k]!;
  }

  /**
   * The ways out of tile `i` (a `roadArms`-style mask) when it is a road junction with no traffic
   * lights or roundabout, where traffic gives way; 0 for any other tile.
   */
  private junctionArms(i: number): number {
    const t = this.city.tiles;
    if (t.road[i] !== 1 || t.motorway[i] === 1 || t.junction[i] === 1) return 0;
    if (controlAt(t, i) !== TrafficControl.None) return 0;
    let mask = 0;
    let arms = 0;
    for (let side = 0; side < 4; side++)
      if (roadLink(this.city, i, 0, side) !== null) {
        mask |= 1 << side;
        arms += 1;
      }
    return arms >= 3 ? mask : 0;
  }

  /** Who gives way coming onto junction `tile` by side `from`, leaving by `to`. */
  giveWay(tile: number, from: number, to: number): GiveWay {
    const mask = this.junctionArms(tile);
    if (mask === 0 || from === to) return 'priority';
    // A crossroads: everyone stops, and goes in turn.
    if (mask === 0b1111) return 'stop';
    // A T-junction: the stem (opposite the missing arm) is the side road.
    let missing = 0;
    while (mask & (1 << missing)) missing += 1;
    if (from === opposite(missing)) return 'stop';
    // Turning right (across the oncoming lane, traffic keeping left) waits for oncoming traffic.
    return isRightTurn(from, to) ? 'yield' : 'priority';
  }

  /**
   * Where a vehicle next comes onto a junction where it gives way (this tile or the two ahead,
   * far enough to stop from full speed), or else onto the next tile; null where it cannot tell.
   */
  private approach(v: TrafficVehicle): Approach | null {
    if (v.level !== 0) return null;
    const front = v.length / 2 + 0.5;
    const line = TRAFFIC.stopLine;
    const p = v.piece;
    if (p.to !== p.from && v.s + front <= line + 0.25)
      return { tile: p.tile, from: p.from, to: p.to, room: line - v.s - front };
    let before = p.length - v.s;
    let first: Approach | null = null;
    for (let k = 0; k < 2; k++) {
      const next = this.planned(v, k);
      if (!next || next.level !== 0) break;
      const q = next.piece;
      const a = { tile: q.tile, from: q.from, to: q.to, room: before + line - front };
      if (k === 0) first = a;
      if (this.giveWay(q.tile, q.from, q.to) !== 'priority') return a;
      before += q.length;
    }
    return first;
  }

  /**
   * Gives way at junctions: each vehicle coming onto one where it must is held short of the line
   * (`hold`) until it has stood there long enough (`stop`) and the way is clear.
   */
  private giveWays(dt: number, hazards: readonly Hazard[]): void {
    const plans = new Map<TrafficVehicle, { a: Approach; role: GiveWay } | null>();
    for (const v of this.vehicles) {
      const a = this.approach(v);
      plans.set(v, a && { a, role: this.giveWay(a.tile, a.from, a.to) });
    }
    for (const v of this.vehicles) {
      const plan = plans.get(v);
      v.waitingAt = null;
      if (!plan || plan.role === 'priority' || v.cleared === plan.a.tile) {
        v.hold = Infinity;
        v.waited = 0;
        continue;
      }
      const { a, role } = plan;
      const atLine = a.room < 1.5;
      if (atLine && v.speed < 0.5) v.waited = (v.waited ?? 0) + dt;
      const ready = role === 'yield' ? a.room < 8 : (v.waited ?? 0) >= TRAFFIC.giveWayPause;
      if (ready && this.clearFor(v, a, role, plans, hazards)) {
        v.cleared = a.tile;
        v.hold = Infinity;
        v.waited = 0;
      } else {
        v.hold = a.room;
        if (atLine) v.waitingAt = { tile: a.tile, from: a.from };
      }
    }
  }

  /** Whether the way onto junction `a.tile` is clear for `v`, giving way as `role` says. */
  private clearFor(
    v: TrafficVehicle,
    a: Approach,
    role: GiveWay,
    plans: ReadonlyMap<TrafficVehicle, { a: Approach; role: GiveWay } | null>,
    hazards: readonly Hazard[],
  ): boolean {
    const line = TRAFFIC.stopLine;
    for (const o of this.vehicles) {
      if (o === v || o.level !== 0) continue;
      // On the junction (past where it would stand at the line), or let onto it, from another
      // way: wait for it to pass.
      const p = o.piece;
      const on =
        p.tile === a.tile &&
        p.to !== p.from &&
        (o.cleared === a.tile || o.s + o.length / 2 + 0.5 > line + 0.5);
      const plan = plans.get(o);
      const coming = plan && plan.a.tile === a.tile ? plan.a : null;
      if ((on && p.from !== a.from) || (coming && o.cleared === a.tile && coming.from !== a.from))
        return false;
      if (!coming || coming.from === a.from || o.cleared === a.tile) continue;
      const theirs = plan!.role;
      if (theirs === 'stop') {
        // Both stopped: whoever has waited longer goes first.
        if (role !== 'stop') continue;
        const mine = v.waited ?? 0;
        const wait = o.waited ?? 0;
        if (wait > mine || (wait === mine && wait > 0 && o.id < v.id)) return false;
        continue;
      }
      // Traffic with priority (or turning off the main road) coming: wait unless it is far off.
      if (role === 'yield' && coming.from !== opposite(a.from)) continue;
      if (role === 'yield' && theirs === 'yield') continue;
      const eta = coming.room / Math.max(o.speed, 1);
      if (coming.room < TRAFFIC.giveWayNear || eta < TRAFFIC.giveWayGap) return false;
    }
    // Anyone (the Explorer, the player's vehicle) on the junction.
    const M = METRES_PER_TILE;
    const tx = a.tile % this.city.width;
    const cx = (tx + 0.5) * M;
    const cz = ((a.tile - tx) / this.city.width + 0.5) * M;
    for (const h of hazards)
      if (Math.abs(h.x - cx) < M / 2 + h.r && Math.abs(h.z - cz) < M / 2 + h.r) return false;
    return true;
  }

  /** Takes a vehicle out of the traffic (the player got in). */
  take(id: number): TrafficVehicle | null {
    const k = this.vehicles.findIndex((v) => v.id === id);
    if (k < 0) return null;
    return this.vehicles.splice(k, 1)[0]!;
  }
}
