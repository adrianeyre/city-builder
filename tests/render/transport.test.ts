/**
 * Drawing rail, motorways, Junctions, Bridges, Stations, the Airport, trains and planes
 * (#45 to #54): every frame exists, decks know their axis and piece, trains depth-sort against
 * Buildings and Bridges, their frequency follows ridership, and they never touch the sim.
 */
import { describe, expect, it } from 'vitest';
import { BRIDGE_IDS } from '../../src/data/transport';
import { crossingFrame, junctionFrame, motorwayFrame, railFrame } from '../../src/render/autotile';
import { approachView, DECK_HEIGHT, deckAxis, deckView, liftAt } from '../../src/render/bridges';
import { ROTATIONS, ViewTransform } from '../../src/render/orientation';
import { compareDepth, footprintKey, footprintSlices, ObjectLayer } from '../../src/render/depth';
import {
  allBridgeFrames,
  allBuildingFrames,
  bridgeFrame,
  PLANE_FRAME,
  stationFrame,
  trainFrame,
} from '../../src/render/frames';
import {
  MAX_TRAINS,
  planePose,
  planTrains,
  railLines,
  RIDERS_PER_TRAIN,
  TILES_PER_TRAIN,
  trainCount,
  trainPose,
  trainProgress,
} from '../../src/render/vehicles';
import { applyCommand } from '../../src/sim/commands';
import { Simulation } from '../../src/sim/simulation';
import { cloneWorld, hashWorld, tileIndex, worldsEqual, type World } from '../../src/sim/world';
import { addLot, addWater, flatWorld, runMonths } from '../sim/helpers';
import { BuildingKind } from '../../src/sim/world';
import { sprites } from '../helpers/sprites';

const at = (x: number, y: number) => ({ x, y });

describe('transport sprites', () => {
  const names = new Set(sprites());

  it('has every auto-tile variant for rail, Level crossings, motorways and Junctions', () => {
    for (let m = 0; m < 16; m++) {
      for (const frame of [railFrame(m), crossingFrame(m), motorwayFrame(m), junctionFrame(m)])
        expect(names.has(frame), frame).toBe(true);
    }
  });

  it('has start, middle and end pieces along both axes for all 10 Bridge types', () => {
    expect(allBridgeFrames()).toHaveLength(BRIDGE_IDS.length * 6);
    for (const frame of allBridgeFrames()) expect(names.has(frame), frame).toBe(true);
    expect(bridgeFrame('brickArchViaduct', 'y', 'm')).toBe('bridges/brick-arch-viaduct_l1_1x1_ym');
  });

  it('has Stations both ways, the Airport, trains and a plane', () => {
    for (const frame of [
      stationFrame('x'),
      stationFrame('y'),
      trainFrame('x'),
      trainFrame('y'),
      PLANE_FRAME,
      ...allBuildingFrames(),
    ])
      expect(names.has(frame), frame).toBe(true);
    expect(names.has('buildings/airport_l1_6x10_a')).toBe(true);
  });
});

describe('bridge decks', () => {
  it('know their axis and which piece of the bridge they are', () => {
    const world = flatWorld(20);
    addWater(world, 8, 0, 10, 19);
    applyCommand(world, { type: 'placeRoad', from: at(4, 5), to: at(14, 5) });
    expect(deckView(world, 7, 5)).toBeNull();
    expect(deckView(world, 8, 5)).toMatchObject({ axis: 'x', piece: 's' });
    expect(deckView(world, 9, 5)).toMatchObject({ axis: 'x', piece: 'm' });
    expect(deckView(world, 10, 5)?.frame).toBe('bridges/beam_l1_1x1_xe');
    applyCommand(world, {
      type: 'placeMotorway',
      from: at(2, 12),
      to: at(16, 12),
      bridge: 'cableStayed',
    });
    // A two-tile-wide motorway deck still runs along x, on both of its rows.
    expect(deckAxis(world, 9, 12)).toBe('x');
    expect(deckAxis(world, 8, 13)).toBe('x');
    expect(deckView(world, 10, 13)?.frame).toBe('bridges/cable-stayed_l1_1x1_xe');
  });

  it('run along y for a north-south bridge', () => {
    const world = flatWorld(20);
    addWater(world, 0, 8, 19, 9);
    applyCommand(world, { type: 'placeRail', from: at(5, 2), to: at(5, 15) });
    expect(deckView(world, 5, 8)).toMatchObject({ axis: 'y', piece: 's' });
    expect(deckView(world, 5, 9)?.frame).toBe('bridges/brick-arch-viaduct_l1_1x1_ye');
  });
});

