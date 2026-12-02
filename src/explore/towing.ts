/**
 * Towing: a train of carts pulled behind a vehicle (the Airport's baggage carts behind its tug).
 * Each cart steers by its drawbar, as a baggage cart does: its front axle turns on a turntable and
 * follows the hitch it is pinned to at the drawbar's length, and its rear axle follows the front
 * axle at the wheelbase. So the carts track round corners behind the vehicle, cutting in a little
 * as a real train does, and each one's tow point (at its back) pulls the next. Pure.
 */

/** A cart's shape, along it from its drawbar's eye (the front of the train) backwards, metres. */
export interface CartSpec {
  /** Fleet-style model id the cart is drawn with. */
  readonly model: string;
  /** From the eye back to the model's centre (where its rig stands). */
  readonly centre: number;
  /** From the eye back to the front axle (the drawbar's length) and to the rear axle. */
  readonly front: number;
  readonly rear: number;
  /** From the eye back to the tow point the next cart's drawbar is pinned to. */
  readonly tow: number;
}

/** What a vehicle tows: its tow point (metres behind its centre), and its carts, first first. */
export interface TowSpec {
  readonly hitch: number;
  readonly carts: readonly CartSpec[];
}

/** A cart's pose: its axles (world x, z), and from them its centre, heading and wheels. */
export interface CartState {
  fx: number;
  fz: number;
  rx: number;
  rz: number;
  /** The model's centre, and the height of the ground under it. */
  x: number;
  z: number;
  y: number;
  /** Heading yaw (0 facing +z, as the walker and the vehicles). */
  yaw: number;
  /** The front axle's turn on its turntable (radians, positive turns right as a vehicle's). */
  steer: number;
  /** Wheel spin so far (radians). */
  wheelTurn: number;
}

/** The carts' wheels' radius (metres): their spin is the distance rolled over this. */
export const CART_WHEEL_RADIUS = 0.2;
/** The most a cart's front axle turns either way (radians). */
const MAX_STEER = 1.2;

/** A point `back` metres behind (x, z) facing `yaw`. */
export function behind(x: number, z: number, yaw: number, back: number): { x: number; z: number } {
  return { x: x - Math.sin(yaw) * back, z: z - Math.cos(yaw) * back };
}

/** A cart standing with its model's centre at (x, y, z), facing `yaw`, its drawbar straight. */
export function cartAt(spec: CartSpec, x: number, y: number, z: number, yaw: number): CartState {
  // The eye is ahead of the centre by `centre`.
  const f = behind(x, z, yaw, spec.front - spec.centre);
  const r = behind(x, z, yaw, spec.rear - spec.centre);
  return { fx: f.x, fz: f.z, rx: r.x, rz: r.z, x, z, y, yaw, steer: 0, wheelTurn: 0 };
}

/** The point a cart's tow pulls the next cart by. */
export function towPointOf(cart: CartState, spec: CartSpec): { x: number; z: number } {
  return behind(cart.x, cart.z, cart.yaw, spec.tow - spec.centre);
}

/** Wraps an angle into (-π, π]. */
function wrap(a: number): number {
  return a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
}

/**
 * Pulls a cart after its drawbar's eye has moved to (hx, hz): the front axle follows the eye at the
 * drawbar's length and the rear axle follows the front at the wheelbase; the centre, heading,
 * steer and wheel spin follow from them.
 */
export function pull(cart: CartState, spec: CartSpec, hx: number, hz: number): void {
  const follow = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    reach: number,
  ): { x: number; z: number } => {
    const dx = bx - ax;
    const dz = bz - az;
    const d = Math.hypot(dx, dz);
    if (d < 1e-9) return { x: bx, z: bz };
    return { x: ax + (dx / d) * reach, z: az + (dz / d) * reach };
  };
  const f = follow(hx, hz, cart.fx, cart.fz, spec.front);
  const r = follow(f.x, f.z, cart.rx, cart.rz, spec.rear - spec.front);
  const yaw = Math.atan2(f.x - r.x, f.z - r.z);
  const at = behind(r.x, r.z, yaw, spec.centre - spec.rear);
  // Rolled forwards (along its heading) or backwards.
  const moved = (at.x - cart.x) * Math.sin(yaw) + (at.z - cart.z) * Math.cos(yaw);
  cart.wheelTurn += moved / CART_WHEEL_RADIUS;
  cart.fx = f.x;
  cart.fz = f.z;
  cart.rx = r.x;
  cart.rz = r.z;
  cart.x = at.x;
  cart.z = at.z;
  cart.yaw = yaw;
  // The drawbar's heading against the cart's; turning right lowers the yaw.
  const bar = Math.atan2(hx - f.x, hz - f.z);
  cart.steer = Math.max(-MAX_STEER, Math.min(MAX_STEER, -wrap(bar - yaw)));
}

/**
 * Pulls a train of carts behind a vehicle at (x, z) facing `yaw`, each cart by the tow point of the
 * one in front; `heightAt` stands each on the ground (given the height it was at).
 */
export function pullTrain(
  spec: TowSpec,
  carts: readonly CartState[],
  x: number,
  z: number,
  yaw: number,
  heightAt: (x: number, z: number, y: number) => number,
): void {
  let hitch = behind(x, z, yaw, spec.hitch);
  carts.forEach((cart, k) => {
    const c = spec.carts[k]!;
    pull(cart, c, hitch.x, hitch.z);
    cart.y = heightAt(cart.x, cart.z, cart.y);
    hitch = towPointOf(cart, c);
  });
}
