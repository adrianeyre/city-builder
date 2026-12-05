/**
 * Mouse and keyboard input (PRD §4.1): drag to pan (right or middle button, or left with the pan
 * tool), wheel to zoom, keyboard pan/zoom/shortcuts from the keymap, optional edge-scroll, and
 * drag gestures for the road and bulldoze tools with a live preview before release.
 */
import {
  buildingFootprint,
  canPlaceFloodWall,
  canPlacePowerLine,
  canZone,
  commandCost,
  isBankrupt,
  placementProblem,
  lockedReason,
  rectTiles,
  roadLine,
  undergroundProblem,
  UNDERGROUND_LAYER,
  terraformPlan,
  type Command,
} from '../sim/commands';
import {
  junctionProblem,
  planNetwork,
  type BridgeId,
  type NetworkId,
  type NetworkOptions,
} from '../sim/networks';
import {
  costOf,
  footprintOf,
  isLeisureId,
  isParkId,
  isPowerPlantId,
  isWaterPumpId,
  isPlaceableName,
  type PlaceableName,
} from '../sim/placeables';
import { JUNCTION_TYPE, TRAFFIC_CONTROL_TYPES, type TrafficControlId } from '../data/transport';
import { COSTS } from '../sim/balance';
import { trafficControlProblem } from '../sim/trafficControl';
import { tunnelEntranceProblem } from '../sim/tunnels';
import type { Speed } from '../sim/tick';
import { Density, GameMode, Zone, type TilePos, type World, type ZoneType } from '../sim/world';
import { formatMoney } from '../ui/format';
import { existingReach, placementReach, reachOf } from '../render/coverage';
import type { PreviewKind, PreviewTile } from '../render/overlay';
import type { WorldView } from '../render/worldView';
import {
  isNetworkTool,
  isUndergroundTool,
  isCliffTool,
  isTerrainTool,
  isZoneTool,
  TERRAIN_TOOLS,
  type GameState,
  type UndergroundTool,
  type NetworkTool,
  type Tool,
  type ZoneTool,
} from '../ui/store';
import type { TileMirror } from '../worker/mirror';
import { actionFor, DEFAULT_KEYMAP, HELD_ACTIONS, type Action, type KeyMap } from './keymap';

/** Keyboard and edge-scroll pan speed in viewport pixels per second. */
const PAN_SPEED = 900;
/** Width of the edge-scroll band in viewport pixels. */
const EDGE_SIZE = 18;
/** Wheel distance (pixels) that triggers one zoom step; trackpads send many small deltas. */
const WHEEL_STEP = 60;
/** Pointer movement (pixels) before a left press with the pan tool counts as a drag. */
const DRAG_THRESHOLD = 3;

export interface InputTarget {
  readonly view: WorldView;
  readonly mirror: TileMirror;
  state(): GameState;
  setHovered(tile: TilePos | null): void;
  setCursor(point: { px: number; py: number } | null): void;
  setTool(tool: Tool): void;
  setToolHint(hint: string | null): void;
  setToolCost(cost: number | null): void;
  /**
   * Applies a Command that the map on screen says will build nothing, for `problem`. The
   * simulation has the last word (the map on screen can lag it by a moment), so the player is told
   * why only if it really changes nothing.
   */
  executeOrExplain(command: Command, tool: ActiveTool, problem: string): void;
  /** Picks the previous (-1) or next (+1) Bridge type for the current network tool. */
  cycleBridge(step: -1 | 1): void;
  toggleLevelCrossings(): void;
  /** Shows the query panel for a tile. */
  query(tile: TilePos): void;
  setSpeed(speed: Speed): void;
  togglePause(): void;
  undo(): void;
  redo(): void;
  toggleSeeThrough(): void;
  toggleEdgeScroll(): void;
  /** Shows or hides the underground view (water pipes and power cables). */
  toggleUnderground(): void;
  /** The density the zone tools paint. */
  setDensity(density: Density): void;
  /** Shows the next heatmap (or none after the last). */
  cycleHeatmap(): void;
  /** Turns the map a quarter turn clockwise (1) or anticlockwise (-1) on screen. */
  rotate(turns: 1 | -1): void;
  openBudget(): void;
  openSaves(): void;
  /** Opens one of the HUD's dialogs (advisors, disasters, settings). */
  openPanel(panel: 'advisors' | 'disasters' | 'settings'): void;
  execute(command: Command): void;
}

type Drag =
  | {
      readonly kind: 'pan';
      readonly pointerId: number;
      lastPx: number;
      lastPy: number;
      moved: boolean;
      /** With the Query tool: the tile to inspect if the press ends without moving the map. */
      readonly query?: TilePos | null;
    }
  | {
      readonly kind: 'tool';
      readonly pointerId: number;
      readonly tool: ActiveTool;
      readonly start: TilePos;
    };

/** Every tool except pan and query changes tiles. */
export type ActiveTool = Exclude<Tool, 'pan' | 'query'>;

const ZONE_OF: Record<ZoneTool, ZoneType> = {
  residential: Zone.Residential,
  commercial: Zone.Commercial,
  industrial: Zone.Industrial,
};

export function isPlaceTool(tool: Tool): tool is PlaceableName {
  return isPlaceableName(tool);
}

