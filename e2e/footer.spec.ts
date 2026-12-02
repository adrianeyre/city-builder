import { AxeBuilder } from './axe';
import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';

// These tests play as a returning player: the first-city guide was already finished.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const FOOTER_ITEMS = [
  { key: 'version', title: 'Changelog', close: 'Close changelog' },
  { key: 'credits', title: 'Credits', close: 'Close credits' },
  { key: 'privacy', title: 'Privacy policy', close: 'Close privacy policy' },
  { key: 'terms', title: 'Terms and conditions', close: 'Close terms and conditions' },
  { key: 'cookies', title: 'Cookie policy', close: 'Close cookie policy' },
  {
    key: 'accessibility',
    title: 'Accessibility statement',
    close: 'Close accessibility statement',
  },
] as const;

async function waitForGame(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
}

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

test.beforeEach(async ({ page }) => {
  await page.goto('./?seed=12345&size=64');
  await waitForGame(page);
});

test('the page meets WCAG 2.2 AA in axe-core', async ({ page }) => {
  await expectNoViolations(page);
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'City Builder' })).toBeAttached();
  await expect(page.getByRole('contentinfo')).toBeVisible();
});

test('the footer lists the source link and every information item', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'About City Builder' });
  const source = nav.getByRole('link', {
    name: /^Website design \(source on GitHub, opens in a new tab\)$/,
  });
  await expect(source).toHaveAttribute('href', /^https:\/\/github\.com\//);
  await expect(source).toHaveAttribute('target', '_blank');
  await expect(nav.getByRole('button', { name: /^Version: \d+\.\d+\.\d+/ })).toBeVisible();
  for (const name of [
    'Credits',
    'Privacy policy',
    'Terms and conditions',
    'Cookie policy',
    'Accessibility',
  ]) {
    await expect(nav.getByRole('button', { name, exact: true })).toBeVisible();
  }
});

test('every footer item opens an accessible modal and returns focus', async ({ page }) => {
  // One page load for all six: each load boots the WebGL map, which is slow in CI.
  test.setTimeout(120_000 * CI_SLOWDOWN);
  for (const item of FOOTER_ITEMS) {
    await test.step(item.title, async () => {
      const opener = page.getByTestId(`footer-${item.key}`);
      await opener.focus();
      await page.keyboard.press('Enter');

      const dialog = page.getByRole('dialog', { name: item.title });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('heading', { level: 2, name: item.title })).toBeVisible();
      await expect(dialog.getByRole('button', { name: item.close })).toBeFocused();
      // Checked once it has faded in: mid-fade, its text is part transparent.
      await dialog.evaluate((d) =>
        Promise.all(d.getAnimations({ subtree: true }).map((a) => a.finished)),
      );
      await expectNoViolations(page, 'dialog[open]');

      // The map's shortcuts are off while the dialog is open.
      const speedBefore = await page.getByTestId('speed-4x').getAttribute('aria-pressed');
      await page.keyboard.press('3');
      await expect(page.getByTestId('speed-4x')).toHaveAttribute('aria-pressed', speedBefore ?? '');

      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();

      // The Close button and a click on the backdrop close it too.
      await opener.click();
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(dialog).toBeHidden();
      await opener.click();
      await page.mouse.click(4, 4);
      await expect(dialog).toBeHidden();
    });
  }
});

test('the footer and controls reflow at 320 pixels wide with no sideways scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(page.getByRole('contentinfo')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.getByTestId('footer-privacy').click();
  await expect(page.getByRole('dialog', { name: 'Privacy policy' })).toBeVisible();
  await expectNoViolations(page, 'dialog[open]');
});

test('the pan buttons move the map without dragging', async ({ page }) => {
  const before = await page.evaluate(() => window.__cityBuilder!.tileToViewport(10, 10));
  await page.getByRole('button', { name: 'Pan right' }).click();
  await expect
    .poll(() => page.evaluate(() => window.__cityBuilder!.tileToViewport(10, 10).px))
    .toBeLessThan(before.px);
});
