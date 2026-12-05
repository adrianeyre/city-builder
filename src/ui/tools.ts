/**
 * Every tool the player can pick, in the groups the tool menu shows: each group is one button on
 * the menu's rail that opens its own menu of tools. Shared by the menu, the "can't build here"
 * messages (which name the tool) and the tests.
 */
import { shortcutFor, type Action } from '../input/keymap';
import { LEISURE_TYPES } from '../data/leisure';
import { SERVICE_TYPES } from '../data/services';
import {
  AIRPORT_TYPE,
  BUS_STOP_TYPE,
  JUNCTION_TYPE,
  NETWORK_TYPES,
  STATION_TYPE,
  TRAFFIC_CONTROL_TYPES,
} from '../data/transport';
import { PARK_TYPES, type ParkId } from '../data/parks';
import { FLOOD } from '../data/disasters';
import {
  POWER_PLANT_TYPES,
  WATER_PUMP_TYPES,
  type PowerPlantId,
  type WaterPumpId,
} from '../data/utilities';
import { COSTS, ELEVATION, MAINTENANCE } from '../sim/balance';
import { formatMoney } from './format';
import type { Tool } from './store';

export interface ToolButton {
  readonly tool: Tool;
  readonly label: string;
  /** Emoji shown only if the tool's 3D icon (`src/ui/icons.ts`, named after the tool) is missing. */
  readonly icon: string;
  readonly action: Action;
  /** Where it goes and what it does, shown in the tool's menu. */
  readonly hint: string;
}

export type ToolGroupId =
  | 'basics'
  | 'land'
  | 'transport'
  | 'zones'
  | 'power'
  | 'water'
  | 'safety'
  | 'services'
  | 'leisure'
  | 'parks'
  | 'landmarks';

export interface ToolGroup {
  readonly id: ToolGroupId;
  readonly name: string;
  /** The label on the menu's rail. */
  readonly short: string;
  /** Emoji shown only if the group's 3D icon is missing. */
  readonly icon: string;
  /** The tool whose 3D icon stands for the group on the rail. */
  readonly iconTool: Tool;
  /** One line under the group's title in its menu. */
  readonly blurb: string;
  readonly tools: readonly ToolButton[];
}

function serviceButton(
  id: keyof typeof SERVICE_TYPES,
  icon: string,
  action: Action,
  effect: string,
): ToolButton {
  const t = SERVICE_TYPES[id];
  return {
    tool: id,
    label: t.name,
    icon,
    action,
    hint: `${effect}. ${t.footprint.w}×${t.footprint.h}, next to a road; reaches ${t.range} tiles, serves ${t.capacity.toLocaleString('en-GB')} residents; ${formatMoney(t.cost)}, ${formatMoney(t.upkeep)} a month`,
  };
}

function leisureButton(id: keyof typeof LEISURE_TYPES, icon: string, action: Action): ToolButton {
  const t = LEISURE_TYPES[id];
  return {
    tool: id,
    label: t.name,
    icon,
    action,
    hint: `Raises happiness and land value nearby, but adds noise and traffic. ${t.footprint.w}×${t.footprint.h}, next to a road; ${formatMoney(t.cost)}, ${formatMoney(t.upkeep)} a month`,
  };
}

function parkButton(id: ParkId, icon: string, action: Action): ToolButton {
  const t = PARK_TYPES[id];
  return {
    tool: id,
    label: t.name,
    icon,
    action,
    hint: `${t.landmark ? 'A landmark: raises' : 'Raises'} land value and happiness up to ${t.range} tiles away. ${t.footprint.w}×${t.footprint.h}, no road needed; ${formatMoney(t.cost)}, ${formatMoney(t.upkeep)} a month`,
  };
}

function plantButton(id: PowerPlantId, icon: string, action: Action): ToolButton {
  const t = POWER_PLANT_TYPES[id];
  const where = t.nearWater ? 'on flat land right beside water' : 'on flat land';
  return {
    tool: id,
    label: t.name,
    icon,
    action,
    hint: `${t.blurb}. ${t.footprint.w}×${t.footprint.h}, ${where}; supplies ${t.capacity.toLocaleString('en-GB')} power; ${formatMoney(t.cost)}, ${formatMoney(t.upkeep)} a month`,
  };
}

