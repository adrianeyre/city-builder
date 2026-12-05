/**
 * One visit to Explore (ADR-0014): loads the 3D city in its own lazily loaded chunk, runs walking,
 * driving, trains and traffic, and tears everything down again on the way out. Read-only: it works
 * on a copy of the paused city's tiles and never issues a Command, so the city and its save stay
 * exactly as they were.
 */
import {
  NeutralToneMapping,
  Color,
  Mesh,
  Group,
  PCFShadowMap,
  PerspectiveCamera,
  Quaternion,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type InstancedMesh,
  type MeshStandardMaterial,
  type Texture,
} from 'three';
import type { Season } from '../sim/tick';
import { CAMERA, firstPerson, thirdPerson, type CameraMode } from './cameraRig';
import { City3D, tileOf, type CityTiles } from './city';
import { toggleBeacons, type Beacons, type SirenTone } from './beacons';
import {
  createVehicle,
  fits,
  stepVehicle,
  vehicleKind,
  afloat,
  type VehicleSpec,
  type VehicleState,
} from './driving';
import { ExploreInput, type Intents, type TouchPad } from './input';
import {
  AIRCRAFT_SPECS,
  aircraftType,
  altitude,
  canLeave,
  createFlight,
  groundSpeed,
  idleFlight,
  stepFlight,
  type AircraftKind,
  type AircraftSpec,
  type FlightState,
  type FlyInput,
  type FlyWorld,
} from './flying';
import { crowdLooks, resolveLook, type ExplorerLook, type ResolvedLook } from './look';
import { parseManifest, type Manifest, type ModelEntry } from './manifest';
import { boardText, SlideRide, type RiderPose } from './rides';
import { placedRides, rideFrames, rideToWorld, RideRigs, type PlacedRide } from './scene/rides';
import {
  AIRPORT_FRAME,
  AIRPORT_VEHICLES,
  airportVehicleFile,
  isTowedCart,
  splitAirport,
  towFor,
  withAirportVehicles,
} from './scene/airportVehicles';
import {
  BLOCK_VEHICLE,
  BLOCK_WALKER,
  Obstacles,
  rasterizeFootprint,
  type Footprint,
} from './occupancy';
import { buildingMovers, moverAt, type Mover } from './actors';
import { GEAR, rideFor, ridePose, riderPlacement } from './riding';
import { Crowd } from './scene/crowd';
import { KART_RADIUS } from './bumps';
import { gateBlocks, gateNear, placeGates, stepGates, type Gate } from './gates';
import { GateRigs } from './scene/gates';
import {
  GEAR_NAMES,
  GEAR_SPEC,
  gearBody,
  gearNear,
  placeGear,
  STROKE as GEAR_STROKE,
  type GearSpot,
} from './skateGear';
import { GearRigs, SKATEBOARD_FILE } from './scene/skateGear';
import { seatRide, VisitorCrowd } from './scene/visitors';
import {
  bakedVehicleFile,
  bakedVehiclesByFile,
  FARM_TOWS,
  isFarmTrailer,
  LAKE_WATER,
  lakeTriangles,
  splitBakedVehicles,
  withBakedVehicles,
} from './scene/bakedVehicles';
import {
  placeVisitors,
  visitorPose,
  VisitorLife,
  VISITORS,
  type Act,
  type Visitor,
} from './visitors';
import {
  buildingName,
  interiorHits,
  interiorKind,
  itemExtent,
  planInterior,
  spotAt,
  type InteriorPlan,
  type Spot,
} from './interiors';
import { floorAt, iceDistance, onIce, TIER_SEAT, type Ice } from './venues';
import { createSkate, skatePose, stepSkater, type Skate } from './skating';
import { buildInterior, type InteriorRoom } from './scene/interior';
import { BAKED_BIKE_MODELS, bikeProps } from './bakedPeople';
import {
  buildingVehicles,
  kerbsideTilt,
  Parking,
  PARKED_MODELS,
  type ParkedVehicle,
} from './parking';
import { cityPlacements, crossingTiles, EXPLORE_FRAMES, type Placement } from './placements';
import {
  buildingSite,
  groundBeside,
  onRoof,
  ROOF_REACH,
  siteAt,
  siteGap,
  type Site,
} from './rooftop';
import { trainsAtStations, type Train } from './rail';
import { createCityMaterial, LAWN_SEASON, tintsOf } from './scene/cityMaterial';
import {
  chimneyTops,
  effectSources,
  floodedTiles,
  monsterTile,
  type ExploreDisaster,
} from './effects';
import { createDaylight, type Daylight } from './scene/environment';
import { PostPipeline } from './scene/post';
import { GrassField, type GrassSettings } from './scene/grass';
import {
  engineKind,
  engineNote,
  footSurface,
  heelStrikes,
  localAmbience,
  stepLoudness,
  type EngineKind,
  type EngineNote,
  type FootSurface,
} from './sound';
import type { AmbienceMix } from '../audio/select';
import { EffectsRig, type MonsterModels } from './scene/effects';
import { ExplorerFigure, loadLook } from './scene/figure';
import { createPedestrianMaterials, PedestrianBody } from './scene/pedestrians';
import { Pedestrians, PEDESTRIANS, type PedestrianWorld } from './pedestrians';
import { pedestrianLook, seeded } from './pedestrianLook';
import { InstanceSet, placementMatrix } from './scene/instances';
import { SignalLamps } from './scene/signalLamps';
import { SpeedCameraFlashes } from './scene/speedCameras';
import { CrossingBarriers } from './scene/crossingBarriers';
import { barriersOf, CROSSING, Crossings } from './crossings';
import { MPH, SPEED_LIMIT_MPH, type Mover as CameraMover } from './speedCameras';
import { collisionTriangles, ModelLibrary, partPositions } from './scene/models';
import { WaterLife } from './scene/waterLife';
import { skateKit } from './scene/shows';
import { RideRiders } from './scene/rideRiders';
import { WildlifeLayer } from './scene/wildlife';
import { gaitBob, horseSeat, RaceMeeting } from './scene/racing';
import { courseAt, placeCourse, Race } from './racing';
import { placeCreatures, stepCreatures, type Creature } from './wildlife';
import { randomFrom } from './swimming';
import { inSheets } from './scene/waters';
import { placeSwimmer } from './scene/swimmers';
import { placeSwimmers } from './swimming';
import { placeWaters, waterKindOf, WATER } from './waters';
import { buildFlood, buildTerrain, buildWater, createGroundMaterial } from './scene/terrain';
import { ParkedVehicles, specFor, TrainRig, vehicleFrame, VehicleRig } from './scene/vehicles';
import { cartAt, pullTrain, type CartState, type CartSpec, type TowSpec } from './towing';
import { Traffic, TRAFFIC_MODELS, type Hazard, type TrafficVehicle } from './traffic';
import { METRES_PER_TILE } from './units';
import {
  createWalker,
  FixedStep,
  freeSpotNear,
  moveWorldOf,
  standAt,
  stepWalker,
  WALKER,
  type MoveWorld,
  type WalkerState,
} from './walker';
import { TRAIN_MODELS } from '../render/vehicles';
import { MONSTER_FRAMES } from '../render/frames';

const M = METRES_PER_TILE;

/** The most game time one frame advances: after a stall the city pauses rather than jumps. */
const MAX_FRAME = 0.1;

/**
 * With `keepTime`, the most game time one frame catches up (seconds), in slices of `MAX_FRAME`:
 * the software-rendered CI runners draw a frame every second or two.
 */
const KEEP_TIME_MAX = 3;

/**
 * Quality tiers, best first: render resolution (as a device pixel ratio cap), shadow map size, and
 * the distances (metres) of full detail and of the fog's edge. A visit starts at the first (tests
 * at the third) and moves down when frames run slow (`ExploreSession.adapt`).
 */
export /** Most Visitors drawn on each quality tier, best first. */
const VISITOR_CAP: readonly number[] = [40, 32, 20, 10];
/** Animals drawn at once, by quality tier. */
const WILD_CAP = [90, 70, 45, 25];

const QUALITY = [
  { pixelRatio: 1.5, shadow: 4096, near: 110, far: 620, crowd: 16 },
  { pixelRatio: 1, shadow: 4096, near: 110, far: 560, crowd: 12 },
  { pixelRatio: 0.85, shadow: 2048, near: 80, far: 480, crowd: 8 },
  { pixelRatio: 0.7, shadow: 1024, near: 60, far: 400, crowd: 4 },
] as const;

/** Grass round the camera on each quality tier (null: none). */
const GRASS: readonly (GrassSettings | null)[] = [
  { radius: 24, spacing: 0.34 },
  { radius: 18, spacing: 0.4 },
  null,
  null,
];

/** A tank's gun: how fast its turret turns (radians a second) and how long it takes to reload. */
const TANK_GUN = { traverse: 0.9, reload: 2.5 } as const;

export type ExploreMode = 'walking' | 'driving' | 'flying' | 'train' | 'ride';

/** The world's up, the camera's but over a coaster's loop. */
const UP_Y = new Vector3(0, 1, 0);

/** What the HUD shows while exploring. */
export interface ExploreStatus {
  readonly phase: 'loading' | 'running' | 'failed';
  /** 0 to 1 while loading. */
  readonly progress: number;
  readonly message: string;
  readonly mode: ExploreMode;
  readonly camera: CameraMode;
  /** "E: get in", "E: get out", "E: drive the train", or null. */
  readonly prompt: string | null;
  /** Speed in km/h when driving or on a train. */
  readonly speedKmh: number;
  /** The branch picked for the next points, on a train. */
  readonly branch: -1 | 0 | 1;
  readonly pointerLocked: boolean;
  /** Running stays on (R, or the Run button) when walking. */
  readonly running: boolean;
  /** The vehicle being driven has blue lights and a siren (a police car, ambulance or fire engine). */
  readonly lightBar: boolean;
  /** Driving a tank: H fires its gun rather than sounding a horn. */
  readonly gun: boolean;
  /** Flying: the model flown, else null. */
  readonly craft: string | null;
  /** Its blue lights and siren are on. */
  readonly lights: boolean;
  readonly siren: boolean;
  /** The siren's tone while it sounds (`N` steps through them), else null. */
  readonly sirenTone: SirenTone | null;
  /** Flying: a plane or a helicopter (null otherwise). */
  readonly aircraft: AircraftKind | null;
  /** Flying: metres above the ground or roof below, the throttle (0 to 1, planes) and whether it is off the ground. */
  readonly altitude: number;
  readonly throttle: number;
  readonly airborne: boolean;
  /** The place the Explorer is at (the Building whose grounds they stand in, or are inside), or null. */
  readonly place: string | null;
}

export interface ExploreHost {
  status(status: ExploreStatus): void;
  /** The player asked to go back to the map (Esc, Back): the tile the Explorer ended on. */
  exit(tile: { x: number; y: number }): void;
  /** The player asked for the Explorer panel (O, Start). */
  openPanel(): void;
}

/** Where Explore's sound goes (the game's audio engine); every call is silent before unlock. */
export interface ExploreAudio {
  footstep(surface: FootSurface, loudness: number): void;
  /** The engine of what the player drives, every frame; null when walking. */
  engine(note: EngineNote | null): void;
  /** The horn of what the player drives while it is held, every frame; null when not. */
  horn(kind: EngineKind | null): void;
  /** An emergency vehicle's siren, every frame: its tone while the player drives with it on, else null. */
  siren(tone: SirenTone | null): void;
  /** How loud a nearby fire crackles, 0 to 1. */
  crackle(level: number): void;
  /** The ambient beds, from the Explorer's surroundings. */
  ambience(mix: AmbienceMix): void;
}

export interface ExploreOptions {
  readonly container: HTMLElement;
  readonly tiles: CityTiles;
  readonly seed: number;
  readonly start: { x: number; y: number };
  readonly season: Season;
  readonly look: ExplorerLook;
  /** Base URL of `public/explore/`. */
  readonly base: string;
  readonly host: ExploreHost;
  /** Lower quality for tests and slow devices: smaller shadows and draw distance. */
  readonly lowQuality?: boolean;
  /**
   * Game time keeps up with the clock however slowly frames are drawn (automated tests, which wait
   * in real time), instead of slowing down once a frame takes longer than `MAX_FRAME`.
   */
  readonly keepTime?: boolean;
  /** Disasters under way when Explore opened (the chaos monster's tile). */
  readonly disasters?: readonly ExploreDisaster[];
  /** True while motion should be reduced (the player's setting, or else the system's). */
  readonly reducedMotion?: () => boolean;
  /** Sound (#116); silent without. */
  readonly audio?: ExploreAudio;
}

/** GPU resources alive, for the leak check in the e2e tests. */
export interface GpuMemory {
  readonly geometries: number;
  /** WebGL textures and buffers Explore created and has not deleted. */
  readonly textures: number;
  readonly buffers: number;
}

/** What the debug hooks can see. */
export interface ExploreDebug {
  readonly ready: boolean;
  readonly mode: ExploreMode;
  readonly camera: CameraMode;
  /** Which way the camera looks (radians, 0 = +z) and how far up. */
  readonly yaw: number;
  readonly pitch: number;
  readonly position: { x: number; y: number; z: number };
  readonly tile: { x: number; y: number };
  readonly surface: string;
  readonly fps: number;
  readonly memory: GpuMemory;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly instances: { near: number; far: number };
  /** Quality tier in use: 0 best, 3 lowest (see `QUALITY`). */
  readonly quality: number;
  readonly placed: Record<string, number>;
  readonly missing: readonly string[];
  readonly parked: number;
  /** People and riders moving round Buildings: drawn now, and in the whole city. */
  readonly crowd: {
    drawn: number;
    movers: number;
    first: { x: number; z: number } | null;
    /** The riders drawn now (karts, BMX riders): where each is and its model. */
    riders: { x: number; z: number; yaw: number; model: string }[];
  };
  /**
   * People at Buildings where the art modelled them (`visitors.ts`): how many in the city, drawn,
   * walking (stepping up a queue, strolling) and in queues; where the first queue's front is; and
   * the last thing one said to the Explorer.
   */
  /** The skate park gear: what the Explorer rides, where the rest lies, and the gates. */
  readonly gear: {
    riding: string | null;
    spots: { gear: string; x: number; y: number; z: number; taken: boolean }[];
    gates: { x: number; z: number; open: number }[];
  };
  /** The animals: how many, drawn, by species; the races; the horse the Explorer rides. */
  readonly fauna: {
    creatures: number;
    drawn: number;
    species: Record<string, number>;
    races: {
      phase: string;
      runners: number;
      lap: number;
      course: number;
      x: number;
      z: number;
      /** The gap in the outer rail: its middle on the course, and the way out through it (yaw). */
      gap: { x: number; z: number; out: number } | null;
    }[];
    mounted: string | null;
    /** The nearest few creatures: species, distance and height above the Explorer's feet. */
    near: string[];
  };
  /** The water: sheets placed, swimmers, splashes alive, and what the Explorer is doing in it. */
  readonly water: {
    sheets: number;
    swimmers: number;
    drops: number;
    rings: number;
    explorer: string | null;
    ring: boolean;
    list: { family: string; kind: string; x: number; z: number; y: number; area: number }[];
  };
  readonly visitors: {
    total: number;
    drawn: number;
    walking: number;
    queues: number;
    queueFront: { x: number; z: number } | null;
    acts: Record<string, number>;
    said: string | null;
  };
  /**
   * Inside a Building: its name and kind of room, how many people are in it and drawn, what the
   * Explorer is doing there (`dance`, `sit`...) and the spots they can use. Null outside.
   */
  readonly inside: {
    name: string;
    kind: string;
    people: number;
    drawn: number;
    doing: string | null;
    spots: string[];
  } | null;
  /** The fleet model being driven, if any. */
  readonly vehicle: string | null;
  /** Where the carts the driven vehicle tows are (world metres), first first. */
  readonly towing: readonly { x: number; z: number; yaw: number }[];
  /** The ride the Explorer is on (its kind, and what the prompt says), and the city's rides. */
  readonly ride: { kind: string; label: string; height: number } | null;
  /**
   * The ride boarded last and the highest the rider has been on it (metres), kept after getting
   * off: a short ride can start and end between two reads of this state on a slow runner.
   */
  readonly ridden: { kind: string; top: number } | null;
  /**
   * The highest the Explorer has stood on foot since the last teleport (metres), kept every
   * physics step: on a slow runner a bridge's crown can be crossed between two drawn frames.
   */
  readonly walkedTop: number;
  readonly rides: number;
  /** The aircraft being flown: off the ground, height above what is below, throttle and rotor. */
  readonly flight: { airborne: boolean; altitude: number; throttle: number; rotor: number } | null;
  readonly traffic: number;
  /** Pedestrians walking, and how many of them are shown (their art loaded). */
  readonly pedestrians: number;
  readonly pedestriansShown: number;
  readonly trains: number;
  readonly figure: boolean;
  /** Effect particles alive, effect sources, fires, and whether the chaos monster is out. */
  readonly effects: { particles: number; sources: number; fires: number; monster: boolean };
  /** Flooded tiles shown. */
  readonly flooded: number;
  /** Footsteps taken and the surface of the last one. */
  readonly sound: { steps: number; lastStep: FootSurface | null };
  /** The horn sounding, and the driven vehicle's blue lights and siren. */
  readonly beacons: {
    horn: boolean;
    lights: boolean;
    siren: boolean;
    sirenTone: SirenTone | null;
  };
  readonly shadows: { enabled: boolean; map: boolean; sun: number[]; target: number[] };
  /** Traffic lights' lamps, speed cameras (and vans), and vehicles caught speeding (ADR-0017). */
  readonly controls: { lamps: number; cameras: number; caught: number };
}

/** A vehicle the player can get into, wherever it is. */
interface Enterable {
  readonly kind: 'parked' | 'traffic' | 'loose' | 'train';
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly length: number;
  readonly width: number;
  /** An aircraft on a roof: reached by the stairs from its Building's grounds, not beside it. */
  readonly roof?: 'helicopter' | 'plane';
}

/** A train of carts towed behind a vehicle (the baggage tug's), each cart with its rig. */
interface Towed {
  readonly spec: TowSpec;
  readonly carts: {
    readonly spec: CartSpec;
    readonly state: CartState;
    readonly rig: VehicleRig;
  }[];
}

/** A vehicle left where the player got out of it. */
interface Loose {
  readonly id: number;
  readonly model: string;
  readonly spec: VehicleSpec;
  readonly state: VehicleState;
  readonly rig: VehicleRig;
  /** An aircraft left standing: its rotor runs down. */
  readonly flight: FlightState | null;
}