/** The tool each keyboard action selects. */
export const ACTION_TOOLS: Partial<Record<Action, Tool>> = {
  toolPan: 'pan',
  toolQuery: 'query',
  toolRoad: 'road',
  toolBulldoze: 'bulldoze',
  toolResidential: 'residential',
  toolCommercial: 'commercial',
  toolIndustrial: 'industrial',
  toolPowerLine: 'powerLine',
  toolPowerPlant: 'powerPlant',
  toolWaterPump: 'waterPump',
  toolFireStation: 'fireStation',
  toolPoliceStation: 'policeStation',
  toolClinic: 'clinic',
  toolHospital: 'hospital',
  toolSchool: 'school',
  toolFootballStadium: 'footballStadium',
  toolIceRink: 'iceRink',
  toolRail: 'rail',
  toolStation: 'station',
  toolMotorway: 'motorway',
  toolJunction: 'junction',
  toolTrafficLights: 'trafficLights',
  toolRoundabout: 'roundabout',
  toolSpeedCamera: 'speedCamera',
  toolSpeedCameraVan: 'speedCameraVan',
  toolZebraCrossing: 'zebraCrossing',
  toolPelicanCrossing: 'pelicanCrossing',
  toolPuffinCrossing: 'puffinCrossing',
  toolToucanCrossing: 'toucanCrossing',
  toolPegasusCrossing: 'pegasusCrossing',
  toolCentralReservation: 'centralReservation',
  toolAirport: 'airport',
  toolBusStop: 'busStop',
  toolFloodWall: 'floodWall',
  toolWaterPipe: 'waterPipe',
  toolPowerCable: 'powerCable',
  toolRaiseLand: 'raiseLand',
  toolLowerLand: 'lowerLand',
  toolRockFace: 'rockFace',
  toolTunnelEntrance: 'tunnelEntrance',
  toolRoadTunnel: 'roadTunnel',
  toolRailTunnel: 'railTunnel',
  toolSmallPark: 'smallPark',
  toolPlaza: 'plaza',
  toolLargePark: 'largePark',
  toolMonument: 'monument',
  toolClockTower: 'clockTower',
  toolObservationWheel: 'observationWheel',
  toolFireHeadquarters: 'fireHeadquarters',
  toolFirePost: 'firePost',
  toolPoliceHeadquarters: 'policeHeadquarters',
  toolPoliceBox: 'policeBox',
  toolCourthouse: 'courthouse',
  toolPrison: 'prison',
  toolAmbulanceStation: 'ambulanceStation',
  toolCareHome: 'careHome',
  toolPharmacy: 'pharmacy',
  toolLibrary: 'library',
  toolNursery: 'nursery',
  toolCollege: 'college',
  toolUniversity: 'university',
  toolPlayground: 'playground',
  toolPicnicArea: 'picnicArea',
  toolCommunityGarden: 'communityGarden',
  toolSplashPad: 'splashPad',
  toolBasketballCourt: 'basketballCourt',
  toolAllotments: 'allotments',
  toolSkatePark: 'skatePark',
  toolTennisCourts: 'tennisCourts',
  toolBowlingGreen: 'bowlingGreen',
  toolDuckPond: 'duckPond',
  toolRoseGarden: 'roseGarden',
  toolBandstand: 'bandstand',
  toolWildflowerMeadow: 'wildflowerMeadow',
  toolDogPark: 'dogPark',
  toolRockGarden: 'rockGarden',
  toolHedgeMaze: 'hedgeMaze',
  toolTownHall: 'townHall',
  toolCathedral: 'cathedral',
  toolParishChurch: 'parishChurch',
  toolCastleKeep: 'castleKeep',
  toolWindmill: 'windmill',
  toolLighthouse: 'lighthouse',
  toolPagoda: 'pagoda',
  toolMemorialArch: 'memorialArch',
  toolBroadcastTower: 'broadcastTower',
  toolObservatory: 'observatory',
  toolPalmHouse: 'palmHouse',
  toolCinema: 'cinema',
  toolTheatre: 'theatre',
  toolConcertHall: 'concertHall',
  toolMuseum: 'museum',
  toolArtGallery: 'artGallery',
  toolAquarium: 'aquarium',
  toolZoo: 'zoo',
  toolLido: 'lido',
  toolBowlingAlley: 'bowlingAlley',
  toolFunfair: 'funfair',
  toolFireTrainingGround: 'fireTrainingGround',
  toolFireWatchtower: 'fireWatchtower',
  toolMountedPolice: 'mountedPolice',
  toolPoliceTrainingCollege: 'policeTrainingCollege',
  toolDentalSurgery: 'dentalSurgery',
  toolChildrensHospital: 'childrensHospital',
  toolAirAmbulanceBase: 'airAmbulanceBase',
  toolSecondarySchool: 'secondarySchool',
  toolArtSchool: 'artSchool',
  toolResearchInstitute: 'researchInstitute',
  toolConservatoire: 'conservatoire',
  toolSportsCentre: 'sportsCentre',
  toolVelodrome: 'velodrome',
  toolRacecourse: 'racecourse',
  toolTankMuseum: 'tankMuseum',
  toolRocketPad: 'rocketPad',
  toolBalloonField: 'balloonField',
  toolWatersportsLake: 'watersportsLake',
  toolDodgems: 'dodgems',
  toolMotocross: 'motocross',
  toolMiniatureRailway: 'miniatureRailway',
  toolZipWire: 'zipWire',
  toolAerodrome: 'aerodrome',
  toolMonsterTruckArena: 'monsterTruckArena',
  toolGolfCourse: 'golfCourse',
  toolArcade: 'arcade',
  toolCasino: 'casino',
  toolNightclub: 'nightclub',
  toolPlanetarium: 'planetarium',
  toolScienceCentre: 'scienceCentre',
  toolOperaHouse: 'operaHouse',
  toolWaterPark: 'waterPark',
  toolClimbingCentre: 'climbingCentre',
  toolCricketGround: 'cricketGround',
  toolGoKartTrack: 'goKartTrack',
  toolCircusTent: 'circusTent',
  toolFountain: 'fountain',
  toolJapaneseGarden: 'japaneseGarden',
  toolSculptureGarden: 'sculptureGarden',
  toolBoatingLake: 'boatingLake',
  toolMiniGolf: 'miniGolf',
  toolOutdoorGym: 'outdoorGym',
  toolAdventurePlayground: 'adventurePlayground',
  toolOrchard: 'orchard',
  toolCityFarm: 'cityFarm',
  toolArboretum: 'arboretum',
  toolBmxTrack: 'bmxTrack',
  toolButterflyHouse: 'butterflyHouse',
  toolVictoryColumn: 'victoryColumn',
  toolObelisk: 'obelisk',
  toolAbbeyRuins: 'abbeyRuins',
  toolStoneCircle: 'stoneCircle',
  toolMarketCross: 'marketCross',
  toolObservationTower: 'observationTower',
  toolMosque: 'mosque',
  toolSynagogue: 'synagogue',
  toolHinduTemple: 'hinduTemple',
  toolBiodome: 'biodome',
  toolStatelyHome: 'statelyHome',
  toolAmphitheatre: 'amphitheatre',
  toolDieselGenerator: 'dieselGenerator',
  toolWindTurbine: 'windTurbine',
  toolWindFarm: 'windFarm',
  toolSolarFarm: 'solarFarm',
  toolGasPowerStation: 'gasPowerStation',
  toolBiomassPowerStation: 'biomassPowerStation',
  toolEnergyFromWaste: 'energyFromWaste',
  toolGeothermalPowerStation: 'geothermalPowerStation',
  toolTidalPowerStation: 'tidalPowerStation',
  toolHydroelectricPowerStation: 'hydroelectricPowerStation',
  toolSolarTower: 'solarTower',
  toolNuclearPowerStation: 'nuclearPowerStation',
  toolFusionReactor: 'fusionReactor',
  toolWindPump: 'windPump',
  toolRainwaterTanks: 'rainwaterTanks',
  toolBoreholePump: 'boreholePump',
  toolWaterTower: 'waterTower',
  toolIntakeTower: 'intakeTower',
  toolPumpingStation: 'pumpingStation',
  toolDesalinationPlant: 'desalinationPlant',
  toolTreatmentWorks: 'treatmentWorks',
};

