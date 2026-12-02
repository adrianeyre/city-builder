/**
 * The player's volume sliders, kept in `localStorage` between visits. Storage can be missing,
 * full or blocked (private windows, disabled cookies), so every access is guarded and the
 * defaults are used whenever it fails.
 */
import { clampVolumes, DEFAULT_VOLUMES, type Volumes } from './select';

/** The `localStorage` key the volumes are saved under. */
export const VOLUMES_STORAGE_KEY = 'city-builder:volumes';

/** The part of the Web Storage API the settings need, so tests can pass a fake. */
export type VolumeStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** The browser's `localStorage`, or null when it is unavailable or access throws. */
function browserStorage(): VolumeStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The saved volumes, or `DEFAULT_VOLUMES` when none are saved or storage is unavailable. */
export function loadVolumes(storage: VolumeStorage | null = browserStorage()): Volumes {
  if (!storage) return DEFAULT_VOLUMES;
  try {
    const raw = storage.getItem(VOLUMES_STORAGE_KEY);
    if (raw === null) return DEFAULT_VOLUMES;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_VOLUMES;
    return clampVolumes(parsed as Partial<Record<keyof Volumes, unknown>>);
  } catch {
    return DEFAULT_VOLUMES;
  }
}

/** Saves the volumes (clamped); false when storage is unavailable or the write fails. */
export function saveVolumes(
  volumes: Volumes,
  storage: VolumeStorage | null = browserStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(VOLUMES_STORAGE_KEY, JSON.stringify(clampVolumes(volumes)));
    return true;
  } catch {
    return false;
  }
}
