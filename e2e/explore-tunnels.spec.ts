import { expect, test, type Page } from '@playwright/test';
import { ASPHALT } from '../src/explore/walker';
import { CI_SLOWDOWN } from './tools';
import {
  EAST_ENTRANCE,
  EAST_LEVEL,
  HILL,
  ROAD_Y,
  tunnelCity,
  WEST_ENTRANCE,
} from './fixtures/tunnelCity';

/**
 * Explore through a Tunnel: its entrance is an open arch the Explorer sees into and through, and a
 * tunnel dragged from one entrance's tile to the other's leads out of the far end, onto the higher
 * land there, with no step at either mouth.
 */

const STEP = 2.65;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

async function openTunnel(page: Page): Promise<void> {
  await page.goto('./?seed=11&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('Control+s');
  await page.getByTestId('import-file').setInputFiles({
    name: 'tunnel.citybuilder',
    mimeType: 'application/octet-stream',
    buffer: await tunnelCity(),
  });
  await page.getByTestId('import-confirm').click();
  await expect
    .poll(() =>
      page.evaluate(
        ([x, y]) => window.__cityBuilder!.layerAt('roadTunnel', x!, y!),
        [HILL.x0, ROAD_Y],
      ),
    )
    .toBe(1);
  await page.evaluate(
    ([x, y]) => window.__cityBuilder!.exploreAt(x!, y!),
    [WEST_ENTRANCE.x - 3, ROAD_Y],
  );
  await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
    timeout: 90_000 * CI_SLOWDOWN,
  });
}

const debug = (page: Page) => page.evaluate(() => window.__cityBuilder!.explore()!);

test('the entrance is an open arch, and the tunnel leads out of the far end', async ({ page }) => {
  test.setTimeout(180_000 * CI_SLOWDOWN);
  await openTunnel(page);
  // In front of the west entrance, looking in: the arch, the tunnel and the far end.
  await page.evaluate(
    ([x, y]) => window.__cityBuilder!.exploreTeleport(x!, y!, Math.PI / 2, 0.05),
    [WEST_ENTRANCE.x - 2, ROAD_Y],
  );
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/explore-tunnel-entrance.png' });

  // From inside, run east: out of the far entrance onto the land a step up, at its level.
  await page.evaluate(
    ([x, y]) => window.__cityBuilder!.exploreTeleport(x!, y!, Math.PI / 2, 0.05, true),
    [HILL.x0 + 1, ROAD_Y],
  );
  await expect.poll(async () => (await debug(page)).surface).toBe('tunnel');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/explore-tunnel-inside.png' });
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => (await debug(page)).tile.x, { timeout: 90_000 * CI_SLOWDOWN })
    .toBeGreaterThanOrEqual(EAST_ENTRANCE.x);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  const out = await debug(page);
  expect(out.surface).toBe('ground');
  expect(out.tile.y).toBe(ROAD_Y);
  // On foot the Explorer stands on the road's asphalt, a few centimetres proud of the ground.
  expect(out.position.y).toBeCloseTo(EAST_LEVEL * STEP + ASPHALT, 1);
});