export class ExploreSession {
  private readonly options: ExploreOptions;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly world = new Group();
  private readonly camera: PerspectiveCamera;
  private readonly input: ExploreInput;
  private readonly library: ModelLibrary;
  private readonly solid: MeshStandardMaterial = createCityMaterial();
  private readonly clear: MeshStandardMaterial = createCityMaterial({ clear: true });
  private readonly zoneClear: MeshStandardMaterial = createCityMaterial({
    clear: true,
    alpha: 0.14,
  });
  private manifest: Manifest | null = null;
  private city: City3D | null = null;
  private obstacles: Obstacles | null = null;
  private move: MoveWorld | null = null;
  /** The world on foot: the vehicles' world, but people also stand on roads' asphalt and pavements. */
  private walk: MoveWorld | null = null;
  private instances: InstanceSet | null = null;
  /** Traffic lights' lamps (ADR-0017). */
  private signals: SignalLamps | null = null;
  /** Speed cameras' flashes (ADR-0017). */
  private cameras: SpeedCameraFlashes | null = null;
  /** Level crossings' barriers: which are down, and their posts and arms. */
  private crossings: Crossings | null = null;
  private barriers: CrossingBarriers | null = null;
  /** Until when (seconds into the visit) the prompt says the player was caught, and the words. */
  private flashedUntil = 0;
  private flashedText = '';
  private daylight: Daylight | null = null;
  /** Finishing passes (occlusion, tone mapping, grade) on the top two tiers; null below. */
  private post: PostPipeline | null = null;
  /** Grass blades round the camera (top two tiers; none in winter or in tests). */
  private grass: GrassField | null = null;
  private ground: MeshStandardMaterial | null = null;
  private water: ReturnType<typeof buildWater> | null = null;
  private flood: ReturnType<typeof buildFlood> = null;
  private flooded: number[] = [];
  private effects: EffectsRig | null = null;
  private fires: { x: number; z: number }[] = [];
  private figure: ExplorerFigure | null = null;
  private walker: WalkerState | null = null;
  private parking: Parking | null = null;
  /** People and riders moving round Buildings, and the looks they wear. */
  private crowd: Crowd | null = null;
  /** People where the art modelled them at Buildings, living, and the nearest of them drawn. */
  private visitorLife: VisitorLife | null = null;
  private visitorCrowd: VisitorCrowd | null = null;
  /** The last thing a visitor said to the Explorer, and until when (seconds) it shows. */
  private said: string | null = null;
  /** Lakes' water in their Buildings' models (by file), and out in the city (world x, z). */
  private readonly lakeModels = new Map<string, Float32Array>();
  private placedLakes: {
    tris: Float32Array;
    y: number;
    x0: number;
    z0: number;
    x1: number;
    z1: number;
  }[] = [];
  /** How many lake models `placedLakes` was placed from (their models load after the city). */
  private lakesFrom = 0;
  /** The Buildings with a room inside, and the ground each covers. */
  private doors: { placement: Placement; site: Site }[] = [];
  /** Inside a Building: its room, and what was left outside to come back to. */
  private inside: {
    plan: InteriorPlan;
    room: InteriorRoom;
    origin: { x: number; z: number };
    /** How high the room's floor is (an observation gallery is up the tower). */
    lift: number;
    people: Group;
    outside: {
      x: number;
      y: number;
      z: number;
      facing: number;
      yaw: number;
      life: VisitorLife | null;
      crowd: VisitorCrowd | null;
      sun: number;
      fill: number;
      fog: number;
      environment: number;
    };
  } | null = null;
  /** What the Explorer is doing at a spot inside (dancing, sitting...), and since when. */
  private doing: { spot: Spot; since: number } | null = null;
  /** Skating on a rink's ice (`skating.ts`), and whether the skates are on. */
  private skate: Skate | null = null;
  private skateParts: { parts: Group[]; dispose(): void } | null = null;
  private saidUntil = 0;
  private movers: Mover[] = [];
  private crowdLooks: ResolvedLook[] = [];
  private parked: ParkedVehicles | null = null;
  private parkedList: ParkedVehicle[] = [];
  private traffic: Traffic | null = null;
  private trafficRigs = new Map<number, VehicleRig>();
  private pedestrians: Pedestrians | null = null;
  /** Each shown pedestrian's body, by its id; those whose art is loading; those ready to build. */
  private pedBodies = new Map<number, PedestrianBody>();
  private pedLoading = new Set<number>();
  private pedReady: number[] = [];
  private pedMaterials: ReturnType<typeof createPedestrianMaterials> | null = null;
  private trains: Train[] = [];
  private trainRigs = new Map<number, TrainRig>();
  private loose: Loose[] = [];
  /**
   * The carts each vehicle tows, by its state (the same object whether it is driven or left
   * loose): taken from where they were parked when the vehicle was first driven away.
   */
  private towed = new Map<VehicleState, Towed>();
  /** Every train car's place this frame (for collisions), refreshed as the trains move. */
  private carBoxes: { x: number; y: number; z: number; yaw: number; length: number }[] = [];
  private nextLoose = 1;
  /** A tank's turret: its turn from straight ahead, and seconds until its gun has reloaded. */
  private turretYaw = 0;
  private gunCooldown = 0;
  private driving: {
    model: string;
    spec: VehicleSpec;
    state: VehicleState;
    rig: VehicleRig;
    /** Aircraft only: its flight state (the same object as `state`) and handling. */
    flight: FlightState | null;
    aircraft: AircraftSpec | null;
  } | null = null;
  private riding: Train | null = null;
  /** The rides in the city (`rides.ts`), and the one the Explorer is on. */
  private rides: RideRigs | null = null;
  /** The people on the rides with the Explorer (the coaster's train, the helter-skelter). */
  private rideRiders: RideRiders | null = null;
  /** The animals, butterflies and fish, and those of them drawn near the Explorer. */
  private creatures: Creature[] = [];
  private wildlife: WildlifeLayer | null = null;
  private wildRand = randomFrom(1);
  /** The race meetings at the racecourses. */
  private meetings: RaceMeeting[] = [];
  /** The horse the Explorer is riding, if any. */
  private mounted: { creature: Creature; species: 'horse' | 'pony' } | null = null;
  private onRide: PlacedRide | null = null;
  private ridden: { kind: string; top: number } | null = null;
  private walkedTop = -Infinity;
  /** The driven vehicle's blue lights and siren (an emergency vehicle's; both off in any other). */
  private beacons: Beacons = { lights: false, siren: null };
  /** The horn sounded last frame. */
  private horning = false;
  private placements: Placement[] = [];
  /** Gates that swing open (the dog park's inner gate), and their leaves drawn. */
  private gates: Gate[] = [];
  private gateRigs: GateRigs | null = null;
  /** The skate park's gear lying about, drawn, and what the Explorer rides of it. */
  private gearSpots: GearSpot[] = [];
  private gearRigs: GearRigs | null = null;
  private gear: { spot: GearSpot; phase: number; push: number } | null = null;
  private gearPushing = false;
  /** The water in the Buildings: wading, swimming, the swimmers and the splashes. */
  private waterLife: WaterLife | null = null;
  /** The ground each Building covers, for going up to an aircraft on its roof. */
  private sites: Site[] = [];
  /** Each Building's ground and its name, for saying where the Explorer is. */
  private named: { site: Site; name: string }[] = [];
  private missing: string[] = [];
  private readonly step = new FixedStep();
  private yaw = 0;
  private pitch = -0.22;
  private distance = 4.5;
  private cameraMode: CameraMode = 'third';
  private mode: ExploreMode = 'walking';
  private frozen = false;
  private running = false;
  private frame = 0;
  private lastTime = 0;
  private elapsed = 0;
  /** Seconds the water has rippled (it stops under reduced motion). */
  private waterTime = 0;
  /** Each Building's placement, by its Lot's origin tile. */
  private buildingAt = new Map<number, Placement>();
  private readonly frameTimes: number[] = [];
  /** Seconds to the next update of the ambience and the fire crackle. */
  private soundTimer = 0;
  /** The surface of the last footstep (for the debug hooks). */
  private lastStep: FootSurface | null = null;
  private steps = 0;
  private statusTimer = 0;
  private prompt: string | null = null;
  private status: ExploreStatus = {
    phase: 'loading',
    progress: 0,
    message: 'Loading the 3D city',
    mode: 'walking',
    camera: 'third',
    prompt: null,
    speedKmh: 0,
    branch: 0,
    pointerLocked: false,
    running: false,
    lightBar: false,
    gun: false,
    craft: null,
    lights: false,
    siren: false,
    sirenTone: null,
    aircraft: null,
    altitude: 0,
    throttle: 0,
    airborne: false,
    place: null,
  };
  private look: ExplorerLook;
  private disposed = false;
  private ready = false;
  private readonly onResize = (): void => this.resize();
  /** Quality tier now (see `QUALITY`), and whether it changed since the last frame. */
  private tier = 0;
  private tierChanged = false;
  /** Starts below zero: the first seconds compile shaders and are not a fair measure. */
  private adaptTimer = -3;
  private headroom = 0;
  /** Live WebGL objects on this visit's context (see `countLive`). */
  private readonly gl: { textures: number; buffers: number };
  private lastBranch: -1 | 0 | 1 = 0;

