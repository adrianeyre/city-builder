/**
 * Parked vehicles (#111): cars, taxis, police cars, ambulances, fire engines, minibuses and buses
 * parked along the kerbs of straight roads near the Explorer, more of them where the sim's traffic
 * is heavier. Placed with seeded random numbers from the city's seed and each tile, so the same
 * city always parks the same vehicles in the same places. Pure, so it is unit-tested; `Parking` adds and removes them as the
 * Explorer moves.
 */
import { BuildingKind, NEIGHBOURS, type World } from '../sim/world';
import type { City3D } from './city';
import { vehicleKind, type VehicleKind } from './driving';
import type { ModelEntry } from './manifest';
import type { Placement } from './placements';
import { METRES_PER_TILE } from './units';

/** A parked vehicle in world metres. */
export interface ParkedVehicle {
  /** Stable id: tile index * 4 + kerb slot. */
  readonly id: number;
  /** Fleet model id (`car-hatch-red`, `bus-minibus`, ...). */
  readonly model: string;
  readonly kind: VehicleKind;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly tile: number;
  /**
   * Height of the ground under its wheels, when it stands on a Building (a car park's slab, an
   * apron); kerbside vehicles stand on the ground.
   */
  readonly y?: number;
}

/** Ids of vehicles standing at Buildings start here, clear of the kerbside ids (tile * 4 + slot). */
export const PROP_ID_BASE = 1 << 30;
/**
 * Vehicles at Buildings are kept parked within this distance of the Explorer (metres): further
 * than the kerbside ones, since the Buildings' distance copies leave them out.
 */
export const PROP_RADIUS = 150;

/**
 * The vehicles standing at the city's Buildings (the manifest's `props`), in world metres: patrol
 * cars at police stations, fire engines on their aprons, bikes at racks, karts in the pit lane.
 * Buildings are placed unturned, so a prop only moves with its Building's origin.
 */
export function buildingVehicles(
  placements: readonly Placement[],
  models: ReadonlyMap<string, ModelEntry>,
): ParkedVehicle[] {
  const out: ParkedVehicle[] = [];
  for (const p of placements) {
    if (p.kind !== 'building') continue;
    const props = models.get(p.frame)?.props;
    if (!props) continue;
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    for (const prop of props) {
      const lx = (prop.at[0] - p.pivot[0]) * p.scale;
      const lz = (prop.at[2] - p.pivot[1]) * p.scale;
      out.push({
        id: PROP_ID_BASE + out.length,
        model: prop.model,
        kind: vehicleKind(prop.model),
        x: p.x + lx * c + lz * s,
        z: p.z - lx * s + lz * c,
        yaw: prop.yaw + p.yaw,
        tile: p.tile,
        y: p.y + prop.at[1] * p.scale * p.sy,
      });
    }
  }
  return out;
}

