/**
 * The keys that fly each kind of aircraft, shown in a card beside the view while flying one so
 * the player need not open the Controls list. They match `input.ts` (and `docs/controls.md`). Pure.
 */
import type { AircraftKind } from './flying';

/** One row of the card: the keys (each drawn as its own key cap) and what they do. */
export interface FlightKey {
  readonly keys: readonly string[];
  readonly action: string;
}

const PLANE: readonly FlightKey[] = [
  { keys: ['W', 'S'], action: 'Throttle up / down' },
  { keys: ['↑', '↓'], action: 'Nose up / down' },
  { keys: ['A', 'D'], action: 'Bank left / right (steer on the ground)' },
  { keys: ['Space'], action: 'Wheel brakes' },
  { keys: ['E'], action: 'Get out (on the ground)' },
];

const HELICOPTER: readonly FlightKey[] = [
  { keys: ['↑', '↓'], action: 'Climb / descend (once the rotor is up to speed)' },
  { keys: ['W', 'S'], action: 'Fly forwards / back' },
  { keys: ['A', 'D'], action: 'Turn left / right' },
  { keys: ['E'], action: 'Get out (on the ground)' },
];

/** A rocket and a hot-air balloon lift and steer as a helicopter does, with their own words. */
const ROCKET: readonly FlightKey[] = [
  { keys: ['↑', '↓'], action: 'Fire the engines to climb / ease off to descend' },
  { keys: ['W', 'S'], action: 'Fly forwards / back' },
  { keys: ['A', 'D'], action: 'Turn left / right' },
  { keys: ['E'], action: 'Get out (on the ground)' },
];

const BALLOON: readonly FlightKey[] = [
  { keys: ['↑', '↓'], action: 'Fire the burner to rise / vent to sink' },
  { keys: ['W', 'S'], action: 'Drift forwards / back' },
  { keys: ['A', 'D'], action: 'Turn left / right' },
  { keys: ['E'], action: 'Get out (on the ground)' },
];

/** Which special craft a model is (a rocket or a balloon), or null for a plane or helicopter. */
function craftOf(model: string | null | undefined): 'rocket' | 'balloon' | null {
  if (model?.startsWith('rocket-')) return 'rocket';
  if (model?.startsWith('balloon-')) return 'balloon';
  return null;
}

/** The rows shared by every aircraft, after its own. */
const SHARED: readonly FlightKey[] = [
  { keys: ['V'], action: 'First or third person' },
  { keys: ['Esc'], action: 'Back to the map' },
];

/**
 * The card's rows for `kind` (and `model`, the craft flown, for a rocket or balloon): its flying
 * keys, then the camera and the way back.
 */
export function flightKeys(kind: AircraftKind, model?: string | null): readonly FlightKey[] {
  const craft = craftOf(model);
  const own =
    craft === 'rocket'
      ? ROCKET
      : craft === 'balloon'
        ? BALLOON
        : kind === 'plane'
          ? PLANE
          : HELICOPTER;
  return [...own, ...SHARED];
}

/** The card's title for `kind` (and `model`, the craft flown). */
export function flightKeysTitle(kind: AircraftKind, model?: string | null): string {
  const craft = craftOf(model);
  if (craft) return `Flying the ${craft}`;
  return kind === 'plane' ? 'Flying the plane' : 'Flying the helicopter';
}
