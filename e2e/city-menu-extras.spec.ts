import { AxeBuilder } from './axe';
import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';

/**
 * The City menu's Explorer tab (dress the Explorer from the map), Random's Keep and Discard, and
 * the Overview's tax and season controls.
 */

test.beforeEach(async ({ page }) => {
  // The Explorer preview stands still (it draws only when the look changes): turning a whole
  // dressed Explorer every frame in software rendering would slow every click here.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
  await page.goto('./?seed=1665&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
});

const savedLook = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('city-builder:explorer') ?? 'null'));

async function noViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .include('dialog[open]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

test('the City menu has an Explorer tab that dresses the Explorer from the map', async ({
  page,
}) => {
  await page.getByTestId('open-overview').click();
  await page.getByTestId('sheet-tab-explorer').click();
  const dialog = page.getByRole('dialog', { name: 'Explorer: Figure and Outfit' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('explorer-figure-sam')).toBeVisible();
  // The first male Figure is Adrian.
  await expect(
    dialog.locator('label', { has: page.getByTestId('explorer-figure-sam') }),
  ).toContainText('Adrian');
  await dialog.getByTestId('explorer-figure-sam').check();
  expect((await savedLook(page)).figure).toBe('sam');
  // The parts row switches to an Outfit slot.
  await dialog.getByTestId('explorer-part-top').click();
  await expect(dialog.getByTestId('explorer-part-top')).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('input[name="explorer-top"]').first()).toBeVisible();
  await noViolations(page);
});

test('Random tries a look on: Discard goes back, Keep saves it', async ({ page }) => {
  await page.getByTestId('open-overview').click();
  await page.getByTestId('sheet-tab-explorer').click();
  const random = page.getByTestId('explorer-random');
  await expect(random).toBeEnabled({ timeout: 30_000 * CI_SLOWDOWN });
  await page.getByTestId('explorer-figure-ana').check();
  const before = await savedLook(page);

  // Discard: back to the look from before, and nothing new saved.
  await random.click();
  await expect(page.getByTestId('explorer-random-choice')).toBeVisible();
  await expect(random).toHaveText(/Another/);
  await noViolations(page);
  await random.click();
  expect(await savedLook(page)).toEqual(before);
  await page.getByTestId('explorer-random-discard').click();
  await expect(page.getByTestId('explorer-random-choice')).toBeHidden();
  await expect(page.getByTestId('explorer-figure-ana')).toBeChecked();
  expect(await savedLook(page)).toEqual(before);

  // Keep: the random look is saved. Try until it differs from the one before (it usually does).
  let kept = before;
  for (let attempt = 0; attempt < 5 && JSON.stringify(kept) === JSON.stringify(before); attempt++) {
    await random.click();
    await page.getByTestId('explorer-random-keep').click();
    await expect(page.getByTestId('explorer-random-choice')).toBeHidden();
    kept = await savedLook(page);
  }
  expect(kept).not.toEqual(before);

  // A random look still on trial when the menu closes is discarded.
  await random.click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await savedLook(page)).toEqual(kept);
});

test('the Overview raises and lowers taxes and changes the season', async ({ page }) => {
  await page.getByTestId('open-overview').click();
  const rate = page.getByTestId('overview-tax-rate');
  const start = await page.evaluate(() => window.__cityBuilder!.state.taxRate);
  await expect(rate).toHaveText(`${start}%`);
  await page.getByTestId('overview-tax-up').click();
  await page.getByTestId('overview-tax-up').click();
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.state.taxRate)).toBe(start + 2);
  await expect(rate).toHaveText(`${start + 2}%`);
  await page.getByTestId('overview-tax-down').click();
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.state.taxRate)).toBe(start + 1);

  for (const season of ['winter', 'spring', 'autumn', 'summer'] as const) {
    await page.getByTestId(`overview-season-${season}`).click();
    await expect(page.getByTestId(`overview-season-${season}`)).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  }
  await noViolations(page);
});