/** The Command each underground tool issues. */
const UNDERGROUND_COMMAND = {
  waterPipe: 'placeWaterPipe',
  powerCable: 'placePowerCable',
  roadTunnel: 'placeRoadTunnel',
  railTunnel: 'placeRailTunnel',
} as const satisfies Record<UndergroundTool, keyof typeof UNDERGROUND_LAYER>;

/** The control each traffic-control tool puts up (ADR-0017, ADR-0018). */
const CONTROL_OF = {
  trafficLights: 'lights',
  roundabout: 'roundabout',
  speedCamera: 'speedCamera',
  speedCameraVan: 'speedCameraVan',
  zebraCrossing: 'zebra',
  pelicanCrossing: 'pelican',
  puffinCrossing: 'puffin',
  toucanCrossing: 'toucan',
  pegasusCrossing: 'pegasus',
  centralReservation: 'reservation',
} as const satisfies Record<string, TrafficControlId>;

function isControlTool(tool: Tool): tool is keyof typeof CONTROL_OF {
  return Object.hasOwn(CONTROL_OF, tool);
}

/** The network a network tool draws. */
const NETWORK_OF: Record<NetworkTool, NetworkId> = {
  road: 'road',
  rail: 'rail',
  motorway: 'motorway',
};

/**
 * The player's tool choices, passed to Commands and previews: Bridge types and Level crossings for
 * the network tools, and the density the zone tools paint.
 */
export interface NetworkToolOptions {
  readonly bridges?: Readonly<Partial<Record<NetworkId, BridgeId>>>;
  readonly levelCrossings?: boolean;
  readonly density?: Density;
  /** True in the underground view: the bulldozer then clears only pipes, cables and tunnels. */
  readonly underground?: boolean;
}

function networkOptions(tool: NetworkTool, options: NetworkToolOptions): NetworkOptions {
  const bridge = options.bridges?.[NETWORK_OF[tool]];
  return {
    ...(bridge !== undefined && { bridge }),
    ...(options.levelCrossings !== undefined && { levelCrossings: options.levelCrossings }),
  };
}

