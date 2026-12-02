/**
 * The reference city screenshot test (PRD §8 M6, decision 27). `?scene=reference` builds a fixed
 * town from a fixed seed and command list (`src/render/debug/referenceCity.ts`) and runs it for
 * six months; the map is compared with a committed baseline, so any visual change must be
 * deliberate. Motion is reduced, so vehicles and effects hold still and frames are repeatable.
 *
 * Baselines are rendered on Linux, as in CI (the GPU is emulated, and other systems rasterise a
 * little differently). To update them after a deliberate change, run in the Playwright image:
 *
 *   docker run --rm -v "$PWD:/work" -w /work mcr.microsoft.com/playwright:v1.65.1-noble \
 *     bash scripts/update-reference-screenshots.sh
 */
import { expect, test } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';

test.skip(process.platform !== 'linux', 'Reference baselines are rendered on Linux, as in CI');

test('the reference city looks the same as its baseline', async ({ page }) => {
  test.setTimeout(120_000 * CI_SLOWDOWN);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./?scene=reference');
  await page
    .getByTestId('reference-ready')
    .waitFor({ state: 'attached', timeout: 90_000 * CI_SLOWDOWN });
  const map = page.locator('#world canvas');
  await expect(map).toHaveScreenshot('reference-city.png', { maxDiffPixelRatio: 0.002 });
  // A second view: the hill road's ramps and the water, west of the town.
  await page.evaluate(() => window.__cityBuilder!.centreOn(22, 22));
  await expect(map).toHaveScreenshot('reference-hills.png', { maxDiffPixelRatio: 0.002 });
  // The transport showcase in the south-west: the airport, the football stadium and the road
  // bridges, then the rail and motorway bridges, the hospital and the observation wheel.
  await page.evaluate(() => window.__cityBuilder!.centreOn(15, 47));
  await expect(map).toHaveScreenshot('reference-transport-west.png', { maxDiffPixelRatio: 0.002 });
  await page.evaluate(() => window.__cityBuilder!.centreOn(22, 46));
  await expect(map).toHaveScreenshot('reference-transport-east.png', { maxDiffPixelRatio: 0.002 });
});
