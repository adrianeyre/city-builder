/**
 * Inside a Building in Explore. Walk up to a Building's wall and go in: each kind of Building has
 * a room of its own kind (a club with a dance floor and a bar, a theatre's rows of seats facing a
 * stage, a shop's aisles and till, a library's shelves...), furnished, with people in it doing
 * what people there do, seats to sit on, things to do and a door back out.
 *
 * Pure: the room's plan only (sizes, furniture, seats, people and the spots to use), worked out
 * from the Building's frame and a seed, so the same Building always has the same room. The room
 * is drawn by `scene/interior.ts`. Room space: x across (0 to `width`), z in from the door (0 to
 * `depth`), y up from the floor; yaw 0 faces +z (in from the door), as the Explorer does.
 */
import type { BakedPerson } from './bakedPeople';
import { hash01 } from './parking';
import type { Mood } from './visitors';
import {
  hitsBoards,
  planCircus,
  planGallery,
  planMill,
  planRink,
  planStadium,
  type Venue,
} from './venues';

/** The kinds of room. */
export type InteriorKind =
  | 'club'
  | 'arcade'
  | 'theatre'
  | 'cinema'
  | 'worship'
  | 'shop'
  | 'office'
  | 'home'
  | 'clinic'
  | 'school'
  | 'library'
  | 'museum'
  | 'aquarium'
  | 'station'
  | 'garage'
  | 'works'
  | 'sport'
  | 'hall'
  | 'circus'
  | 'stadium'
  | 'rink'
  | 'mill'
  | 'gallery';

/** Each Building family's room; families missing here are open to the sky (parks, pitches...). */
const KIND_OF: Readonly<Record<string, InteriorKind>> = {
  nightclub: 'club',
  arcade: 'arcade',
  casino: 'arcade',
  bowlingalley: 'arcade',
  theatre: 'theatre',
  concerthall: 'theatre',
  operahouse: 'theatre',
  conservatoire: 'theatre',
  circus: 'circus',
  stadium: 'stadium',
  courthouse: 'theatre',
  townhall: 'theatre',
  cinema: 'cinema',
  planetarium: 'cinema',
  church: 'worship',
  cathedral: 'worship',
  mosque: 'worship',
  synagogue: 'worship',
  mandir: 'worship',
  pagoda: 'worship',
  shop: 'shop',
  mall: 'shop',
  pharmacy: 'shop',
  office: 'office',
  offices: 'office',
  tower: 'office',
  research: 'office',
  broadcasttower: 'office',
  policehq: 'office',
  policestation: 'office',
  firehq: 'office',
  firewatch: 'office',
  policecollege: 'school',
  house: 'home',
  flats: 'home',
  apartments: 'home',
  statelyhome: 'home',
  carehome: 'home',
  castle: 'hall',
  clinic: 'clinic',
  dentist: 'clinic',
  hospital: 'clinic',
  childrenshospital: 'clinic',
  school: 'school',
  secondaryschool: 'school',
  college: 'school',
  university: 'school',
  nursery: 'school',
  artschool: 'school',
  library: 'library',
  museum: 'museum',
  gallery: 'museum',
  sciencecentre: 'museum',
  observatory: 'museum',
  lighthouse: 'museum',
  clocktower: 'museum',
  windmill: 'mill',
  watertower: 'museum',
  obstower: 'gallery',
  butterflyhouse: 'museum',
  biodome: 'museum',
  palmhouse: 'museum',
  aquarium: 'aquarium',
  station: 'station',
  airport: 'station',
  firestation: 'garage',
  firepost: 'garage',
  ambulance: 'garage',
  airambulance: 'garage',
  mountedpolice: 'garage',
  firetraining: 'garage',
  factory: 'works',
  works: 'works',
  workshop: 'works',
  powerplant: 'works',
  nuclear: 'works',
  fusion: 'works',
  gasplant: 'works',
  diesel: 'works',
  biomass: 'works',
  geothermal: 'works',
  hydro: 'works',
  tidal: 'works',
  desalination: 'works',
  treatmentworks: 'works',
  wasteplant: 'works',
  pump: 'works',
  pumpingstation: 'works',
  intaketower: 'works',
  solartower: 'works',
  prison: 'hall',
  sportscentre: 'sport',
  icerink: 'rink',
  climbing: 'sport',
  velodrome: 'sport',
};

/** What a family is called, where its name is not just the family's own word. */
const NAMES: Readonly<Record<string, string>> = {
  abbeyruins: 'Abbey ruins',
  adventureplay: 'Adventure playground',
  arch: 'Memorial arch',
  basketball: 'Basketball court',
  bmx: 'BMX track',
  boatinglake: 'Boating lake',
  bowlinggreen: 'Bowling green',
  busstop: 'Bus stop',
  cityfarm: 'City farm',
  climbing: 'Climbing centre',
  communitygarden: 'Community garden',
  cricket: 'Cricket ground',
  dogpark: 'Dog park',
  duckpond: 'Duck pond',
  gallery: 'Art gallery',
  gokart: 'Go-kart track',
  golf: 'Golf course',
  hedgemaze: 'Hedge maze',
  japanesegarden: 'Japanese garden',
  largepark: 'Park',
  marketcross: 'Market cross',
  meadow: 'Wildflower meadow',
  minigolf: 'Mini golf',
  observationwheel: 'Observation wheel',
  outdoorgym: 'Outdoor gym',
  picnic: 'Picnic area',
  raintanks: 'Rain tanks',
  rockgarden: 'Rock garden',
  rosegarden: 'Rose garden',
  sculpturegarden: 'Sculpture garden',
  skatepark: 'Skate park',
  smallpark: 'Park',
  solarfarm: 'Solar farm',
  splashpad: 'Splash pad',
  stadium: 'Football stadium',
  stonecircle: 'Stone circle',
  tennis: 'Tennis courts',
  waterpark: 'Water park',
  windfarm: 'Wind farm',
  windpump: 'Wind pump',
  windturbine: 'Wind turbine',
  airambulance: 'Air ambulance base',
  ambulance: 'Ambulance station',
  artschool: 'Art school',
  biomass: 'Biomass plant',
  bowlingalley: 'Bowling alley',
  broadcasttower: 'Broadcast tower',
  butterflyhouse: 'Butterfly house',
  carehome: 'Care home',
  childrenshospital: 'Children’s hospital',
  clocktower: 'Clock tower',
  concerthall: 'Concert hall',
  desalination: 'Desalination plant',
  diesel: 'Diesel power station',
  firehq: 'Fire headquarters',
  firepost: 'Fire post',
  firestation: 'Fire station',
  firetraining: 'Fire training centre',
  firewatch: 'Fire watchtower',
  fusion: 'Fusion reactor',
  gasplant: 'Gas power station',
  geothermal: 'Geothermal plant',
  hydro: 'Hydroelectric plant',
  icerink: 'Ice rink',
  intaketower: 'Intake tower',
  mountedpolice: 'Mounted police',
  nuclear: 'Nuclear power station',
  obstower: 'Observation tower',
  operahouse: 'Opera house',
  palmhouse: 'Palm house',
  policecollege: 'Police college',
  policehq: 'Police headquarters',
  policestation: 'Police station',
  powerplant: 'Power station',
  pump: 'Water pump',
  pumpingstation: 'Pumping station',
  research: 'Research centre',
  sciencecentre: 'Science centre',
  secondaryschool: 'Secondary school',
  solartower: 'Solar tower',
  sportscentre: 'Sports centre',
  statelyhome: 'Stately home',
  tidal: 'Tidal power station',
  townhall: 'Town hall',
  treatmentworks: 'Treatment works',
  wasteplant: 'Waste plant',
  watertower: 'Water tower',
  tower: 'Tower block',
  tankmuseum: 'Tank museum',
  rocketpad: 'Rocket pad',
  balloonfield: 'Balloon field',
  watersports: 'Watersports lake',
  minirailway: 'Miniature railway',
  zipwire: 'Zip wire',
  monsterarena: 'Monster truck arena',
};