/** Which vehicles park, and how often each is picked (weights). */
export const PARKED_MODELS: readonly { model: string; kind: ParkedVehicle['kind']; w: number }[] = [
  { model: 'car-hatch-red', kind: 'car', w: 6 },
  { model: 'car-hatch-silver', kind: 'car', w: 6 },
  { model: 'car-saloon-navy', kind: 'car', w: 5 },
  { model: 'car-saloon-graphite', kind: 'car', w: 5 },
  { model: 'car-estate-green', kind: 'car', w: 4 },
  { model: 'car-suv-black', kind: 'car', w: 4 },
  { model: 'car-suv-copper', kind: 'car', w: 3 },
  { model: 'car-suv-maroon', kind: 'car', w: 3 },
  { model: 'car-mpv-skyblue', kind: 'car', w: 3 },
  { model: 'car-city-blue', kind: 'car', w: 4 },
  { model: 'car-electric-white', kind: 'car', w: 4 },
  { model: 'car-coupe-yellow', kind: 'car', w: 1 },
  { model: 'car-roadster-green', kind: 'car', w: 1 },
  { model: 'car-classic-red', kind: 'car', w: 1 },
  // A farm tractor now and then (ADR-0018), to get in and drive.
  { model: 'tractor-red', kind: 'tractor', w: 1 },
  { model: 'tractor-blue', kind: 'tractor', w: 1 },
  { model: 'tractor-vintage-grey', kind: 'tractor', w: 1 },
  { model: 'car-vintage-cream', kind: 'car', w: 1 },
  { model: 'car-luxury-black', kind: 'car', w: 1 },
  { model: 'car-pickup-grey', kind: 'car', w: 2 },
  { model: 'car-offroad-olive', kind: 'car', w: 1 },
  { model: 'car-taxi-black', kind: 'car', w: 4 },
  { model: 'car-police', kind: 'car', w: 2 },
  { model: 'car-police-hatch', kind: 'car', w: 1 },
  { model: 'car-police-saloon', kind: 'car', w: 1 },
  { model: 'car-police-suv', kind: 'car', w: 1 },
  { model: 'car-police-offroad', kind: 'car', w: 1 },
  { model: 'car-ambulance-estate', kind: 'car', w: 1 },
  { model: 'car-ambulance-suv', kind: 'car', w: 1 },
  { model: 'car-ambulance-offroad', kind: 'car', w: 1 },
  { model: 'van-ambulance', kind: 'van', w: 1 },
  { model: 'van-ambulance-panel', kind: 'van', w: 1 },
  { model: 'bus-minibus', kind: 'van', w: 2 },
  { model: 'bus-single-blue', kind: 'bus', w: 1 },
  { model: 'bus-double-red', kind: 'bus', w: 1 },
  { model: 'truck-fire-pump', kind: 'bus', w: 1 },
  { model: 'truck-fire-rescue', kind: 'bus', w: 1 },
  { model: 'truck-fire-aerial', kind: 'bus', w: 1 },
  { model: 'truck-fire-light', kind: 'bus', w: 1 },
  // The hundred more (`uk_fleet_more`), but for the big buses and coaches: the everyday cars
  // twice as often as the rare ones (a limousine, a supercar) and the service vehicles.
  { model: 'car-hatch-orange', kind: 'car', w: 2 },
  { model: 'car-hatch-hot-white', kind: 'car', w: 2 },
  { model: 'car-hatch-teal', kind: 'car', w: 2 },
  { model: 'car-city-yellow', kind: 'car', w: 2 },
  { model: 'car-city-mint', kind: 'car', w: 2 },
  { model: 'car-learner-red', kind: 'car', w: 1 },
  { model: 'car-kei-white', kind: 'car', w: 2 },
  { model: 'car-kei-red', kind: 'car', w: 2 },
  { model: 'car-saloon-burgundy', kind: 'car', w: 2 },
  { model: 'car-saloon-pearl', kind: 'car', w: 2 },
  { model: 'car-saloon-bronze', kind: 'car', w: 2 },
  { model: 'car-estate-silver', kind: 'car', w: 2 },
  { model: 'car-estate-red', kind: 'car', w: 2 },
  { model: 'car-hearse-black', kind: 'car', w: 1 },
  { model: 'car-suv-white', kind: 'car', w: 2 },
  { model: 'car-suv-green', kind: 'car', w: 2 },
  { model: 'car-suv-navy', kind: 'car', w: 2 },
  { model: 'car-crossover-red', kind: 'car', w: 2 },
  { model: 'car-crossover-grey', kind: 'car', w: 2 },
  { model: 'car-crossover-sand', kind: 'car', w: 2 },
  { model: 'car-mpv-silver', kind: 'car', w: 2 },
  { model: 'car-mpv-maroon', kind: 'car', w: 2 },
  { model: 'car-coupe-blue', kind: 'car', w: 2 },
  { model: 'car-coupe-white', kind: 'car', w: 2 },
  { model: 'car-supercar-red', kind: 'car', w: 1 },
  { model: 'car-supercar-lime', kind: 'car', w: 1 },
  { model: 'car-muscle-orange', kind: 'car', w: 1 },
  { model: 'car-roadster-red', kind: 'car', w: 1 },
  { model: 'car-roadster-silver', kind: 'car', w: 1 },
  { model: 'car-classic-green', kind: 'car', w: 1 },
  { model: 'car-vintage-black', kind: 'car', w: 1 },
  { model: 'car-limo-white', kind: 'car', w: 1 },
  { model: 'car-taxi-maroon', kind: 'car', w: 2 },
  { model: 'car-offroad-sand', kind: 'car', w: 2 },
  { model: 'car-pickup-white', kind: 'car', w: 2 },
  { model: 'car-electric-blue', kind: 'car', w: 2 },
  { model: 'van-panel-silver', kind: 'van', w: 1 },
  { model: 'van-panel-blue', kind: 'van', w: 1 },
  { model: 'van-utility-yellow', kind: 'van', w: 1 },
  { model: 'van-highroof-white', kind: 'van', w: 1 },
  { model: 'van-small-white', kind: 'van', w: 1 },
  { model: 'van-small-red', kind: 'van', w: 1 },
  { model: 'van-small-green', kind: 'van', w: 1 },
  { model: 'van-luton-white', kind: 'van', w: 1 },
  { model: 'van-luton-green', kind: 'van', w: 1 },
  { model: 'van-dropside-white', kind: 'van', w: 1 },
  { model: 'van-tipper-orange', kind: 'van', w: 1 },
  { model: 'van-refrigerated', kind: 'van', w: 1 },
  { model: 'van-recovery-yellow', kind: 'van', w: 1 },
  { model: 'van-camper-blue', kind: 'van', w: 1 },
  { model: 'bus-minibus-white', kind: 'van', w: 1 },
  { model: 'car-police-unmarked', kind: 'car', w: 1 },
  { model: 'car-police-estate-silver', kind: 'car', w: 1 },
  { model: 'car-police-dog', kind: 'car', w: 1 },
  { model: 'car-police-mpv', kind: 'car', w: 1 },
  { model: 'van-police-carrier', kind: 'van', w: 1 },
  { model: 'van-police-custody', kind: 'van', w: 1 },
  { model: 'car-ambulance-doctor', kind: 'car', w: 1 },
  { model: 'car-ambulance-hatch', kind: 'car', w: 1 },
  { model: 'van-ambulance-transport', kind: 'van', w: 1 },
  { model: 'van-ambulance-hart', kind: 'van', w: 1 },
  { model: 'car-fire-officer', kind: 'car', w: 1 },
  { model: 'van-fire-command', kind: 'van', w: 1 },
  { model: 'truck-fire-water', kind: 'bus', w: 1 },
  { model: 'truck-fire-hazmat', kind: 'bus', w: 1 },
  { model: 'car-coastguard', kind: 'car', w: 1 },
  { model: 'van-traffic-officer', kind: 'van', w: 1 },
  // The newest hundred (tools/attractions), their motorbikes riderless, and the super sports cars.
  { model: 'car-hatchback-blue', kind: 'car', w: 1 },
  { model: 'car-hatchback-white', kind: 'car', w: 1 },
  { model: 'car-hatchback-yellow', kind: 'car', w: 1 },
  { model: 'car-hatchback-lime', kind: 'car', w: 1 },
  { model: 'car-hatchback-purple', kind: 'car', w: 1 },
  { model: 'car-hatchback-graphite', kind: 'car', w: 1 },
  { model: 'car-hatchback-copper', kind: 'car', w: 1 },
  { model: 'car-executive-black', kind: 'car', w: 1 },
  { model: 'car-executive-silver', kind: 'car', w: 1 },
  { model: 'car-executive-white', kind: 'car', w: 1 },
  { model: 'car-executive-maroon', kind: 'car', w: 1 },
  { model: 'car-executive-racing', kind: 'car', w: 1 },
  { model: 'car-executive-sky', kind: 'car', w: 1 },
  { model: 'car-tourer-blue', kind: 'car', w: 1 },
  { model: 'car-tourer-black', kind: 'car', w: 1 },
  { model: 'car-tourer-pearl', kind: 'car', w: 1 },
  { model: 'car-tourer-olive', kind: 'car', w: 1 },
  { model: 'car-crossover-teal', kind: 'car', w: 1 },
  { model: 'car-crossover-orange', kind: 'car', w: 1 },
  { model: 'car-crossover-silver', kind: 'car', w: 1 },
  { model: 'car-crossover-burgundy', kind: 'car', w: 1 },
  { model: 'car-crossover-gold', kind: 'car', w: 1 },
  { model: 'car-crossover-magenta', kind: 'car', w: 1 },
  { model: 'car-fastback-red', kind: 'car', w: 1 },
  { model: 'car-fastback-black', kind: 'car', w: 1 },
  { model: 'car-fastback-silver', kind: 'car', w: 1 },
  { model: 'car-fastback-turquoise', kind: 'car', w: 1 },
  { model: 'car-citycar-red', kind: 'car', w: 1 },
  { model: 'car-citycar-yellow', kind: 'car', w: 1 },
  { model: 'car-citycar-sky', kind: 'car', w: 1 },
  { model: 'car-citycar-pink', kind: 'car', w: 1 },
  { model: 'car-citycar-white', kind: 'car', w: 1 },
  { model: 'car-people-white', kind: 'car', w: 1 },
  { model: 'car-people-navy', kind: 'car', w: 1 },
  { model: 'car-people-bronze', kind: 'car', w: 1 },
  { model: 'car-truckster-red', kind: 'car', w: 1 },
  { model: 'car-truckster-black', kind: 'car', w: 1 },
  { model: 'car-truckster-sand', kind: 'car', w: 1 },
  { model: 'car-spyder-blue', kind: 'car', w: 1 },
  { model: 'car-spyder-yellow', kind: 'car', w: 1 },
  { model: 'car-spyder-cream', kind: 'car', w: 1 },
  { model: 'car-gt-orange', kind: 'car', w: 1 },
  { model: 'car-gt-blue', kind: 'car', w: 1 },
  { model: 'car-gt-white', kind: 'car', w: 1 },
  { model: 'car-heritage-blue', kind: 'car', w: 1 },
  { model: 'car-heritage-cream', kind: 'car', w: 1 },
  { model: 'car-heritage-maroon', kind: 'car', w: 1 },
  { model: 'car-explorer-green', kind: 'car', w: 1 },
  { model: 'car-explorer-sand', kind: 'car', w: 1 },
  { model: 'car-explorer-white', kind: 'car', w: 1 },
  { model: 'van-panelvan-red', kind: 'van', w: 1 },
  { model: 'van-panelvan-silver', kind: 'van', w: 1 },
  { model: 'van-panelvan-black', kind: 'van', w: 1 },
  { model: 'van-panelvan-navy', kind: 'van', w: 1 },
  { model: 'van-hightop-white', kind: 'van', w: 1 },
  { model: 'van-hightop-grey', kind: 'van', w: 1 },
  { model: 'van-hightop-yellow', kind: 'van', w: 1 },
  { model: 'van-compact-orange', kind: 'van', w: 1 },
  { model: 'van-compact-teal', kind: 'van', w: 1 },
  { model: 'van-compact-silver', kind: 'van', w: 1 },
  { model: 'van-compact-navy', kind: 'van', w: 1 },
  { model: 'van-boxvan-white', kind: 'van', w: 1 },
  { model: 'van-boxvan-blue', kind: 'van', w: 1 },
  { model: 'van-boxvan-red', kind: 'van', w: 1 },
  { model: 'van-kombi-red', kind: 'van', w: 1 },
  { model: 'van-kombi-teal', kind: 'van', w: 1 },
  { model: 'motorhome-coachbuilt-blue', kind: 'van', w: 1 },
  { model: 'motorhome-coachbuilt-red', kind: 'van', w: 1 },
  { model: 'motorhome-coachbuilt-grey', kind: 'van', w: 1 },
  { model: 'motorhome-coachbuilt-green', kind: 'van', w: 1 },
  { model: 'motorhome-coachbuilt-gold', kind: 'van', w: 1 },
  { model: 'motorhome-aclass-grey', kind: 'van', w: 1 },
  { model: 'motorhome-aclass-blue', kind: 'van', w: 1 },
  { model: 'motorhome-aclass-gold', kind: 'van', w: 1 },
  { model: 'motorhome-highroof-teal', kind: 'van', w: 1 },
  { model: 'motorhome-highroof-grey', kind: 'van', w: 1 },
  { model: 'motorhome-highroof-red', kind: 'van', w: 1 },
  { model: 'motorhome-highroof-blue', kind: 'van', w: 1 },
  { model: 'moto-superbike-red-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-superbike-blue-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-superbike-lime-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-superbike-white-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-streetfighter-orange-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-streetfighter-black-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-streetfighter-yellow-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-streetfighter-grey-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-chopper-black-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-chopper-maroon-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-chopper-purple-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-moped-lime-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-moped-pink-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-moped-cream-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-moped-sky-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-trail-orange-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-trail-white-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-trail-sand-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-classic-racing-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-classic-black-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-touring-navy-parked', kind: 'motorbike', w: 1 },
  { model: 'moto-touring-silver-parked', kind: 'motorbike', w: 1 },
  { model: 'car-hyper-wedge-orange', kind: 'car', w: 1 },
  { model: 'car-hyper-gt-silver', kind: 'car', w: 1 },
  { model: 'car-hyper-volt-white', kind: 'car', w: 1 },
  { model: 'car-hyper-track-lime', kind: 'car', w: 1 },
  { model: 'car-hyper-retro-red', kind: 'car', w: 1 },
];
const TOTAL_WEIGHT = PARKED_MODELS.reduce((sum, m) => sum + m.w, 0);

