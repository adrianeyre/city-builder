/**
 * Every theme, light and dark, meets WCAG 2.2 AA colour contrast: 4.5:1 for text (1.4.3) and 3:1
 * for control outlines, focus rings and graphics the player needs (1.4.11). Translucent HUD panels
 * are judged over both a black and a white map behind them, the two extremes.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { composite, contrast, parseHex } from '../../src/ui/colour';
import { cssVariables, THEME_IDS, THEMES, type Palette } from '../../src/ui/themes';

const TEXT = 4.5;
const GRAPHIC = 3;

/** `colour` over each of `grounds`, or as is when it is solid. */
function over(colour: string, grounds: string[]): string[] {
  return parseHex(colour).a === 1 ? [colour] : grounds.map((g) => composite(colour, g));
}

function grounds(p: Palette) {
  const panel = over(p.panelBg, ['#000000', '#ffffff']);
  const solid = [p.surface, p.surfaceRaised];
  const all = [...panel, ...solid];
  return {
    panel,
    solid,
    all,
    controls: [...over(p.controlBg, all), ...over(p.controlHover, all)],
    tints: [p.tintInfo, p.tintWarning, p.tintDanger].flatMap((t) => over(t, all)),
    track: over(p.track, panel),
  };
}

function expectAll(fg: string, backgrounds: string[], minimum: number, what: string): void {
  for (const bg of backgrounds) {
    expect(contrast(fg, bg), `${what} ${fg} on ${bg}`).toBeGreaterThanOrEqual(minimum);
  }
}

describe('theme colours (WCAG 2.2 AA)', () => {
  it('offers six themes', () => {
    expect(THEME_IDS).toHaveLength(6);
    expect(new Set(THEME_IDS.map((id) => THEMES[id].name)).size).toBe(6);
  });

  for (const id of THEME_IDS) {
    for (const scheme of ['light', 'dark'] as const) {
      describe(`${THEMES[id].name} (${scheme})`, () => {
        const p = THEMES[id][scheme];
        const g = grounds(p);

        it('text is at least 4.5:1 on panels, surfaces and buttons', () => {
          for (const key of ['text', 'textMuted', 'link', 'danger', 'success'] as const) {
            expectAll(p[key], g.all, TEXT, key);
          }
          expectAll(p.text, g.controls, TEXT, 'button text');
        });

        it('text is at least 4.5:1 on tinted notes and warnings', () => {
          for (const key of ['text', 'textMuted', 'danger'] as const) {
            expectAll(p[key], g.tints, TEXT, key);
          }
        });

        it('text on accent and danger fills is at least 4.5:1', () => {
          expect(contrast(p.onAccent, p.accent)).toBeGreaterThanOrEqual(TEXT);
          expect(contrast(p.onDanger, p.danger)).toBeGreaterThanOrEqual(TEXT);
        });

        it('focus rings, control outlines and meters are at least 3:1', () => {
          expectAll(p.accent, g.all, GRAPHIC, 'accent');
          expectAll(p.panelBorderStrong, g.all, GRAPHIC, 'panelBorderStrong');
          expectAll(p.accent, g.track, GRAPHIC, 'meter fill');
          expectAll(p.danger, g.track, GRAPHIC, 'meter fill over');
        });

        it('the guide, compass and demand bars are at least 3:1 on the panels', () => {
          for (const key of ['guide', 'trackMark', 'compassNorth', 'compassSouth'] as const) {
            expectAll(p[key], g.panel, GRAPHIC, key);
          }
          for (const key of [
            'demandResidential',
            'demandCommercial',
            'demandIndustrial',
          ] as const) {
            expectAll(p[key], [...g.panel, ...g.track], GRAPHIC, key);
          }
        });

        it('defines every colour as hex', () => {
          for (const [name, value] of cssVariables(p)) {
            expect(() => parseHex(value), name).not.toThrow();
          }
        });
      });
    }
  }
});

describe('stylesheets use the theme', () => {
  const files = [
    'src/ui/global.css',
    ...[
      'App',
      'CursorHint',
      'DemandBars',
      'DragGrip',
      'GoalsPanel',
      'HeatmapLegend',
      'InfoPanel',
      'NotificationsFeed',
      'QueryPanel',
      'ContinueDialog',
      'BankruptDialog',
      'ImportDialog',
      'Icon',
      'ModalDialog',
      'Sheet',
      'hub/AdvisorsSection',
      'hub/BudgetSection',
      'hub/DisastersSection',
      'hub/NewCitySection',
      'hub/SavesSection',
      'hub/SettingsSection',
      'ToolPalette',
      'TopBar',
      'ViewOptions',
      'footer/Footer',
    ].map((name) => `src/ui/${name}.svelte`),
  ];
  const declared = new Set(cssVariables(THEMES.harbour.dark).map(([name]) => name));
  declared.add('--panel-fg');
  declared.add('--ui-scale');
  // The room the docked tool menu takes at each edge of the HUD (lengths), not colours.
  declared.add('--dock-left');
  declared.add('--dock-right');
  // The space above a side sheet's content (a length), which a sticky bar pulls itself over.
  declared.add('--sheet-body-inset');
  // Shape, depth and motion tokens from global.css (lengths, shadows and timings).
  for (const token of [
    '--radius-sm',
    '--radius-md',
    '--radius-lg',
    '--elevation-low',
    '--elevation-mid',
    '--elevation-high',
    '--motion-fast',
    '--motion-enter',
    '--ease-out',
    '--sheet-width',
    '--choice-min',
  ])
    declared.add(token);

  for (const file of files) {
    it(`${file} has no hard-coded colours and only known variables`, () => {
      const source = readFileSync(file, 'utf8');
      const styles = file.endsWith('.css')
        ? source
        : source.slice(source.indexOf('<style>')) +
          // Inline SVG colours in the markup.
          [...source.matchAll(/(?:fill|stroke)="([^"]+)"/g)].map((m) => m[1]).join(' ');
      expect(styles).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
      for (const [, name] of styles.matchAll(/var\((--[a-z-]+)/g)) {
        expect(declared, `${file} uses ${name}`).toContain(name);
      }
    });
  }
});