/** The family of a Building's frame (`buildings/nightclub_l1_2x2_a` is `nightclub`). */
export function familyOf(frame: string): string {
  return frame.replace(/^buildings\//, '').split('_')[0] ?? '';
}

/** A Building's name for the Explorer's prompt (`Nightclub`, `Fire station`). */
export function buildingName(frame: string): string {
  const family = familyOf(frame);
  const name = NAMES[family];
  if (name) return name;
  return family.charAt(0).toUpperCase() + family.slice(1);
}

/** The room inside a Building, or null for one open to the sky (walked round, not into). */
export function interiorKind(frame: string): InteriorKind | null {
  if (!frame.startsWith('buildings/')) return null;
  return KIND_OF[familyOf(frame)] ?? null;
}

/** A Building's footprint in tiles, from its frame (`_2x2_`), 1 by 1 when it has none. */
export function footprintOf(frame: string): { x: number; y: number } {
  const m = /_(\d+)x(\d+)_/.exec(frame);
  return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 1, y: 1 };
}

/** Furniture and fittings: each is drawn by `scene/interior.ts` to its size. */
export type ItemType =
  | 'bar'
  | 'counter'
  | 'stool'
  | 'table'
  | 'chair'
  | 'sofa'
  | 'bed'
  | 'shelf'
  | 'desk'
  | 'screen'
  | 'stage'
  | 'pew'
  | 'altar'
  | 'case'
  | 'plinth'
  | 'frame'
  | 'machine'
  | 'locker'
  | 'bench'
  | 'plant'
  | 'rug'
  | 'dancefloor'
  | 'booth'
  | 'speaker'
  | 'pooltable'
  | 'tank'
  | 'board'
  | 'crate'
  | 'workbench'
  | 'treadmill'
  | 'cabinet'
  | 'court'
  | 'hoarding'
  | 'millstone'
  | 'shaft'
  | 'sack'
  | 'ladder'
  | 'grainbin'
  | 'liftcore'
  | 'telescope';

export interface Item {
  readonly type: ItemType;
  /** Its middle on the floor. */
  readonly x: number;
  readonly z: number;
  /** The way its front faces (0 is +z); a quarter turn swaps its width and depth on the floor. */
  readonly yaw: number;
  /** Across its front, front to back, and its height (metres). */
  readonly w: number;
  readonly d: number;
  readonly h: number;
  /** Whether it is in the way of walking (a rug or a dance floor is not). */
  readonly solid: boolean;
  /** Varies its colour (0 to 1). */
  readonly tone: number;
}

/** What the Explorer can do at a spot. */
export type SpotKind = 'dance' | 'sit' | 'buy' | 'look' | 'play' | 'exercise' | 'exit';

export interface Spot {
  readonly kind: SpotKind;
  readonly x: number;
  readonly z: number;
  /** How near (metres) the Explorer must be. */
  readonly r: number;
  /** The prompt (`E: dance`) and what is said or seen after (`One lemonade, coming up!`). */
  readonly label: string;
  readonly line: string | null;
  /** For a seat: its height and the way it faces. */
  readonly seat?: { readonly height: number; readonly yaw: number };
}

export interface InteriorPlan extends Venue {
  readonly kind: InteriorKind;
  readonly name: string;
  readonly mood: Mood;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly floor: 'wood' | 'tile' | 'carpet' | 'concrete' | 'stone' | 'dark';
  /** The walls' colour, and an accent (a feature wall, a stripe). */
  readonly wall: number;
  readonly accent: number;
  /** The lighting: warm (homes, cafés), cool (offices, clinics), dim (theatres) or disco. */
  readonly light: 'warm' | 'cool' | 'dim' | 'disco';
  readonly items: readonly Item[];
  readonly people: readonly BakedPerson[];
  readonly spots: readonly Spot[];
  /** The door's middle (on the near wall, z = 0). */
  readonly door: { readonly x: number; readonly z: number };
}

/** The door's width, and the floor kept clear inside it. */
export const DOOR = { width: 2, height: 2.6, clear: 3.1 } as const;
/** The seat heights of a chair, a sofa, a pew and a bar stool. */
const SEAT = { chair: 0.46, sofa: 0.42, pew: 0.45, stool: 0.62 } as const;

/** The floor box an item covers: its width and depth along x and z. */
export function itemExtent(item: Pick<Item, 'yaw' | 'w' | 'd'>): { x: number; z: number } {
  const quarter = Math.abs(Math.sin(item.yaw)) > 0.5;
  return quarter ? { x: item.d, z: item.w } : { x: item.w, z: item.d };
}

/** Builds a room's plan: furniture, seats and people are added and checked for room. */
class Planner {
  readonly items: Item[] = [];
  readonly people: BakedPerson[] = [];
  readonly spots: Spot[] = [];
  private picks = 0;
  readonly seed: number;
  readonly width: number;
  readonly depth: number;

  constructor(seed: number, width: number, depth: number) {
    this.seed = seed;
    this.width = width;
    this.depth = depth;
  }

  /** A number in [0, 1), different each call. */
  r(): number {
    this.picks += 1;
    return hash01(this.seed, this.picks, 7151);
  }

  between(lo: number, hi: number): number {
    return lo + (hi - lo) * this.r();
  }

  /** Whether a box fits: inside the walls, clear of the doorway and of solid items. */
  fits(x: number, z: number, ex: number, ez: number, gap = 0.1): boolean {
    if (x - ex / 2 < 0.05 || x + ex / 2 > this.width - 0.05) return false;
    if (z - ez / 2 < 0.05 || z + ez / 2 > this.depth - 0.05) return false;
    // The doorway, and the floor just inside it, stay clear.
    const door = this.width / 2;
    if (z - ez / 2 < DOOR.clear && Math.abs(x - door) < DOOR.width / 2 + 0.8 + ex / 2) return false;
    for (const it of this.items) {
      if (!it.solid) continue;
      const e = itemExtent(it);
      if (Math.abs(x - it.x) < (ex + e.x) / 2 + gap && Math.abs(z - it.z) < (ez + e.z) / 2 + gap)
        return false;
    }
    return true;
  }

  /** Adds an item if it fits (always for a rug, a floor or one forced); returns it or null. */
  add(
    type: ItemType,
    x: number,
    z: number,
    yaw: number,
    w: number,
    d: number,
    h: number,
    force = false,
  ): Item | null {
    const solid = type !== 'rug' && type !== 'dancefloor' && type !== 'court' && type !== 'frame';
    const e = itemExtent({ yaw, w, d });
    if (solid && !force && !this.fits(x, z, e.x, e.z)) return null;
    const item: Item = { type, x, z, yaw, w, d, h, solid, tone: this.r() };
    this.items.push(item);
    return item;
  }

