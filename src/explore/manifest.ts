/**
 * The GLB manifest (`public/explore/manifest.json`), written by the art repo's GLB export
 * (ADR-0014). It maps every map frame name to the GLB that models it, and describes the Explorer's
 * Figures and Outfits. Parsed defensively: a bad entry is skipped rather than breaking Explore.
 */

/** A model's axis-aligned bounds in metres: `[[minX, minY, minZ], [maxX, maxY, maxZ]]`. */
export type Bounds = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
];

export interface TrainCar {
  /** Node name in the GLB (`car_0`, `car_1`, ...). */
  readonly node: string;
  /** Length in metres, and where its bogies are (metres from its centre along +x). */
  readonly length: number;
  readonly bogies: readonly [number, number];
}

export interface ModelEntry {
  /** GLB path relative to the manifest. */
  readonly file: string;
  /** Simplified stand-in for distant views, when there is one. */
  readonly lod?: string;
  /** Quarter turns about +y (Three.js `rotation.y = yaw * PI / 2`) when the file is shared. */
  readonly yaw: number;
  readonly bounds: Bounds;
  readonly bytes: number;
  readonly triangles: number;
  /** Vehicles: the point they are modelled around (the tile centre). */
  readonly anchor?: readonly [number, number, number];
  /** Vehicles: node names of the wheels, front pair first. */
  readonly wheels?: readonly string[];
  /** Vehicles: the wheels that steer (the front ones). */
  readonly steering?: readonly string[];
  /** Trains: their cars, front first. */
  readonly cars?: readonly TrainCar[];
  /** Buildings: the vehicles standing at them, which Explore parks for the player to drive. */
  readonly props?: readonly BuildingProp[];
  /** Buildings: people and riders who move round them, which Explore animates. */
  readonly actors?: readonly BuildingActor[];
  /** Buildings: rides the Explorer can go on (`rides.ts`), with their moving parts. */
  readonly rides?: readonly RideSpec[];
}

/** A seat on a ride: where the rider sits (Building model metres) and which way they face. */
export interface RideSeat {
  readonly at: Vec3;
  /** Radians, 0 facing +z (as a vehicle's yaw). */
  readonly yaw: number;
}

/**
 * A ride at a Building (all points in its model space, metres). Its moving parts are separate
 * models (`parts`, by role, to frame names in this manifest), modelled in the Building's own
 * coordinates where they stand at rest; the game moves them about the points given here.
 */
export type RideSpec =
  | {
      /** An observation wheel: the rim turns about `hub` (its axle along z), carrying `cabs`
       * capsules round; `cab0`, `cab1`... are one capsule of each colour, hanging at `pivot`. */
      readonly kind: 'wheel';
      readonly parts: Readonly<Record<string, string>>;
      readonly hub: Vec3;
      readonly radius: number;
      readonly cabs: number;
      readonly pivot: Vec3;
      /** The capsule's floor, metres below its pivot. */
      readonly hang: number;
      /** Seconds a turn. */
      readonly period: number;
      readonly board: Vec3;
    }
  | {
      /** A carousel: the whole roundabout turns about the upright through `centre`. */
      readonly kind: 'carousel';
      readonly parts: Readonly<Record<string, string>>;
      readonly centre: Vec3;
      readonly period: number;
      readonly seats: readonly RideSeat[];
      readonly board: Vec3;
    }
  | {
      /** A drop tower: the gondola (modelled at `rest`) rises from `low` to `high` and drops. */
      readonly kind: 'drop';
      readonly parts: Readonly<Record<string, string>>;
      readonly rest: Vec3;
      readonly low: Vec3;
      readonly high: Vec3;
      readonly seats: readonly RideSeat[];
      readonly board: Vec3;
    }
  | {
      /** A roller coaster: a train of `cars` runs round the closed `path` (the rails' centre, with
       * the track's `up` at each point); the cars are modelled facing +x with their rail point at
       * `car` (and the front car at `nose`). The train waits in `station` and is hauled up `lift`
       * (index ranges of `path`). */
      readonly kind: 'coaster';
      readonly parts: Readonly<Record<string, string>>;
      readonly path: readonly Vec3[];
      readonly up: readonly Vec3[];
      readonly car: Vec3;
      readonly nose: Vec3;
      readonly cars: number;
      readonly spacing: number;
      readonly station: readonly [number, number];
      readonly lift: readonly [number, number];
      readonly board: Vec3;
      /**
       * A miniature railway's train runs round at this steady speed (m/s) for one lap, rather
       * than rolling round a coaster's drops.
       */
      readonly pace?: number;
    }
  | {
      /** A helter-skelter: climb the tower from `tower` to `top`, then slide down `path`. */
      readonly kind: 'slide';
      readonly parts: Readonly<Record<string, string>>;
      readonly path: readonly Vec3[];
      readonly tower: Vec3;
      readonly top: Vec3;
      readonly board: Vec3;
      /**
       * What slides down it: a helter-skelter's rider on a mat (the default), a zip wire's rider
       * hanging in a harness from the wire, or a water slide's rider down its flume.
       */
      readonly style?: SlideStyle;
    };

