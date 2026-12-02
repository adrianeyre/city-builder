/**
 * The interface's colour themes. Each theme has a light and a dark palette; the colour mode setting
 * picks one (or follows the system). Every palette meets WCAG 2.2 AA, checked by
 * tests/ui/contrast.test.ts: text 4.5:1 and control outlines, focus rings and meaningful graphics
 * 3:1 against everything they sit on, with translucent panels judged over both a black and a white
 * map behind them.
 *
 * The map itself is game art and is not themed.
 */

export const THEME_IDS = [
  'harbour',
  'parkland',
  'terracotta',
  'twilight',
  'graphite',
  'high-contrast',
] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const COLOUR_MODES = ['system', 'light', 'dark'] as const;
export type ColourMode = (typeof COLOUR_MODES)[number];
export type ColourScheme = Exclude<ColourMode, 'system'>;

/** Colours are `#rrggbb`, or `#rrggbbaa` for translucent ones. Each becomes a `--kebab-case` CSS variable. */
export interface Palette {
  /** Behind the map and footer. */
  readonly pageBg: string;
  /** Translucent HUD panels over the map. */
  readonly panelBg: string;
  /** Decorative dividers. */
  readonly panelBorder: string;
  /** Control outlines (WCAG 1.4.11: 3:1). */
  readonly panelBorderStrong: string;
  /** Solid footer and dialog surfaces. */
  readonly surface: string;
  readonly surfaceRaised: string;
  readonly text: string;
  readonly textMuted: string;
  readonly link: string;
  /** Focus rings, the pressed tool, meters. */
  readonly accent: string;
  /** Text on `accent`. */
  readonly onAccent: string;
  readonly danger: string;
  /** Text on `danger`. */
  readonly onDanger: string;
  /** Good news: a met goal, money coming in. */
  readonly success: string;
  readonly controlBg: string;
  readonly controlHover: string;
  /** Behind a modal dialog. */
  readonly backdrop: string;
  readonly shadow: string;
  /** Backgrounds of notes and badges, laid over a panel. */
  readonly tintInfo: string;
  readonly tintWarning: string;
  readonly tintDanger: string;
  /** Empty part of a meter, and the zero line across the demand bars. */
  readonly track: string;
  readonly trackMark: string;
  /** The first-city guide's highlight round a tool. */
  readonly guide: string;
  readonly compassNorth: string;
  readonly compassSouth: string;
  readonly demandResidential: string;
  readonly demandCommercial: string;
  readonly demandIndustrial: string;
}

export interface Theme {
  readonly name: string;
  readonly description: string;
  readonly light: Palette;
  readonly dark: Palette;
}

