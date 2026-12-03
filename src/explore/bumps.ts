/**
 * Karts (and the other riders on a course) bumping into one another: the player's vehicle and the
 * riders going round a Building's course (`actors.ts`) are discs that may not overlap. When they
 * touch they are pushed apart, and their speeds along the line between them are shared out as in
 * a soft collision of equal masses, so a kart run into from behind is shoved on and the one that
 * hit it slows; riders on the same course queue behind one another rather than drive through.
 * Pure, so it is unit-tested; `scene/crowd.ts` and `session.ts` apply it.
 */

/** A body on the ground: where it is, its heading (0 faces +z), signed speed and radius. */
export interface Body {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly speed: number;
  readonly r: number;
}

/** Two bodies touching: the unit normal from `a` to `b` and how far they overlap (metres). */
export interface Contact {
  readonly nx: number;
  readonly nz: number;
  readonly overlap: number;
}

/** How bouncy a bump is: 0 sticks together, 1 bounces right off. */
export const BOUNCE = 0.35;

/** Radius of a kart's body as a disc (metres): a kart is about 1.9 m long and 1.3 m wide. */
export const KART_RADIUS = 0.8;

/** Whether `a` and `b` overlap, and how; null when apart. */
export function contactOf(a: Body, b: Body): Contact | null {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d = Math.hypot(dx, dz);
  const reach = a.r + b.r;
  if (d >= reach) return null;
  // Exactly on top of each other: push apart along a's heading.
  if (d < 1e-6) return { nx: Math.sin(a.yaw), nz: Math.cos(a.yaw), overlap: reach };
  return { nx: dx / d, nz: dz / d, overlap: reach - d };
}

/**
 * The speeds after a bump (equal masses): each body's velocity along the contact normal is shared
 * out with `bounce`, and the change is taken along its own heading (a kart rolls, it does not
 * slide sideways). Returns the new signed speeds of `a` and `b`.
 */
export function bumpSpeeds(a: Body, b: Body, c: Contact, bounce = BOUNCE): [number, number] {
  const fa = Math.sin(a.yaw) * c.nx + Math.cos(a.yaw) * c.nz;
  const fb = Math.sin(b.yaw) * c.nx + Math.cos(b.yaw) * c.nz;
  const va = a.speed * fa;
  const vb = b.speed * fb;
  // Only when closing in on one another.
  if (va - vb <= 0) return [a.speed, b.speed];
  const mid = (va + vb) / 2;
  const half = ((va - vb) / 2) * bounce;
  const va2 = mid - half;
  const vb2 = mid + half;
  // Back along each heading (a kart side-on to the hit barely changes speed).
  const sa = Math.abs(fa) > 0.05 ? a.speed + (va2 - va) * fa : a.speed;
  const sb = Math.abs(fb) > 0.05 ? b.speed + (vb2 - vb) * fb : b.speed;
  return [sa, sb];
}

/**
 * How far a rider on a course may go this step behind the one ahead of it on the same course
 * (`gap` metres along the lap between them): it closes to `spacing` and then follows at the same
 * pace, never passing through.
 */
export function followStep(step: number, gap: number, spacing = 2.4): number {
  if (gap >= spacing + step) return step;
  return Math.max(0, Math.min(step, gap - spacing));
}

/**
 * How far ahead of rider `a` rider `b` is along `a`'s line, when `b` is in front of it (within a
 * kart's width either side) and going the same way; Infinity otherwise. Riders heading towards
 * one another are left to pass.
 */
export function gapAhead(
  a: { readonly x: number; readonly z: number; readonly yaw: number },
  b: { readonly x: number; readonly z: number; readonly yaw: number },
  width = 1.3,
): number {
  const fx = Math.sin(a.yaw);
  const fz = Math.cos(a.yaw);
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const along = dx * fx + dz * fz;
  const across = Math.abs(-dx * fz + dz * fx);
  if (along <= 0 || across > width) return Infinity;
  if (Math.cos(b.yaw - a.yaw) < 0) return Infinity;
  return along;
}