export type SlideStyle = 'helter' | 'zip' | 'flume';

/**
 * People or riders moving round a Building: `n` of them along a path (Building model space,
 * metres, each point at its ground height), round a loop or back and forth, at about `speed` m/s.
 * Riders ride the fleet vehicle `model`.
 */
export type BuildingActor =
  | {
      readonly kind: 'walk' | 'jog';
      readonly path: readonly Vec3[];
      readonly loop: boolean;
      readonly n: number;
      readonly speed: number;
    }
  | {
      readonly kind: 'ride';
      readonly model: string;
      readonly path: readonly Vec3[];
      readonly loop: boolean;
      readonly n: number;
      readonly speed: number;
    };

/**
 * A vehicle standing at a Building (a patrol car in its bay, a fire engine on the apron, a bike at
 * a rack): a fleet model id, where it stands in the Building's model space (metres, the wheels'
 * ground at `at[1]`) and its yaw (radians, 0 facing +z, like a parked vehicle).
 */
export interface BuildingProp {
  readonly model: string;
  readonly at: Vec3;
  readonly yaw: number;
}

/** The garments: a top, bottoms and shoes are always worn; headwear may be none. */
export type GarmentSlot = 'top' | 'bottom' | 'shoes' | 'headwear';
export const OUTFIT_SLOTS: readonly GarmentSlot[] = ['top', 'bottom', 'shoes', 'headwear'];
/** Accessories, each optional: neckwear, a bag, something on the wrist, gloves. */
export type AccessorySlot = 'neckwear' | 'bag' | 'wrist' | 'gloves';
export const ACCESSORY_SLOTS: readonly AccessorySlot[] = ['neckwear', 'bag', 'wrist', 'gloves'];
/** Every slot the Explorer wears something in. */
export type OutfitSlot = GarmentSlot | AccessorySlot;
export const ALL_SLOTS: readonly OutfitSlot[] = [...OUTFIT_SLOTS, ...ACCESSORY_SLOTS];
/** Slots that can be left empty (every one but the top, bottoms and shoes). */
export const OPTIONAL_SLOTS: ReadonlySet<OutfitSlot> = new Set(['headwear', ...ACCESSORY_SLOTS]);

export type Vec3 = readonly [number, number, number];

/** How a held item is held: a fist round a handle, or a hand cupped round something wider. */
export type GripKind = 'grip' | 'hold';
/** How a held item is carried: hanging at the side, or with the forearm raised. */
export type CarryKind = 'down' | 'forward';

export interface BuildEntry {
  /** Joint pivots in metres, Explorer facing +z with feet on y = 0. */
  readonly joints: Readonly<Record<string, Vec3>>;
  /** Hip to ankle, for the walk cycle's stride. */
  readonly legLength: number;
  /** The right hand's grip centres at rest, which held items hang about. */
  readonly grips: Readonly<Partial<Record<GripKind, Vec3>>>;
}