  constructor(options: ExploreOptions) {
    this.options = options;
    this.look = options.look;
    this.renderer = new WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.tier = options.lowQuality ? 2 : 0;
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, QUALITY[this.tier]!.pixelRatio),
    );
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.82;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.gl = countLive(this.renderer.getContext());
    const canvas = this.renderer.domElement;
    canvas.setAttribute('data-testid', 'explore-canvas');
    canvas.setAttribute('aria-label', 'The city in 3D');
    canvas.setAttribute('role', 'img');
    canvas.tabIndex = 0;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    options.container.appendChild(canvas);
    this.camera = new PerspectiveCamera(62, 1, 0.1, 4000);
    this.scene.add(this.world);
    this.input = new ExploreInput(canvas);
    this.library = new ModelLibrary(options.base, this.renderer);
    window.addEventListener('resize', this.onResize);
    this.resize();
  }

  private setStatus(patch: Partial<ExploreStatus>): void {
    this.status = { ...this.status, ...patch };
    this.options.host.status(this.status);
  }

  private resize(): void {
    const { container } = this.options;
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Loads everything and starts the loop. */
  async start(): Promise<void> {
    try {
      await this.load();
      if (this.disposed) return;
      this.ready = true;
      this.setStatus({ phase: 'running', progress: 1, message: '' });
      this.running = true;
      this.lastTime = performance.now();
      requestAnimationFrame(this.loop);
    } catch (error) {
      console.error(error);
      if (!this.disposed)
        this.setStatus({
          phase: 'failed',
          message: `Explore could not load: ${error instanceof Error ? error.message : String(error)}`,
        });
    }
  }

  private async load(): Promise<void> {
    const { tiles, season, base } = this.options;
    const response = await fetch(`${base}manifest.json`);
    if (!response.ok) throw new Error(`the 3D models are missing (${response.status})`);
    // The Airport's fuel tanker and baggage tug are cut out of its model to be driven.
    // So are the vehicles other Buildings have modelled in (a hangar's tug, a horsebox...).
    const manifest = withBakedVehicles(withAirportVehicles(parseManifest(await response.json())));
    this.manifest = manifest;
    if (this.disposed) return;
    const airport = manifest.models.get(AIRPORT_FRAME);
    if (airport) {
      const derived = AIRPORT_VEHICLES.map((v) => airportVehicleFile(v.model));
      this.library.addSplit(airport.file, derived, (root) => splitAirport(root));
      if (airport.lod) this.library.addSplit(airport.lod, [], (root) => splitAirport(root, false));
    }
    for (const [file, vehicles] of bakedVehiclesByFile(manifest)) {
      this.library.addSplit(
        file,
        vehicles.filter((v) => !v.replaced).map((v) => bakedVehicleFile(v.model)),
        (root) => {
          // A lake's water (where its boats float) is kept before the model is merged.
          if (vehicles.some((v) => afloat(vehicleKind(v.model))))
            this.lakeModels.set(file, lakeTriangles(root));
          return splitBakedVehicles(root, vehicles);
        },
      );
      const lod = [...manifest.models.values()].find((e) => e.file === file)?.lod;
      if (lod) this.library.addSplit(lod, [], (root) => splitBakedVehicles(root, vehicles, false));
    }
    // A venue whose boats stand at it (the watersports lake's jet skis and speedboats) keeps its
    // lake's water for them to float on, as the boating lake does.
    const baked = bakedVehiclesByFile(manifest);
    for (const entry of manifest.models.values())
      if (!baked.has(entry.file) && entry.props?.some((p) => afloat(vehicleKind(p.model)))) {
        const file = entry.file;
        this.library.addSplit(file, [], (root) => {
          this.lakeModels.set(file, lakeTriangles(root));
          return new Map();
        });
      }

    const city = new City3D(tiles);
    this.city = city;
    this.placements = cityPlacements(city, season);
    for (const p of this.placements) if (p.kind === 'building') this.buildingAt.set(p.tile, p);
    this.sites = this.placements.flatMap((p) => {
      const entry = p.kind === 'building' ? manifest.models.get(p.frame) : undefined;
      return entry ? [buildingSite(p, entry)] : [];
    });
    this.named = this.placements.flatMap((p) => {
      const entry = p.kind === 'building' ? manifest.models.get(p.frame) : undefined;
      return entry && p.frame.startsWith('buildings/')
        ? [{ site: buildingSite(p, entry), name: buildingName(p.frame) }]
        : [];
    });
    this.doors = this.placements.flatMap((p) => {
      const entry = p.kind === 'building' ? manifest.models.get(p.frame) : undefined;
      return entry && interiorKind(p.frame) ? [{ placement: p, site: buildingSite(p, entry) }] : [];
    });
    this.missing = InstanceSet.missing(this.placements, manifest.models);

    // Every file the visit needs: the city's models, the ground, vehicles, trains, the Explorer.
    const frames = new Set(this.placements.map((p) => p.frame));
    const grass = season === 'summer' ? 'grass' : `grass-${season}`;
    for (const f of [
      `terrain/${grass}_l1_1x1_a`,
      `terrain/${grass}_l1_1x1_b`,
      'terrain/water_l1_1x1_a',
      EXPLORE_FRAMES.rock,
    ])
      frames.add(f);
    if (monsterTile(this.options.disasters ?? [])) for (const f of MONSTER_FRAMES) frames.add(f);
    this.movers = buildingMovers(this.placements, manifest.models, this.options.seed);
    this.crowdLooks =
      this.movers.length > 0 ? crowdLooks(manifest.explorer, this.options.seed) : [];
    for (const m of [
      ...PARKED_MODELS.map((p) => p.model),
      ...buildingVehicles(this.placements, manifest.models).map((v) => v.model),
      ...this.movers.flatMap((m) => (m.model ? [m.model] : [])),
      ...TRAFFIC_MODELS.map((t) => t.model),
      ...TRAIN_MODELS,
    ])
      frames.add(vehicleFrame(m));
    // The rides' moving parts.
    for (const f of rideFrames(
      this.placements.flatMap((p) =>
        p.kind === 'building' ? (manifest.models.get(p.frame)?.rides ?? []) : [],
      ),
    ))
      frames.add(f);
    const entries = [...frames]
      .map((f) => manifest.models.get(f))
      .filter((e): e is ModelEntry => !!e);
    let done = 0;
    const total = entries.length + 1;
    const tick = (): void => {
      done += 1;
      this.setStatus({ progress: done / total, message: 'Loading the 3D city' });
    };
    await Promise.all([
      ...entries.map((e) => this.library.loadEntry(e).then(tick)),
      loadLook(manifest.explorer, resolveLook(this.look, manifest.explorer), this.library).then(
        tick,
      ),
      ...this.crowdLooks.map((l) => loadLook(manifest.explorer, l, this.library)),
    ]);
    if (this.disposed) return;
    // The bicycles modelled into Buildings are parked where they stood, to ride.
    const withBikes = this.withBakedBikes(manifest);
    if (withBikes !== manifest) {
      this.manifest = withBikes;
      await Promise.all(
        BAKED_BIKE_MODELS.map((m) => withBikes.models.get(vehicleFrame(m)))
          .filter((e): e is ModelEntry => !!e)
          .map((e) => this.library.loadEntry(e)),
      );
      if (this.disposed) return;
    }
    this.setStatus({ progress: 1, message: 'Building the city' });
    await new Promise((r) => setTimeout(r, 0));
    this.build(this.manifest ?? manifest, city);
  }

  /**
   * The manifest with the bicycles cut out of each loaded Building's model (`bakedCut.ts`) added
   * to its props, so they park where they stood; the same manifest when there are none.
   */
  private withBakedBikes(manifest: Manifest): Manifest {
    let models: Map<string, ModelEntry> | null = null;
    for (const [frame, entry] of manifest.models) {
      if (!frame.startsWith('buildings/')) continue;
      const bikes = this.library.bakedOf(entry.file)?.bikes;
      if (!bikes || bikes.length === 0) continue;
      models ??= new Map(manifest.models);
      models.set(frame, { ...entry, props: [...(entry.props ?? []), ...bikeProps(bikes)] });
    }
    return models ? { ...manifest, models } : manifest;
  }

  private textureOf(frame: string, kind: 'map' | 'normalMap' = 'map'): Texture | null {
    const entry = this.manifest?.models.get(frame);
    const model = entry ? this.library.get(entry.file) : undefined;
    for (const t of model?.body.textured ?? []) {
      const tex = (t.material as MeshStandardMaterial)[kind];
      if (tex) return tex;
    }
    return null;
  }

  private build(manifest: Manifest, city: City3D): void {
    const { season, lowQuality } = this.options;
    const q = QUALITY[this.tier]!;
    const far = q.far;
    this.daylight = createDaylight(
      this.scene,
      this.renderer,
      {
        size: Math.min(q.shadow, this.renderer.capabilities.maxTextureSize >= 8192 ? 4096 : 2048),
        extent: lowQuality ? 50 : 75,
      },
      far,
    );
    if (!lowQuality) {
      this.post = new PostPipeline(this.renderer, this.scene, this.camera);
      const g = GRASS[this.tier];
      this.grass = g ? GrassField.create(city, season, g) : null;
      this.grass?.addTo(this.scene);
    }

    // Lawns and verges on the models take the season, like the ground.
    for (const m of [this.solid, this.clear])
      tintsOf(m).lawnSeason.value.fromArray(LAWN_SEASON[season]);

    // The ground and water.
    const grass = season === 'summer' ? 'grass' : `grass-${season}`;
    const grassA = this.textureOf(`terrain/${grass}_l1_1x1_a`);
    const grassB = this.textureOf(`terrain/${grass}_l1_1x1_b`);
    const tint = {
      spring: 0x86c062,
      summer: 0x7fb65a,
      autumn: 0x9ca554,
      winter: 0xa9b59a,
    }[season];
    this.ground = createGroundMaterial({
      grassA,
      grassB,
      grassColour: new Color(tint).convertSRGBToLinear(),
      rock: this.textureOf(EXPLORE_FRAMES.rock),
      waterNormal: null,
    });
    buildTerrain(city, this.ground, this.world);
    this.water = buildWater(
      city,
      this.textureOf('terrain/water_l1_1x1_a', 'normalMap'),
      this.world,
    );
    this.flooded = floodedTiles(city.tiles);
    this.flood = buildFlood(
      city,
      this.flooded,
      this.textureOf('terrain/water_l1_1x1_a', 'normalMap'),
      this.world,
    );

    // Every placed model, instanced.
    this.instances = new InstanceSet(
      this.placements,
      manifest.models,
      this.library,
      { solid: this.solid, clear: this.clear, zone: this.zoneClear },
      this.world,
      city.width,
      city.height,
    );

    // Traffic lights' and crossings' lamps, lit for each tile's phase.
    this.signals = new SignalLamps(
      this.placements,
      manifest.models,
      (entry) => this.library.get(entry.file),
      crossingTiles(city),
    );
    this.world.add(this.signals.root);
    this.cameras = new SpeedCameraFlashes(
      this.placements,
      manifest.models,
      (entry) => this.library.get(entry.file),
      city.width,
    );
    this.world.add(this.cameras.root);

    // What blocks movement: each solid model's own geometry, trees by their trunks.
    const obstacles = new Obstacles(city.width, city.height, M);
    const footprints = new Map<string, Footprint | null>();
    for (const p of this.placements) {
      // Roads, rails and pavements block nothing where they are flat, but are stood on (on foot).
      if (!p.solid && p.kind !== 'network') continue;
      if (p.kind === 'tree') {
        obstacles.addPost({ x: p.x, z: p.z, r: 0.45 * p.scale + 0.1, ground: p.y, height: 12 });
        continue;
      }
      let fp = footprints.get(p.frame);
      if (fp === undefined) {
        const entry = manifest.models.get(p.frame);
        // The full model, not its distant stand-in: that leaves out fences, railings, bins and
        // posts, which the Explorer would walk through.
        const model = entry
          ? (this.library.get(entry.file) ?? (entry.lod ? this.library.get(entry.lod) : undefined))
          : undefined;
        const size = /_(\d+)x(\d+)_/.exec(p.frame);
        const tris = model ? collisionTriangles(model.body) : null;
        fp = tris
          ? rasterizeFootprint(
              tris.positions,
              null,
              Number(size?.[1] ?? 1) * M,
              Number(size?.[2] ?? 1) * M,
              tris.soft,
            )
          : null;
        footprints.set(p.frame, fp);
      }
      if (fp)
        obstacles.addFootprint({
          footprint: fp,
          x: p.x,
          z: p.z,
          ground: p.y,
          yaw: Math.round(p.yaw / (Math.PI / 2)),
          mask: !p.solid ? 0 : p.walkerOnly ? BLOCK_WALKER : BLOCK_WALKER | BLOCK_VEHICLE,
          floors: p.kind !== 'network' ? true : 'walker',
        });
    }
    const monster = this.monsterModels(manifest, city);
    if (monster)
      obstacles.addPost({ x: monster.x, z: monster.z, r: 3.2, ground: monster.y, height: 16 });
    this.obstacles = obstacles;
    this.move = moveWorldOf(city, obstacles, M, (x, z, y, r, who) =>
      this.hitsVehicle(x, z, y, r, who),
    );
    this.walk = moveWorldOf(
      city,
      obstacles,
      M,
      (x, z, y, r, who) => this.hitsVehicle(x, z, y, r, who),
      'walker',
    );

    // The Explorer.
    const { start } = this.options;
    this.walker = createWalker((start.x + 0.5) * M, (start.y + 0.5) * M, this.walk);
    // Start facing into the map's middle.
    const toMiddle = Math.atan2(
      (city.width * M) / 2 - this.walker.x,
      (city.height * M) / 2 - this.walker.z,
    );
    this.yaw = toMiddle;
    this.walker.facing = toMiddle;
    this.nudgeFree(this.walker);
    this.figure = new ExplorerFigure();
    this.figure.dress(manifest.explorer, resolveLook(this.look, manifest.explorer), this.library);
    this.world.add(this.figure.root);

    // The skate parks' skateboards, scooters and rollerskates, lying ready to take.
    this.gearSpots = placeGear(this.placements);
    if (this.gearSpots.length > 0) {
      for (const g of this.gearSpots) {
        g.y = this.walk?.surfaceAt(g.x, g.z, g.y + 0.3, 0.6)?.y ?? g.y;
      }
      // The skateboard is the Explorer art's own (held in the hand), loaded first.
      void this.library.load(SKATEBOARD_FILE).then(() => {
        if (this.disposed) return;
        this.gearRigs = new GearRigs(this.gearSpots, this.library, this.solid, this.clear);
        this.world.add(this.gearRigs.root);
      });
    }

    // Gates that swing open, hung on their hinges.
    this.gates = placeGates(this.placements, (frame) => {
      const entry = manifest.models.get(frame);
      return entry ? this.library.gatesOf(entry.file) : undefined;
    });
    if (this.gates.length > 0) {
      this.gateRigs = new GateRigs(
        this.gates,
        (g) => {
          const entry = manifest.models.get(g.frame);
          return entry ? this.library.get(entry.file) : undefined;
        },
        this.solid,
        this.clear,
      );
      this.world.add(this.gateRigs.root);
    }

    // The rides: observation wheels, carousels, drop towers, coasters and helter-skelters.
    this.rides = new RideRigs(
      placedRides(this.placements, manifest.models, this.options.seed),
      (frame) => {
        const entry = manifest.models.get(frame);
        return entry ? this.library.get(entry.file) : undefined;
      },
      this.solid,
      this.clear,
    );
    this.world.add(this.rides.root);

    // Parked vehicles, traffic and trains.
    const seed = this.options.seed;
    this.parking = new Parking(
      city,
      seed,
      undefined,
      buildingVehicles(this.placements, manifest.models),
    );
    this.parked = new ParkedVehicles(this.world, this.solid, this.clear);
    this.crowd = new Crowd(
      this.world,
      this.movers,
      this.library,
      manifest.models,
      manifest.explorer,
      this.crowdLooks,
      { solid: this.solid, clear: this.clear },
    );
    this.traffic = new Traffic(city, seed);
    // Level crossing barriers, lowered for trains; traffic stops for them.
    this.crossings = new Crossings(city);
    this.barriers = new CrossingBarriers(this.crossings, city);
    this.world.add(this.barriers.root);
    // Each barrier's post stands on the kerb in everyone's way (its arm only stops traffic).
    for (const c of this.crossings.list)
      for (const b of barriersOf(c))
        obstacles.addPost({
          x: b.x,
          z: b.z,
          r: 0.3,
          ground: city.groundHeight(b.x, b.z),
          height: CROSSING.pivot + 0.8,
        });
    const crossings = this.crossings;
    this.traffic.barriers = (tile) => crossings.state(tile);
    // Passers-by, dressed from the Explorer's art (none when the art has no Figures).
    if (manifest.explorer.figures.length > 0) {
      this.pedestrians = new Pedestrians(city, seed);
      this.pedestrians.budget = PEDESTRIANS.budgets[this.tier]!;
      this.pedMaterials = createPedestrianMaterials();
      // People where the art modelled them standing and sitting at Buildings, living there.
      // Those the art stood in a pool swim there instead.
      const poolsOf = (file: string) =>
        (this.library.watersOf(file) ?? []).filter((w) => waterKindOf('', w.material) === 'swim');
      const placed = placeVisitors(
        this.placements,
        (frame) => {
          const entry = manifest.models.get(frame);
          const pools = entry ? poolsOf(entry.file) : [];
          return entry
            ? this.library
                .bakedOf(entry.file)
                ?.people.filter((b) => b.seat !== null || !inSheets(pools, b.x, b.y, b.z))
            : undefined;
        },
        seed,
      );
      const waters = placeWaters(this.placements, (frame) => {
        const entry = manifest.models.get(frame);
        return entry ? this.library.watersOf(entry.file) : undefined;
      });
      const swimmers = placeSwimmers(
        this.placements,
        (frame) => {
          const entry = manifest.models.get(frame);
          const found = entry ? this.library.bakedOf(entry.file) : undefined;
          if (!entry || !found) return undefined;
          const pools = poolsOf(entry.file);
          const standing = found.people
            .filter((b) => b.seat === null && inSheets(pools, b.x, b.y, b.z))
            .map((b) => ({ x: b.x, y: b.y, z: b.z, yaw: b.yaw, ring: false }));
          return [...found.swimmers, ...standing];
        },
        waters,
        seed,
      );
      this.waterLife = new WaterLife(
        this.world,
        waters,
        swimmers,
        manifest.explorer,
        this.library,
        this.pedMaterials,
        seed,
      );
      // The animals where the art modelled them, the butterflies and the fish in the ponds.
      this.creatures = placeCreatures(
        this.placements,
        (frame) => {
          const entry = manifest.models.get(frame);
          return entry ? this.library.bakedOf(entry.file) : undefined;
        },
        waters,
        seed,
      );
      this.wildRand = randomFrom(seed ^ 0x3a11);
      // The racecourses' races, with the horses and jockeys the art modelled there.
      for (const p of this.placements) {
        if (p.kind !== 'building') continue;
        const entry = manifest.models.get(p.frame);
        const course = entry ? this.library.courseOf(entry.file) : undefined;
        const field = entry
          ? (this.library.bakedOf(entry.file)?.animals ?? []).filter(
              (a) => a.ridden && a.species === 'horse',
            )
          : [];
        if (!course || field.length === 0) continue;
        const coats = ['bay', 'chestnut', 'black', 'grey'];
        const race = new Race(
          placeCourse(course, p),
          field.map((a, k) => ({
            seed: (seed * 31 + p.tile * 17 + k * 7919) >>> 0,
            coat: a.coat ?? coats[k % coats.length]!,
          })),
          seed + p.tile,
        );
        // The gap cut in its outer rail (`scene/railGap.ts`), from model to world metres.
        const gap = entry ? this.library.railGapOf(entry.file) : undefined;
        if (gap)
          race.gap = {
            s: gap.s * p.scale,
            half: gap.half * p.scale,
            from: gap.from * p.scale,
            to: gap.to * p.scale,
          };
        const meeting = new RaceMeeting(race, manifest.explorer, this.library, this.pedMaterials);
        this.meetings.push(meeting);
        this.world.add(meeting.root);
      }
      this.wildlife = new WildlifeLayer(this.creatures, this.waterLife.splashes);
      this.world.add(this.wildlife.root);
      if (this.rides) {
        this.rideRiders = new RideRiders(
          this.rides.rides,
          manifest.explorer,
          this.library,
          this.pedMaterials,
          seed,
        );
        this.world.add(this.rideRiders.root);
      }
      if (placed.visitors.length > 0) {
        this.visitorLife = new VisitorLife(placed);
        this.visitorCrowd = new VisitorCrowd(
          this.world,
          this.visitorLife,
          manifest.explorer,
          this.library,
          this.pedMaterials,
        );
      }
    }
    this.trains = trainsAtStations(city, seed, TRAIN_MODELS, (model) => {
      const entry = manifest.models.get(vehicleFrame(model));
      return (
        entry?.cars ??
        (entry
          ? [
              {
                node: 'body',
                length: Math.max(8, entry.bounds[1][0] - entry.bounds[0][0]),
                bogies: [3, -3],
              },
            ]
          : [])
      );
    });
    for (const t of this.trains) {
      const entry = manifest.models.get(vehicleFrame(t.model));
      const model = entry ? this.library.get(entry.file) : undefined;
      if (!model) continue;
      const rig = new TrainRig(
        model,
        t.cars.map((c) => c.node),
        this.solid,
        this.clear,
        entry?.lod ? this.library.get(entry.lod) : undefined,
      );
      rig.pose(t.carPoses());
      this.world.add(rig.root);
      this.trainRigs.set(t.id, rig);
    }
    this.refreshCars();
    this.refreshParking(true);

    // Smoke, fire, sparks and the chaos monster.
    const sources = effectSources(city, (lot) => this.buildingShape(manifest, lot));
    this.fires = sources.filter((s) => s.kind === 'fire');
    this.effects = new EffectsRig(this.world, sources, seed, monster, {
      solid: this.solid,
      clear: this.clear,
    });
    this.updateCamera(0);
    this.instances.update(
      this.camera,
      this.camera.position,
      this.yaw,
      this.pitch,
      { near: q.near, far },
      true,
    );
  }

  /** A Building's chimney tops and height in the world, from its model (null when not loaded). */
  private buildingShape(
    manifest: Manifest,
    lot: number,
  ): { chimneys: { x: number; y: number; z: number }[]; height: number } | null {
    const p = this.buildingAt.get(lot);
    if (!p) return null;
    const entry = manifest.models.get(p.frame);
    const model = entry ? this.library.get(entry.file) : undefined;
    if (!entry || !model) return null;
    const matrix = placementMatrix(p, entry);
    const v = new Vector3();
    const chimneys = chimneyTops(partPositions(model.body)).map((c) => {
      v.set(c.x, c.y, c.z).applyMatrix4(matrix);
      return { x: v.x, y: v.y, z: v.z };
    });
    return {
      chimneys,
      height: (entry.bounds[1][1] - Math.min(0, entry.bounds[0][1])) * p.scale * p.sy,
    };
  }

  /** The chaos monster's two frames and where it stands, when it is out. */
  private monsterModels(manifest: Manifest, city: City3D): MonsterModels | null {
    const tile = monsterTile(this.options.disasters ?? []);
    if (!tile) return null;
    const frames = MONSTER_FRAMES.map((f) => {
      const entry = manifest.models.get(f);
      const model = entry ? this.library.get(entry.file) : undefined;
      return model ? { model, entry } : null;
    }).filter((f): f is NonNullable<typeof f> => f !== null);
    if (frames.length === 0) return null;
    const x = (tile.x + 0.5) * M;
    const z = (tile.y + 0.5) * M;
    // Facing where the Explorer starts, so it is seen face on.
    const { start } = this.options;
    const yaw = Math.atan2((start.x + 0.5) * M - x, (start.y + 0.5) * M - z);
    return { frames, x, y: city.groundHeight(x, z), z, yaw };
  }

  /** If the start spot is inside something, steps out to the nearest free spot. */
  private nudgeFree(w: WalkerState): void {
    if (!this.walk || standAt(this.walk, w.x, w.z, w.y + 0.5)) return;
    const free = freeSpotNear(this.walk, w.x, w.z, w.y, M * 1.5);
    if (!free) return;
    w.x = free.x;
    w.z = free.z;
    w.y = free.y;
  }

  /**
   * Whether a point is inside a vehicle (parked, in traffic, left loose, a train car) or, for a
   * vehicle and unless `people` is false, a pedestrian who is shown. Pedestrians never block the
   * Explorer on foot: they make way instead, so the two can never stand each other off.
   */
  private hitsVehicle(
    x: number,
    z: number,
    y: number,
    r: number,
    who: 'walker' | 'vehicle',
    people = true,
  ): boolean {
    // A shut gate stands in everyone's way, as the fence does.
    for (const g of this.gates) if (gateBlocks(g, x, z, y, r)) return true;
    const inBox = (
      vx: number,
      vz: number,
      vy: number,
      yaw: number,
      len: number,
      wid: number,
    ): boolean => {
      if (Math.abs(vy - y) > 2.5) return false;
      const dx = x - vx;
      const dz = z - vz;
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const along = dx * fx + dz * fz;
      const across = -dx * fz + dz * fx;
      return Math.abs(along) <= len / 2 + r && Math.abs(across) <= wid / 2 + r;
    };
    const city = this.city;
    for (const v of this.parkedList) {
      const spec = this.specOf(v.model);
      const vy = v.y ?? (city ? city.groundHeight(v.x, v.z) : 0);
      if (inBox(v.x, v.z, vy, v.yaw, spec.length, spec.width)) return true;
    }
    for (const v of this.traffic?.vehicles ?? [])
      if (inBox(v.x, v.z, v.y, v.yaw, v.length, v.width)) return true;
    for (const l of this.loose) {
      if (this.driving?.state === l.state) continue;
      if (inBox(l.state.x, l.state.z, l.state.y, l.state.yaw, l.spec.length, l.spec.width))
        return true;
    }
    // Towed carts (the player's vehicle never runs into its own).
    for (const [state, towed] of this.towed) {
      if (who === 'vehicle' && this.driving?.state === state) continue;
      for (const c of towed.carts) {
        const s = c.state;
        const spec = this.specOf(c.spec.model);
        if (inBox(s.x, s.z, s.y, s.yaw, spec.length, spec.width)) return true;
      }
    }
    if (who === 'walker' || this.mode !== 'train')
      for (const c of this.carBoxes) if (inBox(c.x, c.z, c.y, c.yaw, c.length, 3)) return true;
    // A lowered level crossing barrier stops a vehicle (people on foot can still step round it).
    if (who === 'vehicle' && this.crossings)
      for (const c of this.crossings.list) {
        if (c.down < 0.6 || Math.hypot(c.x - x, c.z - z) > CROSSING.barrier + CROSSING.kerb + r)
          continue;
        for (const b of barriersOf(c)) {
          const mid = CROSSING.arm / 2;
          if (
            inBox(b.x + b.ax * mid, b.z + b.az * mid, y, Math.atan2(b.ax, b.az), CROSSING.arm, 0.2)
          )
            return true;
        }
      }
    if (people && who === 'vehicle')
      for (const p of this.pedestrians?.people ?? [])
        if (
          this.pedBodies.has(p.id) &&
          Math.abs(p.y - y) < 2 &&
          Math.hypot(p.x - x, p.z - z) < r + PEDESTRIANS.radius
        )
          return true;
    // Visitors drawn at Buildings stand in vehicles' way; the Explorer on foot squeezes past, as
    // past a Pedestrian (one standing on a garden's narrow bridge must not shut it).
    if (people && who === 'vehicle' && this.visitorLife && this.visitorCrowd)
      for (const v of this.visitorLife.visitors)
        if (
          Math.abs(v.x - x) < r + 0.6 &&
          Math.abs(v.z - z) < r + 0.6 &&
          Math.abs(v.y - y) < 2 &&
          Math.hypot(v.x - x, v.z - z) < r + VISITORS.radius &&
          this.visitorCrowd.shown(v.id)
        )
          return true;
    return false;
  }

  /** What pedestrians walk in: the movement world, and everything but each other in their way. */
  private pedestrianWorld(): PedestrianWorld | null {
    const move = this.walk;
    const obstacles = this.obstacles;
    if (!move || !obstacles) return null;
    return {
      surfaceAt: (x, z, y, climb) => move.surfaceAt(x, z, y, climb),
      blocked: (x, z, y, r) => {
        if (obstacles.hits(x, z, y, r, 'walker') || this.hitsVehicle(x, z, y, r, 'walker', false))
          return true;
        const w = this.walker;
        if (this.mode === 'walking' && w && Math.hypot(w.x - x, w.z - z) < r + 0.8) return true;
        const d = this.driving;
        if (d && !d.flight?.airborne) {
          const s = d.state;
          const fx = Math.sin(s.yaw);
          const fz = Math.cos(s.yaw);
          const along = (x - s.x) * fx + (z - s.z) * fz;
          const side = -(x - s.x) * fz + (z - s.z) * fx;
          if (Math.abs(along) <= d.spec.length / 2 + r && Math.abs(side) <= d.spec.width / 2 + r)
            return true;
        }
        return false;
      },
    };
  }

  /**
   * Walks the pedestrians, loads the art of new ones in the background (they appear once it is
   * there; one body is built a frame, so arrivals never stall a frame), poses the bodies and lets
   * those far away go.
   */
  private updatePedestrians(dt: number): void {
    const peds = this.pedestrians;
    const world = this.pedestrianWorld();
    const manifest = this.manifest;
    const materials = this.pedMaterials;
    if (!peds || !world || !manifest || !materials) return;
    const eye = this.camera.position;
    const forward = this.camera.getWorldDirection(new Vector3());
    const flat = Math.hypot(forward.x, forward.z) || 1;
    peds.update(
      dt,
      { x: eye.x, z: eye.z, fx: forward.x / flat, fz: forward.z / flat },
      world,
      this.traffic?.vehicles ?? [],
    );
    const art = manifest.explorer;
    const alive = new Map(peds.people.map((p) => [p.id, p]));
    // Build at most one waiting body.
    while (this.pedReady.length > 0) {
      const id = this.pedReady.shift()!;
      const p = alive.get(id);
      if (!p || this.pedBodies.has(id)) continue;
      const look = resolveLook(pedestrianLook(art, seeded(p.seed)), art);
      const body = PedestrianBody.create(
        art,
        look,
        this.library,
        materials,
        (p.seed % 1000) / 1000,
      );
      if (!body) peds.remove(id);
      else {
        this.world.add(body.root);
        this.pedBodies.set(id, body);
      }
      break;
    }
    for (const p of peds.people) {
      const body = this.pedBodies.get(p.id);
      if (!body) {
        if (!this.pedLoading.has(p.id)) {
          this.pedLoading.add(p.id);
          const look = resolveLook(pedestrianLook(art, seeded(p.seed)), art);
          void loadLook(art, look, this.library).then(() => {
            this.pedLoading.delete(p.id);
            if (!this.disposed) this.pedReady.push(p.id);
          });
        }
        continue;
      }
      body.root.position.set(p.x, p.y, p.z);
      body.root.rotation.y = p.yaw;
      body.animate(p.moved, p.speed);
      body.shadows = Math.hypot(p.x - eye.x, p.z - eye.z) < 40;
    }
    for (const [id, body] of this.pedBodies)
      if (!alive.has(id)) {
        body.dispose();
        this.pedBodies.delete(id);
      }
  }

  /** Moves the Visitors on and draws the nearest of them. */
  private updateVisitors(dt: number): void {
    const life = this.visitorLife;
    if (!life || !this.visitorCrowd || !this.move) return;
    const explorer = this.mode === 'walking' && this.walker ? this.walker : null;
    // A stroll keeps to where the Explorer could stand (clear of walls, fences and parked cars).
    const obstacles = this.obstacles;
    const inside = this.inside;
    if (inside) {
      life.step(
        dt,
        explorer,
        (x, z) =>
          !interiorHits(inside.plan, x - inside.origin.x, z - inside.origin.z, 0.3) &&
          // Off the stands' steps (people stroll on the flat).
          floorAt(inside.plan, x - inside.origin.x, z - inside.origin.z) === 0,
      );
      this.visitorCrowd.update(this.elapsed, this.focus(), VISITOR_CAP[this.tier] ?? 0);
      inside.room.update(this.elapsed, this.options.reducedMotion?.() ?? false);
      return;
    }
    life.step(dt, explorer, (x, z) => {
      const y = this.city?.groundHeight(x, z) ?? 0;
      // Walls, fences and vehicles, but not the visitors themselves.
      return (
        !obstacles?.hits(x, z, y + 0.05, 0.3, 'walker') &&
        !this.hitsVehicle(x, z, y + 0.05, 0.3, 'walker', false) &&
        (this.waterLife?.walkable(x, z, obstacles?.floorAt(x, z, y + 0.3, 0.6, 'walker') ?? y) ??
          true)
      );
    });
    this.visitorCrowd.update(this.elapsed, this.focus(), VISITOR_CAP[this.tier] ?? 0);
  }

  private visitorDebug(): ExploreDebug['visitors'] {
    const life = this.visitorLife;
    const acts: Record<string, number> = {};
    for (const v of life?.visitors ?? []) acts[v.act] = (acts[v.act] ?? 0) + 1;
    const queue = life?.groups.find((g) => g.kind === 'queue');
    return {
      total: life?.visitors.length ?? 0,
      drawn: this.visitorCrowd?.drawn ?? 0,
      walking: life?.walking ?? 0,
      queues: life?.groups.filter((g) => g.kind === 'queue').length ?? 0,
      queueFront: queue ? { x: queue.places[0]!.x, z: queue.places[0]!.z } : null,
      acts,
      said: this.said,
    };
  }

  /** The Visitor the Explorer could chat with (close by, on foot), if any. */
  private visitorNear(): ReturnType<VisitorLife['nearest']> {
    if (this.mode !== 'walking' || !this.walker || !this.visitorLife || !this.visitorCrowd)
      return null;
    const v = this.visitorLife.nearest(this.walker.x, this.walker.z, VISITORS.chat);
    return v && this.visitorCrowd.shown(v.id) ? v : null;
  }

  /**
   * The lakes' water out in the city (world x, z), placed as each lake model loads (before the
   * model is merged, so after the city is built).
   */
  private get lakes(): typeof this.placedLakes {
    if (this.lakesFrom === this.lakeModels.size) return this.placedLakes;
    this.lakesFrom = this.lakeModels.size;
    this.placedLakes = this.placements.flatMap((p) => {
      const entry = p.kind === 'building' ? this.manifest?.models.get(p.frame) : undefined;
      const model = entry ? this.lakeModels.get(entry.file) : undefined;
      if (!model || model.length === 0) return [];
      // Placed as the Building's props are: about the pivot, scaled, then turned.
      const c = Math.cos(p.yaw);
      const sn = Math.sin(p.yaw);
      const tris = new Float32Array(model.length);
      let x0 = Infinity;
      let z0 = Infinity;
      let x1 = -Infinity;
      let z1 = -Infinity;
      for (let k = 0; k < model.length; k += 2) {
        const lx = (model[k]! - p.pivot[0]) * p.scale;
        const lz = (model[k + 1]! - p.pivot[1]) * p.scale;
        const x = p.x + lx * c + lz * sn;
        const z = p.z - lx * sn + lz * c;
        tris[k] = x;
        tris[k + 1] = z;
        x0 = Math.min(x0, x);
        z0 = Math.min(z0, z);
        x1 = Math.max(x1, x);
        z1 = Math.max(z1, z);
      }
      return [{ tris, y: p.y + LAKE_WATER * p.scale * p.sy, x0, z0, x1, z1 }];
    });
    return this.placedLakes;
  }

  /** The lake whose water is at (x, z), if any. */
  private lakeAt(x: number, z: number): (typeof this.lakes)[number] | null {
    for (const lake of this.lakes) {
      if (x < lake.x0 || x > lake.x1 || z < lake.z0 || z > lake.z1) continue;
      const t = lake.tris;
      for (let k = 0; k < t.length; k += 6) {
        const ax = t[k]!;
        const az = t[k + 1]!;
        const bx = t[k + 2]!;
        const bz = t[k + 3]!;
        const cx = t[k + 4]!;
        const cz = t[k + 5]!;
        const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz);
        const d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz);
        const d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
        const neg = d1 < 0 || d2 < 0 || d3 < 0;
        const pos = d1 > 0 || d2 > 0 || d3 > 0;
        if (!(neg && pos)) return lake;
      }
    }
    return null;
  }

  /** What a boat moves in: afloat only on a lake's water, round everything else on it. */
  private get lakeWorld(): MoveWorld | null {
    const move = this.move;
    if (!move) return null;
    return {
      sizeX: move.sizeX,
      sizeZ: move.sizeZ,
      surfaceAt: (x, z) => {
        const lake = this.lakeAt(x, z);
        return lake ? { kind: 'deck', y: lake.y, network: null } : null;
      },
      hits: (x, z, y, r, who) => this.hitsVehicle(x, z, y, r, who),
    };
  }

  /** The world a vehicle moves in: a boat's lake, or the city. */
  private worldFor(model: string): MoveWorld | null {
    return afloat(vehicleKind(model)) ? this.lakeWorld : this.move;
  }

  /**
   * The Building whose wall the Explorer on foot is up against, facing, and which has a room
   * inside; null when there is none (or they are inside already).
   */
  private doorNear(): { placement: Placement; site: Site } | null {
    const w = this.walker;
    const move = this.move;
    if (this.inside || this.mode !== 'walking' || !w || !move) return null;
    const fx = Math.sin(w.facing);
    const fz = Math.cos(w.facing);
    for (const d of this.doors) {
      if (siteGap(d.site, w.x, w.z) > 1.2) continue;
      // Just ahead is the Building's own ground, and something solid: its wall.
      for (const reach of [0.55, 0.9, 1.3]) {
        const x = w.x + fx * reach;
        const z = w.z + fz * reach;
        if (x < d.site.x0 || x > d.site.x1 || z < d.site.z0 || z > d.site.z1) continue;
        if (move.hits(x, z, w.y + 0.6, 0.15, 'walker')) return d;
      }
    }
    return null;
  }

  /** Goes into a Building: its room is built far off the map, and the city put out of sight. */
  private goInside(door: { placement: Placement; site: Site }): void {
    const w = this.walker;
    const city = this.city;
    const manifest = this.manifest;
    if (!w || !city || !manifest) return;
    const p = door.placement;
    const seed = (Math.imul(p.tile + 1, 0x9e3779b1) ^ this.options.seed) >>> 0;
    const plan = planInterior(p.frame, seed);
    if (!plan) return;
    // Far past the map's corner, where nothing of the city is; an observation gallery is up its
    // tower instead, the city all round below.
    let origin = { x: city.width * M + 600, z: city.height * M + 600 };
    let lift = 0;
    if (plan.view) {
      const s = door.site;
      origin = { x: (s.x0 + s.x1) / 2 - plan.width / 2, z: (s.z0 + s.z1) / 2 - plan.depth / 2 };
      const top = manifest.models.get(p.frame)?.bounds[1][1] ?? 40;
      lift = p.y + top * p.scale * p.sy + 2.5;
    }
    const room = buildInterior(
      plan,
      origin,
      seed,
      this.pedMaterials && manifest.explorer.figures.length > 0
        ? { art: manifest.explorer, library: this.library, materials: this.pedMaterials }
        : undefined,
    );
    room.root.position.y = lift;
    this.scene.add(room.root);
    const people = new Group();
    people.name = 'interior-people';
    this.scene.add(people);
    const sun = this.daylight?.sun.intensity ?? 0;
    const fill = this.daylight?.fill.intensity ?? 0;
    const fog = (this.scene.fog as { density?: number } | null)?.density ?? 0;
    this.inside = {
      plan,
      room,
      origin,
      lift,
      people,
      outside: {
        x: w.x,
        y: w.y,
        z: w.z,
        facing: w.facing,
        yaw: this.yaw,
        life: this.visitorLife,
        crowd: this.visitorCrowd,
        sun,
        fill,
        fog,
        environment: this.scene.environmentIntensity,
      },
    };
    // The room's own people, who live as the visitors outside do (no queues indoors).
    this.visitorLife = null;
    this.visitorCrowd = null;
    if (this.pedMaterials && manifest.explorer) {
      const placed = placeVisitors(
        [{ ...p, x: origin.x, y: lift, z: origin.z, yaw: 0, pivot: [0, 0], scale: 1, sy: 1 }],
        () => plan.people,
        seed,
        { queues: false, mood: plan.mood },
      );
      this.visitorLife = new VisitorLife(placed);
      this.visitorCrowd = new VisitorCrowd(
        people,
        this.visitorLife,
        manifest.explorer,
        this.library,
        this.pedMaterials,
        true,
      );
    }
    // The city out of sight and its sun shut out; the room's lamps light it. Up a tower the city
    // stays in view, and a stadium is open to the sky.
    this.world.visible = plan.view === true;
    if (this.figure) this.scene.add(this.figure.root);
    if (this.daylight && !plan.view && !plan.open) {
      this.daylight.sun.intensity = 0;
      this.daylight.fill.intensity = 0;
    }
    if (!plan.view) {
      if (this.scene.fog && 'density' in this.scene.fog) this.scene.fog.density = 0;
      if (!plan.open) this.scene.environmentIntensity = 0.16;
    }
    // In through the door, facing into the room.
    w.x = origin.x + plan.door.x;
    w.z = origin.z + 2.4;
    w.y = lift;
    w.vx = 0;
    w.vz = 0;
    w.vy = 0;
    w.facing = 0;
    w.surface = 'deck';
    this.yaw = 0;
    this.pitch = -0.12;
    this.distance = Math.min(this.distance, 3.2);
    this.doing = null;
    this.said = null;
    this.flashedText = `Inside the ${plan.name}`;
    this.flashedUntil = this.elapsed + 2.5;
  }

  /** Back out of the door to where the Explorer stood, the city as it was. */
  private goOutside(): void {
    const inside = this.inside;
    const w = this.walker;
    if (!inside || !w) return;
    const o = inside.outside;
    this.visitorCrowd?.dispose();
    this.visitorLife = o.life;
    this.visitorCrowd = o.crowd;
    inside.room.dispose();
    inside.people.removeFromParent();
    this.inside = null;
    this.skate = null;
    this.doing = null;
    this.said = null;
    this.world.visible = true;
    if (this.figure) this.world.add(this.figure.root);
    if (this.daylight) {
      this.daylight.sun.intensity = o.sun;
      this.daylight.fill.intensity = o.fill;
    }
    if (this.scene.fog && 'density' in this.scene.fog) this.scene.fog.density = o.fog;
    this.scene.environmentIntensity = o.environment;
    // A step back from the wall, facing away from it.
    const back = o.facing + Math.PI;
    w.x = o.x + Math.sin(back) * 0.25;
    w.z = o.z + Math.cos(back) * 0.25;
    w.y = o.y;
    w.vx = 0;
    w.vz = 0;
    w.vy = 0;
    w.facing = back;
    w.surface = 'ground';
    this.nudgeFree(w);
    this.yaw = back;
    this.pitch = -0.1;
  }

  /** The rink's ice under the Explorer, if they are on it. */
  private iceUnder(): Ice | null {
    const inside = this.inside;
    const w = this.walker;
    const show = inside?.plan.show;
    if (!inside || !w || show?.kind !== 'skating') return null;
    return onIce(show.ice, w.x - inside.origin.x, w.z - inside.origin.z) ? show.ice : null;
  }

  /** The room inside: what walks in it bumps into its walls, furniture and people. */
  private interiorHits(x: number, z: number, y: number, r: number): boolean {
    const inside = this.inside;
    if (!inside) return false;
    if (interiorHits(inside.plan, x - inside.origin.x, z - inside.origin.z, r)) return true;
    return this.hitsVehicle(x, z, y, r, 'walker');
  }

  /** The room's walking world, for the Explorer inside. */
  private get interiorMove(): MoveWorld | null {
    const inside = this.inside;
    if (!inside) return null;
    const { origin, plan } = inside;
    return {
      sizeX: origin.x + plan.width + 10,
      sizeZ: origin.z + plan.depth + 10,
      // The floor, or a stand's step: those too high to step up are walls.
      surfaceAt: (x, z, y, climb) => {
        const h = inside.lift + floorAt(plan, x - origin.x, z - origin.z);
        return h > y + climb ? null : { kind: 'deck', y: h, network: null };
      },
      hits: (x, z, y, r) => this.interiorHits(x, z, y, r),
    };
  }

  /** The spot inside the Explorer could use now (a seat, the bar, the door), if any. */
  private spotNear(): Spot | null {
    const inside = this.inside;
    const w = this.walker;
    if (!inside || !w || this.mode !== 'walking') return null;
    const life = this.visitorLife;
    // A seat someone else is sitting in is taken.
    const taken = (s: Spot): boolean =>
      s.kind === 'sit' &&
      !!life?.visitors.some(
        (v) =>
          v.seat !== null &&
          Math.hypot(v.x - inside.origin.x - s.x, v.z - inside.origin.z - s.z) < 0.3,
      );
    return spotAt(inside.plan, w.x - inside.origin.x, w.z - inside.origin.z, taken);
  }

  /** Uses a spot inside: sits, dances, plays; buys or looks (and is told about it); or leaves. */
  private useSpot(spot: Spot): void {
    if (spot.kind === 'exit') return this.goOutside();
    if (spot.line) {
      this.said = spot.line;
      this.saidUntil = this.elapsed + VISITORS.chatLength;
    }
    if (spot.kind === 'buy' || spot.kind === 'look') return;
    this.doing = { spot, since: this.elapsed };
    const inside = this.inside;
    const w = this.walker;
    if (spot.kind === 'sit' && spot.seat && inside && w) {
      w.x = inside.origin.x + spot.x;
      w.z = inside.origin.z + spot.z;
      w.y = inside.lift + floorAt(inside.plan, spot.x, spot.z);
      w.facing = spot.seat.yaw;
      this.yaw = spot.seat.yaw;
    }
  }

  /** The act the Explorer's body takes for what they are doing at a spot. */
  private doingAct(): Act {
    switch (this.doing?.spot.kind) {
      case 'dance':
        return 'dance';
      case 'exercise':
        return this.doing.spot.label.includes('treadmill') ? 'walk' : 'stretch';
      case 'play':
        return 'play';
      default:
        return 'still';
    }
  }

  /** Poses the Explorer at their spot inside: seated, dancing, playing or working out. */
  private poseDoing(): boolean {
    const figure = this.figure;
    const w = this.walker;
    const doing = this.doing;
    if (!figure || !w || !doing || this.mode !== 'walking') return false;
    const seat = doing.spot.seat;
    const body: Visitor = {
      id: 0,
      tile: 0,
      mood: 'calm',
      role: 'solo',
      home: { x: w.x, y: w.y, z: w.z },
      homeYaw: w.facing,
      scale: 1,
      seat: seat ? seat.height : null,
      seed: 4242,
      group: -1,
      x: w.x,
      y: w.y,
      z: w.z,
      yaw: w.facing,
      speed: 0,
      moved: 0,
      act: this.doingAct(),
      actTime: this.elapsed - doing.since,
      actLength: 1e9,
      target: null,
      headYaw: 0,
      waveCooldown: 0,
      chatting: 0,
    };
    figure.root.visible = this.cameraMode === 'third';
    figure.root.rotation.set(0, w.facing, 0);
    if (seat) {
      const r = ridePose(seatRide(seat.height), figure.buildEntry, 0);
      figure.root.position.set(w.x, w.y + r.z, w.z);
      figure.ride(visitorPose(body, this.elapsed, r.pose));
      return true;
    }
    figure.root.position.set(w.x, w.y, w.z);
    if (body.act === 'walk') {
      // On the treadmill: walking on the spot.
      figure.animate(1.6 * (1 / 60), 1.6);
      return true;
    }
    figure.ride(visitorPose(body, this.elapsed));
    return true;
  }

  /** Poses every train's cars, and keeps their boxes for collisions. */
  private refreshCars(): void {
    const boxes: typeof this.carBoxes = [];
    for (const t of this.trains) {
      const poses = t.carPoses();
      this.trainRigs.get(t.id)?.pose(poses);
      poses.forEach((p, k) => boxes.push({ ...p, length: t.cars[k]!.length }));
    }
    this.carBoxes = boxes;
  }

  /** Whether a vehicle model has blue lights (a police car, ambulance or fire engine). */
  private hasBeacons(model: string): boolean {
    const entry = this.manifest?.models.get(vehicleFrame(model));
    const prepared = entry ? this.library.get(entry.file) : undefined;
    return (prepared?.beacons?.length ?? 0) > 0;
  }

  private specOf(model: string): VehicleSpec {
    return specFor(model, this.manifest?.models.get(vehicleFrame(model)));
  }

  private refreshParking(force = false): void {
    if (!this.parking || !this.parked || !this.walker || !this.city) return;
    const at = this.focus();
    const { added, removed } = this.parking.update(at.x, at.z);
    if (!force && added.length === 0 && removed.length === 0) return;
    this.parkedList = [...this.parking.vehicles];
    const city = this.city;
    this.parked.set(
      this.parkedList.map((v) => {
        // At a Building it stands on the slab; at the kerb, half up on the pavement.
        if (v.y !== undefined) return { ...v, y: v.y + 0.02, roll: 0 };
        const tilt = kerbsideTilt(this.specOf(v.model).width);
        return { ...v, y: city.groundHeight(v.x, v.z) + 0.02 + tilt.lift, roll: tilt.roll };
      }),
      this.library,
      this.manifest!.models,
      this.camera.position,
    );
  }

  /** The point the world is centred on: the Explorer, or what they are driving. */
  private focus(): { x: number; y: number; z: number } {
    if (this.driving) return this.driving.state;
    if (this.riding) {
      const p = this.riding.carPoses()[0]!;
      return { x: p.x, y: p.y, z: p.z };
    }
    const r = this.riderWorld();
    if (r) return r.at;
    return this.walker!;
  }

  /** Where the Explorer is on their ride, in the world: seat, turn, and eyes along `up`. */
  private riderWorld(): {
    at: Vector3;
    turn: Quaternion;
    up: Vector3;
    eye: Vector3;
    pose: RiderPose;
  } | null {
    const r = this.onRide;
    const pose = r?.state.rider();
    if (!r || !pose) return null;
    const at = rideToWorld(r, pose.at);
    const turn = r.turn.clone().multiply(pose.turn);
    const up = new Vector3(0, 1, 0).applyQuaternion(turn);
    return { at, turn, up, eye: at.clone().addScaledVector(up, pose.eye), pose };
  }

  private readonly loop = (now: number): void => {
    if (!this.running || this.disposed) return;
    requestAnimationFrame(this.loop);
    const elapsed = (now - this.lastTime) / 1000;
    const dt = Math.min(elapsed, MAX_FRAME);
    this.lastTime = now;
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 120) this.frameTimes.shift();
    if (this.frozen) return;
    // Every update sees at most MAX_FRAME; with `keepTime` a slow frame runs several of them.
    let left = this.options.keepTime ? Math.min(elapsed, KEEP_TIME_MAX) : dt;
    do {
      const slice = Math.min(left, MAX_FRAME);
      this.update(slice);
      left -= slice;
    } while (left > 1e-6 && this.running && !this.disposed && !this.frozen);
    if (this.grass) {
      const g = GRASS[this.tier];
      this.grass.mesh.visible = !!g;
      if (g) {
        this.grass.configure(g);
        this.grass.update(this.camera.position, this.elapsed);
      }
    }
    if (this.post && this.tier <= 1) this.post.render();
    else this.renderer.render(this.scene, this.camera);
  };

  private update(dt: number): void {
    const intents = this.input.read(dt);
    this.elapsed += dt;
    if (intents.exit) {
      this.options.host.exit(this.endTile());
      return;
    }
    if (intents.panel) {
      this.options.host.openPanel();
      return;
    }
    if (intents.camera) this.cameraMode = this.cameraMode === 'third' ? 'first' : 'third';
    if (intents.zoom !== 0) {
      const [lo, hi] =
        CAMERA.distance[
          this.mode === 'walking'
            ? 'walk'
            : this.mode === 'driving'
              ? 'drive'
              : this.mode === 'flying'
                ? 'fly'
                : this.mode === 'ride'
                  ? 'ride'
                  : 'train'
        ];
      this.distance = Math.min(hi, Math.max(lo, this.distance * (1 + intents.zoom * 0.12)));
    }
    // When driving, the left and right arrows steer the vehicle; the camera follows it round.
    this.yaw -=
      intents.lookYaw + (this.mode === 'driving' || this.mode === 'flying' ? 0 : intents.keyYaw);
    this.pitch = Math.min(
      CAMERA.maxPitch,
      Math.max(CAMERA.minPitch, this.pitch + intents.lookPitch),
    );
    if (intents.use) this.use();
    if (this.driving && this.driving.rig.hasLights) {
      if (intents.lights) this.beacons = toggleBeacons(this.beacons, 'lights');
      if (intents.siren) this.beacons = toggleBeacons(this.beacons, 'siren');
    }

    const before = { ...this.focus() };
    this.step.advance(dt, (h) => this.simulate(intents, h));
    const after = this.focus();
    const moved = Math.hypot(after.x - before.x, after.z - before.z);

    this.pullCarts();

    // Traffic and trains not being driven.
    const hazards: Hazard[] = [];
    if (this.mode === 'walking' && this.walker)
      hazards.push({ x: this.walker.x, z: this.walker.z, r: 0.5 });
    // An aircraft in the air is no hazard to the traffic under it.
    if (this.driving && !this.driving.flight?.airborne)
      hazards.push({
        x: this.driving.state.x,
        z: this.driving.state.z,
        r: this.driving.spec.length / 2,
      });
    for (const l of this.loose) hazards.push({ x: l.state.x, z: l.state.z, r: l.spec.length / 2 });
    for (const towed of this.towed.values())
      for (const c of towed.carts) hazards.push({ x: c.state.x, z: c.state.z, r: c.spec.tow / 2 });
    // People crossing the road are hazards too; those on the pavement are not.
    for (const h of this.pedestrians?.crossingHazards() ?? []) hazards.push(h);
    // Barriers lower for the trains near a level crossing before the traffic moves.
    this.crossings?.update(dt, this.trains);
    this.traffic?.update(dt, after.x, after.z, hazards);
    this.syncTraffic();
    // The lamps follow the clock the traffic stops by, so cars stop at red.
    this.signals?.update(this.traffic?.clock ?? this.elapsed);
    this.speedCameras();
    this.updatePedestrians(dt);

    // The rides run on; at the end of one the Explorer gets off.
    this.rides?.update(dt);
    if (this.gates.length > 0) {
      const w = this.mode === 'walking' && !this.inside ? this.walker : null;
      stepGates(
        this.gates,
        dt,
        this.crowd?.walkers ?? [],
        w ? { x: w.x, z: w.z, y: w.y, r: WALKER.radius } : null,
      );
      this.gateRigs?.update(this.gates);
    }
    if (this.gearRigs && this.walker)
      this.gearRigs.update(
        this.gearSpots,
        this.gear && this.mode === 'walking' && !this.inside ? this.gear.spot.gear : null,
        { x: this.walker.x, y: this.walker.y, z: this.walker.z, yaw: this.walker.facing },
        this.figure?.root ?? null,
      );
    if (!this.inside) this.rideRiders?.update(this.elapsed, this.focus());
    if (this.onRide?.state.done) this.leaveRide(true);

    // The Explorer's body: walking, on a ride, or riding an open vehicle (a bicycle, a kart...).
    const ride = this.driving ? rideFor(this.driving.model) : null;
    const onRide = this.mode === 'ride' ? this.riderWorld() : null;
    if (onRide && this.ridden) this.ridden.top = Math.max(this.ridden.top, onRide.at.y);
    if (this.figure && onRide) {
      this.figure.root.visible = this.cameraMode === 'third' && !onRide.pose.hidden;
      this.figure.root.quaternion.copy(onRide.turn);
      if (onRide.pose.seat) {
        // Seated: the Figure's root goes where its seat shape puts the hips on the seat.
        const r = ridePose(onRide.pose.seat, this.figure.buildEntry, 0);
        const off = new Vector3(-r.side, r.z, r.f).applyQuaternion(onRide.turn);
        this.figure.root.position.copy(onRide.at).add(off);
        this.figure.ride(r.pose);
      } else {
        this.figure.root.position.copy(onRide.at);
        this.figure.animate(0, 0);
      }
    } else if (this.figure && this.driving && ride) {
      const s = this.driving.state;
      const r = ridePose(ride, this.figure.buildEntry, s.wheelTurn / GEAR);
      // On the seat, pitched and rolled with the vehicle as its rig is.
      const at = riderPlacement(r, s);
      this.figure.root.visible = this.cameraMode === 'third';
      this.figure.root.position.set(at.x, at.y, at.z);
      this.figure.root.rotation.set(at.rx, at.ry, at.rz, 'YXZ');
      this.figure.ride(r.pose);
    } else if (this.doing && this.poseDoing()) {
      // Posed at their spot inside.
    } else if (this.figure && this.walker) {
      const w = this.walker;
      const speed = Math.hypot(w.vx, w.vz);
      this.figure.root.visible = this.mode === 'walking' && this.cameraMode === 'third';
      this.figure.root.position.set(w.x, w.y, w.z);
      this.figure.root.rotation.set(0, w.facing, 0);
      const wet =
        this.mode === 'walking' && !this.inside && !this.mounted
          ? (this.waterLife?.explorer(w.x, w.y, w.z, w.facing, moved, speed, dt, this.elapsed) ??
            null)
          : null;
      const m = this.mounted;
      if (m) {
        // On horseback: the horse goes where the Explorer steers it, its gait from its speed.
        const c = m.creature;
        c.x = w.x;
        c.y = w.y;
        c.z = w.z;
        c.yaw = w.facing;
        c.speed = speed;
        c.motion = speed < 0.1 ? 'idle' : speed < 3.2 ? 'walk' : 'run';
        const height = this.wildlife?.animalOf(c.id)?.height ?? (m.species === 'pony' ? 1.6 : 2.2);
        const r = ridePose(horseSeat(height, false, m.species), this.figure.buildEntry, 0);
        const bob = gaitBob(speed, this.elapsed);
        const off = new Vector3(-r.side, r.z + bob, r.f).applyAxisAngle(
          new Vector3(0, 1, 0),
          w.facing,
        );
        this.figure.root.position.set(w.x + off.x, w.y + off.y, w.z + off.z);
        this.figure.ride({ ...r.pose, lean: r.pose.lean + Math.min(0.45, speed * 0.05) });
      } else if (wet?.kind === 'swim') {
        // Swimming: lying on the water (or floating in a ring), stroking along.
        const b = placeSwimmer(
          this.figure.root,
          wet.style,
          wet.phase,
          w.x,
          wet.water.y,
          w.z,
          w.facing,
          1,
          this.elapsed,
        );
        this.figure.ride(b.pose);
      } else if (this.gear && !wet && this.mode === 'walking') {
        // On the skate park's gear: gliding, pushing off now and then.
        const g = this.gear;
        const kind = g.spot.gear;
        const pushingNow = this.gearPushing && speed > 0.05;
        g.push += ((pushingNow ? 1 : 0) - g.push) * Math.min(1, dt * 5);
        g.phase = (g.phase + (pushingNow || kind === 'skates' ? moved / GEAR_STROKE[kind] : 0)) % 1;
        if (!pushingNow && kind !== 'skates') g.phase += (0 - g.phase) * Math.min(1, dt * 3);
        const body = gearBody(kind, g.phase, speed, g.push);
        const stand = GEAR_SPEC[kind].stand;
        this.figure.root.position.set(w.x, w.y + stand, w.z);
        this.figure.root.rotation.set(0, w.facing + body.turn, 0);
        // Riding side-on, the body stands over the board's middle.
        if (kind === 'scooter')
          this.figure.root.position.add(
            new Vector3(Math.sin(w.facing), 0, Math.cos(w.facing)).multiplyScalar(-0.08),
          );
        this.figure.ride(body.pose);
      } else {
        // Wading: in up to the shins.
        if (wet) this.figure.root.position.y = wet.water.y - WATER.wade;
        const before = this.figure.cycle;
        this.figure.animate(
          this.mode === 'walking' ? moved : 0,
          this.mode === 'walking' ? speed : 0,
        );
        if (this.mode === 'walking' && speed > 0.3 && this.city) {
          const strikes = heelStrikes(before, this.figure.cycle);
          if (strikes > 0) {
            const surface = footSurface(this.city, w.surface, w.x, w.z);
            this.lastStep = surface;
            this.steps += strikes;
            this.options.audio?.footstep(surface, stepLoudness(speed));
          }
        }
      }
    }
    // On the ice: skating, the skates on, leaning into the turns.
    if (this.skate && this.figure && this.walker && this.mode === 'walking' && !this.doing) {
      const w = this.walker;
      const s = this.skate;
      this.figure.root.position.set(w.x, w.y + 0.11, w.z);
      this.figure.root.rotation.set(0, w.facing, -s.lean, 'YXZ');
      this.figure.ride(skatePose(s.phase, s.effort, s.stopping));
      if (!this.skateParts) {
        const kit = skateKit();
        kit.parts.forEach((p, k) =>
          this.figure?.root.getObjectByName(k === 0 ? 'joint-ankle_l' : 'joint-ankle_r')?.add(p),
        );
        this.skateParts = kit;
      }
    } else if (this.skateParts && !this.skate) {
      this.skateParts.dispose();
      this.skateParts = null;
    }
    this.sound(dt, intents);
    const reduced = this.options.reducedMotion?.() ?? false;
    if (this.crossings) this.barriers?.update(this.crossings, this.elapsed, reduced);
    if (this.driving) {
      const s = this.driving.state;
      this.driving.rig.pose(s.x, s.y, s.z, s.yaw, s.pitch, s.roll, s.wheelTurn, s.steer);
      this.driving.rig.lights(this.beacons.lights, this.elapsed, reduced);
      const f = this.driving.flight;
      if (f) this.driving.rig.spin(f.rotorTurn, f.rotor);
      if (this.driving.rig.hasTurret) this.gunnery(dt, intents);
      if (f) this.engineFlame(f, dt, intents);
    }
    // An emergency vehicle left with its lights on keeps them flashing.
    for (const l of this.loose) {
      if (l.rig.lightsOn) l.rig.lights(true, this.elapsed + l.id * 0.37, reduced);
      if (l.flight) {
        idleFlight(l.flight, dt);
        l.rig.spin(l.flight.rotorTurn, l.flight.rotor);
      }
    }
    this.refreshCars();
    // Karts and riders on a course bump into the player's vehicle (on the ground) and push back.
    const ds = this.mode === 'driving' ? this.driving?.state : undefined;
    const bump = this.crowd?.update(
      this.elapsed,
      dt,
      this.focus(),
      QUALITY[this.tier]!.crowd,
      this.camera.position,
      this.mode === 'walking' && this.walker ? this.walker : null,
      ds && this.driving
        ? {
            x: ds.x,
            z: ds.z,
            yaw: ds.yaw,
            speed: ds.speed,
            r: Math.max(
              KART_RADIUS,
              Math.min(this.driving.spec.length, this.driving.spec.width * 1.6) / 2,
            ),
          }
        : null,
    );
    if (bump && ds && this.move) {
      // Pushed clear (where the ground lets it go) and slowed or shoved by the bump.
      const nx = ds.x + bump.dx;
      const nz = ds.z + bump.dz;
      if (!this.move.hits(nx, nz, ds.y + 0.3, 0.5, 'vehicle')) {
        ds.x = nx;
        ds.z = nz;
      }
      ds.speed = bump.speed;
      ds.bumped = true;
    }
    this.updateVisitors(dt);
    this.waterLife?.update(
      dt,
      this.elapsed,
      this.focus(),
      this.inside ? 0 : (VISITOR_CAP[this.tier] ?? 0),
      this.mode === 'walking' && this.walker ? this.walker : null,
      this.inside ? [] : (this.visitorLife?.visitors ?? []),
    );
    if (!this.inside) for (const m of this.meetings) m.update(dt, this.elapsed, this.focus());
    if (this.wildlife && !this.inside) {
      const obstacles = this.obstacles;
      stepCreatures(
        this.creatures,
        dt,
        this.wildRand,
        (x, z, y, r) => !obstacles?.hits(x, z, y + 0.05, r, 'walker'),
        this.elapsed,
        this.mode === 'walking' ? this.walker : null,
      );
      this.wildlife.update(dt, this.elapsed, this.focus(), WILD_CAP[this.tier] ?? 60);
    }
    if (!reduced) {
      this.waterTime += dt;
      this.water?.tick(this.waterTime);
      this.flood?.tick(this.waterTime);
    }

    this.frame += 1;
    if (this.frame % 20 === 0) this.refreshParking();
    this.updateCamera(dt);
    this.vehicleDetail();
    this.adapt(dt);
    const q = QUALITY[this.tier]!;
    this.instances?.update(
      this.camera,
      this.camera.position,
      this.yaw,
      this.pitch,
      { near: q.near, far: q.far },
      this.tierChanged,
    );
    this.tierChanged = false;
    // High up, the shadows are wanted on the ground below rather than round the aircraft.
    const shadowY =
      this.driving?.flight?.airborne && this.city
        ? this.city.groundHeight(after.x, after.z)
        : after.y;
    this.daylight?.follow(new Vector3(after.x, shadowY, after.z));
    const fog = this.scene.fog as { color: Color; density: number } | null;
    this.effects?.update(dt, this.camera, Math.min(q.far * 0.75, 420), reduced, {
      colour: fog?.color ?? new Color(0xc4d8ea),
      density: fog?.density ?? 0,
    });

    this.statusTimer -= dt;
    if (this.statusTimer <= 0) {
      this.statusTimer = 0.15;
      // Walking into the big top's canvas (its entrance) takes the Explorer inside.
      const w = this.walker;
      if (w && Math.hypot(w.vx, w.vz) > 0.6) {
        const door = this.doorNear();
        if (door && interiorKind(door.placement.frame) === 'circus') this.goInside(door);
      }
      this.prompt = this.promptNow();
      const flight = this.driving?.flight ?? null;
      const speed = flight
        ? groundSpeed(flight)
        : this.driving
          ? Math.abs(this.driving.state.speed)
          : this.riding
            ? Math.abs(this.riding.speed)
            : 0;
      this.setStatus({
        mode: this.mode,
        camera: this.cameraMode,
        prompt: this.prompt,
        speedKmh: Math.round(speed * 3.6),
        branch: this.lastBranch,
        pointerLocked: this.input.locked,
        running: this.input.runLock,
        lightBar: !!this.driving?.rig.hasLights,
        gun: !!this.driving?.rig.hasTurret,
        craft: this.mode === 'flying' ? (this.driving?.model ?? null) : null,
        lights: this.beacons.lights,
        siren: this.beacons.siren !== null,
        sirenTone: this.beacons.siren,
        aircraft: this.driving?.aircraft?.kind ?? null,
        altitude: flight && this.flyWorld ? Math.round(altitude(flight, this.flyWorld)) : 0,
        throttle: flight?.throttle ?? 0,
        airborne: flight?.airborne ?? false,
        place: this.placeNow(),
      });
    }
  }

  /** Where the Explorer is: the room they are in, else the Building whose grounds they are on. */
  private placeNow(): string | null {
    if (this.inside) return this.inside.plan.name;
    const at = this.focus();
    let best: string | null = null;
    let area = Infinity;
    for (const n of this.named) {
      const s = n.site;
      if (at.x < s.x0 || at.x > s.x1 || at.z < s.z0 || at.z > s.z1) continue;
      const a = (s.x1 - s.x0) * (s.z1 - s.z0);
      if (a < area) {
        best = n.name;
        area = a;
      }
    }
    return best;
  }

  /** The world aircraft fly in: the movement world and the height of everything standing. */
  private get flyWorld(): FlyWorld | null {
    const move = this.move;
    const obstacles = this.obstacles;
    if (!move || !obstacles) return null;
    return { ...move, heightAt: (x, z) => obstacles.heightAt(x, z) };
  }

  private simulate(intents: Intents, h: number): void {
    if (!this.move || !this.walker) return;
    if (this.mode === 'walking') {
      // Doing something inside (sitting, dancing) until a move key is pressed.
      if (this.doing && (intents.forward !== 0 || intents.right !== 0)) this.doing = null;
      if (this.doing) return;
      // On a rink's ice the Explorer skates.
      const ice = this.iceUnder();
      if (ice && this.inside) {
        const { origin } = this.inside;
        if (!this.skate) {
          this.skate = createSkate();
          this.flashedText = 'Skates on! W to push off, steer to carve, S to stop';
          this.flashedUntil = this.elapsed + 3;
        }
        const inside = this.inside;
        stepSkater(
          this.walker,
          this.skate,
          { forward: intents.forward, right: intents.right, run: intents.run, yaw: this.yaw },
          h,
          (x, z) => this.interiorHits(x, z, inside.lift, 0.3),
          (x, z) => {
            // Away from the boards: the ice's edge distance falls fastest that way.
            const lx = x - origin.x;
            const lz = z - origin.z;
            const e = 0.05;
            const gx = iceDistance(ice, lx + e, lz) - iceDistance(ice, lx - e, lz);
            const gz = iceDistance(ice, lx, lz + e) - iceDistance(ice, lx, lz - e);
            const n = Math.hypot(gx, gz) || 1;
            return { x: -gx / n, z: -gz / n };
          },
        );
        return;
      }
      this.skate = null;
      const wet = this.inside ? null : this.waterLife?.explorerIn;
      const gear = this.inside ? undefined : this.gear?.spot.gear;
      const before = Math.hypot(this.walker.vx, this.walker.vz);
      stepWalker(
        this.walker,
        {
          forward: intents.forward,
          right: intents.right,
          run: intents.run,
          yaw: this.yaw,
          water: wet && !this.mounted ? (this.waterLife?.inRing ? 'ring' : wet.kind) : undefined,
          horse: this.mounted !== null,
          gear,
        },
        this.interiorMove ?? this.walk ?? this.move,
        h,
      );
      this.walkedTop = Math.max(this.walkedTop, this.walker.y);
      // Pushing off (speeding up under the keys), not rolling free or down a ramp.
      if (gear) {
        const keys = intents.forward !== 0 || intents.right !== 0;
        const after = Math.hypot(this.walker.vx, this.walker.vz);
        this.gearPushing = keys && after > before + 1e-5 && after < GEAR_SPEC[gear].top + 0.1;
      }
    } else if (this.mode === 'driving' && this.driving) {
      const d = this.driving;
      stepVehicle(
        d.state,
        {
          throttle: intents.throttle,
          brake: intents.brake,
          steer: intents.steer,
          handbrake: intents.handbrake,
        },
        this.worldFor(d.model) ?? this.move,
        d.spec,
        h,
      );
      // The camera swings round behind the vehicle unless the player is looking round.
      if (intents.lookYaw === 0 && Math.abs(d.state.speed) > 1) {
        let diff = d.state.yaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, h * 2.5);
      }
    } else if (this.mode === 'flying' && this.driving?.flight && this.driving.aircraft) {
      const d = this.driving;
      const f = d.flight!;
      const world = this.flyWorld;
      if (!world) return;
      const input: FlyInput = {
        lever: intents.lever,
        pitch: intents.pitch,
        roll: intents.steer,
        brake: intents.handbrake,
        forward: intents.heliForward,
        turn: intents.steer,
        lift: intents.heliLift,
      };
      stepFlight(f, input, world, d.aircraft!, h);
      if (f.crashed) {
        this.flashedUntil = this.elapsed + 3;
        this.flashedText = 'Crashed! Back where you last stood';
        this.prompt = this.promptNow();
      }
      // The camera stays behind the aircraft unless the player is looking round.
      if (intents.lookYaw === 0 && (f.airborne || Math.abs(f.speed) > 1)) {
        let diff = f.yaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, h * 2.5);
      }
    } else if (this.mode === 'train' && this.riding) {
      const drive = intents.throttle > 0 ? 1 : intents.brake > 0 ? -1 : 0;
      this.lastBranch = intents.branch !== 0 ? intents.branch : this.lastBranch;
      this.riding.step({ drive, branch: this.lastBranch }, h, this.trains);
      if (this.riding.atEnd) this.lastBranch = 0;
    }
  }

  /**
   * A tank's turret follows where the camera looks (turning at its traverse rate), and its gun
   * fires on the horn key: a blast of flame and smoke from the muzzle, the turret kicking back.
   */
  private gunnery(dt: number, intents: Intents): void {
    const d = this.driving;
    if (!d) return;
    let want = this.yaw - d.state.yaw;
    while (want > Math.PI) want -= Math.PI * 2;
    while (want < -Math.PI) want += Math.PI * 2;
    let diff = want - this.turretYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.turretYaw += Math.sign(diff) * Math.min(Math.abs(diff), TANK_GUN.traverse * dt);
    this.gunCooldown = Math.max(0, this.gunCooldown - dt);
    if (intents.horn && this.gunCooldown === 0) {
      this.gunCooldown = TANK_GUN.reload;
      const m = d.rig.muzzle();
      if (m) this.effects?.blast(m.at.x, m.at.y, m.at.z, m.dir.x, m.dir.y, m.dir.z);
      this.flashedText = 'Bang! (H fires again when reloaded)';
      this.flashedUntil = this.elapsed + 1.5;
    }
    const since = TANK_GUN.reload - this.gunCooldown;
    const recoil = this.gunCooldown > 0 ? Math.max(0, 0.18 * (1 - since / 0.5)) : 0;
    d.rig.aim(this.turretYaw, recoil);
  }

  /** A rocket's engines and a balloon's burner: flame (and a rocket's smoke) as it is flown. */
  private engineFlame(f: FlightState, dt: number, intents: Intents): void {
    const d = this.driving;
    if (!d || !this.effects) return;
    if (d.model.startsWith('rocket-')) {
      const lifting = intents.heliLift > 0 || (f.airborne && f.vy > 0.5);
      const power = f.rotor * (lifting ? 1 : f.airborne ? 0.55 : 0.25);
      this.effects.exhaust(f.x, f.y + 0.6, f.z, power, dt);
    } else if (d.model.startsWith('balloon-')) {
      const power = intents.heliLift > 0 ? 1 : 0;
      this.effects.exhaust(f.x, f.y + 3.1, f.z, power, dt, true);
    }
  }

  /** Everything the Explorer could get into near them, nearest first. */
  private enterables(): Enterable[] {
    const out: Enterable[] = [];
    for (const v of this.parkedList) {
      // A cart is towed, never driven.
      if (isTowedCart(v.model) || isFarmTrailer(v.model)) continue;
      const s = this.specOf(v.model);
      out.push({
        kind: 'parked',
        id: v.id,
        x: v.x,
        z: v.z,
        yaw: v.yaw,
        length: s.length,
        width: s.width,
        ...this.roofOf(v.model, v.x, v.y, v.z),
      });
    }
    for (const v of this.traffic?.vehicles ?? [])
      out.push({
        kind: 'traffic',
        id: v.id,
        x: v.x,
        z: v.z,
        yaw: v.yaw,
        length: v.length,
        width: v.width,
      });
    for (const l of this.loose)
      out.push({
        kind: 'loose',
        id: l.id,
        x: l.state.x,
        z: l.state.z,
        yaw: l.state.yaw,
        length: l.spec.length,
        width: l.spec.width,
        ...this.roofOf(l.model, l.state.x, l.state.y, l.state.z),
      });
    for (const t of this.trains)
      for (const [k, p] of t.carPoses().entries())
        out.push({
          kind: 'train',
          id: t.id,
          x: p.x,
          z: p.z,
          yaw: p.yaw,
          length: t.cars[k]!.length,
          width: 3,
        });
    const w = this.walker!;
    const gap = (e: Enterable): number => {
      // An aircraft on a roof: anywhere in its Building's grounds, behind anything closer to hand.
      if (e.roof) {
        const site = siteAt(this.sites, e.x, e.z);
        const d = site ? siteGap(site, w.x, w.z) : Math.hypot(w.x - e.x, w.z - e.z);
        return d <= ROOF_REACH ? 1.8 + d / ROOF_REACH : Infinity;
      }
      const dx = w.x - e.x;
      const dz = w.z - e.z;
      const fx = Math.sin(e.yaw);
      const fz = Math.cos(e.yaw);
      const along = Math.max(0, Math.abs(dx * fx + dz * fz) - e.length / 2);
      const across = Math.max(0, Math.abs(-dx * fz + dz * fx) - e.width / 2);
      return Math.hypot(along, across);
    };
    return out
      .filter((e) => gap(e) < (e.kind === 'train' ? 2.5 : e.roof ? 3 : 1.8))
      .sort((a, b) => gap(a) - gap(b));
  }

  /** `{ roof }` for an aircraft standing on a roof (out of the Explorer's reach), else nothing. */
  private roofOf(
    model: string,
    x: number,
    y: number | undefined,
    z: number,
  ): { roof?: 'helicopter' | 'plane' } {
    const type = aircraftType(model);
    if (!type || y === undefined || !this.move || !onRoof(this.move, x, y, z)) return {};
    return { roof: AIRCRAFT_SPECS[type].kind };
  }

  /**
   * Checks every moving vehicle against the speed cameras: one passing above 30 mph sets off the
   * camera facing it, and the player is told when it was them.
   */
  private speedCameras(): void {
    const cameras = this.cameras;
    if (!cameras || cameras.count === 0) return;
    // Heading of travel: a reversing vehicle passes the other way.
    const mover = (id: number, x: number, z: number, yaw: number, speed: number): CameraMover => ({
      id,
      x,
      z,
      yaw: speed < 0 ? yaw + Math.PI : yaw,
      speed,
    });
    const movers: CameraMover[] = [];
    const PLAYER = -1;
    if (this.driving && !this.driving.flight?.airborne) {
      const s = this.driving.state;
      movers.push(mover(PLAYER, s.x, s.z, s.yaw, s.speed));
    }
    for (const l of this.loose)
      movers.push(mover(-1000 - l.id, l.state.x, l.state.z, l.state.yaw, l.state.speed));
    for (const v of this.traffic?.vehicles ?? [])
      movers.push(mover(v.id, v.x, v.z, v.yaw, v.speed));
    const reduced = this.options.reducedMotion?.() ?? false;
    for (const caught of cameras.update(this.elapsed, movers, reduced)) {
      if (caught.id !== PLAYER) continue;
      const mph = Math.round(Math.abs(caught.speed) / MPH);
      this.flashedUntil = this.elapsed + 3;
      this.flashedText = `Flash! Speed camera: ${mph} mph in a ${SPEED_LIMIT_MPH}`;
      this.prompt = this.promptNow();
    }
  }

  /** The skate park gear lying within the Explorer's reach (on foot, outside), if any. */
  private gearNearExplorer(): GearSpot | null {
    const w = this.walker;
    if (!w || this.mode !== 'walking' || this.inside || this.gearSpots.length === 0) return null;
    return gearNear(this.gearSpots, w.x, w.z, w.y);
  }

  /** Steps off the gear and leaves it lying where the Explorer stands. */
  private putGearDown(): void {
    const g = this.gear;
    const w = this.walker;
    if (!g || !w) return;
    const s = g.spot;
    // Down beside the feet, to the right, lying the way the Explorer faces.
    s.x = w.x + Math.cos(w.facing) * 0.45;
    s.z = w.z - Math.sin(w.facing) * 0.45;
    s.y = w.y;
    s.yaw = w.facing;
    s.taken = false;
    this.gear = null;
    w.vx = 0;
    w.vz = 0;
  }

  /** The gate the Explorer (on foot, outside) stands at, if any. */
  private gateNearExplorer(): Gate | null {
    const w = this.walker;
    if (!w || this.mode !== 'walking' || this.inside || this.gates.length === 0) return null;
    return gateNear(this.gates, w.x, w.z, w.y);
  }

  private promptNow(): string | null {
    if (this.mode === 'driving')
      return this.elapsed < this.flashedUntil ? `${this.flashedText} · E: get out` : 'E: get out';
    if (this.mode === 'train') return 'E: get off';
    if (this.mode === 'ride') {
      const label = this.onRide?.state.label ?? '';
      return label.startsWith('E:') ? label : null;
    }
    if (this.mode === 'flying') {
      const f = this.driving?.flight;
      if (this.elapsed < this.flashedUntil) return `${this.flashedText} · E: get out`;
      return f && canLeave(f) ? 'E: get out' : null;
    }
    if (this.inside) {
      const said = this.elapsed < this.saidUntil && this.said ? `“${this.said}”` : null;
      const flash = this.elapsed < this.flashedUntil ? this.flashedText : null;
      if (this.doing) {
        const stop = this.doing.spot.kind === 'sit' ? 'E: stand up' : 'E: stop';
        return [said, stop].filter(Boolean).join(' · ');
      }
      // What there is to do here (the door, a seat, the bar, the dance floor), else a chat.
      const spot = this.spotNear();
      const action = spot ? spot.label : this.visitorNear() ? 'E: chat' : null;
      return [flash, said, action].filter(Boolean).join(' · ') || null;
    }
    // On horseback, or by a horse to ride.
    if (this.mounted) return `E: get off the ${this.mounted.species}`;
    const steed = this.horseNear();
    if (steed) return `E: ride the ${steed.species}`;
    // In a pool: into a rubber ring, or out of it.
    const wet = this.waterLife?.explorerIn;
    if (wet?.kind === 'swim')
      return this.waterLife?.inRing ? 'E: get out of the ring' : 'E: get into a rubber ring';
    // On the skate park's gear: off it again (before anything else); else at some, take it.
    if (this.gear) return `E: put the ${GEAR_NAMES[this.gear.spot.gear]} down`;
    const lying = this.gearNearExplorer();
    if (lying) return `E: take the ${GEAR_NAMES[lying.gear]}`;
    // At a gate: open it, or shut it again.
    const gate = this.gateNearExplorer();
    if (gate) return gate.held || gate.open > 0.5 ? 'E: shut the gate' : 'E: open the gate';
    const near = this.walker ? this.enterables()[0] : undefined;
    if (!near) {
      const r = this.rideNear();
      if (r) return boardText(r.state.spec);
      if (this.elapsed < this.saidUntil && this.said) return `“${this.said}”`;
      // Up against a Building's wall, facing it: the way in, before a chat with someone by it.
      const door = this.doorNear();
      if (door) return `E: go into the ${buildingName(door.placement.frame)}`;
      return this.visitorNear() ? 'E: chat' : null;
    }
    if (near.roof) return `E: up to the ${near.roof} on the roof`;
    return near.kind === 'train' ? 'E: drive the train' : 'E: get in';
  }

  /** E: get in, get out, board or leave a train. */
  private use(): void {
    if (!this.move || !this.walker || !this.manifest) return;
    if ((this.mode === 'driving' || this.mode === 'flying') && this.driving) return this.getOut();
    if (this.mode === 'train' && this.riding) return this.leaveTrain();
    if (this.mode === 'ride') return this.leaveRide(false);
    if (this.inside) {
      if (this.doing) {
        this.doing = null;
        this.prompt = this.promptNow();
        return;
      }
      const spot = this.spotNear();
      const person = spot ? null : this.visitorNear();
      if (person && this.visitorLife) {
        this.said = this.visitorLife.talkTo(person, this.walker);
        this.saidUntil = this.elapsed + VISITORS.chatLength;
      } else if (spot) this.useSpot(spot);
      this.prompt = this.promptNow();
      return;
    }
    if (this.mounted) {
      this.dismount();
      this.prompt = this.promptNow();
      return;
    }
    const steed = this.horseNear();
    if (steed) {
      this.mount(steed);
      this.prompt = this.promptNow();
      return;
    }
    if (this.waterLife?.explorerIn?.kind === 'swim') {
      this.waterLife.toggleRing(this.world);
      this.prompt = this.promptNow();
      return;
    }
    if (this.gear) {
      this.putGearDown();
      this.prompt = this.promptNow();
      return;
    }
    const lying = this.gearNearExplorer();
    if (lying) {
      lying.taken = true;
      this.gear = { spot: lying, phase: 0, push: 0 };
      this.prompt = this.promptNow();
      return;
    }
    const gate = this.gateNearExplorer();
    if (gate) {
      gate.held = !(gate.held || gate.open > 0.5);
      if (!gate.held) gate.passing = 0;
      this.prompt = this.promptNow();
      return;
    }
    const target = this.enterables()[0];
    if (!target) {
      const r = this.rideNear();
      const door = r ? null : this.doorNear();
      if (door) {
        this.goInside(door);
        this.prompt = this.promptNow();
        return;
      }
      const person = r ? null : this.visitorNear();
      if (person && this.visitorLife) {
        this.said = this.visitorLife.talkTo(person, this.walker);
        this.saidUntil = this.elapsed + VISITORS.chatLength;
        this.prompt = this.promptNow();
        return;
      }
      if (r && r.state.board(this.rideLocal(r, this.walker))) {
        this.onRide = r;
        this.mode = 'ride';
        this.ridden = { kind: r.state.spec.kind, top: -Infinity };
        // The view starts looking where the rider faces, a little down.
        this.yaw = 0;
        this.pitch = -0.1;
        this.distance = r.state.spec.kind === 'coaster' ? 3.4 : 5;
      }
      return;
    }
    if (target.kind === 'train') {
      const train = this.trains.find((t) => t.id === target.id);
      if (!train) return;
      this.riding = train;
      this.mode = 'train';
      this.distance = 22;
      this.lastBranch = 0;
      return;
    }
    let model: string;
    let state: VehicleState;
    let lights = false;
    if (target.kind === 'parked') {
      const v = this.parking?.take(target.id);
      if (!v) return;
      this.parkedList = this.parkedList.filter((p) => p.id !== v.id);
      model = v.model;
      state = createVehicle(
        v.x,
        v.z,
        v.yaw,
        this.worldFor(v.model) ?? this.move,
        this.walker.y + 1,
      );
      // A boat floats on its lake's water; one pulled up on the bank is pushed off into it.
      if (afloat(vehicleKind(model))) {
        const lake = this.lakeAt(v.x, v.z) ?? this.lakes[0];
        if (lake) {
          state.y = lake.y;
          this.launch(state, model);
        }
      }
      // Up on a roof (a rooftop helipad): it stands where it was parked, not on the ground below.
      if (target.roof && v.y !== undefined) state.y = v.y;
      // Its carts (the baggage tug's) come with it, from where they were parked behind it.
      this.hitchCarts(model, v.tile, state);
      this.refreshParking(true);
    } else if (target.kind === 'traffic') {
      const v = this.traffic?.take(target.id);
      if (!v) return;
      this.dropTrafficRig(v.id);
      // A motorbike in the traffic has its rider modelled on; the Explorer takes it riderless.
      const riderless = `${v.model}-parked`;
      model = this.manifest?.models.has(vehicleFrame(riderless)) ? riderless : v.model;
      state = createVehicle(v.x, v.z, v.yaw, this.move, v.y + 0.5);
    } else {
      const k = this.loose.findIndex((l) => l.id === target.id);
      if (k < 0) return;
      const l = this.loose.splice(k, 1)[0]!;
      lights = l.rig.lightsOn;
      l.rig.dispose();
      model = l.model;
      state = l.state;
    }
    const type = aircraftType(model);
    if (type) {
      const rig = this.makeRig(model);
      if (!rig) return;
      const aircraft = AIRCRAFT_SPECS[type];
      // Boarding again keeps the aircraft's state (its rotor may still be turning).
      const loose = target.kind === 'loose' ? (state as FlightState) : null;
      const flight = loose && 'rotor' in loose ? loose : createFlight(state);
      this.driving = { model, spec: this.specOf(model), state: flight, rig, flight, aircraft };
      this.beacons = { lights: false, siren: null };
      this.mode = 'flying';
      // The camera starts behind the aircraft, looking a little down along it.
      this.yaw = flight.yaw;
      this.pitch = -0.18;
      this.distance = Math.min(CAMERA.distance.fly[1], Math.max(12, aircraft.length * 1.8));
      return;
    }
    const spec = this.specOf(model);
    const rig = this.makeRig(model);
    if (!rig) return;
    rig.setStand(true);
    this.turretYaw = 0;
    this.gunCooldown = 0;
    this.driving = { model, spec, state, rig, flight: null, aircraft: null };
    this.beacons = { lights, siren: null };
    this.mode = 'driving';
    this.distance = Math.max(6, spec.length * 1.4);
  }

  /**
   * Pushes a boat that is not afloat (a swan pedalo pulled up on the bank) to the nearest water it
   * fits on, facing the way it was; it stays put when there is none near.
   */
  private launch(state: VehicleState, model: string): void {
    const world = this.lakeWorld;
    if (!world) return;
    const spec = this.specOf(model);
    if (fits(world, state.x, state.z, state.yaw, state.y, spec)) return;
    for (let d = 0.25; d <= 6; d += 0.25) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const x = state.x + Math.sin(a) * d;
        const z = state.z + Math.cos(a) * d;
        if (!fits(world, x, z, state.yaw, state.y, spec)) continue;
        state.x = x;
        state.z = z;
        return;
      }
    }
  }

  /**
   * Takes the carts a vehicle tows (parked at the same Building, on tile `tile`) out of the parked
   * vehicles, and hitches them to `state`. Nothing for a vehicle that tows nothing.
   */
  private hitchCarts(model: string, tile: number, state: VehicleState): void {
    // The tow whose first cart is parked at this Building (a farm's trailer or the Airport's carts).
    const tows = [towFor(model), ...FARM_TOWS.filter((t) => t.tug === model)];
    const tow = tows.find(
      (t) => t && this.parkedList.some((p) => p.model === t.carts[0]!.model && p.tile === tile),
    );
    if (!tow || !this.parking) return;
    const carts: Towed['carts'][number][] = [];
    for (const spec of tow.carts) {
      const parked = this.parkedList.find((p) => p.model === spec.model && p.tile === tile);
      if (!parked) break;
      const rig = this.makeRig(spec.model);
      if (!rig) break;
      this.parking.take(parked.id);
      this.parkedList = this.parkedList.filter((p) => p.id !== parked.id);
      const y = parked.y ?? this.city?.groundHeight(parked.x, parked.z) ?? state.y;
      carts.push({ spec, state: cartAt(spec, parked.x, y, parked.z, parked.yaw), rig });
    }
    if (carts.length > 0) this.towed.set(state, { spec: tow, carts });
  }

  /** Pulls each towed train after its vehicle, and poses its carts. */
  private pullCarts(): void {
    const move = this.move;
    const ground = (x: number, z: number, y: number): number =>
      move?.surfaceAt(x, z, y + 0.5, 1)?.y ?? y;
    for (const [state, towed] of this.towed) {
      const carts = towed.carts.map((c) => c.state);
      pullTrain(towed.spec, carts, state.x, state.z, state.yaw, ground);
      for (const c of towed.carts) {
        const s = c.state;
        c.rig.pose(s.x, s.y, s.z, s.yaw, 0, 0, s.wheelTurn, s.steer);
      }
    }
  }

  private makeRig(model: string): VehicleRig | null {
    const entry = this.manifest?.models.get(vehicleFrame(model));
    const prepared = entry ? this.library.get(entry.file) : undefined;
    if (!prepared) return null;
    const lod = entry?.lod ? this.library.get(entry.lod) : undefined;
    const rig = new VehicleRig(prepared, entry, this.solid, this.clear, lod);
    this.world.add(rig.root);
    return rig;
  }

  /** Steps out beside the driver's door (on the right), else the other side, else behind. */
  private getOut(): void {
    const d = this.driving!;
    const s = d.state;
    if (d.flight ? !canLeave(d.flight) : Math.abs(s.speed) > 2) return;
    const fx = Math.sin(s.yaw);
    const fz = Math.cos(s.yaw);
    const rx = -fz;
    const rz = fx;
    const half = d.spec.width / 2 + WALKER.radius + 0.25;
    const spots = [
      { x: s.x + rx * half, z: s.z + rz * half },
      { x: s.x - rx * half, z: s.z - rz * half },
      { x: s.x - fx * (d.spec.length / 2 + 0.7), z: s.z - fz * (d.spec.length / 2 + 0.7) },
      { x: s.x + fx * (d.spec.length / 2 + 0.7), z: s.z + fz * (d.spec.length / 2 + 0.7) },
    ];
    // Leaving the vehicle where it stands: it no longer counts as in the way of its own driver.
    this.driving = null;
    const loose: Loose = {
      id: this.nextLoose++,
      model: d.model,
      spec: d.spec,
      state: s,
      rig: d.rig,
      flight: d.flight,
    };
    this.loose.push(loose);
    d.rig.setStand(false);
    // Out of a boat only onto the bank or the jetty: never into the water.
    const boat = afloat(vehicleKind(d.model));
    if (boat)
      for (let r = 1.2; r <= 3.2; r += 0.4)
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 8)
          spots.push({ x: s.x + Math.sin(a) * r, z: s.z + Math.cos(a) * r });
    for (const spot of spots) {
      if (boat && this.lakeAt(spot.x, spot.z)) continue;
      const st = standAt(this.walk!, spot.x, spot.z, s.y + 0.5);
      if (!st) continue;
      const w = this.walker!;
      w.x = spot.x;
      w.z = spot.z;
      w.y = st.y;
      w.vx = w.vz = w.vy = 0;
      w.facing = s.yaw;
      this.mode = 'walking';
      this.distance = 4.5;
      s.speed = 0;
      // The siren stops with the engine; the lights stay on until someone switches them off.
      this.beacons = { lights: false, siren: null };
      return;
    }
    // On a roof, where the Explorer cannot stand: down the stairs to open ground beside it.
    const fly = this.flyWorld;
    const down =
      d.flight && fly && onRoof(this.move!, s.x, s.y, s.z)
        ? groundBeside(this.move!, fly.heightAt, s.x, s.z)
        : null;
    if (down) {
      const w = this.walker!;
      w.x = down.x;
      w.z = down.z;
      w.y = down.y;
      w.vx = w.vz = w.vy = 0;
      // Facing the Building they came down from.
      w.facing = Math.atan2(s.x - down.x, s.z - down.z);
      this.yaw = w.facing;
      this.mode = 'walking';
      this.distance = 4.5;
      s.speed = 0;
      this.beacons = { lights: false, siren: null };
      return;
    }
    // Nowhere to stand: stay in.
    this.loose.pop();
    d.rig.setStand(true);
    this.driving = d;
    if (boat) {
      this.flashedText = 'Row to the bank or the jetty to get out';
      this.flashedUntil = this.elapsed + 3;
    }
  }

  private leaveTrain(): void {
    const t = this.riding!;
    if (Math.abs(t.speed) > 1) return;
    const poses = t.carPoses();
    for (const p of poses)
      for (const side of [1, -1]) {
        const x = p.x - Math.cos(p.yaw) * 2.6 * side;
        const z = p.z + Math.sin(p.yaw) * 2.6 * side;
        const st = standAt(this.walk!, x, z, p.y + 1.5);
        if (!st) continue;
        const w = this.walker!;
        w.x = x;
        w.z = z;
        w.y = st.y;
        w.vx = w.vz = w.vy = 0;
        this.riding = null;
        this.mode = 'walking';
        this.distance = 4.5;
        return;
      }
  }

  /** The ride whose boarding point the Explorer is at, and that they can get on now. */
  /** A horse or pony close by, facing or beside the Explorer, to get on. */
  private horseNear(): Creature | null {
    const w = this.walker;
    if (!w || this.mode !== 'walking' || this.inside || this.mounted) return null;
    let best: Creature | null = null;
    let gap = 2.4;
    for (const c of this.creatures) {
      if (c.species !== 'horse' && c.species !== 'pony') continue;
      const d = Math.hypot(c.x - w.x, c.z - w.z);
      if (d < gap && Math.abs(c.y - w.y) < 1.2) {
        gap = d;
        best = c;
      }
    }
    return best;
  }

  /** Up into the saddle: the Explorer rides the horse from where it stands. */
  private mount(c: Creature): void {
    const w = this.walker;
    if (!w) return;
    c.mounted = true;
    c.target = null;
    this.mounted = { creature: c, species: c.species === 'pony' ? 'pony' : 'horse' };
    w.x = c.x;
    w.z = c.z;
    w.vx = w.vz = 0;
    // A horse can stand closer to a rail or a stable wall than a rider may: out to where they can
    // move, or they could never ride away. The horse follows the rider from the next frame.
    this.nudgeFree(w);
    w.facing = c.yaw;
    this.yaw = c.yaw;
    this.distance = Math.max(this.distance, 6);
    this.flashedText = `Riding a ${this.mounted.species} · Shift to gallop`;
    this.flashedUntil = this.elapsed + 3;
  }

  /** Down from the saddle, beside the horse; it stays where it was left. */
  private dismount(): void {
    const w = this.walker;
    const m = this.mounted;
    if (!w || !m) return;
    const c = m.creature;
    c.mounted = false;
    c.home = { x: c.x, y: c.y, z: c.z };
    c.speed = 0;
    c.motion = 'idle';
    c.wait = 6;
    this.mounted = null;
    // To the horse's left side, where a rider gets down.
    const left = c.yaw + Math.PI / 2;
    const world = this.walk ?? this.move;
    for (const d of [1.1, -1.1, 1.8, -1.8]) {
      const x = c.x + Math.sin(left) * d;
      const z = c.z + Math.cos(left) * d;
      const st = world ? standAt(world, x, z, c.y + 1.5) : null;
      if (st) {
        w.x = x;
        w.z = z;
        w.y = st.y;
        break;
      }
    }
    w.vx = w.vz = 0;
  }

  private rideNear(): PlacedRide | null {
    const w = this.walker;
    if (!w || this.mode !== 'walking') return null;
    let best: PlacedRide | null = null;
    let gap = 3.5;
    for (const r of this.rides?.rides ?? []) {
      const b = r.state.spec.board;
      const p = rideToWorld(r, new Vector3(b[0], b[1], b[2]));
      const d = Math.hypot(p.x - w.x, p.z - w.z);
      if (d < gap && Math.abs(p.y - w.y) < 3 && r.state.canBoard()) {
        gap = d;
        best = r;
      }
    }
    return best;
  }

  /** A world point in a ride's Building space. */
  private rideLocal(r: PlacedRide, p: { x: number; y: number; z: number }): Vector3 {
    return new Vector3(p.x, p.y, p.z).applyMatrix4(r.matrix.clone().invert());
  }

  /** Gets off the ride (when it lets them, or `forced` at its end) at its boarding point. */
  private leaveRide(forced: boolean): void {
    const r = this.onRide;
    if (!r || !this.walker || !this.move) return;
    if (!forced && !r.state.canLeave()) return;
    const local =
      r.state instanceof SlideRide
        ? r.state.exitPoint()
        : new Vector3(r.state.spec.board[0], r.state.spec.board[1], r.state.spec.board[2]);
    const p = rideToWorld(r, local);
    const w = this.walker;
    const from = this.riderWorld()?.at;
    r.state.leave();
    this.onRide = null;
    this.mode = 'walking';
    w.x = p.x;
    w.z = p.z;
    const st =
      standAt(this.walk ?? this.move, p.x, p.z, p.y + 1.5) ??
      this.move.surfaceAt(p.x, p.z, p.y + 1.5, 0);
    w.y = st?.y ?? p.y;
    w.vx = w.vz = w.vy = 0;
    if (from && Math.hypot(p.x - from.x, p.z - from.z) > 0.1)
      w.facing = Math.atan2(p.x - from.x, p.z - from.z);
    this.nudgeFree(w);
    this.yaw = w.facing;
    this.pitch = -0.22;
    this.distance = 4.5;
  }

  private syncTraffic(): void {
    if (!this.traffic) return;
    const alive = new Set<number>();
    for (const v of this.traffic.vehicles) {
      alive.add(v.id);
      let rig = this.trafficRigs.get(v.id);
      if (!rig) {
        rig = this.makeRig(v.model) ?? undefined;
        if (!rig) continue;
        this.trafficRigs.set(v.id, rig);
      }
      poseTraffic(rig, v);
    }
    for (const id of [...this.trafficRigs.keys()]) if (!alive.has(id)) this.dropTrafficRig(id);
    for (const l of this.loose)
      l.rig.pose(
        l.state.x,
        l.state.y,
        l.state.z,
        l.state.yaw,
        l.state.pitch,
        l.state.roll,
        l.state.wheelTurn,
        0,
      );
  }

  /** Full-detail vehicles near the camera, distance copies further off (the player's own vehicle
   * always in full). */
  private vehicleDetail(): void {
    const eye = this.camera.position;
    for (const rig of this.trafficRigs.values()) rig.setDetail(eye);
    for (const l of this.loose) l.rig.setDetail(eye);
    for (const towed of this.towed.values()) for (const c of towed.carts) c.rig.setDetail(eye);
    for (const rig of this.trainRigs.values()) rig.setDetail(eye);
    this.parked?.update(eye);
  }

  private dropTrafficRig(id: number): void {
    this.trafficRigs.get(id)?.dispose();
    this.trafficRigs.delete(id);
  }

  private updateCamera(_dt: number): void {
    const city = this.city;
    const obstacles = this.obstacles;
    if (!city || !obstacles || !this.walker) return;
    const world = { city, topAt: (x: number, z: number, y: number) => obstacles.topAt(x, z, y) };
    let pose;
    if (this.mode === 'walking' && this.inside) {
      const w = this.walker;
      const eye = (this.figure?.eyeHeight ?? 1.62) - (this.doing?.spot.seat ? 0.45 : 0);
      pose =
        this.cameraMode === 'first'
          ? firstPerson(w.x, w.y + eye, w.z, this.yaw, this.pitch)
          : this.roomCamera(w.x, w.y + eye - 0.05, w.z);
    } else if (this.mode === 'walking') {
      const w = this.walker;
      const eye = this.figure?.eyeHeight ?? 1.62;
      pose =
        this.cameraMode === 'first'
          ? firstPerson(w.x, w.y + eye, w.z, this.yaw, this.pitch)
          : thirdPerson(world, w.x, w.y + eye - 0.05, w.z, this.yaw, this.pitch, this.distance);
    } else if (this.mode === 'driving' && this.driving) {
      const s = this.driving.state;
      const spec = this.driving.spec;
      const ride = rideFor(this.driving.model);
      if (this.cameraMode === 'first' && ride) {
        // The rider's eyes: over the hips, leaning towards the grips.
        const fx = Math.sin(s.yaw);
        const fz = Math.cos(s.yaw);
        const eye = (this.figure?.eyeHeight ?? 1.62) - 0.08;
        const f = (ride.hip[0] + ride.grips[0]) / 2 - 0.1;
        pose = firstPerson(
          s.x + fx * f - fz * ride.side,
          s.y + ride.hip[1] + eye - 0.93,
          s.z + fz * f + fx * ride.side,
          this.yaw,
          this.pitch,
        );
      } else if (this.cameraMode === 'first') {
        // The driver's seat: right of centre (UK), a little back from the middle.
        const fx = Math.sin(s.yaw);
        const fz = Math.cos(s.yaw);
        const seat = spec.width * 0.2;
        pose = firstPerson(
          s.x - fz * seat + fx * spec.length * 0.05,
          s.y + Math.min(2.6, 1.15 + spec.length * 0.03),
          s.z + fx * seat + fz * spec.length * 0.05,
          this.yaw,
          this.pitch,
        );
      } else {
        pose = thirdPerson(world, s.x, s.y + 1.6, s.z, this.yaw, this.pitch - 0.05, this.distance);
      }
    } else if (this.mode === 'flying' && this.driving?.aircraft) {
      const s = this.driving.state;
      const a = this.driving.aircraft;
      if (this.cameraMode === 'first') {
        // The pilot's seat.
        const fx = Math.sin(s.yaw);
        const fz = Math.cos(s.yaw);
        const [f, up] = a.seat;
        pose = firstPerson(
          s.x + fx * f * Math.cos(s.pitch),
          s.y + up + f * Math.sin(s.pitch),
          s.z + fz * f * Math.cos(s.pitch),
          this.yaw,
          this.pitch + s.pitch,
        );
      } else {
        pose = thirdPerson(
          world,
          s.x,
          s.y + a.seat[1] + 1,
          s.z,
          this.yaw,
          this.pitch - 0.08,
          this.distance,
        );
      }
    } else if (this.mode === 'train' && this.riding) {
      const p = this.riding.carPoses()[0]!;
      const car = this.riding.cars[0]!;
      if (this.cameraMode === 'first') {
        const fx = Math.sin(p.yaw);
        const fz = Math.cos(p.yaw);
        pose = firstPerson(
          p.x + fx * (car.length / 2 - 1.2),
          p.y + 2.6,
          p.z + fz * (car.length / 2 - 1.2),
          this.yaw,
          this.pitch,
        );
      } else {
        pose = thirdPerson(world, p.x, p.y + 3.2, p.z, this.yaw, this.pitch - 0.08, this.distance);
      }
    }
    let up = UP_Y;
    if (this.mode === 'ride') {
      const r = this.riderWorld();
      if (r) {
        // The view turns with the rider: yaw and pitch are relative to where they face, and in
        // first person (over a coaster's loop) the camera's up is theirs.
        const look = new Vector3(
          Math.sin(this.yaw) * Math.cos(this.pitch),
          Math.sin(this.pitch),
          Math.cos(this.yaw) * Math.cos(this.pitch),
        ).applyQuaternion(r.turn);
        if (this.cameraMode === 'first' || r.pose.hidden) {
          const e = r.eye;
          pose = { x: e.x, y: e.y, z: e.z, tx: e.x + look.x, ty: e.y + look.y, tz: e.z + look.z };
          up = r.up;
        } else {
          const yaw = Math.atan2(look.x, look.z);
          const pitch = Math.asin(Math.max(-1, Math.min(1, look.y)));
          const e = r.eye;
          pose = thirdPerson(world, e.x, e.y, e.z, yaw, Math.min(pitch, 0.6) - 0.1, this.distance);
        }
      }
    }
    if (!pose) return;
    this.camera.up.copy(up);
    this.camera.position.set(pose.x, pose.y, pose.z);
    this.camera.lookAt(pose.tx, pose.ty, pose.tz);
    // A wall behind can pull the third-person camera right up to the Explorer: rather than look
    // out through the inside of their head, hide them, as first person does.
    if (this.figure && this.mode === 'walking' && this.cameraMode === 'third') {
      const w = this.walker;
      const eye = this.figure.eyeHeight;
      const close = Math.hypot(pose.x - w.x, pose.y - (w.y + eye), pose.z - w.z) < 1.1;
      this.figure.root.visible = !close;
    }
  }

  /** The third-person camera inside a room: behind the Explorer, kept within the walls. */
  private roomCamera(
    tx: number,
    ty: number,
    tz: number,
  ): { x: number; y: number; z: number; tx: number; ty: number; tz: number } {
    const inside = this.inside!;
    const { origin, plan } = inside;
    const cp = Math.cos(this.pitch);
    const dx = -Math.sin(this.yaw) * cp;
    const dz = -Math.cos(this.yaw) * cp;
    const dy = -Math.sin(this.pitch);
    const m = 0.3;
    // Further back in the big rooms (a big top, a stadium).
    let reach = Math.min(this.distance, plan.width > 24 ? 7 : 4);
    // The heads round about (a stand's crowd in the rows behind): the camera stops short of them.
    const lx = tx - origin.x;
    const lz = tz - origin.z;
    const heads: { x: number; z: number; top: number }[] = [];
    const nearBy = (x: number, z: number): boolean =>
      Math.abs(x - lx) < reach + 0.5 && Math.abs(z - lz) < reach + 0.5;
    for (const q of plan.people)
      if (q.seat !== null && nearBy(q.x, q.z)) heads.push({ x: q.x, z: q.z, top: q.seat + 1 });
    for (const f of plan.fans ?? [])
      if (nearBy(f.x, f.z)) heads.push({ x: f.x, z: f.z, top: f.y + TIER_SEAT + 1 });
    // Short of the first wall, the ceiling or the floor (a stand's steps) along the way back.
    for (let d = 0.2; d <= reach; d += 0.1) {
      const x = tx + dx * d - origin.x;
      const y = ty + dy * d - inside.lift;
      const z = tz + dz * d - origin.z;
      const round =
        plan.round !== undefined &&
        Math.hypot(x - plan.width / 2, z - plan.depth / 2) > plan.round - m;
      if (
        x < m ||
        x > plan.width - m ||
        z < m ||
        z > plan.depth - m ||
        round ||
        (!plan.open && y > plan.height - m) ||
        y < floorAt(plan, x, z) + m ||
        heads.some((h) => y < h.top && Math.hypot(x - h.x, z - h.z) < 0.4) ||
        // Tall furniture (a mill's shaft, a lift's core): the camera stops short of it.
        plan.items.some(
          (it) =>
            it.solid &&
            it.h > y &&
            Math.abs(x - it.x) < itemExtent(it).x / 2 + 0.15 &&
            Math.abs(z - it.z) < itemExtent(it).z / 2 + 0.15,
        )
      ) {
        reach = Math.max(0.2, d - 0.1);
        break;
      }
    }
    return { x: tx + dx * reach, y: ty + dy * reach, z: tz + dz * reach, tx, ty, tz };
  }

  /** The engine every frame; the ambience and a fire's crackle twice a second. */
  private sound(dt: number, intents: Intents): void {
    const audio = this.options.audio;
    if (!audio) return;
    if (this.driving?.flight) {
      const f = this.driving.flight;
      const kind = engineKind(this.driving.model);
      audio.engine(
        kind
          ? {
              kind,
              rpm: f.rotor,
              load: this.driving.aircraft?.kind === 'plane' ? f.throttle : f.rotor,
              speed: groundSpeed(f),
            }
          : null,
      );
    } else if (this.driving) {
      const s = this.driving.state;
      const kind = engineKind(this.driving.model);
      audio.engine(kind ? engineNote(kind, s.speed, intents.throttle, intents.brake) : null);
    } else if (this.riding) {
      const drive = intents.throttle > 0 || intents.brake > 0 ? 1 : 0;
      audio.engine(engineNote('train', this.riding.speed, drive, 0));
    } else audio.engine(null);
    // The horn while held: the vehicle's own, or the train's.
    this.horning =
      intents.horn &&
      ((!!this.driving && !this.driving.flight && !this.driving.rig.hasTurret) || !!this.riding);
    audio.horn(!this.horning ? null : this.driving ? engineKind(this.driving.model) : 'train');
    audio.siren(this.driving ? this.beacons.siren : null);

    this.soundTimer -= dt;
    if (this.soundTimer > 0 || !this.city) return;
    this.soundTimer = 0.5;
    const at = this.focus();
    const { tx, ty } = tileOf(at.x, at.z);
    let near = 0;
    for (const v of this.traffic?.vehicles ?? [])
      if (Math.hypot(v.x - at.x, v.z - at.z) < 60) near += 1;
    const striking = (this.options.disasters ?? []).some((d) => d.phase === 'impact') ? 1 : 0;
    audio.ambience(localAmbience(this.city.tiles, tx, ty, near, striking));
    // The nearest fire crackles within about 70 metres, louder as it gets closer.
    let nearest = Infinity;
    for (const f of this.fires) nearest = Math.min(nearest, Math.hypot(f.x - at.x, f.z - at.z));
    audio.crackle(Math.max(0, 1 - nearest / 70) ** 2);
  }

  /** The tile the Explorer (or their vehicle) is on, for centring the map on the way back. */
  endTile(): { x: number; y: number } {
    // Inside a Building: the Building's door, out on the map.
    const at = this.inside
      ? this.inside.outside
      : this.walker
        ? this.focus()
        : { x: (this.options.start.x + 0.5) * M, z: (this.options.start.y + 0.5) * M };
    const { tx, ty } = tileOf(at.x, at.z);
    const city = this.city;
    const w = city?.width ?? this.options.tiles.width;
    const h = city?.height ?? this.options.tiles.height;
    return { x: Math.min(Math.max(tx, 0), w - 1), y: Math.min(Math.max(ty, 0), h - 1) };
  }

  /**
   * Keeps the frame rate up on slower devices: every two seconds, if frames have averaged under
   * 50 a second, quality steps down a tier (resolution, then shadow detail and draw distances);
   * after six seconds with frames to spare it steps back up, never above where it started.
   */
  private adapt(dt: number): void {
    this.adaptTimer += dt;
    if (this.adaptTimer < 2 || this.frameTimes.length < 60) return;
    this.adaptTimer = 0;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    const fps = 1 / avg;
    const floor = this.options.lowQuality ? 2 : 0;
    if (fps < 50 && this.tier < QUALITY.length - 1) {
      this.setTier(this.tier + 1);
      this.headroom = 0;
    } else if (fps > 58 && this.tier > floor) {
      this.headroom += 1;
      if (this.headroom >= 3) {
        this.setTier(this.tier - 1);
        this.headroom = 0;
      }
    } else this.headroom = 0;
  }

  private setTier(tier: number): void {
    const before = QUALITY[this.tier]!;
    const q = QUALITY[tier]!;
    this.tier = tier;
    this.tierChanged = true;
    this.pedestrians?.setBudget(PEDESTRIANS.budgets[tier]!, this.camera.position);
    this.frameTimes.length = 0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.resize();
    const sun = this.daylight?.sun;
    if (sun && q.shadow !== before.shadow) {
      const size = Math.min(
        q.shadow,
        this.renderer.capabilities.maxTextureSize >= 8192 ? 4096 : 2048,
      );
      sun.shadow.map?.depthTexture?.dispose();
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(size, size);
    }
    if (this.scene.fog && 'density' in this.scene.fog)
      (this.scene.fog as { density: number }).density = 1.75 / q.far;
  }

  /** Freezes the scene (the Explorer panel is open over it), or carries on. */
  setFrozen(frozen: boolean): void {
    this.frozen = frozen;
    this.input.reset();
    if (frozen) {
      this.input.release();
      // Nothing moves behind the panel, so nothing is heard running either.
      this.options.audio?.engine(null);
      this.options.audio?.horn(null);
      this.options.audio?.siren(null);
      this.options.audio?.crackle(0);
      this.soundTimer = 0;
    }
    this.lastTime = performance.now();
  }

  /** Dresses the Explorer in a new look (loading any pieces it needs first). */
  async setLook(look: ExplorerLook): Promise<void> {
    this.look = look;
    const manifest = this.manifest;
    if (!manifest || !this.figure) return;
    const resolved = resolveLook(look, manifest.explorer);
    await loadLook(manifest.explorer, resolved, this.library);
    if (this.disposed || !this.figure) return;
    this.figure.dress(manifest.explorer, resolved, this.library);
  }

  /** The on-screen touch controls' way in (#117). */
  get touch(): TouchPad {
    return this.input.touch;
  }

  /** Switches running on or off (the HUD's Walk / Run button). */
  toggleRun(): void {
    this.input.touch.tap('runLock');
  }

  /** Switches an emergency vehicle's blue lights or siren on or off (the HUD's buttons). */
  toggleBeacon(which: 'lights' | 'siren'): void {
    this.input.touch.tap(which);
  }

  /** Captures the mouse for looking round (after a click). */
  capturePointer(): void {
    this.input.capture();
  }

  debug(): ExploreDebug {
    const w = this.walker;
    const at = w ? this.focus() : { x: 0, y: 0, z: 0 };
    const info = this.renderer.info;
    const avg = this.frameTimes.length
      ? this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length
      : 0;
    return {
      ready: this.ready,
      mode: this.mode,
      camera: this.cameraMode,
      yaw: this.yaw,
      pitch: this.pitch,
      position: { x: at.x, y: at.y, z: at.z },
      ride: this.onRide
        ? {
            kind: this.onRide.state.spec.kind,
            label: this.onRide.state.label,
            height: this.riderWorld()?.at.y ?? 0,
          }
        : null,
      ridden: this.ridden ? { ...this.ridden } : null,
      walkedTop: this.walkedTop,
      rides: this.rides?.rides.length ?? 0,
      tile: this.endTile(),
      surface:
        this.mode === 'walking'
          ? (w?.surface ?? 'ground')
          : (this.driving?.state.surface ?? 'track'),
      fps: avg > 0 ? 1 / avg : 0,
      memory: {
        geometries: info.memory.geometries,
        textures: this.gl.textures,
        buffers: this.gl.buffers,
      },
      drawCalls: this.post && this.tier <= 1 ? this.post.sceneStats.calls : info.render.calls,
      triangles:
        this.post && this.tier <= 1 ? this.post.sceneStats.triangles : info.render.triangles,
      instances: { near: this.instances?.stats.near ?? 0, far: this.instances?.stats.far ?? 0 },
      quality: this.tier,
      placed: Object.fromEntries(this.instances?.counts() ?? []),
      missing: this.missing,
      parked: this.parkedList.length,
      crowd: {
        drawn: this.crowd?.drawn ?? 0,
        movers: this.movers.length,
        first: this.movers[0]
          ? (({ x, z }) => ({ x, z }))(moverAt(this.movers[0], this.movers[0].speed * this.elapsed))
          : null,
        riders: this.crowd?.riders ?? [],
      },
      gear: {
        riding: this.gear?.spot.gear ?? null,
        spots: this.gearSpots.map((g) => ({
          gear: g.gear,
          x: g.x,
          y: g.y,
          z: g.z,
          taken: g.taken,
        })),
        gates: this.gates.map((g) => ({ x: g.x, z: g.z, open: g.open })),
      },
      fauna: {
        creatures: this.creatures.length,
        drawn: this.wildlife?.drawn ?? 0,
        species: this.creatures.reduce<Record<string, number>>((m, c) => {
          m[c.species] = (m[c.species] ?? 0) + 1;
          return m;
        }, {}),
        races: this.meetings.map((m) => ({
          phase: m.race.phase,
          runners: m.race.runners.length,
          lap: Math.round(Math.max(...m.race.runners.map((r) => r.s))),
          course: Math.round(m.race.course.length),
          ...((r) => (r ? { x: m.race.where(r).x, z: m.race.where(r).z } : { x: 0, z: 0 }))(
            m.race.runners[0],
          ),
          gap: ((g) => {
            if (!g) return null;
            const a = courseAt(m.race.course, g.s, 0);
            const b = courseAt(m.race.course, g.s, 1);
            return { x: a.x, z: a.z, out: Math.atan2(b.x - a.x, b.z - a.z) };
          })(m.race.gap),
        })),
        mounted: this.mounted?.species ?? null,
        near: this.creatures
          .map((c) => ({
            c,
            d: this.walker ? Math.hypot(c.x - this.walker.x, c.z - this.walker.z) : 0,
          }))
          .sort((a, b) => a.d - b.d)
          .slice(0, 6)
          .map(
            ({ c, d }) =>
              `${c.species}@${d.toFixed(1)}m^${(c.y - (this.walker?.y ?? 0)).toFixed(1)}`,
          ),
      },
      water: {
        sheets: this.waterLife?.waters.length ?? 0,
        swimmers: this.waterLife?.swimmers.length ?? 0,
        drops: this.waterLife?.splashes.live.drops ?? 0,
        rings: this.waterLife?.splashes.live.rings ?? 0,
        explorer: this.waterLife?.explorerIn
          ? `${this.waterLife.explorerIn.kind}:${this.waterLife.explorerIn.style}`
          : null,
        ring: this.waterLife?.inRing ?? false,
        list: (this.waterLife?.waters ?? []).map((w) => ({
          family: w.family,
          kind: w.kind,
          x: (w.x0 + w.x1) / 2,
          z: (w.z0 + w.z1) / 2,
          y: w.y,
          area: Math.round(w.area),
        })),
      },
      visitors: this.visitorDebug(),
      inside: this.inside
        ? {
            name: this.inside.plan.name,
            kind: this.inside.plan.kind,
            people: this.visitorLife?.visitors.length ?? 0,
            drawn: this.visitorCrowd?.drawn ?? 0,
            doing: this.doing?.spot.kind ?? null,
            spots: this.inside.plan.spots.map((p) => p.kind),
          }
        : null,
      vehicle: this.driving?.model ?? null,
      towing: (this.driving ? (this.towed.get(this.driving.state)?.carts ?? []) : []).map(
        ({ state: c }) => ({ x: c.x, z: c.z, yaw: c.yaw }),
      ),
      flight:
        this.driving?.flight && this.flyWorld
          ? {
              airborne: this.driving.flight.airborne,
              altitude: altitude(this.driving.flight, this.flyWorld),
              throttle: this.driving.flight.throttle,
              rotor: this.driving.flight.rotor,
            }
          : null,
      traffic: this.traffic?.vehicles.length ?? 0,
      pedestrians: this.pedestrians?.people.length ?? 0,
      pedestriansShown: this.pedBodies.size,
      trains: this.trains.length,
      shadows: {
        enabled: this.renderer.shadowMap.enabled,
        map: !!this.daylight?.sun.shadow.map,
        sun: this.daylight ? this.daylight.sun.position.toArray().map((v) => Math.round(v)) : [],
        target: this.daylight
          ? this.daylight.sun.target.position.toArray().map((v) => Math.round(v))
          : [],
      },
      figure: !!this.figure && this.manifest !== null && this.manifest.explorer.figures.length > 0,
      effects: this.effects?.stats ?? { particles: 0, sources: 0, fires: 0, monster: false },
      flooded: this.flooded.length,
      sound: { steps: this.steps, lastStep: this.lastStep },
      controls: {
        lamps: this.signals?.count ?? 0,
        cameras: this.cameras?.count ?? 0,
        caught: this.cameras?.caught ?? 0,
      },
      beacons: {
        horn: this.horning,
        lights: !!this.driving?.rig.lightsOn,
        siren: !!this.driving && this.beacons.siren !== null,
        sirenTone: this.driving ? this.beacons.siren : null,
      },
    };
  }

  /**
   * Test hook: puts the Explorer beside the nearest parked vehicle (or parked emergency vehicle) or train,
   * facing it. Returns false when there is none.
   */
  standBeside(kind: 'parked' | 'emergency' | 'train', model?: string): boolean {
    if (this.inside) this.goOutside();
    const w = this.walker;
    const move = this.move;
    if (!w || !move) return false;
    let best: { x: number; z: number; yaw: number; width: number; length: number } | null = null;
    let bestD = Infinity;
    const consider = (x: number, z: number, yaw: number, width: number, length = 4): void => {
      const d = Math.hypot(x - w.x, z - w.z);
      if (d < bestD) {
        bestD = d;
        best = { x, z, yaw, width, length };
      }
    };
    if (kind === 'train') {
      for (const c of this.carBoxes) consider(c.x, c.z, c.yaw, 3);
    } else {
      for (const v of this.parkedList)
        if (
          (kind === 'parked' || this.hasBeacons(v.model)) &&
          (!model || v.model.startsWith(model))
        )
          consider(v.x, v.z, v.yaw, this.specOf(v.model).width, this.specOf(v.model).length);
    }
    const b = best as { x: number; z: number; yaw: number; width: number; length: number } | null;
    if (!b) return false;
    // Beside it, else (a bicycle in a crowded rack) off one end.
    const spots: { x: number; z: number }[] = [];
    for (const extra of [0.9, 1.6])
      for (const side of [1, -1]) {
        const off = b.width / 2 + extra;
        spots.push({
          x: b.x - Math.cos(b.yaw) * off * side,
          z: b.z + Math.sin(b.yaw) * off * side,
        });
      }
    for (const end of [-1, 1]) {
      const off = b.length / 2 + 0.8;
      spots.push({ x: b.x + Math.sin(b.yaw) * off * end, z: b.z + Math.cos(b.yaw) * off * end });
    }
    for (const side of [1, -1]) {
      const off = b.width / 2 + 2.3;
      spots.push({ x: b.x - Math.cos(b.yaw) * off * side, z: b.z + Math.sin(b.yaw) * off * side });
    }
    for (const { x, z } of spots) {
      const s = standAt(move, x, z, (this.city?.groundHeight(x, z) ?? 0) + 0.3);
      if (!s) continue;
      w.x = x;
      w.z = z;
      w.y = s.y;
      w.vx = w.vz = w.vy = 0;
      this.yaw = Math.atan2(b.x - x, b.z - z);
      w.facing = this.yaw;
      this.prompt = this.promptNow();
      return true;
    }
    return false;
  }

  /** Test hook: places the Explorer on a tile, facing along yaw (and the camera at `pitch`). */
  /** Puts the Explorer at the boarding point of the nearest ride of `kind`; false if none. */
  /** Test hook: stands the Explorer beside the nearest creature of `species`, facing it. */
  standByAnimal(species: string): boolean {
    const w = this.walker;
    if (!w || this.mode !== 'walking') return false;
    let best: Creature | null = null;
    for (const c of this.creatures)
      if (c.species === species && !c.mounted)
        if (!best || Math.hypot(c.x - w.x, c.z - w.z) < Math.hypot(best.x - w.x, best.z - w.z))
          best = c;
    if (!best) return false;
    best.wait = 30;
    best.target = null;
    w.x = best.x + Math.sin(best.yaw + Math.PI / 2) * 1.6;
    w.z = best.z + Math.cos(best.yaw + Math.PI / 2) * 1.6;
    w.y = best.y;
    w.vx = w.vz = w.vy = 0;
    w.facing = Math.atan2(best.x - w.x, best.z - w.z);
    return true;
  }

  standAtRide(kind: string): boolean {
    const w = this.walker;
    if (!w || !this.move || this.mode !== 'walking') return false;
    let best: Vector3 | null = null;
    for (const r of this.rides?.rides ?? []) {
      if (r.state.spec.kind !== kind) continue;
      const b = r.state.spec.board;
      const p = rideToWorld(r, new Vector3(b[0], b[1], b[2]));
      if (!best || Math.hypot(p.x - w.x, p.z - w.z) < Math.hypot(best.x - w.x, best.z - w.z))
        best = p;
    }
    if (!best) return false;
    const st = standAt(this.walk ?? this.move, best.x, best.z, best.y + 1.5);
    w.x = best.x;
    w.z = best.z;
    w.y = st?.y ?? best.y;
    w.vx = w.vz = w.vy = 0;
    return true;
  }

  /**
   * Test hook: goes into the room of a Building with `frame` (through its own door when the city
   * has one, else through any Building's). False when it has no room inside.
   */
  enterRoom(frame: string): boolean {
    if (this.inside) this.goOutside();
    const any = this.doors[0];
    if (!any || !interiorKind(frame) || this.mode !== 'walking') return false;
    const door = this.doors.find((d) => d.placement.frame === frame) ?? {
      placement: { ...any.placement, frame },
      site: any.site,
    };
    this.goInside(door);
    return this.inside !== null;
  }

  /** Test hook: stands the Explorer within reach of the room's first free spot of `kind`. */
  standAtSpot(kind: string): boolean {
    const inside = this.inside;
    const w = this.walker;
    if (!inside || !w) return false;
    this.doing = null;
    const { origin, plan } = inside;
    for (const spot of plan.spots) {
      if (spot.kind !== kind) continue;
      // The nearest clear floor to it, still in its reach.
      for (let r = 0; r <= spot.r * 0.9; r += 0.15)
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
          const x = origin.x + spot.x + Math.sin(a) * r;
          const z = origin.z + spot.z - Math.cos(a) * r;
          if (spot.kind !== 'sit' && this.interiorHits(x, z, 0.05, 0.3)) continue;
          w.x = x;
          w.z = z;
          w.y = inside.lift + floorAt(plan, x - origin.x, z - origin.z);
          w.facing = spot.seat
            ? spot.seat.yaw
            : Math.atan2(origin.x + spot.x - x, origin.z + spot.z - z);
          this.yaw = w.facing;
          if (this.spotNear() !== spot) continue;
          return true;
        }
    }
    return false;
  }

  /** Turns the camera (debug hooks): yaw, pitch, and how far behind it is (metres). */
  aim(yaw: number, pitch: number, distance?: number): void {
    this.yaw = yaw;
    this.pitch = Math.min(CAMERA.maxPitch, Math.max(CAMERA.minPitch, pitch));
    if (distance !== undefined) this.distance = distance;
  }

  teleport(x: number, y: number, yaw: number, pitch?: number, underground = false): void {
    if (pitch !== undefined)
      this.pitch = Math.min(CAMERA.maxPitch, Math.max(CAMERA.minPitch, pitch));
    if (!this.walker || !this.move) return;
    // Out of any Building first: the tile is out in the city.
    if (this.inside) this.goOutside();
    this.walker.x = (x + 0.5) * M;
    this.walker.z = (y + 0.5) * M;
    const tunnel = underground ? this.city?.tunnelFloorAt(this.walker.x, this.walker.z) : null;
    const ground = this.city?.groundHeight(this.walker.x, this.walker.z) ?? 0;
    // On whatever floor is there to stand on at ground level (a pavement, a platform's step).
    const floor = this.walk?.surfaceAt(this.walker.x, this.walker.z, ground + 0.05, 0.6)?.y;
    this.walker.y = tunnel?.y ?? Math.max(ground, floor ?? ground);
    this.yaw = yaw;
    this.walker.facing = yaw;
    // Standing still where it lands: no stride carried over from where it was.
    this.walker.vx = 0;
    this.walker.vz = 0;
    this.walker.vy = 0;
    this.walkedTop = this.walker.y;
    // Driving on the ground, the vehicle comes too, facing the same way and at rest.
    const d = this.mode === 'driving' ? this.driving : null;
    if (d) {
      d.state.x = this.walker.x;
      d.state.z = this.walker.z;
      d.state.y = this.walker.y;
      d.state.yaw = yaw;
      d.state.speed = 0;
    }
  }

  /**
   * Frees every GPU resource and listener. Returns what the renderer still counted as alive
   * just before it was destroyed (the e2e leak check expects nothing).
   */
  dispose(): GpuMemory {
    if (this.disposed) return { geometries: 0, textures: 0, buffers: 0 };
    this.disposed = true;
    this.running = false;
    window.removeEventListener('resize', this.onResize);
    this.input.dispose();
    // Every InstancedMesh still in the scene frees its instance matrix and colour buffers (its
    // geometry and material are freed by whoever owns them, below).
    this.scene.traverse((o) => {
      if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose();
    });
    this.instances?.dispose();
    this.signals?.dispose();
    this.cameras?.dispose();
    this.barriers?.dispose();
    this.parked?.dispose();
    this.crowd?.dispose();
    if (this.inside) {
      this.visitorCrowd?.dispose();
      this.visitorCrowd = this.inside.outside.crowd;
      this.inside.room.dispose();
      this.inside = null;
    }
    this.visitorCrowd?.dispose();
    this.waterLife?.dispose();
    this.rideRiders?.dispose();
    this.wildlife?.dispose();
    for (const m of this.meetings) m.dispose();
    this.rides?.dispose();
    this.gateRigs?.dispose();
    this.gearRigs?.dispose();
    for (const rig of this.trafficRigs.values()) rig.dispose();
    for (const rig of this.trainRigs.values()) rig.dispose();
    for (const l of this.loose) l.rig.dispose();
    for (const towed of this.towed.values()) for (const c of towed.carts) c.rig.dispose();
    this.driving?.rig.dispose();
    this.figure?.dispose();
    for (const body of this.pedBodies.values()) body.dispose();
    this.pedBodies.clear();
    this.pedMaterials?.solid.dispose();
    this.pedMaterials?.clear.dispose();
    this.effects?.dispose();
    this.daylight?.dispose();
    this.post?.dispose();
    this.post = null;
    this.grass?.dispose();
    this.grass = null;
    // Ground meshes and the water own their geometry.
    this.world.traverse((o) => {
      const mesh = o as Mesh;
      if (
        mesh.isMesh &&
        (mesh.name.startsWith('ground-') || mesh.name === 'water' || mesh.name === 'flood')
      )
        mesh.geometry.dispose();
    });
    const white = this.ground?.userData['white'] as Texture | undefined;
    white?.dispose();
    this.ground?.dispose();
    this.water?.material.dispose();
    this.flood?.material.dispose();
    this.solid.dispose();
    this.clear.dispose();
    this.zoneClear.dispose();
    this.library.dispose();
    this.scene.clear();
    this.renderer.renderLists.dispose();
    const geometries = this.renderer.info.memory.geometries;
    this.renderer.dispose();
    // What is still alive on the GPU once everything, the renderer too, has been disposed.
    const left = { geometries, textures: this.gl.textures, buffers: this.gl.buffers };
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    return left;
  }
}

