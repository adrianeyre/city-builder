/**
 * The reference city (PRD §8 M6, decision 27): a fixed seed and command list that builds a small
 * town using most kinds of sprite: terrain steps and ramps, roads, rail with level crossings and
 * stations, a motorway with a junction, power, water, every zone at both densities, services,
 * venues, parks and landmarks, a bus stop and flood walls, and in the south-west all ten Bridge
 * types, the airport and its plane, the football stadium, the hospital and a commuter line whose
 * two trains wait in its stations (motion is reduced in the test). `?scene=reference` builds
 * it in Sandbox mode (so costs and unlocks never get in the way), with random disasters off, then
 * runs it for a fixed number of Ticks. The Playwright screenshot test compares it with committed
 * baselines, so any visual change has to be deliberate.
 */
import type { Command } from '../../sim/commands';
import { Density, Zone } from '../../sim/world';

const at = (x: number, y: number) => ({ x, y });

export const REFERENCE_CITY = {
  seed: 20261126,
  size: 64,
  /** Ticks run after the commands: six Months, so the zones have grown. */
  ticks: 180,
  /** The tile the camera centres on, and its zoom level index. */
  camera: { x: 49, y: 26 },
  zoomLevel: 1,
  commands: [
    // Water from the west lake, carried by a road over the hill (ramps up and down the steps).
    { type: 'placeRoad', from: at(14, 22), to: at(62, 22) },
    { type: 'placeBuilding', kind: 'waterPump', at: at(13, 22) },
    // A grid on the flat land east of the hill.
    { type: 'placeRoad', from: at(37, 27), to: at(62, 27) },
    { type: 'placeRoad', from: at(44, 18), to: at(44, 31) },
    { type: 'placeRoad', from: at(56, 18), to: at(56, 31) },
    { type: 'placeRoad', from: at(37, 31), to: at(62, 31) },
    // Rail with a level crossing at each road, and a station beside each.
    { type: 'placeRail', from: at(37, 19), to: at(62, 19) },
    { type: 'placeBuilding', kind: 'station', at: at(43, 19) },
    { type: 'placeBuilding', kind: 'station', at: at(57, 19) },
    // Power along the main road, from a plant in the east.
    { type: 'placeBuilding', kind: 'powerPlant', at: at(60, 23) },
    { type: 'placePowerLine', from: at(37, 22), to: at(62, 22) },
    { type: 'placePowerLine', from: at(44, 23), to: at(44, 31) },
    { type: 'placePowerLine', from: at(56, 23), to: at(56, 31) },
    // Zones: homes in the west, shops in the middle, industry in the east; dense blocks too.
    { type: 'paintZone', from: at(37, 23), to: at(43, 26), zone: Zone.Residential },
    {
      type: 'paintZone',
      from: at(37, 28),
      to: at(43, 30),
      zone: Zone.Residential,
      density: Density.High,
    },
    { type: 'paintZone', from: at(45, 23), to: at(49, 26), zone: Zone.Commercial },
    {
      type: 'paintZone',
      from: at(45, 28),
      to: at(55, 30),
      zone: Zone.Commercial,
      density: Density.High,
    },
    { type: 'paintZone', from: at(57, 28), to: at(62, 30), zone: Zone.Industrial },
    // Services, a park, landmarks and a bus stop along the main road.
    { type: 'placeBuilding', kind: 'fireStation', at: at(50, 23) },
    { type: 'placeBuilding', kind: 'policeStation', at: at(52, 23) },
    { type: 'placeBuilding', kind: 'clinic', at: at(54, 23) },
    { type: 'placeBuilding', kind: 'school', at: at(57, 24) },
    { type: 'placeBuilding', kind: 'smallPark', at: at(50, 25) },
    { type: 'placeBuilding', kind: 'plaza', at: at(51, 25) },
    { type: 'placeBuilding', kind: 'monument', at: at(53, 25) },
    { type: 'placeBuilding', kind: 'busStop', at: at(45, 21) },
    { type: 'placeBuilding', kind: 'busStop', at: at(55, 21) },
    // North of the railway: a large park, a clock tower and the ice rink.
    { type: 'placeBuilding', kind: 'largePark', at: at(45, 15) },
    { type: 'placeBuilding', kind: 'clockTower', at: at(49, 16) },
    { type: 'placeBuilding', kind: 'iceRink', at: at(51, 13) },
    // A motorway along the south, joined to the grid by a junction.
    { type: 'placeMotorway', from: at(37, 33), to: at(62, 33) },
    { type: 'placeRoad', from: at(50, 31), to: at(50, 32) },
    { type: 'placeJunction', at: at(50, 32) },
    // Flood walls along the lake shore below the hill.
    { type: 'placeFloodWall', from: at(14, 24), to: at(14, 27) },
    // The transport showcase on the flat land in the south-west (the third view): all ten Bridge
    // types as flyovers (road and rail over a motorway, motorways over a road), with the airport,
    // the football stadium, the hospital and the observation wheel on the road south of them.
    { type: 'placeMotorway', from: at(1, 44), to: at(35, 44) },
    { type: 'placeRoad', from: at(1, 48), to: at(35, 48) },
    { type: 'placeRoad', from: at(1, 41), to: at(35, 41) },
    { type: 'placeRoad', from: at(3, 41), to: at(3, 48), bridge: 'beam' },
    { type: 'placeRoad', from: at(6, 41), to: at(6, 48), bridge: 'arch' },
    { type: 'placeRoad', from: at(9, 41), to: at(9, 48), bridge: 'truss' },
    { type: 'placeRoad', from: at(12, 41), to: at(12, 48), bridge: 'suspension' },
    { type: 'placeRail', from: at(15, 38), to: at(15, 48), bridge: 'brickArchViaduct' },
    { type: 'placeRail', from: at(18, 38), to: at(18, 48), bridge: 'steelTruss' },
    { type: 'placeRail', from: at(21, 38), to: at(21, 48), bridge: 'cantilever' },
    { type: 'placeMotorway', from: at(24, 38), to: at(24, 42), bridge: 'concreteViaduct' },
    { type: 'placeMotorway', from: at(28, 38), to: at(28, 42), bridge: 'cableStayed' },
    { type: 'placeMotorway', from: at(32, 38), to: at(32, 42), bridge: 'steelSuspension' },
    { type: 'placeBuilding', kind: 'airport', at: at(0, 49) },
    { type: 'placeBuilding', kind: 'footballStadium', at: at(7, 49) },
    { type: 'placeBuilding', kind: 'hospital', at: at(16, 49) },
    { type: 'placeBuilding', kind: 'observationWheel', at: at(21, 49) },
    // A commuter line, so trains run in the showcase: homes in the south and works in the north,
    // a long way apart by road but direct by rail between two Stations. Water comes from a pump
    // on the lake inlet, power from two plants.
    { type: 'placeRoad', from: at(4, 39), to: at(4, 40) },
    { type: 'placeBuilding', kind: 'waterPump', at: at(4, 38) },
    { type: 'placeRoad', from: at(14, 38), to: at(14, 40) },
    { type: 'placeRail', from: at(15, 48), to: at(15, 58) },
    { type: 'placeRail', from: at(15, 58), to: at(35, 58) },
    { type: 'placeRoad', from: at(25, 49), to: at(25, 57) },
    { type: 'placeRoad', from: at(16, 57), to: at(35, 57) },
    { type: 'placeBuilding', kind: 'station', at: at(15, 39) },
    { type: 'placeBuilding', kind: 'station', at: at(30, 58) },
    { type: 'placeBuilding', kind: 'powerPlant', at: at(9, 36) },
    { type: 'placePowerLine', from: at(11, 37), to: at(14, 37) },
    { type: 'placeBuilding', kind: 'powerPlant', at: at(26, 49) },
    { type: 'placePowerLine', from: at(25, 49), to: at(25, 57) },
    { type: 'paintZone', from: at(8, 38), to: at(13, 40), zone: Zone.Industrial },
    { type: 'paintZone', from: at(26, 52), to: at(35, 56), zone: Zone.Residential },
    { type: 'paintZone', from: at(16, 53), to: at(24, 56), zone: Zone.Residential },
    { type: 'placePowerLine', from: at(16, 57), to: at(24, 57) },
  ] as const satisfies readonly Command[],
} as const;