/** The face's features, each a choice of node in every Figure's GLB (`face-<feature>-<id>`). */
export type FaceFeature =
  'eyes' | 'brows' | 'nose' | 'mouth' | 'beard' | 'glasses' | 'details' | 'earrings';
export const FACE_FEATURES: readonly FaceFeature[] = [
  'eyes',
  'brows',
  'nose',
  'mouth',
  'beard',
  'glasses',
  'details',
  'earrings',
];
/** Features that can be left off (the art may say otherwise in `optionalFace`). */
export const OPTIONAL_FEATURES: ReadonlySet<FaceFeature> = new Set([
  'beard',
  'glasses',
  'details',
  'earrings',
]);
export type FaceChoice = Readonly<Record<FaceFeature, string | null>>;

export interface FigureEntry {
  readonly id: string;
  readonly name: string;
  readonly build: string;
  readonly file: string;
  /** The Figure's own colours (`#rrggbb`), which its GLB is coloured with. */
  readonly skinTone: string;
  readonly hairColour: string;
  readonly eyeColour: string;
  /** The Figure's own face. */
  readonly face: FaceChoice;
  /** The Figure's own hair style (an id in `hair`), when the art lists hair styles. */
  readonly hairStyle: string | null;
}

/** A hair style, built on every Figure: a GLB per Figure with `hair` and `hair_hat` nodes. */
export interface HairEntry {
  readonly id: string;
  readonly name: string;
  /** GLB per Figure id. */
  readonly files: Readonly<Record<string, string>>;
}

export interface HeldEntry {
  readonly id: string;
  readonly name: string;
  readonly file: string;
  readonly carry: CarryKind;
  readonly grip: GripKind;
}

/** A carry pose: shoulder and elbow in degrees, positive swinging the arm forwards. */
export interface CarryPose {
  readonly shoulder: number;
  readonly elbow: number;
}

export interface StyleEntry {
  readonly id: string;
  readonly name: string;
  /** GLB per build id. */
  readonly files: Readonly<Record<string, string>>;
  /** Material names tinted with the chosen colours, main first (none: fixed colours). */
  readonly tints: readonly string[];
  /** Slots and face features not shown while this is worn (a dress covers the bottom). */
  readonly covers: readonly string[];
  /** Headwear: show the hair cropped to sit under it (`hat`), as it is (`full`: headbands), or none. */
  readonly hair: 'hat' | 'none' | 'full';
  /** Body nodes it hides completely, per build (they need not be drawn). */
  readonly hides: Readonly<Record<string, readonly string[]>>;
}

export interface ExplorerManifest {
  readonly builds: Readonly<Record<string, BuildEntry>>;
  readonly figures: readonly FigureEntry[];
  /** Hair styles any Figure can wear (empty for older art, where each Figure has its own). */
  readonly hair: readonly HairEntry[];
  readonly slots: Readonly<Record<OutfitSlot, readonly StyleEntry[]>>;
  /** Outfit colours, as `#rrggbb`. */
  readonly palette: readonly string[];
  /** Suggested skin, hair and eye colours (any colour can be chosen). */
  readonly skinTones: readonly string[];
  readonly hairColours: readonly string[];
  readonly eyeColours: readonly string[];
  /** The choices for each face feature. */
  readonly face: Readonly<Record<FaceFeature, readonly { id: string; name: string }[]>>;
  /** Face features that can be left off. */
  readonly optionalFace: ReadonlySet<FaceFeature>;
  /** The items the Explorer can hold, and the carry poses. */
  readonly held: readonly HeldEntry[];
  readonly carry: Readonly<Record<CarryKind, CarryPose>>;
}