/** The Command a finished drag of `tool` from `start` to `end` issues. */
export function commandFor(
  tool: ActiveTool,
  start: TilePos,
  end: TilePos,
  options: NetworkToolOptions = {},
): Command {
  switch (tool) {
    case 'road':
      return { type: 'placeRoad', from: start, to: end, ...networkOptions(tool, options) };
    case 'rail':
      return { type: 'placeRail', from: start, to: end, ...networkOptions(tool, options) };
    case 'motorway':
      return { type: 'placeMotorway', from: start, to: end, ...networkOptions(tool, options) };
    case 'junction':
      return { type: 'placeJunction', at: end };
    case 'tunnelEntrance':
      return { type: 'placeTunnelPortal', at: end };
    case 'trafficLights':
    case 'roundabout':
    case 'speedCamera':
    case 'speedCameraVan':
    case 'zebraCrossing':
    case 'pelicanCrossing':
    case 'puffinCrossing':
    case 'toucanCrossing':
    case 'pegasusCrossing':
    case 'centralReservation':
      return { type: 'placeTrafficControl', at: end, control: CONTROL_OF[tool] };
    case 'powerLine':
      return { type: 'placePowerLine', from: start, to: end };
    case 'floodWall':
      return { type: 'placeFloodWall', from: start, to: end };
    case 'waterPipe':
    case 'powerCable':
    case 'roadTunnel':
    case 'railTunnel':
      return { type: UNDERGROUND_COMMAND[tool], from: start, to: end };
    case 'bulldoze':
      return {
        type: 'bulldoze',
        from: start,
        to: end,
        ...(options.underground === true && { underground: true }),
      };
    case 'raiseLand':
    case 'lowerLand':
      return { type: 'terraform', from: start, to: end, direction: TERRAIN_TOOLS[tool] };
    case 'rockFace':
      return { type: 'terraform', from: start, to: end, direction: 'raise', cliff: true };
    case 'residential':
    case 'commercial':
    case 'industrial':
      return {
        type: 'paintZone',
        from: start,
        to: end,
        zone: ZONE_OF[tool],
        ...(options.density === Density.High && { density: Density.High }),
      };
    default:
      return { type: 'placeBuilding', kind: tool, at: end };
  }
}

/** Preview colour for a tool: Service buildings and Leisure venues share one each. */
export function previewKindFor(tool: ActiveTool): PreviewKind {
  if (tool === 'station' || tool === 'airport' || tool === 'busStop') return tool;
  if (isPlaceTool(tool) && isParkId(tool)) return 'park';
  if (isPlaceTool(tool) && isPowerPlantId(tool)) return 'powerPlant';
  if (isPlaceTool(tool) && isWaterPumpId(tool)) return 'waterPump';
  if (isPlaceTool(tool)) return isLeisureId(tool) ? 'leisure' : 'service';
  return tool as PreviewKind;
}

/** Tiles a drag of `tool` would affect, each marked valid or not. Shared by the preview and tests. */
export function previewTilesFor(
  world: World,
  tool: ActiveTool,
  from: TilePos,
  to: TilePos,
  population?: number,
  options: NetworkToolOptions = {},
): PreviewTile[] {
  const inside = ({ x, y }: TilePos): boolean =>
    x >= 0 && y >= 0 && x < world.width && y < world.height;
  if (isNetworkTool(tool)) {
    const plan = planNetwork(world, NETWORK_OF[tool], from, to, networkOptions(tool, options));
    return plan.tiles.map(({ x, y, valid, bridge }) => ({ x, y, valid, bridge }));
  }
  if (tool === 'junction')
    return inside(to)
      ? [{ x: to.x, y: to.y, valid: junctionProblem(world, to.x, to.y) === null }]
      : [];
  if (tool === 'tunnelEntrance')
    return inside(to)
      ? [{ x: to.x, y: to.y, valid: tunnelEntranceProblem(world, to.x, to.y) === null }]
      : [];
  if (isControlTool(tool))
    return inside(to)
      ? [
          {
            x: to.x,
            y: to.y,
            valid: trafficControlProblem(world, to.x, to.y, CONTROL_OF[tool]) === null,
          },
        ]
      : [];
  if (isPlaceTool(tool)) {
    const valid = placementProblem(world, tool, to, population) === null;
    return buildingFootprint(tool, to)
      .filter(inside)
      .map(({ x, y }) => ({ x, y, valid }));
  }
  if (tool === 'powerLine') {
    return roadLine(from, to)
      .filter(inside)
      .map(({ x, y }) => ({ x, y, valid: canPlacePowerLine(world, x, y) }));
  }
  if (tool === 'floodWall') {
    return roadLine(from, to)
      .filter(inside)
      .map(({ x, y }) => ({ x, y, valid: canPlaceFloodWall(world, x, y) }));
  }
  if (isUndergroundTool(tool)) {
    const type = UNDERGROUND_COMMAND[tool];
    return roadLine(from, to)
      .filter(inside)
      .map(({ x, y }) => ({ x, y, valid: undergroundProblem(world, type, x, y) === null }));
  }
  if (isTerrainTool(tool)) {
    const moving = new Set(
      terraformPlan(world, from, to, TERRAIN_TOOLS[tool], isCliffTool(tool)).tiles,
    );
    return rectTiles(from, to)
      .filter(inside)
      .map(({ x, y }) => ({ x, y, valid: moving.has(y * world.width + x) }));
  }
  return rectTiles(from, to)
    .filter(inside)
    .map(({ x, y }) => ({
      x,
      y,
      // Bulldozing an empty tile is harmless, so only zones have invalid tiles in a rectangle.
      valid: tool === 'bulldoze' ? true : canZone(world, x, y),
    }));
}

