/**
 * Ramps: where a road or rail climbs one Elevation step along its own line. Pure (no Pixi), so the
 * map's ground layer and Explore share it.
 */
import { NEIGHBOURS } from '../sim/world';

/** Which way a ramp rises: towards its north (y - 1), east (x + 1), south or west neighbour. */
export type RampDirection = 0 | 1 | 2 | 3;

/**
 * Whether a network tile is a ramp, and which way it rises (PRD §4.2: "slopes for roads"). A ramp
 * is a straight piece of road or rail with exactly one neighbour on the same network one step
 * higher, along its own line. Any other tile is drawn flat at its own Elevation.
 */
export function rampDirection(
  has: (x: number, y: number) => boolean,
  elevationAt: (x: number, y: number) => number,
  x: number,
  y: number,
): RampDirection | null {
  if (!has(x, y)) return null;
  const z = elevationAt(x, y);
  let mask = 0;
  let up = -1;
  let ups = 0;
  NEIGHBOURS.forEach((n, bit) => {
    if (!has(x + n.x, y + n.y)) return;
    mask |= 1 << bit;
    if (elevationAt(x + n.x, y + n.y) === z + 1) {
      up = bit;
      ups += 1;
    }
  });
  if (ups !== 1) return null;
  const along = (1 << up) | (1 << ((up + 2) % 4));
  return (mask & ~along) === 0 ? (up as RampDirection) : null;
}

/**
 * Whether a network tile is a Cutting, and which way it rises: the ramp up to a tile from a
 * neighbour that cannot take one itself (a corner or Junction at the foot of a step). A Cutting is
 * a straight piece with exactly one neighbour on the same network one step lower, along its own
 * line, and none higher; its road is cut down into the hillside to meet that neighbour, so it
 * rises away from it. Callers check the lower neighbour is not a ramp up to it already.
 */
export function cuttingDirection(
  has: (x: number, y: number) => boolean,
  elevationAt: (x: number, y: number) => number,
  x: number,
  y: number,
): RampDirection | null {
  if (!has(x, y)) return null;
  const z = elevationAt(x, y);
  let mask = 0;
  let down = -1;
  let downs = 0;
  let ups = 0;
  NEIGHBOURS.forEach((n, bit) => {
    if (!has(x + n.x, y + n.y)) return;
    mask |= 1 << bit;
    const e = elevationAt(x + n.x, y + n.y);
    if (e === z - 1) {
      down = bit;
      downs += 1;
    } else if (e > z) ups += 1;
  });
  if (downs !== 1 || ups !== 0) return null;
  const along = (1 << down) | (1 << ((down + 2) % 4));
  return (mask & ~along) === 0 ? (((down + 2) % 4) as RampDirection) : null;
}