export interface Manifest {
  readonly version: number;
  readonly metresPerTile: number;
  readonly stepMetres: number;
  readonly deckMetres: number;
  readonly models: ReadonlyMap<string, ModelEntry>;
  readonly explorer: ExplorerManifest;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isString = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

function vec3(v: unknown): Vec3 | null {
  return Array.isArray(v) && v.length === 3 && v.every(isNumber) ? [v[0], v[1], v[2]] : null;
}

function bounds(v: unknown): Bounds | null {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const lo = vec3(v[0]);
  const hi = vec3(v[1]);
  return lo && hi ? [lo, hi] : null;
}

function cars(v: unknown): TrainCar[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: TrainCar[] = [];
  for (const c of v) {
    if (!isObject(c) || !isString(c['node']) || !isNumber(c['length'])) continue;
    const b = c['bogies'];
    const bogies: [number, number] =
      Array.isArray(b) && b.length === 2 && b.every(isNumber)
        ? [b[0], b[1]]
        : [c['length'] * 0.35, -c['length'] * 0.35];
    out.push({ node: c['node'], length: c['length'], bogies });
  }
  return out.length > 0 ? out : undefined;
}

function model(v: unknown): ModelEntry | null {
  if (!isObject(v) || !isString(v['file'])) return null;
  const b = bounds(v['bounds']);
  if (!b) return null;
  const anchor = vec3(v['anchor']);
  // Wheels are listed by name, or as `{ node, steers }`.
  const wheelList = Array.isArray(v['wheels']) ? v['wheels'] : [];
  const wheels: string[] = [];
  const steering: string[] = [];
  // Listed as objects, the wheels that steer are exactly those marked (a tank's steer none).
  const marked = wheelList.some((w) => isObject(w));
  for (const w of wheelList) {
    const name = isString(w) ? w : isObject(w) && isString(w['node']) ? w['node'] : null;
    if (!name) continue;
    wheels.push(name);
    if (isObject(w) && w['steers'] === true) steering.push(name);
  }
  const trainCars = cars(v['cars']);
  const props = buildingProps(v['props']);
  const actors = buildingActors(v['actors']);
  const rideList = rides(v['rides']);
  return {
    file: v['file'],
    ...(isString(v['lod']) && { lod: v['lod'] }),
    yaw: isNumber(v['yaw']) ? ((Math.round(v['yaw']) % 4) + 4) % 4 : 0,
    bounds: b,
    bytes: isNumber(v['bytes']) ? v['bytes'] : 0,
    triangles: isNumber(v['triangles']) ? v['triangles'] : 0,
    ...(anchor && { anchor }),
    ...(wheels.length > 0 && { wheels }),
    ...((steering.length > 0 || marked) && { steering }),
    ...(trainCars && { cars: trainCars }),
    ...(props.length > 0 && { props }),
    ...(actors.length > 0 && { actors }),
    ...(rideList.length > 0 && { rides: rideList }),
  };
}

function seats(v: unknown): RideSeat[] {
  if (!Array.isArray(v)) return [];
  const out: RideSeat[] = [];
  for (const s of v) {
    const at = isObject(s) ? vec3(s['at']) : null;
    if (at && isNumber(s['yaw'])) out.push({ at, yaw: s['yaw'] });
  }
  return out;
}

function range(v: unknown, n: number): [number, number] | null {
  if (!Array.isArray(v) || v.length !== 2 || !v.every(isNumber)) return null;
  const a = Math.round(v[0]);
  const b = Math.round(v[1]);
  return a >= 0 && b >= a && b < n ? [a, b] : null;
}

function rides(v: unknown): RideSpec[] {
  if (!Array.isArray(v)) return [];
  const out: RideSpec[] = [];
  for (const r of v) {
    if (!isObject(r)) continue;
    const parts: Record<string, string> = {};
    if (isObject(r['parts']))
      for (const [role, frame] of Object.entries(r['parts']))
        if (isString(frame)) parts[role] = frame;
    const board = vec3(r['board']);
    if (!board) continue;
    const kind = r['kind'];
    if (kind === 'wheel') {
      const hub = vec3(r['hub']);
      const pivot = vec3(r['pivot']);
      const { radius, cabs, hang, period } = r;
      if (!hub || !pivot || !parts['wheel'] || !parts['cab0']) continue;
      if (!isNumber(radius) || !isNumber(cabs) || !isNumber(hang) || !isNumber(period)) continue;
      if (radius <= 0 || cabs < 1 || period <= 0) continue;
      out.push({
        kind,
        parts,
        hub,
        radius,
        cabs: Math.min(64, Math.round(cabs)),
        pivot,
        hang,
        period,
        board,
      });
    } else if (kind === 'carousel') {
      const centre = vec3(r['centre']);
      const list = seats(r['seats']);
      if (!centre || !parts['carousel'] || list.length === 0) continue;
      if (!isNumber(r['period']) || r['period'] <= 0) continue;
      out.push({ kind, parts, centre, period: r['period'], seats: list, board });
    } else if (kind === 'drop') {
      const rest = vec3(r['rest']);
      const low = vec3(r['low']);
      const high = vec3(r['high']);
      const list = seats(r['seats']);
      if (!rest || !low || !high || high[1] <= low[1] || !parts['gondola'] || list.length === 0)
        continue;
      out.push({ kind, parts, rest, low, high, seats: list, board });
    } else if (kind === 'coaster') {
      const path = Array.isArray(r['path']) ? r['path'].map(vec3) : [];
      const up = Array.isArray(r['up']) ? r['up'].map(vec3) : [];
      const car = vec3(r['car']);
      const nose = vec3(r['nose']);
      if (path.length < 8 || up.length !== path.length || !car || !nose) continue;
      if (path.some((p) => !p) || up.some((p) => !p) || !parts['car']) continue;
      const station = range(r['station'], path.length);
      const lift = range(r['lift'], path.length);
      if (!station || !lift || !isNumber(r['cars']) || !isNumber(r['spacing'])) continue;
      out.push({
        kind,
        parts,
        path: path as Vec3[],
        up: up as Vec3[],
        car,
        nose,
        cars: Math.max(1, Math.min(12, Math.round(r['cars']))),
        spacing: r['spacing'],
        station,
        lift,
        board,
        ...(isNumber(r['pace']) && r['pace'] > 0 && { pace: Math.min(r['pace'], 15) }),
      });
    } else if (kind === 'slide') {
      const path = Array.isArray(r['path']) ? r['path'].map(vec3) : [];
      const tower = vec3(r['tower']);
      const top = vec3(r['top']);
      if (path.length < 2 || path.some((p) => !p) || !tower || !top) continue;
      const style = r['style'];
      out.push({
        kind,
        parts,
        path: path as Vec3[],
        tower,
        top,
        board,
        ...((style === 'zip' || style === 'flume') && { style }),
      });
    }
  }
  return out;
}

function buildingActors(v: unknown): BuildingActor[] {
  if (!Array.isArray(v)) return [];
  const out: BuildingActor[] = [];
  for (const a of v) {
    if (!isObject(a) || !Array.isArray(a['path'])) continue;
    const path = a['path'].map(vec3).filter((p): p is Vec3 => p !== null);
    if (path.length < 2) continue;
    const n = isNumber(a['n']) ? Math.max(1, Math.min(24, Math.round(a['n']))) : 1;
    const speed = isNumber(a['speed']) && a['speed'] > 0 ? Math.min(a['speed'], 20) : 1.3;
    const loop = a['loop'] !== false;
    const kind = a['kind'];
    if (kind === 'ride') {
      if (!isString(a['model'])) continue;
      out.push({ kind, model: a['model'], path, loop, n, speed });
    } else if (kind === 'walk' || kind === 'jog') out.push({ kind, path, loop, n, speed });
  }
  return out;
}

function buildingProps(v: unknown): BuildingProp[] {
  if (!Array.isArray(v)) return [];
  const out: BuildingProp[] = [];
  for (const p of v) {
    if (!isObject(p) || !isString(p['model'])) continue;
    const at = vec3(p['at']);
    if (!at) continue;
    out.push({ model: p['model'], at, yaw: isNumber(p['yaw']) ? p['yaw'] : 0 });
  }
  return out;
}

function style(v: unknown): StyleEntry | null {
  if (!isObject(v) || !isString(v['id']) || !isObject(v['files'])) return null;
  const files: Record<string, string> = {};
  for (const [build, file] of Object.entries(v['files'])) if (isString(file)) files[build] = file;
  const tints = Array.isArray(v['tints']) ? v['tints'].filter(isString) : [];
  const covers = Array.isArray(v['covers']) ? v['covers'].filter(isString) : [];
  const hides: Record<string, string[]> = {};
  if (isObject(v['hides']))
    for (const [build, list] of Object.entries(v['hides']))
      if (Array.isArray(list)) hides[build] = list.filter(isString);
  return {
    id: v['id'],
    name: isString(v['name']) ? v['name'] : v['id'],
    files,
    tints,
    covers,
    hair: v['hair'] === 'none' ? 'none' : v['hair'] === 'full' ? 'full' : 'hat',
    hides,
  };
}

function hairEntry(v: unknown): HairEntry | null {
  if (!isObject(v) || !isString(v['id']) || !isObject(v['files'])) return null;
  const files: Record<string, string> = {};
  for (const [figure, file] of Object.entries(v['files'])) if (isString(file)) files[figure] = file;
  return { id: v['id'], name: isString(v['name']) ? v['name'] : v['id'], files };
}

const HEX = /^#[0-9a-f]{6}$/i;
const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v);
const hexList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter(isHex).map((c) => c.toLowerCase()) : [];