function pumpButton(id: WaterPumpId, icon: string, action: Action): ToolButton {
  const t = WATER_PUMP_TYPES[id];
  const where =
    t.source === 'surface'
      ? 'on land right beside water (not diagonally) and touching a road or water pipe'
      : 'anywhere on flat land touching a road or water pipe';
  return {
    tool: id,
    label: t.name,
    icon,
    action,
    hint: `${t.blurb}. ${t.footprint.w}×${t.footprint.h}, ${where}; supplies ${t.capacity.toLocaleString('en-GB')} water; ${formatMoney(t.cost)}, ${formatMoney(t.upkeep)} a month`,
  };
}

export const TOOL_GROUPS: readonly ToolGroup[] = [
  {
    id: 'basics',
    iconTool: 'bulldoze',
    name: 'Basics',
    short: 'Basics',
    icon: '✋',
    blurb: 'Move the view, inspect tiles and clear land.',
    tools: [
      { tool: 'pan', label: 'Pan', icon: '✋', action: 'toolPan', hint: 'Drag to move the view' },
      {
        tool: 'query',
        label: 'Query',
        icon: '🔍',
        action: 'toolQuery',
        hint: 'Click a tile to see its details: power, water, road access and why it is (or is not) growing. Drag to move the view',
      },
      {
        tool: 'bulldoze',
        label: 'Bulldoze',
        icon: '🚜',
        action: 'toolBulldoze',
        hint: 'Drag to clear roads, power lines, buildings, zones and trees. In the underground view it clears only pipes, cables and tunnels',
      },
    ],
  },
  {
    id: 'land',
    iconTool: 'raiseLand',
    name: 'Land',
    short: 'Land',
    icon: '⛰',
    blurb: 'Shape bare land one step at a time, or raise sheer rock faces to tunnel through.',
    tools: [
      {
        tool: 'raiseLand',
        label: 'Raise land',
        icon: '⛰',
        action: 'toolRaiseLand',
        hint: `Click or drag to raise bare land one step, up to ${ELEVATION.maxSteps} steps above water; raised water becomes land; neighbouring tiles differ by one step at most. ${formatMoney(COSTS.terraformPerTile)} a tile`,
      },
      {
        tool: 'lowerLand',
        label: 'Lower land',
        icon: '⛏',
        action: 'toolLowerLand',
        hint: `Click or drag to lower bare land one step; land lowered below water level becomes water; neighbouring tiles differ by one step at most. ${formatMoney(COSTS.terraformPerTile)} a tile`,
      },
      {
        tool: 'rockFace',
        label: 'Rock face',
        icon: '🪨',
        action: 'toolRockFace',
        hint: `Click to raise bare land one step with no slope limit, so a single tile stands as a sheer rock face, up to ${ELEVATION.maxRockSteps} steps above water. Roads cannot climb it: cut a tunnel entrance into it instead. ${formatMoney(COSTS.terraformPerTile)} a tile`,
      },
    ],
  },
  {
    id: 'transport',
    iconTool: 'road',
    name: 'Roads and transport',
    short: 'Transport',
    icon: '🛣',
    blurb: 'Every zone needs a road within 3 tiles. Roads also carry water.',
    tools: [
      {
        tool: 'road',
        label: 'Road',
        icon: '🛣',
        action: 'toolRoad',
        hint: `Drag a straight road; across water, a motorway or (without level crossings) rail it builds a bridge. ${formatMoney(NETWORK_TYPES.road.costPerTile)} a tile`,
      },
      {
        tool: 'rail',
        label: 'Rail',
        icon: '🛤',
        action: 'toolRail',
        hint: `Drag passenger track; it meets roads at level crossings and bridges water and motorways. ${formatMoney(NETWORK_TYPES.rail.costPerTile)} a tile`,
      },
      {
        tool: 'station',
        label: STATION_TYPE.name,
        icon: '🚉',
        action: 'toolStation',
        hint: `Lay rail first, then click a straight piece of track beside a road; trips switch between road and rail here. Handles ${STATION_TYPE.capacity.toLocaleString('en-GB')} riders a month; ${formatMoney(STATION_TYPE.upkeep)} a month`,
      },
      {
        tool: 'busStop',
        label: BUS_STOP_TYPE.name,
        icon: '🚏',
        action: 'toolBusStop',
        hint: `Place beside a road. Trips can ride a bus between two stops; a full bus is one vehicle, so buses ease busy roads. Handles ${BUS_STOP_TYPE.capacity.toLocaleString('en-GB')} riders a month; ${formatMoney(BUS_STOP_TYPE.upkeep)} a month`,
      },
      {
        tool: 'motorway',
        label: 'Motorway',
        icon: '🛣',
        action: 'toolMotorway',
        hint: `Drag a dual carriageway, two tiles wide. Nothing can take access from it, and it crosses other networks only on flyovers. ${formatMoney(NETWORK_TYPES.motorway.costPerTile)} a tile`,
      },
      {
        tool: 'trafficLights',
        label: TRAFFIC_CONTROL_TYPES.lights.name,
        icon: '🚦',
        action: 'toolTrafficLights',
        hint: `Click a road junction where three or four roads meet to put up traffic lights: it takes ${TRAFFIC_CONTROL_TYPES.lights.capacityBonusPercent}% more traffic before it jams. Replaces a roundabout. ${formatMoney(TRAFFIC_CONTROL_TYPES.lights.cost)}, ${formatMoney(TRAFFIC_CONTROL_TYPES.lights.upkeep)} a month`,
      },
      {
        tool: 'roundabout',
        label: TRAFFIC_CONTROL_TYPES.roundabout.name,
        icon: '🔄',
        action: 'toolRoundabout',
        hint: `Click a road junction where three or four roads meet to build a roundabout: it takes ${TRAFFIC_CONTROL_TYPES.roundabout.capacityBonusPercent}% more traffic before it jams. Replaces traffic lights. ${formatMoney(TRAFFIC_CONTROL_TYPES.roundabout.cost)}, ${formatMoney(TRAFFIC_CONTROL_TYPES.roundabout.upkeep)} a month`,
      },
      {
        tool: 'speedCamera',
        label: TRAFFIC_CONTROL_TYPES.speedCamera.name,
        icon: '📸',
        action: 'toolSpeedCamera',
        hint: `Click a straight piece of road to put up a speed camera on each pavement: traffic slows past them, so the street round them is quieter (noise -${TRAFFIC_CONTROL_TYPES.speedCamera.noiseReduction} nearby). In Explore it flashes anyone passing above 30 mph. ${formatMoney(TRAFFIC_CONTROL_TYPES.speedCamera.cost)}, ${formatMoney(TRAFFIC_CONTROL_TYPES.speedCamera.upkeep)} a month`,
      },
      {
        tool: 'speedCameraVan',
        label: TRAFFIC_CONTROL_TYPES.speedCameraVan.name,
        icon: '🚐',
        action: 'toolSpeedCameraVan',
        hint: `Click a straight piece of road to park a speed camera van on the pavement: traffic slows past it, so the street round it is quieter (noise -${TRAFFIC_CONTROL_TYPES.speedCameraVan.noiseReduction} nearby). In Explore its camera flashes anyone passing above 30 mph. ${formatMoney(TRAFFIC_CONTROL_TYPES.speedCameraVan.cost)}, ${formatMoney(TRAFFIC_CONTROL_TYPES.speedCameraVan.upkeep)} a month`,
      },
      {
        tool: 'zebraCrossing',
        label: TRAFFIC_CONTROL_TYPES.zebra.name,
        icon: '🦓',
        action: 'toolZebraCrossing',
        hint: `Click a straight piece of road to paint a zebra crossing: black and white stripes, zig-zags and a flashing Belisha beacon each side. People on foot have priority. Traffic slows for it (noise -${TRAFFIC_CONTROL_TYPES.zebra.noiseReduction} nearby). ${formatMoney(TRAFFIC_CONTROL_TYPES.zebra.cost)}, ${formatMoney(TRAFFIC_CONTROL_TYPES.zebra.upkeep)} a month`,
      },
      {
        tool: 'pelicanCrossing',
        label: TRAFFIC_CONTROL_TYPES.pelican.name,
        icon: '🚸',
        action: 'toolPelicanCrossing',
        hint: `Click a straight piece of road for a pelican crossing: lights for the traffic and a red and green man across the road, with a flashing amber after the green man. Traffic slows for it (noise -${TRAFFIC_CONTROL_TYPES.pelican.noiseReduction} nearby). ${formatMoney(TRAFFIC_CONTROL_TYPES.pelican.cost)}, ${formatMoney(TRAFFIC_CONTROL_TYPES.pelican.upkeep)} a month`,
      },
      {
        tool: 'puffinCrossing',
        label: TRAFFIC_CONTROL_TYPES.puffin.name,
        icon: '🚦',
        action: 'toolPuffinCrossing',
        hint: `Click a straight piece of road for a puffin crossing: the red and green man shows beside the push button, and the lights watch for anyone still crossing. Traffic slows for it (noise -${TRAFFIC_CONTROL_TYPES.puffin.noiseReduction} nearby). ${formatMoney(TRAFFIC_CONTROL_TYPES.puffin.cost)}, ${formatMoney(TRAFFIC_CONTROL_TYPES.puffin.upkeep)} a month`,
      },
      {
        tool: 'toucanCrossing',
        label: TRAFFIC_CONTROL_TYPES.toucan.name,
        icon: '🚲',
        action: 'toolToucanCrossing',
        hint: `Click a straight piece of road for a toucan crossing: a wider signalled crossing that people on foot and cyclists share, with a green cycle beside the green man. Traffic slows for it (noise -${TRAFFIC_CONTROL_TYPES.toucan.noiseReduction} nearby). ${formatMoney(TRAFFIC_CONTROL_TYPES.toucan.cost)}, ${formatMoney(TRAFFIC_CONTROL_TYPES.toucan.upkeep)} a month`,
      },
      {
        tool: 'pegasusCrossing',
        label: TRAFFIC_CONTROL_TYPES.pegasus.name,
        icon: '🐎',
        action: 'toolPegasusCrossing',
        hint: `Click a straight piece of road for a pegasus crossing: a wide signalled crossing for horse riders too, with a push button high up on its own post and a green horse. Traffic slows for it (noise -${TRAFFIC_CONTROL_TYPES.pegasus.noiseReduction} nearby). ${formatMoney(TRAFFIC_CONTROL_TYPES.pegasus.cost)}, ${formatMoney(TRAFFIC_CONTROL_TYPES.pegasus.upkeep)} a month`,
      },
      {
        tool: 'centralReservation',
        label: TRAFFIC_CONTROL_TYPES.reservation.name,
        icon: '🛑',
        action: 'toolCentralReservation',
        hint: `Click a straight piece of road to build a central reservation: a kerbed island down the middle with lit keep-left bollards and traffic lights on it, and a signalled crossing through it. It keeps the two streams apart, so the road takes more traffic. It takes ${TRAFFIC_CONTROL_TYPES.reservation.capacityBonusPercent}% more traffic. Traffic slows for it (noise -${TRAFFIC_CONTROL_TYPES.reservation.noiseReduction} nearby). ${formatMoney(TRAFFIC_CONTROL_TYPES.reservation.cost)}, ${formatMoney(TRAFFIC_CONTROL_TYPES.reservation.upkeep)} a month`,
      },
      {
        tool: 'junction',
        label: JUNCTION_TYPE.name,
        icon: '⤴',
        action: 'toolJunction',
        hint: `Click a road tile beside a motorway to add a slip road: the only way on and off. ${formatMoney(JUNCTION_TYPE.upkeep)} a month`,
      },
      {
        tool: 'tunnelEntrance',
        label: 'Tunnel entrance',
        icon: '🚇',
        action: 'toolTunnelEntrance',
        hint: `Click the end of a road or railway at the foot of a rock face at least ${ELEVATION.tunnelFaceSteps} steps high to cut a tunnel into it. Then lay a road or rail tunnel from it in the underground view. ${formatMoney(COSTS.tunnelPortal)}, ${formatMoney(MAINTENANCE.tunnelPortal)} a month`,
      },
      {
        tool: 'roadTunnel',
        label: 'Road tunnel',
        icon: '🚗',
        action: 'toolRoadTunnel',
        hint: `Underground: drag a road tunnel under hills, rock and anything else. It joins the roads above only at tunnel entrances, so lead it from one entrance to another. Opens the underground view. ${formatMoney(COSTS.roadTunnelPerTile)} a tile, ${formatMoney(MAINTENANCE.roadTunnelPerTile)} a tile a month`,
      },
      {
        tool: 'railTunnel',
        label: 'Rail tunnel',
        icon: '🚆',
        action: 'toolRailTunnel',
        hint: `Underground: drag a rail tunnel under hills, rock and anything else. It joins the track above only at tunnel entrances. Opens the underground view. ${formatMoney(COSTS.railTunnelPerTile)} a tile, ${formatMoney(MAINTENANCE.railTunnelPerTile)} a tile a month`,
      },
      {
        tool: 'airport',
        label: AIRPORT_TYPE.name,
        icon: '✈',
        action: 'toolAirport',
        hint: `One per city: ${AIRPORT_TYPE.footprint.w}×${AIRPORT_TYPE.footprint.h} on flat land beside a road. Raises commercial and industrial demand but makes heavy noise; ${formatMoney(AIRPORT_TYPE.upkeep)} a month`,
      },
    ],
  },
  {
    id: 'zones',
    iconTool: 'residential',
    name: 'Zones',
    short: 'Zones',
    icon: '🏠',
    blurb: 'Paint land; the city builds on it once it has a road, power and water.',
    tools: [
      {
        tool: 'residential',
        label: 'Residential',
        icon: '🏠',
        action: 'toolResidential',
        hint: `Drag to zone homes. ${formatMoney(COSTS.zonePerTile)} a tile, ${formatMoney(COSTS.highDensityZonePerTile)} at high density (${shortcutFor('toolResidentialHigh')})`,
      },
      {
        tool: 'commercial',
        label: 'Commercial',
        icon: '🏬',
        action: 'toolCommercial',
        hint: `Drag to zone shops and offices. ${formatMoney(COSTS.zonePerTile)} a tile, ${formatMoney(COSTS.highDensityZonePerTile)} at high density (${shortcutFor('toolCommercialHigh')})`,
      },
      {
        tool: 'industrial',
        label: 'Industrial',
        icon: '🏭',
        action: 'toolIndustrial',
        hint: `Drag to zone industry. ${formatMoney(COSTS.zonePerTile)} a tile, ${formatMoney(COSTS.highDensityZonePerTile)} at high density (${shortcutFor('toolIndustrialHigh')})`,
      },
    ],
  },
  {
    id: 'power',
    iconTool: 'powerPlant',
    name: 'Power',
    short: 'Power',
    icon: '⚡',
    blurb: 'Plants feed lines and cables; every powered building passes power on.',
    tools: [
      plantButton('powerPlant', '⚡', 'toolPowerPlant'),
      plantButton('dieselGenerator', '⛽', 'toolDieselGenerator'),
      plantButton('windTurbine', '🌬', 'toolWindTurbine'),
      plantButton('windFarm', '🌬', 'toolWindFarm'),
      plantButton('solarFarm', '☀', 'toolSolarFarm'),
      plantButton('gasPowerStation', '🔥', 'toolGasPowerStation'),
      plantButton('biomassPowerStation', '🪵', 'toolBiomassPowerStation'),
      plantButton('energyFromWaste', '🗑', 'toolEnergyFromWaste'),
      plantButton('geothermalPowerStation', '♨', 'toolGeothermalPowerStation'),
      plantButton('tidalPowerStation', '🌊', 'toolTidalPowerStation'),
      plantButton('hydroelectricPowerStation', '💧', 'toolHydroelectricPowerStation'),
      plantButton('solarTower', '🔆', 'toolSolarTower'),
      plantButton('nuclearPowerStation', '☢', 'toolNuclearPowerStation'),
      plantButton('fusionReactor', '⚛', 'toolFusionReactor'),
      {
        tool: 'powerLine',
        label: 'Power line',
        icon: '🔌',
        action: 'toolPowerLine',
        hint: `Drag a power line on open land; it may cross roads and rail. ${formatMoney(COSTS.powerLinePerTile)} a tile`,
      },
      {
        tool: 'powerCable',
        label: 'Power cable',
        icon: '〰',
        action: 'toolPowerCable',
        hint: `Underground: drag a buried cable that runs under anything (zones, buildings, roads and water) and takes no room. Opens the underground view. ${formatMoney(COSTS.powerCablePerTile)} a tile`,
      },
    ],
  },
  {
    id: 'water',
    iconTool: 'waterPump',
    name: 'Water',
    short: 'Water',
    icon: '💧',
    blurb:
      'Pumps feed the roads and pipes they touch; water reaches 3 tiles from them. Wells, towers and tanks go anywhere; the rest need water beside them.',
    tools: [
      pumpButton('waterPump', '💧', 'toolWaterPump'),
      pumpButton('windPump', '🌬', 'toolWindPump'),
      pumpButton('rainwaterTanks', '🌧', 'toolRainwaterTanks'),
      pumpButton('boreholePump', '🕳', 'toolBoreholePump'),
      pumpButton('waterTower', '🗼', 'toolWaterTower'),
      pumpButton('intakeTower', '🏰', 'toolIntakeTower'),
      pumpButton('pumpingStation', '🏭', 'toolPumpingStation'),
      pumpButton('desalinationPlant', '🌊', 'toolDesalinationPlant'),
      pumpButton('treatmentWorks', '🚰', 'toolTreatmentWorks'),
      {
        tool: 'waterPipe',
        label: 'Water pipe',
        icon: '🚰',
        action: 'toolWaterPipe',
        hint: `Underground: drag a pipe that runs under anything and carries water like a road, to towns no road reaches. Opens the underground view. ${formatMoney(COSTS.waterPipePerTile)} a tile`,
      },
      {
        tool: 'floodWall',
        label: 'Flood wall',
        icon: '🧱',
        action: 'toolFloodWall',
        hint: `Drag a low wall along the shore: floods never pass it. ${formatMoney(FLOOD.wallCostPerTile)} a tile, ${formatMoney(FLOOD.wallUpkeepPerTile)} a tile a month`,
      },
    ],
  },
  {
    id: 'safety',
    iconTool: 'fireStation',
    name: 'Fire and police',
    short: 'Safety',
    icon: '🚒',
    blurb: 'Each needs a road along one side and covers the homes in its reach.',
    tools: [
      serviceButton('fireStation', '🚒', 'toolFireStation', 'Lowers fire risk'),
      serviceButton('firePost', '🧯', 'toolFirePost', 'Small, cheap fire cover for a few streets'),
      serviceButton(
        'fireWatchtower',
        '🗼',
        'toolFireWatchtower',
        'Tiny, cheap fire cover for a few houses',
      ),
      serviceButton('fireHeadquarters', '🚒', 'toolFireHeadquarters', 'Wide fire cover'),
      serviceButton(
        'fireTrainingGround',
        '🔥',
        'toolFireTrainingGround',
        'Trains crews: fire cover across a wide area',
      ),
      serviceButton(
        'policeBox',
        '☎',
        'toolPoliceBox',
        'Small, cheap police cover for a few streets',
      ),
      serviceButton('policeStation', '🚓', 'toolPoliceStation', 'Lowers crime'),
      serviceButton('mountedPolice', '🐎', 'toolMountedPolice', 'Police cover across a wide area'),
      serviceButton('policeHeadquarters', '🚓', 'toolPoliceHeadquarters', 'Wide police cover'),
      serviceButton(
        'policeTrainingCollege',
        '👮',
        'toolPoliceTrainingCollege',
        'Trains officers: wide police cover',
      ),
      serviceButton('courthouse', '⚖', 'toolCourthouse', 'Lowers crime across a wide area'),
      serviceButton('prison', '🔒', 'toolPrison', 'Lowers crime across the widest area'),
    ],
  },
  {
    id: 'services',
    iconTool: 'hospital',
    name: 'Health and education',
    short: 'Health',
    icon: '🏥',
    blurb: 'Each needs a road along one side and covers the homes in its reach.',
    tools: [
      serviceButton('pharmacy', '💊', 'toolPharmacy', 'Tiny, cheap health cover; raises happiness'),
      serviceButton(
        'dentalSurgery',
        '🦷',
        'toolDentalSurgery',
        'Tiny, cheap health cover; raises happiness',
      ),
      serviceButton('clinic', '🩺', 'toolClinic', 'Small, cheap health cover; raises happiness'),
      serviceButton(
        'careHome',
        '🏡',
        'toolCareHome',
        'Health cover for its neighbourhood; raises happiness',
      ),
      serviceButton(
        'ambulanceStation',
        '🚑',
        'toolAmbulanceStation',
        'Health cover across a wide area; raises happiness',
      ),
      serviceButton(
        'childrensHospital',
        '🧒',
        'toolChildrensHospital',
        'Health cover for a wide area; raises happiness',
      ),
      serviceButton('hospital', '🏥', 'toolHospital', 'Wide health cover; raises happiness'),
      serviceButton(
        'airAmbulanceBase',
        '🚁',
        'toolAirAmbulanceBase',
        'The furthest-reaching health cover; raises happiness',
      ),
      serviceButton('nursery', '🧸', 'toolNursery', 'Small education cover; raises land value'),
      serviceButton('school', '🏫', 'toolSchool', 'Raises land value'),
      serviceButton('library', '📚', 'toolLibrary', 'Education cover; raises land value'),
      serviceButton('artSchool', '🎨', 'toolArtSchool', 'Education cover; raises land value'),
      serviceButton(
        'conservatoire',
        '🎼',
        'toolConservatoire',
        'Education cover; raises land value',
      ),
      serviceButton(
        'secondarySchool',
        '🏫',
        'toolSecondarySchool',
        'Wide education cover; raises land value',
      ),
      serviceButton('college', '🎓', 'toolCollege', 'Wide education cover; raises land value'),
      serviceButton(
        'university',
        '🎓',
        'toolUniversity',
        'The widest education cover; raises land value',
      ),
      serviceButton(
        'researchInstitute',
        '🔬',
        'toolResearchInstitute',
        'The widest education cover, and the dearest; raises land value',
      ),
    ],
  },
  {
    id: 'leisure',
    iconTool: 'footballStadium',
    name: 'Leisure venues',
    short: 'Leisure',
    icon: '🏟',
    blurb:
      'Raise land value and happiness nearby, but add noise and traffic. Venues unlock as the city grows.',
    tools: [
      leisureButton('bowlingAlley', '🎳', 'toolBowlingAlley'),
      leisureButton('cinema', '🎬', 'toolCinema'),
      leisureButton('lido', '🏊', 'toolLido'),
      leisureButton('iceRink', '⛸', 'toolIceRink'),
      leisureButton('artGallery', '🖼', 'toolArtGallery'),
      leisureButton('theatre', '🎭', 'toolTheatre'),
      leisureButton('footballStadium', '🏟', 'toolFootballStadium'),
      leisureButton('museum', '🏛', 'toolMuseum'),
      leisureButton('funfair', '🎢', 'toolFunfair'),
      leisureButton('concertHall', '🎻', 'toolConcertHall'),
      leisureButton('aquarium', '🐠', 'toolAquarium'),
      leisureButton('zoo', '🦒', 'toolZoo'),
      leisureButton('arcade', '🕹', 'toolArcade'),
      leisureButton('climbingCentre', '🧗', 'toolClimbingCentre'),
      leisureButton('sportsCentre', '🏋', 'toolSportsCentre'),
      leisureButton('circusTent', '🎪', 'toolCircusTent'),
      leisureButton('nightclub', '🪩', 'toolNightclub'),
      leisureButton('goKartTrack', '🏎', 'toolGoKartTrack'),
      leisureButton('planetarium', '🪐', 'toolPlanetarium'),
      leisureButton('golfCourse', '⛳', 'toolGolfCourse'),
      leisureButton('cricketGround', '🏏', 'toolCricketGround'),
      leisureButton('scienceCentre', '🧪', 'toolScienceCentre'),
      leisureButton('velodrome', '🚴', 'toolVelodrome'),
      leisureButton('waterPark', '🌊', 'toolWaterPark'),
      leisureButton('casino', '🎰', 'toolCasino'),
      leisureButton('operaHouse', '🎶', 'toolOperaHouse'),
      leisureButton('racecourse', '🏇', 'toolRacecourse'),
      leisureButton('tankMuseum', '🪖', 'toolTankMuseum'),
      leisureButton('rocketPad', '🚀', 'toolRocketPad'),
      leisureButton('balloonField', '🎈', 'toolBalloonField'),
      leisureButton('watersportsLake', '🚤', 'toolWatersportsLake'),
      leisureButton('dodgems', '🚗', 'toolDodgems'),
      leisureButton('motocross', '🏍', 'toolMotocross'),
      leisureButton('miniatureRailway', '🚂', 'toolMiniatureRailway'),
      leisureButton('zipWire', '🪂', 'toolZipWire'),
      leisureButton('aerodrome', '🛩', 'toolAerodrome'),
      leisureButton('monsterTruckArena', '🛻', 'toolMonsterTruckArena'),
    ],
  },
  {
    id: 'parks',
    iconTool: 'largePark',
    name: 'Parks',
    short: 'Parks',
    icon: '🌳',
    blurb: 'Small and cheap: raise land value and happiness nearby. No road needed.',
    tools: [
      parkButton('smallPark', '🌳', 'toolSmallPark'),
      parkButton('playground', '🛝', 'toolPlayground'),
      parkButton('picnicArea', '🧺', 'toolPicnicArea'),
      parkButton('communityGarden', '🥕', 'toolCommunityGarden'),
      parkButton('splashPad', '💦', 'toolSplashPad'),
      parkButton('basketballCourt', '🏀', 'toolBasketballCourt'),
      parkButton('plaza', '⛲', 'toolPlaza'),
      parkButton('allotments', '🌱', 'toolAllotments'),
      parkButton('skatePark', '🛹', 'toolSkatePark'),
      parkButton('tennisCourts', '🎾', 'toolTennisCourts'),
      parkButton('bowlingGreen', '⚪', 'toolBowlingGreen'),
      parkButton('duckPond', '🦆', 'toolDuckPond'),
      parkButton('roseGarden', '🌹', 'toolRoseGarden'),
      parkButton('bandstand', '🎺', 'toolBandstand'),
      parkButton('wildflowerMeadow', '🌼', 'toolWildflowerMeadow'),
      parkButton('dogPark', '🐕', 'toolDogPark'),
      parkButton('rockGarden', '🪨', 'toolRockGarden'),
      parkButton('largePark', '🏞', 'toolLargePark'),
      parkButton('hedgeMaze', '🌿', 'toolHedgeMaze'),
      parkButton('outdoorGym', '🏋', 'toolOutdoorGym'),
      parkButton('fountain', '⛲', 'toolFountain'),
      parkButton('orchard', '🍎', 'toolOrchard'),
      parkButton('adventurePlayground', '🧗', 'toolAdventurePlayground'),
      parkButton('miniGolf', '⛳', 'toolMiniGolf'),
      parkButton('bmxTrack', '🚲', 'toolBmxTrack'),
      parkButton('sculptureGarden', '🗿', 'toolSculptureGarden'),
      parkButton('butterflyHouse', '🦋', 'toolButterflyHouse'),
      parkButton('cityFarm', '🐐', 'toolCityFarm'),
      parkButton('boatingLake', '🚣', 'toolBoatingLake'),
      parkButton('japaneseGarden', '🎋', 'toolJapaneseGarden'),
      parkButton('arboretum', '🌲', 'toolArboretum'),
    ],
  },
  {
    id: 'landmarks',
    iconTool: 'clockTower',
    name: 'Landmarks',
    short: 'Landmarks',
    icon: '🕰',
    blurb:
      'Showpieces that raise land value and happiness far around them. They unlock as the city grows.',
    tools: [
      parkButton('windmill', '🌬', 'toolWindmill'),
      parkButton('parishChurch', '⛪', 'toolParishChurch'),
      parkButton('lighthouse', '🗼', 'toolLighthouse'),
      parkButton('monument', '🗿', 'toolMonument'),
      parkButton('townHall', '🏛', 'toolTownHall'),
      parkButton('pagoda', '🏯', 'toolPagoda'),
      parkButton('clockTower', '🕰', 'toolClockTower'),
      parkButton('palmHouse', '🌴', 'toolPalmHouse'),
      parkButton('memorialArch', '🏛', 'toolMemorialArch'),
      parkButton('observatory', '🔭', 'toolObservatory'),
      parkButton('castleKeep', '🏰', 'toolCastleKeep'),
      parkButton('observationWheel', '🎡', 'toolObservationWheel'),
      parkButton('cathedral', '⛪', 'toolCathedral'),
      parkButton('broadcastTower', '📡', 'toolBroadcastTower'),
      parkButton('marketCross', '🏛', 'toolMarketCross'),
      parkButton('stoneCircle', '🪨', 'toolStoneCircle'),
      parkButton('obelisk', '🗿', 'toolObelisk'),
      parkButton('abbeyRuins', '🏚', 'toolAbbeyRuins'),
      parkButton('synagogue', '🕍', 'toolSynagogue'),
      parkButton('victoryColumn', '🏛', 'toolVictoryColumn'),
      parkButton('mosque', '🕌', 'toolMosque'),
      parkButton('hinduTemple', '🛕', 'toolHinduTemple'),
      parkButton('amphitheatre', '🏟', 'toolAmphitheatre'),
      parkButton('statelyHome', '🏰', 'toolStatelyHome'),
      parkButton('observationTower', '🗼', 'toolObservationTower'),
      parkButton('biodome', '🌍', 'toolBiodome'),
    ],
  },
];

/** Every tool button, by tool. */
export const TOOL_BUTTONS: ReadonlyMap<Tool, ToolButton> = new Map(
  TOOL_GROUPS.flatMap((group) => group.tools.map((t) => [t.tool, t] as const)),
);

/** The group a tool belongs to. */
export function groupOf(tool: Tool): ToolGroup | undefined {
  return TOOL_GROUPS.find((group) => group.tools.some((t) => t.tool === tool));
}

/** Words that keep their capital in the middle of a sentence. */
const PROPER_WORDS = new Set(['Japanese', 'Hindu', 'Victorian']);

/**
 * The tool's name for messages, in lower case ("water pump"), but keeping acronyms and proper
 * words as they are ("BMX track", "Japanese garden"). Labels are in sentence case, so only the
 * first word can need lowering.
 */
export function toolName(tool: Tool): string {
  const label = TOOL_BUTTONS.get(tool)?.label ?? tool;
  const [first = '', ...rest] = label.split(' ');
  const keep = PROPER_WORDS.has(first) || (first.length > 1 && first === first.toUpperCase());
  return [keep ? first : first.toLowerCase(), ...rest].join(' ');
}