  /** A chair (or stool, sofa, pew place) at (x, z) facing `yaw`; someone sits in it at `busy`. */
  seat(x: number, z: number, yaw: number, height: number, busy: number, y = 0): void {
    if (this.r() < busy) this.person(x, z, yaw, y + height, y);
    else
      this.spots.push({
        kind: 'sit',
        x,
        z,
        r: 0.9,
        label: 'E: sit down',
        line: null,
        seat: { height, yaw },
      });
  }

  /** Someone standing (or sitting at seat height `seat`) at (x, z), facing `yaw`. */
  person(x: number, z: number, yaw: number, seat: number | null = null, y = 0): void {
    const scale = seat === null ? this.between(0.9, 1.06) : this.between(0.92, 1.04);
    this.people.push({ x, y, z, yaw, scale, seat });
  }

  /** Someone standing somewhere free near (x, z), facing `yaw` (give or take). */
  stand(x: number, z: number, yaw: number, spread = 0.4): void {
    for (let k = 0; k < 6; k++) {
      const px = x + (this.r() - 0.5) * 2 * spread;
      const pz = z + (this.r() - 0.5) * 2 * spread;
      if (!this.fits(px, pz, 0.6, 0.6, 0.05)) continue;
      if (this.people.some((p) => Math.hypot(p.x - px, p.z - pz) < 0.75)) continue;
      this.person(px, pz, yaw + (this.r() - 0.5) * 0.6);
      return;
    }
  }

  spot(kind: SpotKind, x: number, z: number, r: number, label: string, line: string | null): void {
    this.spots.push({ kind, x, z, r, label, line });
  }

  /** Plants in the corners (those that fit). */
  plants(): void {
    const m = 0.5;
    for (const [x, z] of [
      [m, m],
      [this.width - m, m],
      [m, this.depth - m],
      [this.width - m, this.depth - m],
    ] as const)
      this.add('plant', x, z, 0, 0.6, 0.6, this.between(1.1, 1.7));
  }
}

/** Room size (metres) by kind: within the Building's footprint, never cramped. */
function roomSize(
  kind: InteriorKind,
  footprint: { x: number; y: number },
): { width: number; depth: number; height: number } {
  // The big rooms are their own size.
  const own: Partial<Record<InteriorKind, Size>> = {
    circus: { width: 32, depth: 32, height: 14 },
    stadium: { width: 72, depth: 104, height: 24 },
    rink: { width: 34, depth: 48, height: 10 },
    mill: { width: 11, depth: 11, height: 4.2 },
    gallery: { width: 17, depth: 17, height: 3.4 },
  };
  if (own[kind]) return own[kind]!;
  const tall: Partial<Record<InteriorKind, number>> = {
    theatre: 7,
    cinema: 6.5,
    worship: 8,
    station: 6,
    garage: 6,
    works: 7,
    sport: 7,
    museum: 4.5,
    club: 4.2,
    arcade: 4,
    hall: 4.8,
    aquarium: 4.2,
  };
  const small = kind === 'home' ? 0.55 : 0.72;
  // Halls (a theatre, a station, a works) may be big; a classroom or an office floor is not.
  const big = tall[kind] !== undefined && tall[kind]! >= 5;
  const most = kind === 'home' ? 13 : big ? 30 : 20;
  const least = kind === 'home' ? 9 : 12;
  const across = Math.min(most, Math.max(least, footprint.x * 13 * small));
  const deep = Math.min(most + 2, Math.max(least, footprint.y * 13 * small));
  return { width: round(across), depth: round(deep), height: tall[kind] ?? 3.4 };
}

function round(v: number): number {
  return Math.round(v * 10) / 10;
}

const MOODS: Readonly<Record<InteriorKind, Mood>> = {
  club: 'party',
  arcade: 'party',
  theatre: 'audience',
  cinema: 'audience',
  worship: 'calm',
  shop: 'calm',
  office: 'calm',
  home: 'calm',
  clinic: 'calm',
  school: 'calm',
  library: 'calm',
  museum: 'calm',
  aquarium: 'calm',
  station: 'calm',
  garage: 'calm',
  works: 'calm',
  sport: 'exercise',
  hall: 'calm',
  circus: 'audience',
  stadium: 'sport',
  rink: 'exercise',
  mill: 'calm',
  gallery: 'calm',
};

/** The room inside a Building (`frame`), the same each time for the same `seed`. */
export function planInterior(frame: string, seed: number): InteriorPlan | null {
  const kind = interiorKind(frame);
  if (!kind) return null;
  const family = familyOf(frame);
  const size = roomSize(kind, footprintOf(frame));
  const p = new Planner(seed, size.width, size.depth);
  const style = LAYOUTS[kind](p, size, family);
  p.spot('exit', size.width / 2, 0.9, 1.5, 'E: go outside', null);
  return {
    kind,
    name: buildingName(frame),
    mood: family === 'concerthall' || family === 'conservatoire' ? 'music' : MOODS[kind],
    ...size,
    ...style,
    items: p.items,
    people: p.people,
    spots: p.spots,
    door: { x: size.width / 2, z: 0 },
  };
}

type Style = Pick<InteriorPlan, 'floor' | 'wall' | 'accent' | 'light'>;
type Size = { width: number; depth: number; height: number };

/** Rows of seats facing +z between `z0` and `z1`, an aisle down the middle. */
function rows(
  p: Planner,
  z0: number,
  z1: number,
  gapZ: number,
  type: 'chair' | 'pew',
  busy: number,
): void {
  const aisle = 1.6;
  const margin = 1.2;
  const half = (p.width - aisle) / 2 - margin;
  for (let z = z0; z <= z1; z += gapZ) {
    for (const side of [-1, 1]) {
      const mid = p.width / 2 + side * (aisle / 2 + half / 2);
      if (type === 'pew') {
        if (!p.add('pew', mid, z, 0, half, 0.6, 0.95)) continue;
        for (let k = 0; k < Math.floor(half / 0.7); k++)
          p.seat(mid - half / 2 + 0.35 + k * 0.7, z - 0.02, 0, SEAT.pew, busy);
      } else {
        const n = Math.floor(half / 0.62);
        for (let k = 0; k < n; k++) {
          const x = mid - half / 2 + 0.31 + k * 0.62;
          if (p.add('chair', x, z, 0, 0.55, 0.55, 0.9)) p.seat(x, z, 0, SEAT.chair, busy);
        }
      }
    }
  }
}

/** Shelves in rows across the room, aisles between: someone browsing in some. */
function aisles(p: Planner, z0: number, z1: number, people: number): void {
  // Running away from the door, so each aisle is seen down its length on the way in.
  const length = z1 - z0;
  const mid = (z0 + z1) / 2;
  const xs: number[] = [];
  for (let off = 1.2; off < p.width / 2 - 0.9; off += 2.4)
    xs.push(p.width / 2 - off, p.width / 2 + off);
  for (const x of xs) {
    if (!p.add('shelf', x, mid, Math.PI / 2, length, 0.7, 1.7)) continue;
    if (p.r() < people) p.stand(x + 1.2, p.between(z0 + 1, z1 - 1), -Math.PI / 2);
    if (p.r() < people * 0.6) p.stand(x - 1.2, p.between(z0 + 1, z1 - 1), Math.PI / 2);
  }
}