const NO_FACE: Record<FaceFeature, { id: string; name: string }[]> = {
  eyes: [],
  brows: [],
  nose: [],
  mouth: [],
  beard: [],
  glasses: [],
  details: [],
  earrings: [],
};

const NO_SLOTS: Record<OutfitSlot, StyleEntry[]> = {
  top: [],
  bottom: [],
  shoes: [],
  headwear: [],
  neckwear: [],
  bag: [],
  wrist: [],
  gloves: [],
};

/** Carry poses when the art gives none. */
export const DEFAULT_CARRY: Readonly<Record<CarryKind, CarryPose>> = {
  down: { shoulder: 0, elbow: 2 },
  forward: { shoulder: 12, elbow: 74 },
};

const EMPTY_EXPLORER: ExplorerManifest = {
  builds: {},
  figures: [],
  hair: [],
  slots: NO_SLOTS,
  palette: [],
  skinTones: [],
  hairColours: [],
  eyeColours: [],
  face: NO_FACE,
  optionalFace: OPTIONAL_FEATURES,
  held: [],
  carry: DEFAULT_CARRY,
};

function faceChoice(v: unknown): FaceChoice {
  const f = isObject(v) ? v : {};
  return Object.fromEntries(FACE_FEATURES.map((k) => [k, isString(f[k]) ? f[k] : null])) as Record<
    FaceFeature,
    string | null
  >;
}

