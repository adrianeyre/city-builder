/**
 * Gates that swing open: the dog park's double gate, whose inner gate the art models shut. Its
 * leaf is cut out of the model when it loads (`scene/gates.ts`) and hung on its hinge; the
 * Explorer opens and shuts it (E), and people walking the park's paths open it as they come to it
 * and it swings shut behind them. Shut, it stands in the way like the fence. Pure, so it is
 * unit-tested.
 */
import type { Placement } from './placements';

/** A gate's leaf in model space: its hinge (x, y, z), length and which way it lies shut. */
export interface ModelGate {
  readonly hinge: readonly [number, number, number];
  readonly length: number;
  /** The leaf's direction shut (model space, radians: 0 along +z, as a mover's yaw). */
  readonly yaw: number;
  /** Which way it swings open (+1 or -1). */
  readonly swing: 1 | -1;
}

/** A gate out in the city (world metres). */
export interface Gate {
  readonly id: number;
  /** The Building's frame it belongs to. */
  readonly frame: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly length: number;
  /** The leaf's direction shut (world), and which way it swings open. */
  readonly yaw: number;
  readonly swing: 1 | -1;
  /** The placement's yaw and scale (to draw it). */
  readonly turn: number;
  readonly scale: number;
  /** How far open it is: 0 shut, 1 wide open. */
  open: number;
  /** Held open by the Explorer. */
  held: boolean;
  /** Seconds before it swings shut again behind someone who walked through. */
  passing: number;
}

/** How far open a gate swings (radians) and how fast (share of that a second). */
export const GATE = { angle: 1.7, rate: 0.9, reach: 2.2, hold: 2.5 } as const;

/** The gates of every placed Building, in world metres. */
export function placeGates(
  placements: readonly Placement[],
  gatesOf: (frame: string) => readonly ModelGate[] | undefined,
): Gate[] {
  const out: Gate[] = [];
  for (const p of placements) {
    if (p.kind !== 'building') continue;
    const gates = gatesOf(p.frame);
    if (!gates) continue;
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    for (const g of gates) {
      const lx = (g.hinge[0] - p.pivot[0]) * p.scale;
      const lz = (g.hinge[2] - p.pivot[1]) * p.scale;
      out.push({
        id: out.length,
        frame: p.frame,
        x: p.x + lx * c + lz * s,
        y: p.y + g.hinge[1] * p.scale * p.sy,
        z: p.z - lx * s + lz * c,
        length: g.length * p.scale,
        yaw: g.yaw + p.yaw,
        swing: g.swing,
        turn: p.yaw,
        scale: p.scale,
        open: 0,
        held: false,
        passing: 0,
      });
    }
  }
  return out;
}

/** The leaf's direction now (world yaw), as far open as it is. */
export function leafYaw(g: Gate): number {
  return g.yaw + g.swing * GATE.angle * easeOpen(g.open);
}

function easeOpen(t: number): number {
  return t * t * (3 - 2 * t);
}

/** The middle of a gate's opening (where its leaf lies shut). */
export function gateMiddle(g: Gate): { x: number; z: number } {
  return {
    x: g.x + Math.sin(g.yaw) * g.length * 0.5,
    z: g.z + Math.cos(g.yaw) * g.length * 0.5,
  };
}

/** Whether a body of radius `r` at (x, z), height `y`, runs into a gate's leaf. */
export function gateBlocks(g: Gate, x: number, z: number, y: number, r: number): boolean {
  if (Math.abs(y - g.y) > 2) return false;
  const a = leafYaw(g);
  const dx = Math.sin(a);
  const dz = Math.cos(a);
  const px = x - g.x;
  const pz = z - g.z;
  const t = Math.max(0, Math.min(g.length, px * dx + pz * dz));
  return Math.hypot(px - dx * t, pz - dz * t) < r + 0.05;
}

/** The gate nearest (x, z) within reach of its opening, if any. */
export function gateNear(gates: readonly Gate[], x: number, z: number, y: number): Gate | null {
  let best: Gate | null = null;
  let bestD: number = GATE.reach;
  for (const g of gates) {
    if (Math.abs(y - g.y) > 2) continue;
    const m = gateMiddle(g);
    const d = Math.hypot(m.x - x, m.z - z);
    if (d < bestD) {
      best = g;
      bestD = d;
    }
  }
  return best;
}

/**
 * Swings the gates on: open while the Explorer holds one open or someone is walking through
 * (`people`), shutting again a little after they have gone. A gate never shuts on the Explorer
 * (`explorer`, with radius `r`): it waits.
 */
export function stepGates(
  gates: readonly Gate[],
  dt: number,
  people: Iterable<{ x: number; z: number }>,
  explorer: { x: number; z: number; y: number; r: number } | null,
): void {
  const list = [...people];
  for (const g of gates) {
    const m = gateMiddle(g);
    if (list.some((p) => Math.hypot(p.x - m.x, p.z - m.z) < 1.8)) g.passing = GATE.hold;
    else g.passing = Math.max(0, g.passing - dt);
    const want = g.held || g.passing > 0 ? 1 : 0;
    let next =
      g.open + Math.sign(want - g.open) * Math.min(Math.abs(want - g.open), GATE.rate * dt);
    if (next < g.open && explorer) {
      const before = g.open;
      g.open = next;
      if (gateBlocks(g, explorer.x, explorer.z, explorer.y, explorer.r)) next = before;
    }
    g.open = next;
  }
}
