/** Traffic lights and roundabouts in Explore (ADR-0017). */
import { describe, expect, it } from 'vitest';
import { makeRoundaboutPiece, pointOn } from '../../src/explore/paths';
import { cityPlacements } from '../../src/explore/placements';
import { lensLit, signalLensOf } from '../../src/explore/signalLenses';
import {
  facesVehicle,
  flashBrightness,
  SPEED_LIMIT,
  SpeedTrap,
} from '../../src/explore/speedCameras';
import { Traffic, TRAFFIC } from '../../src/explore/traffic';
import {
  islandRadius,
  ringRadius,
  signalAspect,
  signalAxis,
  signalPhase,
} from '../../src/render/signals';
import { TrafficControl } from '../../src/sim/trafficControl';
import { tileIndex, type World } from '../../src/sim/world';
import { cityOf, col, flat, M, paint, row } from './helpers';

/** A crossroads at (15, 10) on busy roads, run by `control`. */
function crossroads(control: TrafficControl): World {
  const world = flat(30, 30, 5);
  paint(world, 'road', [...row(0, 29, 10), ...col(15, 0, 29)]);
  for (let i = 0; i < world.road.length; i++) if (world.road[i]) world.traffic[i] = 220;
  world.trafficControl[tileIndex(world, 15, 10)] = control;
  return world;
}

describe('placements', () => {
  it('draw traffic lights as the signal road with poles over it', () => {
    const world = crossroads(TrafficControl.Lights);
    const here = cityPlacements(cityOf(world).city, 'summer').filter(
      (p) => p.tile === tileIndex(world, 15, 10),
    );
    expect(here.map((p) => p.frame).sort()).toEqual([
      'roads/signals_l1_1x1_m15',
      'roads/trafficlights_l1_1x1_m15',
    ]);
    expect(here.find((p) => p.kind === 'signals')?.solid).toBe(true);
  });

  it('draw a roundabout in place of the plain road', () => {
    const world = crossroads(TrafficControl.Roundabout);
    const here = cityPlacements(cityOf(world).city, 'summer').filter(
      (p) => p.tile === tileIndex(world, 15, 10),
    );
    expect(here.map((p) => p.frame)).toEqual(['roads/roundabout_l1_1x1_m15']);
    // Its island and signs stand in everyone's way.
    expect(here[0]).toMatchObject({ solid: true, walkerOnly: false });
  });

  it('make railways block people only, and leave plain roads open', () => {
    const world = crossroads(TrafficControl.None);
    paint(world, 'rail', row(0, 29, 20));
    paint(world, 'road', col(5, 15, 25));
    const placements = cityPlacements(cityOf(world).city, 'summer');
    const on = (x: number, y: number) =>
      placements.filter((p) => p.tile === tileIndex(world, x, y) && p.kind === 'network');
    expect(on(2, 20)[0]).toMatchObject({ solid: true, walkerOnly: true });
    expect(on(5, 20).find((p) => p.frame.startsWith('rail/crossing'))).toMatchObject({
      solid: true,
      walkerOnly: true,
    });
    expect(on(2, 10)[0]).toMatchObject({ solid: false });
  });

  it('ignore a control left on a tile that is no longer a junction', () => {
    const world = crossroads(TrafficControl.Lights);
    world.road[tileIndex(world, 15, 9)] = 0;
    world.road[tileIndex(world, 15, 11)] = 0;
    const here = cityPlacements(cityOf(world).city, 'summer').filter(
      (p) => p.tile === tileIndex(world, 15, 10),
    );
    expect(here.map((p) => p.frame)).toEqual(['roads/road_l1_1x1_m10']);
  });
});

describe('lenses', () => {
  it('are found from the art material names', () => {
    expect(signalLensOf('custom_signal_red_ns')).toEqual({ colour: 'red', axis: 'ns' });
    expect(signalLensOf('custom_signal_green_ew')).toEqual({ colour: 'green', axis: 'ew' });
    expect(signalLensOf('custom_signal_housing')).toBeNull();
  });

  it('light one lamp per approach in every phase', () => {
    for (const phase of [0, 1, 2, 3] as const)
      for (const axis of ['ns', 'ew'] as const) {
        const lit = (['red', 'amber', 'green'] as const).filter((colour) =>
          lensLit({ colour, axis }, phase),
        );
        expect(lit).toHaveLength(1);
      }
  });
});

describe('the path round a roundabout', () => {
  const W = 30;
  const tile = 10 * W + 15;
  const cx = 15.5 * M;
  const cz = 10.5 * M;

  it('enters and leaves in the left-hand lanes and keeps clear of the island', () => {
    for (let from = 0; from < 4; from++)
      for (let to = 0; to < 4; to++) {
        const piece = makeRoundaboutPiece(
          W,
          tile,
          from,
          to,
          TRAFFIC.lane,
          cx,
          cz,
          ringRadius(15) * M,
        );
        for (let s = 0; s <= piece.length; s += 0.25) {
          const p = pointOn(piece, s);
          expect(Math.hypot(p.x - cx, p.z - cz)).toBeGreaterThan((islandRadius(15) + 0.03) * M);
        }
        const start = pointOn(piece, 0);
        const end = pointOn(piece, piece.length);
        // Both ends on the tile's edge.
        const onEdge = (q: { x: number; z: number }): boolean =>
          Math.abs(Math.abs(q.x - cx) - M / 2) < 1e-6 ||
          Math.abs(Math.abs(q.z - cz) - M / 2) < 1e-6;
        expect(onEdge(start) && onEdge(end)).toBe(true);
      }
  });

  it('goes round clockwise seen from above (keeping the island on the right)', () => {
    // In from the south (side 2), out to the north (side 0).
    const piece = makeRoundaboutPiece(W, tile, 2, 0, TRAFFIC.lane, cx, cz, ringRadius(15) * M);
    let turn = 0;
    let last: number | null = null;
    for (let s = 0; s <= piece.length; s += 0.5) {
      const p = pointOn(piece, s);
      const a = Math.atan2(p.z - cz, p.x - cx);
      if (last !== null) {
        let d = a - last;
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        turn += d;
      }
      last = a;
    }
    // Increasing atan2(z, x) is clockwise with north up; south to north is about half a turn.
    expect(turn).toBeGreaterThan(Math.PI * 0.6);
  });
});