/**
 * A short explanation when `tool` cannot act on `tile`, for the HUD. While a network tool is
 * dragged from `from`, it explains the whole drag: a Span too long for the picked Bridge type, a
 * Bridge with no land at one end, or a crossing that is not allowed at the same level.
 */
export function toolHintFor(
  world: World,
  tool: Tool,
  tile: TilePos | null,
  population?: number,
  options: NetworkToolOptions = {},
  from: TilePos | null = null,
): string | null {
  // A locked Leisure venue or Airport says so even before the cursor is over the map.
  if (isPlaceTool(tool) && population !== undefined) {
    const locked = lockedReason(tool, population, world.mode);
    if (locked) return locked;
  }
  if (!tile || tool === 'pan' || tool === 'query' || tool === 'bulldoze') return null;
  if (isPlaceTool(tool)) return placementProblem(world, tool, tile, population);
  if (isNetworkTool(tool))
    return planNetwork(world, NETWORK_OF[tool], from ?? tile, tile, networkOptions(tool, options))
      .problem;
  if (tool === 'junction') return junctionProblem(world, tile.x, tile.y);
  if (tool === 'tunnelEntrance') return tunnelEntranceProblem(world, tile.x, tile.y);
  if (isControlTool(tool)) return trafficControlProblem(world, tile.x, tile.y, CONTROL_OF[tool]);
  if (tool === 'powerLine')
    return canPlacePowerLine(world, tile.x, tile.y) ? null : 'Not on water, motorways or buildings';
  // Pipes and cables go anywhere; a drag over one already there just skips it, so hovering one
  // is not a problem (a click that adds nothing is explained by `actionFailure`).
  if (isUndergroundTool(tool)) return null;
  if (tool === 'floodWall')
    return canPlaceFloodWall(world, tile.x, tile.y)
      ? null
      : 'Flood walls need open land: no water, networks, zones or buildings';
  if (isTerrainTool(tool)) {
    // Why the tile under the cursor stays put, as part of the drag (it may move with its
    // neighbours where it could not alone).
    const plan = terraformPlan(world, from ?? tile, tile, TERRAIN_TOOLS[tool], isCliffTool(tool));
    return plan.problems.get(tile.y * world.width + tile.x) ?? null;
  }
  if (isZoneTool(tool) && !canZone(world, tile.x, tile.y))
    return 'Zones need open land: no water, roads, power lines or buildings';
  return null;
}

/**
 * What the drag (from `from`, or a click on `to`) of `tool` would cost, or null when no tile is
 * under the cursor or the tool builds nothing. Drags show the same `commandCost` the simulation
 * charges; a Building or Junction shows its price even where it cannot go, so the player can see
 * it before finding a spot.
 */
export function toolCostFor(
  world: World,
  tool: Tool,
  from: TilePos | null,
  to: TilePos | null,
  options: NetworkToolOptions = {},
): number | null {
  if (!to || tool === 'pan' || tool === 'query') return null;
  if (tool === 'junction') return JUNCTION_TYPE.cost;
  if (tool === 'tunnelEntrance') return COSTS.tunnelPortal;
  if (isControlTool(tool)) return TRAFFIC_CONTROL_TYPES[CONTROL_OF[tool]].cost;
  if (isPlaceTool(tool)) return costOf(tool);
  return commandCost(world, commandFor(tool, from ?? to, to, options));
}

/**
 * Why the city cannot pay for a drag that costs `cost`, or null when it can. Demolition the city
 * cannot afford is free, and a bankrupt city builds nothing.
 */
export function fundsHintFor(
  world: Pick<World, 'monthsInDebt' | 'mode'>,
  tool: Tool,
  cost: number | null,
  funds: number,
): string | null {
  if (tool === 'pan' || tool === 'query') return null;
  if (world.mode === GameMode.Sandbox) return null;
  if (isBankrupt(world)) return 'The city is bankrupt: load a save or start a new city';
  if (cost === null || cost === 0 || cost <= funds) return null;
  if (tool === 'bulldoze') return 'Free: the city cannot afford demolition';
  return funds < 0
    ? 'The city is in debt: nothing new can be built'
    : `Not enough funds: ${formatMoney(cost - funds)} short`;
}

/**
 * Why a finished drag (or click) of `tool` from `from` to `to` would build nothing, or null when it
 * builds something. A drag where only some tiles are invalid still builds the rest, so it is not a
 * failure. Shown to the player as a "can't build here" message.
 */
