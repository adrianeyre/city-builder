/** A train of carts towed behind a vehicle (the Airport's baggage carts behind its tug). */
import { describe, expect, it } from 'vitest';
import {
  behind,
  cartAt,
  pullTrain,
  towPointOf,
  type CartState,
  type TowSpec,
} from '../../src/explore/towing';

const CART = { model: 'cart', centre: 1.75, front: 1.28, rear: 2.98, tow: 3.25 };
const TOW: TowSpec = { hitch: 1.6, carts: [CART, CART, CART] };

/** A train standing straight behind a vehicle at (x, z) facing `yaw`. */
function standing(x: number, z: number, yaw: number): CartState[] {
  const carts: CartState[] = [];
  let eye = behind(x, z, yaw, TOW.hitch);
  for (const c of TOW.carts) {
    const at = behind(eye.x, eye.z, yaw, c.centre);
    const cart = cartAt(c, at.x, 0, at.z, yaw);
    carts.push(cart);
    eye = towPointOf(cart, c);
  }
  return carts;
}

const flat = (): number => 0;

describe('a towed train', () => {
  it('stands still when the vehicle does', () => {
    const carts = standing(10, 20, 0.4);
    const before = carts.map((c) => ({ ...c }));
    pullTrain(TOW, carts, 10, 20, 0.4, flat);
    carts.forEach((c, k) => {
      expect(c.x).toBeCloseTo(before[k]!.x, 9);
      expect(c.z).toBeCloseTo(before[k]!.z, 9);
      expect(c.yaw).toBeCloseTo(0.4, 9);
      expect(c.steer).toBeCloseTo(0, 9);
    });
  });

  it('follows straight behind the vehicle, its wheels turning, each cart a pitch apart', () => {
    const carts = standing(0, 0, 0);
    for (let k = 0; k <= 300; k++) pullTrain(TOW, carts, 0, k / 10, 0, flat);
    const head = 30 - TOW.hitch - CART.centre;
    carts.forEach((c, k) => {
      expect(c.x).toBeCloseTo(0, 6);
      expect(c.z).toBeCloseTo(head - k * CART.tow, 6);
      expect(c.yaw).toBeCloseTo(0, 6);
      expect(c.wheelTurn).toBeCloseTo(30 / 0.2, 0);
    });
  });

  it('tracks round a corner, cutting in, and lines up again after it', () => {
    const carts = standing(0, 0, 0);
    // Along +z, a quarter turn left round a 10 m circle (towards +x), then along +x.
    const path: { x: number; z: number; yaw: number }[] = [];
    for (let z = 0; z < 10; z += 0.05) path.push({ x: 0, z, yaw: 0 });
    for (let a = 0; a < Math.PI / 2; a += 0.005)
      path.push({ x: 10 - 10 * Math.cos(a), z: 10 + 10 * Math.sin(a), yaw: a });
    for (let x = 10; x < 60; x += 0.05) path.push({ x, z: 20, yaw: Math.PI / 2 });
    let maxSteer = 0;
    for (const p of path) {
      pullTrain(TOW, carts, p.x, p.z, p.yaw, flat);
      maxSteer = Math.max(maxSteer, Math.abs(carts[0]!.steer));
      // Never further from the circle's centre than the vehicle's path (they cut in).
      for (const c of carts)
        if (c.x > 0.5 && c.z > 10.5 && c.x < 9.5)
          expect(Math.hypot(c.x - 10, c.z - 10)).toBeLessThan(10.3);
    }
    // The drawbar turned for the corner, and the train is straight behind again.
    expect(maxSteer).toBeGreaterThan(0.1);
    carts.forEach((c, k) => {
      expect(c.yaw).toBeCloseTo(Math.PI / 2, 2);
      expect(c.z).toBeCloseTo(20, 1);
      expect(c.x).toBeCloseTo(60 - TOW.hitch - CART.centre - k * CART.tow, 1);
      expect(Math.abs(c.steer)).toBeLessThan(0.01);
    });
  });

  it('stands each cart on the ground under it', () => {
    const carts = standing(0, 0, 0);
    pullTrain(TOW, carts, 0, 1, 0, (_x, z) => 0.1 * z);
    for (const c of carts) expect(c.y).toBeCloseTo(0.1 * c.z, 9);
  });
});
