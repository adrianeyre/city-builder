/** Flying (planes and helicopters) on small hand-built maps. */
import { describe, expect, it } from 'vitest';
import { createVehicle } from '../../src/explore/driving';
import {
  AIRCRAFT_SPECS,
  CEILING,
  NO_FLY,
  aircraftType,
  altitude,
  canLeave,
  createFlight,
  stepFlight,
  type AircraftSpec,
  type FlightState,
  type FlyInput,
  type FlyWorld,
} from '../../src/explore/flying';
import { FixedStep } from '../../src/explore/walker';
import { boxFootprint, cityOf, flat, M, type TestCity } from './helpers';

function flyWorld(t: TestCity): FlyWorld {
  return { ...t.move, heightAt: (x, z) => t.obstacles.heightAt(x, z) };
}

function fly(
  w: FlyWorld,
  f: FlightState,
  spec: AircraftSpec,
  input: FlyInput,
  seconds: number,
  each?: (f: FlightState) => void,
): FlightState {
  const clock = new FixedStep();
  for (let k = 0; k < Math.round(seconds * 60); k++)
    clock.advance(1 / 60, (dt) => {
      stepFlight(f, input, w, spec, dt);
      each?.(f);
    });
  return f;
}

function aircraftAt(t: TestCity, x: number, z: number, yaw: number): FlightState {
  return createFlight(createVehicle(x, z, yaw, t.move));
}

const LIGHT = AIRCRAFT_SPECS.light;
const HELI = AIRCRAFT_SPECS.helicopter;

describe('aircraft models', () => {
  it('knows which fleet models fly', () => {
    expect(aircraftType('airliner-blue')).toBe('airliner');
    expect(aircraftType('aircraft-light-white')).toBe('light');
    expect(aircraftType('heli-police')).toBe('helicopter');
    expect(aircraftType('car-hatch-red')).toBeNull();
  });
});

describe('planes', () => {
  it('takes off down a long straight once fast enough with the nose raised, and climbs', () => {
    const t = cityOf(flat(48, 8));
    const w = flyWorld(t);
    const f = aircraftAt(t, 3 * M, 4 * M, Math.PI / 2);
    fly(w, f, LIGHT, { ...NO_FLY, lever: 1 }, 3);
    expect(f.throttle).toBeGreaterThan(0.9);
    expect(f.airborne).toBe(false);
    let lifted = -1;
    fly(w, f, LIGHT, { ...NO_FLY, pitch: 1 }, 25, (s) => {
      if (s.airborne && lifted < 0) lifted = s.x;
    });
    expect(lifted).toBeGreaterThan(0);
    expect(f.airborne).toBe(true);
    expect(altitude(f, w)).toBeGreaterThan(20);
    expect(f.crashed).toBe(false);
  });

  it('cannot lift off below its rotate speed', () => {
    const t = cityOf(flat(48, 8));
    const w = flyWorld(t);
    const f = aircraftAt(t, 3 * M, 4 * M, Math.PI / 2);
    fly(w, f, LIGHT, { ...NO_FLY, lever: 0.2, pitch: 1 }, 2);
    expect(f.speed).toBeLessThan(LIGHT.rotate);
    expect(f.airborne).toBe(false);
  });

  it('banking turns it, and it stays inside the map', () => {
    const t = cityOf(flat(40));
    const w = flyWorld(t);
    const f = aircraftAt(t, 20 * M, 20 * M, 0);
    Object.assign(f, { airborne: true, y: 120, speed: 45, throttle: 0.8 });
    const yaw0 = f.yaw;
    fly(w, f, LIGHT, { ...NO_FLY, roll: 0.5 }, 1.5);
    expect(f.yaw).toBeLessThan(yaw0 - 0.2);
    // Straight on for a long time: still on the map.
    fly(w, f, LIGHT, { ...NO_FLY, roll: 0 }, 90);
    expect(f.x).toBeGreaterThan(0);
    expect(f.z).toBeGreaterThan(0);
    expect(f.x).toBeLessThan(40 * M);
    expect(f.z).toBeLessThan(40 * M);
  });

  it('never flies higher than the ceiling', () => {
    const t = cityOf(flat(40));
    const w = flyWorld(t);
    const f = aircraftAt(t, 20 * M, 20 * M, 0);
    Object.assign(f, { airborne: true, y: CEILING - 10, speed: 60, throttle: 1 });
    fly(w, f, LIGHT, { ...NO_FLY, pitch: 1 }, 10);
    expect(f.y).toBeLessThanOrEqual(CEILING + 0.01);
  });

  it('flying into a Building is a crash: it goes back to where it last stood', () => {
    const t = cityOf(flat(40));
    t.obstacles.addFootprint({
      footprint: boxFootprint(M, 6 * M, 60),
      x: 26 * M,
      z: 17 * M,
      ground: 0,
      yaw: 0,
    });
    const w = flyWorld(t);
    const f = aircraftAt(t, 20 * M, 20 * M, Math.PI / 2);
    const start = { ...f.safe };
    Object.assign(f, { airborne: true, y: 25, speed: 40, throttle: 0.6 });
    let crashed = false;
    fly(w, f, LIGHT, NO_FLY, 5, (s) => (crashed ||= s.crashed));
    expect(crashed).toBe(true);
    expect(f.x).toBeCloseTo(start.x);
    expect(f.airborne).toBe(false);
    expect(f.speed).toBe(0);
  });

  it('lands when it touches down gently, and crashes when it dives in', () => {
    const t = cityOf(flat(60, 10));
    const w = flyWorld(t);
    const gentle = aircraftAt(t, 5 * M, 5 * M, Math.PI / 2);
    Object.assign(gentle, {
      airborne: true,
      y: 6,
      speed: 30,
      throttle: 0.15,
      pitch: -0.04,
      vy: -1.5,
    });
    let crashed = false;
    fly(w, gentle, LIGHT, NO_FLY, 6, (s) => (crashed ||= s.crashed));
    expect(crashed).toBe(false);
    expect(gentle.airborne).toBe(false);
    expect(gentle.x).toBeGreaterThan(5 * M + 20);

    const steep = aircraftAt(t, 5 * M, 5 * M, Math.PI / 2);
    Object.assign(steep, { airborne: true, y: 40, speed: 55, throttle: 1, pitch: -0.6 });
    crashed = false;
    fly(w, steep, LIGHT, NO_FLY, 6, (s) => (crashed ||= s.crashed));
    expect(crashed).toBe(true);
  });

  it('reverses slowly from idle, and the player can only leave it when stopped on the ground', () => {
    const t = cityOf(flat(20));
    const w = flyWorld(t);
    const f = aircraftAt(t, 10 * M, 10 * M, 0);
    const z0 = f.z;
    fly(w, f, LIGHT, { ...NO_FLY, lever: -1 }, 2);
    expect(f.speed).toBeLessThan(-1);
    expect(f.speed).toBeGreaterThanOrEqual(-3);
    // It really rolls backwards (facing +z), not just creeps.
    expect(z0 - f.z).toBeGreaterThan(1);
    fly(w, f, LIGHT, NO_FLY, 3);
    expect(canLeave(f)).toBe(true);
    f.airborne = true;
    expect(canLeave(f)).toBe(false);
  });
});

