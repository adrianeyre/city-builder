/**
 * Explore's camera (#108): third-person by default, orbiting behind the Explorer (or the vehicle or
 * train they are driving) at a distance the mouse wheel changes, or first-person from their eyes
 * (or the driver's seat). V switches between them. The third-person camera never goes through
 * walls or the ground, and inside a Tunnel it stays under the Tunnel's roof. Pure (the scene reads
 * its result), so the wall rule is unit-tested.
 */
import type { City3D } from './city';
import { METRES_PER_TILE } from './units';

export type CameraMode = 'third' | 'first';

/** What the camera may not pass through: the ground and surfaces, models, tunnel walls. */
export interface CameraWorld {
  readonly city: Pick<City3D, 'surfaces' | 'tunnelFloorAt' | 'groundHeight' | 'width' | 'height'>;
  /** Height of the tallest model at (x, z) standing near height `y`, or -Infinity. */
  topAt(x: number, z: number, y: number): number;
}

export interface CameraPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Point looked at. */
  readonly tx: number;
  readonly ty: number;
  readonly tz: number;
}

export const CAMERA = {
  minPitch: -1.2,
  maxPitch: 0.9,
  /** Distance limits for each kind of thing followed. */
  distance: { walk: [1.6, 9], drive: [4, 18], fly: [8, 70], train: [8, 40], ride: [2, 30] },
  /** How far in front of an obstacle the camera stops. */
  margin: 0.35,
} as const;

/** True when a point would be inside something solid. */
export function blocked(
  world: CameraWorld,
  x: number,
  y: number,
  z: number,
  fromY: number,
): boolean {
  const M = METRES_PER_TILE;
  if (x < 0 || z < 0 || x > world.city.width * M || z > world.city.height * M) return false;
  const tunnel = world.city.tunnelFloorAt(x, z);
  // Inside a tunnel (the followed point is below the ground above it): only its corridor is open.
  const ground = world.city.groundHeight(x, z);
  if (fromY < ground - 1.5) {
    if (!tunnel) return true;
    return y < tunnel.y + 0.2 || y > (tunnel.ceiling ?? tunnel.y + 6) - 0.3;
  }
  // Below the ground (or any deck the point is under)?
  let floor = -Infinity;
  for (const s of world.city.surfaces(x, z))
    if (s.kind !== 'tunnel' && s.y <= y + 0.25) floor = Math.max(floor, s.y);
  if (floor === -Infinity) return true;
  if (y < floor + 0.25) return true;
  // Inside a model standing on that ground?
  return world.topAt(x, z, floor) > y;
}

/**
 * The third-person camera: from `target` (the point followed, usually the head), back along the
 * view direction by up to `distance`, stopping short of anything in the way.
 */
export function thirdPerson(
  world: CameraWorld,
  tx: number,
  ty: number,
  tz: number,
  yaw: number,
  pitch: number,
  distance: number,
): CameraPose {
  // The view direction: yaw 0 looks along +z; pitch up looks up, so the camera sits below...
  const cp = Math.cos(pitch);
  const dx = -Math.sin(yaw) * cp;
  const dz = -Math.cos(yaw) * cp;
  const dy = -Math.sin(pitch);
  let reach = distance;
  const step = 0.2;
  for (let d = 0.3; d <= distance; d += step) {
    if (blocked(world, tx + dx * d, ty + dy * d, tz + dz * d, ty)) {
      reach = Math.max(0.25, d - CAMERA.margin);
      break;
    }
  }
  return { x: tx + dx * reach, y: ty + dy * reach, z: tz + dz * reach, tx, ty, tz };
}

/** The first-person camera: at the eye, looking along yaw and pitch. */
export function firstPerson(
  ex: number,
  ey: number,
  ez: number,
  yaw: number,
  pitch: number,
): CameraPose {
  const cp = Math.cos(pitch);
  return {
    x: ex,
    y: ey,
    z: ez,
    tx: ex + Math.sin(yaw) * cp,
    ty: ey + Math.sin(pitch),
    tz: ez + Math.cos(yaw) * cp,
  };
}
