/**
 * Traffic lights and roundabouts as drawn (ADR-0017). Traffic lights' timing: the light phase a junction shows at a moment, the lamp each
 * approach shows in a phase, and the phase as the map draws it when turned. Pure (no Pixi), so the
 * map, Explore's lamps and Explore's traffic all agree. Decoration only: the simulation is not
 * affected by which lamp is lit.
 *
 * Phases: 0 north and south green, 1 north and south amber, 2 east and west green, 3 east and west
 * amber; the other approaches show red. The art's `roads/trafficlights_l1_1x1_mNNpK` sprites are
 * drawn for phase K, with north and south as seen on screen.
 */
import { controlId, isCrossingCode } from '../sim/trafficControl';
import { NEIGHBOURS } from '../sim/world';
import type { Rotation } from './orientation';

/**
 * A roundabout as the art models it (tiles): the island's radius and the radius traffic drives
 * round it, on a T-junction and (with more room) on a crossroads, and how far a T-junction's
 * island sits off the tile's middle (away from the missing side).
 */
export const ROUNDABOUT = {
  island: 0.13,
  ring: 0.24,
  crossIsland: 0.17,
  crossRing: 0.29,
  offset: 0.08,
} as const;

/** The island's radius on a roundabout with road neighbour mask `mask` (tiles). */
export function islandRadius(mask: number): number {
  return mask === 0b1111 ? ROUNDABOUT.crossIsland : ROUNDABOUT.island;
}

/** The radius traffic drives round the island at (tiles). */
export function ringRadius(mask: number): number {
  return mask === 0b1111 ? ROUNDABOUT.crossRing : ROUNDABOUT.ring;
}

/**
 * The middle of a roundabout's island relative to its tile's middle (tiles), for its road
 * neighbour mask: off the middle away from a T's missing side.
 */
export function islandCentre(mask: number): { x: number; y: number } {
  let x = 0;
  let y = 0;
  NEIGHBOURS.forEach((n, bit) => {
    if (mask & (1 << bit)) return;
    x -= n.x * ROUNDABOUT.offset;
    y -= n.y * ROUNDABOUT.offset;
  });
  return { x, y };
}

export type SignalPhase = 0 | 1 | 2 | 3;
export type SignalAxis = 'ns' | 'ew';
export type SignalAspect = 'red' | 'amber' | 'green';

/** Seconds each axis shows green, then amber, before the other axis gets the green. */
export const SIGNAL_TIMING = { green: 7, amber: 2 } as const;
/** Seconds for a whole cycle of the four phases. */
export const SIGNAL_CYCLE = 2 * (SIGNAL_TIMING.green + SIGNAL_TIMING.amber);

/** A junction's own offset into the cycle (seconds), so the lights of a city do not change together. */
export function signalOffset(tile: number): number {
  const h = Math.imul(tile + 1, 0x9e3779b1) >>> 0;
  return ((h >>> 8) % 1000) * (SIGNAL_CYCLE / 1000);
}

