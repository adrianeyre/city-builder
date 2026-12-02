/**
 * Applies the colour theme and mode to the page: the palette's colours as custom properties on
 * `<html>`, `color-scheme` so native controls and scrollbars match, and the browser's theme colour.
 * In the `system` mode it follows the system's light or dark setting as it changes.
 */
import {
  cssVariables,
  resolveScheme,
  THEMES,
  type ColourMode,
  type ColourScheme,
  type ThemeId,
} from './themes';

export interface Appearance {
  readonly theme: ThemeId;
  readonly colourMode: ColourMode;
}

const DARK_QUERY = '(prefers-color-scheme: dark)';

let current: Appearance | null = null;
let query: MediaQueryList | null | undefined;

function systemQuery(): MediaQueryList | null {
  if (query === undefined) {
    query = typeof matchMedia === 'function' ? matchMedia(DARK_QUERY) : null;
    query?.addEventListener('change', () => {
      if (current?.colourMode === 'system') paint(current);
    });
  }
  return query;
}

/** The scheme shown for `mode` now. Without a system preference to read, dark (the game's original look). */
export function currentScheme(mode: ColourMode): ColourScheme {
  return resolveScheme(mode, systemQuery()?.matches ?? true);
}

function paint({ theme, colourMode }: Appearance): void {
  if (typeof document === 'undefined') return;
  const scheme = currentScheme(colourMode);
  const palette = THEMES[theme][scheme];
  const root = document.documentElement;
  for (const [name, value] of cssVariables(palette)) root.style.setProperty(name, value);
  root.style.colorScheme = scheme;
  root.dataset['theme'] = theme;
  root.dataset['colourScheme'] = scheme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.pageBg);
}

export function applyAppearance(appearance: Appearance): void {
  current = { theme: appearance.theme, colourMode: appearance.colourMode };
  paint(current);
}
