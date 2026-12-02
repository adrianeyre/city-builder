/** Traffic that matters: shopping trips, and congestion adding noise and pollution (#69). */
import { describe, expect, it } from 'vitest';
import { NETWORK_TYPES } from '../../src/data/transport';
import { TRAFFIC } from '../../src/sim/balance';
import { applyCommand } from '../../src/sim/commands';
import { congestionAmount, updateLayers } from '../../src/sim/systems/layers';
import { computeTraffic, congestionPenalty, tripsFrom } from '../../src/sim/systems/traffic';
import { BuildingKind, tileIndex, type World } from '../../src/sim/world';
import { describeTile } from '../../src/ui/query';
import { addLot, flatWorld } from './helpers';

const at = (x: number, y: number) => ({ x, y });

/** A home in the west, a destination of `kind` in the east, one road between them on row 7. */
function town(kind: number): World {
  const world = flatWorld(48, 24);
  addLot(world, 1, 3, 3, BuildingKind.Residential);
  addLot(world, 44, 3, 3, kind);
  applyCommand(world, { type: 'placeRoad', from: at(0, 7), to: at(47, 7) });
  return world;
}

describe('shopping trips (#69)', () => {
  it('go to shops with their own flow field; commuters go to any job', () => {
    const shops = computeTraffic(town(BuildingKind.Commercial));
    const works = computeTraffic(town(BuildingKind.Industrial));
    const people = 90;
    expect(works.routed).toBe(tripsFrom(people, 'jobs'));
    // Shoppers find no shop beside the factory.
    expect(works.unrouted).toBe(tripsFrom(people, 'shops'));
    expect(shops.routed).toBe(tripsFrom(people, 'jobs') + tripsFrom(people, 'shops'));
    expect(tripsFrom(people, 'shops')).toBe(
      Math.floor((people * TRAFFIC.shoppingTripsPercent) / 100),
    );
  });
});

/** A road jammed far past its capacity: many homes, one road, shops at the end. */
function jammed(): World {
  const world = flatWorld(48, 32);
  for (let x = 0; x + 3 <= 40; x += 3) {
    addLot(world, x, 0, 3, BuildingKind.Residential);
    addLot(world, x, 3, 3, BuildingKind.Residential);
  }
  addLot(world, 44, 8, 3, BuildingKind.Commercial);
  applyCommand(world, { type: 'placeRoad', from: at(0, 6), to: at(47, 6) });
  applyCommand(world, { type: 'placeRoad', from: at(43, 6), to: at(43, 10) });
  return world;
}

describe('congestion (#69)', () => {
  it('adds noise and air pollution around congested roads, lowering land value', () => {
    expect(congestionAmount(100, 20)).toBe(0);
    expect(congestionAmount(200, 20)).toBe(20);
    const world = jammed();
    updateLayers(world);
    const road = tileIndex(world, 40, 6);
    expect(world.traffic[road]).toBeGreaterThan(100);
    const near = tileIndex(world, 40, 8);
    const far = tileIndex(world, 40, 6 + TRAFFIC.congestionRange + 2);
    expect(world.noise[near]).toBeGreaterThan(0);
    expect(world.pollution[near]).toBeGreaterThan(0);
    expect(world.noise[far]).toBe(0);
    expect(world.landValue[near]).toBeLessThan(world.landValue[far]);
  });

  it('is relieved by a second route: trips spread off the jammed road', () => {
    const one = jammed();
    updateLayers(one);
    const two = jammed();
    applyCommand(two, { type: 'placeRoad', from: at(0, 12), to: at(47, 12) });
    for (let x = 0; x < 48; x += 6)
      applyCommand(two, { type: 'placeRoad', from: at(x, 6), to: at(x, 12) });
    updateLayers(two);
    // The traffic Layer caps at 255%, so compare the jammed road's whole load, tile by tile.
    const load = (w: World) => {
      let total = 0;
      for (let x = 0; x < 43; x++) total += w.traffic[tileIndex(w, x, 6)]!;
      return total;
    };
    expect(load(two)).toBeLessThan(load(one));
    let relieved = 0;
    for (let x = 0; x < 48; x++) relieved += two.traffic[tileIndex(two, x, 12)]!;
    expect(relieved).toBeGreaterThan(0);
    expect(congestionPenalty(100, 200)).toBe(0);
    expect(congestionPenalty(400, 200)).toBe(TRAFFIC.roadStepCost);
    expect(congestionPenalty(1_000_000, 200)).toBe(TRAFFIC.maxCongestionPenalty);
  });

  it('shows a road tile’s load against its capacity in the query panel', () => {
    const world = jammed();
    updateLayers(world);
    const row = describeTile(world, 40, 6)!.rows.find((r) => r.label === 'Traffic')!;
    const percent = world.traffic[tileIndex(world, 40, 6)]!;
    const capacity = NETWORK_TYPES.road.capacity;
    expect(row.value).toBe(
      `${percent}% of capacity (about ${Math.floor((percent * capacity) / 100).toLocaleString('en-GB')} of ${capacity} trips a month)`,
    );
    expect(row.warn).toBe(true);
  });
});