/**
 * How far from the road's centre line a parked vehicle stands (metres): half up on the pavement,
 * as on narrow British streets, so the lanes (centred 1.56 m out, 3.1 m wide) stay clear.
 */
export const KERB_OFFSET = 3.45;

/**
 * How much higher the pavement is than the carriageway on a road's model (metres): the asphalt is
 * at 0.08, the flags at 0.33, and the kerb's top 3.27 m from the centre line. A vehicle parked at
 * `KERB_OFFSET` has its road-side wheels on the asphalt and its kerbside wheels up on the
 * pavement.
 */
export const PAVEMENT_RISE = 0.25;

/** A vehicle's track (wheel centre to wheel centre across it) as a share of its body's width. */
const TRACK_SHARE = 0.66;

/**
 * How a vehicle parked half up on the pavement sits: lifted by `lift` metres and rolled `roll`
 * radians (right side down, as `VehicleState.roll`), so its road-side wheels stay on the road and
 * its kerbside (left) wheels stand on the pavement instead of sinking into it.
 */
export function kerbsideTilt(width: number): { lift: number; roll: number } {
  const track = Math.max(0.5, width * TRACK_SHARE);
  return { lift: PAVEMENT_RISE / 2, roll: Math.asin(Math.min(1, PAVEMENT_RISE / track)) };
}
/** Where along a tile the two parking spaces on each side are, from the tile's centre. */
export const SPACES = [-3.25, 3.25] as const;
/** Vehicles are kept parked within this distance of the Explorer (metres). */
export const PARKING_RADIUS = 120;

