/** British crossings, central reservations and street lights (ADR-0018): placing and drawing them. */
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TRAFFIC_CONTROL_TYPES, type TrafficControlId } from '../../src/data/transport';
import {
  pedCrossingFrame,
  pedCrossingRoadFrame,
  streetLightFrame,
} from '../../src/render/autotile';
import {
  CROSSING_CYCLE,
  CROSSING_TIMING,
  crossingAspect,
  crossingKindOf,
  crossingLamps,
  crossingPhase,
  streetLightSide,
  type CrossingKind,
} from '../../src/render/signals';
import { applyCommand, commandCost } from '../../src/sim/commands';
import { forEachSource } from '../../src/sim/systems/layers';
import { roadCapacity } from '../../src/sim/systems/traffic';
import { CONTROL_CODE, controlAt, trafficControlProblem } from '../../src/sim/trafficControl';
import { GameMode, tileIndex, type World } from '../../src/sim/world';
import { flatWorld } from '../sim/helpers';

const KINDS: readonly CrossingKind[] = [
  'zebra',
  'pelican',
  'puffin',
  'toucan',
  'pegasus',
  'reservation',
];
const at = (x: number, y: number) => ({ x, y });

/** An east-west road along y = 5 crossing a north-south one at x = 5. */
function streets(): World {
  const world = flatWorld(16);
  world.mode = GameMode.Sandbox;
  applyCommand(world, { type: 'placeRoad', from: at(1, 5), to: at(10, 5) });
  applyCommand(world, { type: 'placeRoad', from: at(5, 1), to: at(5, 10) });
  return world;
}

describe('placing crossings and central reservations', () => {
  it('puts each on a straight road for its price, one per tile', () => {
    for (const kind of KINDS) {
      const world = streets();
      world.mode = GameMode.Standard;
      world.funds = 10_000;
      const place = { type: 'placeTrafficControl', at: at(3, 5), control: kind } as const;
      expect(commandCost(world, place), kind).toBe(TRAFFIC_CONTROL_TYPES[kind].cost);
      applyCommand(world, place);
      const i = tileIndex(world, 3, 5);
      expect(controlAt(world, i), kind).toBe(CONTROL_CODE[kind]);
      expect(crossingKindOf(controlAt(world, i))).toBe(kind);
      expect(trafficControlProblem(world, 3, 5, kind)).toMatch(/already/);
    }
  });

  it('refuses junctions, corners, empty ground and level crossings', () => {
    const world = streets();
    applyCommand(world, { type: 'placeRail', from: at(8, 2), to: at(8, 8) });
    for (const kind of KINDS) {
      expect(trafficControlProblem(world, 5, 5, kind), kind).toMatch(/straight road/);
      expect(trafficControlProblem(world, 12, 12, kind), kind).toMatch(/straight road/);
      expect(trafficControlProblem(world, 8, 5, kind), kind).toMatch(/plain road/);
      expect(trafficControlProblem(world, 5, 3, kind), kind).toBeNull();
    }
    expect(trafficControlProblem(world, 5, 5, 'reservation')).toBe(
      'A central reservation goes on a straight road, not a corner, junction or dead end',
    );
  });

  it('quieten the street round them, and the reservation lets more traffic through', () => {
    const world = streets();
    const i = tileIndex(world, 3, 5);
    const before = roadCapacity(world, i);
    applyCommand(world, { type: 'placeTrafficControl', at: at(3, 5), control: 'reservation' });
    expect(roadCapacity(world, i)).toBeGreaterThan(before);
    let quieter = 0;
    forEachSource(world, (source) => {
      if (source.target === 'noise' && source.amount < 0) quieter += 1;
    });
    expect(quieter).toBeGreaterThan(0);
  });

  it('go when the road beside them turns their tile into a junction', () => {
    const world = streets();
    applyCommand(world, { type: 'placeTrafficControl', at: at(3, 5), control: 'zebra' });
    applyCommand(world, { type: 'placeRoad', from: at(3, 5), to: at(3, 8) });
    expect(world.trafficControl[tileIndex(world, 3, 5)]).toBe(0);
  });
});

