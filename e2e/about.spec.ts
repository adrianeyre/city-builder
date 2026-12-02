import { AxeBuilder } from './axe';
import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(
    violations.map(
      (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
    ),
  ).toEqual([]);
}

test('the landing page loads with its metadata, screenshots and links', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const response = await page.goto('./about/');
  expect(response?.status()).toBe(200);

  await expect(page).toHaveTitle(/^About City Builder/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://city-builder.adrianeyre.co.uk/about/',
  );
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
    'content',
    'https://city-builder.adrianeyre.co.uk/about/',
  );
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    'content',
    'summary_large_image',
  );
  const jsonLd = await page.locator('script[type="application/ld+json"]').textContent();
  expect(() => JSON.parse(jsonLd ?? '')).not.toThrow();

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Controls' })).toBeVisible();

  // Every picture loads (Vite emits them under `base`), at the size its markup says, with alt text:
  // the stageshow hero and feature stills, and the 1280 x 800 screenshots.
  const images = page.locator('main img');
  expect(await images.count()).toBeGreaterThanOrEqual(10);
  for (const img of await images.all()) {
    await img.scrollIntoViewIfNeeded();
    await expect(img).toHaveAttribute('alt', /.{40,}/);
    const width = Number(await img.getAttribute('width'));
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(width);
  }
  const screenshots = page.locator('.gallery img');
  expect(await screenshots.count()).toBe(6);
  for (const img of await screenshots.all()) await expect(img).toHaveAttribute('width', '1280');

  await expect(page.getByTestId('about-source')).toHaveAttribute(
    'href',
    'https://github.com/adrianeyre/city-builder',
  );
  await expect(page.getByTestId('about-changelog')).toHaveAttribute('href', /CHANGELOG\.md$/);
  expect(errors).toEqual([]);
});

test('the landing page has no horizontal scroll at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('./about/');
  // The phone gets its own crop of the hero, not the wide one shrunk.
  await expect
    .poll(() => page.locator('.hero__figure img').evaluate((el: HTMLImageElement) => el.currentSrc))
    .toMatch(/hero-compact-light/);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the landing page meets WCAG 2.2 AA in axe-core (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('./about/');
    // Each scheme shows its own hero still.
    await expect
      .poll(() =>
        page.locator('.hero__figure img').evaluate((el: HTMLImageElement) => el.currentSrc),
      )
      .toMatch(new RegExp(`hero-${colorScheme}`));
    await expectNoViolations(page);
  });
}

test('Play now goes to the game', async ({ page }) => {
  await page.goto('./about/');
  await page.getByTestId('play-now').click();
  await expect(page).toHaveURL(/\/$/);
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await expect(page.getByTestId('world-canvas')).toBeVisible();
});

test('the game footer links to the landing page', async ({ page }) => {
  await page.goto('./?seed=12345&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.getByTestId('footer-about').click();
  await expect(page).toHaveURL(/\/about\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