/** A small, well-mixed hash of a few integers to [0, 1). */
export function hash01(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) ^ Math.imul(c + 0x27d4eb2f, 0x165667b1);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

type ParkTiles = Pick<
  World,
  | 'width'
  | 'height'
  | 'road'
  | 'rail'
  | 'motorway'
  | 'junction'
  | 'bridge'
  | 'traffic'
  | 'building'
  | 'tunnelPortal'
> &
  Partial<Pick<World, 'trafficControl'>>;

/** Which way a straight road runs ('x' or 'y'), or null when the tile is not a plain straight. */
export function straightRoad(tiles: ParkTiles, i: number): 'x' | 'y' | null {
  if (tiles.road[i] !== 1) return null;
  if (
    tiles.motorway[i] === 1 ||
    tiles.junction[i] === 1 ||
    tiles.bridge[i] !== 0 ||
    tiles.rail[i] === 1 ||
    tiles.tunnelPortal[i] !== 0 ||
    tiles.building[i] !== BuildingKind.None ||
    // Speed cameras stand on its pavements, or a camera van is parked there (ADR-0017).
    (tiles.trafficControl?.[i] ?? 0) !== 0
  )
    return null;
  const { width, height } = tiles;
  const x = i % width;
  const y = (i - x) / width;
  let mask = 0;
  NEIGHBOURS.forEach((n, bit) => {
    const nx = x + n.x;
    const ny = y + n.y;
    if (nx >= 0 && ny >= 0 && nx < width && ny < height && tiles.road[ny * width + nx] === 1)
      mask |= 1 << bit;
  });
  if (mask === 0b0101) return 'y';
  if (mask === 0b1010) return 'x';
  return null;
}

