/**
 * Rides in Explore (`rides.ts`): the observation wheel carries its capsules round and the rider
 * for one turn; the carousel turns its horses; the drop tower rises and drops; the coaster's train
 * runs its lap and stops in the station; the helter-skelter takes the rider up and down the slide.
 * The real rides come from the shipped manifest, so the art's ride data is checked too.
 */
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { parseManifest, type RideSpec } from '../../src/explore/manifest';
import {
  CarouselRide,
  COASTER,
  CoasterRide,
  createRide,
  DROP,
  DropRide,
  SlideRide,
  WheelRide,
} from '../../src/explore/rides';
import { placedRides, rideFrames } from '../../src/explore/scene/rides';
import type { Placement } from '../../src/explore/placements';

const manifest = parseManifest(
  JSON.parse(readFileSync(new URL('../../public/explore/manifest.json', import.meta.url), 'utf8')),
);

function rideOf<K extends RideSpec['kind']>(
  frame: string,
  kind: K,
): Extract<RideSpec, { kind: K }> {
  const r = manifest.models.get(frame)?.rides?.find((x) => x.kind === kind);
  if (!r) throw new Error(`no ${kind} at ${frame}`);
  return r as Extract<RideSpec, { kind: K }>;
}

/** Runs a ride for `seconds` in steps of `dt`, calling `each` after every step. */
function run(ride: { update(dt: number): void }, seconds: number, each?: () => void, dt = 1 / 60) {
  for (let t = 0; t < seconds; t += dt) {
    ride.update(dt);
    each?.();
  }
}

describe('the shipped rides', () => {
  it('the funfair has a coaster, a carousel, a drop tower and a helter-skelter, the wheel its wheel', () => {
    const kinds = manifest.models.get('buildings/funfair_l1_4x4_a')?.rides?.map((r) => r.kind);
    expect(kinds?.sort()).toEqual(['carousel', 'coaster', 'drop', 'slide']);
    expect(manifest.models.get('buildings/observationwheel_l1_4x4_a')?.rides?.[0]?.kind).toBe(
      'wheel',
    );
  });

  it('every ride part is a model in the manifest', () => {
    const specs = [...manifest.models.values()].flatMap((e) => e.rides ?? []);
    for (const f of rideFrames(specs)) expect(manifest.models.has(f), f).toBe(true);
  });

  it('places each ride at its Building, turned with it', () => {
    const entry = manifest.models.get('buildings/observationwheel_l1_4x4_a')!;
    const p: Placement = {
      frame: 'buildings/observationwheel_l1_4x4_a',
      kind: 'building',
      x: 100,
      y: 0,
      z: 200,
      yaw: Math.PI / 2,
      sx: 0,
      sz: 0,
      sy: 1,
      scale: 1,
      pivot: [26, 26],
      tile: 1,
      solid: true,
      walkerOnly: false,
    };
    const [r] = placedRides([p], new Map([[p.frame, entry]]));
    expect(r).toBeDefined();
    // The hub (at the footprint's middle) lands on the placement's point.
    const hub = new Vector3(26, 21.9, 26).applyMatrix4(r!.matrix);
    expect(hub.x).toBeCloseTo(100, 3);
    expect(hub.z).toBeCloseTo(200, 3);
    expect(new Vector3(0, 0, 1).applyQuaternion(r!.turn).x).toBeCloseTo(1, 5);
  });
});

describe('observation wheel', () => {
  const spec = rideOf('buildings/observationwheel_l1_4x4_a', 'wheel');

  it('carries its capsules round level, the rim turning about the hub', () => {
    const w = new WheelRide(spec);
    expect(w.parts()).toHaveLength(1 + spec.cabs);
    const bottom = w.pivotOf(0);
    expect(bottom.y).toBeCloseTo(spec.pivot[1], 3);
    run(w, spec.period / 4);
    // A quarter turn later the bottom capsule is level with the hub, out to the side.
    const side = w.pivotOf(0);
    expect(side.y).toBeCloseTo(spec.hub[1], 0);
    expect(Math.abs(side.x - spec.hub[0])).toBeCloseTo(spec.radius, 0);
    // Capsules only move (they hang level); the rim's part turns.
    const [rim, cab] = w.parts();
    const e = cab!.matrix.elements;
    expect([e[0], e[5], e[10]]).toEqual([1, 1, 1]);
    expect(rim!.matrix.elements[0]).not.toBeCloseTo(1, 3);
  });

  it('takes the rider round once, from the platform back to it, and only then lets them off', () => {
    const w = new WheelRide(spec);
    expect(w.board()).toBe(true);
    const start = w.rider()!.at.y;
    let top = start;
    run(w, spec.period * 0.5, () => {
      top = Math.max(top, w.rider()!.at.y);
    });
    const leaveMidway = w.canLeave();
    run(w, spec.period * 0.55);
    expect(w.done).toBe(true);
    expect(leaveMidway).toBe(false);
    expect(top - start).toBeGreaterThan(spec.radius * 1.9);
  });
});

