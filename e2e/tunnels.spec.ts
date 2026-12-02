import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN, pickTool } from './tools';

// These tests play as a returning player: the first-city guide was already finished.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
  await page.goto('./?seed=1665&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.getByTestId('edge-scroll').uncheck();
});

/** Drags from tile `a` to tile `b` with the current tool (a click when they are the same). */
async function drag(page: Page, a: [number, number], b: [number, number]): Promise<void> {
  const from = await page.evaluate(([x, y]) => window.__cityBuilder!.tileToViewport(x!, y!), a);
  const to = await page.evaluate(([x, y]) => window.__cityBuilder!.tileToViewport(x!, y!), b);
  await page.mouse.move(from.px, from.py);
  await page.mouse.down();
  await page.mouse.move(to.px, to.py, { steps: 6 });
  await page.mouse.up();
}

const layer = (page: Page, name: string, x: number, y: number) =>
  page.evaluate(
    ([l, tx, ty]) => window.__cityBuilder!.layerAt(l as 'road', tx as number, ty as number),
    [name, x, y] as const,
  );

// Seed 1665 has flat, open land around (34, 27) on a 64x64 map.
const WALL_X = 34;
const ROAD_Y = 27;

test('a rock face, a tunnel entrance on each side and a road tunnel under it', async ({ page }) => {
  // Many drags, each redrawing the map: on CI's software-drawn map it takes minutes.
  test.slow();
  await page.evaluate(([x, y]) => window.__cityBuilder!.centreOn(x!, y!), [WALL_X, ROAD_Y]);

  // Three clicks of the rock face tool raise a wall three steps high: more than one step above
  // the land beside it.
  await pickTool(page, 'rockFace');
  for (let k = 0; k < 3; k++) {
    await drag(page, [WALL_X, ROAD_Y - 2], [WALL_X, ROAD_Y + 2]);
    await expect.poll(() => layer(page, 'elevation', WALL_X, ROAD_Y)).toBe(k + 1);
  }
  expect(await layer(page, 'elevation', WALL_X - 1, ROAD_Y)).toBe(0);

  // A road cannot climb it, so it stops at the foot on each side.
  await pickTool(page, 'road');
  await drag(page, [WALL_X - 6, ROAD_Y], [WALL_X + 6, ROAD_Y]);
  await expect.poll(() => layer(page, 'road', WALL_X - 1, ROAD_Y)).toBe(1);
  await expect.poll(() => layer(page, 'road', WALL_X + 1, ROAD_Y)).toBe(1);
  expect(await layer(page, 'road', WALL_X, ROAD_Y)).toBe(0);

  // A tunnel entrance at the foot of the rock on each side. The near side first; the far side
  // is hidden behind the rock, so the map turns round to reach it.
  await pickTool(page, 'tunnelEntrance');
  await drag(page, [WALL_X + 1, ROAD_Y], [WALL_X + 1, ROAD_Y]);
  await expect.poll(() => layer(page, 'tunnelPortal', WALL_X + 1, ROAD_Y)).toBe(4);
  await page.screenshot({ path: 'test-results/tunnel-entrance-east.png' });
  await page.evaluate(() => window.__cityBuilder!.rotate(2));
  await expect(page.getByTestId('compass')).toHaveAttribute('data-rotation', '2');
  await page.evaluate(([x, y]) => window.__cityBuilder!.centreOn(x!, y!), [WALL_X, ROAD_Y]);
  await drag(page, [WALL_X - 1, ROAD_Y], [WALL_X - 1, ROAD_Y]);
  await expect.poll(() => layer(page, 'tunnelPortal', WALL_X - 1, ROAD_Y)).toBe(2);
  await page.screenshot({ path: 'test-results/tunnel-entrance-west.png' });
  await page.evaluate(() => window.__cityBuilder!.rotate(-2));
  await expect(page.getByTestId('compass')).toHaveAttribute('data-rotation', '0');
  await page.evaluate(([x, y]) => window.__cityBuilder!.centreOn(x!, y!), [WALL_X, ROAD_Y]);

  // The road tunnel tool opens the underground view; the tunnel runs under the rock.
  await pickTool(page, 'roadTunnel');
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.undergroundShown())).toBe(true);
  await drag(page, [WALL_X, ROAD_Y], [WALL_X, ROAD_Y]);
  await expect.poll(() => layer(page, 'roadTunnel', WALL_X, ROAD_Y)).toBe(1);
  // The rock above it is untouched.
  expect(await layer(page, 'elevation', WALL_X, ROAD_Y)).toBe(3);
  expect(await layer(page, 'road', WALL_X, ROAD_Y)).toBe(0);
  await page.screenshot({ path: 'test-results/tunnel-underground.png' });

  // A rail tunnel goes the same way, under the same rock.
  await pickTool(page, 'railTunnel');
  await drag(page, [WALL_X, ROAD_Y + 1], [WALL_X, ROAD_Y + 2]);
  await expect.poll(() => layer(page, 'railTunnel', WALL_X, ROAD_Y + 2)).toBe(1);
});
