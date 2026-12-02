/**
 * Speed cameras in Explore (ADR-0017): a camera flashes when a vehicle passes it above the 30 mph
 * limit, the Explorer's own car most of all (the ambient traffic keeps to the limit). Which camera
 * of the pair faces a vehicle, when a pass is caught, and how a flash fades, worked out here
 * without three.js so it is unit-tested; `scene/speedCameras.ts` draws the flashes.
 */
import { METRES_PER_TILE } from './units';

/** The limit past a speed camera, and the same in metres a second. */
export const SPEED_LIMIT_MPH = 30;
export const MPH = 0.44704;
export const SPEED_LIMIT = SPEED_LIMIT_MPH * MPH;

/**
 * A camera's flash: two bright bursts (as a real camera takes two pictures), `FLASH.on` seconds
 * each, `FLASH.gap` seconds apart (well under three flashes a second). With reduced motion it glows
 * once, softly.
 */
export const FLASH = { on: 0.09, gap: 0.28, reduced: 0.4 } as const;

/** How bright a flash is (0 to 1) `t` seconds after it was set off. */
export function flashBrightness(t: number, reduced: boolean): number {
  if (t < 0) return 0;
  if (reduced) return t < FLASH.reduced ? 0.45 : 0;
  if (t < FLASH.on) return 1;
  if (t >= FLASH.gap && t < FLASH.gap + FLASH.on) return 1;
  return 0;
}

/** The material the art gives a speed camera's flash lens. */
export function isFlashMaterial(name: string): boolean {
  return /camera_flash$/.test(name);
}

/** Something that can be caught speeding: a vehicle in world metres, heading `yaw` (0 is +z). */
export interface Mover {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** Metres a second along its heading (negative when reversing). */
  readonly speed: number;
}

/**
 * Whether the camera whose flash lens is at (lx, lz) faces a vehicle heading `yaw` past it on its
 * tile, whose middle is (cx, cz): traffic keeps left, so the camera on the vehicle's left-hand
 * pavement is the one pointed at it.
 */
export function facesVehicle(lx: number, lz: number, cx: number, cz: number, yaw: number): boolean {
  const hx = Math.sin(yaw);
  const hz = Math.cos(yaw);
  // Left of a heading (x, z) is (z, -x), as the paths use.
  return (lx - cx) * hz + (lz - cz) * -hx > 0;
}

/**
 * Catches vehicles speeding past cameras: a vehicle is caught once each time it comes onto a
 * camera's tile above the limit (or speeds up to it there), and not again until it has left.
 */
export class SpeedTrap {
  private readonly cameras: ReadonlySet<number>;
  private readonly width: number;
  /** The camera tile each mover is on now, if any, and whether it was caught there. */
  private readonly on = new Map<number, { tile: number; caught: boolean }>();

  constructor(cameraTiles: Iterable<number>, width: number) {
    this.cameras = new Set(cameraTiles);
    this.width = width;
  }

  get size(): number {
    return this.cameras.size;
  }

  /** The tile under (x, z), or -1 off the map. */
  private tileAt(x: number, z: number): number {
    const tx = Math.floor(x / METRES_PER_TILE);
    const ty = Math.floor(z / METRES_PER_TILE);
    return tx < 0 || ty < 0 || tx >= this.width ? -1 : ty * this.width + tx;
  }

  /** The movers caught this frame, each with the camera tile that caught it. */
  check(movers: readonly Mover[]): { mover: Mover; tile: number }[] {
    const caught: { mover: Mover; tile: number }[] = [];
    const seen = new Set<number>();
    for (const m of movers) {
      seen.add(m.id);
      const tile = this.tileAt(m.x, m.z);
      if (!this.cameras.has(tile)) {
        this.on.delete(m.id);
        continue;
      }
      let state = this.on.get(m.id);
      if (!state || state.tile !== tile) {
        state = { tile, caught: false };
        this.on.set(m.id, state);
      }
      if (!state.caught && Math.abs(m.speed) > SPEED_LIMIT) {
        state.caught = true;
        caught.push({ mover: m, tile });
      }
    }
    for (const id of [...this.on.keys()]) if (!seen.has(id)) this.on.delete(id);
    return caught;
  }
}