function poseTraffic(rig: VehicleRig, v: TrafficVehicle): void {
  rig.pose(v.x, v.y, v.z, v.yaw, 0, 0, v.wheelTurn, 0);
}

/**
 * Counts the textures and buffers created on a WebGL context that are not yet deleted, so leaving
 * Explore can prove it freed everything on the GPU (Three's own counters are bookkeeping only).
 * WebGL's own placeholder textures, made before this is called, are not counted.
 */
function countLive(gl: WebGLRenderingContext | WebGL2RenderingContext): {
  textures: number;
  buffers: number;
} {
  const live = { textures: 0, buffers: 0 };
  const createTexture = gl.createTexture.bind(gl);
  const deleteTexture = gl.deleteTexture.bind(gl);
  const createBuffer = gl.createBuffer.bind(gl);
  const deleteBuffer = gl.deleteBuffer.bind(gl);
  gl.createTexture = () => {
    const t = createTexture();
    if (t) live.textures += 1;
    return t;
  };
  gl.deleteTexture = (t) => {
    if (t) live.textures -= 1;
    deleteTexture(t);
  };
  gl.createBuffer = () => {
    const b = createBuffer();
    if (b) live.buffers += 1;
    return b;
  };
  gl.deleteBuffer = (b) => {
    if (b) live.buffers -= 1;
    deleteBuffer(b);
  };
  return live;
}