describe('bridge Approaches', () => {
  it('climb to the deck over the two straight tiles before each end', () => {
    const world = flatWorld(20);
    addWater(world, 8, 0, 10, 19);
    applyCommand(world, { type: 'placeRoad', from: at(4, 5), to: at(14, 5) });
    const half = DECK_HEIGHT / 2;
    expect(approachView(world, 5, 5)).toBeNull();
    expect(approachView(world, 6, 5)).toEqual({ network: 'road', dir: 1, low: 0, high: half });
    expect(approachView(world, 7, 5)).toEqual({ network: 'road', dir: 1, low: half, high: 30 });
    expect(approachView(world, 8, 5)).toBeNull();
    expect(approachView(world, 11, 5)).toEqual({ network: 'road', dir: 3, low: half, high: 30 });
    expect(approachView(world, 12, 5)).toEqual({ network: 'road', dir: 3, low: 0, high: half });
    expect(approachView(world, 13, 5)).toBeNull();
    // Land beside the road is not an Approach.
    expect(approachView(world, 7, 6)).toBeNull();
  });

  it('climb in one tile when the tile behind is not straight', () => {
    const world = flatWorld(20);
    addWater(world, 8, 0, 10, 19);
    applyCommand(world, { type: 'placeRoad', from: at(4, 5), to: at(14, 5) });
    applyCommand(world, { type: 'placeRoad', from: at(6, 5), to: at(6, 9) });
    expect(approachView(world, 6, 5)).toBeNull();
    expect(approachView(world, 7, 5)).toEqual({ network: 'road', dir: 1, low: 0, high: 30 });
  });

  it('run along y, for rail and for both carriageways of a motorway', () => {
    const world = flatWorld(24);
    addWater(world, 0, 8, 23, 9);
    applyCommand(world, { type: 'placeRail', from: at(5, 2), to: at(5, 15) });
    expect(approachView(world, 5, 7)).toMatchObject({ network: 'rail', dir: 2, high: 30 });
    expect(approachView(world, 5, 10)).toMatchObject({ network: 'rail', dir: 0, high: 30 });
    applyCommand(world, { type: 'placeMotorway', from: at(14, 2), to: at(14, 15) });
    const deckX = [14, 15].filter((x) => world.bridge[tileIndex(world, x, 8)] !== 0);
    expect(deckX).toHaveLength(2);
    for (const x of deckX)
      expect(approachView(world, x, 7)).toMatchObject({ network: 'motorway', dir: 2, high: 30 });
  });

  it('lift buses onto road decks as well as trains onto rail decks', () => {
    const world = flatWorld(20);
    addWater(world, 8, 0, 10, 19);
    applyCommand(world, { type: 'placeRoad', from: at(4, 5), to: at(14, 5) });
    expect(liftAt(world, tileIndex(world, 9, 5), 'road')).toBe(DECK_HEIGHT);
    expect(liftAt(world, tileIndex(world, 9, 5), 'rail')).toBe(0);
    expect(liftAt(world, tileIndex(world, 7, 5), 'road')).toBe((DECK_HEIGHT * 3) / 4);
    expect(liftAt(world, tileIndex(world, 4, 5), 'road')).toBe(0);
    const path = Array.from({ length: 11 }, (_, k) => tileIndex(world, 4 + k, 5));
    const bus = trainPose(world, path, 5, 'road');
    expect(bus.lift).toBe(DECK_HEIGHT);
    expect(bus.key.layer).toBe(ObjectLayer.DeckVehicle);
  });
});

