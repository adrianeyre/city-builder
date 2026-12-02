/**
 * Trains in Explore never run through one another, and level crossing barriers lower as a train
 * comes, stay down while it passes, rise once it has gone, and hold road traffic back meanwhile.
 */
import { describe, expect, it } from 'vitest';
import { barriersOf, CROSSING, Crossings, levelCrossings } from '../../src/explore/crossings';
import { makePiece, pointOn, type Piece } from '../../src/explore/paths';
import { Train } from '../../src/explore/rail';
import { Traffic, type TrafficVehicle } from '../../src/explore/traffic';
import { tileIndex } from '../../src/sim/world';
import { cityOf, col, flat, M, paint, row } from './helpers';

const CARS = [
  { node: 'car_0', length: 20, bogies: [7, -7] as [number, number] },
  { node: 'car_1', length: 20, bogies: [7, -7] as [number, number] },
];

/** A straight east-west line along y = 5, 40 tiles long, crossed by a road at x = 20. */
function line() {
  const world = flat(40, 12, 4);
  paint(world, 'rail', row(1, 38, 5));
  paint(world, 'road', col(20, 0, 11));
  return { world, ...cityOf(world) };
}

/** A train facing east whose head is `s` metres into tile (x, 5). */
function trainAt(t: ReturnType<typeof line>, id: number, x: number, s = 6): Train {
  return new Train(
    t.city,
    id,
    'x',
    CARS,
    0,
    { piece: makePiece(40, tileIndex(t.world, x, 5), 3, 1, 0), level: 0 },
    s,
  );
}

/** The x of the front of a train's leading car and the back of its last car. */
function span(train: Train): { front: number; back: number } {
  const xs = train
    .carPoses()
    .map((p, k) => [p.x + train.cars[k]!.length / 2, p.x - train.cars[k]!.length / 2]);
  return { front: Math.max(...xs.flat()), back: Math.min(...xs.flat()) };
}

describe('trains never pass through each other', () => {
  it('a driven train stops short of a train standing ahead on the same track', () => {
    const t = line();
    const driven = trainAt(t, 1, 8);
    const standing = trainAt(t, 2, 26);
    for (let k = 0; k < 60 * 60; k++)
      driven.step({ drive: 1, branch: 0 }, 1 / 60, [driven, standing]);
    const gap = span(standing).back - span(driven).front;
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(3);
    expect(driven.speed).toBeCloseTo(0, 1);
  });

  it('reversing into a train behind stops short of it too', () => {
    const t = line();
    const behind = trainAt(t, 2, 8);
    const driven = trainAt(t, 1, 26);
    for (let k = 0; k < 60 * 60; k++)
      driven.step({ drive: -1, branch: 0 }, 1 / 60, [driven, behind]);
    const gap = span(driven).back - span(behind).front;
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(3);
  });

  it('can drive away from a train it has stopped behind', () => {
    const t = line();
    const driven = trainAt(t, 1, 8);
    const standing = trainAt(t, 2, 26);
    const both = [driven, standing];
    for (let k = 0; k < 60 * 60; k++) driven.step({ drive: 1, branch: 0 }, 1 / 60, both);
    const stopped = span(driven).front;
    for (let k = 0; k < 60 * 10; k++) driven.step({ drive: -1, branch: 0 }, 1 / 60, both);
    expect(span(driven).front).toBeLessThan(stopped - 1);
  });

  it('a train laid on top of another can still drive out of the tangle', () => {
    const t = line();
    const driven = trainAt(t, 1, 12);
    const tangled = trainAt(t, 2, 11);
    const before = span(driven).front;
    for (let k = 0; k < 60 * 10; k++)
      driven.step({ drive: 1, branch: 0 }, 1 / 60, [driven, tangled]);
    expect(span(driven).front).toBeGreaterThan(before + 5);
  });
});

