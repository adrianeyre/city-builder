import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';
import {
  AIR_AMBULANCE,
  LIBRARY,
  MOUNTED_POLICE,
  NIGHTCLUB,
  visitorsCity,
} from './fixtures/visitorsCity';

/**
 * Vehicles the art modelled into Buildings can be driven: the Air ambulance base's hangar tug and
 * fuel bowser, the Mounted police's horsebox and a bicycle from the library's racks. Screenshots go
 * to the test output for review.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

const debug = (page: Page) => page.evaluate(() => window.__cityBuilder!.explore()!);

async function openCity(page: Page): Promise<void> {
  await page.goto('./?seed=11&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('Control+s');
  await page.getByTestId('import-file').setInputFiles({
    name: 'visitors.citybuilder',
    mimeType: 'application/octet-stream',
    buffer: await visitorsCity(),
  });
  await page.getByTestId('import-confirm').click();
  await expect
    .poll(() =>
      page.evaluate(
        ([x, y]) => window.__cityBuilder!.buildingAt(x!, y!),
        [NIGHTCLUB.x, NIGHTCLUB.y],
      ),
    )
    .toBeGreaterThan(0);
  await page.keyboard.press('Escape');
}

async function enterAt(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(([tx, ty]) => window.__cityBuilder!.exploreAt(tx!, ty!), [x, y]);
  await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
    timeout: 120_000 * CI_SLOWDOWN,
  });
}

/** Gets into the parked vehicle whose model starts `model`, drives it a little and gets out. */
async function drive(page: Page, model: string, shot: string): Promise<void> {
  // Vehicles at Buildings park as the Explorer comes near: wait for this one.
  await expect
    .poll(
      () => page.evaluate((m) => window.__cityBuilder!.exploreStandBeside('parked', m), model),
      { message: `a parked ${model}`, timeout: 30_000 * CI_SLOWDOWN },
    )
    .toBe(true);
  await expect(page.getByTestId('explore-prompt')).toContainText('get in', {
    timeout: 20_000 * CI_SLOWDOWN,
  });
  await page.screenshot({ path: `test-results/${shot}-parked.png` });
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page)).mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('driving');
  expect((await debug(page)).vehicle).toMatch(new RegExp(`^${model}`));
  const start = (await debug(page)).position;
  const moved = async (): Promise<number> => {
    const p = (await debug(page)).position;
    return Math.hypot(p.x - start.x, p.z - start.z);
  };
  // Forwards; something parked nose to a wall or a stand backs out instead.
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(3000);
  await page.keyboard.up('KeyW');
  if ((await moved()) < 0.5) {
    await page.keyboard.down('KeyS');
    await expect.poll(moved, { timeout: 60_000 * CI_SLOWDOWN }).toBeGreaterThan(0.5);
    await page.keyboard.up('KeyS');
  }
  await page.screenshot({ path: `test-results/${shot}-driving.png` });
  await page.keyboard.down('Space');
  await page.waitForTimeout(1500);
  await page.keyboard.up('Space');
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page)).mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('walking');
}

test('drives the vehicles modelled into Buildings', async ({ page }) => {
  test.setTimeout(400_000 * CI_SLOWDOWN);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openCity(page);
  await enterAt(page, AIR_AMBULANCE.x + 1, AIR_AMBULANCE.y + 1);
  await drive(page, 'tractor-hangar-tug', 'explore-hangar-tug');
  await drive(page, 'truck-air-ambulance-fuel', 'explore-fuel-bowser');
  await page.evaluate(
    ([x, z]) => window.__cityBuilder!.exploreTeleport(x!, z!, 0, -0.2),
    [MOUNTED_POLICE.x + 2, MOUNTED_POLICE.y + 0.5],
  );
  await drive(page, 'truck-police-horsebox', 'explore-horsebox');
  await page.evaluate(
    ([x, z]) => window.__cityBuilder!.exploreTeleport(x!, z!, 0, -0.2),
    [LIBRARY.x + 1, LIBRARY.y + 1],
  );
  await drive(page, 'bicycle-', 'explore-library-bicycle');
});
