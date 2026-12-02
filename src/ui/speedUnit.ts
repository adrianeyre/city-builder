/**
 * The unit Explore's speedometer shows: kilometres or miles an hour. The player switches it by
 * clicking the speed, and the choice is kept in `localStorage` (guarded: storage can be missing
 * or blocked, and then the default is used for the visit).
 */

export type SpeedUnit = 'kmh' | 'mph';

export const SPEED_UNIT_KEY = 'city-builder:speed-unit';

/** Miles in a kilometre. */
const MILES_PER_KM = 0.621371;

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadSpeedUnit(store: Storage | null = storage()): SpeedUnit {
  try {
    return store?.getItem(SPEED_UNIT_KEY) === 'mph' ? 'mph' : 'kmh';
  } catch {
    return 'kmh';
  }
}

export function saveSpeedUnit(unit: SpeedUnit, store: Storage | null = storage()): void {
  try {
    store?.setItem(SPEED_UNIT_KEY, unit);
  } catch {
    // Storage is unavailable: the unit still applies for this visit.
  }
}

/** A speed in km/h shown in `unit`, rounded to a whole number. */
export function showSpeed(kmh: number, unit: SpeedUnit): number {
  return Math.round(unit === 'mph' ? kmh * MILES_PER_KM : kmh);
}

/** The unit's label: "km/h" or "mph". */
export function unitLabel(unit: SpeedUnit): string {
  return unit === 'mph' ? 'mph' : 'km/h';
}