describe('traffic', () => {
  it('never crosses the stop line on a light long red', () => {
    const world = crossroads(TrafficControl.Lights);
    const t = cityOf(world);
    const junction = tileIndex(world, 15, 10);
    const traffic = new Traffic(t.city, 3);
    /** Whether each vehicle's front was over the stop line last frame. */
    const over = new Map<number, boolean>();
    let crossed = 0;
    for (let k = 0; k < 60 * 90; k++) {
      traffic.update(1 / 60, 15.5 * M, 10.5 * M, []);
      for (const v of traffic.vehicles) {
        const now = v.piece.tile === junction && v.s + v.length / 2 > TRAFFIC.stopLine;
        if (now && over.get(v.id) === false) {
          crossed += 1;
          // A vehicle may still cross on the amber as it turns red (or have appeared too close to
          // stop), but none crosses on a light that has been red long enough to stop for.
          const axis = signalAxis(v.piece.from);
          const red = (s: number): boolean =>
            signalAspect(signalPhase(s, junction), axis) === 'red';
          expect(red(traffic.clock) && red(traffic.clock - 2) && k > 120).toBe(false);
        }
        over.set(v.id, now);
      }
    }
    expect(crossed).toBeGreaterThan(3);
  });

  it('drives round a roundabout clear of the island', () => {
    const world = crossroads(TrafficControl.Roundabout);
    const t = cityOf(world);
    const junction = tileIndex(world, 15, 10);
    const traffic = new Traffic(t.city, 4);
    let on = 0;
    for (let k = 0; k < 60 * 60; k++) {
      traffic.update(1 / 60, 15.5 * M, 10.5 * M, []);
      for (const v of traffic.vehicles) {
        if (v.piece.tile !== junction) continue;
        on += 1;
        expect(Math.hypot(v.x - 15.5 * M, v.z - 10.5 * M)).toBeGreaterThan(
          islandRadius(15) * M + v.width / 2 - 0.2,
        );
      }
    }
    expect(on).toBeGreaterThan(0);
  });
});

describe('speed cameras', () => {
  it('stand over straight roads', () => {
    const world = crossroads(TrafficControl.None);
    world.trafficControl[tileIndex(world, 5, 10)] = TrafficControl.SpeedCamera;
    world.trafficControl[tileIndex(world, 15, 4)] = TrafficControl.SpeedCamera;
    const placements = cityPlacements(cityOf(world).city, 'summer');
    const frame = (x: number, y: number) =>
      placements.filter((p) => p.tile === tileIndex(world, x, y)).map((p) => p.frame);
    expect(frame(5, 10)).toEqual(['roads/road_l1_1x1_m10', 'roads/speedcamera_l1_1x1_x']);
    expect(frame(15, 4)).toEqual(['roads/road_l1_1x1_m05', 'roads/speedcamera_l1_1x1_y']);
  });

  it('park their vans beside straight roads, as cameras the flashes are found in', () => {
    const world = crossroads(TrafficControl.None);
    world.trafficControl[tileIndex(world, 5, 10)] = TrafficControl.SpeedCameraVan;
    const here = cityPlacements(cityOf(world).city, 'summer').filter(
      (p) => p.tile === tileIndex(world, 5, 10),
    );
    expect(here.map((p) => [p.frame, p.kind])).toEqual([
      ['roads/road_l1_1x1_m10', 'network'],
      ['roads/speedcameravan_l1_1x1_x', 'camera'],
    ]);
  });

  it('catch a vehicle passing above 30 mph once, and not one within the limit', () => {
    const tile = 10 * 30 + 5;
    const trap = new SpeedTrap([tile], 30);
    const at = (x: number, speed: number, id = 1) => ({
      id,
      x,
      z: 10.5 * M,
      yaw: Math.PI / 2,
      speed,
    });
    expect(trap.check([at(4.5 * M, 20)])).toHaveLength(0);
    expect(trap.check([at(5.2 * M, 20), at(5.4 * M, SPEED_LIMIT - 0.5, 2)])).toHaveLength(1);
    expect(trap.check([at(5.6 * M, 20)])).toHaveLength(0);
    expect(trap.check([at(6.5 * M, 20)])).toHaveLength(0);
    // Back again: caught again.
    expect(trap.check([at(5.5 * M, -20)])).toHaveLength(1);
    expect(SPEED_LIMIT).toBeCloseTo(13.41, 2);
  });

  it('flash the camera facing the vehicle, twice', () => {
    // Heading east (+x), keeping left: the camera on the north side (smaller z) faces it.
    expect(facesVehicle(50, 40, 50, 45, Math.PI / 2)).toBe(true);
    expect(facesVehicle(50, 50, 50, 45, Math.PI / 2)).toBe(false);
    expect(facesVehicle(50, 50, 50, 45, -Math.PI / 2)).toBe(true);
    const lit = [0, 0.05, 0.15, 0.3, 0.33, 0.45, 1].map((t) => flashBrightness(t, false));
    expect(lit).toEqual([1, 1, 0, 1, 1, 0, 0]);
    expect(flashBrightness(0.2, true)).toBeGreaterThan(0);
    expect(flashBrightness(1, true)).toBe(0);
  });
});
