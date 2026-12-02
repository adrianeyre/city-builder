/** Volume sliders persist in localStorage, falling back to the defaults (PRD §7). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_VOLUMES } from '../../src/audio/select';
import {
  loadVolumes,
  saveVolumes,
  VOLUMES_STORAGE_KEY,
  type VolumeStorage,
} from '../../src/audio/settings';

function fakeStorage(): VolumeStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
  };
}

const broken: VolumeStorage = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
};

describe('volume settings', () => {
  it('round-trips through storage under the documented key', () => {
    const storage = fakeStorage();
    expect(
      saveVolumes({ master: 0.2, ambient: 0.3, effects: 0.4, effectsOn: false }, storage),
    ).toBe(true);
    expect(storage.items.has(VOLUMES_STORAGE_KEY)).toBe(true);
    expect(VOLUMES_STORAGE_KEY).toBe('city-builder:volumes');
    expect(loadVolumes(storage)).toEqual({
      master: 0.2,
      ambient: 0.3,
      effects: 0.4,
      effectsOn: false,
    });
  });

  it('returns the defaults when nothing is saved', () => {
    expect(loadVolumes(fakeStorage())).toEqual(DEFAULT_VOLUMES);
  });

  it('returns the defaults when storage is unavailable or throws', () => {
    expect(loadVolumes(null)).toEqual(DEFAULT_VOLUMES);
    expect(loadVolumes(broken)).toEqual(DEFAULT_VOLUMES);
    expect(saveVolumes(DEFAULT_VOLUMES, null)).toBe(false);
    expect(saveVolumes(DEFAULT_VOLUMES, broken)).toBe(false);
  });

  it('survives corrupt or out-of-range saved values', () => {
    const storage = fakeStorage();
    storage.items.set(VOLUMES_STORAGE_KEY, '{not json');
    expect(loadVolumes(storage)).toEqual(DEFAULT_VOLUMES);
    storage.items.set(VOLUMES_STORAGE_KEY, '42');
    expect(loadVolumes(storage)).toEqual(DEFAULT_VOLUMES);
    storage.items.set(VOLUMES_STORAGE_KEY, JSON.stringify({ master: 5, effects: -2 }));
    expect(loadVolumes(storage)).toEqual({
      master: 1,
      ambient: DEFAULT_VOLUMES.ambient,
      effects: 0,
      // Saved before sound effects could be switched off: they stay on.
      effectsOn: true,
    });
  });
});
