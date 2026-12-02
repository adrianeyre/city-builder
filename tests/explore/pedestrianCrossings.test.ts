/** British crossings, central reservations and street lights in Explore (ADR-0018). */
import { describe, expect, it } from 'vitest';
import { cityPlacements, crossingTiles } from '../../src/explore/placements';
import { lampState, lensLit, signalLensOf } from '../../src/explore/signalLenses';
import { Traffic, TRACTOR_SPEED, TRAFFIC_MODELS } from '../../src/explore/traffic';
import {
  CROSSING_STOP_LINE,
  crossingAspect,
  crossingPhase,
  streetLightSide,
} from '../../src/render/signals';
import { TrafficControl } from '../../src/sim/trafficControl';
import { tileIndex, type World } from '../../src/sim/world';
import { cityOf, col, flat, M, paint, row } from './helpers';

/** A long east-west road at y = 10 and a north-south one at x = 15, busy, with `control` at (8, 10). */
function street(control: TrafficControl): World {
  const world = flat(30, 30, 5);
  paint(world, 'road', [...row(0, 29, 10), ...col(15, 0, 29)]);
  for (let i = 0; i < world.road.length; i++) if (world.road[i]) world.traffic[i] = 220;
  world.trafficControl[tileIndex(world, 8, 10)] = control;
  return world;
}

const framesAt = (world: World, x: number, y: number): string[] =>
  cityPlacements(cityOf(world).city, 'summer')
    .filter((p) => p.tile === tileIndex(world, x, y))
    .map((p) => p.frame);

describe('placements', () => {
  it('draw a crossing as its own road with its signals or beacons over it', () => {
    expect(framesAt(street(TrafficControl.Zebra), 8, 10)).toEqual([
      'roads/zebraroad_l1_1x1_x',
      'roads/zebra_l1_1x1_x',
    ]);
    const world = street(TrafficControl.None);
    world.trafficControl[tileIndex(world, 15, 4)] = TrafficControl.Reservation;
    expect(framesAt(world, 15, 4)).toEqual([
      'roads/reservationroad_l1_1x1_y',
      'roads/reservation_l1_1x1_y',
    ]);
    expect(crossingTiles(cityOf(world).city)).toEqual(
      new Map([[tileIndex(world, 15, 4), 'reservation']]),
    );
  });

  it('put a street light on every other plain straight, where the map draws one', () => {
    const world = street(TrafficControl.None);
    let lights = 0;
    for (let x = 0; x < 30; x++) {
      const side = x === 15 ? null : streetLightSide(x, 10, 0b1010);
      const frames = framesAt(world, x, 10).filter((f) => f.startsWith('roads/streetlight'));
      if (side === null || x === 0 || x === 29) continue;
      expect(frames, `x ${x}`).toEqual([`roads/streetlight_l1_1x1_${'nesw'[side]}`]);
      lights += 1;
    }
    expect(lights).toBeGreaterThan(10);
    // Not on a crossing's tile.
    const crossing = street(TrafficControl.Puffin);
    expect(framesAt(crossing, 8, 10).some((f) => f.startsWith('roads/streetlight'))).toBe(false);
  });
});

describe('lenses', () => {
  it('are found from the art material names', () => {
    expect(signalLensOf('custom_xsig_amber')).toEqual({ colour: 'amber', axis: 'veh' });
    expect(signalLensOf('custom_xped_green')).toEqual({ colour: 'green', axis: 'ped' });
    expect(signalLensOf('custom_belisha_globe')).toEqual({ colour: 'amber', axis: 'beacon' });
    expect(signalLensOf('custom_xsig_lit_red')).toBeNull();
    expect(signalLensOf('custom_bollard_lit')).toBeNull();
  });

  it('light for the crossing phase', () => {
    const at = (s: number) => lampState(s, 3, 'puffin');
    const state = [0, 13, 16, 22].map(at);
    for (const s of state) {
      const vehGreen = lensLit({ colour: 'green', axis: 'veh' }, s, 'puffin');
      const pedGreen = lensLit({ colour: 'green', axis: 'ped' }, s, 'puffin');
      expect(vehGreen && pedGreen).toBe(false);
    }
    const beacons = new Set(
      [0, 0.6].map((s) =>
        lensLit({ colour: 'amber', axis: 'beacon' }, lampState(s, 0, 'zebra'), 'zebra'),
      ),
    );
    expect(beacons.size).toBe(2);
  });
});

describe('traffic', () => {
  it("never crosses a signalled crossing's stop line on a long red", () => {
    const world = street(TrafficControl.Pelican);
    const t = cityOf(world);
    const tile = tileIndex(world, 8, 10);
    const traffic = new Traffic(t.city, 5);
    const stop = CROSSING_STOP_LINE * M;
    const over = new Map<number, boolean>();
    let crossed = 0;
    for (let k = 0; k < 60 * 120; k++) {
      traffic.update(1 / 60, 8.5 * M, 10.5 * M, []);
      for (const v of traffic.vehicles) {
        const now = v.piece.tile === tile && v.s + v.length / 2 > stop;
        if (now && over.get(v.id) === false) {
          crossed += 1;
          const red = (s: number): boolean =>
            crossingAspect(crossingPhase(s, tile, 'pelican'), 'pelican') === 'red';
          expect(red(traffic.clock) && red(traffic.clock - 2) && k > 120).toBe(false);
        }
        over.set(v.id, now);
      }
    }
    expect(crossed).toBeGreaterThan(3);
  });

  it('carries the three tractors, kept slow', () => {
    const tractors = TRAFFIC_MODELS.filter((m) => m.kind === 'tractor').map((m) => m.model);
    expect(tractors).toEqual(['tractor-red', 'tractor-blue', 'tractor-vintage-grey']);
    expect(TRACTOR_SPEED).toBeLessThan(13.5);
  });
});
