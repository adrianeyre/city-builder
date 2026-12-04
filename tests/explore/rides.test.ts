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
  MAT_FRAME,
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

  it('boarded while it is up the mast, waits at the foot and gets on when it is back down', () => {
    const d = new DropRide(spec);
    run(d, DROP.wait + 2);
    expect(d.phase).toBe('rise');
    expect(d.canBoard()).toBe(true);
    expect(d.board(new Vector3(spec.board[0], 0, spec.board[2]))).toBe(true);
    expect(d.canBoard()).toBe(false);
    expect(d.label).toMatch(/Waiting/);
    expect(d.canLeave()).toBe(true);
    // Standing at the foot of the mast while the gondola is up it.
    expect(d.rider()!.seat).toBeNull();
    expect(d.rider()!.at.y).toBeCloseTo(spec.board[1], 5);
    // Round to the bottom again: on, and the next go takes them up and down.
    run(d, DROP.rise + DROP.hold + 8);
    expect(d.phase).toBe('wait');
    expect(d.rider()!.seat).not.toBeNull();
    let top = -Infinity;
    run(d, DROP.wait + DROP.rise + DROP.hold + 8, () => {
      top = Math.max(top, d.rider()!.at.y);
    });
    expect(top).toBeGreaterThan(spec.high[1] - 1.5);
    expect(d.done).toBe(true);
  });

  it('the queue can be left before the gondola comes back', () => {
    const d = new DropRide(spec);
    run(d, DROP.wait + 2);
    d.board(new Vector3(spec.board[0], 0, spec.board[2]));
    d.leave();
    expect(d.rider()).toBeNull();
    expect(d.canBoard()).toBe(true);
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

describe('roller coaster queue and seats', () => {
  const spec = rideOf('buildings/funfair_l1_4x4_a', 'coaster');

  it('lets the Explorer queue while the train is out, and seats them when it comes back', () => {
    const c = new CoasterRide(spec);
    // Wait for it to leave the station.
    while (c.phase === 'wait') c.update(1 / 30);
    expect(c.canBoard()).toBe(true);
    expect(c.board()).toBe(true);
    expect(c.label).toMatch(/Waiting/);
    expect(c.rider()!.seat).toBeNull();
    let t = 0;
    while (c.label.startsWith('Waiting') && t < 60) {
      c.update(1 / 30);
      t += 1 / 30;
    }
    // Hurried back for them: well under a whole lap's time.
    expect(t).toBeLessThan(30);
    expect(c.rider()!.seat).not.toBeNull();
    // Then off on the next lap with them aboard.
    const stopped = (): boolean => c.phase === 'wait';
    while (stopped() && t < 90) {
      c.update(1 / 30);
      t += 1 / 30;
    }
    expect(stopped()).toBe(false);
  });

  it('seats four to a car, two by two, above the rails and facing along them', () => {
    const c = new CoasterRide(spec);
    expect(c.seats).toBe(spec.cars * 4);
    const { p, t } = c.carFrame(1);
    const seats = [0, 1, 2, 3].map((k) => c.seat(1, k));
    for (const s of seats) {
      expect(s.at.y - p.y).toBeGreaterThan(0.5);
      expect(new Vector3(0, 0, 1).applyQuaternion(s.turn).dot(t)).toBeGreaterThan(0.99);
    }
    // Side by side across the car, and one row behind the other.
    expect(seats[0]!.at.distanceTo(seats[1]!.at)).toBeCloseTo(0.52, 1);
    expect(seats[0]!.at.clone().sub(seats[2]!.at).dot(t)).toBeGreaterThan(0.6);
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

  it('banks the rider into the curve round the tower, leant back on a mat', () => {
    const s = new SlideRide(spec);
    s.board();
    let banked = 0;
    let mats = 0;
    while (!s.done) {
      s.update(1 / 60);
      if (s.phase !== 'slide') continue;
      const r = s.rider()!;
      const up = new Vector3(0, 1, 0).applyQuaternion(r.turn);
      banked = Math.max(banked, Math.acos(Math.min(1, up.y)));
      mats = Math.max(mats, s.parts().filter((p) => p.frame === MAT_FRAME).length);
    }
    expect(banked).toBeGreaterThan(0.2);
    expect(banked).toBeLessThan(1.2);
    expect(mats).toBeGreaterThanOrEqual(1);
  });

  it('sends other people up and down it, one after another and never into each other', () => {
    const s = new SlideRide(spec, 3);
    let most = 0;
    let closest = Infinity;
    for (let t = 0; t < 120; t += 1 / 30) {
      s.update(1 / 30);
      const on = s.others.filter((o) => o.phase === 'slide' && o.s < s.track.length);
      most = Math.max(most, on.length);
      for (const a of on)
        for (const b of on) if (a !== b) closest = Math.min(closest, Math.abs(a.s - b.s));
    }
    expect(most).toBeGreaterThanOrEqual(1);
    expect(closest).toBeGreaterThan(1.5);
    expect(s.sliders().every((x) => x.at.y > -0.5)).toBe(true);
  });
});

describe('createRide', () => {
  it('makes the right ride for each kind', () => {
    for (const r of manifest.models.get('buildings/funfair_l1_4x4_a')!.rides!)
      expect(createRide(r).spec.kind).toBe(r.kind);
  });
});