export function actionFailure(
  world: World,
  tool: ActiveTool,
  from: TilePos,
  to: TilePos,
  population: number | undefined,
  options: NetworkToolOptions,
  funds: number,
): string | null {
  const cost = toolCostFor(world, tool, from, to, options);
  if (tool === 'bulldoze') {
    // Demolition is never refused; it only explains a drag that clears nothing.
    if (cost !== 0) return null;
    return options.underground === true
      ? 'There are no water pipes, power cables or tunnels here'
      : null;
  }
  // A Building or Junction goes where the drag ends, whatever tile it started on.
  if (isPlaceTool(tool) || tool === 'junction' || tool === 'tunnelEntrance' || isControlTool(tool))
    return (
      toolHintFor(world, tool, to, population, options) ?? fundsHintFor(world, tool, cost, funds)
    );
  const lone = from.x === to.x && from.y === to.y;
  const tiles = previewTilesFor(world, tool, from, to, population, options);
  if (tiles.some((t) => t.valid)) return fundsHintFor(world, tool, cost, funds);
  if (isUndergroundTool(tool))
    return undergroundProblem(world, UNDERGROUND_COMMAND[tool], to.x, to.y) ?? 'Nothing to lay';
  const problem =
    toolHintFor(world, tool, to, population, options, lone ? null : from) ??
    toolHintFor(world, tool, from, population, options) ??
    (tiles.length > 0 && tiles.every((t) => !t.valid) ? 'Nothing here can be built on' : null);
  return problem ?? fundsHintFor(world, tool, cost, funds);
}

export class InputController {
  private readonly target: InputTarget;
  private readonly element: HTMLElement;
  private keymap: KeyMap;
  private readonly held = new Set<Action>();
  private pointer: { px: number; py: number } | null = null;
  private lastTile: TilePos | null = null;
  private drag: Drag | null = null;
  private wheelAccumulator = 0;
  private readonly cleanup: (() => void)[] = [];

  constructor(element: HTMLElement, target: InputTarget, keymap: KeyMap = DEFAULT_KEYMAP) {
    this.element = element;
    this.target = target;
    this.keymap = keymap;
    this.listen(element, 'pointerdown', (e) => this.onPointerDown(e));
    this.listen(element, 'pointermove', (e) => this.onPointerMove(e));
    this.listen(element, 'pointerup', (e) => this.onPointerUp(e));
    this.listen(element, 'pointercancel', () => this.cancelDrag());
    this.listen(element, 'pointerleave', () => {
      if (!this.drag) this.pointer = null;
    });
    this.listen(element, 'wheel', (e) => this.onWheel(e), { passive: false });
    this.listen(element, 'contextmenu', (e) => e.preventDefault());
    this.listen(window, 'keydown', (e) => this.onKeyDown(e));
    this.listen(window, 'keyup', (e) => this.onKeyUp(e));
    this.listen(window, 'blur', () => this.held.clear());
  }

  /** Uses the player's rebound keys from now on. */
  setKeymap(keymap: KeyMap): void {
    this.keymap = keymap;
    this.held.clear();
  }

