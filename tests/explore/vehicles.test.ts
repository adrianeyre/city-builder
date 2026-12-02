/**
 * Explorer gait (#109), driving and parked vehicles (#111), ambient traffic (#112) and trains
 * (#113) on small hand-built maps.
 */
import { Euler, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  createVehicle,
  stepVehicle,
  VEHICLE_SPECS,
  type DriveInput,
  type VehicleState,
} from '../../src/explore/driving';
import { advancePhase, footForward, poseAt, stanceShare } from '../../src/explore/gait';
import {
  KERB_OFFSET,
  kerbsideTilt,
  PAVEMENT_RISE,
  Parking,
  parkedNear,
  parkedOnTile,
} from '../../src/explore/parking';
import { makePiece, pointOn, turnOf } from '../../src/explore/paths';
import { railLink, Train, trainsAtStations } from '../../src/explore/rail';
import { motorwayAllows, roadLink, Traffic } from '../../src/explore/traffic';
import {
  MOTORWAY_SPEED,
  OFFROAD_SPEED,
  ROAD_SPEED,
  RUN_SPEED,
  ROCK_DEPTH,
  STEP_METRES,
  WALK_SPEED,
} from '../../src/explore/units';
import { FixedStep } from '../../src/explore/walker';
import { bridgeCode } from '../../src/sim/networks';
import { BuildingKind, tileIndex } from '../../src/sim/world';
import { addLot, addWater } from '../sim/helpers';
import { boxFootprint, cityOf, col, flat, M, paint, row, type TestCity } from './helpers';

const CAR = VEHICLE_SPECS.car;

function drive(
  t: TestCity,
  v: VehicleState,
  input: DriveInput,
  seconds: number,
  fps = 60,
): VehicleState {
  const clock = new FixedStep();
  for (let f = 0; f < Math.round(seconds * fps); f++)
    clock.advance(1 / fps, (dt) => stepVehicle(v, input, t.move, CAR, dt));
  return v;
}

const GO: DriveInput = { throttle: 1, brake: 0, steer: 0, handbrake: false };

describe('gait', () => {
  it('a planted foot does not slide: it moves back exactly as far as the body moves on', () => {
    const leg = 0.86;
    for (const speed of [WALK_SPEED, 3, RUN_SPEED]) {
      let phase = 0.02;
      const stance = stanceShare(speed);
      const step = 0.005;
      let body = 0;
      const start = footForward(poseAt(phase, speed, leg).hipL, leg);
      while (phase + step / 10 < stance - 0.02) {
        const next = advancePhase(phase, step, speed, leg);
        body += step;
        phase = next;
      }
      const end = footForward(poseAt(phase, speed, leg).hipL, leg);
      // Body moved `body` forward; the foot (relative to the hip) moved back the same amount.
      expect(start - end).toBeCloseTo(body, 2);
    }
  });

  it('stands still when not moving', () => {
    expect(poseAt(0.3, 0, 0.9).hipL).toBe(0);
  });
});

