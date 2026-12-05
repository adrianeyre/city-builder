/**
 * The UK fleet: five British trains and 152 road vehicles, the traffic that drives them round the
 * roads in the left-hand lane, and the headings that keep every vehicle facing the way it goes.
 */
import { describe, expect, it } from 'vitest';
import {
  allFleetFrames,
  fleetFrame,
  HEADINGS,
  headingOf,
  leftOf,
  reverse,
  ROAD_VEHICLES,
  ROUTE_BUSES,
  TRAFFIC_ORDER,
  UK_TRAINS,
} from '../../src/render/fleet';
import { ViewTransform } from '../../src/render/orientation';
import {
  LANE_OFFSET,
  laneOffset,
  MAX_MOTORWAY_TRAFFIC,
  MAX_TRAFFIC,
  motorwayTrafficCount,
  MOTORWAY_TILES_PER_VEHICLE,
  planMotorwayTraffic,
  planTraffic,
  shuttle,
  shuttleHeading,
  TRAIN_MODELS,
  trafficCount,
  TRAFFIC_SPEED,
  trainPose,
} from '../../src/render/vehicles';
import { applyCommand } from '../../src/sim/commands';
import { tileIndex, type World } from '../../src/sim/world';
import { sprites } from '../helpers/sprites';
import { addWater, flatWorld } from '../sim/helpers';

/** A town grid: roads every 4 tiles both ways, all carrying some traffic. */
function grid(size = 40, traffic = 30): World {
  const world = flatWorld(size);
  for (let k = 2; k < size; k += 4) {
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: k }, to: { x: size - 1, y: k } });
    applyCommand(world, { type: 'placeRoad', from: { x: k, y: 0 }, to: { x: k, y: size - 1 } });
  }
  for (let i = 0; i < world.road.length; i++) if (world.road[i] === 1) world.traffic[i] = traffic;
  return world;
}

describe('the UK fleet', () => {
  it('has five British trains, among them a steam and an electric train', () => {
    expect(UK_TRAINS).toHaveLength(5);
    expect(UK_TRAINS).toContain('train-steam');
    expect(UK_TRAINS).toContain('train-electric');
    expect(new Set(UK_TRAINS).size).toBe(5);
    // Trains are given models in this order, so the first five on the map are the five UK trains.
    expect(TRAIN_MODELS.slice(0, 5)).toEqual([...UK_TRAINS]);
  });

  it('has 260 distinct road vehicles: cars, vans, motorhomes, buses, motorbikes, cyclists, tractors and fire engines', () => {
    expect(ROAD_VEHICLES).toHaveLength(260);
    expect(new Set(ROAD_VEHICLES.map((v) => v.id)).size).toBe(260);
    // The emergency services: nine police cars, nine ambulances and six fire engines among them.
    const ids = ROAD_VEHICLES.map((v) => v.id);
    expect(ids.filter((id) => id.startsWith('car-police'))).toHaveLength(9);
    expect(ids.filter((id) => id.includes('ambulance'))).toHaveLength(9);
    expect(ids.filter((id) => id.startsWith('truck-fire-'))).toHaveLength(6);
    // Fire engines drive like buses.
    for (const v of ROAD_VEHICLES) if (v.id.startsWith('truck-')) expect(v.kind).toBe('bus');
    const kinds = new Map<string, number>();
    for (const v of ROAD_VEHICLES) kinds.set(v.kind, (kinds.get(v.kind) ?? 0) + 1);
    expect(Object.fromEntries(kinds)).toEqual({
      car: 126,
      van: 57,
      bus: 24,
      motorbike: 40,
      cycle: 10,
      tractor: 3,
    });
    // Three tractors, slower than anything but a bicycle.
    expect(ids.filter((id) => id.startsWith('tractor-'))).toEqual([
      'tractor-red',
      'tractor-blue',
      'tractor-vintage-grey',
    ]);
    for (const [kind, speed] of Object.entries(TRAFFIC_SPEED))
      if (kind !== 'cycle' && kind !== 'tractor') expect(TRAFFIC_SPEED.tractor).toBeLessThan(speed);
    // Cyclists ride slower than any engine.
    for (const v of ROAD_VEHICLES) if (v.id.startsWith('cycle-')) expect(v.kind).toBe('cycle');
    for (const [kind, speed] of Object.entries(TRAFFIC_SPEED))
      if (kind !== 'cycle') expect(TRAFFIC_SPEED.cycle).toBeLessThan(speed);
    for (const id of ROUTE_BUSES) expect(ROAD_VEHICLES.some((v) => v.id === id)).toBe(true);
  });

  it('takes traffic models in a shuffle of all 260', () => {
    expect(TRAFFIC_ORDER).toHaveLength(260);
    expect(new Set(TRAFFIC_ORDER.map((v) => v.id))).toEqual(
      new Set(ROAD_VEHICLES.map((v) => v.id)),
    );
    // Mixed, not grouped by kind: the first ten already hold three kinds or more.
    expect(new Set(TRAFFIC_ORDER.slice(0, 10).map((v) => v.kind)).size).toBeGreaterThanOrEqual(3);
  });

  it('has a sprite for every model facing all four ways', () => {
    const names = new Set(sprites());
    expect(allFleetFrames()).toHaveLength((5 + 260) * 4);
    for (const frame of allFleetFrames()) expect(names.has(frame), frame).toBe(true);
    expect(fleetFrame('train-steam', 'yn')).toBe('vehicles/train-steam_l1_1x1_yn');
  });
});

