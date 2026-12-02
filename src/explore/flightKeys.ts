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

/** The rows shared by every aircraft, after its own. */
const SHARED: readonly FlightKey[] = [
  { keys: ['V'], action: 'First or third person' },
  { keys: ['Esc'], action: 'Back to the map' },
];

/** The card's rows for `kind`: its flying keys, then the camera and the way back. */
export function flightKeys(kind: AircraftKind): readonly FlightKey[] {
  return [...(kind === 'plane' ? PLANE : HELICOPTER), ...SHARED];
}

/** The card's title for `kind`. */
export function flightKeysTitle(kind: AircraftKind): string {
  return kind === 'plane' ? 'Flying the plane' : 'Flying the helicopter';
}