describe('level crossing barriers', () => {
  it('finds the crossing and puts a barrier on the left of each road approach', () => {
    const t = line();
    const list = levelCrossings(t.city);
    expect(list).toHaveLength(1);
    const c = list[0]!;
    expect(c.tile).toBe(tileIndex(t.world, 20, 5));
    expect(c.roadAxis).toBe('z');
    const bs = barriersOf(c);
    expect(bs).toHaveLength(2);
    // Coming from the north (heading +z) the left is +x; from the south it is -x.
    const north = bs.find((b) => b.z < c.z)!;
    const south = bs.find((b) => b.z > c.z)!;
    expect(north.x).toBeGreaterThan(c.x);
    expect(north.ax).toBeLessThan(0);
    expect(south.x).toBeLessThan(c.x);
    expect(south.ax).toBeGreaterThan(0);
    // Both clear of the track and inside the crossing's tile.
    for (const b of bs) {
      expect(Math.abs(b.z - c.z)).toBeGreaterThan(3);
      expect(Math.abs(b.z - c.z)).toBeLessThan(M / 2);
    }
  });

  it('lower as a train comes, stay down while it crosses and rise once it has gone', () => {
    const t = line();
    const crossings = new Crossings(t.city);
    const c = crossings.list[0]!;
    const train = trainAt(t, 1, 4);
    crossings.update(1 / 60, [train]);
    expect(c.wanted).toBe(false);
    expect(crossings.state(c.tile)).toBe('clear');
    let lowered = false;
    let downWhileOver = true;
    let raisedAfter = false;
    for (let k = 0; k < 60 * 60; k++) {
      train.step({ drive: 1, branch: 0 }, 1 / 60);
      crossings.update(1 / 60, [train]);
      const { front, back } = span(train);
      if (c.down === 1) lowered = true;
      // Any part of the train on the road: the barriers must be down.
      if (front > c.x - 3 && back < c.x + 3 && c.down < 1) downWhileOver = false;
      if (back > c.x + 30 && c.down === 0) raisedAfter = true;
      if (lowered && front > c.x - 3 && front < c.x) expect(c.down).toBe(1);
    }
    expect(lowered).toBe(true);
    expect(downWhileOver).toBe(true);
    expect(raisedAfter).toBe(true);
    expect(crossings.state(c.tile)).toBe('clear');
  });

  it('stay up for a train standing still away from the crossing', () => {
    const t = line();
    const crossings = new Crossings(t.city);
    const train = trainAt(t, 1, 8);
    for (let k = 0; k < 60 * 10; k++) crossings.update(1 / 60, [train]);
    expect(crossings.list[0]!.down).toBe(0);
  });

  it('hold traffic back while down, and let it go once they are up', () => {
    const t = line();
    const crossings = new Crossings(t.city);
    const c = crossings.list[0]!;
    const traffic = new Traffic(t.city, 3);
    traffic.barriers = (tile) => crossings.state(tile);
    // A car heading south down the road towards the crossing, two tiles short of it.
    const piece: Piece = makePiece(40, tileIndex(t.world, 20, 2), 0, 2, 1.56);
    const car: TrafficVehicle = {
      id: 999,
      model: 'car-hatch-red',
      kind: 'car',
      length: 4.3,
      width: 1.8,
      piece,
      level: 0,
      s: 0,
      speed: 8,
      x: pointOn(piece, 0).x,
      z: pointOn(piece, 0).z,
      y: 0,
      yaw: 0,
      wheelTurn: 0,
    };
    traffic.vehicles.push(car);
    // Barriers down, as for a train.
    c.wanted = true;
    c.down = 1;
    const barrierZ = c.z - CROSSING.barrier;
    for (let k = 0; k < 60 * 10; k++) {
      traffic.update(1 / 60, c.x, c.z - 30, []);
      expect(traffic.vehicles).toContain(car);
      expect(car.z + car.length / 2).toBeLessThan(barrierZ);
    }
    expect(car.speed).toBeCloseTo(0, 1);
    // The train has gone: the barriers rise and the car drives over.
    c.wanted = false;
    c.down = 0;
    for (let k = 0; k < 60 * 10; k++) traffic.update(1 / 60, c.x, c.z, []);
    expect(car.z).toBeGreaterThan(c.z);
  });
});
