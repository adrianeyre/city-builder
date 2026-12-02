/** Traffic lights and roundabouts on road junctions (ADR-0017). */
import { describe, expect, it } from 'vitest';
import { NETWORK_TYPES, TRAFFIC_CONTROL_TYPES } from '../../src/data/transport';
import { validateTransportTypes } from '../../src/data/validate';
import { loadWorld, migrateSave, saveWorld } from '../../src/save/snapshot';
import { applyCommand, applyPatch, commandCost, isCommand } from '../../src/sim/commands';
import { networkCosts } from '../../src/sim/systems/buildings';
import { forEachSource } from '../../src/sim/systems/layers';
import { roadCapacity } from '../../src/sim/systems/traffic';
import {
  controlAt,
  isJunctionMask,
  roadArms,
  TrafficControl,
  trafficControlProblem,
} from '../../src/sim/trafficControl';
import { GameMode, tileIndex, worldsEqual, type World } from '../../src/sim/world';
import { flatWorld } from './helpers';

const at = (x: number, y: number) => ({ x, y });

/** A crossroads at (5, 5) and a T-junction at (5, 9) (the north-south road ends at y = 9). */
function junctions(): World {
  const world = flatWorld(16);
  world.mode = GameMode.Sandbox;
  applyCommand(world, { type: 'placeRoad', from: at(1, 5), to: at(10, 5) });
  applyCommand(world, { type: 'placeRoad', from: at(5, 1), to: at(5, 9) });
  applyCommand(world, { type: 'placeRoad', from: at(1, 9), to: at(10, 9) });
  return world;
}

const control = (world: World, x: number, y: number) =>
  world.trafficControl[tileIndex(world, x, y)];

describe('junctions', () => {
  it('are road tiles with three or four road neighbours', () => {
    const world = junctions();
    expect(isJunctionMask(roadArms(world, tileIndex(world, 5, 5)))).toBe(true);
    expect(isJunctionMask(roadArms(world, tileIndex(world, 5, 9)))).toBe(true);
    expect(isJunctionMask(roadArms(world, tileIndex(world, 3, 5)))).toBe(false);
    expect(roadArms(world, tileIndex(world, 5, 5))).toBe(0b1111);
    expect(roadArms(world, tileIndex(world, 5, 9))).toBe(0b1011);
  });
});

describe('placing traffic lights and roundabouts', () => {
  it('puts either on a junction, for its price', () => {
    const world = junctions();
    world.mode = GameMode.Standard;
    world.funds = 10_000;
    const lights = { type: 'placeTrafficControl', at: at(5, 5), control: 'lights' } as const;
    expect(commandCost(world, lights)).toBe(TRAFFIC_CONTROL_TYPES.lights.cost);
    applyCommand(world, lights);
    expect(control(world, 5, 5)).toBe(TrafficControl.Lights);
    expect(world.funds).toBe(10_000 - TRAFFIC_CONTROL_TYPES.lights.cost);
    applyCommand(world, { type: 'placeTrafficControl', at: at(5, 9), control: 'roundabout' });
    expect(control(world, 5, 9)).toBe(TrafficControl.Roundabout);
  });

  it('swaps one for the other, but will not put up the same again', () => {
    const world = junctions();
    applyCommand(world, { type: 'placeTrafficControl', at: at(5, 5), control: 'lights' });
    expect(trafficControlProblem(world, 5, 5, 'lights')).toBe(
      'There are already traffic lights here',
    );
    expect(
      commandCost(world, { type: 'placeTrafficControl', at: at(5, 5), control: 'lights' }),
    ).toBe(0);
    applyCommand(world, { type: 'placeTrafficControl', at: at(5, 5), control: 'roundabout' });
    expect(control(world, 5, 5)).toBe(TrafficControl.Roundabout);
  });

  it('refuses tiles that are not plain road junctions', () => {
    const world = junctions();
    expect(trafficControlProblem(world, 3, 5, 'lights')).toBe(
      'Traffic lights and roundabouts go where three or four roads meet',
    );
    expect(trafficControlProblem(world, 12, 12, 'roundabout')).toBe(
      'Traffic lights and roundabouts go on a road junction',
    );
    expect(trafficControlProblem(world, -1, 0, 'lights')).toBe('Off the map');
    applyCommand(world, { type: 'placeRail', from: at(5, 2), to: at(5, 2), levelCrossings: true });
    applyCommand(world, { type: 'placeRail', from: at(2, 5), to: at(8, 5), levelCrossings: true });
    expect(trafficControlProblem(world, 5, 5, 'lights')).toMatch(
      /^They need a plain road junction/,
    );
    applyCommand(world, { type: 'placeTrafficControl', at: at(3, 5), control: 'lights' });
    expect(world.trafficControl.every((v) => v === 0)).toBe(true);
  });

  it('are valid Commands only with a known control', () => {
    expect(isCommand({ type: 'placeTrafficControl', at: at(1, 1), control: 'lights' })).toBe(true);
    expect(isCommand({ type: 'placeTrafficControl', at: at(1, 1), control: 'roundabout' })).toBe(
      true,
    );
    expect(isCommand({ type: 'placeTrafficControl', at: at(1, 1), control: 'zebra' })).toBe(true);
    expect(isCommand({ type: 'placeTrafficControl', at: at(1, 1), control: 'chicane' })).toBe(
      false,
    );
    expect(isCommand({ type: 'placeTrafficControl', at: at(1, 1) })).toBe(false);
  });
});