/** A table and chairs round it; some taken. */
function dining(p: Planner, x: number, z: number, busy: number, round = false): void {
  const t = p.add('table', x, z, 0, round ? 0.9 : 1.2, round ? 0.9 : 0.8, 0.76);
  if (!t) return;
  const places: [number, number, number][] = [
    [x, z - 0.75, 0],
    [x, z + 0.75, Math.PI],
    [x - (round ? 0.75 : 0.95), z, Math.PI / 2],
    [x + (round ? 0.75 : 0.95), z, -Math.PI / 2],
  ];
  for (const [cx, cz, yaw] of places)
    if (p.add('chair', cx, cz, yaw, 0.5, 0.5, 0.9)) p.seat(cx, cz, yaw, SEAT.chair, busy);
}

const LAYOUTS: Readonly<
  Record<InteriorKind, (p: Planner, s: Size, family: string) => Style & Venue>
> = {
  circus: (p) => ({
    ...planCircus(p),
    floor: 'wood',
    wall: 0xc8202f,
    accent: 0xf4c430,
    light: 'dim',
  }),
  stadium: (p) => ({
    ...planStadium(p),
    floor: 'stone',
    wall: 0x2b4f8e,
    accent: 0xd33b2c,
    light: 'cool',
  }),
  rink: (p) => ({
    ...planRink(p),
    floor: 'tile',
    wall: 0x9fb8cf,
    accent: 0x2d4f8e,
    light: 'cool',
  }),
  mill: (p) => ({
    ...planMill(p),
    floor: 'wood',
    wall: 0x8f4a35,
    accent: 0x5a3b22,
    light: 'warm',
  }),
  gallery: (p) => ({
    ...planGallery(p),
    floor: 'stone',
    wall: 0xe8edf2,
    accent: 0x2f6fb5,
    light: 'cool',
  }),
  club(p, s) {
    // The dance floor in the middle, the DJ at the back, the bar down one side, booths down the other.
    const fw = Math.min(8, s.width - 7);
    const fd = Math.min(8, s.depth - 6);
    const fx = s.width / 2;
    const fz = s.depth / 2 + 0.5;
    p.add('dancefloor', fx, fz, 0, fw, fd, 0.04, true);
    p.add('booth', fx, s.depth - 0.9, Math.PI, 2.6, 1, 1.15);
    p.add('speaker', fx - 2.2, s.depth - 0.6, Math.PI, 0.9, 0.8, 1.9);
    p.add('speaker', fx + 2.2, s.depth - 0.6, Math.PI, 0.9, 0.8, 1.9);
    p.person(fx, s.depth - 1.75, Math.PI);
    p.spot('dance', fx, fz, Math.min(fw, fd) / 2, 'E: dance', 'You dance to the beat!');
    p.spot('look', fx, s.depth - 2.2, 1.3, 'E: request a song', 'The DJ nods: “Coming up next!”');
    for (let gx = -fw / 2 + 0.9; gx < fw / 2 - 0.5; gx += 1.5)
      for (let gz = -fd / 2 + 0.9; gz < fd / 2 - 0.5; gz += 1.5)
        if (p.r() < 0.55)
          p.person(
            fx + gx + p.between(-0.3, 0.3),
            fz + gz + p.between(-0.3, 0.3),
            p.between(-3, 3),
          );
    const bar = p.add('bar', 1.35, s.depth / 2, Math.PI / 2, Math.min(9, s.depth - 5), 0.9, 1.1);
    if (bar) {
      p.spot('buy', 2.8, s.depth / 2, 1.3, 'E: order a drink', 'One lemonade with ice, coming up!');
      p.person(0.42, s.depth / 2 + 0.6, Math.PI / 2);
      for (let z = s.depth / 2 - 3.5; z <= s.depth / 2 + 3.5; z += 1)
        if (p.add('stool', 2.3, z, -Math.PI / 2, 0.4, 0.4, 0.62))
          p.seat(2.3, z, -Math.PI / 2, SEAT.stool, 0.35);
    }
    for (let z = 3.5; z < s.depth - 3; z += 3.2) {
      if (p.add('sofa', s.width - 0.55, z, -Math.PI / 2, 2, 0.8, 0.85)) {
        p.seat(s.width - 0.6, z - 0.5, -Math.PI / 2, SEAT.sofa, 0.5);
        p.seat(s.width - 0.6, z + 0.5, -Math.PI / 2, SEAT.sofa, 0.5);
        p.add('table', s.width - 1.6, z, 0, 0.7, 0.7, 0.45);
      }
    }
    return { floor: 'dark', wall: 0x1b1630, accent: 0xff2bd6, light: 'disco' };
  },

  arcade(p, s, family) {
    const bowling = family === 'bowlingalley';
    const casino = family === 'casino';
    if (bowling) {
      // Lanes up the room, the scorers' benches at their near ends.
      const lanes = Math.max(2, Math.floor((s.width - 2) / 2.2));
      for (let k = 0; k < lanes; k++) {
        const x = 1 + 1.1 + k * 2.2;
        p.add('court', x, s.depth / 2 + 2, 0, 1.6, s.depth - 6, 0.03, true);
        p.add('machine', x, s.depth - 0.6, Math.PI, 1.6, 0.8, 1.2);
      }
      p.spot('play', s.width / 2, 4.2, 2.2, 'E: bowl', 'Strike! All ten pins down.');
      for (let k = 0; k < lanes; k += 2) p.stand(1 + 1.1 + k * 2.2, 4, 0, 0.3);
      for (let x = 2; x < s.width - 1.5; x += 1.6)
        if (p.add('bench', x, 2.9, 0, 1.2, 0.45, 0.45)) p.seat(x, 2.9, 0, SEAT.chair, 0.3);
      return { floor: 'wood', wall: 0x253a6b, accent: 0xffb21a, light: 'warm' };
    }
    // Machines down both walls (players at some), tables in the middle.
    for (let z = 3; z < s.depth - 1; z += 1.2) {
      for (const [x, yaw] of [
        [0.45, Math.PI / 2],
        [s.width - 0.45, -Math.PI / 2],
      ] as const) {
        if (!p.add('machine', x, z, yaw, 0.9, 0.8, 1.8)) continue;
        if (p.r() < 0.4) p.person(x + Math.sin(yaw) * 0.95, z, yaw + Math.PI);
      }
    }
    p.spot(
      'play',
      1.6,
      s.depth / 2,
      s.depth / 2 - 2,
      'E: play',
      casino ? 'Three cherries! You win.' : 'New high score!',
    );
    p.spot(
      'play',
      s.width - 1.6,
      s.depth / 2,
      s.depth / 2 - 2,
      'E: play',
      casino ? 'Jackpot!' : 'Game over: one more go?',
    );
    for (let z = 4.5; z < s.depth - 2.5; z += 3.6) {
      for (let x = 4.5; x < s.width - 4; x += 4) {
        if (
          !p.add(
            casino ? 'table' : 'pooltable',
            x,
            z,
            0,
            casino ? 2 : 2.4,
            casino ? 1.1 : 1.3,
            0.82,
          )
        )
          continue;
        p.stand(x, z - 1.2, 0, 0.3);
        p.stand(x + 1.3, z + 0.9, Math.PI, 0.3);
        p.spot(
          'play',
          x,
          z,
          1.9,
          casino ? 'E: deal me in' : 'E: take a shot',
          casino ? 'Blackjack!' : 'Pot! The black goes down.',
        );
      }
    }
    p.add('counter', s.width - 2.6, 1, 0, 2.6, 0.7, 1.05);
    p.spot('buy', s.width - 2.6, 1.9, 1.2, 'E: buy tokens', 'Ten tokens, there you go!');
    p.person(s.width - 2.6, 0.45, 0);
    return casino
      ? { floor: 'carpet', wall: 0x4a1020, accent: 0xd6b25a, light: 'warm' }
      : { floor: 'carpet', wall: 0x1a1240, accent: 0x31e0ff, light: 'disco' };
  },

  theatre(p, s, family) {
    // A stage at the back, rows of seats facing it.
    const stageD = Math.min(5, s.depth * 0.25);
    const circus = family === 'circus';
    const court = family === 'courthouse' || family === 'townhall';
    if (circus)
      p.add(
        'court',
        s.width / 2,
        s.depth - stageD / 2 - 0.5,
        0,
        Math.min(s.width - 4, 9),
        stageD,
        0.03,
        true,
      );
    else
      p.add(
        'stage',
        s.width / 2,
        s.depth - stageD / 2,
        Math.PI,
        s.width,
        stageD,
        court ? 0.6 : 1,
        true,
      );
    if (court) {
      p.add('desk', s.width / 2, s.depth - stageD / 2, Math.PI, 3.4, 0.9, 1.7, true);
      p.person(s.width / 2, s.depth - 0.8, Math.PI, null, 0.6);
    } else {
      // Players on the stage.
      for (let k = 0; k < 3; k++)
        p.person(
          s.width / 2 + (k - 1) * 2.4 + p.between(-0.4, 0.4),
          s.depth - stageD / 2,
          Math.PI,
          null,
          circus ? 0 : 1,
        );
    }
    rows(p, 4, s.depth - stageD - 2, 1.1, 'chair', 0.7);
    p.spot(
      'look',
      s.width / 2,
      s.depth - stageD - 1.6,
      2,
      court ? 'E: listen' : 'E: watch the show',
      court ? '“Order! Order in court!”' : 'Bravo! What a performance.',
    );
    p.plants();
    return { floor: 'carpet', wall: court ? 0x5b4630 : 0x5a1a22, accent: 0xd6b25a, light: 'dim' };
  },

  cinema(p, s) {
    p.add(
      'screen',
      s.width / 2,
      s.depth - 0.25,
      Math.PI,
      s.width - 2,
      0.2,
      Math.min(5, s.depth * 0.3),
    );
    rows(p, 4, s.depth - 4, 1.1, 'chair', 0.6);
    p.spot(
      'look',
      s.width / 2,
      s.depth - 3,
      2,
      'E: watch the film',
      'The film is just starting: popcorn ready!',
    );
    p.add('counter', 2, 1.3, 0, 2.4, 0.7, 1.05);
    p.spot('buy', 2, 2.2, 1.2, 'E: buy popcorn', 'One large popcorn, salted!');
    return { floor: 'carpet', wall: 0x2b1d34, accent: 0xb02a3a, light: 'dim' };
  },

  worship(p, s, family) {
    const kneel = family === 'mosque' || family === 'mandir' || family === 'pagoda';
    p.add('altar', s.width / 2, s.depth - 1.1, Math.PI, 2.4, 1, 1.05);
    if (kneel) {
      // Prayer rugs in rows; people sit on the floor.
      for (let z = 4; z < s.depth - 3; z += 1.6)
        for (let x = 2; x < s.width - 1.6; x += 1.1) {
          p.add('rug', x, z, 0, 0.8, 1.3, 0.02, true);
          if (p.r() < 0.25) p.person(x, z, 0, 0.12);
        }
    } else rows(p, 4, s.depth - 3.5, 1.4, 'pew', 0.3);
    p.spot(
      'look',
      s.width / 2,
      s.depth - 2.4,
      1.6,
      'E: light a candle',
      'You light a candle and sit quietly a moment.',
    );
    p.plants();
    return { floor: 'stone', wall: 0xe7dcc6, accent: 0x7a3b8c, light: 'warm' };
  },

  shop(p, s, family) {
    const pharmacy = family === 'pharmacy';
    aisles(p, 4.6, s.depth - 2, 0.6);
    p.add('counter', s.width - 2.2, 1.8, Math.PI, 2.8, 0.75, 1.05);
    p.person(s.width - 2.2, 2.6, Math.PI);
    p.spot(
      'buy',
      s.width - 2.2,
      1,
      1.3,
      'E: pay',
      pharmacy
        ? 'Your prescription: twice a day with food.'
        : 'That’s £3.50. Thank you, come again!',
    );
    p.spot(
      'look',
      s.width / 2,
      3.3,
      1.4,
      'E: browse',
      pharmacy
        ? 'Plasters, sun cream and cough sweets.'
        : 'Bread, milk, apples… all on offer today.',
    );
    p.plants();
    return { floor: 'tile', wall: 0xf1efe8, accent: pharmacy ? 0x18a058 : 0xe0502b, light: 'cool' };
  },

  office(p, s, family) {
    // Reception, then desks in pairs facing each other, a meeting table at the back.
    const police = family.startsWith('police') || family.startsWith('fire');
    p.add('counter', s.width / 2 + 3, 3, Math.PI, 3, 0.8, 1.05);
    p.person(s.width / 2 + 3, 3.8, Math.PI);
    p.spot(
      'buy',
      s.width / 2 + 3,
      2.1,
      1.3,
      police ? 'E: report something' : 'E: sign in',
      police ? '“Thanks, we’ll look into it right away.”' : '“Welcome! Your visitor badge.”',
    );
    for (let z = 5.5; z < s.depth - 4; z += 3.2)
      for (let x = 2.2; x < s.width - 2; x += 2.6) {
        if (!p.add('desk', x, z, 0, 1.6, 0.8, 0.75)) continue;
        if (p.add('chair', x, z - 0.75, 0, 0.55, 0.55, 1)) p.seat(x, z - 0.75, 0, SEAT.chair, 0.6);
      }
    p.add('table', s.width / 2, s.depth - 2.2, 0, 3, 1.2, 0.75);
    for (const dx of [-1, 0, 1]) {
      if (p.add('chair', s.width / 2 + dx, s.depth - 3.1, 0, 0.5, 0.5, 0.95))
        p.seat(s.width / 2 + dx, s.depth - 3.1, 0, SEAT.chair, 0.4);
      if (p.add('chair', s.width / 2 + dx, s.depth - 1.3, Math.PI, 0.5, 0.5, 0.95))
        p.seat(s.width / 2 + dx, s.depth - 1.3, Math.PI, SEAT.chair, 0.4);
    }
    p.add('board', s.width / 2, s.depth - 0.05, Math.PI, 3, 0.05, 1.2);
    p.plants();
    return { floor: 'carpet', wall: 0xe9ecef, accent: police ? 0x1f3f8a : 0x2d7dd2, light: 'cool' };
  },

  home(p, s, family) {
    // A sitting room by the door, the kitchen and table beyond, a bed at the back.
    const grand = family === 'statelyhome';
    p.add('rug', 3, 4.5, 0, 3.2, 2.4, 0.02, true);
    if (p.add('sofa', 3, 5.6, Math.PI, 2.2, 0.85, 0.85)) {
      p.seat(2.5, 5.55, Math.PI, SEAT.sofa, 0.4);
      p.seat(3.5, 5.55, Math.PI, SEAT.sofa, 0.3);
    }
    p.add('table', 3, 4.3, 0, 1.1, 0.6, 0.42);
    p.add('screen', 3, 0.3, 0, 1.6, 0.12, 0.95);
    p.spot('look', 3, 3.2, 1.3, 'E: watch telly', 'The news, then the weather: sunny spells.');
    p.add(
      'counter',
      s.width - 0.5,
      s.depth / 2,
      -Math.PI / 2,
      Math.min(4.5, s.depth - 4),
      0.65,
      0.92,
    );
    p.spot(
      'buy',
      s.width - 1.4,
      s.depth / 2,
      1.2,
      'E: put the kettle on',
      'The kettle boils: a nice cup of tea.',
    );
    dining(p, s.width / 2 + 0.5, s.depth / 2 + 1, 0.3);
    p.add('bed', 2, s.depth - 1.2, Math.PI, 1.6, 2.1, 0.6);
    p.add('shelf', s.width - 1.6, s.depth - 0.25, Math.PI, 2.2, 0.4, 1.9);
    p.stand(s.width - 1.6, s.depth / 2 - 1, -Math.PI / 2, 0.3);
    p.plants();
    return grand
      ? { floor: 'wood', wall: 0x6d7f5a, accent: 0xd6b25a, light: 'warm' }
      : { floor: 'wood', wall: 0xeee3cf, accent: 0x5f8f7a, light: 'warm' };
  },

  clinic(p, s, family) {
    p.add('counter', s.width / 2 + 3, 3, Math.PI, 3, 0.8, 1.05);
    p.person(s.width / 2 + 3, 3.8, Math.PI);
    p.spot(
      'buy',
      s.width / 2 + 3,
      2.1,
      1.3,
      'E: check in',
      family === 'dentist'
        ? '“Take a seat: the dentist won’t be long.”'
        : '“Take a seat: the doctor will see you soon.”',
    );
    // Waiting chairs along the left wall, beds behind curtains at the back.
    for (let z = 3; z < s.depth / 2; z += 0.65)
      if (p.add('chair', 0.45, z, Math.PI / 2, 0.55, 0.55, 0.9))
        p.seat(0.45, z, Math.PI / 2, SEAT.chair, 0.35);
    // Rows of waiting chairs back to back in the middle, a magazine table at their end.
    for (let z = 4.2; z < s.depth / 2 + 1; z += 1.5)
      for (let x = s.width / 2 - 2.4; x <= s.width / 2 + 0.6; x += 0.6) {
        if (p.add('chair', x, z, Math.PI, 0.5, 0.5, 0.9)) p.seat(x, z, Math.PI, SEAT.chair, 0.4);
      }
    p.add('table', s.width / 2 + 1.6, 4.9, 0, 0.9, 0.9, 0.45);
    for (let x = 1.6; x < s.width - 1.2; x += 2.6) {
      if (!p.add('bed', x, s.depth - 1.25, Math.PI, 1, 2.1, 0.65)) continue;
      p.add('cabinet', x + 1.05, s.depth - 0.4, Math.PI, 0.45, 0.45, 1);
      if (p.r() < 0.35) p.person(x, s.depth - 1.1, Math.PI, 0.62);
      if (p.r() < 0.5) p.stand(x + 0.9, s.depth - 2.7, Math.PI, 0.2);
    }
    p.spot(
      'look',
      s.width / 2,
      s.depth - 3.2,
      1.6,
      'E: visit a patient',
      '“Thanks for coming! I’m feeling much better.”',
    );
    p.plants();
    return { floor: 'tile', wall: 0xeef4f2, accent: 0x2aa198, light: 'cool' };
  },

  school(p, s, family) {
    const little = family === 'nursery';
    p.add('board', s.width / 2, s.depth - 0.05, Math.PI, 4, 0.05, 1.3);
    p.add('desk', s.width / 2 + 2.5, s.depth - 1.8, Math.PI, 1.6, 0.8, 0.75);
    p.person(s.width / 2 + 2.5, s.depth - 1.2, Math.PI);
    p.spot(
      'look',
      s.width / 2,
      s.depth - 2.2,
      1.6,
      'E: read the board',
      little ? 'A, B, C… 1, 2, 3!' : 'Today: the water cycle. Homework due Friday.',
    );
    if (little) {
      for (let z = 4; z < s.depth - 4; z += 2.6) dining(p, p.between(3, s.width - 3), z, 0.4, true);
    } else
      // A class: five rows of five desks facing the board, the back of the room left for a reading corner.
      for (let z = Math.max(4, s.depth - 4 - 5 * 1.7); z < s.depth - 3.5; z += 1.7)
        for (let x = s.width / 2 - 3.8; x <= s.width / 2 + 3.8; x += 1.9) {
          if (!p.add('desk', x, z, 0, 1.2, 0.6, 0.72)) continue;
          if (p.add('chair', x, z - 0.55, 0, 0.45, 0.45, 0.85))
            p.seat(x, z - 0.55, 0, SEAT.chair, 0.55);
        }
    p.add('shelf', 0.25, s.depth / 2, Math.PI / 2, 3, 0.4, 1.4);
    p.add('rug', 2.6, 4.8, 0, 2.6, 2.6, 0.02, true);
    if (p.add('sofa', 2.6, 3.9, 0, 2, 0.8, 0.85)) p.seat(2.6, 3.95, 0, SEAT.sofa, 0.5);
    p.add('board', s.width - 0.05, s.depth / 2, -Math.PI / 2, 3, 0.05, 1.1);
    p.plants();
    return { floor: 'wood', wall: 0xf3ead2, accent: 0x3a7bd5, light: 'cool' };
  },

  library(p, s) {
    p.add('counter', s.width / 2 + 3, 3, Math.PI, 3, 0.8, 1.05);
    p.person(s.width / 2 + 3, 3.8, Math.PI);
    p.spot(
      'buy',
      s.width / 2 + 3,
      2.1,
      1.3,
      'E: borrow a book',
      '“Due back in three weeks. Enjoy it!”',
    );
    for (let x = 1.2; x < s.width / 2 - 1; x += 1.9)
      for (const z of [s.depth - 3.2, s.depth - 6.4]) p.add('shelf', x, z, 0, 0.5, 2.6, 2.1);
    for (let z = s.depth - 0.25; z > s.depth - 1; z -= 1)
      p.add('shelf', s.width / 2, z, Math.PI, s.width - 2, 0.4, 2.3);
    dining(p, s.width / 2 + 3, s.depth / 2, 0.45);
    dining(p, s.width / 2 + 3, s.depth / 2 + 3, 0.45);
    p.spot(
      'look',
      2,
      s.depth - 4.8,
      1.8,
      'E: browse the shelves',
      'A mystery, a cookbook and a book about trains.',
    );
    p.stand(2, s.depth - 4.8, Math.PI / 2, 0.4);
    p.plants();
    return { floor: 'carpet', wall: 0xe9dfc9, accent: 0x6b3e26, light: 'warm' };
  },

  museum(p, s, family) {
    const nature = family === 'butterflyhouse' || family === 'biodome' || family === 'palmhouse';
    // Exhibits on plinths and in cases down the middle, pictures on the walls, benches between.
    for (let z = 4.5; z < s.depth - 2; z += 3.4)
      for (let x = 3; x < s.width - 2.5; x += 4) {
        const type = nature ? 'plant' : p.r() < 0.5 ? 'plinth' : 'case';
        if (!p.add(type, x, z, 0, nature ? 1.2 : 1, nature ? 1.2 : 1, nature ? 2.2 : 1.1)) continue;
        p.spot(
          'look',
          x,
          z,
          1.6,
          nature ? 'E: look closer' : 'E: look at the exhibit',
          nature
            ? 'A butterfly lands on a leaf beside you.'
            : EXHIBITS[Math.floor(p.r() * EXHIBITS.length)]!,
        );
        if (p.r() < 0.5) p.stand(x + 0.2, z - 1.3, 0, 0.3);
      }
    for (let x = 2; x < s.width - 1.5; x += 3) {
      p.add('frame', x, s.depth - 0.04, Math.PI, 1.6, 0.04, 1.1);
    }
    for (let z = 4; z < s.depth - 2; z += 4) {
      p.add('frame', 0.04, z, Math.PI / 2, 1.8, 0.04, 1.2);
      p.add('frame', s.width - 0.04, z, -Math.PI / 2, 1.8, 0.04, 1.2);
    }
    if (p.add('bench', s.width / 2, s.depth / 2, 0, 1.8, 0.5, 0.45))
      p.seat(s.width / 2, s.depth / 2, 0, SEAT.chair, 0.3);
    p.add('counter', 2.2, 1.3, 0, 2.4, 0.7, 1.05);
    p.spot(
      'buy',
      2.2,
      2.2,
      1.2,
      'E: buy a guidebook',
      '“Here’s your guide: don’t miss the top floor!”',
    );
    return nature
      ? { floor: 'stone', wall: 0xd8e8d0, accent: 0x3c8d40, light: 'warm' }
      : { floor: 'wood', wall: 0xf2efe9, accent: 0x7d1f2d, light: 'warm' };
  },

  aquarium(p, s) {
    for (let z = 3.2; z < s.depth - 1; z += 3.3) {
      p.add('tank', 0.5, z, Math.PI / 2, 3, 0.9, 2.4);
      p.add('tank', s.width - 0.5, z, -Math.PI / 2, 3, 0.9, 2.4);
      p.stand(1.8, z, -Math.PI / 2, 0.4);
    }
    p.add('tank', s.width / 2, s.depth - 0.5, Math.PI, Math.min(10, s.width - 3), 0.9, 3);
    p.spot(
      'look',
      s.width / 2,
      s.depth - 2,
      2,
      'E: look at the fish',
      'A shark glides past the glass!',
    );
    p.spot(
      'look',
      1.7,
      s.depth / 2,
      2.5,
      'E: look at the fish',
      'Clownfish dart in and out of the anemones.',
    );
    p.spot(
      'look',
      s.width - 1.7,
      s.depth / 2,
      2.5,
      'E: look at the fish',
      'A turtle paddles slowly by.',
    );
    for (let z = 5; z < s.depth - 3; z += 4)
      if (p.add('bench', s.width / 2, z, Math.PI, 1.8, 0.5, 0.45))
        p.seat(s.width / 2, z, Math.PI, SEAT.chair, 0.3);
    return { floor: 'tile', wall: 0x0f2a44, accent: 0x29b6f6, light: 'dim' };
  },

  station(p, s, family) {
    const airport = family === 'airport';
    p.add('screen', s.width / 2, s.depth - 0.15, Math.PI, 4, 0.15, 1.4);
    p.add('counter', 2.4, s.depth / 2, Math.PI / 2, 4, 0.8, 1.05);
    p.person(1.6, s.depth / 2, Math.PI / 2);
    p.spot(
      'buy',
      3.4,
      s.depth / 2,
      1.4,
      airport ? 'E: check in' : 'E: buy a ticket',
      airport ? '“Gate 4, boarding at ten past.”' : '“A day return, platform two.”',
    );
    p.spot(
      'look',
      s.width / 2,
      s.depth - 2,
      2,
      'E: check the departures',
      airport ? 'Flight CB101: on time.' : 'The 10:15: on time, platform 2.',
    );
    for (let z = 4.5; z < s.depth - 3; z += 2.4)
      for (let x = s.width / 2; x < s.width - 2; x += 3.4) {
        if (!p.add('bench', x, z, 0, 2.4, 0.5, 0.45)) continue;
        p.seat(x - 0.6, z, 0, SEAT.chair, 0.4);
        p.seat(x + 0.6, z, 0, SEAT.chair, 0.4);
      }
    for (let k = 0; k < 4; k++)
      p.stand(p.between(5, s.width - 3), p.between(3, s.depth - 3), p.between(-3, 3), 0.5);
    p.plants();
    return { floor: 'tile', wall: 0xdfe4e8, accent: airport ? 0x0d6efd : 0xd4351c, light: 'cool' };
  },

  garage(p, s, family) {
    const fire = family.startsWith('fire');
    // An open bay floor; lockers and a workbench along the walls; a crew room corner.
    p.add('court', s.width / 2, s.depth / 2 + 1, 0, s.width - 6, s.depth - 6, 0.03, true);
    for (let x = 1; x < s.width / 2 - 1; x += 0.6)
      p.add('locker', x, s.depth - 0.3, Math.PI, 0.55, 0.5, 1.9);
    p.spot(
      'look',
      s.width / 4,
      s.depth - 1.4,
      1.6,
      fire ? 'E: kit up' : 'E: check the kit',
      fire ? 'Helmet, boots, jacket: ready to go!' : 'Everything’s stocked and ready.',
    );
    p.add('workbench', s.width - 0.5, s.depth / 2, -Math.PI / 2, 3, 0.8, 0.95);
    p.stand(s.width - 1.5, s.depth / 2, -Math.PI / 2, 0.3);
    dining(p, s.width - 3, 3.6, 0.5);
    for (let k = 0; k < 3; k++)
      p.add('crate', p.between(1, 3), p.between(3, s.depth / 2), 0, 0.8, 0.8, 0.7);
    p.spot(
      'buy',
      s.width - 3,
      3.6,
      1.6,
      'E: have a cuppa with the crew',
      '“Kettle’s on, help yourself!”',
    );
    return { floor: 'concrete', wall: 0xd9d6cf, accent: fire ? 0xc62828 : 0x1f3f8a, light: 'cool' };
  },

  works(p, s) {
    // Big machines in a row, a control desk with screens, crates and a walkway.
    for (let x = 3; x < s.width - 2; x += 5) {
      if (!p.add('machine', x, s.depth - 3.2, Math.PI, 3.2, 3, 3.4)) continue;
      p.add('tank', x, s.depth / 2 - 0.5, 0, 1.6, 1.6, 3);
    }
    p.add('desk', s.width / 2, 3.6, Math.PI, 3, 0.9, 0.9);
    p.add('screen', s.width / 2, 3.25, Math.PI, 2.6, 0.1, 0.7);
    if (p.add('chair', s.width / 2, 4.4, Math.PI, 0.55, 0.55, 1))
      p.seat(s.width / 2, 4.4, Math.PI, SEAT.chair, 0.7);
    p.spot(
      'look',
      s.width / 2,
      2.4,
      1.6,
      'E: check the dials',
      'All readings normal. Running smoothly.',
    );
    for (let k = 0; k < 4; k++)
      p.add('crate', p.between(1, 3), p.between(3, s.depth - 2), 0, 1, 1, 0.9);
    p.stand(s.width / 2 + 2, s.depth - 5.2, Math.PI, 0.5);
    p.stand(4, s.depth / 2, 0, 0.5);
    return { floor: 'concrete', wall: 0xb9c0c4, accent: 0xf2b705, light: 'cool' };
  },

  sport(p, s, family) {
    const ice = family === 'icerink';
    p.add('court', s.width / 2, s.depth / 2 + 1, 0, s.width - 4, s.depth - 6, 0.03, true);
    p.spot(
      'exercise',
      s.width / 2,
      s.depth / 2 + 1,
      Math.min(s.width, s.depth) / 2 - 2.5,
      ice ? 'E: skate' : 'E: work out',
      ice ? 'Whee! Round the rink you go.' : 'Feel the burn!',
    );
    for (let k = 0; k < 6; k++)
      p.stand(p.between(3, s.width - 3), p.between(5, s.depth - 3), p.between(-3, 3), 0.5);
    if (!ice)
      for (let x = 1; x < s.width / 2; x += 1.4) {
        if (p.add('treadmill', x, 2.2 + 0.9, 0, 0.8, 1.8, 1.3)) {
          if (p.r() < 0.5) p.person(x, 3.2, 0, null, 0.14);
          else p.spot('exercise', x, 4.4, 0.9, 'E: run on the treadmill', 'Five kilometres done!');
        }
      }
    for (let x = s.width / 2 + 2; x < s.width - 1.5; x += 2.2)
      if (p.add('bench', x, 3, Math.PI, 1.8, 0.45, 0.45)) p.seat(x, 3, Math.PI, SEAT.chair, 0.4);
    return ice
      ? { floor: 'tile', wall: 0xd6e7f2, accent: 0x1565c0, light: 'cool' }
      : { floor: 'wood', wall: 0xe5e1da, accent: 0x2e7d32, light: 'cool' };
  },

  hall(p, s, family) {
    const prison = family === 'prison';
    p.add('rug', s.width / 2, s.depth / 2, 0, 2.4, s.depth - 5, 0.02, true);
    p.add('counter', s.width / 2 + 3, 3, Math.PI, 3, 0.8, 1.05);
    p.person(s.width / 2 + 3, 3.8, Math.PI);
    p.spot(
      'buy',
      s.width / 2 + 3,
      2.1,
      1.3,
      prison ? 'E: sign the visitors’ book' : 'E: buy a ticket',
      prison ? '“Visiting time is two till four.”' : '“Enjoy the tour!”',
    );
    for (let z = 4; z < s.depth - 2; z += 4) {
      p.add('frame', 0.04, z, Math.PI / 2, 1.6, 0.04, 1.5);
      p.add('frame', s.width - 0.04, z, -Math.PI / 2, 1.6, 0.04, 1.5);
      if (!prison)
        p.spot('look', 1.3, z, 1.2, 'E: look at the portrait', 'A stern-looking lord in armour.');
    }
    if (prison)
      for (let x = 1.2; x < s.width - 1; x += 2.6)
        p.add('locker', x, s.depth - 0.6, Math.PI, 2.2, 1.2, 2.6);
    else {
      // A long banquet table down the hall, suits of armour along it, a throne at the end.
      const length = Math.min(8, s.depth - 9);
      const mid = s.depth / 2 + 1.5;
      const x = s.width / 2 + 3.2;
      if (p.add('table', x, mid, Math.PI / 2, length, 1.1, 0.76)) {
        for (let z = mid - length / 2 + 0.5; z < mid + length / 2 - 0.3; z += 0.8)
          for (const side of [-1, 1])
            if (p.add('chair', x + side * 0.85, z, (-side * Math.PI) / 2, 0.5, 0.5, 1.1))
              p.seat(x + side * 0.85, z, (-side * Math.PI) / 2, SEAT.chair, 0.3);
        p.spot(
          'buy',
          x - 1.4,
          mid,
          1.4,
          'E: join the feast',
          'Roast chicken and pudding: delicious!',
        );
      }
      for (let z = 5; z < s.depth - 3; z += 3) {
        p.add('plinth', 1.2, z, Math.PI / 2, 0.8, 0.8, 1.9);
        p.add('plinth', s.width - 1.2, z, -Math.PI / 2, 0.8, 0.8, 1.9);
      }
      p.add('altar', s.width / 2, s.depth - 0.9, Math.PI, 1.4, 0.8, 0.5);
      if (p.add('chair', s.width / 2, s.depth - 1.8, Math.PI, 0.8, 0.8, 1.8))
        p.seat(s.width / 2, s.depth - 1.8, Math.PI, SEAT.chair, 0);
    }
    for (let k = 0; k < 3; k++)
      p.stand(p.between(3, s.width - 3), p.between(4, s.depth - 4), p.between(-3, 3), 0.5);
    p.plants();
    return prison
      ? { floor: 'concrete', wall: 0xc9c5bb, accent: 0x5d6d7e, light: 'cool' }
      : { floor: 'stone', wall: 0xcbbfa6, accent: 0x8b1e2d, light: 'warm' };
  },
};

