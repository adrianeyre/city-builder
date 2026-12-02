/** Fixed Seeds and Command lists for the golden-seed regression tests. */
import type { Command } from '../../src/sim/commands';
import { Density, Zone } from '../../src/sim/world';
import type { GoldenScenario } from './harness';

/**
 * A commuter town on the lakeside seed: homes in the north-west, jobs in the south-east, joined
 * only by a long road loop (about 85 road tiles door to door).
 */
const COMMUTER_TOWN: readonly Command[] = [
  { type: 'placeRoad', from: { x: 14, y: 20 }, to: { x: 60, y: 20 } },
  { type: 'placeRoad', from: { x: 60, y: 20 }, to: { x: 60, y: 50 } },
  { type: 'placeRoad', from: { x: 30, y: 50 }, to: { x: 60, y: 50 } },
  { type: 'placeBuilding', kind: 'waterPump', at: { x: 13, y: 20 } },
  { type: 'placePowerLine', from: { x: 14, y: 20 }, to: { x: 60, y: 20 } },
  { type: 'placePowerLine', from: { x: 60, y: 20 }, to: { x: 60, y: 50 } },
  { type: 'placePowerLine', from: { x: 30, y: 50 }, to: { x: 60, y: 50 } },
  { type: 'placeBuilding', kind: 'powerPlant', at: { x: 61, y: 30 } },
  { type: 'paintZone', from: { x: 15, y: 21 }, to: { x: 29, y: 23 }, zone: Zone.Residential },
  { type: 'paintZone', from: { x: 32, y: 47 }, to: { x: 56, y: 49 }, zone: Zone.Commercial },
  { type: 'paintZone', from: { x: 32, y: 51 }, to: { x: 56, y: 53 }, zone: Zone.Industrial },
];

/** The same town with a rail line straight between them and a Station at each end (#46). */
const RAIL_LINK: readonly Command[] = [
  { type: 'placeRail', from: { x: 31, y: 21 }, to: { x: 31, y: 49 } },
  { type: 'placeBuilding', kind: 'station', at: { x: 31, y: 21 } },
  { type: 'placeBuilding', kind: 'station', at: { x: 31, y: 49 } },
];