describe('carousel', () => {
  const spec = rideOf('buildings/funfair_l1_4x4_a', 'carousel');

  it('carries the rider round on a horse at the same distance from the middle, facing on', () => {
    const c = new CarouselRide(spec);
    expect(c.board(new Vector3(spec.board[0], spec.board[1], spec.board[2]))).toBe(true);
    const r0 = c.rider()!;
    const radius = Math.hypot(r0.at.x - spec.centre[0], r0.at.z - spec.centre[2]);
    const fwd0 = new Vector3(0, 0, 1).applyQuaternion(r0.turn);
    run(c, 1);
    const r1 = c.rider()!;
    expect(Math.hypot(r1.at.x - spec.centre[0], r1.at.z - spec.centre[2])).toBeCloseTo(radius, 5);
    // It moved the way the horse faces.
    const moved = r1.at.clone().sub(r0.at);
    expect(moved.dot(fwd0)).toBeGreaterThan(0);
    expect(c.canLeave()).toBe(true);
  });
});

describe('drop tower', () => {
  const spec = rideOf('buildings/funfair_l1_4x4_a', 'drop');

  it('waits at the bottom, rises to the top, drops and stops at the bottom again', () => {
    const d = new DropRide(spec);
    expect(d.canBoard()).toBe(true);
    expect(d.board(new Vector3(spec.board[0], 0, spec.board[2]))).toBe(true);
    let top = -Infinity;
    let fastest = 0;
    let lastY = d.rider()!.at.y;
    run(d, DROP.wait + DROP.rise + DROP.hold + 8, () => {
      const y = d.rider()!.at.y;
      top = Math.max(top, y);
      fastest = Math.max(fastest, (lastY - y) * 60);
      lastY = y;
    });
    expect(top).toBeGreaterThan(spec.high[1] - 1.5);
    expect(fastest).toBeGreaterThan(15);
    expect(d.done).toBe(true);
    expect(d.y).toBeCloseTo(spec.low[1], 3);
    expect(d.canLeave()).toBe(true);
  });

  it('cannot be boarded while it is up the mast', () => {
    const d = new DropRide(spec);
    run(d, DROP.wait + 2);
    expect(d.phase).toBe('rise');
    expect(d.canBoard()).toBe(false);
  });
});

describe('roller coaster', () => {
  const spec = rideOf('buildings/funfair_l1_4x4_a', 'coaster');

  it('the train runs the whole lap, through the loop, and stops back in the station', () => {
    const c = new CoasterRide(spec);
    expect(c.board()).toBe(true);
    const start = c.s;
    let slowest = Infinity;
    let fastest = 0;
    let upsideDown = false;
    let t = 0;
    while (!c.done && t < 180) {
      c.update(1 / 60);
      t += 1 / 60;
      if (c.phase === 'run' && t > COASTER.wait + 25) slowest = Math.min(slowest, c.speed);
      fastest = Math.max(fastest, c.speed);
      if (c.rider()!.turn && new Vector3(0, 1, 0).applyQuaternion(c.rider()!.turn).y < -0.5)
        upsideDown = true;
    }
    expect(c.done).toBe(true);
    expect(c.s).toBeCloseTo(start, 3);
    expect(fastest).toBeGreaterThan(12);
    expect(upsideDown).toBe(true);
    expect(t).toBeLessThan(120);
    expect(c.canLeave()).toBe(true);
  });

  it('the cars follow one another along the rails, the front car at the nose', () => {
    const c = new CoasterRide(spec);
    const parts = c.parts();
    expect(parts).toHaveLength(spec.cars);
    expect(parts[0]!.frame).toBe(spec.parts['nose']);
    // At rest the front car stands where it was modelled.
    const nose = new Vector3(...spec.nose).applyMatrix4(parts[0]!.matrix);
    expect(nose.distanceTo(new Vector3(...spec.nose))).toBeLessThan(0.8);
  });
});

describe('helter-skelter', () => {
  const spec = rideOf('buildings/funfair_l1_4x4_a', 'slide');

  it('climbs the tower out of sight, then slides round and down to the bottom', () => {
    const s = new SlideRide(spec);
    expect(s.board()).toBe(true);
    expect(s.rider()!.hidden).toBe(true);
    let t = 0;
    let turned = 0;
    let lastYaw: number | null = null;
    while (!s.done && t < 60) {
      s.update(1 / 60);
      t += 1 / 60;
      const r = s.rider()!;
      if (!r.hidden) {
        const f = new Vector3(0, 0, 1).applyQuaternion(r.turn);
        const yaw = Math.atan2(f.x, f.z);
        if (lastYaw !== null)
          turned += Math.abs(Math.atan2(Math.sin(yaw - lastYaw), Math.cos(yaw - lastYaw)));
        lastYaw = yaw;
      }
    }
    expect(s.done).toBe(true);
    expect(t).toBeLessThan(25);
    // Round the tower more than twice on the way down, ending near the ground.
    expect(turned).toBeGreaterThan(Math.PI * 4);
    expect(s.rider()!.at.y).toBeLessThan(1.5);
    expect(s.exitPoint().y).toBeLessThan(1.5);
  });
});

describe('createRide', () => {
  it('makes the right ride for each kind', () => {
    for (const r of manifest.models.get('buildings/funfair_l1_4x4_a')!.rides!)
      expect(createRide(r).spec.kind).toBe(r.kind);
  });
});
