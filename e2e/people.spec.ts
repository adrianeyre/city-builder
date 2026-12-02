/**
 * People on the map's pavements: they stream in after first play in an atlas of their own, walk
 * the reference town's streets, and are each dressed in their own colours. They are decoration, so
 * nothing about them reaches the simulation.
 */
import { expect, test } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';

test('people stream in and walk the reference town, each dressed differently', async ({ page }) => {
  test.setTimeout(120_000 * CI_SLOWDOWN);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./?scene=reference');
  await page
    .getByTestId('reference-ready')
    .waitFor({ state: 'attached', timeout: 90_000 * CI_SLOWDOWN });
  await page.waitForFunction(() => window.__cityBuilder!.people().shown > 0, undefined, {
    timeout: 10_000 * CI_SLOWDOWN,
  });
  const people = await page.evaluate(() => window.__cityBuilder!.people());
  expect(people.ready).toBe(true);
  expect(people.count).toBeGreaterThan(10);
  expect(people.shown).toBe(people.count);
  expect(people.looks).toBeGreaterThan(people.count * 0.9);

  // Zoomed right out they are hidden; zoomed back in they return.
  await page.evaluate(() => window.__cityBuilder!.zoomTo(0));
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.people().shown)).toBe(0);
  await page.evaluate(() => window.__cityBuilder!.zoomTo(2));
  await expect
    .poll(() => page.evaluate(() => window.__cityBuilder!.people().shown))
    .toBe(people.count);
  expect(errors).toEqual([]);
});
