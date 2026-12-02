import { expect, test } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';

// A returning player: the first-city guide was already finished.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
  await page.goto('./?seed=1665&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
});

for (const size of [
  { name: 'wide', width: 1280, height: 720 },
  { name: 'narrow', width: 600, height: 700 },
]) {
  test(`Settings jump links keep the sheet's header and Close button in place (${size.name})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    // On a narrow screen the City menu's buttons fold into one Menu button.
    if (size.width >= 640) await page.getByTestId('open-settings').click();
    else {
      await page.getByTestId('open-menu').click();
      await page.getByTestId('sheet-tab-settings').click();
    }
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    await expect(dialog).toBeVisible();
    // Let the sheet finish sliding in before measuring where its Close button sits.
    await dialog.evaluate((d) =>
      Promise.all(d.getAnimations({ subtree: true }).map((a) => a.finished)),
    );
    const close = dialog.getByRole('button', { name: 'Close', exact: true });
    const before = (await close.boundingBox())!;
    // The Close button sits at the bottom right of the screen.
    expect(Math.round(before.x + before.width)).toBeGreaterThan(size.width - 40);
    expect(Math.round(before.y + before.height)).toBeGreaterThan(size.height - 40);

    const nav = dialog.getByRole('navigation', { name: 'Settings sections' });
    await nav.getByRole('link', { name: 'Guide' }).click();
    await expect(dialog.getByRole('heading', { name: 'Guide' })).toBeFocused();

    // Neither the sheet itself nor its footer moved: only the content scrolled.
    expect(await dialog.evaluate((d) => d.scrollTop)).toBe(0);
    expect(await close.boundingBox()).toEqual(before);

    // The jump links stick flush to the top of the scrolling area, with no gap above them.
    const body = (await dialog.getByRole('tabpanel').boundingBox())!;
    const bar = (await nav.boundingBox())!;
    expect(Math.abs(bar.y - body.y)).toBeLessThan(1);
  });
}
