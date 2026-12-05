/**
 * The UK fleet: five British trains and 152 distinct road vehicles, decoration only (PRD §6.6):
 * cars, vans, buses, motorbikes, cyclists and the emergency services' police cars, ambulances
 * and fire engines.
 *
 * Unlike the original two-car train and bus (one sprite per axis), these are rendered heading both
 * ways along both axes, so they always drive forwards: `_xp` along +x (screen down-right), `_xn`
 * along -x, `_yp` along +y (down-left) and `_yn` along -y, in view tiles. The models come from the
 * art repo's `uk_trains.py`, `uk_road.py`, `uk_emergency.py` and `uk_fleet_more.py`.
 */

/** Which way a vehicle faces on screen, in view tiles. */
export type Heading = 'xp' | 'xn' | 'yp' | 'yn';

export const HEADINGS: readonly Heading[] = ['xp', 'xn', 'yp', 'yn'];

/** The heading for a step of (dx, dy) view tiles (the larger component wins). */
export function headingOf(dx: number, dy: number): Heading {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'xp' : 'xn';
  return dy >= 0 ? 'yp' : 'yn';
}

/** The opposite heading. */
export function reverse(heading: Heading): Heading {
  return ({ xp: 'xn', xn: 'xp', yp: 'yn', yn: 'yp' } as const)[heading];
}

/** Unit step of a heading, in view tiles. */
export function headingStep(heading: Heading): { x: number; y: number } {
  return { xp: { x: 1, y: 0 }, xn: { x: -1, y: 0 }, yp: { x: 0, y: 1 }, yn: { x: 0, y: -1 } }[
    heading
  ];
}

/**
 * The offset to the driver's left of a heading, in view tiles: Britain drives on the left. A
 * quarter turn anticlockwise on the map, which keeps its handedness in every view.
 */
export function leftOf(heading: Heading): { x: number; y: number } {
  return { xp: { x: 0, y: -1 }, xn: { x: 0, y: 1 }, yp: { x: 1, y: 0 }, yn: { x: -1, y: 0 } }[
    heading
  ];
}

/** British trains: steam, electric, high-speed diesel, diesel multiple unit and freight. */
export const UK_TRAINS = [
  'train-steam',
  'train-electric',
  'train-highspeed',
  'train-sprinter',
  'train-freight',
] as const;
export type UkTrain = (typeof UK_TRAINS)[number];

export type RoadKind = 'car' | 'van' | 'bus' | 'motorbike' | 'cycle' | 'tractor';

export interface RoadVehicle {
  readonly id: string;
  readonly kind: RoadKind;
}

const car = (id: string): RoadVehicle => ({ id: `car-${id}`, kind: 'car' });
const van = (id: string): RoadVehicle => ({ id: `van-${id}`, kind: 'van' });
const bus = (id: string): RoadVehicle => ({ id: `bus-${id}`, kind: 'bus' });
const bike = (id: string): RoadVehicle => ({ id: `moto-${id}`, kind: 'motorbike' });
/** Motorhomes drive like vans. */
const home = (id: string): RoadVehicle => ({ id: `motorhome-${id}`, kind: 'van' });
/** Fire engines drive like buses: big, slow and heavy. */
const truck = (id: string): RoadVehicle => ({ id: `truck-${id}`, kind: 'bus' });
/** Cyclists ride in the road among the traffic, slowly. */
const cycle = (id: string): RoadVehicle => ({ id: `cycle-${id}`, kind: 'cycle' });
/** Farm tractors, out on the road between fields: slow and wide. */
const tractor = (id: string): RoadVehicle => ({ id: `tractor-${id}`, kind: 'tractor' });

