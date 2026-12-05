/**
 * Atlas frame names for zone tints, power lines and Buildings. Pure, so the mapping is unit-tested
 * and checked against the sprite set.
 */
import { BRIDGE_IDS, type BridgeId } from '../data/transport';
import { BuildingKind, Density, MAX_LEVEL, MIN_LEVEL, Zone } from '../sim/world';

/**
 * Ground overlay for an empty zoned tile, or null for no Zone. High-density Zones are hatched, so
 * density reads without relying on colour.
 */
export function zoneFrame(zone: number, density: number = Density.Low): string | null {
  const dense = density === Density.High ? '-dense' : '';
  switch (zone) {
    case Zone.Residential:
      return `zones/residential${dense}_l1_1x1_a`;
    case Zone.Commercial:
      return `zones/commercial${dense}_l1_1x1_a`;
    case Zone.Industrial:
      return `zones/industrial${dense}_l1_1x1_a`;
    default:
      return null;
  }
}

/** Power-line variant for a 4-bit neighbour mask (same bit order as roads). */
export function powerLineFrame(mask: number): string {
  return `utilities/powerline_l1_1x1_m${mask.toString().padStart(2, '0')}`;
}

/** Flood-wall variant for a 4-bit neighbour mask (same bit order as roads). */
export function floodWallFrame(mask: number): string {
  return `utilities/floodwall_l1_1x1_m${mask.toString().padStart(2, '0')}`;
}

/** Every flood-wall frame, for checking that the atlas has them all. */
export function allFloodWallFrames(): string[] {
  return Array.from({ length: 16 }, (_, mask) => floodWallFrame(mask));
}

/** The sprite family of each growable kind at levels 2 and 3 (low density), and at high density. */
const LEVEL_FAMILY: Readonly<Record<number, string>> = {
  [BuildingKind.Residential]: 'house',
  [BuildingKind.Commercial]: 'shop',
  [BuildingKind.Industrial]: 'factory',
};
const DENSE_FAMILY: Readonly<Record<number, string>> = {
  [BuildingKind.Residential]: 'flats',
  [BuildingKind.Commercial]: 'offices',
  [BuildingKind.Industrial]: 'works',
};

/** Sprite variants per Building kind, indexed by Lot size (1, 2 or 3): low density, level 1. */
const BUILDING_FRAMES: Readonly<Record<number, readonly (readonly string[])[]>> = {
  [BuildingKind.Residential]: [
    [],
    ['buildings/house_l1_1x1_a', 'buildings/house_l1_1x1_b'],
    ['buildings/house_l1_2x2_a'],
    ['buildings/apartments_l1_3x3_a'],
  ],
  [BuildingKind.Commercial]: [
    [],
    ['buildings/shop_l1_1x1_a'],
    ['buildings/shop_l1_2x2_a', 'buildings/office_l2_2x2_a'],
    ['buildings/mall_l1_3x3_a'],
  ],
  [BuildingKind.Industrial]: [
    [],
    ['buildings/workshop_l1_1x1_a'],
    ['buildings/factory_l1_2x2_a'],
    ['buildings/factory_l1_3x3_a'],
  ],
  [BuildingKind.PowerPlant]: [[], [], ['buildings/powerplant_l1_2x2_a'], []],
  [BuildingKind.WaterPump]: [[], ['buildings/pump_l1_1x1_a'], [], []],
};

/**
 * Service buildings and Leisure venues have one sprite each, drawn for their footprint (the
 * `WxH` in the frame name is the footprint along x by y).
 */
