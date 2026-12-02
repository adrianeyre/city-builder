import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';
import { CORNER, hillCity, JUNCTION, PLATEAU } from './fixtures/hillCity';

/**
 * Explore on a hill: a road that turns a corner, or leaves a Junction, at the foot of a
 * step climbs it by a Cutting into the hillside rather than a sheer step, and the Explorer stops
 * at a Rock face instead of walking into it.
 */

const M = 13;
const STEP = 2.65;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

async function openHill(page: Page): Promise<void> {
  await page.goto('./?seed=11&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('Control+s');
  await page.getByTestId('import-file').setInputFiles({
    name: 'hill.citybuilder',
    mimeType: 'application/octet-stream',
    buffer: await hillCity(),
  });
  await page.getByTestId('import-confirm').click();
  // Wait for tiles only the hill has: seed 11 already stands one step up at some of them, and on a
  // slow runner Explore could otherwise open on the city from before the import.
  await expect
    .poll(() =>
      page.evaluate(
        ([corner, junction, x0]) => {
          const h = window.__cityBuilder!;
          return (
            h.layerAt('road', corner.x, corner.y) === 1 &&
            h.layerAt('road', junction.x, junction.y) === 1 &&
            h.layerAt('elevation', x0, corner.y) === 1 &&
            h.layerAt('elevation', corner.x, corner.y) === 0
          );
        },
        [CORNER, JUNCTION, PLATEAU.x0] as const,
      ),
    )
    .toBe(true);
  await page.evaluate(([x, y]) => window.__cityBuilder!.exploreAt(x!, y!), [CORNER.x, CORNER.y]);
  await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
    timeout: 90_000 * CI_SLOWDOWN,
  });
}

const debug = (page: Page) => page.evaluate(() => window.__cityBuilder!.explore()!);

/** Walks east from tile (x, y) until two tiles on, and returns the height reached. */
async function climbEast(page: Page, x: number, y: number): Promise<number> {
  await page.evaluate(
    ([a, b]) => window.__cityBuilder!.exploreTeleport(a!, b!, Math.PI / 2),
    [x, y],
  );
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => (await debug(page)).tile.x, { timeout: 60_000 * CI_SLOWDOWN })
    .toBe(x + 2);
  await page.keyboard.up('KeyW');
  return (await debug(page)).position.y;
}

test('walks up the Cutting from a corner and from a Junction at the foot of a hill', async ({
  page,
}) => {
  test.setTimeout(240_000 * CI_SLOWDOWN);
  await openHill(page);
  expect(await climbEast(page, CORNER.x, CORNER.y)).toBeGreaterThan(STEP - 0.3);
  expect(await climbEast(page, JUNCTION.x, JUNCTION.y)).toBeGreaterThan(STEP - 0.3);
});

test('stops at a Rock face without walking into it', async ({ page }) => {
  test.setTimeout(240_000 * CI_SLOWDOWN);
  await openHill(page);
  const y = PLATEAU.y0 + 2;
  await page.evaluate(
    ([a, b]) => window.__cityBuilder!.exploreTeleport(a!, b!, Math.PI / 2),
    [PLATEAU.x0 - 1, y],
  );
  await page.keyboard.down('KeyW');
  // Walk long enough to reach the face (6.5 m at 1.4 m/s), then some.
  await page.waitForTimeout(8_000);
  await page.keyboard.up('KeyW');
  const end = await debug(page);
  expect(end.tile, JSON.stringify(end.position)).toEqual({ x: PLATEAU.x0 - 1, y });
  // Body radius and the rock standing out from the face keep the Explorer clear of it.
  expect(end.position.x).toBeLessThan(PLATEAU.x0 * M - 0.6);
  expect(end.position.y).toBeLessThan(0.3);
});