describe('helicopters', () => {
  it('waits for its rotor, then lifts straight off and hovers', () => {
    const t = cityOf(flat(20));
    const w = flyWorld(t);
    const f = aircraftAt(t, 10 * M, 10 * M, 0);
    fly(w, f, HELI, { ...NO_FLY, lift: 1 }, 1);
    expect(f.airborne).toBe(false);
    fly(w, f, HELI, { ...NO_FLY, lift: 1 }, 8);
    expect(f.airborne).toBe(true);
    const y = f.y;
    expect(y).toBeGreaterThan(15);
    expect(Math.hypot(f.x - 10 * M, f.z - 10 * M)).toBeLessThan(0.5);
    fly(w, f, HELI, NO_FLY, 3);
    expect(Math.abs(f.y - y)).toBeLessThan(5);
  });

  it('flies forwards and turns on the spot', () => {
    const t = cityOf(flat(30));
    const w = flyWorld(t);
    const f = aircraftAt(t, 15 * M, 15 * M, 0);
    Object.assign(f, { rotor: 1, airborne: true, y: 40 });
    fly(w, f, HELI, { ...NO_FLY, forward: 1 }, 6);
    expect(f.z - 15 * M).toBeGreaterThan(80);
    expect(f.pitch).toBeLessThan(0);
    const yaw = f.yaw;
    fly(w, f, HELI, { ...NO_FLY, turn: 1 }, 1);
    expect(f.yaw).toBeLessThan(yaw - 0.8);
  });

  it('stops against a tall Building instead of crashing, and can land on a flat roof', () => {
    const t = cityOf(flat(30));
    t.obstacles.addFootprint({
      footprint: boxFootprint(3 * M, 3 * M, 30),
      x: 14 * M,
      z: 18 * M,
      ground: 0,
      yaw: 0,
    });
    const w = flyWorld(t);
    const f = aircraftAt(t, 15.5 * M, 12 * M, 0);
    Object.assign(f, { rotor: 1, airborne: true, y: 20 });
    let crashed = false;
    fly(w, f, HELI, { ...NO_FLY, forward: 1 }, 8, (s) => (crashed ||= s.crashed));
    expect(crashed).toBe(false);
    expect(f.z).toBeLessThan(18 * M);
    // Up over the roof, forward onto it, then down.
    fly(w, f, HELI, { ...NO_FLY, lift: 1 }, 4);
    fly(w, f, HELI, { ...NO_FLY, forward: 0.3 }, 2.5);
    fly(w, f, HELI, { ...NO_FLY, lift: -1 }, 10);
    expect(f.airborne).toBe(false);
    expect(f.y).toBeGreaterThan(29);
  });
});