describe('headings', () => {
  it('follow the larger step and reverse', () => {
    expect(headingOf(1, 0)).toBe('xp');
    expect(headingOf(-1, 0)).toBe('xn');
    expect(headingOf(0, 1)).toBe('yp');
    expect(headingOf(0.2, -1)).toBe('yn');
    for (const h of HEADINGS) expect(reverse(reverse(h))).toBe(h);
  });

  it('put the left-hand lane a quarter turn anticlockwise of the way ahead', () => {
    expect(leftOf('xp')).toEqual({ x: 0, y: -1 });
    expect(leftOf('yp')).toEqual({ x: 1, y: 0 });
    for (const h of HEADINGS) {
      const l = leftOf(h);
      const r = leftOf(reverse(h));
      expect(l.x + r.x === 0 && l.y + r.y === 0).toBe(true);
    }
  });
});

describe('shuttling vehicles', () => {
  it('turn round at each end, facing the way they go', () => {
    // A 5-tile path at 1 tile/s with a 1 s wait: wait, run 4 s, wait, run back.
    const at = (t: number) => shuttle(5, t, 0, 1, 1, 1);
    expect(at(0.25)).toEqual({ progress: 0, dir: 1, turn: 0.25 });
    expect(at(3)).toEqual({ progress: 2, dir: 1, turn: 1 });
    expect(at(5.75)).toEqual({ progress: 4, dir: -1, turn: 0.75 });
    expect(at(8)).toEqual({ progress: 2, dir: -1, turn: 1 });
    expect(shuttleHeading('xp', at(3))).toBe('xp');
    expect(shuttleHeading('xp', at(8))).toBe('xn');
    // Just arrived at the far end: still facing the way it came, until halfway round.
    expect(shuttleHeading('xp', at(5.25))).toBe('xp');
    expect(shuttleHeading('xp', at(5.75))).toBe('xn');
  });

  it('give trains the heading of the track ahead, in every view', () => {
    const world = flatWorld(10);
    const path = [2, 3, 4, 5].map((x) => tileIndex(world, x, 5));
    expect(trainPose(world, path, 1.5).heading).toBe('xp');
    expect(trainPose(world, path, 3).heading).toBe('xp');
    const turned = new ViewTransform(1, 10, 10);
    // One quarter turn moves +x on the map to +y on screen.
    expect(trainPose(world, path, 1.5, 'rail', turned).heading).toBe('yp');
  });

  it('are lifted onto a road Bridge deck', () => {
    const world = flatWorld(20);
    addWater(world, 8, 0, 10, 19);
    applyCommand(world, { type: 'placeRoad', from: { x: 4, y: 5 }, to: { x: 14, y: 5 } });
    const path = [4, 5, 6, 7, 8, 9, 10, 11].map((x) => tileIndex(world, x, 5));
    expect(trainPose(world, path, 5, 'road').lift).toBeGreaterThan(0);
    expect(trainPose(world, path, 0, 'road').lift).toBe(0);
    // Part way up the Approach (tiles 6 and 7) before the deck.
    const climbing = trainPose(world, path, 2.5, 'road').lift;
    expect(climbing).toBeGreaterThan(0);
    expect(climbing).toBeLessThan(trainPose(world, path, 5, 'road').lift);
  });
});

