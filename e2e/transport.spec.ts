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

/** The tile's point on screen, checked to be on the map rather than under a panel. */
async function onMap(page: Page, x: number, y: number): Promise<{ px: number; py: number }> {
  const p = await viewport(page, x, y);
  const target = await page.evaluate(
    ([px, py]) => document.elementFromPoint(px!, py!)?.getAttribute('data-testid'),
    [p.px, p.py],
  );
  expect(target, `tile ${x}, ${y} is on the map, not under a panel`).toBe('world-canvas');
  return p;
}

/** Centres the view on a tile and waits for it to settle. */
async function centre(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(([tx, ty]) => window.__cityBuilder!.centreOn(tx!, ty!), [x, y]);
  let last = '';
  await expect
    .poll(async () => {
      const now = JSON.stringify(await viewport(page, x, y));
      const settled = now === last;
      last = now;
      return settled;
    })
    .toBe(true);
}

async function clickTile(page: Page, x: number, y: number): Promise<void> {
  const { px, py } = await onMap(page, x, y);
  await page.mouse.click(px, py);
}

/** Presses at one tile and moves to another; `release` finishes the drag. */
async function drag(
  page: Page,
  from: [number, number],
  to: [number, number],
  release = true,
): Promise<void> {
  const a = await onMap(page, ...from);
  const b = await onMap(page, ...to);
  await page.mouse.move(a.px, a.py);
  await page.mouse.down();
  await page.mouse.move(b.px, b.py, { steps: 8 });
  if (release) await page.mouse.up();
}

const count = (page: Page, layer: 'rail' | 'motorway' | 'junction' | 'bridge', value: number) =>
  page.evaluate(
    ([l, v]) => window.__cityBuilder!.countTiles(l as never, v as number),
    [layer, value],
  );

const layer = (page: Page, name: string, x: number, y: number) =>
  page.evaluate(
    ([l, tx, ty]) => window.__cityBuilder!.layerAt(l as never, tx as number, ty as number),
    [name, x, y],
  );

// Seed 459, 64x64: a strait three tiles wide at x = 47 to 49 on row 39, four wide on row 41, and
// open land west of it.
test('rail, stations, motorways, junctions and bridges are built from the palette', async ({
  page,
}) => {
  // A long walk through the palette: on CI's software-drawn map it takes minutes.
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?seed=459&size=64');
  await waitForGame(page);
  await page.getByTestId('edge-scroll').uncheck();
  // Zoom out a step and pan so the strait and the land west of it are in view, with the view
  // options closed so they cover none of it beside the docked tool menu.
  await page.keyboard.press('-');
  await page.getByTestId('pan-down').click();
  await page.getByTestId('view-options-close').click();
  let last = '';
  await expect
    .poll(async () => {
      const now = JSON.stringify(await viewport(page, 56, 39));
      const settled = now === last;
      last = now;
      return settled;
    })
    .toBe(true);

  // The airport is locked until the city is big enough, and says why.
  await expect(page.getByTestId('lock-airport')).toHaveText('Unlocks at 5,000 residents');

  // A road across the strait builds a beam bridge (the default road Bridge type).
  await pickTool(page, 'road');
  await expect(page.getByTestId('bridge-picker')).toBeVisible();
  await expect(page.getByTestId('bridge-beam')).toBeChecked();
  await drag(page, [40, 39], [56, 39]);
  await expect.poll(() => count(page, 'bridge', 1)).toBe(3);
  expect(await layer(page, 'road', 48, 39)).toBe(1);

  // Four tiles is too long for a beam bridge: the preview says why, and nothing is built.
  await drag(page, [42, 41], [54, 41], false);
  await expect(page.getByTestId('tool-hint')).toHaveText(
    'Beam bridge: span 4 is longer than its 3-tile limit',
  );
  await expect(page.getByTestId('tool-cost')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await layer(page, 'road', 44, 41)).toBe(0);
  // An arch bridge spans it.
  await page.getByTestId('bridge-arch').check();
  await drag(page, [42, 41], [54, 41]);
  await expect.poll(() => count(page, 'bridge', 2)).toBe(4);

  // Rail across the road makes a Level crossing.
  await page.keyboard.press('j');
  await expect(page.getByTestId('tool-rail')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('level-crossings')).toBeChecked();
  await drag(page, [42, 34], [42, 38]);
  await drag(page, [42, 38], [42, 40]);
  await expect.poll(() => layer(page, 'rail', 42, 39)).toBe(1);
  expect(await layer(page, 'road', 42, 39)).toBe(1);
  expect(await layer(page, 'bridge', 42, 39)).toBe(0);

  // A Station on the straight track beside the road.
  await page.keyboard.press('Shift+J');
  await expect(page.getByTestId('tool-station')).toHaveAttribute('aria-pressed', 'true');
  await clickTile(page, 42, 38);
  await expect.poll(() => layer(page, 'building', 42, 38)).toBe(22);

  // A motorway, two tiles wide, in the north: bring it down from under the top bar.
  await centre(page, 41, 28);
  await page.keyboard.press('Shift+M');
  await expect(page.getByTestId('tool-motorway')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('bridge-concreteViaduct')).toBeChecked();
  // On the flat land east of the ridge: motorways need level ground.
  await drag(page, [36, 22], [47, 22]);
  await expect.poll(() => count(page, 'motorway', 1)).toBe(24);

  // It cannot meet the railway at the same level: the preview explains.
  await drag(page, [42, 35], [36, 35], false);
  await expect(page.getByTestId('tool-hint')).toHaveText(
    'Motorways cannot cross a railway at the same level: a flyover needs land at both ends',
  );
  await page.keyboard.press('Escape');
  await page.mouse.up();

  // A Junction where a road meets the motorway.
  await pickTool(page, 'road');
  await drag(page, [41, 18], [41, 21]);
  await page.keyboard.press('Shift+N');
  await clickTile(page, 41, 21);
  await expect.poll(() => count(page, 'junction', 1)).toBe(1);

  // The query tool names what is on a tile.
  await page.keyboard.press('i');
  await clickTile(page, 48, 39);
  await expect(page.getByTestId('query-panel').getByRole('heading', { level: 2 })).toHaveText(
    'Beam bridge',
  );
  await clickTile(page, 42, 39);
  await expect(page.getByTestId('query-panel').getByRole('heading', { level: 2 })).toHaveText(
    'Level crossing',
  );
  await clickTile(page, 42, 38);
  await expect(page.getByTestId('query-panel').getByRole('heading', { level: 2 })).toHaveText(
    'Station',
  );
  await page.getByTestId('query-close').click();

  // Bulldozing a bridge removes all of it, and undo brings it back.
  await pickTool(page, 'bulldoze');
  await clickTile(page, 48, 39);
  await expect.poll(() => count(page, 'bridge', 1)).toBe(0);
  await page.keyboard.press('Control+z');
  await expect.poll(() => count(page, 'bridge', 1)).toBe(3);

  expect(errors).toEqual([]);
});
