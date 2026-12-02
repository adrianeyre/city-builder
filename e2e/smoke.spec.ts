import { expect, test, type Page } from '@playwright/test';
import { pickTool } from './tools';

// These tests play as a returning player: the first-city guide was already finished.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

async function waitForGame(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000,
  });
}

/** Finds a horizontal run of land tiles that is fully visible in the viewport. */
async function findVisibleLandRun(page: Page, length: number): Promise<{ x: number; y: number }> {
  return page.evaluate((len) => {
    const hooks = window.__cityBuilder!;
    const { width, height } = hooks.mapSize;
    // On the map and not under a panel (the docked tool menu, the top bar, the view options).
    const visible = (x: number, y: number): boolean => {
      const p = hooks.tileToViewport(x, y);
      return document.elementFromPoint(p.px, p.py)?.parentElement?.id === 'world';
    };
    for (let y = 0; y < height; y++) {
      for (let x = 0; x + len <= width; x++) {
        let ok = true;
        for (let i = 0; i < len && ok; i++)
          ok = hooks.terrainAt(x + i, y) !== 1 /* water */ && visible(x + i, y);
        if (ok) return { x, y };
      }
    }
    throw new Error('No visible land run found');
  }, length);
}

test('loads the page and places a road', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?seed=12345&size=64');
  await waitForGame(page);
  await expect(page.getByTestId('world-canvas')).toBeVisible();
  await expect(page.getByTestId('date')).toHaveText('1 Jun, Year 1');

  await pickTool(page, 'road');
  const start = await findVisibleLandRun(page, 5);
  const from = await page.evaluate(({ x, y }) => window.__cityBuilder!.tileToViewport(x, y), start);
  const to = await page.evaluate(
    ({ x, y }) => window.__cityBuilder!.tileToViewport(x + 4, y),
    start,
  );
  expect(await page.evaluate(() => window.__cityBuilder!.roadCount())).toBe(0);

  await page.mouse.move(from.px, from.py);
  await page.mouse.down();
  await page.mouse.move(to.px, to.py, { steps: 8 });
  await page.mouse.up();

  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.roadCount())).toBe(5);
  await expect(page.getByTestId('undo')).toBeEnabled();

  await page.getByTestId('undo').click();
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.roadCount())).toBe(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.roadCount())).toBe(5);

  // Time runs: the date advances and undo greys out.
  await page.getByTestId('speed-4x').click();
  await expect(page.getByTestId('undo')).toBeDisabled();
  await expect(page.getByTestId('date')).not.toHaveText('1 Jun, Year 1');
  expect(errors).toEqual([]);
});

test('the hover highlight follows the cursor at every zoom level', async ({ page }) => {
  await page.goto('./?seed=777&size=64');
  await waitForGame(page);
  await page.getByTestId('edge-scroll').uncheck();
  await pickTool(page, 'pan');
  // Start at the furthest zoom, then step in through all three levels.
  await page.keyboard.press('q');
  await page.keyboard.press('q');
  const spacings: number[] = [];
  for (let level = 0; level < 3; level++) {
    await page.waitForTimeout(500); // let the smooth zoom settle
    spacings.push(
      await page.evaluate(() => {
        const h = window.__cityBuilder!;
        return h.tileToViewport(33, 32).px - h.tileToViewport(32, 32).px;
      }),
    );
    for (const [x, y] of [
      [32, 32],
      [30, 33],
      [33, 29],
    ] as const) {
      const p = await page.evaluate(
        ([tx, ty]) => window.__cityBuilder!.tileToViewport(tx!, ty!),
        [x, y],
      );
      await page.mouse.move(p.px, p.py);
      await expect(page.getByTestId('hovered')).toHaveText(`Tile ${x}, ${y}`);
    }
    await page.keyboard.press('e');
  }
  // One tile step is 64 world pixels: 16, 32 and 64 screen pixels at the three zoom levels.
  expect(spacings.map(Math.round)).toEqual([16, 32, 64]);
});

test('bulldozing an area removes the roads in it', async ({ page }) => {
  await page.goto('./?seed=12345&size=64');
  await waitForGame(page);
  await page.getByTestId('edge-scroll').uncheck();
  await page.keyboard.press('r');
  const start = await findVisibleLandRun(page, 5);
  const at = (dx: number) =>
    page.evaluate(
      ([x, y]) => window.__cityBuilder!.tileToViewport(x!, y!),
      [start.x + dx, start.y],
    );
  const a = await at(0);
  const b = await at(4);
  await page.mouse.move(a.px, a.py);
  await page.mouse.down();
  await page.mouse.move(b.px, b.py, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.roadCount())).toBe(5);

  await page.keyboard.press('b');
  const c = await at(1);
  const d = await at(2);
  await page.mouse.move(c.px, c.py);
  await page.mouse.down();
  await page.mouse.move(d.px, d.py, { steps: 3 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.roadCount())).toBe(3);
});

test('the view options panel closes, reopens and remembers', async ({ page }) => {
  await page.goto('./?seed=12345&size=64');
  await waitForGame(page);
  await expect(page.getByTestId('view-options')).toBeVisible();
  await page.getByTestId('view-options-close').click();
  await expect(page.getByTestId('view-options')).toBeHidden();
  await expect(page.getByTestId('pan-down')).toBeHidden();
  // Closed stays closed after a reload.
  await page.reload();
  await waitForGame(page);
  await expect(page.getByTestId('view-options')).toBeHidden();
  await page.getByTestId('view-options-open').click();
  await expect(page.getByTestId('view-options')).toBeVisible();
  await expect(page.getByTestId('view-options-open')).toBeHidden();
});