const EXHIBITS = [
  'A dinosaur’s thigh bone, 70 million years old.',
  'A Roman coin found under the high street.',
  'The city’s first steam engine, in miniature.',
  'A meteorite: touch it, it’s from space!',
  'A painting of the harbour, two hundred years ago.',
  'A knight’s helmet, dented in battle.',
];

/** The spot the Explorer at (x, z) could use, nearest first; seats only within their reach. */
export function spotAt(
  plan: InteriorPlan,
  x: number,
  z: number,
  taken?: (s: Spot) => boolean,
): Spot | null {
  let best: Spot | null = null;
  let bestD = Infinity;
  for (const s of plan.spots) {
    const d = Math.hypot(s.x - x, s.z - z);
    if (d > s.r || (taken && taken(s))) continue;
    // The nearest, but a wide spot (the dance floor, a row of machines) after any small one in reach.
    const rank = d + (s.r >= 2 ? 3 : 0);
    if (rank < bestD) {
      bestD = rank;
      best = s;
    }
  }
  return best;
}

/** Whether a walker of radius `r` at (x, z) hits the room's walls or solid furniture. */
export function interiorHits(plan: InteriorPlan, x: number, z: number, r: number): boolean {
  if (x < r || x > plan.width - r || z > plan.depth - r) return true;
  // The door's gap in the near wall lets nobody out: the Explorer leaves with E.
  if (z < r) return true;
  // Round walls (a tent, a mill, a gallery); the doorway is where the circle meets the near wall.
  if (plan.round !== undefined) {
    const d = Math.hypot(x - plan.width / 2, z - plan.depth / 2);
    if (d > plan.round - r && !(z < 2 && Math.abs(x - plan.door.x) < DOOR.width / 2)) return true;
  }
  const show = plan.show;
  // The ring's kerb: nobody but the artistes in the ring.
  if (show?.kind === 'circus') {
    const d = Math.hypot(x - show.ring.x, z - show.ring.z);
    if (d < show.ring.r + 0.35 + r) return true;
  }
  if (show?.kind === 'skating' && hitsBoards(show.ice, x, z, r)) return true;
  for (const it of plan.items) {
    if (!it.solid) continue;
    const e = itemExtent(it);
    const dx = Math.max(0, Math.abs(x - it.x) - e.x / 2);
    const dz = Math.max(0, Math.abs(z - it.z) - e.z / 2);
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}