/** Every road vehicle, each a different model or livery. */
export const ROAD_VEHICLES: readonly RoadVehicle[] = [
  car('hatch-red'),
  car('hatch-silver'),
  car('saloon-navy'),
  car('saloon-graphite'),
  car('estate-green'),
  car('suv-black'),
  car('suv-copper'),
  car('mpv-skyblue'),
  car('coupe-yellow'),
  car('roadster-green'),
  car('taxi-black'),
  car('classic-red'),
  car('police'),
  car('pickup-grey'),
  car('offroad-olive'),
  car('electric-white'),
  car('suv-maroon'),
  car('luxury-black'),
  car('vintage-cream'),
  car('city-blue'),
  van('panel-white'),
  van('luton-box'),
  van('small-blue'),
  van('post-red'),
  van('ambulance'),
  van('icecream'),
  van('milkfloat'),
  van('camper'),
  bus('double-red'),
  bus('double-green'),
  bus('opentop'),
  bus('single-blue'),
  bus('coach'),
  bus('minibus'),
  bike('sports-red'),
  bike('scooter-mint'),
  bike('tourer-black'),
  bike('cafe-silver'),
  bike('police'),
  bike('delivery'),
  // The emergency services.
  car('police-hatch'),
  car('police-saloon'),
  car('police-suv'),
  car('police-offroad'),
  car('ambulance-estate'),
  car('ambulance-suv'),
  car('ambulance-offroad'),
  van('ambulance-panel'),
  truck('fire-pump'),
  truck('fire-rescue'),
  truck('fire-aerial'),
  truck('fire-light'),
  // A hundred more: 36 cars, 14 vans and light trucks, 12 buses and coaches, 16
  // emergency vehicles, 12 motorbikes and 10 cyclists.
  // Cars.
  car('hatch-orange'),
  car('hatch-hot-white'),
  car('hatch-teal'),
  car('city-yellow'),
  car('city-mint'),
  car('learner-red'),
  car('kei-white'),
  car('kei-red'),
  car('saloon-burgundy'),
  car('saloon-pearl'),
  car('saloon-bronze'),
  car('estate-silver'),
  car('estate-red'),
  car('hearse-black'),
  car('suv-white'),
  car('suv-green'),
  car('suv-navy'),
  car('crossover-red'),
  car('crossover-grey'),
  car('crossover-sand'),
  car('mpv-silver'),
  car('mpv-maroon'),
  car('coupe-blue'),
  car('coupe-white'),
  car('supercar-red'),
  car('supercar-lime'),
  car('muscle-orange'),
  car('roadster-red'),
  car('roadster-silver'),
  car('classic-green'),
  car('vintage-black'),
  car('limo-white'),
  car('taxi-maroon'),
  car('offroad-sand'),
  car('pickup-white'),
  car('electric-blue'),
  // Vans and light trucks.
  van('panel-silver'),
  van('panel-blue'),
  van('utility-yellow'),
  van('highroof-white'),
  van('small-white'),
  van('small-red'),
  van('small-green'),
  van('luton-white'),
  van('luton-green'),
  van('dropside-white'),
  van('tipper-orange'),
  van('refrigerated'),
  van('recovery-yellow'),
  van('camper-blue'),
  // Buses and coaches.
  bus('double-blue'),
  bus('double-purple'),
  bus('double-red-grey'),
  bus('double-heritage'),
  bus('single-red'),
  bus('single-green'),
  bus('single-purple'),
  bus('school-yellow'),
  bus('coach-blue'),
  bus('coach-silver'),
  bus('opentop-red'),
  bus('minibus-white'),
  // The emergency services: police, ambulance, fire, coastguard and traffic officers.
  car('police-unmarked'),
  car('police-estate-silver'),
  car('police-dog'),
  car('police-mpv'),
  van('police-carrier'),
  van('police-custody'),
  car('ambulance-doctor'),
  car('ambulance-hatch'),
  van('ambulance-transport'),
  van('ambulance-hart'),
  car('fire-officer'),
  van('fire-command'),
  truck('fire-water'),
  truck('fire-hazmat'),
  car('coastguard'),
  van('traffic-officer'),
  // Motorbikes, each with its rider.
  bike('sports-blue'),
  bike('dirt-yellow'),
  bike('naked-orange'),
  bike('naked-black'),
  bike('adventure-white'),
  bike('adventure-orange'),
  bike('cruiser-black'),
  bike('cruiser-red'),
  bike('scooter-red'),
  bike('cafe-green'),
  bike('paramedic'),
  bike('blood-bike'),
  // Cyclists.
  cycle('road-red'),
  cycle('road-white'),
  cycle('city-blue'),
  cycle('city-green'),
  cycle('mtb-orange'),
  cycle('mtb-black'),
  cycle('ebike-grey'),
  cycle('courier-yellow'),
  cycle('police'),
  cycle('paramedic'),
  // Three farm tractors: a modern one with a cab, a big high-horsepower one and a vintage grey.
  tractor('red'),
  tractor('blue'),
  tractor('vintage-grey'),
  // The newest hundred (tools/attractions): cars, vans, motorhomes and motorbikes, and five super
  // sports cars.
  car('hatchback-blue'),
  car('hatchback-white'),
  car('hatchback-yellow'),
  car('hatchback-lime'),
  car('hatchback-purple'),
  car('hatchback-graphite'),
  car('hatchback-copper'),
  car('executive-black'),
  car('executive-silver'),
  car('executive-white'),
  car('executive-maroon'),
  car('executive-racing'),
  car('executive-sky'),
  car('tourer-blue'),
  car('tourer-black'),
  car('tourer-pearl'),
  car('tourer-olive'),
  car('crossover-teal'),
  car('crossover-orange'),
  car('crossover-silver'),
  car('crossover-burgundy'),
  car('crossover-gold'),
  car('crossover-magenta'),
  car('fastback-red'),
  car('fastback-black'),
  car('fastback-silver'),
  car('fastback-turquoise'),
  car('citycar-red'),
  car('citycar-yellow'),
  car('citycar-sky'),
  car('citycar-pink'),
  car('citycar-white'),
  car('people-white'),
  car('people-navy'),
  car('people-bronze'),
  car('truckster-red'),
  car('truckster-black'),
  car('truckster-sand'),
  car('spyder-blue'),
  car('spyder-yellow'),
  car('spyder-cream'),
  car('gt-orange'),
  car('gt-blue'),
  car('gt-white'),
  car('heritage-blue'),
  car('heritage-cream'),
  car('heritage-maroon'),
  car('explorer-green'),
  car('explorer-sand'),
  car('explorer-white'),
  van('panelvan-red'),
  van('panelvan-silver'),
  van('panelvan-black'),
  van('panelvan-navy'),
  van('hightop-white'),
  van('hightop-grey'),
  van('hightop-yellow'),
  van('compact-orange'),
  van('compact-teal'),
  van('compact-silver'),
  van('compact-navy'),
  van('boxvan-white'),
  van('boxvan-blue'),
  van('boxvan-red'),
  van('kombi-red'),
  van('kombi-teal'),
  home('coachbuilt-blue'),
  home('coachbuilt-red'),
  home('coachbuilt-grey'),
  home('coachbuilt-green'),
  home('coachbuilt-gold'),
  home('aclass-grey'),
  home('aclass-blue'),
  home('aclass-gold'),
  home('highroof-teal'),
  home('highroof-grey'),
  home('highroof-red'),
  home('highroof-blue'),
  bike('superbike-red'),
  bike('superbike-blue'),
  bike('superbike-lime'),
  bike('superbike-white'),
  bike('streetfighter-orange'),
  bike('streetfighter-black'),
  bike('streetfighter-yellow'),
  bike('streetfighter-grey'),
  bike('chopper-black'),
  bike('chopper-maroon'),
  bike('chopper-purple'),
  bike('moped-lime'),
  bike('moped-pink'),
  bike('moped-cream'),
  bike('moped-sky'),
  bike('trail-orange'),
  bike('trail-white'),
  bike('trail-sand'),
  bike('classic-racing'),
  bike('classic-black'),
  bike('touring-navy'),
  bike('touring-silver'),
  car('hyper-wedge-orange'),
  car('hyper-gt-silver'),
  car('hyper-volt-white'),
  car('hyper-track-lime'),
  car('hyper-retro-red'),
];

/** The buses that work bus routes between stops. */
export const ROUTE_BUSES = ['bus-double-red', 'bus-single-blue', 'bus-double-green'] as const;

/**
 * The order traffic takes models in: a fixed shuffle that mixes the kinds, so a small town still
 * sees cars, vans, a bus and a motorbike, and any 152 vehicles in a row are all different.
 */
export const TRAFFIC_ORDER: readonly RoadVehicle[] = (() => {
  const order = [...ROAD_VEHICLES];
  let seed = 0x5eed;
  for (let i = order.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    const j = seed % (i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
})();

/** Atlas frame for a fleet model (`train-steam`, `car-taxi-black`, ...) facing `heading`. */
export function fleetFrame(id: string, heading: Heading): string {
  return `vehicles/${id}_l1_1x1_${heading}`;
}

/** Every fleet frame, for checking that the atlas has them all. */
export function allFleetFrames(): string[] {
  const ids = [...UK_TRAINS, ...ROAD_VEHICLES.map((v) => v.id)];
  return ids.flatMap((id) => HEADINGS.map((h) => fleetFrame(id, h)));
}
