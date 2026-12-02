import { AxeBuilder } from './axe';
import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function waitForGame(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
}

test('the welcome page opens before a new city, and Play starts it with the guide', async ({
  page,
}) => {
  await page.goto('./');
  const intro = page.getByTestId('intro');
  await expect(intro).toBeVisible();
  await expect(intro.getByRole('heading', { level: 2 })).toHaveText(
    /Build a city that decides what it becomes/,
  );
  // The city generates behind the page.
  await waitForGame(page);
  await expect(intro.getByText('A fresh map is ready for you.')).toBeVisible();
  await expect(page.getByTestId('intro-play')).toBeFocused();
  await page.getByTestId('intro-play').click();
  await expect(intro).toBeHidden();
  await expect(page.getByTestId('tutorial')).toBeVisible();
});

test('Esc leaves the welcome page', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('intro')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('intro')).toBeHidden();
});

test('a shared link skips the welcome page', async ({ page }) => {
  await page.goto('./?seed=12345&size=64');
  await waitForGame(page);
  await expect(page.getByTestId('intro')).toBeHidden();
});

test('the welcome page can be turned off, and on again in the settings', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('intro-show').uncheck();
  await page.getByTestId('intro-play').click();
  await page.reload();
  await waitForGame(page);
  await expect(page.getByTestId('intro')).toBeHidden();
  await page.keyboard.press(',');
  await page.getByTestId('setting-show-intro').check();
  await page.reload();
  await expect(page.getByTestId('intro')).toBeVisible();
});

test('the welcome page shows the map and Explore in screenshots, in the theme in use', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  const intro = page.getByTestId('intro');
  await expect(intro).toBeVisible();

  const map = intro.locator('#intro-map');
  const explore = intro.locator('#intro-explore');
  await expect(map.getByRole('heading', { level: 3 })).toHaveText(/from above/);
  await expect(explore.getByRole('heading', { level: 3 })).toHaveText(/in 3D/);
  // The hero, the zone tile, the budget, the heatmap and the seasons on the map, nine more map
  // tiles and four gallery shots; ten Explore tiles.
  await expect(map.locator('img:visible')).toHaveCount(15);
  await expect(explore.locator('img:visible')).toHaveCount(10);
  // Pictures with a dark twin follow the game's theme: dark here, so only the dark ones show.
  await expect(map.locator('.light-only:visible')).toHaveCount(0);
  await expect(map.locator('.dark-only:visible')).toHaveCount(3);

  await intro.getByRole('button', { name: 'Explore in 3D' }).click();
  await expect(explore.getByRole('heading', { level: 3 })).toBeInViewport();
});

test('the welcome page has no horizontal scroll at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('./');
  const intro = page.getByTestId('intro');
  await expect(intro).toBeVisible();
  const overflow = await intro.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the welcome page meets WCAG 2.2 AA in axe-core (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('./');
    await expect(page.getByTestId('intro')).toBeVisible();
    await waitForGame(page);
    const { violations } = await new AxeBuilder({ page })
      .include('[data-testid="intro"]')
      .withTags(WCAG_22_AA)
      .analyze();
    expect(
      violations.map(
        (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
      ),
    ).toEqual([]);
  });
}