describe('depth sorting with bridges and trains (#47, #50)', () => {
  const key = (x: number, y: number, layer: ObjectLayer) =>
    footprintKey({ x, y, w: 1, h: 1, z: 0, layer });

  it('draws what passes under a bridge before the deck, and a train on the deck after it', () => {
    const deck = key(6, 6, ObjectLayer.Bridge);
    expect(compareDepth(key(6, 6, ObjectLayer.Vehicle), deck)).toBeLessThan(0);
    expect(compareDepth(key(6, 6, ObjectLayer.DeckVehicle), deck)).toBeGreaterThan(0);
    // A tile further forward always draws later, whatever its layer.
    expect(compareDepth(key(7, 6, ObjectLayer.Vehicle), deck)).toBeGreaterThan(0);
    expect(compareDepth(key(5, 6, ObjectLayer.DeckVehicle), deck)).toBeLessThan(0);
  });

  it('draws a train in front of a building behind it and behind one in front of it', () => {
    const train = key(5, 5, ObjectLayer.Vehicle);
    const behind = footprintSlices({ x: 2, y: 2, w: 3, h: 2, z: 0, layer: ObjectLayer.Building });
    const front = footprintSlices({ x: 5, y: 6, w: 2, h: 2, z: 0, layer: ObjectLayer.Building });
    for (const slice of behind) expect(compareDepth(slice.key, train)).toBeLessThan(0);
    for (const slice of front) expect(compareDepth(slice.key, train)).toBeGreaterThan(0);
  });

  it('keys a train by the front-most tile it covers, lifted and above the deck on a bridge', () => {
    const world = flatWorld(20);
    addWater(world, 8, 0, 9, 19);
    applyCommand(world, { type: 'placeRail', from: at(4, 5), to: at(14, 5) });
    const path = Array.from({ length: 11 }, (_, k) => tileIndex(world, 4 + k, 5));
    const ground = trainPose(world, path, 0.5);
    expect(ground.lift).toBe(0);
    expect(ground.axis).toBe('x');
    expect(ground.key).toEqual(key(5, 5, ObjectLayer.Vehicle));
    // Climbing the Approach, it is lifted part of the way and drawn over the ramp.
    const climbing = trainPose(world, path, 2.5);
    expect(climbing.lift).toBeGreaterThan(0);
    expect(climbing.lift).toBeLessThan(DECK_HEIGHT);
    expect(climbing.key.layer).toBe(ObjectLayer.DeckVehicle);
    const onDeck = trainPose(world, path, 4.5);
    expect(onDeck.lift).toBeGreaterThan(0);
    expect(onDeck.key.layer).toBe(ObjectLayer.DeckVehicle);
    expect(compareDepth(onDeck.key, key(9, 5, ObjectLayer.Bridge))).toBeGreaterThan(0);
  });

  it('keys and turns a train in every view of the map', () => {
    const world = flatWorld(20);
    applyCommand(world, { type: 'placeRail', from: at(4, 5), to: at(14, 5) });
    const path = Array.from({ length: 11 }, (_, k) => tileIndex(world, 4 + k, 5));
    for (const r of ROTATIONS) {
      const view = new ViewTransform(r, world.width, world.height);
      const pose = trainPose(world, path, 1.5, 'rail', view);
      // Between tiles 5 and 6: drawn at its centre in the view, keyed by whichever of the two is
      // in front on screen, and running along the view's axis.
      const a = view.cell(5, 5);
      const b = view.cell(6, 5);
      const front = a.x + a.y >= b.x + b.y ? a : b;
      expect(pose.key).toEqual(key(front.x, front.y, ObjectLayer.Vehicle));
      expect(pose.axis).toBe(view.axis('x'));
      expect(pose).toMatchObject(view.point(6, 5.5));
    }
  });
});

/** Homes, jobs and a rail line between two Stations, grown for a few Months. */
function railCity(): Simulation {
  const world = flatWorld(48, 16);
  addLot(world, 1, 3, 3, BuildingKind.Residential);
  addLot(world, 44, 3, 3, BuildingKind.Commercial);
  const sim = new Simulation(world);
  sim.execute({ type: 'placeRoad', from: at(0, 7), to: at(47, 7) });
  sim.execute({ type: 'placeRail', from: at(2, 8), to: at(45, 8) });
  sim.execute({ type: 'placeBuilding', kind: 'station', at: at(3, 8) });
  sim.execute({ type: 'placeBuilding', kind: 'station', at: at(44, 8) });
  return sim;
}

