/** Road junctions with no traffic lights or roundabout: traffic stops and gives way there. */
import { describe, expect, it } from 'vitest';
import { Traffic, TRAFFIC } from '../../src/explore/traffic';
import { TrafficControl } from '../../src/sim/trafficControl';
import { tileIndex, type World } from '../../src/sim/world';
import { cityOf, col, flat, M, paint, row } from './helpers';

/**
 * Busy roads meeting at (15, 10): a crossroads, or a T-junction with its stem to the south (a dead
 * end, so traffic down it turns round and comes back up to the junction).
 */
function junction(shape: 'crossroads' | 't'): World {
  const world = flat(30, 30, 5);
  paint(world, 'road', [
    ...row(0, 29, 10),
    ...col(15, shape === 't' ? 11 : 0, shape === 't' ? 16 : 29),
  ]);
  for (let i = 0; i < world.road.length; i++) if (world.road[i]) world.traffic[i] = 220;
  return world;
}

interface Watch {
  /** Seconds since the vehicle was last (nearly) stopped. */
  sinceStop: number;
  /** Whether its front was over the junction's line last frame (its middle on the junction). */
  over: boolean;
}

/**
 * Runs the traffic round the junction for `seconds`, calling `entered` as each vehicle comes over
 * the line onto the junction (with the seconds since it last stood still), and `both` with
 * the vehicles over the line onto it each frame.
 */
function run(
  world: World,
  seed: number,
  seconds: number,
  entered: (from: number, to: number, sinceStop: number) => void,
  both: (on: { from: number; id: number }[]) => void,
): void {
  const { city } = cityOf(world);
  const j = tileIndex(world, 15, 10);
  const traffic = new Traffic(city, seed);
  const watch = new Map<number, Watch>();
  const dt = 1 / 60;
  for (let k = 0; k < seconds / dt; k++) {
    traffic.update(dt, 15.5 * M, 10.5 * M, []);
    const on: { from: number; id: number }[] = [];
    for (const v of traffic.vehicles) {
      const w = watch.get(v.id) ?? { sinceStop: Infinity, over: false };
      w.sinceStop = v.speed < 0.5 ? 0 : w.sinceStop + dt;
      const over = v.piece.tile === j && v.s + v.length / 2 > TRAFFIC.stopLine + 0.5;
      if (over && !w.over && v.piece.from !== v.piece.to)
        entered(v.piece.from, v.piece.to, w.sinceStop);
      w.over = over;
      watch.set(v.id, w);
      if (over) on.push({ from: v.piece.from, id: v.id });
    }
    both(on);
  }
}

describe('an unsignalled junction', () => {
  it('has every vehicle stop at a crossroads, and only one way through it at a time', () => {
    for (const seed of [3, 11]) {
      let through = 0;
      run(
        junction('crossroads'),
        seed,
        150,
        (_from, _to, since) => {
          through += 1;
          // It stood at the line a moment ago (a bus is still pulling off as its middle enters).
          expect(since).toBeLessThan(4.5);
        },
        (on) => {
          expect(new Set(on.map((o) => o.from)).size).toBeLessThanOrEqual(1);
        },
      );
      // And the traffic still flows: nobody is stuck waiting for ever.
      expect(through).toBeGreaterThan(10);
    }
  });

  it('has the side road give way at a T-junction while the main road drives on', () => {
    let side = 0;
    let fastMain = 0;
    run(
      junction('t'),
      7,
      150,
      (from, to, since) => {
        if (from === 2) {
          side += 1;
          expect(since).toBeLessThan(4.5);
        } else if (to === (from + 2) % 4 && since > 6) fastMain += 1;
      },
      (on) => {
        // Side-road traffic never pulls out across a main-road vehicle already on the junction.
        if (on.some((o) => o.from === 2)) expect(on.every((o) => o.from === 2)).toBe(true);
      },
    );
    expect(side).toBeGreaterThan(2);
    expect(fastMain).toBeGreaterThan(2);
  });
});

describe('who gives way', () => {
  it('is the side road and right turns at a T-junction, everyone at a crossroads', () => {
    const t = new Traffic(cityOf(junction('t')).city, 1);
    const j = tileIndex(junction('t'), 15, 10);
    // Stem to the south (side 2); the main road runs west (3) to east (1).
    expect(t.giveWay(j, 2, 1)).toBe('stop');
    expect(t.giveWay(j, 2, 3)).toBe('stop');
    expect(t.giveWay(j, 3, 1)).toBe('priority');
    // From the west turning south is a right turn, across the oncoming lane; from the east, a left.
    expect(t.giveWay(j, 3, 2)).toBe('yield');
    expect(t.giveWay(j, 1, 2)).toBe('priority');
    const x = new Traffic(cityOf(junction('crossroads')).city, 1);
    for (let from = 0; from < 4; from++) expect(x.giveWay(j, from, (from + 2) % 4)).toBe('stop');
    // A plain road is no junction.
    expect(x.giveWay(tileIndex(junction('t'), 5, 10), 3, 1)).toBe('priority');
  });

  it('is nobody at traffic lights or a roundabout', () => {
    for (const control of [TrafficControl.Lights, TrafficControl.Roundabout]) {
      const world = junction('crossroads');
      const j = tileIndex(world, 15, 10);
      world.trafficControl[j] = control;
      expect(new Traffic(cityOf(world).city, 1).giveWay(j, 0, 2)).toBe('priority');
    }
  });
});
