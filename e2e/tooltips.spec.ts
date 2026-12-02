import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';

// A returning player: the first-city guide was already finished.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

async function waitForGame(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
}

/** Each item in the top bar and the view options, and the words its tooltip starts with. */
const ITEMS: [testId: string, starts: string][] = [
  ['date', 'Date in the city'],
  ['season', 'Season'],
  ['funds', 'Funds'],
  ['population', 'Population'],
  ['jobs', 'Jobs'],
  ['demand-residential', 'Residential demand'],
  ['demand-commercial', 'Commercial demand'],
  ['demand-industrial', 'Industrial demand'],
  ['power', 'Power'],
  ['water', 'Water'],
  ['speed-paused', 'Pause'],
  ['speed-1x', 'Normal speed'],
  ['speed-2x', 'Double speed'],
  ['speed-4x', 'Quadruple speed'],
  ['undo', 'Undo'],
  ['redo', 'Redo'],
  ['open-advisors', 'Advisors'],
  ['open-disasters', 'Disasters'],
  ['open-settings', 'Settings'],
  ['open-saves', 'Save / load'],
  ['pan-up', 'Pan up'],
  ['pan-left', 'Pan left'],
  ['pan-right', 'Pan right'],
  ['pan-down', 'Pan down'],
  ['rotate-anticlockwise', 'Rotate the map anticlockwise'],
  ['compass', 'Compass'],
  ['rotate-clockwise', 'Rotate the map clockwise'],
  ['view-options-close', 'Hide view options'],
];

test('hovering any top-bar or view-options item names it in a tooltip', async ({ page }) => {
  // Every hover waits for the map to redraw: on CI's software-drawn map it takes minutes.
  test.slow();
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('./?seed=1665&size=64');
  await waitForGame(page);
  const tip = page.getByRole('tooltip');

  for (const [testId, starts] of ITEMS) {
    await page.getByTestId(testId).hover();
    await expect(tip, testId).toBeVisible();
    await expect(tip, testId).toHaveText(new RegExp(`^${starts.replace(/[/]/g, '\\/')}`));
  }

  const labelled: [name: RegExp, starts: string][] = [
    [/^Zoom out$/, 'Zoom out'],
    [/^Zoom in$/, 'Zoom in'],
  ];
  for (const [name, starts] of labelled) {
    await page.getByRole('button', { name }).hover();
    await expect(tip).toHaveText(new RegExp(`^${starts}`));
  }
  for (const [testId, starts] of [
    ['heatmap', 'Heatmap'],
    ['edge-scroll', 'Edge-scroll'],
    ['see-through', 'See-through'],
  ]) {
    await page.getByTestId(testId!).locator('xpath=..').hover();
    await expect(tip, testId).toHaveText(new RegExp(`^${starts}`));
  }

  // Escape dismisses it (WCAG 1.4.13).
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();

  // Closed, the view options leave a "View" button that is named too.
  await page.getByTestId('view-options-close').click();
  await page.getByTestId('view-options-open').hover();
  await expect(tip).toHaveText(/^Show view options/);
});

test('keyboard focus shows the tooltip too', async ({ page }) => {
  await page.goto('./?seed=1665&size=64');
  await waitForGame(page);
  await page.getByTestId('open-settings').focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('tooltip')).toHaveText(/^Settings/);
});