/** Chance that a kerb space is taken, from the tile's traffic (percent of capacity). */
export function occupancy(traffic: number): number {
  return 0.12 + (0.5 * Math.min(traffic, 120)) / 120;
}

/** Picks a model from a number in [0, 1). */
export function pickModel(r: number): (typeof PARKED_MODELS)[number] {
  let w = r * TOTAL_WEIGHT;
  for (const m of PARKED_MODELS) {
    w -= m.w;
    if (w < 0) return m;
  }
  return PARKED_MODELS[0]!;
}

/**
 * The vehicles parked on tile `i`. Ramps are left clear. A bus takes both spaces on its side of
 * the road.
 */
export function parkedOnTile(city: City3D, seed: number, i: number): ParkedVehicle[] {
  const tiles = city.tiles;
  const axis = straightRoad(tiles, i);
  if (!axis || city.ramp(i) || city.approach(i)) return [];
  const M = METRES_PER_TILE;
  const tx = i % tiles.width;
  const ty = (i - tx) / tiles.width;
  const cx = (tx + 0.5) * M;
  const cz = (ty + 0.5) * M;
  const p = occupancy(tiles.traffic[i]!);
  const out: ParkedVehicle[] = [];
  for (const side of [0, 1] as const) {
    let busHere = false;
    for (const k of [0, 1] as const) {
      const slot = side * 2 + k;
      if (busHere) break;
      if (hash01(seed, i, slot * 2) >= p) continue;
      const m = pickModel(hash01(seed, i, slot * 2 + 1));
      // Buses need both spaces: only the first space on a side may hold one.
      if (m.kind === 'bus' && k !== 0) continue;
      if (m.kind === 'bus') busHere = true;
      const along = m.kind === 'bus' ? 0 : SPACES[k];
      // Vehicles park facing the way traffic flows on their side of the road (on the left).
      let x: number;
      let z: number;
      let yaw: number;
      if (axis === 'x') {
        // North side (z smaller) heads +x; south side heads -x.
        z = cz + (side === 0 ? -KERB_OFFSET : KERB_OFFSET);
        x = cx + along;
        yaw = side === 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        // East side (x larger) heads +z; west side heads -z.
        x = cx + (side === 0 ? KERB_OFFSET : -KERB_OFFSET);
        z = cz + along;
        yaw = side === 0 ? 0 : Math.PI;
      }
      out.push({ id: i * 4 + slot, model: m.model, kind: m.kind, x, z, yaw, tile: i });
    }
  }
  return out;
}

