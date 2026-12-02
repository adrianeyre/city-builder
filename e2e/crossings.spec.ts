import { expect, test, type Page } from '@playwright/test';
import { CROSSINGS, crossingCity, ROW } from './fixtures/crossingCity';
import { CI_SLOWDOWN } from './tools';

/**
 * British crossings, a central reservation and street lights (ADR-0018): they load from a save and
 * show on the map, and in Explore their lamps are found in their models. Screenshots go to the
 * test output for review.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

async function openCity(page: Page, traffic?: number): Promise<void> {
  await page.goto('./?seed=11&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('Control+s');
  await page.getByTestId('import-file').setInputFiles({
    name: 'crossings.citybuilder',
    mimeType: 'application/octet-stream',
    buffer: await crossingCity(traffic),
  });
  await page.getByTestId('import-confirm').click();
  const { x, y } = CROSSINGS.zebra;
  await expect
    .poll(() =>
      page.evaluate(
        ([cx, cy]) => window.__cityBuilder!.layerAt('trafficControl', cx!, cy!),
        [x, y],
      ),
    )
    .toBe(5);
}

test('every crossing loads and shows on the map, with street lights along the road', async ({
  page,
}, info) => {
  await openCity(page);
  const codes = await Promise.all(
    Object.values(CROSSINGS).map((p) =>
      page.evaluate(
        ([x, y]) => window.__cityBuilder!.layerAt('trafficControl', x!, y!),
        [p.x, p.y],
      ),
    ),
  );
  expect(codes).toEqual([5, 6, 7, 8, 9, 10]);
  await page.keyboard.press('Escape');
  const shoot = async (name: string, x: number, y: number, zoom = 2) => {
    await page.evaluate(
      ([cx, cy, z]) => {
        window.__cityBuilder!.zoomTo(z!);
        window.__cityBuilder!.centreOn(cx!, cy!);
      },
      [x, y, zoom],
    );
    await page.waitForTimeout(1200);
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
  };
  // The first move only settles the view after the import.
  await shoot('map-start', 30, ROW);
  for (const [name, at] of Object.entries(CROSSINGS)) await shoot(`map-${name}`, at.x, at.y);
  await shoot('map-street', 30, ROW, 1);
});

test(
  "Explore finds the crossings' lamps and shows them",
  { tag: '@explore' },
  async ({ page }, info) => {
    test.setTimeout(240_000 * CI_SLOWDOWN);
    await openCity(page, 5);
    await page.evaluate(
      ([x, y]) => window.__cityBuilder!.exploreAt(x!, y!),
      [CROSSINGS.zebra.x - 2, ROW],
    );
    await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
      timeout: 120_000 * CI_SLOWDOWN,
    });
    const controls = await page.evaluate(() => window.__cityBuilder!.explore()!.controls);
    info.annotations.push({ type: 'lamps', description: String(controls.lamps) });
    // Beacons, signals and red and green men across six crossings.
    expect(controls.lamps).toBeGreaterThan(60);
    await page.keyboard.press('v');
    await page.addStyleTag({
      content: '[data-testid="explore-hud"], footer { visibility: hidden !important; }',
    });
    // From the kerb just before each crossing, looking across it; then from the driver's seat.
    for (const [name, at] of Object.entries(CROSSINGS)) {
      await page.evaluate(
        ([tx, ty, a, p]) => window.__cityBuilder!.exploreTeleport(tx!, ty!, a!, p!),
        [at.x - 0.85, ROW - 0.27, 1.2, -0.2],
      );
      await page.waitForTimeout(2500);
      await page.screenshot({ path: info.outputPath(`explore-${name}.png`) });
      await page.evaluate(
        ([tx, ty, a, p]) => window.__cityBuilder!.exploreTeleport(tx!, ty!, a!, p!),
        [at.x - 1.3, ROW - 0.12, Math.PI / 2, -0.08],
      );
      await page.waitForTimeout(1500);
      await page.screenshot({ path: info.outputPath(`explore-${name}-approach.png`) });
    }
    await page.evaluate(
      ([tx, ty, a, p]) => window.__cityBuilder!.exploreTeleport(tx!, ty!, a!, p!),
      [8, ROW + 0.5 - 2.6 / 13, Math.PI / 2 - 0.05, 0.02],
    );
    await page.waitForTimeout(2500);
    await page.screenshot({ path: info.outputPath('explore-street-lights.png') });
  },
);