export const THEMES: Record<ThemeId, Theme> = {
  harbour: {
    name: 'Harbour',
    description: 'Slate blue',
    dark: {
      pageBg: '#20303a',
      panelBg: '#161e26f0',
      panelBorder: '#ffffff1f',
      panelBorderStrong: '#8a9aa6',
      surface: '#17232b',
      surfaceRaised: '#1f2f39',
      text: '#eef3f6',
      textMuted: '#b4c4cf',
      link: '#8fcaf0',
      accent: '#5fb0e6',
      onAccent: '#0b1b26',
      danger: '#ff8a8a',
      onDanger: '#1b0d0d',
      success: '#a8d8a0',
      controlBg: '#ffffff0f',
      controlHover: '#ffffff24',
      backdrop: '#060c10b8',
      shadow: '#00000066',
      tintInfo: '#5fb0e61f',
      tintWarning: '#ffc4501f',
      tintDanger: '#ff5a5a24',
      track: '#ffffff1a',
      trackMark: '#b4c4cf',
      guide: '#ffd23c',
      compassNorth: '#ff7a6b',
      compassSouth: '#9fb0bc',
      demandResidential: '#57c26a',
      demandCommercial: '#6cb2f5',
      demandIndustrial: '#e8b04a',
    },
    light: {
      pageBg: '#dfe7ec',
      panelBg: '#f7fafbf0',
      panelBorder: '#14212a24',
      panelBorderStrong: '#6b7c88',
      surface: '#ffffff',
      surfaceRaised: '#eef3f6',
      text: '#14212a',
      textMuted: '#455662',
      link: '#0b5c94',
      accent: '#1f6fa8',
      onAccent: '#ffffff',
      danger: '#b3261e',
      onDanger: '#ffffff',
      success: '#1d6b2b',
      controlBg: '#14212a0d',
      controlHover: '#14212a1f',
      backdrop: '#14212a99',
      shadow: '#14212a33',
      tintInfo: '#1f6fa81a',
      tintWarning: '#e0a0201f',
      tintDanger: '#b3261e14',
      track: '#14212a14',
      trackMark: '#56676f',
      guide: '#a35200',
      compassNorth: '#c0392b',
      compassSouth: '#5a6b77',
      demandResidential: '#24753a',
      demandCommercial: '#1f6fa8',
      demandIndustrial: '#a8650a',
    },
  },
  parkland: {
    name: 'Parkland',
    description: 'Leafy green',
    dark: {
      pageBg: '#1d2e23',
      panelBg: '#121d16f0',
      panelBorder: '#ffffff1f',
      panelBorderStrong: '#869a8c',
      surface: '#142219',
      surfaceRaised: '#1c2e22',
      text: '#eef5ef',
      textMuted: '#b5c9b9',
      link: '#8fd6a0',
      accent: '#5cc27a',
      onAccent: '#08190d',
      danger: '#ff8a80',
      onDanger: '#1b0d0d',
      success: '#b9e6a0',
      controlBg: '#ffffff0f',
      controlHover: '#ffffff24',
      backdrop: '#050d08b8',
      shadow: '#00000066',
      tintInfo: '#5cc27a1f',
      tintWarning: '#ffc4501f',
      tintDanger: '#ff5a5a24',
      track: '#ffffff1a',
      trackMark: '#b5c9b9',
      guide: '#ffd23c',
      compassNorth: '#ff7a6b',
      compassSouth: '#a3b8a8',
      demandResidential: '#6fd07f',
      demandCommercial: '#6cb2f5',
      demandIndustrial: '#e8b04a',
    },
    light: {
      pageBg: '#dfeae2',
      panelBg: '#f8fbf8f0',
      panelBorder: '#13241a24',
      panelBorderStrong: '#68806f',
      surface: '#ffffff',
      surfaceRaised: '#eef5ef',
      text: '#13241a',
      textMuted: '#455d4c',
      link: '#1a6b33',
      accent: '#2a7a43',
      onAccent: '#ffffff',
      danger: '#b3261e',
      onDanger: '#ffffff',
      success: '#1d6b2b',
      controlBg: '#13241a0d',
      controlHover: '#13241a1f',
      backdrop: '#13241a99',
      shadow: '#13241a33',
      tintInfo: '#2a7a431a',
      tintWarning: '#e0a0201f',
      tintDanger: '#b3261e14',
      track: '#13241a14',
      trackMark: '#556b5b',
      guide: '#a35200',
      compassNorth: '#c0392b',
      compassSouth: '#5b6e60',
      demandResidential: '#24753a',
      demandCommercial: '#1f6fa8',
      demandIndustrial: '#a8650a',
    },
  },
  terracotta: {
    name: 'Terracotta',
    description: 'Warm clay',
    dark: {
      pageBg: '#33241e',
      panelBg: '#221713f0',
      panelBorder: '#ffffff1f',
      panelBorderStrong: '#a8928a',
      surface: '#261a16',
      surfaceRaised: '#33231d',
      text: '#f7eeea',
      textMuted: '#d4bfb6',
      link: '#ffb38f',
      accent: '#f08a5d',
      onAccent: '#1f0d05',
      danger: '#ff9c9c',
      onDanger: '#1f0b0b',
      success: '#b4dca0',
      controlBg: '#ffffff0f',
      controlHover: '#ffffff24',
      backdrop: '#100806b8',
      shadow: '#00000066',
      tintInfo: '#f08a5d1f',
      tintWarning: '#ffc4501f',
      tintDanger: '#ff5a5a24',
      track: '#ffffff1a',
      trackMark: '#d4bfb6',
      guide: '#ffd23c',
      compassNorth: '#ff8a7a',
      compassSouth: '#c0aaa1',
      demandResidential: '#6fd07f',
      demandCommercial: '#6cb2f5',
      demandIndustrial: '#f0b84a',
    },
    light: {
      pageBg: '#efe3dc',
      panelBg: '#fffaf7f0',
      panelBorder: '#2a181224',
      panelBorderStrong: '#8a7068',
      surface: '#fffaf7',
      surfaceRaised: '#f7ece6',
      text: '#2a1812',
      textMuted: '#664c42',
      link: '#9a3b10',
      accent: '#b04c1c',
      onAccent: '#ffffff',
      danger: '#a1121b',
      onDanger: '#ffffff',
      success: '#2a6b2f',
      controlBg: '#2a18120d',
      controlHover: '#2a18121f',
      backdrop: '#2a181299',
      shadow: '#2a181233',
      tintInfo: '#b04c1c1a',
      tintWarning: '#e0a0201f',
      tintDanger: '#a1121b14',
      track: '#2a181214',
      trackMark: '#7a5f55',
      guide: '#1f5f99',
      compassNorth: '#b3261e',
      compassSouth: '#7a645b',
      demandResidential: '#24753a',
      demandCommercial: '#1f6fa8',
      demandIndustrial: '#9a5a08',
    },
  },
  twilight: {
    name: 'Twilight',
    description: 'Dusky violet',
    dark: {
      pageBg: '#262238',
      panelBg: '#1a1726f0',
      panelBorder: '#ffffff1f',
      panelBorderStrong: '#9a93b3',
      surface: '#1d1a2b',
      surfaceRaised: '#282339',
      text: '#f0eef8',
      textMuted: '#c3bdd9',
      link: '#c4b5ff',
      accent: '#a78bfa',
      onAccent: '#160d33',
      danger: '#ff8a8a',
      onDanger: '#1b0d0d',
      success: '#a8d8a0',
      controlBg: '#ffffff0f',
      controlHover: '#ffffff24',
      backdrop: '#0a0812b8',
      shadow: '#00000066',
      tintInfo: '#a78bfa1f',
      tintWarning: '#ffc4501f',
      tintDanger: '#ff5a5a24',
      track: '#ffffff1a',
      trackMark: '#c3bdd9',
      guide: '#ffd23c',
      compassNorth: '#ff7a6b',
      compassSouth: '#aaa3c2',
      demandResidential: '#6fd07f',
      demandCommercial: '#6cb2f5',
      demandIndustrial: '#e8b04a',
    },
    light: {
      pageBg: '#e6e2f2',
      panelBg: '#fcfbfff0',
      panelBorder: '#1d183024',
      panelBorderStrong: '#77708f',
      surface: '#fdfcff',
      surfaceRaised: '#f1eef9',
      text: '#1d1830',
      textMuted: '#544c6d',
      link: '#5532c0',
      accent: '#6a4bd6',
      onAccent: '#ffffff',
      danger: '#b3261e',
      onDanger: '#ffffff',
      success: '#1d6b2b',
      controlBg: '#1d18300d',
      controlHover: '#1d18301f',
      backdrop: '#1d183099',
      shadow: '#1d183033',
      tintInfo: '#6a4bd61a',
      tintWarning: '#e0a0201f',
      tintDanger: '#b3261e14',
      track: '#1d183014',
      trackMark: '#655d7e',
      guide: '#a35200',
      compassNorth: '#c0392b',
      compassSouth: '#6b6485',
      demandResidential: '#24753a',
      demandCommercial: '#1f6fa8',
      demandIndustrial: '#a8650a',
    },
  },
  graphite: {
    name: 'Graphite',
    description: 'Neutral grey with amber',
    dark: {
      pageBg: '#262628',
      panelBg: '#18181af0',
      panelBorder: '#ffffff1f',
      panelBorderStrong: '#9a9aa0',
      surface: '#1c1c1e',
      surfaceRaised: '#2a2a2d',
      text: '#f2f2f3',
      textMuted: '#c2c2c7',
      link: '#ffcf66',
      accent: '#f5b935',
      onAccent: '#1c1400',
      danger: '#ff8a80',
      onDanger: '#1b0d0d',
      success: '#a8d8a0',
      controlBg: '#ffffff0f',
      controlHover: '#ffffff24',
      backdrop: '#000000b8',
      shadow: '#00000066',
      tintInfo: '#f5b9351f',
      tintWarning: '#ffc4501f',
      tintDanger: '#ff5a5a24',
      track: '#ffffff1a',
      trackMark: '#c2c2c7',
      guide: '#7cc4ff',
      compassNorth: '#ff7a6b',
      compassSouth: '#a8a8ae',
      demandResidential: '#6fd07f',
      demandCommercial: '#6cb2f5',
      demandIndustrial: '#e8b04a',
    },
    light: {
      pageBg: '#e4e4e7',
      panelBg: '#fafafaf0',
      panelBorder: '#1b1b1d24',
      panelBorderStrong: '#74747b',
      surface: '#ffffff',
      surfaceRaised: '#f0f0f2',
      text: '#1b1b1d',
      textMuted: '#52525a',
      link: '#7a4a00',
      accent: '#8a5600',
      onAccent: '#ffffff',
      danger: '#b3261e',
      onDanger: '#ffffff',
      success: '#1d6b2b',
      controlBg: '#1b1b1d0d',
      controlHover: '#1b1b1d1f',
      backdrop: '#1b1b1d99',
      shadow: '#1b1b1d33',
      tintInfo: '#8a56001a',
      tintWarning: '#e0a0201f',
      tintDanger: '#b3261e14',
      track: '#1b1b1d14',
      trackMark: '#62626a',
      guide: '#1f5f99',
      compassNorth: '#c0392b',
      compassSouth: '#66666e',
      demandResidential: '#24753a',
      demandCommercial: '#1f6fa8',
      demandIndustrial: '#a8650a',
    },
  },
  'high-contrast': {
    name: 'High contrast',
    description: 'Strongest contrast, solid panels',
    dark: {
      pageBg: '#000000',
      panelBg: '#000000',
      panelBorder: '#ffffff',
      panelBorderStrong: '#ffffff',
      surface: '#000000',
      surfaceRaised: '#141414',
      text: '#ffffff',
      textMuted: '#e6e6e6',
      link: '#ffff00',
      accent: '#ffff00',
      onAccent: '#000000',
      danger: '#ff9e9e',
      onDanger: '#000000',
      success: '#8cff8c',
      controlBg: '#000000',
      controlHover: '#333333',
      backdrop: '#000000e0',
      shadow: '#00000000',
      tintInfo: '#000000',
      tintWarning: '#000000',
      tintDanger: '#000000',
      track: '#333333',
      trackMark: '#ffffff',
      guide: '#00ffff',
      compassNorth: '#ff9e9e',
      compassSouth: '#ffffff',
      demandResidential: '#8cff8c',
      demandCommercial: '#7cc4ff',
      demandIndustrial: '#ffd23c',
    },
    light: {
      pageBg: '#ffffff',
      panelBg: '#ffffff',
      panelBorder: '#000000',
      panelBorderStrong: '#000000',
      surface: '#ffffff',
      surfaceRaised: '#ededed',
      text: '#000000',
      textMuted: '#1f1f1f',
      link: '#0000c0',
      accent: '#0000c0',
      onAccent: '#ffffff',
      danger: '#9c0000',
      onDanger: '#ffffff',
      success: '#005200',
      controlBg: '#ffffff',
      controlHover: '#dddddd',
      backdrop: '#000000b3',
      shadow: '#00000000',
      tintInfo: '#ffffff',
      tintWarning: '#ffffff',
      tintDanger: '#ffffff',
      track: '#dddddd',
      trackMark: '#000000',
      guide: '#b30000',
      compassNorth: '#9c0000',
      compassSouth: '#000000',
      demandResidential: '#005200',
      demandCommercial: '#0000c0',
      demandIndustrial: '#7a4a00',
    },
  },
};

export const DEFAULT_THEME: ThemeId = 'harbour';
export const DEFAULT_COLOUR_MODE: ColourMode = 'system';

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}

export function isColourMode(value: unknown): value is ColourMode {
  return typeof value === 'string' && (COLOUR_MODES as readonly string[]).includes(value);
}

/** The palette's colours as CSS custom properties, such as `--page-bg`. */
export function cssVariables(palette: Palette): [string, string][] {
  return Object.entries(palette).map(([key, value]) => [
    `--${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`,
    value as string,
  ]);
}

/** The scheme to show: the mode chosen, or the system's when the mode is `system`. */
export function resolveScheme(mode: ColourMode, systemPrefersDark: boolean): ColourScheme {
  if (mode !== 'system') return mode;
  return systemPrefersDark ? 'dark' : 'light';
}