describe('crossing phases', () => {
  it('give the traffic green, amber, then red while the green man shows', () => {
    for (const kind of KINDS.filter((k) => k !== 'zebra')) {
      const seen = new Set<string>();
      for (let s = 0; s < CROSSING_CYCLE; s += 0.1) {
        const phase = crossingPhase(s, 7, kind);
        const lamps = crossingLamps(phase, kind);
        // Never green to both the traffic and the people crossing.
        expect(lamps.veh.includes('green') && lamps.ped.includes('green')).toBe(false);
        if (lamps.ped.includes('green') && phase === 2) expect(lamps.veh).toEqual(['red']);
        seen.add(crossingAspect(phase, kind));
      }
      expect(seen, kind).toEqual(new Set(['green', 'amber', 'red']));
    }
  });

  it('flash a pelican amber after the green man, and show red and amber at the others', () => {
    const phases = (kind: CrossingKind): Set<number> => {
      const out = new Set<number>();
      for (let s = 0; s < CROSSING_CYCLE; s += 0.05) out.add(crossingPhase(s, 11, kind));
      return out;
    };
    expect(phases('pelican')).toEqual(new Set([0, 1, 2, 3, 4]));
    expect(phases('puffin')).toEqual(new Set([0, 1, 2, 3]));
    // The traffic's green is the longest part of the cycle.
    expect(CROSSING_TIMING.green).toBeGreaterThan(CROSSING_TIMING.walk);
    expect(crossingLamps(3, 'pelican')).toEqual({ veh: ['amber'], ped: ['green'], beacon: false });
    expect(crossingLamps(4, 'pelican')).toEqual({ veh: [], ped: [], beacon: false });
    expect(crossingLamps(3, 'puffin')).toEqual({
      veh: ['red', 'amber'],
      ped: ['red'],
      beacon: false,
    });
    // A pelican's flashing amber lets traffic go if the crossing is clear; red and amber does not.
    expect(crossingAspect(3, 'pelican')).toBe('green');
    expect(crossingAspect(3, 'toucan')).toBe('red');
  });

  it('flash a zebra beacon once a second, and never stop the traffic', () => {
    const lit = new Set<boolean>();
    for (let s = 0; s < 2; s += 0.1) {
      lit.add(crossingLamps(crossingPhase(s, 3, 'zebra'), 'zebra').beacon);
      expect(crossingAspect(crossingPhase(s, 3, 'zebra'), 'zebra')).toBe('green');
    }
    expect(lit).toEqual(new Set([true, false]));
  });
});

describe('street lights', () => {
  it('stand on every other tile of a straight, on alternate sides', () => {
    const along = [0, 1, 2, 3, 4, 5, 6, 7].map((x) => streetLightSide(x, 5, 0b1010));
    expect(along.filter((s) => s !== null)).toHaveLength(4);
    expect(new Set(along.filter((s) => s !== null))).toEqual(new Set([0, 2]));
    const down = [0, 2, 4, 6].map((y) => streetLightSide(5, y, 0b0101));
    expect(new Set(down)).toEqual(new Set([1, 3]));
    for (const mask of [0b0011, 0b0111, 0b1111, 0b0001, 0])
      expect(streetLightSide(0, 0, mask)).toBeNull();
  });
});

describe('art', () => {
  it('has the road, the furniture for every phase and the Explore models, both ways round', () => {
    for (const kind of KINDS)
      for (const axis of ['x', 'y'] as const) {
        const phases = kind === 'zebra' ? 2 : kind === 'pelican' ? 5 : 4;
        const frames = [
          pedCrossingRoadFrame(kind, axis),
          ...Array.from({ length: phases }, (_, p) => pedCrossingFrame(kind, axis, p)),
        ];
        for (const frame of frames)
          expect(existsSync(`assets/sprites/${frame}@1x.png`), frame).toBe(true);
        for (const frame of [pedCrossingRoadFrame(kind, axis), pedCrossingFrame(kind, axis, null)])
          expect(existsSync(`public/explore/models/${frame}.glb`), frame).toBe(true);
      }
    for (let side = 0; side < 4; side++) {
      expect(existsSync(`assets/sprites/${streetLightFrame(side)}@1x.png`)).toBe(true);
      expect(existsSync(`public/explore/models/${streetLightFrame(side)}.glb`)).toBe(true);
    }
  });

  it('has a tool icon for every crossing', () => {
    const tools: Record<string, TrafficControlId> = {
      zebraCrossing: 'zebra',
      pelicanCrossing: 'pelican',
      puffinCrossing: 'puffin',
      toucanCrossing: 'toucan',
      pegasusCrossing: 'pegasus',
      centralReservation: 'reservation',
    };
    for (const tool of Object.keys(tools))
      expect(existsSync(`assets/icons/${tool}@2x.webp`), tool).toBe(true);
  });
});
