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

async function viewport(page: Page, x: number, y: number): Promise<{ px: number; py: number }> {
  return page.evaluate(([tx, ty]) => window.__cityBuilder!.tileToViewport(tx!, ty!), [x, y]);
}

async function clickTile(page: Page, x: number, y: number): Promise<void> {
  const { px, py } = await viewport(page, x, y);
  await page.mouse.click(px, py);
}

// Seed 459, 64x64: open land east of the lake shore at (24, 32) (see zones.spec.ts).
const X = 27;
const Y = 32;

test('service buildings need a road, and the query tool shows their capacity use', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?seed=459&size=64');
  await waitForGame(page);
  await page.getByTestId('edge-scroll').uncheck();

  // Leisure venues are locked until the city has enough residents, and say why.
  await expect(page.getByTestId('lock-footballStadium')).toHaveText('Unlocks at 2,000 residents');
  await expect(page.getByTestId('lock-iceRink')).toHaveText('Unlocks at 1,000 residents');

  // Away from a road, the fire station preview explains why it cannot go there.
  await page.keyboard.press('f');
  await expect(page.getByTestId('tool-fireStation')).toHaveAttribute('aria-pressed', 'true');
  const away = await viewport(page, X + 2, Y - 6);
  await page.mouse.move(away.px, away.py);
  await expect(page.getByTestId('tool-hint')).toHaveText('Needs a road along one side');

  // Build a road, then the fire station beside it.
  await pickTool(page, 'road');
  const from = await viewport(page, X, Y);
  const to = await viewport(page, X + 8, Y);
  await page.mouse.move(from.px, from.py);
  await page.mouse.down();
  await page.mouse.move(to.px, to.py, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press('f');
  await clickTile(page, X + 2, Y - 2);
  await expect
    .poll(() => page.evaluate(() => window.__cityBuilder!.countTiles('building', 12)))
    .toBe(4);

  // A month later its Coverage is in the Layers, and its upkeep has been paid: £100,000, less 9
  // road tiles at £10 and the £2,500 station, then £120 upkeep and £9 road maintenance.
  await page.getByTestId('speed-4x').click();
  await expect(page.getByTestId('date')).toHaveText(/Jul/, { timeout: 20_000 * CI_SLOWDOWN });
  await page.getByTestId('speed-paused').click();
  expect(
    await page.evaluate(([x, y]) => window.__cityBuilder!.layerAt('fireCover', x!, y!), [X, Y + 3]),
  ).toBe(100);
  await expect(page.getByTestId('funds')).toHaveText(/£97,281/);

  // The query tool shows its capacity use.
  await page.keyboard.press('i');
  await clickTile(page, X + 2, Y - 2);
  await expect(page.getByTestId('query-panel')).toBeVisible();
  await expect(page.getByTestId('query-panel').getByRole('heading', { level: 2 })).toHaveText(
    'Fire station',
  );
  await expect(page.getByTestId('query-capacity-use')).toHaveText(/\/ 4,000 residents/);
  await expect(page.getByTestId('capacity-meter')).toBeVisible();
  await page.getByTestId('query-close').click();
  await expect(page.getByTestId('query-panel')).toBeHidden();

  expect(errors).toEqual([]);
});
