/**
 * The aggregate traffic model: trip assignment over roads, motorways through Junctions (#49) and
 * rail between Stations (#46), and the Station rules.
 */
import { describe, expect, it } from 'vitest';
import { NETWORK_TYPES, STATION_TYPE } from '../../src/data/transport';
import { TRAFFIC } from '../../src/sim/balance';
import { applyCommand, placementProblem } from '../../src/sim/commands';
import { Simulation } from '../../src/sim/simulation';
import { cityTotals } from '../../src/sim/systems/buildings';
import { updateLayers } from '../../src/sim/systems/layers';
import {
  computeTraffic,
  congestion,
  crowdingPenalty,
  tripsFrom,
} from '../../src/sim/systems/traffic';
import { BuildingKind, tileIndex, type World } from '../../src/sim/world';
import { addLot, flatWorld } from './helpers';

const at = (x: number, y: number) => ({ x, y });
/**
 * A 3x3 home: 90 residents, so 45 commuters and 22 shoppers a Month. The destination in these
 * worlds is commercial, so it takes both kinds of trip.
 */
const COMMUTERS = tripsFrom(90, 'jobs') + tripsFrom(90, 'shops');

/** Homes in the west, jobs in the east, joined by a road along `roadY`. */
function commuterWorld(roadY = 7): World {
  const world = flatWorld(48, 16);
  addLot(world, 1, roadY - 4, 3, BuildingKind.Residential);
  addLot(world, 44, roadY - 4, 3, BuildingKind.Commercial);
  applyCommand(world, { type: 'placeRoad', from: at(0, roadY), to: at(47, roadY) });
  return world;
}

/** Track along y = 8 with a Station at each end beside the road on y = 7. */
function addRail(world: World): void {
  applyCommand(world, { type: 'placeRail', from: at(2, 8), to: at(45, 8) });
  applyCommand(world, { type: 'placeBuilding', kind: 'station', at: at(3, 8) });
  applyCommand(world, { type: 'placeBuilding', kind: 'station', at: at(44, 8) });
}

describe('trip assignment', () => {
  it('sends commuters along the roads to the nearest job', () => {
    const world = commuterWorld();
    const result = computeTraffic(world);
    expect(result.routed).toBe(COMMUTERS);
    expect(result.unrouted).toBe(0);
    expect(result.roadLoad[tileIndex(world, 24, 7)]).toBe(COMMUTERS);
    updateLayers(world);
    expect(world.traffic[tileIndex(world, 24, 7)]).toBe(
      congestion(COMMUTERS, NETWORK_TYPES.road.capacity),
    );
    expect(world.traffic[tileIndex(world, 24, 6)]).toBe(0);
  });

  it('counts trips that cannot reach a job', () => {
    const world = flatWorld(48, 16);
    addLot(world, 1, 3, 3, BuildingKind.Residential);
    addLot(world, 44, 3, 3, BuildingKind.Commercial);
    applyCommand(world, { type: 'placeRoad', from: at(0, 7), to: at(10, 7) });
    applyCommand(world, { type: 'placeRoad', from: at(38, 7), to: at(47, 7) });
    const result = computeTraffic(world);
    expect(result.routed).toBe(0);
    expect(result.unrouted).toBe(COMMUTERS);
    expect(result.roadLoad.every((v) => v === 0)).toBe(true);
  });

  it('lowers the traffic Layer on a motorway, which has the higher capacity', () => {
    expect(congestion(600, NETWORK_TYPES.motorway.capacity)).toBeLessThan(
      congestion(600, NETWORK_TYPES.road.capacity),
    );
    expect(congestion(10_000, NETWORK_TYPES.road.capacity)).toBe(255);
  });
});