const PLACED_FRAMES: Readonly<Record<number, string>> = {
  [BuildingKind.FireStation]: 'buildings/firestation_l1_2x2_a',
  [BuildingKind.PoliceStation]: 'buildings/policestation_l1_2x2_a',
  [BuildingKind.Clinic]: 'buildings/clinic_l1_2x2_a',
  [BuildingKind.Hospital]: 'buildings/hospital_l1_4x4_a',
  [BuildingKind.School]: 'buildings/school_l1_3x3_a',
  [BuildingKind.FootballStadium]: 'buildings/stadium_l1_8x10_a',
  [BuildingKind.IceRink]: 'buildings/icerink_l1_5x6_a',
  [BuildingKind.Station]: 'buildings/station_l1_1x1_x',
  [BuildingKind.Airport]: 'buildings/airport_l1_6x10_a',
  [BuildingKind.Rubble]: 'buildings/rubble_l1_1x1_a',
  [BuildingKind.BusStop]: 'buildings/busstop_l1_1x1_a',
  [BuildingKind.SmallPark]: 'buildings/smallpark_l1_1x1_a',
  [BuildingKind.Plaza]: 'buildings/plaza_l1_2x2_a',
  [BuildingKind.LargePark]: 'buildings/largepark_l1_3x3_a',
  [BuildingKind.Monument]: 'buildings/monument_l1_2x2_a',
  [BuildingKind.ClockTower]: 'buildings/clocktower_l1_2x2_a',
  [BuildingKind.ObservationWheel]: 'buildings/observationwheel_l1_4x4_a',
  [BuildingKind.FireHeadquarters]: 'buildings/firehq_l1_3x3_a',
  [BuildingKind.FirePost]: 'buildings/firepost_l1_1x2_a',
  [BuildingKind.PoliceHeadquarters]: 'buildings/policehq_l1_3x3_a',
  [BuildingKind.PoliceBox]: 'buildings/policebox_l1_1x1_a',
  [BuildingKind.Courthouse]: 'buildings/courthouse_l1_3x2_a',
  [BuildingKind.Prison]: 'buildings/prison_l1_4x4_a',
  [BuildingKind.AmbulanceStation]: 'buildings/ambulance_l1_2x2_a',
  [BuildingKind.CareHome]: 'buildings/carehome_l1_3x2_a',
  [BuildingKind.Pharmacy]: 'buildings/pharmacy_l1_1x1_a',
  [BuildingKind.Library]: 'buildings/library_l1_2x2_a',
  [BuildingKind.Nursery]: 'buildings/nursery_l1_2x1_a',
  [BuildingKind.College]: 'buildings/college_l1_3x3_a',
  [BuildingKind.University]: 'buildings/university_l1_5x5_a',
  [BuildingKind.Playground]: 'buildings/playground_l1_1x1_a',
  [BuildingKind.PicnicArea]: 'buildings/picnic_l1_1x1_a',
  [BuildingKind.CommunityGarden]: 'buildings/communitygarden_l1_1x1_a',
  [BuildingKind.SplashPad]: 'buildings/splashpad_l1_1x1_a',
  [BuildingKind.BasketballCourt]: 'buildings/basketball_l1_1x2_a',
  [BuildingKind.Allotments]: 'buildings/allotments_l1_2x2_a',
  [BuildingKind.SkatePark]: 'buildings/skatepark_l1_2x2_a',
  [BuildingKind.TennisCourts]: 'buildings/tennis_l1_2x2_a',
  [BuildingKind.BowlingGreen]: 'buildings/bowlinggreen_l1_2x2_a',
  [BuildingKind.DuckPond]: 'buildings/duckpond_l1_2x2_a',
  [BuildingKind.RoseGarden]: 'buildings/rosegarden_l1_2x2_a',
  [BuildingKind.Bandstand]: 'buildings/bandstand_l1_2x2_a',
  [BuildingKind.WildflowerMeadow]: 'buildings/meadow_l1_2x2_a',
  [BuildingKind.DogPark]: 'buildings/dogpark_l1_2x2_a',
  [BuildingKind.RockGarden]: 'buildings/rockgarden_l1_2x2_a',
  [BuildingKind.HedgeMaze]: 'buildings/hedgemaze_l1_3x3_a',
  [BuildingKind.TownHall]: 'buildings/townhall_l1_3x3_a',
  [BuildingKind.Cathedral]: 'buildings/cathedral_l1_3x4_a',
  [BuildingKind.ParishChurch]: 'buildings/church_l1_2x2_a',
  [BuildingKind.CastleKeep]: 'buildings/castle_l1_4x4_a',
  [BuildingKind.Windmill]: 'buildings/windmill_l1_2x2_a',
  [BuildingKind.Lighthouse]: 'buildings/lighthouse_l1_1x1_a',
  [BuildingKind.Pagoda]: 'buildings/pagoda_l1_2x2_a',
  [BuildingKind.MemorialArch]: 'buildings/arch_l1_2x2_a',
  [BuildingKind.BroadcastTower]: 'buildings/broadcasttower_l1_2x2_a',
  [BuildingKind.Observatory]: 'buildings/observatory_l1_2x2_a',
  [BuildingKind.PalmHouse]: 'buildings/palmhouse_l1_3x2_a',
  [BuildingKind.Cinema]: 'buildings/cinema_l1_2x2_a',
  [BuildingKind.Theatre]: 'buildings/theatre_l1_3x2_a',
  [BuildingKind.ConcertHall]: 'buildings/concerthall_l1_3x3_a',
  [BuildingKind.Museum]: 'buildings/museum_l1_3x3_a',
  [BuildingKind.ArtGallery]: 'buildings/gallery_l1_2x2_a',
  [BuildingKind.Aquarium]: 'buildings/aquarium_l1_3x3_a',
  [BuildingKind.Zoo]: 'buildings/zoo_l1_5x5_a',
  [BuildingKind.Lido]: 'buildings/lido_l1_3x3_a',
  [BuildingKind.BowlingAlley]: 'buildings/bowlingalley_l1_2x2_a',
  [BuildingKind.Funfair]: 'buildings/funfair_l1_4x4_a',
  [BuildingKind.FireTrainingGround]: 'buildings/firetraining_l1_3x3_a',
  [BuildingKind.FireWatchtower]: 'buildings/firewatch_l1_1x1_a',
  [BuildingKind.MountedPolice]: 'buildings/mountedpolice_l1_3x2_a',
  [BuildingKind.PoliceTrainingCollege]: 'buildings/policecollege_l1_3x3_a',
  [BuildingKind.DentalSurgery]: 'buildings/dentist_l1_1x1_a',
  [BuildingKind.ChildrensHospital]: 'buildings/childrenshospital_l1_3x3_a',
  [BuildingKind.AirAmbulanceBase]: 'buildings/airambulance_l1_2x2_a',
  [BuildingKind.SecondarySchool]: 'buildings/secondaryschool_l1_4x3_a',
  [BuildingKind.ArtSchool]: 'buildings/artschool_l1_2x2_a',
  [BuildingKind.ResearchInstitute]: 'buildings/research_l1_3x3_a',
  [BuildingKind.Conservatoire]: 'buildings/conservatoire_l1_3x2_a',
  [BuildingKind.SportsCentre]: 'buildings/sportscentre_l1_3x3_a',
  [BuildingKind.Velodrome]: 'buildings/velodrome_l1_5x4_a',
  [BuildingKind.Racecourse]: 'buildings/racecourse_l1_8x6_a',
  [BuildingKind.GolfCourse]: 'buildings/golf_l1_6x6_a',
  [BuildingKind.Arcade]: 'buildings/arcade_l1_2x1_a',
  [BuildingKind.Casino]: 'buildings/casino_l1_3x3_a',
  [BuildingKind.Nightclub]: 'buildings/nightclub_l1_2x2_a',
  [BuildingKind.Planetarium]: 'buildings/planetarium_l1_3x3_a',
  [BuildingKind.ScienceCentre]: 'buildings/sciencecentre_l1_4x3_a',
  [BuildingKind.OperaHouse]: 'buildings/operahouse_l1_4x4_a',
  [BuildingKind.WaterPark]: 'buildings/waterpark_l1_5x5_a',
  [BuildingKind.ClimbingCentre]: 'buildings/climbing_l1_2x2_a',
  [BuildingKind.CricketGround]: 'buildings/cricket_l1_6x6_a',
  [BuildingKind.GoKartTrack]: 'buildings/gokart_l1_4x4_a',
  [BuildingKind.CircusTent]: 'buildings/circus_l1_3x3_a',
  [BuildingKind.TankMuseum]: 'buildings/tankmuseum_l1_5x4_a',
  [BuildingKind.RocketPad]: 'buildings/rocketpad_l1_4x4_a',
  [BuildingKind.BalloonField]: 'buildings/balloonfield_l1_4x4_a',
  [BuildingKind.WatersportsLake]: 'buildings/watersports_l1_4x4_a',
  [BuildingKind.Dodgems]: 'buildings/dodgems_l1_3x2_a',
  [BuildingKind.Motocross]: 'buildings/motocross_l1_5x4_a',
  [BuildingKind.MiniatureRailway]: 'buildings/minirailway_l1_4x4_a',
  [BuildingKind.ZipWire]: 'buildings/zipwire_l1_4x2_a',
  [BuildingKind.Aerodrome]: 'buildings/aerodrome_l1_6x3_a',
  [BuildingKind.MonsterTruckArena]: 'buildings/monsterarena_l1_5x4_a',
  [BuildingKind.Fountain]: 'buildings/fountain_l1_1x1_a',
  [BuildingKind.JapaneseGarden]: 'buildings/japanesegarden_l1_3x3_a',
  [BuildingKind.SculptureGarden]: 'buildings/sculpturegarden_l1_2x2_a',
  [BuildingKind.BoatingLake]: 'buildings/boatinglake_l1_3x3_a',
  [BuildingKind.MiniGolf]: 'buildings/minigolf_l1_2x2_a',
  [BuildingKind.OutdoorGym]: 'buildings/outdoorgym_l1_1x1_a',
  [BuildingKind.AdventurePlayground]: 'buildings/adventureplay_l1_2x2_a',
  [BuildingKind.Orchard]: 'buildings/orchard_l1_2x2_a',
  [BuildingKind.CityFarm]: 'buildings/cityfarm_l1_3x3_a',
  [BuildingKind.Arboretum]: 'buildings/arboretum_l1_3x3_a',
  [BuildingKind.BmxTrack]: 'buildings/bmx_l1_2x3_a',
  [BuildingKind.ButterflyHouse]: 'buildings/butterflyhouse_l1_2x2_a',
  [BuildingKind.VictoryColumn]: 'buildings/column_l1_2x2_a',
  [BuildingKind.Obelisk]: 'buildings/obelisk_l1_1x1_a',
  [BuildingKind.AbbeyRuins]: 'buildings/abbeyruins_l1_3x3_a',
  [BuildingKind.StoneCircle]: 'buildings/stonecircle_l1_3x3_a',
  [BuildingKind.MarketCross]: 'buildings/marketcross_l1_1x1_a',
  [BuildingKind.ObservationTower]: 'buildings/obstower_l1_2x2_a',
  [BuildingKind.Mosque]: 'buildings/mosque_l1_3x3_a',
  [BuildingKind.Synagogue]: 'buildings/synagogue_l1_2x2_a',
  [BuildingKind.HinduTemple]: 'buildings/mandir_l1_3x3_a',
  [BuildingKind.Biodome]: 'buildings/biodome_l1_4x4_a',
  [BuildingKind.StatelyHome]: 'buildings/statelyhome_l1_4x3_a',
  [BuildingKind.Amphitheatre]: 'buildings/amphitheatre_l1_4x4_a',
  [BuildingKind.DieselGenerator]: 'buildings/diesel_l1_1x1_a',
  [BuildingKind.WindTurbine]: 'buildings/windturbine_l1_1x1_a',
  [BuildingKind.WindFarm]: 'buildings/windfarm_l1_3x3_a',
  [BuildingKind.SolarFarm]: 'buildings/solarfarm_l1_3x3_a',
  [BuildingKind.GasPowerStation]: 'buildings/gasplant_l1_3x2_a',
  [BuildingKind.BiomassPowerStation]: 'buildings/biomass_l1_3x3_a',
  [BuildingKind.EnergyFromWaste]: 'buildings/wasteplant_l1_3x3_a',
  [BuildingKind.GeothermalPowerStation]: 'buildings/geothermal_l1_3x3_a',
  [BuildingKind.TidalPowerStation]: 'buildings/tidal_l1_2x2_a',
  [BuildingKind.HydroelectricPowerStation]: 'buildings/hydro_l1_3x2_a',
  [BuildingKind.SolarTower]: 'buildings/solartower_l1_4x4_a',
  [BuildingKind.NuclearPowerStation]: 'buildings/nuclear_l1_4x4_a',
  [BuildingKind.FusionReactor]: 'buildings/fusion_l1_5x5_a',
  [BuildingKind.WindPump]: 'buildings/windpump_l1_1x1_a',
  [BuildingKind.RainwaterTanks]: 'buildings/raintanks_l1_2x2_a',
  [BuildingKind.BoreholePump]: 'buildings/borehole_l1_1x1_a',
  [BuildingKind.WaterTower]: 'buildings/watertower_l1_1x1_a',
  [BuildingKind.IntakeTower]: 'buildings/intaketower_l1_1x1_a',
  [BuildingKind.PumpingStation]: 'buildings/pumpingstation_l1_2x2_a',
  [BuildingKind.DesalinationPlant]: 'buildings/desalination_l1_3x2_a',
  [BuildingKind.TreatmentWorks]: 'buildings/treatmentworks_l1_3x3_a',
};