  private listen<K extends keyof HTMLElementEventMap & keyof WindowEventMap>(
    on: HTMLElement | Window,
    type: K,
    handler: (event: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ): void {
    const listener = handler as EventListener;
    on.addEventListener(type, listener, options);
    this.cleanup.push(() => on.removeEventListener(type, listener, options));
  }

  private localPoint(e: PointerEvent | WheelEvent): { px: number; py: number } {
    const rect = this.element.getBoundingClientRect();
    return { px: e.clientX - rect.left, py: e.clientY - rect.top };
  }

  private onPointerDown(e: PointerEvent): void {
    this.pointer = this.localPoint(e);
    const tool = this.target.state().tool;
    const panButton = e.button === 1 || e.button === 2 || (e.button === 0 && tool === 'pan');
    if (panButton) {
      this.drag = {
        kind: 'pan',
        pointerId: e.pointerId,
        lastPx: this.pointer.px,
        lastPy: this.pointer.py,
        moved: false,
      };
    } else if (e.button === 0 && tool === 'query') {
      // The tool a city opens with: a drag moves the map (as the guide says, and as a finger
      // expects), and a press that ends where it began inspects the tile, on release.
      this.drag = {
        kind: 'pan',
        pointerId: e.pointerId,
        lastPx: this.pointer.px,
        lastPy: this.pointer.py,
        moved: false,
        query: this.target.view.pick(this.pointer.px, this.pointer.py),
      };
    } else if (e.button === 0 && tool !== 'pan' && tool !== 'query') {
      const start = this.toolTile(tool, this.target.view.pick(this.pointer.px, this.pointer.py));
      if (!start) return;
      this.drag = { kind: 'tool', pointerId: e.pointerId, tool, start };
    } else {
      return;
    }
    this.element.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  private onPointerMove(e: PointerEvent): void {
    this.pointer = this.localPoint(e);
    const drag = this.drag;
    if (drag?.kind === 'pan' && drag.pointerId === e.pointerId) {
      const dx = this.pointer.px - drag.lastPx;
      const dy = this.pointer.py - drag.lastPy;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < DRAG_THRESHOLD) return;
      drag.moved = true;
      this.target.view.camera.panBy(-dx, -dy);
      drag.lastPx = this.pointer.px;
      drag.lastPy = this.pointer.py;
    }
  }

  private onPointerUp(e: PointerEvent): void {
    this.pointer = this.localPoint(e);
    const drag = this.drag;
    if (!drag || drag.pointerId !== e.pointerId) return;
    this.drag = null;
    if (this.element.hasPointerCapture(e.pointerId))
      this.element.releasePointerCapture(e.pointerId);
    if (drag.kind === 'pan') {
      if (drag.query && !drag.moved) this.target.query(drag.query);
    } else {
      const end =
        this.toolTile(drag.tool, this.target.view.pick(this.pointer.px, this.pointer.py)) ??
        this.toolTile(drag.tool, this.lastTile) ??
        drag.start;
      const state = this.target.state();
      const failure = actionFailure(
        this.target.mirror.tiles,
        drag.tool,
        drag.start,
        end,
        state.population,
        state,
        state.funds,
      );
      const command = commandFor(drag.tool, drag.start, end, state);
      if (failure) this.target.executeOrExplain(command, drag.tool, failure);
      else this.target.execute(command);
    }
  }

  private cancelDrag(): void {
    this.drag = null;
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const scale =
      e.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? 16
        : e.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? 400
          : 1;
    this.wheelAccumulator += e.deltaY * scale;
    const anchor = this.localPoint(e);
    const camera = this.target.view.camera;
    while (this.wheelAccumulator <= -WHEEL_STEP) {
      camera.zoomIn(anchor);
      this.wheelAccumulator += WHEEL_STEP;
    }
    while (this.wheelAccumulator >= WHEEL_STEP) {
      camera.zoomOut(anchor);
      this.wheelAccumulator -= WHEEL_STEP;
    }
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (isTextEntry(e.target) || ownsKeys(e)) return;
    const action = actionFor(e, this.keymap);
    if (!action) return;
    e.preventDefault();
    if (HELD_ACTIONS.has(action)) {
      this.held.add(action);
      return;
    }
    if (e.repeat && action !== 'zoomIn' && action !== 'zoomOut') return;
    this.perform(action);
  }

  private onKeyUp(e: KeyboardEvent): void {
    const action = actionFor(
      { ...pick(e), ctrlKey: false, metaKey: false, shiftKey: false },
      this.keymap,
    );
    if (action) this.held.delete(action);
    // Releasing a modifier must not leave a pan key stuck.
    if (e.key === 'Meta' || e.key === 'Control') this.held.clear();
  }

  private perform(action: Action): void {
    const t = this.target;
    const camera = t.view.camera;
    const tool = ACTION_TOOLS[action];
    if (tool) {
      t.setTool(tool);
      if (isZoneTool(tool)) t.setDensity(Density.Low);
      return;
    }
    switch (action) {
      case 'toolResidentialHigh':
        t.setTool('residential');
        t.setDensity(Density.High);
        break;
      case 'toolCommercialHigh':
        t.setTool('commercial');
        t.setDensity(Density.High);
        break;
      case 'toolIndustrialHigh':
        t.setTool('industrial');
        t.setDensity(Density.High);
        break;
      case 'cycleHeatmap':
        t.cycleHeatmap();
        break;
      case 'rotateClockwise':
        t.rotate(1);
        break;
      case 'rotateAnticlockwise':
        t.rotate(-1);
        break;
      case 'openBudget':
        t.openBudget();
        break;
      case 'openSaves':
        t.openSaves();
        break;
      case 'openAdvisors':
        t.openPanel('advisors');
        break;
      case 'openDisasters':
        t.openPanel('disasters');
        break;
      case 'openSettings':
        t.openPanel('settings');
        break;
      case 'zoomIn':
        camera.zoomIn(this.pointer ?? undefined);
        break;
      case 'zoomOut':
        camera.zoomOut(this.pointer ?? undefined);
        break;
      case 'undo':
        t.undo();
        break;
      case 'redo':
        t.redo();
        break;
      case 'togglePause':
        t.togglePause();
        break;
      case 'speedPaused':
        t.setSpeed('paused');
        break;
      case 'speed1x':
        t.setSpeed('1x');
        break;
      case 'speed2x':
        t.setSpeed('2x');
        break;
      case 'speed4x':
        t.setSpeed('4x');
        break;
      case 'toggleSeeThrough':
        t.toggleSeeThrough();
        break;
      case 'toggleEdgeScroll':
        t.toggleEdgeScroll();
        break;
      case 'toggleUnderground':
        t.toggleUnderground();
        break;
      case 'bridgePrevious':
        t.cycleBridge(-1);
        break;
      case 'bridgeNext':
        t.cycleBridge(1);
        break;
      case 'toggleLevelCrossings':
        t.toggleLevelCrossings();
        break;
      case 'cancel':
        if (this.drag?.kind === 'tool') this.drag = null;
        else t.setTool('pan');
        break;
      default:
        break;
    }
  }

  /** Per-frame work: held-key and edge-scroll panning, hover and tool preview. */
  update(dtMs: number): void {
    const state = this.target.state();
    const camera = this.target.view.camera;
    const step = (PAN_SPEED * dtMs) / 1000;
    let dx = 0;
    let dy = 0;
    if (this.held.has('panLeft')) dx -= 1;
    if (this.held.has('panRight')) dx += 1;
    if (this.held.has('panUp')) dy -= 1;
    if (this.held.has('panDown')) dy += 1;

    if (state.edgeScroll && this.pointer && !this.drag) {
      const { width, height } = camera.viewport;
      if (this.pointer.px < EDGE_SIZE) dx -= 1;
      if (this.pointer.px > width - EDGE_SIZE) dx += 1;
      if (this.pointer.py < EDGE_SIZE) dy -= 1;
      if (this.pointer.py > height - EDGE_SIZE) dy += 1;
    }
    if (dx !== 0 || dy !== 0) {
      const length = Math.hypot(dx, dy);
      camera.panBy((dx / length) * step, (dy / length) * step);
    }

    const tile = this.pointer ? this.target.view.pick(this.pointer.px, this.pointer.py) : null;
    if (tile) this.lastTile = tile;
    this.target.setCursor(this.pointer);
    this.target.setHovered(tile);
    this.updatePreview(state.tool, tile);
  }

  /**
   * The tile a tool acts on for the tile under the cursor: itself, or for a Building, its
   * footprint's back tile in the city once the cursor marks the back corner on screen.
   */
  private toolTile(tool: Tool, tile: TilePos | null): TilePos | null {
    if (!tile || !isPlaceTool(tool)) return tile;
    const { w, h } = footprintOf(tool);
    return this.target.view.view.placementOrigin(tile, w, h);
  }

  private updatePreview(tool: Tool, cursorTile: TilePos | null): void {
    const { view, mirror } = this.target;
    const state = this.target.state();
    const population = state.population;
    const overlay = view.overlay;
    const elevationAt = (x: number, y: number): number => mirror.elevationAt(x, y);
    overlay.setHover(cursorTile, cursorTile ? mirror.elevationAt(cursorTile.x, cursorTile.y) : 0);
    const drag = this.drag;
    const activeTool = drag?.kind === 'tool' ? drag.tool : tool;
    const hovered = this.toolTile(activeTool, cursorTile);
    if (drag?.kind === 'tool') {
      const end = hovered ?? this.toolTile(drag.tool, this.lastTile) ?? drag.start;
      overlay.setPreview(
        previewKindFor(drag.tool),
        previewTilesFor(mirror.tiles, drag.tool, drag.start, end, population, state),
        elevationAt,
      );
    } else if (hovered && tool !== 'pan' && tool !== 'query') {
      overlay.setPreview(
        previewKindFor(tool),
        previewTilesFor(mirror.tiles, tool, hovered, hovered, population, state),
        elevationAt,
      );
    } else {
      overlay.setPreview(null, [], elevationAt);
    }
    // Service and Leisure tools show the reach of every building of that type, plus the reach the
    // one under the cursor would have.
    if (isPlaceTool(tool) && reachOf(tool) !== null) {
      const at = drag?.kind === 'tool' ? (hovered ?? this.toolTile(tool, this.lastTile)) : hovered;
      overlay.setReach(
        `${tool}:${mirror.version}`,
        () => existingReach(mirror.tiles, tool),
        elevationAt,
      );
      overlay.setReachPreview(
        at ? `${tool}:${at.x},${at.y}` : null,
        () => (at ? placementReach(mirror.tiles, tool, at) : []),
        elevationAt,
      );
    } else {
      overlay.setReach(null, () => [], elevationAt);
      overlay.setReachPreview(null, () => [], elevationAt);
    }
    const from = drag?.kind === 'tool' ? drag.start : null;
    const to =
      drag?.kind === 'tool'
        ? (hovered ?? this.toolTile(drag.tool, this.lastTile) ?? drag.start)
        : hovered;
    const cost = toolCostFor(mirror.tiles, tool, from, to, state);
    this.target.setToolHint(
      toolHintFor(mirror.tiles, tool, to, population, state, from) ??
        fundsHintFor(state, tool, cost, state.funds),
    );
    this.target.setToolCost(cost);
  }

  destroy(): void {
    for (const off of this.cleanup) off();
    this.cleanup.length = 0;
  }
}

const NON_TEXT_INPUTS = new Set([
  'checkbox',
  'radio',
  'range',
  'button',
  'submit',
  'reset',
  'color',
]);

/** Shortcuts stay active on buttons and checkboxes, but never steal keys from text fields. */
/**
 * Keys that belong to the page, not the map: anything typed while a modal dialog is open (its
 * Esc closes it, and arrow keys scroll it), and Space or Enter on a focused button or link,
 * which activate it rather than pausing the game.
 */
function ownsKeys(e: KeyboardEvent): boolean {
  if (typeof document !== 'undefined' && document.querySelector('dialog[open]')) return true;
  const target = e.target;
  if (!(target instanceof HTMLElement)) return false;
  return (e.key === ' ' || e.key === 'Enter') && target.closest('button, a[href]') !== null;
}

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
    return true;
  return target instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(target.type);
}

function pick(e: KeyboardEvent): { key: string; altKey: boolean } {
  return { key: e.key, altKey: e.altKey };
}