describe('rail trips (#46)', () => {
  it('switch from road to rail at a Station and back at another when that is shorter', () => {
    const world = commuterWorld();
    addRail(world);
    const result = computeTraffic(world);
    expect(result.routed).toBe(COMMUTERS);
    expect(result.roadLoad[tileIndex(world, 24, 7)]).toBe(0);
    expect(result.railLoad[tileIndex(world, 24, 8)]).toBe(COMMUTERS);
    expect(result.stationRiders[tileIndex(world, 3, 8)]).toBe(COMMUTERS);
    expect(result.stationRiders[tileIndex(world, 44, 8)]).toBe(COMMUTERS);
    updateLayers(world);
    expect(world.ridership[tileIndex(world, 3, 8)]).toBe(COMMUTERS);
    expect(world.ridership[tileIndex(world, 24, 8)]).toBe(COMMUTERS);
    expect(world.ridership[tileIndex(world, 24, 7)]).toBe(0);
  });

  it('stays on the road when the trip is too short for the transfers to pay', () => {
    const world = flatWorld(16, 16);
    addLot(world, 1, 3, 3, BuildingKind.Residential);
    addLot(world, 8, 3, 3, BuildingKind.Commercial);
    applyCommand(world, { type: 'placeRoad', from: at(0, 7), to: at(15, 7) });
    applyCommand(world, { type: 'placeRail', from: at(2, 8), to: at(10, 8) });
    applyCommand(world, { type: 'placeBuilding', kind: 'station', at: at(3, 8) });
    applyCommand(world, { type: 'placeBuilding', kind: 'station', at: at(9, 8) });
    const result = computeTraffic(world);
    expect(result.railLoad.every((v) => v === 0)).toBe(true);
    expect(result.roadLoad[tileIndex(world, 6, 7)]).toBe(COMMUTERS);
  });

  it('sends some trips back to the roads when a Station is crowded past its capacity', () => {
    const world = commuterWorld();
    addLot(world, 12, 3, 3, BuildingKind.Residential);
    addRail(world);
    const station = tileIndex(world, 3, 8);
    // Within capacity, both homes take the train.
    const roomy = computeTraffic(world);
    expect(roomy.stationRiders[station]).toBe(2 * COMMUTERS);
    // Crowded, the Station costs more to use, so once the first part of the trips has crowded
    // it, later parts drive instead (incremental assignment).
    const crowded = computeTraffic(world, 10);
    expect(crowded.stationRiders[station]).toBeLessThan(2 * COMMUTERS);
    expect(crowded.stationRiders[station]).toBeGreaterThan(0);
    expect(crowded.roadLoad[tileIndex(world, 30, 7)]).toBeGreaterThan(0);
    expect(crowded.routed).toBe(roomy.routed);
    expect(crowdingPenalty(STATION_TYPE.capacity, STATION_TYPE.capacity)).toBe(0);
    expect(crowdingPenalty(STATION_TYPE.capacity * 2, STATION_TYPE.capacity)).toBe(
      TRAFFIC.stationTransferCost,
    );
    expect(crowdingPenalty(1_000_000, 10)).toBe(TRAFFIC.maxCrowdingPenalty);
  });

  it('needs a Station at both ends: track alone carries nobody', () => {
    const world = commuterWorld();
    applyCommand(world, { type: 'placeRail', from: at(2, 8), to: at(45, 8) });
    applyCommand(world, { type: 'placeBuilding', kind: 'station', at: at(3, 8) });
    const result = computeTraffic(world);
    expect(result.railLoad.every((v) => v === 0)).toBe(true);
    expect(result.roadLoad[tileIndex(world, 24, 7)]).toBe(COMMUTERS);
  });

  it('is deterministic', () => {
    const a = commuterWorld();
    const b = commuterWorld();
    addRail(a);
    addRail(b);
    const sa = new Simulation(a);
    const sb = new Simulation(b);
    for (let t = 0; t < 120; t++) {
      sa.tick();
      sb.tick();
    }
    expect(Array.from(sa.world.ridership)).toEqual(Array.from(sb.world.ridership));
    expect(Array.from(sa.world.traffic)).toEqual(Array.from(sb.world.traffic));
  });
});