function carryPose(v: unknown, fallback: CarryPose): CarryPose {
  return isObject(v) && isNumber(v['shoulder']) && isNumber(v['elbow'])
    ? { shoulder: v['shoulder'], elbow: v['elbow'] }
    : fallback;
}

function explorer(v: unknown): ExplorerManifest {
  if (!isObject(v)) return EMPTY_EXPLORER;
  const builds: Record<string, BuildEntry> = {};
  if (isObject(v['builds']))
    for (const [id, b] of Object.entries(v['builds'])) {
      if (!isObject(b) || !isObject(b['joints'])) continue;
      const joints: Record<string, Vec3> = {};
      for (const [name, p] of Object.entries(b['joints'])) {
        const j = vec3(p);
        if (j) joints[name] = j;
      }
      const grips: Partial<Record<GripKind, Vec3>> = {};
      if (isObject(b['grips']))
        for (const kind of ['grip', 'hold'] as const) {
          const g = vec3(b['grips'][kind]);
          if (g) grips[kind] = g;
        }
      builds[id] = {
        joints,
        legLength: isNumber(b['legLength']) ? b['legLength'] : 0.85,
        grips,
      };
    }
  const figures: FigureEntry[] = [];
  if (Array.isArray(v['figures']))
    for (const f of v['figures'])
      if (isObject(f) && isString(f['id']) && isString(f['file']) && isString(f['build']))
        figures.push({
          id: f['id'],
          name: isString(f['name']) ? f['name'] : f['id'],
          build: f['build'],
          file: f['file'],
          skinTone: isHex(f['skinTone']) ? f['skinTone'].toLowerCase() : '#c68e66',
          hairColour: isHex(f['hairColour']) ? f['hairColour'].toLowerCase() : '#3b2619',
          eyeColour: isHex(f['eyeColour']) ? f['eyeColour'].toLowerCase() : '#2b1a12',
          face: faceChoice(f['face']),
          hairStyle: isString(f['hairStyle']) ? f['hairStyle'] : null,
        });
  const hair = Array.isArray(v['hair'])
    ? v['hair'].map(hairEntry).filter((h): h is HairEntry => h !== null)
    : [];
  const slotsIn = isObject(v['slots']) ? v['slots'] : {};
  const slots = Object.fromEntries(
    ALL_SLOTS.map((slot) => {
      const list = slotsIn[slot];
      return [
        slot,
        Array.isArray(list) ? list.map(style).filter((s): s is StyleEntry => s !== null) : [],
      ];
    }),
  ) as Record<OutfitSlot, StyleEntry[]>;
  const palette = Array.isArray(v['palette']) ? v['palette'].filter(isHex) : [];
  const faceIn = isObject(v['face']) ? v['face'] : {};
  const face = Object.fromEntries(
    FACE_FEATURES.map((k) => {
      const list = faceIn[k];
      return [
        k,
        Array.isArray(list)
          ? list
              .filter((c): c is Record<string, unknown> => isObject(c) && isString(c['id']))
              .map((c) => ({
                id: c['id'] as string,
                name: isString(c['name']) ? c['name'] : (c['id'] as string),
              }))
          : [],
      ];
    }),
  ) as Record<FaceFeature, { id: string; name: string }[]>;
  const held: HeldEntry[] = [];
  if (Array.isArray(v['held']))
    for (const h of v['held'])
      if (isObject(h) && isString(h['id']) && isString(h['file']))
        held.push({
          id: h['id'],
          name: isString(h['name']) ? h['name'] : h['id'],
          file: h['file'],
          carry: h['carry'] === 'forward' ? 'forward' : 'down',
          grip: h['grip'] === 'hold' ? 'hold' : 'grip',
        });
  const optionalIn = Array.isArray(v['optionalFace'])
    ? v['optionalFace'].filter((k): k is FaceFeature => FACE_FEATURES.includes(k as FaceFeature))
    : null;
  const optionalFace: ReadonlySet<FaceFeature> = optionalIn
    ? new Set(optionalIn)
    : OPTIONAL_FEATURES;
  const carryIn = isObject(v['carry']) ? v['carry'] : {};
  const carry = {
    down: carryPose(carryIn['down'], DEFAULT_CARRY.down),
    forward: carryPose(carryIn['forward'], DEFAULT_CARRY.forward),
  };
  return {
    builds,
    figures,
    hair,
    slots,
    palette,
    skinTones: hexList(v['skinTones']),
    hairColours: hexList(v['hairColours']),
    eyeColours: hexList(v['eyeColours']),
    face,
    optionalFace,
    held,
    carry,
  };
}

/** Reads a manifest from its JSON, keeping every well-formed entry. */
export function parseManifest(json: unknown): Manifest {
  if (!isObject(json)) throw new Error('The Explore manifest is not an object');
  const models = new Map<string, ModelEntry>();
  if (isObject(json['models']))
    for (const [frame, entry] of Object.entries(json['models'])) {
      const m = model(entry);
      if (m) models.set(frame, m);
    }
  return {
    version: isNumber(json['version']) ? json['version'] : 0,
    metresPerTile: isNumber(json['metresPerTile']) ? json['metresPerTile'] : 0,
    stepMetres: isNumber(json['stepMetres']) ? json['stepMetres'] : 0,
    deckMetres: isNumber(json['deckMetres']) ? json['deckMetres'] : 0,
    models,
    explorer: explorer(json['explorer']),
  };
}