describe('driving', () => {
  it('reaches about 50 km/h on roads, 110 on motorways and less off-road', () => {
    const world = flat(40, 6);
    paint(world, 'road', row(0, 39, 1));
    paint(world, 'motorway', [...row(0, 39, 3), ...row(0, 39, 4)]);
    const t = cityOf(world);
    const road = drive(t, createVehicle(1 * M, 1.5 * M, Math.PI / 2, t.move), GO, 12);
    expect(road.speed).toBeCloseTo(ROAD_SPEED, 1);
    const mway = drive(t, createVehicle(1 * M, 3.5 * M, Math.PI / 2, t.move), GO, 20);
    expect(mway.speed).toBeCloseTo(MOTORWAY_SPEED, 1);
    const grass = drive(t, createVehicle(1 * M, 5.5 * M, Math.PI / 2, t.move), GO, 12);
    expect(grass.speed).toBeCloseTo(OFFROAD_SPEED, 1);
  });

  it('handles the same at any frame rate', () => {
    const world = flat(30);
    const t = cityOf(world);
    const turn: DriveInput = { throttle: 1, brake: 0, steer: 0.5, handbrake: false };
    const ends = [30, 60, 144].map((fps) =>
      drive(t, createVehicle(15 * M, 15 * M, 0, t.move), turn, 6, fps),
    );
    // Within one fixed step (1/120 s) of driving of each other.
    for (const e of ends) {
      expect(Math.hypot(e.x - ends[0]!.x, e.z - ends[0]!.z)).toBeLessThan(0.15);
      expect(e.yaw).toBeCloseTo(ends[0]!.yaw, 1);
    }
  });

  it('steering right turns right', () => {
    const t = cityOf(flat(20));
    const v = drive(t, createVehicle(10 * M, 10 * M, 0, t.move), { ...GO, steer: 1 }, 2);
    // Facing +z, right is -x.
    expect(v.x).toBeLessThan(10 * M);
  });

  it('drives out from where it was parked wedged against a post, but not into it', () => {
    const t = cityOf(flat(12));
    // A post just behind the car's tail: parked like that, it overlaps the post.
    const x = 6 * M;
    const z = 6 * M;
    t.obstacles.addPost({ x, z: z - CAR.length / 2 + 0.1, r: 0.3, ground: 0, height: 1.5 });
    const v = createVehicle(x, z, 0, t.move);
    drive(t, v, GO, 2);
    expect(v.z - z).toBeGreaterThan(2);
    // Backing into the post again stops it short.
    const back = drive(t, v, { throttle: 0, brake: 1, steer: 0, handbrake: false }, 8);
    expect(back.z).toBeGreaterThan(z - 0.05);
  });

  it('stops dead when it hits a wall head on', () => {
    const world = flat(12);
    const t = cityOf(world);
    t.obstacles.addFootprint({
      footprint: boxFootprint(M, 6 * M, 8),
      x: 8 * M,
      z: 3 * M,
      ground: 0,
      yaw: 0,
    });
    const v = drive(t, createVehicle(3 * M, 6 * M, Math.PI / 2, t.move), GO, 10);
    expect(v.speed).toBe(0);
    expect(v.x + CAR.length / 2).toBeLessThanOrEqual(8 * M + 0.3);
    expect(v.x + CAR.length / 2).toBeGreaterThan(8 * M - 1);
  });

  it('slides along a wall it meets at an angle', () => {
    const world = flat(14);
    const t = cityOf(world);
    t.obstacles.addFootprint({
      footprint: boxFootprint(M, 12 * M, 8),
      x: 8 * M,
      z: 1 * M,
      ground: 0,
      yaw: 0,
    });
    const v = createVehicle(5 * M, 3 * M, Math.PI / 2 - 0.35, t.move);
    drive(t, v, GO, 8);
    expect(v.x + CAR.length / 2).toBeLessThanOrEqual(8 * M + 0.3);
    // It kept moving along the wall (towards +z).
    expect(v.z).toBeGreaterThan(3 * M + 12);
  });

  it('stops at the shore and at a Rock face; climbs ramps', () => {
    const world = flat(16);
    addWater(world, 10, 0, 15, 15);
    for (let y = 0; y < 16; y++) world.elevation[tileIndex(world, 4, y)] = 2;
    paint(world, 'road', row(5, 9, 8));
    const t = cityOf(world);
    const shore = drive(t, createVehicle(7 * M, 8.5 * M, Math.PI / 2, t.move), GO, 10);
    expect(shore.x).toBeLessThan(10 * M);
    expect(shore.speed).toBe(0);
    const rock = drive(t, createVehicle(7 * M, 3 * M, -Math.PI / 2, t.move), GO, 10);
    expect(rock.x).toBeGreaterThan(5 * M - 0.1);

    const hill = flat(10);
    paint(hill, 'road', row(0, 9, 5));
    for (let x = 5; x < 10; x++)
      for (let y = 0; y < 10; y++) hill.elevation[tileIndex(hill, x, y)] = 1;
    const h = cityOf(hill);
    const up = drive(h, createVehicle(1 * M, 5.5 * M, Math.PI / 2, h.move), GO, 8);
    expect(up.x).toBeGreaterThan(6 * M);
    expect(up.y).toBeCloseTo(STEP_METRES);
  });

  it('drives up a Cutting from a corner at the foot of a hill, and keeps out of the rock', () => {
    const world = flat(10);
    paint(world, 'road', [...col(4, 5, 9), ...row(4, 9, 5)]);
    for (let x = 5; x < 10; x++)
      for (let y = 0; y < 10; y++) world.elevation[tileIndex(world, x, y)] = 1;
    const t = cityOf(world);
    const up = drive(t, createVehicle(4.5 * M, 5.5 * M, Math.PI / 2, t.move), GO, 6);
    expect(up.x).toBeGreaterThan(6.5 * M);
    expect(up.y).toBeCloseTo(STEP_METRES);
    // Off the road, the front stops short of the Rock face standing out from the hill.
    const rock = drive(t, createVehicle(2 * M, 2.5 * M, Math.PI / 2, t.move), GO, 10);
    expect(rock.x + CAR.length / 2).toBeLessThanOrEqual(5 * M - ROCK_DEPTH + 1e-6);
    expect(rock.x).toBeGreaterThan(4 * M);
  });

  it('drives over a Bridge deck', () => {
    const world = flat(12);
    addWater(world, 4, 0, 7, 11);
    paint(world, 'road', row(0, 11, 6));
    for (let x = 4; x <= 7; x++) world.bridge[tileIndex(world, x, 6)] = bridgeCode('beam');
    const t = cityOf(world);
    const v = drive(t, createVehicle(0.6 * M, 6.5 * M, Math.PI / 2, t.move), GO, 12);
    expect(v.x).toBeGreaterThan(9 * M);
  });
});