describe('stations', () => {
  it('go on plain, straight track with a road along one side', () => {
    const world = commuterWorld();
    applyCommand(world, { type: 'placeRail', from: at(2, 8), to: at(45, 8) });
    applyCommand(world, { type: 'placeRail', from: at(20, 8), to: at(20, 14) });
    applyCommand(world, { type: 'placeRail', from: at(30, 9), to: at(30, 14) });
    expect(placementProblem(world, 'station', at(3, 8))).toBeNull();
    expect(placementProblem(world, 'station', at(3, 9))).toBe('Stations go on rail track');
    expect(placementProblem(world, 'station', at(20, 8))).toBe(
      'Stations need straight track, not a corner or junction',
    );
    expect(placementProblem(world, 'station', at(30, 12))).toBe('Needs a road along one side');
    applyCommand(world, { type: 'placeRail', from: at(10, 3), to: at(10, 12) });
    expect(placementProblem(world, 'station', at(10, 7))).toBe(
      'Stations need plain track, not a crossing or bridge',
    );
  });

  it('leave the track behind when bulldozed, and cost upkeep while they stand', () => {
    const sim = new Simulation(commuterWorld());
    sim.execute({ type: 'placeRail', from: at(2, 8), to: at(45, 8) });
    const base = cityTotals(sim.world).upkeep;
    sim.execute({ type: 'placeBuilding', kind: 'station', at: at(3, 8) });
    expect(cityTotals(sim.world).upkeep - base).toBe(STATION_TYPE.upkeep);
    expect(cityTotals(sim.world).buildings.stations).toBe(1);
    sim.execute({ type: 'bulldoze', from: at(3, 8), to: at(3, 8) });
    const i = tileIndex(sim.world, 3, 8);
    expect(sim.world.building[i]).toBe(BuildingKind.None);
    expect(sim.world.rail[i]).toBe(1);
  });
});

describe('junction routing (#49)', () => {
  /** Homes and jobs along a road on y = 2, with a motorway on rows 4 and 5 beside it. */
  function motorwayWorld(junctions: readonly number[]): World {
    const world = flatWorld(48, 12);
    addLot(world, 1, 7, 3, BuildingKind.Residential);
    addLot(world, 44, 7, 3, BuildingKind.Commercial);
    applyCommand(world, { type: 'placeRoad', from: at(0, 10), to: at(47, 10) });
    applyCommand(world, { type: 'placeMotorway', from: at(0, 4), to: at(47, 4) });
    for (const x of [6, 41])
      applyCommand(world, { type: 'placeRoad', from: at(x, 6), to: at(x, 9) });
    for (const x of junctions) applyCommand(world, { type: 'placeJunction', at: at(x, 6) });
    return world;
  }

  it('uses the motorway between two Junctions', () => {
    const world = motorwayWorld([6, 41]);
    const result = computeTraffic(world);
    expect(result.roadLoad[tileIndex(world, 24, 10)]).toBe(0);
    expect(result.motorwayLoad[tileIndex(world, 24, 5)]).toBe(COMMUTERS);
    updateLayers(world);
    expect(world.traffic[tileIndex(world, 24, 5)]).toBe(
      congestion(COMMUTERS, NETWORK_TYPES.motorway.capacity),
    );
  });

  it('never enters or leaves a motorway except at a Junction', () => {
    // A road touching the motorway with no Junction is not a link.
    const none = motorwayWorld([]);
    let result = computeTraffic(none);
    expect(result.motorwayLoad.every((v) => v === 0)).toBe(true);
    expect(result.roadLoad[tileIndex(none, 24, 10)]).toBe(COMMUTERS);
    // A Junction at one end only: trips could get on but never off, so they stay on the road.
    const one = motorwayWorld([6]);
    result = computeTraffic(one);
    expect(result.motorwayLoad.every((v) => v === 0)).toBe(true);
    expect(result.roadLoad[tileIndex(one, 24, 10)]).toBe(COMMUTERS);
  });

  it('prices the motorway as faster than the road', () => {
    expect(TRAFFIC.motorwayStepCost).toBeLessThan(TRAFFIC.roadStepCost);
  });
});