/** Which way a straight piece runs: along x (screen down-right) or along y (down-left). */
export type Axis = 'x' | 'y';

/** A Station sits on straight track, so it has one sprite per direction the track can run. */
export function stationFrame(axis: Axis): string {
  return `buildings/station_l1_1x1_${axis}`;
}

/** The kebab-case sprite name of a Bridge type (`brickArchViaduct` to `brick-arch-viaduct`). */
export function bridgeSpriteName(id: BridgeId): string {
  return id.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/**
 * Which part of a Bridge a deck tile is: `s` the start (land, or the bridge's first tile, behind
 * it along its axis), `e` the end (land in front of it) and `m` a middle tile. A one-tile Span is
 * drawn as a start.
 */
export type BridgePiece = 's' | 'm' | 'e';

/** Atlas frame for one deck tile of a Bridge. */
export function bridgeFrame(id: BridgeId, axis: Axis, piece: BridgePiece): string {
  return `bridges/${bridgeSpriteName(id)}_l1_1x1_${axis}${piece}`;
}

/** Every Bridge frame, for checking that the atlas has them all. */
export function allBridgeFrames(): string[] {
  return BRIDGE_IDS.flatMap((id) =>
    (['x', 'y'] as const).flatMap((axis) =>
      (['s', 'm', 'e'] as const).map((piece) => bridgeFrame(id, axis, piece)),
    ),
  );
}

/** A two-car passenger train, drawn along the track's axis. */
export function trainFrame(axis: Axis): string {
  return `vehicles/train_l1_1x1_${axis}`;
}

/** A plane heading down the runway (along y). */
export const PLANE_FRAME = 'vehicles/plane_l1_1x1_y';

/** A single-deck bus, drawn along the road's axis. */
export function busFrame(axis: Axis): string {
  return `vehicles/bus_l1_1x1_${axis}`;
}

/** The chaos monster's two walking frames. */
export const MONSTER_FRAMES = ['vehicles/monster_l1_1x1_a', 'vehicles/monster_l1_1x1_b'] as const;

/** Particle sprites for the real-time effects (PRD §6.6 layer 4). */
export const EFFECT_FRAMES = {
  smoke: 'effects/smoke_l1_1x1_a',
  flame: 'effects/flame_l1_1x1_a',
  glint: 'effects/glint_l1_1x1_a',
} as const;

/** Every vehicle and effect frame added in M5, for checking that the atlas has them all. */
export function allM5Frames(): string[] {
  return [
    busFrame('x'),
    busFrame('y'),
    ...MONSTER_FRAMES,
    ...Object.values(EFFECT_FRAMES),
    ...allFloodWallFrames(),
  ];
}

/**
 * Atlas frame for a Building of this kind and Lot size, at a density and Building level (growable
 * Buildings only). `variant` is any stable number (the renderer uses a hash of the Lot position),
 * so neighbouring Buildings vary but never flicker.
 */
export function buildingFrame(
  kind: number,
  size: number,
  variant: number,
  density: number = Density.Low,
  level: number = MIN_LEVEL,
): string | null {
  const placed = PLACED_FRAMES[kind];
  if (placed) return placed;
  if (size < 1 || size > 3) return null;
  const lv = Math.min(Math.max(level, MIN_LEVEL), MAX_LEVEL);
  if (density === Density.High && DENSE_FAMILY[kind])
    return `buildings/${DENSE_FAMILY[kind]}_l${lv}_${size}x${size}_a`;
  if (lv > MIN_LEVEL && LEVEL_FAMILY[kind])
    return `buildings/${LEVEL_FAMILY[kind]}_l${lv}_${size}x${size}_a`;
  const options = BUILDING_FRAMES[kind]?.[size];
  if (!options || options.length === 0) return null;
  return options[Math.abs(variant) % options.length]!;
}

/** Every Building frame, for checking that the atlas has them all. */
export function allBuildingFrames(): string[] {
  const growable = Object.keys(LEVEL_FAMILY).map(Number);
  const levelled = growable.flatMap((kind) =>
    [1, 2, 3].flatMap((size) =>
      [1, 2, 3].flatMap((level) =>
        [Density.Low, Density.High].map((density) => buildingFrame(kind, size, 0, density, level)!),
      ),
    ),
  );
  return [
    ...Object.values(BUILDING_FRAMES).flatMap((sizes) => sizes.flat()),
    ...levelled,
    ...Object.values(PLACED_FRAMES),
    stationFrame('y'),
  ];
}

/** Every zone tint, for checking that the atlas has them all. */
export function allZoneFrames(): string[] {
  return [Zone.Residential, Zone.Commercial, Zone.Industrial].flatMap((zone) =>
    [Density.Low, Density.High].map((density) => zoneFrame(zone, density)!),
  );
}
