/**
 * Traffic controls (ADR-0017, ADR-0018): traffic lights and roundabouts, which run a road
 * junction, and speed cameras, British crossings and central reservations on a straight road. A junction is a road tile at ground level with three or four
 * road neighbours (a T-junction or a crossroads); traffic lights or a roundabout there let more
 * traffic through the tile. A speed camera goes on a straight piece of road (two road neighbours,
 * opposite each other) and quietens the street round it. Pure, so the simulation, the map and
 * Explore share it.
 */
import { TRAFFIC_CONTROL_TYPES, type TrafficControlId } from '../data/transport';
import { onGround } from './networks';
import { inBounds, NEIGHBOURS, tileIndex, type World } from './world';

/** What controls the traffic on a road tile, as stored in the `trafficControl` Layer. */
export const TrafficControl = {
  None: 0,
  Lights: 1,
  Roundabout: 2,
  SpeedCamera: 3,
  SpeedCameraVan: 4,
  Zebra: 5,
  Pelican: 6,
  Puffin: 7,
  Toucan: 8,
  Pegasus: 9,
  Reservation: 10,
} as const;
export type TrafficControl = (typeof TrafficControl)[keyof typeof TrafficControl];

/** The Layer code of each control type. */
export const CONTROL_CODE: Readonly<Record<TrafficControlId, TrafficControl>> = {
  lights: TrafficControl.Lights,
  roundabout: TrafficControl.Roundabout,
  speedCamera: TrafficControl.SpeedCamera,
  speedCameraVan: TrafficControl.SpeedCameraVan,
  zebra: TrafficControl.Zebra,
  pelican: TrafficControl.Pelican,
  puffin: TrafficControl.Puffin,
  toucan: TrafficControl.Toucan,
  pegasus: TrafficControl.Pegasus,
  reservation: TrafficControl.Reservation,
};

const IDS_BY_CODE: readonly (TrafficControlId | null)[] = (() => {
  const out: (TrafficControlId | null)[] = [null];
  for (const [id, code] of Object.entries(CONTROL_CODE)) out[code] = id as TrafficControlId;
  return out;
})();

/** The control type of a Layer code, or null for none (or an unknown code). */
export function controlId(code: number): TrafficControlId | null {
  return IDS_BY_CODE[code] ?? null;
}

/** The road neighbours of tile `i` as a 4-bit mask (`NEIGHBOURS` order), whatever is on it. */
export function roadArms(world: Pick<World, 'width' | 'height' | 'road'>, i: number): number {
  const x = i % world.width;
  const y = (i - x) / world.width;
  let mask = 0;
  NEIGHBOURS.forEach((n, bit) => {
    const nx = x + n.x;
    const ny = y + n.y;
    if (inBounds(world, nx, ny) && world.road[tileIndex(world, nx, ny)] === 1) mask |= 1 << bit;
  });
  return mask;
}