describe('trains (#47)', () => {
  it('run on lines between Stations, as often as the ridership calls for', () => {
    const sim = railCity();
    runMonths(sim, 1);
    const lines = railLines(sim.world);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.path[0]).toBe(tileIndex(sim.world, 3, 8));
    expect(lines[0]!.path.at(-1)).toBe(tileIndex(sim.world, 44, 8));
    expect(lines[0]!.riders).toBe(67); // 45 commuters and 22 shoppers
    expect(planTrains(sim.world)).toHaveLength(1);
  });

  it('follow ridership: none without riders, more with more, never bunched up', () => {
    expect(trainCount(0, 40)).toBe(0);
    expect(trainCount(1, 40)).toBe(1);
    expect(trainCount(RIDERS_PER_TRAIN, 40)).toBe(1);
    expect(trainCount(RIDERS_PER_TRAIN + 1, 40)).toBe(2);
    expect(trainCount(RIDERS_PER_TRAIN * 3, 40)).toBe(3);
    expect(trainCount(RIDERS_PER_TRAIN * 100, 40)).toBe(Math.floor(40 / TILES_PER_TRAIN));
    let previous = 0;
    for (let riders = 0; riders < 2000; riders += 50) {
      const count = trainCount(riders, 200);
      expect(count).toBeGreaterThanOrEqual(previous);
      previous = count;
    }
  });

  it('shuttle between the end Stations, waiting at each', () => {
    for (let t = 0; t < 60; t += 0.37) {
      const s = trainProgress(20, t, 0, 1);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(19);
    }
    expect(trainProgress(20, 0, 0, 1)).toBe(0);
    // Two trains on one line are half a cycle apart.
    expect(trainProgress(20, 0, 1, 2)).toBeCloseTo(19, 9);
  });

  it('have no effect on the simulation', () => {
    const sim = railCity();
    runMonths(sim, 1);
    const before = cloneWorld(sim.world);
    const hash = hashWorld(sim.world);
    const plans = planTrains(sim.world);
    for (const plan of plans)
      for (let t = 0; t < 30; t += 0.5)
        trainPose(
          sim.world,
          plan.line.path,
          trainProgress(plan.line.path.length, t, plan.slot, plan.of),
        );
    expect(worldsEqual(sim.world, before)).toBe(true);
    expect(hashWorld(sim.world)).toBe(hash);
  });

  it('hold the frame budget on a 256 map', () => {
    // A worst case: 32 long lines, each busy enough for the maximum number of trains.
    const world: World = flatWorld(256);
    for (let line = 0; line < 32; line++) {
      const y = 4 + line * 8;
      applyCommand(world, { type: 'placeRoad', from: at(0, y - 1), to: at(255, y - 1) });
      applyCommand(world, { type: 'placeRail', from: at(1, y), to: at(254, y) });
      for (const x of [1, 254]) {
        const i = tileIndex(world, x, y);
        world.building[i] = BuildingKind.Station;
        world.lot[i] = i + 1;
        world.lotSize[i] = 1;
        world.lotDepth[i] = 1;
      }
      for (let x = 2; x < 254; x++) world.ridership[tileIndex(world, x, y)] = 100_000;
    }
    let start = performance.now();
    const plans = planTrains(world);
    const planMs = performance.now() - start;
    expect(plans).toHaveLength(MAX_TRAINS);
    // Re-planning is rare (only when tiles change) and must not drop frames.
    expect(planMs).toBeLessThan(50);
    // Moving every train is a per-frame cost: well under a millisecond on average.
    const frames = 120;
    start = performance.now();
    for (let frame = 0; frame < frames; frame++) {
      for (const plan of plans) {
        const { path } = plan.line;
        trainPose(world, path, trainProgress(path.length, frame / 60, plan.slot, plan.of));
      }
    }
    expect((performance.now() - start) / frames).toBeLessThan(1);
  });
});

describe('planes (#54)', () => {
  it('take off down the runway, climb away, come back in to land and taxi off', () => {
    const poses = Array.from({ length: 260 }, (_, k) => planePose(10, 10, 6, 10, k / 10));
    expect(poses[0]).toMatchObject({ altitude: 0, airborne: false });
    expect(poses.some((p) => p?.airborne)).toBe(true);
    expect(poses.some((p) => p === null)).toBe(true);
    // It leaves the ground only after rolling some way down the runway.
    const firstAirborne = poses.find((p) => p?.airborne)!;
    expect(firstAirborne.y).toBeGreaterThan(10 + 6);
    // It always starts the cycle on the runway, inside the airport.
    expect(poses[0]!.x).toBeGreaterThan(10);
    expect(poses[0]!.x).toBeLessThan(16);
  });
});
