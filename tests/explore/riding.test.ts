/**
 * The Explorer on a bicycle or a motorbike sits on the model's own seat: hips on the saddle, hands
 * on the grips, feet on the pedals or pegs, and stays there as the vehicle pitches and rolls.
 */
import { Euler, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DEFAULT_BUILD } from '../../src/explore/scene/figure';
import { rideFor, ridePose, riderPlacement, twoBone } from '../../src/explore/riding';

describe('seats measured from each model', () => {
  it('sits on a BMX lower than on a road bike, and on a dirt bike higher than on a cafe racer', () => {
    expect(rideFor('bicycle-bmx')!.hip[1]).toBeLessThan(rideFor('bicycle-red')!.hip[1] - 0.15);
    expect(rideFor('moto-dirt-yellow')!.hip[1]).toBeGreaterThan(
      rideFor('moto-cafe-silver-parked')!.hip[1] + 0.1,
    );
    // A cruiser and a scooter are sat on with feet forward; the police bike astride on pegs.
    expect(rideFor('moto-cruiser-black')!.style).toBe('seated');
    expect(rideFor('moto-scooter-mint-parked')!.style).toBe('seated');
    expect(rideFor('moto-police-parked')!.style).toBe('astride');
  });

  it('the hips sit just above each saddle, never inside it', () => {
    // Saddle and seat tops from the art (metres up from the road).
    const saddles: [string, number][] = [
      ['bicycle-red', 1.08],
      ['bicycle-hire', 1.08],
      ['bicycle-bmx', 0.88],
      ['moto-police-parked', 1.08],
      ['moto-cafe-green', 1.0],
      ['moto-cruiser-red', 0.91],
      ['moto-scooter-red', 0.99],
    ];
    for (const [model, top] of saddles) {
      const hip = rideFor(model)!.hip[1];
      expect(hip, model).toBeGreaterThanOrEqual(top);
      expect(hip, model).toBeLessThan(top + 0.2);
    }
  });

  it('every rider reaches the grips and the pegs', () => {
    const j = DEFAULT_BUILD.joints;
    const len = (a: string, b: string): number =>
      Math.hypot(j[a]![1] - j[b]![1], j[a]![2] - j[b]![2]);
    const leg = len('hip_l', 'knee_l') + len('knee_l', 'ankle_l');
    for (const model of [
      'bicycle-red',
      'bicycle-bmx',
      'moto-police-parked',
      'moto-dirt-yellow',
      'moto-cruiser-black',
      'moto-scooter-mint',
    ]) {
      const ride = rideFor(model)!;
      const feet =
        ride.style === 'pedal' ? [ride.bb![0] - 0.03, ride.bb![1] - ride.crank! + 0.09] : ride.feet;
      expect(Math.hypot(feet[0]! - ride.hip[0], feet[1]! - ride.hip[1]), model).toBeLessThan(leg);
      // The pose solves: arms bend to reach the grips.
      const r = ridePose(ride, DEFAULT_BUILD, 0);
      expect(r.pose.elbowL, model).toBeGreaterThan(0);
    }
    expect(twoBone(0.4, 0.4, 0, -0.5, true).bend).toBeGreaterThan(0);
  });
});

describe('the rider stays on the seat', () => {
  const r = ridePose(rideFor('moto-police-parked')!, DEFAULT_BUILD, 0);
  /** Where the rig puts a point of the vehicle's own frame (as `VehicleRig.pose` turns it). */
  const rigPoint = (
    v: { x: number; y: number; z: number; yaw: number; pitch: number; roll: number },
    local: Vector3,
  ): Vector3 =>
    local
      .clone()
      .applyMatrix4(new Matrix4().makeRotationFromEuler(new Euler(-v.pitch, v.yaw, v.roll, 'YXZ')))
      .add(new Vector3(v.x, v.y, v.z));

  it('on the flat, sits where it always did', () => {
    const v = { x: 10, y: 2, z: -4, yaw: 0.7, pitch: 0, roll: 0 };
    const at = riderPlacement(r, v);
    expect(at.x).toBeCloseTo(v.x + Math.sin(v.yaw) * r.f);
    expect(at.y).toBeCloseTo(v.y + r.z);
    expect(at.z).toBeCloseTo(v.z + Math.cos(v.yaw) * r.f);
    expect([at.rx, at.ry, at.rz]).toEqual([-0, 0.7, 0]);
  });

  it('pitched up a ramp and rolled across a camber, moves and turns with the vehicle', () => {
    const v = { x: 3, y: 1, z: 8, yaw: -1.2, pitch: 0.25, roll: -0.12 };
    const at = riderPlacement(r, v);
    const want = rigPoint(v, new Vector3(-r.side, r.z, r.f));
    expect(at.x).toBeCloseTo(want.x, 6);
    expect(at.y).toBeCloseTo(want.y, 6);
    expect(at.z).toBeCloseTo(want.z, 6);
    expect(at.rx).toBeCloseTo(-0.25);
    expect(at.ry).toBeCloseTo(-1.2);
    expect(at.rz).toBeCloseTo(-0.12);
  });
});
