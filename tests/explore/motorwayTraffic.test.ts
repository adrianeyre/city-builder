/** Busy motorways in Explore: a budget of their own on top of the roads'. */
import { describe, expect, it } from 'vitest';
import { Traffic, TRAFFIC } from '../../src/explore/traffic';
import { cityOf, flat, M, paint, row } from './helpers';

describe('motorway traffic', () => {
  it('calls for a busy motorway as well as the roads', () => {
    const world = flat(40, 40, 5);
    paint(world, 'motorway', [...row(0, 39, 20), ...row(0, 39, 21)]);
    paint(world, 'road', row(0, 39, 10));
    const traffic = new Traffic(cityOf(world).city, 3);
    const want = traffic.targets(20 * M, 15 * M);
    expect(want.motorway).toBeGreaterThan(TRAFFIC.budget);
    expect(want.motorway).toBeLessThanOrEqual(TRAFFIC.motorwayBudget);
    expect(want.road).toBeGreaterThan(0);
    expect(traffic.target(20 * M, 15 * M)).toBe(want.road + want.motorway);
  });

  it('fills the motorway with vehicles, more than the roads alone ever had', () => {
    const world = flat(60, 60, 5);
    paint(world, 'motorway', [...row(0, 59, 30), ...row(0, 59, 31)]);
    const traffic = new Traffic(cityOf(world).city, 7);
    // The Explorer stands beside the motorway for a minute.
    for (let k = 0; k < 600; k++) traffic.update(0.1, 30 * M, 25 * M, []);
    const onMotorway = traffic.vehicles.filter((v) => world.motorway[v.piece.tile] === 1).length;
    expect(onMotorway).toBeGreaterThan(TRAFFIC.budget);
    expect(traffic.vehicles.length).toBeLessThanOrEqual(TRAFFIC.motorwayBudget);
  });
});
