/**
 * Player settings (PRD §7 Accessibility): UI scale, colour mode and theme, reduced motion, rebound
 * keys and edge-scroll,
 * kept in local storage between visits. Storage can be missing or full (private windows,
 * blocked site data), so every read and write is guarded and the defaults always work.
 */
import { isKeyOverrides, type KeyOverrides } from '../input/keymap';
import {
  DEFAULT_COLOUR_MODE,
  DEFAULT_THEME,
  isColourMode,
  isThemeId,
  type ColourMode,
  type ThemeId,
} from './themes';

export type ReducedMotion = 'system' | 'on' | 'off';

export interface Settings {
  /** HUD scale in percent, from `UI_SCALE.min` to `UI_SCALE.max`. */
  readonly uiScale: number;
  /** Light, dark, or follow the system's setting. */
  readonly colourMode: ColourMode;
  readonly theme: ThemeId;
  readonly reducedMotion: ReducedMotion;
  readonly edgeScroll: boolean;
  /** The player's rebound keys (only those that differ from the defaults). */
  readonly keys: KeyOverrides;
  /** Show the welcome page when the game opens without a shared link. */
  readonly showIntro: boolean;
}

export const UI_SCALE = { min: 75, max: 150, step: 5 } as const;

export const DEFAULT_SETTINGS: Settings = {
  uiScale: 100,
  colourMode: DEFAULT_COLOUR_MODE,
  theme: DEFAULT_THEME,
  reducedMotion: 'system',
  edgeScroll: true,
  keys: {},
  showIntro: true,
};

const KEY = 'city-builder:settings';
const TUTORIAL_KEY = 'city-builder:tutorial-done';

/** Minimal storage, so tests can pass a fake. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function storage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return DEFAULT_SETTINGS.uiScale;
  const stepped = Math.round(scale / UI_SCALE.step) * UI_SCALE.step;
  return Math.min(UI_SCALE.max, Math.max(UI_SCALE.min, stepped));
}

/** Settings from storage, with anything missing or malformed replaced by its default. */
export function loadSettings(store: StorageLike | null = storage()): Settings {
  try {
    const raw = store?.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<Record<keyof Settings, unknown>>;
    return {
      uiScale:
        typeof parsed.uiScale === 'number' ? clampScale(parsed.uiScale) : DEFAULT_SETTINGS.uiScale,
      colourMode: isColourMode(parsed.colourMode) ? parsed.colourMode : DEFAULT_SETTINGS.colourMode,
      theme: isThemeId(parsed.theme) ? parsed.theme : DEFAULT_SETTINGS.theme,
      reducedMotion:
        parsed.reducedMotion === 'on' ||
        parsed.reducedMotion === 'off' ||
        parsed.reducedMotion === 'system'
          ? parsed.reducedMotion
          : DEFAULT_SETTINGS.reducedMotion,
      edgeScroll:
        typeof parsed.edgeScroll === 'boolean' ? parsed.edgeScroll : DEFAULT_SETTINGS.edgeScroll,
      keys: isKeyOverrides(parsed.keys) ? parsed.keys : {},
      showIntro:
        typeof parsed.showIntro === 'boolean' ? parsed.showIntro : DEFAULT_SETTINGS.showIntro,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: Settings, store: StorageLike | null = storage()): void {
  try {
    store?.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage is unavailable: the settings still apply for this visit.
  }
}

/** The reduced-motion setting as the renderer takes it: true, false, or null (follow the system). */
export function reducedMotionFlag(setting: ReducedMotion): boolean | null {
  return setting === 'system' ? null : setting === 'on';
}

/** True once the guided first city was finished or skipped. */
export function tutorialDone(store: StorageLike | null = storage()): boolean {
  try {
    return store?.getItem(TUTORIAL_KEY) === '1';
  } catch {
    return false;
  }
}

export function markTutorialDone(store: StorageLike | null = storage()): void {
  try {
    store?.setItem(TUTORIAL_KEY, '1');
  } catch {
    // Without storage the guide is offered again next visit; it can be skipped.
  }
}