describe('motorway traffic', () => {
  /** A two-tile-wide motorway along rows 10 and 11, with no sim traffic on it at all. */
  function motorway(size = 40): World {
    const world = flatWorld(size);
    for (let x = 0; x < size; x++)
      for (const y of [10, 11]) world.motorway[tileIndex(world, x, y)] = 1;
    return world;
  }

  it('is always busy, one vehicle per two motorway tiles, and capped', () => {
    expect(motorwayTrafficCount(0)).toBe(0);
    expect(motorwayTrafficCount(80)).toBe(80 / MOTORWAY_TILES_PER_VEHICLE);
    expect(motorwayTrafficCount(100_000)).toBe(MAX_MOTORWAY_TRAFFIC);
    expect(planMotorwayTraffic(motorway())).toHaveLength(40);
  });

  it('keeps to its carriageway, straight along the motorway, without tractors or bicycles', () => {
    const world = motorway();
    const plans = planMotorwayTraffic(world);
    for (const { path, model, network } of plans) {
      expect(network).toBe('motorway');
      expect(['tractor', 'cycle']).not.toContain(model.kind);
      expect(path.length).toBeGreaterThanOrEqual(3);
      const rows = new Set(path.map((i) => Math.floor(i / 40)));
      expect(rows.size).toBe(1);
      for (const i of path) expect(world.motorway[i]).toBe(1);
    }
    expect(planMotorwayTraffic(world)).toEqual(plans);
  });

  it('draws on the motorway', () => {
    const world = motorway();
    const [plan] = planMotorwayTraffic(world);
    const pose = trainPose(world, plan!.path, 1.5, 'motorway');
    expect(pose.lift).toBe(0);
    expect(pose.axis).toBe('x');
  });
});

describe('road traffic', () => {
  it('grows with traffic, one vehicle per few road tiles at most, and is capped', () => {
    expect(trafficCount(100, 0)).toBe(0);
    expect(trafficCount(1, 500)).toBe(0);
    expect(trafficCount(100, 40)).toBe(1);
    expect(trafficCount(100, 100_000)).toBe(25);
    expect(trafficCount(100_000, 10_000_000)).toBe(MAX_TRAFFIC);
  });

  it('runs a different model in every vehicle round a busy town, every kind among them', () => {
    const world = grid(48, 40);
    const plans = planTraffic(world);
    // As many as the map draws at once, fewer than the 260 models, so no two are the same.
    expect(plans.length).toBe(MAX_TRAFFIC);
    expect(new Set(plans.map((p) => p.model.id)).size).toBe(plans.length);
    expect(new Set(plans.map((p) => p.model.kind))).toEqual(
      new Set(['car', 'van', 'bus', 'motorbike', 'cycle', 'tractor']),
    );
  });

  it('drives along connected road without doubling back', () => {
    const world = grid();
    for (const { path } of planTraffic(world)) {
      expect(path.length).toBeGreaterThanOrEqual(3);
      expect(new Set(path).size).toBe(path.length);
      for (let k = 0; k < path.length; k++) {
        expect(world.road[path[k]!]).toBe(1);
        if (k === 0) continue;
        const a = path[k - 1]!;
        const b = path[k]!;
        const step =
          Math.abs((a % 40) - (b % 40)) + Math.abs(Math.floor(a / 40) - Math.floor(b / 40));
        expect(step).toBe(1);
      }
    }
  });

  it('stays home on empty roads, and keeps its routes while the roads stay the same', () => {
    expect(planTraffic(grid(40, 0))).toHaveLength(0);
    const world = grid();
    expect(planTraffic(world)).toEqual(planTraffic(world));
  });

  it('keeps to the left-hand lane, either way and in every view', () => {
    const world = flatWorld(10);
    const path = [2, 3, 4, 5, 6].map((x) => tileIndex(world, x, 5));
    const view = new ViewTransform(0, 10, 10);
    const going = { progress: 2, dir: 1, turn: 1 } as const;
    const coming = { progress: 2, dir: -1, turn: 1 } as const;
    expect(laneOffset(path, going, 10, view)).toEqual({ x: 0, y: -LANE_OFFSET });
    expect(laneOffset(path, coming, 10, view)).toEqual({ x: 0, y: LANE_OFFSET });
    // Halfway through turning round it crosses the centre line.
    const turning = laneOffset(path, { progress: 4, dir: -1, turn: 0.5 }, 10, view);
    expect(Math.hypot(turning.x, turning.y)).toBeCloseTo(0);
    for (const r of [1, 2, 3] as const) {
      const turned = new ViewTransform(r, 10, 10);
      const pose = trainPose(world, path, 2, 'road', turned);
      const lane = laneOffset(path, going, 10, turned);
      const left = leftOf(pose.heading);
      expect(lane.x).toBeCloseTo(left.x * LANE_OFFSET);
      expect(lane.y).toBeCloseTo(left.y * LANE_OFFSET);
    }
  });

  it('eases round a corner instead of jumping lanes', () => {
    const world = flatWorld(10);
    const path = [
      tileIndex(world, 2, 5),
      tileIndex(world, 3, 5),
      tileIndex(world, 3, 6),
      tileIndex(world, 3, 7),
    ];
    const view = new ViewTransform(0, 10, 10);
    let last = laneOffset(path, { progress: 0, dir: 1, turn: 1 }, 10, view);
    for (let p = 0.05; p <= 3; p += 0.05) {
      const now = laneOffset(path, { progress: p, dir: 1, turn: 1 }, 10, view);
      expect(Math.hypot(now.x - last.x, now.y - last.y)).toBeLessThan(0.02);
      last = now;
    }
  });
});