describe('parked vehicles', () => {
  function street(traffic: number) {
    const world = flat(20, 6, 99);
    paint(world, 'road', row(0, 19, 2));
    for (let x = 0; x < 20; x++) world.traffic[tileIndex(world, x, 2)] = traffic;
    return cityOf(world);
  }

  it('the same city always parks the same vehicles in the same places', () => {
    const a = parkedNear(street(50).city, 99, 10 * M, 2.5 * M, 1e4);
    const b = parkedNear(street(50).city, 99, 10 * M, 2.5 * M, 1e4);
    expect(a.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });

  it('heavier traffic parks more vehicles', () => {
    const quiet = parkedNear(street(0).city, 99, 10 * M, 2.5 * M, 1e4).length;
    const busy = parkedNear(street(150).city, 99, 10 * M, 2.5 * M, 1e4).length;
    expect(busy).toBeGreaterThan(quiet);
  });

  it('parks only on straight plain roads, at the kerb, facing the traffic on its side', () => {
    const t = street(200);
    for (const v of parkedNear(t.city, 99, 10 * M, 2.5 * M, 1e4)) {
      const across = v.z - 2.5 * M;
      expect(Math.abs(across)).toBeCloseTo(KERB_OFFSET);
      // Keep left: the north side heads +x (yaw pi/2), the south side -x.
      expect(v.yaw).toBeCloseTo(across < 0 ? Math.PI / 2 : -Math.PI / 2);
    }
    // The end tiles (dead ends) are not straights.
    expect(parkedOnTile(t.city, 99, tileIndex(t.city.tiles as never, 0, 2))).toEqual([]);
  });

  it('stands half up on the pavement: kerbside wheels on the flags, road-side wheels on the road', () => {
    // Both ways a road runs, both sides of it.
    const across = flat(6, 20, 99);
    paint(across, 'road', col(2, 0, 19));
    for (let y = 0; y < 20; y++) across.traffic[tileIndex(across, 2, y)] = 200;
    const cases = [
      { t: street(200), centre: (v: { x: number; z: number }) => ({ x: v.x, z: 2.5 * M }) },
      { t: cityOf(across), centre: (v: { x: number; z: number }) => ({ x: 2.5 * M, z: v.z }) },
    ];
    // A hatchback: 2.19 m wide over its mirrors, a 1.43 m track.
    const width = 2.19;
    const half = 1.425 / 2;
    const tilt = kerbsideTilt(width);
    let seen = 0;
    for (const { t, centre } of cases)
      for (const v of parkedNear(t.city, 99, 10 * M, 10 * M, 1e4)) {
        seen += 1;
        // As `ParkedVehicles` turns it: yaw, then roll; the vehicle faces +z, its left is +x.
        const turn = new Matrix4().makeRotationFromEuler(new Euler(0, v.yaw, tilt.roll, 'YXZ'));
        const wheel = (side: number) => {
          const p = new Vector3(side * half, 0, 0).applyMatrix4(turn);
          const c = centre(v);
          return { y: tilt.lift + p.y, out: Math.hypot(v.x + p.x - c.x, v.z + p.z - c.z) };
        };
        const kerbside = wheel(1);
        const roadside = wheel(-1);
        // The kerbside wheels are the ones out on the pavement (past its kerb at 3.27 m)...
        expect(kerbside.out).toBeGreaterThan(3.3);
        expect(roadside.out).toBeLessThan(3.1);
        // ...standing at its height, the others on the road.
        expect(kerbside.y).toBeCloseTo(PAVEMENT_RISE, 2);
        expect(roadside.y).toBeCloseTo(0, 2);
      }
    expect(seen).toBeGreaterThan(4);
  });

  it('adds and removes vehicles as the Explorer moves', () => {
    const world = flat(60, 4, 5);
    paint(world, 'road', row(0, 59, 1));
    for (let x = 0; x < 60; x++) world.traffic[tileIndex(world, x, 1)] = 120;
    const t = cityOf(world);
    const parking = new Parking(t.city, 5, 60);
    const first = parking.update(5 * M, M);
    expect(first.removed).toEqual([]);
    expect(first.added.every((v) => Math.hypot(v.x - 5 * M, v.z - M) <= 60)).toBe(true);
    const moved = parking.update(40 * M, M);
    expect(moved.removed.length).toBe(first.added.length);
    expect(moved.added.length).toBeGreaterThan(0);
    // A vehicle driven away does not reappear.
    const taken = moved.added[0]!;
    expect(parking.take(taken.id)).toEqual(taken);
    parking.update(5 * M, M);
    expect(parking.update(40 * M, M).added.some((v) => v.id === taken.id)).toBe(false);
  });
});

describe('paths', () => {
  it('straight pieces keep to the left; corners curve round', () => {
    // Across tile 0 of a 4-wide map from the north side to the south: heading +z, left is +x.
    const p = makePiece(4, 0, 0, 2, 1.56);
    expect(p.length).toBeCloseTo(M);
    expect(pointOn(p, 0).x).toBeCloseTo(M / 2 + 1.56);
    expect(turnOf(0, 1)).toBe(-1); // heading +z, out to the east: a left turn
    expect(turnOf(0, 3)).toBe(1);
    const corner = makePiece(4, 0, 0, 1, 1.56);
    const end = pointOn(corner, corner.length);
    expect(end.x).toBeCloseTo(M);
    expect(end.z).toBeCloseTo(M / 2 - 1.56);
    expect(corner.length).toBeLessThan(M);
  });
});

describe('ambient traffic', () => {
  function town() {
    const world = flat(30, 30, 3);
    paint(world, 'road', [...row(0, 29, 10), ...col(15, 0, 29), ...row(0, 29, 20)]);
    for (let i = 0; i < world.road.length; i++) if (world.road[i]) world.traffic[i] = 80;
    return cityOf(world);
  }

  it('links roads to roads, motorways to motorways, and Junctions to both', () => {
    const world = flat(6);
    paint(world, 'road', row(0, 2, 2));
    paint(world, 'motorway', [...row(3, 5, 2), ...row(3, 5, 3)]);
    world.junction[tileIndex(world, 2, 2)] = 1;
    const t = cityOf(world);
    expect(roadLink(t.city, tileIndex(world, 1, 2), 0, 1)).toBe(0);
    expect(roadLink(t.city, tileIndex(world, 2, 2), 0, 1)).toBe(0);
    world.junction[tileIndex(world, 2, 2)] = 0;
    expect(roadLink(cityOf(world).city, tileIndex(world, 2, 2), 0, 1)).toBeNull();
    // Keep left: the north carriageway goes east, the south one west.
    expect(motorwayAllows(t.city, tileIndex(world, 4, 2), 1)).toBe(true);
    expect(motorwayAllows(t.city, tileIndex(world, 4, 2), 3)).toBe(false);
    expect(motorwayAllows(t.city, tileIndex(world, 4, 3), 3)).toBe(true);
  });

  it('stays on the roads, within its budget, and never drives through the Explorer', () => {
    const t = town();
    const traffic = new Traffic(t.city, 11);
    const explorer = { x: 15.5 * M, z: 10 * M + 1.56, r: 0.5 };
    for (let k = 0; k < 60 * 40; k++) {
      traffic.update(1 / 60, explorer.x, explorer.z, [explorer]);
      expect(traffic.vehicles.length).toBeLessThanOrEqual(24);
      for (const v of traffic.vehicles) {
        const i = Math.floor(v.z / M) * 30 + Math.floor(v.x / M);
        expect(t.city.tiles.road[i]).toBe(1);
        expect(Math.hypot(v.x - explorer.x, v.z - explorer.z)).toBeGreaterThan(
          explorer.r + v.width / 2,
        );
      }
    }
    expect(traffic.vehicles.length).toBeGreaterThan(3);
  });

  it('more traffic in the sim calls for more vehicles', () => {
    const quiet = flat(30, 30, 3);
    paint(quiet, 'road', row(0, 29, 10));
    const busy = flat(30, 30, 3);
    paint(busy, 'road', row(0, 29, 10));
    for (let x = 0; x < 30; x++) busy.traffic[tileIndex(busy, x, 10)] = 200;
    const a = new Traffic(cityOf(quiet).city, 1).target(15 * M, 10 * M);
    const b = new Traffic(cityOf(busy).city, 1).target(15 * M, 10 * M);
    expect(b).toBeGreaterThan(a);
  });
});

describe('trains', () => {
  const CARS = [
    { node: 'car_0', length: 20, bogies: [7, -7] as [number, number] },
    { node: 'car_1', length: 20, bogies: [7, -7] as [number, number] },
  ];

  function line() {
    // A long line along y = 5 with a Station at x = 12, a branch south at x = 20, and a curve.
    const world = flat(32, 16, 4);
    paint(world, 'rail', [...row(2, 28, 5), ...col(20, 6, 12)]);
    addLot(world, 12, 5, 1, BuildingKind.Station);
    return cityOf(world);
  }

  it('waits at every Station', () => {
    const t = line();
    const trains = trainsAtStations(t.city, 4, ['train-sprinter'], () => CARS);
    expect(trains).toHaveLength(1);
    const head = trains[0]!.carPoses()[0]!;
    expect(Math.floor(head.x / M)).toBeGreaterThanOrEqual(11);
    expect(Math.floor(head.z / M)).toBe(5);
  });

  it('follows straight track, takes the straight route at points unless a branch is picked', () => {
    const t = line();
    const [train] = trainsAtStations(t.city, 4, ['x'], () => CARS);
    const straight = train!;
    for (let k = 0; k < 60 * 30; k++) straight.step({ drive: 1, branch: 0 }, 1 / 60);
    // Straight on past the points to the end of the line, stopped at its end.
    const h = straight.head;
    expect(h.piece.tile % 32).toBeGreaterThan(20);
    for (const p of straight.carPoses()) expect(Math.floor(p.z / M)).toBe(5);
  });

  it('takes the picked branch', () => {
    const t = line();
    const train = trainsAtStations(t.city, 4, ['x'], () => CARS)[0]!;
    // Which way does the branch turn? Heading east (if the train faces east), south is right.
    const facingEast = train.head.piece.to === 1;
    const branch = facingEast ? 1 : -1;
    if (!facingEast) for (let k = 0; k < 60 * 60; k++) train.step({ drive: -1, branch: 0 }, 1 / 60);
    for (let k = 0; k < 60 * 40; k++) train.step({ drive: facingEast ? 1 : -1, branch }, 1 / 60);
    const front = train.carPoses()[0]!;
    if (facingEast) expect(Math.floor(front.z / M)).toBeGreaterThan(5);
  });

  it('stops at the end of the track and never leaves the rails', () => {
    const t = line();
    const train = trainsAtStations(t.city, 4, ['x'], () => CARS)[0]!;
    for (let k = 0; k < 60 * 90; k++) train.step({ drive: 1, branch: 0 }, 1 / 60);
    expect(train.speed).toBeCloseTo(0, 1);
    for (const p of train.carPoses()) {
      const i = Math.floor(p.z / M) * 32 + Math.floor(p.x / M);
      expect(t.city.tiles.rail[i]).toBe(1);
    }
    for (let k = 0; k < 60 * 90; k++) train.step({ drive: -1, branch: 0 }, 1 / 60);
    for (const p of train.carPoses()) {
      const i = Math.floor(p.z / M) * 32 + Math.floor(p.x / M);
      expect(t.city.tiles.rail[i]).toBe(1);
    }
  });

  it('coasting up to a Station stops there', () => {
    const t = line();
    const station = tileIndex(t.city.tiles as never, 12, 5);
    const train = new Train(
      t.city,
      1,
      'x',
      CARS,
      station,
      { piece: makePiece(32, tileIndex(t.city.tiles as never, 6, 5), 3, 1, 0), level: 0 },
      2,
    );
    train.speed = 15;
    for (let k = 0; k < 60 * 30; k++) train.step({ drive: 0, branch: 0 }, 1 / 60);
    expect(train.speed).toBe(0);
    expect(train.head.piece.tile).toBe(station);
  });

  it('follows a curve, every car staying on the track', () => {
    // An L-shaped line: east along y = 3, then south down x = 12.
    const world = flat(20, 20, 4);
    paint(world, 'rail', [...row(1, 12, 3), ...col(12, 4, 18)]);
    const t = cityOf(world);
    const train = new Train(
      t.city,
      1,
      'x',
      CARS,
      0,
      {
        piece: makePiece(20, tileIndex(world, 6, 3), 3, 1, 0),
        level: 0,
      },
      6,
    );
    let turned = false;
    for (let k = 0; k < 60 * 45; k++) {
      train.step({ drive: 1, branch: 0 }, 1 / 60);
      for (const p of train.carPoses()) {
        const i = Math.floor(p.z / M) * 20 + Math.floor(p.x / M);
        expect(t.city.tiles.rail[i]).toBe(1);
      }
      if (Math.abs(train.carPoses()[0]!.yaw) < 0.1) turned = true; // heading +z (south)
    }
    expect(turned).toBe(true);
    expect(train.head.piece.tile).toBe(tileIndex(world, 12, 18));
  });

  it('climbs a rail ramp', () => {
    const world = flat(20, 6, 4);
    paint(world, 'rail', row(1, 18, 3));
    for (let x = 10; x < 20; x++)
      for (let y = 0; y < 6; y++) world.elevation[tileIndex(world, x, y)] = 1;
    const t = cityOf(world);
    expect(t.city.ramp(tileIndex(world, 9, 3))?.network).toBe('rail');
    const train = new Train(
      t.city,
      1,
      'x',
      CARS.slice(0, 1),
      0,
      {
        piece: makePiece(20, tileIndex(world, 4, 3), 3, 1, 0),
        level: 0,
      },
      6,
    );
    const heights: number[] = [];
    for (let k = 0; k < 60 * 15; k++) {
      train.step({ drive: 1, branch: 0 }, 1 / 60);
      heights.push(train.carPoses()[0]!.y);
    }
    expect(Math.min(...heights)).toBeCloseTo(0, 1);
    expect(Math.max(...heights)).toBeCloseTo(STEP_METRES, 1);
    // It went up smoothly: no jump of more than a few centimetres a step.
    for (let k = 1; k < heights.length; k++)
      expect(Math.abs(heights[k]! - heights[k - 1]!)).toBeLessThan(0.2);
  });

  it('runs over a rail Bridge and up a ramp, following their heights', () => {
    const world = flat(20, 6, 4);
    addWater(world, 8, 0, 11, 5);
    paint(world, 'rail', row(1, 18, 3));
    for (let x = 8; x <= 11; x++)
      world.bridge[tileIndex(world, x, 3)] = bridgeCode('brickArchViaduct');
    const t = cityOf(world);
    const train = new Train(
      t.city,
      1,
      'x',
      CARS.slice(0, 1),
      0,
      {
        piece: makePiece(20, tileIndex(world, 4, 3), 3, 1, 0),
        level: 0,
      },
      6,
    );
    expect(railLink(t.city, tileIndex(world, 8, 3), 0, 1)).toBe(0);
    let maxY = 0;
    for (let k = 0; k < 60 * 20; k++) {
      train.step({ drive: 1, branch: 0 }, 1 / 60);
      maxY = Math.max(maxY, train.carPoses()[0]!.y);
    }
    expect(maxY).toBeGreaterThan(4);
  });
});

describe('through Tunnels (#114)', () => {
  /** A rock wall on column 8, three steps high, with a road or rail tunnel through it at row 5. */
  function tunnelled(network: 'road' | 'rail') {
    const world = flat(17, 11, 4);
    for (let y = 0; y < 11; y++) world.elevation[tileIndex(world, 8, y)] = 3;
    paint(world, network, [...row(0, 7, 5), ...row(9, 16, 5)]);
    paint(world, network === 'road' ? 'roadTunnel' : 'railTunnel', [[8, 5]]);
    world.tunnelPortal[tileIndex(world, 7, 5)] = 2;
    world.tunnelPortal[tileIndex(world, 9, 5)] = 4;
    return cityOf(world);
  }

  it('a car drives through a road Tunnel and out of the other entrance', () => {
    const t = tunnelled('road');
    const v = createVehicle(4.5 * M, 5.5 * M - 1.56, Math.PI / 2, t.move);
    let underground = false;
    const clock = new FixedStep();
    for (let f = 0; f < 60 * 12; f++)
      clock.advance(1 / 60, (dt) => {
        stepVehicle(v, { ...GO, throttle: 0.6 }, t.move, CAR, dt);
        if (v.surface === 'tunnel') underground = true;
      });
    expect(underground).toBe(true);
    expect(v.x).toBeGreaterThan(10 * M);
    expect(v.y).toBeCloseTo(0, 1);
  });

  it('a car cannot drive into the rock beside the entrance', () => {
    const t = tunnelled('road');
    const v = createVehicle(4.5 * M, 2.5 * M, Math.PI / 2, t.move);
    drive(t, v, GO, 10);
    expect(v.x).toBeLessThan(8 * M);
  });

  it('a train runs through a rail Tunnel', () => {
    const t = tunnelled('rail');
    const car = { node: 'car_0', length: 12, bogies: [4, -4] as [number, number] };
    const train = new Train(
      t.city,
      1,
      'x',
      [car],
      0,
      {
        piece: makePiece(17, tileIndex(t.city.tiles as never, 3, 5), 3, 1, 0),
        level: 0,
      },
      6,
    );
    for (let k = 0; k < 60 * 25; k++) train.step({ drive: 1, branch: 0 }, 1 / 60);
    expect(train.head.piece.tile % 17).toBe(16);
    expect(train.head.level).toBe(0);
  });
});

describe('traffic over ramps, Bridges, level crossings and Junctions (#112)', () => {
  it('stays on the network and at the surface height everywhere', () => {
    const world = flat(40, 30, 9);
    // A loop of road: a ramp up a step at x = 20, a Bridge over water at y = 20, a level
    // crossing at (10, 5), and a Junction onto a motorway at the east side.
    paint(world, 'road', [
      ...row(2, 30, 5),
      ...col(30, 5, 20),
      ...row(2, 30, 20),
      ...col(2, 5, 20),
    ]);
    for (let x = 21; x < 40; x++)
      for (let y = 0; y < 12; y++) world.elevation[tileIndex(world, x, y)] = 1;
    addWater(world, 12, 18, 16, 22);
    for (let x = 12; x <= 16; x++) world.bridge[tileIndex(world, x, 20)] = bridgeCode('beam');
    paint(world, 'rail', col(10, 0, 12));
    paint(world, 'motorway', [...col(32, 0, 29), ...col(33, 0, 29)]);
    paint(world, 'road', row(31, 31, 15));
    world.junction[tileIndex(world, 31, 15)] = 1;
    for (let i = 0; i < world.road.length; i++)
      if (world.road[i] || world.motorway[i]) world.traffic[i] = 150;
    const t = cityOf(world);
    const traffic = new Traffic(t.city, 21);
    const seen = new Set<string>();
    for (let k = 0; k < 60 * 240; k++) {
      // The Explorer stands first by the Bridge and the crossing, then by the Junction, so
      // traffic spawns round each.
      const at = k < 60 * 120 ? { x: 12 * M, z: 12 * M } : { x: 28 * M, z: 12 * M };
      traffic.update(1 / 60, at.x, at.z, []);
      for (const v of traffic.vehicles) {
        const i = Math.floor(v.z / M) * 40 + Math.floor(v.x / M);
        expect(world.road[i] === 1 || world.motorway[i] === 1, `${v.x},${v.z}`).toBe(true);
        // Its height is the network's surface: the deck on the Bridge, the slope on the ramp.
        const s = t.city.surfaces(v.x, v.z).filter((x) => x.kind !== 'tunnel');
        expect(s.some((x) => Math.abs(x.y - v.y) < 0.05)).toBe(true);
        if (world.bridge[i]) seen.add('bridge');
        if (t.city.ramp(i)) seen.add('ramp');
        if (world.rail[i]) seen.add('crossing');
        if (world.junction[i]) seen.add('junction');
        if (world.motorway[i]) seen.add('motorway');
      }
    }
    expect([...seen].sort()).toEqual(['bridge', 'crossing', 'junction', 'motorway', 'ramp']);
  });
});
