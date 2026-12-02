import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN, pickTool } from './tools';

// These tests play as a returning player: the first-city guide was already finished.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

async function waitForGame(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
}

/** Drags from tile `a` to tile `b` with the current tool. */
async function drag(page: Page, a: [number, number], b: [number, number]): Promise<void> {
  const from = await page.evaluate(([x, y]) => window.__cityBuilder!.tileToViewport(x!, y!), a);
  const to = await page.evaluate(([x, y]) => window.__cityBuilder!.tileToViewport(x!, y!), b);
  await page.mouse.move(from.px, from.py);
  await page.mouse.down();
  await page.mouse.move(to.px, to.py, { steps: 6 });
  await page.mouse.up();
}

const count = (page: Page, layer: 'zone' | 'powerLine' | 'building', value: number) =>
  page.evaluate(([l, v]) => window.__cityBuilder!.countTiles(l, v), [layer, value] as const);

// Seed 1665 has a flat lake shore at (24, 31) near the middle of a 64x64 map (the same layout as the
// `smoke-test-village` golden scenario).
const AX = 25;
const AY = 31;

test('zoned areas develop only once connected to roads, power and water', async ({ page }) => {
  test.setTimeout(90_000 * CI_SLOWDOWN);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?seed=1665&size=64');
  await waitForGame(page);
  await page.getByTestId('edge-scroll').uncheck();

  // A pump needs water and a road: away from the shore the tool explains why it cannot go there.
  await pickTool(page, 'waterPump');
  const inland = await page.evaluate(
    ([x, y]) => window.__cityBuilder!.tileToViewport(x!, y!),
    [AX + 4, AY + 2],
  );
  await page.mouse.move(inland.px, inland.py);
  await expect(page.getByTestId('tool-hint')).toHaveText('Water pumps must be next to water');

  // Zones first: nothing grows on them, even with time running.
  await pickTool(page, 'residential');
  await drag(page, [AX + 2, AY + 1], [AX + 6, AY + 3]);
  await page.keyboard.press('c'); // industrial
  await drag(page, [AX + 7, AY + 1], [AX + 10, AY + 3]);
  await page.keyboard.press('x'); // commercial
  await drag(page, [AX + 2, AY - 3], [AX + 8, AY - 1]);
  await expect.poll(() => count(page, 'zone', 1)).toBe(15);
  await expect.poll(() => count(page, 'zone', 3)).toBe(12);
  await expect.poll(() => count(page, 'zone', 2)).toBe(21);
  // Every zoned tile is highlighted as having neither power nor water, on the map and underground.
  const unserved = () => page.evaluate(() => window.__cityBuilder!.unservedZones());
  await expect
    .poll(async () => (await unserved()).filter((t) => t.power && t.water).length)
    .toBe(48);
  await page.screenshot({ path: 'test-results/zones-unserved.png' });
  await page.keyboard.press('/');
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.undergroundShown())).toBe(true);
  expect((await unserved()).length).toBe(48);
  await page.screenshot({ path: 'test-results/zones-unserved-underground.png' });
  await page.keyboard.press('/');

  await page.getByTestId('speed-4x').click();
  await expect(page.getByTestId('date')).toHaveText(/Jul/, { timeout: 15_000 * CI_SLOWDOWN });
  expect(await page.evaluate(() => window.__cityBuilder!.buildingCount())).toBe(0);
  await expect(page.getByTestId('population')).toHaveText(/\b0$/);
  await page.getByTestId('speed-paused').click();

  // Road, pump, power plant and a power line along the road.
  await pickTool(page, 'road');
  await drag(page, [AX + 1, AY], [AX + 10, AY]);
  await pickTool(page, 'waterPump');
  await drag(page, [AX, AY], [AX, AY]);
  await pickTool(page, 'powerPlant');
  await drag(page, [AX + 11, AY + 1], [AX + 11, AY + 1]);
  await pickTool(page, 'powerLine');
  await drag(page, [AX + 1, AY], [AX + 11, AY]);
  await expect.poll(() => count(page, 'building', 11)).toBe(1); // pump
  await expect.poll(() => count(page, 'building', 10)).toBe(4); // 2x2 plant
  await expect.poll(() => count(page, 'powerLine', 1)).toBe(11);

  // Now the zones develop, and the counters and demand bars update live.
  await page.getByTestId('speed-4x').click();
  await expect
    .poll(() => page.evaluate(() => window.__cityBuilder!.state.population), {
      timeout: 30_000 * CI_SLOWDOWN,
    })
    .toBeGreaterThan(0);
  await expect
    .poll(() => page.evaluate(() => window.__cityBuilder!.buildingCount()))
    .toBeGreaterThan(2);
  await expect(page.getByTestId('population')).not.toHaveText(/\b0$/);
  await expect(page.getByTestId('jobs')).not.toHaveText(/\b0$/);
  const residential = page.getByTestId('demand-residential');
  await expect(residential).toHaveAttribute('data-value', /-?\d+/);
  await expect(page.getByTestId('power')).toContainText('/ 400');
  // Connected, the zones by the road are no longer highlighted.
  await expect.poll(async () => (await unserved()).length).toBeLessThan(48);
  await page.getByTestId('speed-paused').click();
  await page.screenshot({ path: 'test-results/zones-grown.png' });

  // Losing the power plant leaves the Buildings unpowered, with a visible badge on each.
  await pickTool(page, 'bulldoze');
  await drag(page, [AX + 11, AY + 1], [AX + 12, AY + 2]);
  await page.getByTestId('speed-1x').click();
  await expect
    .poll(
      () => page.evaluate(() => window.__cityBuilder!.indicators().filter((i) => i.power).length),
      { timeout: 15_000 * CI_SLOWDOWN },
    )
    .toBeGreaterThan(0);
  await page.getByTestId('speed-paused').click();
  await expect
    .poll(async () => (await unserved()).filter((t) => t.power).length)
    .toBeGreaterThan(0);
  await page.screenshot({ path: 'test-results/zones-unpowered.png' });
  expect(errors).toEqual([]);
});