/** Number of arms in a neighbour mask. */
export function armCount(mask: number): number {
  return (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + ((mask >> 3) & 1);
}

/** True for a neighbour mask with three or four arms: a T-junction or a crossroads. */
export function isJunctionMask(mask: number): boolean {
  return armCount(mask) >= 3;
}

/** True for a neighbour mask of a straight road: two arms, opposite each other. */
export function isStraightMask(mask: number): boolean {
  return mask === 0b0101 || mask === 0b1010;
}

/** The Layers that say whether a control is in effect. */
export type ControlTiles = Pick<
  World,
  'width' | 'height' | 'road' | 'rail' | 'bridge' | 'junction' | 'tunnelPortal' | 'trafficControl'
>;

/** Whether tile `i` is a plain road (no crossing, Bridge, slip road or tunnel entrance). */
function plainRoad(world: Omit<ControlTiles, 'trafficControl'>, i: number): boolean {
  return (
    world.road[i] === 1 &&
    world.rail[i] === 0 &&
    world.bridge[i] === 0 &&
    world.junction[i] === 0 &&
    world.tunnelPortal[i] === 0
  );
}

/** Whether a Layer code is a speed camera or a speed camera van. */
export function isCameraCode(code: number): boolean {
  return code === TrafficControl.SpeedCamera || code === TrafficControl.SpeedCameraVan;
}

/** Whether a Layer code is a crossing or a central reservation (ADR-0018). */
export function isCrossingCode(code: number): boolean {
  return code >= TrafficControl.Zebra && code <= TrafficControl.Reservation;
}

/** Whether a Layer code goes on a straight road (cameras, crossings and central reservations). */
export function isStraightCode(code: number): boolean {
  return isCameraCode(code) || isCrossingCode(code);
}

/** Whether tile `i` can hold the control with Layer code `code`. */
function fits(world: Omit<ControlTiles, 'trafficControl'>, i: number, code: number): boolean {
  if (!plainRoad(world, i)) return false;
  const arms = roadArms(world, i);
  return isStraightCode(code) ? isStraightMask(arms) : isJunctionMask(arms);
}

/**
 * The control on tile `i`, or `None` where the tile can no longer hold it (a road was removed or
 * added beside it, or rail laid across it): it then does nothing, costs nothing and is not drawn.
 * Removing a road clears such controls (`clearStrandedControls`).
 */
export function controlAt(world: ControlTiles, i: number): TrafficControl {
  const code = world.trafficControl[i]!;
  if (controlId(code) === null || !fits(world, i, code)) return TrafficControl.None;
  return code as TrafficControl;
}

/** What a tile already holding the control is told. */
const ALREADY: Readonly<Record<TrafficControlId, string>> = {
  lights: 'There are already traffic lights here',
  roundabout: 'There is already a roundabout here',
  speedCamera: 'There is already a speed camera here',
  speedCameraVan: 'There is already a speed camera van here',
  zebra: 'There is already a zebra crossing here',
  pelican: 'There is already a pelican crossing here',
  puffin: 'There is already a puffin crossing here',
  toucan: 'There is already a toucan crossing here',
  pegasus: 'There is already a pegasus crossing here',
  reservation: 'There is already a central reservation here',
};

/** What a control on straight road is called in a problem ("Speed cameras go on ..."). */
function straightName(control: TrafficControlId): string {
  if (control === 'speedCamera' || control === 'speedCameraVan') return 'Speed cameras';
  if (control === 'reservation') return 'A central reservation';
  return 'Crossings';
}

/** Why `control` cannot go on tile (x, y), or null when it can. */
export function trafficControlProblem(
  world: World,
  x: number,
  y: number,
  control: TrafficControlId,
): string | null {
  if (!inBounds(world, x, y)) return 'Off the map';
  const i = tileIndex(world, x, y);
  if (world.trafficControl[i] === CONTROL_CODE[control]) return ALREADY[control];
  const straight = isStraightCode(CONTROL_CODE[control]);
  const what = straightName(control);
  const goes = what === 'A central reservation' ? 'goes' : 'go';
  const needs = what === 'A central reservation' ? 'needs' : 'need';
  if (!onGround(world, 'road', i))
    return straight
      ? `${what} ${goes} on a straight road`
      : 'Traffic lights and roundabouts go on a road junction';
  if (
    world.bridge[i] !== 0 ||
    world.rail[i] === 1 ||
    world.motorway[i] === 1 ||
    world.junction[i] === 1 ||
    world.tunnelPortal[i] !== 0
  )
    return straight
      ? `${what} ${needs} a plain road, not a level crossing, bridge, slip road or tunnel entrance`
      : 'They need a plain road junction, not a crossing, bridge, slip road or tunnel entrance';
  if (!fits(world, i, CONTROL_CODE[control]))
    return straight
      ? `${what} ${goes} on a straight road, not a corner, junction or dead end`
      : 'Traffic lights and roundabouts go where three or four roads meet';
  return null;
}

/** Monthly upkeep of the control on tile `i` (0 for none, or one not in effect). */
export function controlUpkeep(world: ControlTiles, i: number): number {
  if (world.trafficControl[i] === TrafficControl.None) return 0;
  const id = controlId(controlAt(world, i));
  return id ? TRAFFIC_CONTROL_TYPES[id].upkeep : 0;
}

/** Percentage added to the road capacity of tile `i` by the control running it. */
export function controlCapacityBonus(world: ControlTiles, i: number): number {
  if (world.trafficControl[i] === TrafficControl.None) return 0;
  const id = controlId(controlAt(world, i));
  return id ? TRAFFIC_CONTROL_TYPES[id].capacityBonusPercent : 0;
}

/** Noise a speed camera (or other control) on tile `i` takes off the street round it. */
export function controlNoiseReduction(
  world: ControlTiles,
  i: number,
): { amount: number; range: number } | null {
  if (world.trafficControl[i] === TrafficControl.None) return null;
  const id = controlId(controlAt(world, i));
  if (!id) return null;
  const { noiseReduction, noiseRange } = TRAFFIC_CONTROL_TYPES[id];
  return noiseReduction > 0 ? { amount: noiseReduction, range: noiseRange } : null;
}

/**
 * Clears the control on every tile in `tiles` and on their neighbours that can no longer hold it
 * (a road was removed from beside it, or from under it). `touch` records each change.
 */
export function clearStrandedControls(
  world: World,
  tiles: Iterable<number>,
  touch: (i: number) => void,
): void {
  const check = (j: number): void => {
    const code = world.trafficControl[j]!;
    if (code === TrafficControl.None || fits(world, j, code)) return;
    touch(j);
    world.trafficControl[j] = TrafficControl.None;
  };
  for (const i of tiles) {
    const x = i % world.width;
    const y = (i - x) / world.width;
    check(i);
    for (const n of NEIGHBOURS)
      if (inBounds(world, x + n.x, y + n.y)) check(tileIndex(world, x + n.x, y + n.y));
  }
}