export const GOLDEN_SCENARIOS: readonly GoldenScenario[] = [
  {
    // A lakeside town: a road grid, a pump on the west lake, R/C/I zones and a power plant. Water
    // capacity runs out after about a year, so it also covers brownouts, decay and regrowth.
    name: 'lakeside-town',
    seed: 20261126,
    size: 64,
    commands: [
      { type: 'placeRoad', from: { x: 14, y: 14 }, to: { x: 14, y: 40 } },
      { type: 'placeRoad', from: { x: 14, y: 20 }, to: { x: 50, y: 20 } },
      { type: 'placeRoad', from: { x: 14, y: 27 }, to: { x: 50, y: 27 } },
      { type: 'placeRoad', from: { x: 14, y: 34 }, to: { x: 50, y: 34 } },
      { type: 'placeBuilding', kind: 'waterPump', at: { x: 13, y: 20 } },
      { type: 'paintZone', from: { x: 16, y: 21 }, to: { x: 32, y: 26 }, zone: Zone.Residential },
      { type: 'paintZone', from: { x: 34, y: 21 }, to: { x: 48, y: 26 }, zone: Zone.Commercial },
      { type: 'paintZone', from: { x: 16, y: 28 }, to: { x: 40, y: 33 }, zone: Zone.Industrial },
      { type: 'placeBuilding', kind: 'powerPlant', at: { x: 44, y: 28 } },
      { type: 'placePowerLine', from: { x: 14, y: 27 }, to: { x: 48, y: 27 } },
    ],
    checkpoints: [1, 3, 6, 12, 24, 36],
  },
  {
    // The lakeside town with every Service building: Coverage, capacity, upkeep and the Layers they
    // change. The clinic and hospital overlap. (Leisure venues are locked before the first Tick, when
    // these Commands run, so they are covered by unit tests instead.)
    name: 'serviced-town',
    seed: 20261126,
    size: 64,
    commands: [
      { type: 'placeRoad', from: { x: 14, y: 14 }, to: { x: 14, y: 40 } },
      { type: 'placeRoad', from: { x: 14, y: 20 }, to: { x: 50, y: 20 } },
      { type: 'placeRoad', from: { x: 14, y: 27 }, to: { x: 50, y: 27 } },
      { type: 'placeRoad', from: { x: 14, y: 34 }, to: { x: 50, y: 34 } },
      { type: 'placeBuilding', kind: 'waterPump', at: { x: 13, y: 20 } },
      { type: 'paintZone', from: { x: 16, y: 21 }, to: { x: 32, y: 26 }, zone: Zone.Residential },
      { type: 'paintZone', from: { x: 34, y: 21 }, to: { x: 48, y: 26 }, zone: Zone.Commercial },
      { type: 'paintZone', from: { x: 16, y: 28 }, to: { x: 40, y: 33 }, zone: Zone.Industrial },
      { type: 'placeBuilding', kind: 'powerPlant', at: { x: 44, y: 28 } },
      { type: 'placePowerLine', from: { x: 14, y: 27 }, to: { x: 48, y: 27 } },
      // On the flat hilltop north of the first street (M5 terrain has steps).
      { type: 'placeBuilding', kind: 'fireStation', at: { x: 17, y: 18 } },
      { type: 'placeBuilding', kind: 'policeStation', at: { x: 19, y: 18 } },
      { type: 'placeBuilding', kind: 'clinic', at: { x: 21, y: 18 } },
      { type: 'placeBuilding', kind: 'school', at: { x: 27, y: 17 } },
      { type: 'placeBuilding', kind: 'hospital', at: { x: 23, y: 16 } },
    ],
    // The same checkpoints as the lakeside town, which has no services, so the two compare (#76).
    checkpoints: [1, 3, 6, 12, 24, 36],
  },
  {
    // The serviced town zoned at high density, with taxes raised to 12% (#64, #74, #75). The school
    // lifts land value enough for high density to grow, and Buildings climb levels.
    name: 'dense-town',
    seed: 20261126,
    size: 64,
    commands: [
      { type: 'setTaxRate', rate: 12 },
      { type: 'placeRoad', from: { x: 14, y: 14 }, to: { x: 14, y: 40 } },
      { type: 'placeRoad', from: { x: 14, y: 20 }, to: { x: 50, y: 20 } },
      { type: 'placeRoad', from: { x: 14, y: 27 }, to: { x: 50, y: 27 } },
      { type: 'placeRoad', from: { x: 14, y: 34 }, to: { x: 50, y: 34 } },
      { type: 'placeBuilding', kind: 'waterPump', at: { x: 13, y: 20 } },
      { type: 'placeBuilding', kind: 'waterPump', at: { x: 13, y: 22 } },
      {
        type: 'paintZone',
        from: { x: 16, y: 21 },
        to: { x: 32, y: 26 },
        zone: Zone.Residential,
        density: Density.High,
      },
      {
        type: 'paintZone',
        from: { x: 34, y: 21 },
        to: { x: 48, y: 26 },
        zone: Zone.Commercial,
        density: Density.High,
      },
      { type: 'paintZone', from: { x: 16, y: 28 }, to: { x: 40, y: 33 }, zone: Zone.Industrial },
      { type: 'placeBuilding', kind: 'powerPlant', at: { x: 44, y: 28 } },
      { type: 'placeBuilding', kind: 'powerPlant', at: { x: 44, y: 31 } },
      { type: 'placePowerLine', from: { x: 14, y: 27 }, to: { x: 48, y: 27 } },
      // On the flat hilltop north of the first street (M5 terrain has steps).
      { type: 'placeBuilding', kind: 'fireStation', at: { x: 17, y: 18 } },
      { type: 'placeBuilding', kind: 'policeStation', at: { x: 19, y: 18 } },
      { type: 'placeBuilding', kind: 'clinic', at: { x: 21, y: 18 } },
      { type: 'placeBuilding', kind: 'school', at: { x: 27, y: 17 } },
      { type: 'placeBuilding', kind: 'hospital', at: { x: 23, y: 16 } },
    ],
    checkpoints: [1, 3, 6, 12, 24],
  },
  {
    // Commuters drive the long way round from homes to jobs.
    name: 'commuter-town',
    seed: 20261126,
    size: 64,
    commands: COMMUTER_TOWN,
    checkpoints: [3, 6, 12],
  },
  {
    // The commuter town with a rail link: trips switch to rail at a Station, so road load drops.
    name: 'rail-commuter-town',
    seed: 20261126,
    size: 64,
    commands: [...COMMUTER_TOWN, ...RAIL_LINK],
    checkpoints: [3, 6, 12],
  },
  {
    // The layout the end-to-end zones test builds through the UI, on the flat lake shore of seed
    // 1665 (M5 terrain has hills).
    name: 'smoke-test-village',
    seed: 1665,
    size: 64,
    commands: [
      { type: 'placeRoad', from: { x: 26, y: 31 }, to: { x: 35, y: 31 } },
      { type: 'placeBuilding', kind: 'waterPump', at: { x: 25, y: 31 } },
      { type: 'paintZone', from: { x: 27, y: 32 }, to: { x: 31, y: 34 }, zone: Zone.Residential },
      { type: 'paintZone', from: { x: 32, y: 32 }, to: { x: 35, y: 34 }, zone: Zone.Industrial },
      { type: 'paintZone', from: { x: 27, y: 28 }, to: { x: 33, y: 30 }, zone: Zone.Commercial },
      { type: 'placeBuilding', kind: 'powerPlant', at: { x: 36, y: 32 } },
      { type: 'placePowerLine', from: { x: 26, y: 31 }, to: { x: 36, y: 31 } },
    ],
    checkpoints: [1, 2, 6, 12],
  },
];