/** Every vehicle parked within `radius` metres of (x, z), in id order. */
export function parkedNear(
  city: City3D,
  seed: number,
  x: number,
  z: number,
  radius: number = PARKING_RADIUS,
): ParkedVehicle[] {
  const M = METRES_PER_TILE;
  const out: ParkedVehicle[] = [];
  const t0x = Math.max(0, Math.floor((x - radius) / M));
  const t1x = Math.min(city.width - 1, Math.floor((x + radius) / M));
  const t0y = Math.max(0, Math.floor((z - radius) / M));
  const t1y = Math.min(city.height - 1, Math.floor((z + radius) / M));
  for (let ty = t0y; ty <= t1y; ty++)
    for (let tx = t0x; tx <= t1x; tx++)
      for (const v of parkedOnTile(city, seed, ty * city.width + tx))
        if (Math.hypot(v.x - x, v.z - z) <= radius) out.push(v);
  return out.sort((a, b) => a.id - b.id);
}

/**
 * Keeps the set of parked vehicles round the Explorer: `update` reports which to add and which to
 * remove. A vehicle the player drove away (`take`) never comes back to its space in this visit.
 */
export class Parking {
  private readonly active = new Map<number, ParkedVehicle>();
  private readonly taken = new Set<number>();
  private readonly city: City3D;
  private readonly seed: number;
  private readonly radius: number;
  private readonly props: readonly ParkedVehicle[];
  private readonly propRadius: number;

  /** `props`: vehicles standing at Buildings (`buildingVehicles`), kept within `propRadius`. */
  constructor(
    city: City3D,
    seed: number,
    radius: number = PARKING_RADIUS,
    props: readonly ParkedVehicle[] = [],
    propRadius: number = PROP_RADIUS,
  ) {
    this.city = city;
    this.seed = seed;
    this.radius = radius;
    this.props = props;
    this.propRadius = propRadius;
  }

  update(x: number, z: number): { added: ParkedVehicle[]; removed: ParkedVehicle[] } {
    const r2 = this.propRadius * this.propRadius;
    const near = [
      ...parkedNear(this.city, this.seed, x, z, this.radius),
      ...this.props.filter((v) => (v.x - x) ** 2 + (v.z - z) ** 2 <= r2),
    ].filter((v) => !this.taken.has(v.id));
    const ids = new Set(near.map((v) => v.id));
    const removed: ParkedVehicle[] = [];
    for (const [id, v] of this.active)
      if (!ids.has(id)) {
        removed.push(v);
        this.active.delete(id);
      }
    const added: ParkedVehicle[] = [];
    for (const v of near)
      if (!this.active.has(v.id)) {
        added.push(v);
        this.active.set(v.id, v);
      }
    return { added, removed };
  }

  /** The parked vehicles now kept. */
  get vehicles(): IterableIterator<ParkedVehicle> {
    return this.active.values();
  }

  /** Takes a parked vehicle out of its space (the player got in). */
  take(id: number): ParkedVehicle | null {
    const v = this.active.get(id) ?? null;
    if (v) {
      this.active.delete(id);
      this.taken.add(id);
    }
    return v;
  }
}
