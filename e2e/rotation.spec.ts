import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN, pickTool } from './tools';

// A returning player: the first-city guide was already finished.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

async function waitForGame(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
}

const viewport = (page: Page, x: number, y: number) =>
  page.evaluate(([a, b]) => window.__cityBuilder!.tileToViewport(a!, b!), [x, y]);

/** Clicks city tile (x, y) with the current tool, wherever the view draws it. */
async function click(page: Page, x: number, y: number): Promise<void> {
  const p = await viewport(page, x, y);
  await page.mouse.move(p.px, p.py);
  await page.mouse.down();
  await page.mouse.up();
}

// Seed 1665 has a flat lake shore at (24, 31) (the `smoke-test-village` golden scenario).
const AX = 25;
const AY = 31;

test('the map turns all the way round, and every view draws and picks the same city', async ({
  page,
}) => {
  test.setTimeout(120_000 * CI_SLOWDOWN);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('./?seed=1665&size=64');
  await waitForGame(page);
  await page.getByTestId('edge-scroll').uncheck();
  await page.evaluate(([x, y]) => window.__cityBuilder!.centreOn(x!, y!), [AX + 3, AY]);

  // A road, a pump and a 2x2 power plant to look at from every side.
  await pickTool(page, 'road');
  const a = await viewport(page, AX + 1, AY);
  const b = await viewport(page, AX + 10, AY);
  await page.mouse.move(a.px, a.py);
  await page.mouse.down();
  await page.mouse.move(b.px, b.py, { steps: 6 });
  await page.mouse.up();
  await pickTool(page, 'waterPump');
  await click(page, AX, AY);
  await pickTool(page, 'powerPlant');
  await click(page, AX + 4, AY + 1);
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.buildingCount())).toBe(2);
  const buildings = () => page.evaluate(() => window.__cityBuilder!.buildingCount());
  await page.keyboard.press('h'); // the pan tool, so hovering builds nothing

  const compass = page.getByTestId('compass');
  await expect(compass).toHaveAttribute('data-rotation', '0');
  for (const expected of ['1', '2', '3', '0']) {
    // The tile at the centre of the screen stays there through the turn.
    const before = await viewport(page, AX + 3, AY);
    await page.getByTestId('rotate-clockwise').click();
    await expect(compass).toHaveAttribute('data-rotation', expected);
    const after = await viewport(page, AX + 3, AY);
    expect(Math.abs(after.px - before.px)).toBeLessThan(40);
    expect(Math.abs(after.py - before.py)).toBeLessThan(40);
    // Same city: both Buildings drawn, and hovering a tile picks that tile.
    expect(await buildings()).toBe(2);
    const pump = await viewport(page, AX, AY);
    await page.mouse.move(pump.px, pump.py);
    await expect(page.getByTestId('hovered')).toHaveText(`Tile ${AX}, ${AY}`);
    const plant = await viewport(page, AX + 5, AY + 2);
    await page.mouse.move(plant.px, plant.py);
    await expect(page.getByTestId('hovered')).toHaveText(`Tile ${AX + 5}, ${AY + 2}`);
    await page.screenshot({ path: test.info().outputPath(`view-${expected}.png`) });
  }

  // Keys turn it too, either way.
  await page.keyboard.press(';');
  await expect(compass).toHaveAttribute('data-rotation', '3');
  await page.keyboard.press("'");
  await expect(compass).toHaveAttribute('data-rotation', '0');

  // On a turned map, a Building still grows away from the cursor: the cursor marks its back
  // corner on screen. Turned twice, that is the city's front corner.
  await page.getByTestId('rotate-clockwise').click();
  await page.getByTestId('rotate-clockwise').click();
  await expect(compass).toHaveAttribute('data-rotation', '2');
  await pickTool(page, 'powerPlant');
  await click(page, AX + 9, AY + 3);
  await expect
    .poll(() =>
      page.evaluate(([x, y]) => window.__cityBuilder!.buildingAt(x!, y!), [AX + 8, AY + 2]),
    )
    .toBe(10);
  expect(
    await page.evaluate(([x, y]) => window.__cityBuilder!.buildingAt(x!, y!), [AX + 9, AY + 3]),
  ).toBe(10);

  expect(errors).toEqual([]);
});