describe('what a control does', () => {
  it('lets more traffic through the junction tile', () => {
    const world = junctions();
    const i = tileIndex(world, 5, 5);
    const base = NETWORK_TYPES.road.capacity;
    expect(roadCapacity(world, i)).toBe(base);
    applyCommand(world, { type: 'placeTrafficControl', at: at(5, 5), control: 'lights' });
    expect(roadCapacity(world, i)).toBe(
      (base * (100 + TRAFFIC_CONTROL_TYPES.lights.capacityBonusPercent)) / 100,
    );
    applyCommand(world, { type: 'placeTrafficControl', at: at(5, 5), control: 'roundabout' });
    expect(roadCapacity(world, i)).toBe(
      (base * (100 + TRAFFIC_CONTROL_TYPES.roundabout.capacityBonusPercent)) / 100,
    );
  });

  it('costs its upkeep every month, as transport', () => {
    const world = junctions();
    const before = networkCosts(world).transport;
    applyCommand(world, { type: 'placeTrafficControl', at: at(5, 5), control: 'lights' });
    applyCommand(world, { type: 'placeTrafficControl', at: at(5, 9), control: 'roundabout' });
    expect(networkCosts(world).transport - before).toBe(
      TRAFFIC_CONTROL_TYPES.lights.upkeep + TRAFFIC_CONTROL_TYPES.roundabout.upkeep,
    );
  });
});

describe('removing roads', () => {
  it('takes the control away with the junction tile', () => {
    const world = junctions();
    applyCommand(world, { type: 'placeTrafficControl', at: at(5, 5), control: 'lights' });
    applyCommand(world, { type: 'bulldoze', from: at(5, 5), to: at(5, 5) });
    expect(control(world, 5, 5)).toBe(TrafficControl.None);
  });

  it('takes it away when fewer than three roads are left meeting there', () => {
    const world = junctions();
    applyCommand(world, { type: 'placeTrafficControl', at: at(5, 5), control: 'roundabout' });
    applyCommand(world, { type: 'bulldoze', from: at(5, 4), to: at(5, 4) });
    // Three arms are left: still a junction.
    expect(control(world, 5, 5)).toBe(TrafficControl.Roundabout);
    applyCommand(world, { type: 'bulldoze', from: at(5, 6), to: at(5, 6) });
    expect(control(world, 5, 5)).toBe(TrafficControl.None);
  });

  it('is undone with the bulldozing', () => {
    const world = junctions();
    applyCommand(world, { type: 'placeTrafficControl', at: at(5, 9), control: 'lights' });
    const patch = applyCommand(world, { type: 'bulldoze', from: at(5, 8), to: at(5, 8) });
    expect(control(world, 5, 9)).toBe(TrafficControl.None);
    expect(patch.indices).toContain(tileIndex(world, 5, 9));
    applyPatch(world, patch, 'before');
    expect(control(world, 5, 9)).toBe(TrafficControl.Lights);
  });

  it('leaves a stored control with no effect where the tile stops being a plain junction', () => {
    const world = junctions();
    const i = tileIndex(world, 5, 5);
    world.trafficControl[i] = TrafficControl.Lights;
    world.rail[i] = 1;
    expect(controlAt(world, i)).toBe(TrafficControl.None);
    expect(networkCosts(world).transport).toBe(
      networkCosts({ ...world, trafficControl: new Uint8Array(world.trafficControl.length) })
        .transport,
    );
  });
});

