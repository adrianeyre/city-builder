/**
 * Aircraft on roofs: the helicopters waiting on the Police headquarters' and the Hospital's rooftop
 * helipads, and any aircraft the player lands on a flat roof. The Explorer cannot climb onto a
 * roof, so they take the stairs: from anywhere in the Building's grounds (its plot, or just beside
 * it) they can go up to the aircraft and get in, and getting out on a roof brings them back down to
 * the nearest open ground beside the Building. Pure, so it is unit-tested.
 */
import type { ModelEntry } from './manifest';
import type { Placement } from './placements';
import { standAt, type MoveWorld } from './walker';

/** An aircraft standing more than this many metres above the ground under it is on a roof. */
export const ROOF_HEIGHT = 3;

/**
 * How far outside a Building's plot (metres) the Explorer may be, on the pavement beside it, to go
 * up to its roof.
 */
export const ROOF_REACH = 6;

/** How far (metres) to look for open ground to come down to from a roof. */
const DOWN_SEARCH = 90;

/**
 * Anything standing higher than this over a spot (metres above the ground there) means the spot
 * is under something: inside a Building or under its canopy, not open ground.
 */
const OPEN_SKY = 3;

/** A rectangle on the ground, world metres. */
export interface Site {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
}

/** The ground a Building's model covers (its bounds), in world metres. */
export function buildingSite(p: Placement, entry: ModelEntry): Site {
  const [lo, hi] = entry.bounds;
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  // The same placement as its props (`buildingVehicles`): about the pivot, scaled, then turned.
  for (const mx of [lo[0], hi[0]])
    for (const mz of [lo[2], hi[2]]) {
      const lx = (mx - p.pivot[0]) * p.scale;
      const lz = (mz - p.pivot[1]) * p.scale;
      const x = p.x + lx * c + lz * s;
      const z = p.z - lx * s + lz * c;
      x0 = Math.min(x0, x);
      z0 = Math.min(z0, z);
      x1 = Math.max(x1, x);
      z1 = Math.max(z1, z);
    }
  return { x0, z0, x1, z1 };
}

/** The Building whose plot holds (x, z), or null (the smallest, where plots overlap). */
export function siteAt(sites: readonly Site[], x: number, z: number): Site | null {
  let best: Site | null = null;
  let area = Infinity;
  for (const s of sites) {
    if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue;
    const a = (s.x1 - s.x0) * (s.z1 - s.z0);
    if (a < area) {
      best = s;
      area = a;
    }
  }
  return best;
}

/** How far (x, z) is from a site, in metres: 0 inside it. */
export function siteGap(site: Site, x: number, z: number): number {
  const dx = Math.max(site.x0 - x, 0, x - site.x1);
  const dz = Math.max(site.z0 - z, 0, z - site.z1);
  return Math.hypot(dx, dz);
}

/** Whether an aircraft at (x, y, z) stands on a roof, well above the ground under it. */
export function onRoof(world: MoveWorld, x: number, y: number, z: number): boolean {
  const ground = world.surfaceAt(x, z, 1e6, 0)?.y ?? 0;
  return y - ground > ROOF_HEIGHT;
}

/**
 * The nearest open ground to (x, z) where the Explorer can stand: not inside a Building or under
 * one (nothing higher than `OPEN_SKY` over it, by `heightAt`), searched in widening rings. Null when
 * there is none within `DOWN_SEARCH` metres.
 */
export function groundBeside(
  world: MoveWorld,
  heightAt: (x: number, z: number) => number,
  x: number,
  z: number,
): { x: number; y: number; z: number } | null {
  for (let r = 1; r <= DOWN_SEARCH; r += 1) {
    const n = Math.max(12, Math.ceil((Math.PI * 2 * r) / 1.5));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      const ground = world.surfaceAt(px, pz, 1e6, 0);
      if (!ground) continue;
      if (heightAt(px, pz) > ground.y + OPEN_SKY) continue;
      const st = standAt(world, px, pz, ground.y + 0.5);
      if (st) return { x: px, y: st.y, z: pz };
    }
  }
  return null;
}
