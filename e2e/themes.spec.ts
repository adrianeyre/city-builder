/**
 * Colour mode (System, Light, Dark) and the six themes in Settings. Every theme in both schemes is
 * checked with axe (WCAG 2.2 AA) over the HUD, the footer and the Settings dialog.
 */
import { AxeBuilder } from './axe';
import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['harbour', 'parkland', 'terracotta', 'twilight', 'graphite', 'high-contrast'];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

async function expectNoViolations(page: Page, include?: string): Promise<void> {
  let builder = new AxeBuilder({ page }).withTags(WCAG_22_AA);
  if (include) builder = builder.include(include);
  const { violations } = await builder.analyze();
  expect(
    violations.map(
      (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
    ),
  ).toEqual([]);
}

async function waitForGame(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
}

const scheme = (page: Page) =>
  page.evaluate(() => document.documentElement.dataset['colourScheme']);
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset['theme']);

test('the colour mode follows the system by default, and Light or Dark override it', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./?seed=1665&size=64');
  await waitForGame(page);
  expect(await scheme(page)).toBe('dark');
  expect(await theme(page)).toBe('harbour');
  // The system setting changing while playing is followed straight away.
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => scheme(page)).toBe('light');

  await page.keyboard.press(',');
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'Match the system setting' })).toBeChecked();
  await dialog.getByRole('radio', { name: 'Dark', exact: true }).check();
  expect(await scheme(page)).toBe('dark');
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await scheme(page)).toBe('dark');

  // The themes are one radio group, chosen with the arrow keys like any other.
  await dialog.getByRole('radio', { name: /^Harbour/ }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(dialog.getByRole('radio', { name: /^Parkland/ })).toBeChecked();
  expect(await theme(page)).toBe('parkland');
  expect(
    await page.evaluate(() =>
      document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
    ),
  ).toBe('#1d2e23');

  // Both are kept for the next visit.
  await page.reload();
  await waitForGame(page);
  expect(await scheme(page)).toBe('dark');
  expect(await theme(page)).toBe('parkland');
});

for (const id of THEMES) {
  for (const colourMode of ['light', 'dark'] as const) {
    test(`the ${id} theme meets WCAG 2.2 AA in axe-core (${colourMode})`, async ({ page }) => {
      await page.addInitScript(
        (settings) => localStorage.setItem('city-builder:settings', JSON.stringify(settings)),
        { theme: id, colourMode },
      );
      await page.goto('./?seed=1665&size=64');
      await waitForGame(page);
      expect(await theme(page)).toBe(id);
      expect(await scheme(page)).toBe(colourMode);
      await expectNoViolations(page);
      await page.keyboard.press(',');
      await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
      await expectNoViolations(page, 'dialog[open]');
    });
  }
}