describe('saving', () => {
  it('keeps controls, and an older save has none', () => {
    const world = junctions();
    applyCommand(world, { type: 'placeTrafficControl', at: at(5, 5), control: 'lights' });
    applyCommand(world, { type: 'placeTrafficControl', at: at(5, 9), control: 'roundabout' });
    expect(worldsEqual(loadWorld(saveWorld(world)), world)).toBe(true);

    const save = saveWorld(world);
    const layers = { ...save.layers };
    delete layers.trafficControl;
    const loaded = loadWorld(migrateSave({ ...save, version: 6, layers }));
    expect(loaded.trafficControl.every((v) => v === 0)).toBe(true);
    expect(loaded.road[tileIndex(world, 5, 5)]).toBe(1);
  });
});

describe('data', () => {
  it('passes validation', () => {
    expect(validateTransportTypes()).toEqual([]);
  });
});

describe('speed cameras', () => {
  it('go on straight road only', () => {
    const world = junctions();
    expect(trafficControlProblem(world, 3, 5, 'speedCamera')).toBeNull();
    expect(trafficControlProblem(world, 5, 5, 'speedCamera')).toBe(
      'Speed cameras go on a straight road, not a corner, junction or dead end',
    );
    expect(trafficControlProblem(world, 1, 5, 'speedCamera')).toBe(
      'Speed cameras go on a straight road, not a corner, junction or dead end',
    );
    expect(trafficControlProblem(world, 12, 12, 'speedCamera')).toBe(
      'Speed cameras go on a straight road',
    );
    applyCommand(world, { type: 'placeTrafficControl', at: at(3, 5), control: 'speedCamera' });
    expect(control(world, 3, 5)).toBe(TrafficControl.SpeedCamera);
    expect(trafficControlProblem(world, 3, 5, 'speedCamera')).toBe(
      'There is already a speed camera here',
    );
    expect(trafficControlProblem(world, 3, 5, 'lights')).toBe(
      'Traffic lights and roundabouts go where three or four roads meet',
    );
  });

  it('quieten the street round them', () => {
    const world = junctions();
    applyCommand(world, { type: 'placeTrafficControl', at: at(3, 5), control: 'speedCamera' });
    const sources: { label: string; amount: number; range: number }[] = [];
    forEachSource(world, (source) => {
      if (source.target === 'noise')
        sources.push({ label: source.label, amount: source.amount, range: source.range ?? 0 });
    });
    expect(sources).toContainEqual({
      label: 'Speed cameras',
      amount: -TRAFFIC_CONTROL_TYPES.speedCamera.noiseReduction,
      range: TRAFFIC_CONTROL_TYPES.speedCamera.noiseRange,
    });
  });

  it('go when their road becomes a junction', () => {
    const world = junctions();
    applyCommand(world, { type: 'placeTrafficControl', at: at(3, 5), control: 'speedCamera' });
    applyCommand(world, { type: 'placeRoad', from: at(3, 6), to: at(3, 7) });
    expect(control(world, 3, 5)).toBe(TrafficControl.None);
  });
});

describe('speed camera vans', () => {
  it('park beside straight road only, and quieten the street round them', () => {
    const world = junctions();
    expect(trafficControlProblem(world, 5, 5, 'speedCameraVan')).toBe(
      'Speed cameras go on a straight road, not a corner, junction or dead end',
    );
    applyCommand(world, { type: 'placeTrafficControl', at: at(7, 5), control: 'speedCameraVan' });
    expect(control(world, 7, 5)).toBe(TrafficControl.SpeedCameraVan);
    expect(trafficControlProblem(world, 7, 5, 'speedCameraVan')).toBe(
      'There is already a speed camera van here',
    );
    const sources: { label: string; amount: number }[] = [];
    forEachSource(world, (source) => {
      if (source.target === 'noise') sources.push({ label: source.label, amount: source.amount });
    });
    expect(sources).toContainEqual({
      label: 'Speed cameras',
      amount: -TRAFFIC_CONTROL_TYPES.speedCameraVan.noiseReduction,
    });
    // A fixed camera replaces it, and the other way round.
    applyCommand(world, { type: 'placeTrafficControl', at: at(7, 5), control: 'speedCamera' });
    expect(control(world, 7, 5)).toBe(TrafficControl.SpeedCamera);
  });
});