/** The phase junction `tile` shows `seconds` into play. */
export function signalPhase(seconds: number, tile: number): SignalPhase {
  const t = (((seconds + signalOffset(tile)) % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
  const half = SIGNAL_TIMING.green + SIGNAL_TIMING.amber;
  const within = t % half;
  const amber = within >= SIGNAL_TIMING.green ? 1 : 0;
  return ((t < half ? 0 : 2) + amber) as SignalPhase;
}

/** The axis of an approach from side `side` (`NEIGHBOURS` order: 0 north, 1 east, 2 south, 3 west). */
export function signalAxis(side: number): SignalAxis {
  return side % 2 === 0 ? 'ns' : 'ew';
}

/** The lamp an approach on `axis` shows in `phase`. */
export function signalAspect(phase: SignalPhase, axis: SignalAxis): SignalAspect {
  const green: SignalAxis = phase < 2 ? 'ns' : 'ew';
  if (axis !== green) return 'red';
  return phase % 2 === 0 ? 'green' : 'amber';
}

/**
 * The phase as drawn on a map turned `rotation` quarter turns: a quarter turn puts the city's north
 * and south on screen's east and west, so the sprite for the other axis is drawn.
 */
export function viewPhase(phase: SignalPhase, rotation: Rotation): SignalPhase {
  return (rotation % 2 === 0 ? phase : (phase + 2) % 4) as SignalPhase;
}

/**
 * British crossings (ADR-0018) as drawn: the zebra's Belisha beacons flash, and a signalled
 * crossing (pelican, puffin, toucan, pegasus, or the one through a central reservation) runs its
 * own cycle. Phases, as the art's `roads/<kind>_l1_1x1_<axis>pK` sprites are lit:
 * 0 traffic green, red man; 1 traffic amber; 2 traffic red, green man; 3 a pelican's flashing
 * amber and green man (lamps on), or red and amber with the red man on the others; 4 a pelican's
 * flash off. A zebra has two: 0 beacons lit, 1 dark.
 */
export type CrossingKind = 'zebra' | 'pelican' | 'puffin' | 'toucan' | 'pegasus' | 'reservation';
export type CrossingPhase = 0 | 1 | 2 | 3 | 4;

/** Seconds of each part of a signalled crossing's cycle. */
export const CROSSING_TIMING = { green: 12, amber: 3, walk: 6, after: 3 } as const;
export const CROSSING_CYCLE =
  CROSSING_TIMING.green + CROSSING_TIMING.amber + CROSSING_TIMING.walk + CROSSING_TIMING.after;
/** A Belisha beacon's flash: seconds on, then the same off. */
export const BEACON_FLASH = 0.5;
/** A pelican's flashing amber: seconds on, then the same off. */
export const PELICAN_FLASH = 0.5;

/** The phase crossing `tile` of `kind` shows `seconds` into play. */
export function crossingPhase(seconds: number, tile: number, kind: CrossingKind): CrossingPhase {
  const offset = signalOffset(tile) * (CROSSING_CYCLE / SIGNAL_CYCLE);
  if (kind === 'zebra') {
    const t = (((seconds + offset) % (2 * BEACON_FLASH)) + 2 * BEACON_FLASH) % (2 * BEACON_FLASH);
    return t < BEACON_FLASH ? 0 : 1;
  }
  const t = (((seconds + offset) % CROSSING_CYCLE) + CROSSING_CYCLE) % CROSSING_CYCLE;
  const { green, amber, walk } = CROSSING_TIMING;
  if (t < green) return 0;
  if (t < green + amber) return 1;
  if (t < green + amber + walk) return 2;
  if (kind !== 'pelican') return 3;
  const into = t - (green + amber + walk);
  return Math.floor(into / PELICAN_FLASH) % 2 === 0 ? 3 : 4;
}

/** What a crossing's signals tell traffic in `phase`: a pelican's flashing amber lets it go. */
export function crossingAspect(phase: CrossingPhase, kind: CrossingKind): SignalAspect {
  if (kind === 'zebra') return 'green';
  if (phase === 0) return 'green';
  if (phase === 1) return 'amber';
  if (phase === 2) return 'red';
  return kind === 'pelican' ? 'green' : 'red';
}

/** Which lamps of each set are lit in `phase`: to traffic (`veh`), to people (`ped`), beacons. */
export function crossingLamps(
  phase: CrossingPhase,
  kind: CrossingKind,
): { veh: readonly SignalAspect[]; ped: readonly SignalAspect[]; beacon: boolean } {
  if (kind === 'zebra') return { veh: [], ped: [], beacon: phase === 0 };
  switch (phase) {
    case 0:
      return { veh: ['green'], ped: ['red'], beacon: false };
    case 1:
      return { veh: ['amber'], ped: ['red'], beacon: false };
    case 2:
      return { veh: ['red'], ped: ['green'], beacon: false };
    case 3:
      return kind === 'pelican'
        ? { veh: ['amber'], ped: ['green'], beacon: false }
        : { veh: ['red', 'amber'], ped: ['red'], beacon: false };
    default:
      return { veh: [], ped: [], beacon: false };
  }
}

/**
 * Where a signalled crossing's stop line is, from the edge of its tile the traffic comes in by
 * (tiles), as the art paints it.
 */
export const CROSSING_STOP_LINE = 0.34;

/**
 * Street lights (ADR-0018): on every other straight road tile with nothing else on it, on
 * alternate sides, so a street has a light about every 26 m, staggered. Returns the side (as a
 * `NEIGHBOURS` index: 0 north, 1 east, 2 south, 3 west) the light stands on, or null for none.
 * `mask` is the tile's road neighbour mask; it is the city's, so the map and Explore agree.
 */
export function streetLightSide(x: number, y: number, mask: number): number | null {
  if (mask !== 0b0101 && mask !== 0b1010) return null;
  const along = mask === 0b1010 ? x : y;
  if (along % 2 !== 0) return null;
  const flip = (Math.floor(along / 2) + (mask === 0b1010 ? y : x)) % 2 === 1;
  if (mask === 0b1010) return flip ? 2 : 0;
  return flip ? 1 : 3;
}

/** The crossing a control Layer code (as `controlAt` gives it) is, or null for anything else. */
export function crossingKindOf(code: number): CrossingKind | null {
  return isCrossingCode(code) ? (controlId(code) as CrossingKind) : null;
}
