/**
 * Road auto-tiling with a 4-bit neighbour mask (PRD §6.6): bit 0 north (y - 1), bit 1 east
 * (x + 1), bit 2 south (y + 1), bit 3 west (x - 1). The 16 masks map to 16 sprite variants,
 * covering dead ends, straights, corners, T-junctions and crossroads.
 */
import { NEIGHBOURS } from '../sim/world';
import type { CrossingKind } from './signals';

export interface RoadLookup {
  roadAt(x: number, y: number): boolean;
}

export function roadMask(roads: RoadLookup, x: number, y: number): number {
  let mask = 0;
  NEIGHBOURS.forEach((offset, bit) => {
    if (roads.roadAt(x + offset.x, y + offset.y)) mask |= 1 << bit;
  });
  return mask;
}

function maskSuffix(mask: number): string {
  return `m${mask.toString().padStart(2, '0')}`;
}

/** Atlas frame name for a road variant. */
export function roadFrame(mask: number): string {
  return `roads/road_l1_1x1_${maskSuffix(mask)}`;
}

/** Rail track variant for its 4-bit neighbour mask (straights, corners, junctions, ends). */
export function railFrame(mask: number): string {
  return `rail/rail_l1_1x1_${maskSuffix(mask)}`;
}

/** Track drawn over a road at a Level crossing, for the rail's neighbour mask. */
export function crossingFrame(mask: number): string {
  return `rail/crossing_l1_1x1_${maskSuffix(mask)}`;
}

/**
 * Motorway variant for its 4-bit neighbour mask. A motorway is two tiles wide, so the mask says
 * which sides are outer edges (no motorway beside them) and, on a straight, which side is the
 * central reservation (the one side with motorway across from a missing side).
 */
export function motorwayFrame(mask: number): string {
  return `motorway/motorway_l1_1x1_${maskSuffix(mask)}`;
}

/** Junction slip road on a road tile; the mask says which sides the motorway is on. */
export function junctionFrame(mask: number): string {
  return `motorway/junction_l1_1x1_${maskSuffix(mask)}`;
}

/** A road junction run as a roundabout (ADR-0017), for its road neighbour mask (three or four arms). */
export function roundaboutFrame(mask: number): string {
  return `roads/roundabout_l1_1x1_${maskSuffix(mask)}`;
}

/** A road junction under traffic lights: the road with stop lines, for its road neighbour mask. */
export function signalsRoadFrame(mask: number): string {
  return `roads/signals_l1_1x1_${maskSuffix(mask)}`;
}

/**
 * The traffic lights' poles over a junction, for its road neighbour mask: lit for a light phase
 * (0 to 3, see `signals.ts`) on the map, or unlit (the Explore model) when `phase` is null.
 */
export function trafficLightsFrame(mask: number, phase: number | null): string {
  const base = `roads/trafficlights_l1_1x1_${maskSuffix(mask)}`;
  return phase === null ? base : `${base}p${phase}`;
}

/** Speed cameras over a straight road running along `axis` (ADR-0017). */
export function speedCameraFrame(axis: 'x' | 'y'): string {
  return `roads/speedcamera_l1_1x1_${axis}`;
}

/** A speed camera van parked beside a straight road running along `axis` (ADR-0017). */
export function speedCameraVanFrame(axis: 'x' | 'y'): string {
  return `roads/speedcameravan_l1_1x1_${axis}`;
}

/** A crossing or central reservation's road, with its markings, along `axis` (ADR-0018). */
export function pedCrossingRoadFrame(kind: CrossingKind, axis: 'x' | 'y'): string {
  return `roads/${kind}road_l1_1x1_${axis}`;
}

/**
 * A crossing's street furniture (signals, beacons, bollards) along `axis`: lit for a phase on the
 * map (see `crossingPhase`), or unlit (the Explore model) when `phase` is null.
 */
export function pedCrossingFrame(
  kind: CrossingKind,
  axis: 'x' | 'y',
  phase: number | null,
): string {
  const base = `roads/${kind}_l1_1x1_${axis}`;
  return phase === null ? base : `${base}p${phase}`;
}

/** A street light on side `side` (`NEIGHBOURS` index) of a straight road (ADR-0018). */
export function streetLightFrame(side: number): string {
  return `roads/streetlight_l1_1x1_${'nesw'[side]!}`;
}
