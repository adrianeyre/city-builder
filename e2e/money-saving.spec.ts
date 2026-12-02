/**
 * M3 Money and Saving and M4 Layers end to end: costs and the budget (#63, #64), notifications
 * (#65), saving, autosave and files (#66, #67, #68), heatmaps and their explanations (#72, #73)
 * and high-density zones (#74).
 */
import { readFileSync } from 'node:fs';
import { AxeBuilder } from './axe';
import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN, pickTool } from './tools';

// These tests play as a returning player: the first-city guide was already finished.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page, include?: string): Promise<void> {
  let builder = new AxeBuilder({ page }).withTags(WCAG_22_AA);
  if (include) builder = builder.include(include);
  const { violations } = await builder.analyze();
  expect(
    violations.map(
      (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
    ),
  ).toEqual([]);
}

async function waitForGame(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
}

async function viewport(page: Page, x: number, y: number): Promise<{ px: number; py: number }> {
  return page.evaluate(([tx, ty]) => window.__cityBuilder!.tileToViewport(tx!, ty!), [x, y]);
}

/** Drags from tile `a` to tile `b` with the current tool. */
async function drag(page: Page, a: [number, number], b: [number, number]): Promise<void> {
  const from = await viewport(page, a[0], a[1]);
  const to = await viewport(page, b[0], b[1]);
  await page.mouse.move(from.px, from.py);
  await page.mouse.down();
  await page.mouse.move(to.px, to.py, { steps: 6 });
  await page.mouse.up();
}

const funds = (page: Page) => page.evaluate(() => window.__cityBuilder!.state.funds);
const roads = (page: Page) => page.evaluate(() => window.__cityBuilder!.roadCount());

// Seed 1665 has a flat lake shore at (24, 31) near the middle of a 64x64 map (see zones.spec.ts).
const AX = 25;
const AY = 31;

/** The zones.spec village: a road, pump, power plant and line, and three zones. */
async function buildVillage(page: Page): Promise<void> {
  await pickTool(page, 'road');
  await drag(page, [AX + 1, AY], [AX + 10, AY]);
  await pickTool(page, 'waterPump');
  await drag(page, [AX, AY], [AX, AY]);
  await pickTool(page, 'powerPlant');
  await drag(page, [AX + 11, AY + 1], [AX + 11, AY + 1]);
  await pickTool(page, 'powerLine');
  await drag(page, [AX + 1, AY], [AX + 11, AY]);
  await pickTool(page, 'residential');
  await drag(page, [AX + 2, AY + 1], [AX + 6, AY + 3]);
  await page.keyboard.press('c');
  await drag(page, [AX + 7, AY + 1], [AX + 10, AY + 3]);
  await page.keyboard.press('x');
  await drag(page, [AX + 2, AY - 3], [AX + 8, AY - 1]);
  await expect.poll(() => roads(page)).toBe(10);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./?seed=1665&size=64');
  await waitForGame(page);
  await page.getByTestId('edge-scroll').uncheck();
});

test('building costs money, undo refunds it, and the budget sets the tax rate', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const start = await funds(page);
  await pickTool(page, 'road');
  const from = await viewport(page, AX + 1, AY);
  await page.mouse.move(from.px, from.py);
  await expect(page.getByTestId('tool-cost')).toHaveText(/Cost £10/);
  await drag(page, [AX + 1, AY], [AX + 10, AY]);
  await expect.poll(() => funds(page)).toBe(start - 100);
  await page.getByTestId('undo').click();
  await expect.poll(() => funds(page)).toBe(start);
  await page.getByTestId('redo').click();
  await expect.poll(() => funds(page)).toBe(start - 100);

  await page.getByTestId('funds').click();
  await expect(page.getByRole('dialog', { name: 'Budget' })).toBeVisible();
  await expect(page.getByTestId('projected-expenses')).toHaveText('£10');
  await expectNoViolations(page, 'dialog[open]');
  await page.getByTestId('tax-rate').fill('15');
  await expect(page.getByTestId('tax-rate-value')).toHaveText('15%');
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.state.taxRate)).toBe(15);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Budget' })).toBeHidden();
  expect(errors).toEqual([]);
});

test('heatmaps colour the map with a legend, and the query panel explains why', async ({
  page,
}) => {
  await page.getByTestId('heatmap').selectOption('landValue');
  await expect(page.getByTestId('heatmap-legend')).toContainText('Land value');
  expect(await page.evaluate(() => window.__cityBuilder!.heatmapShown())).toBe('landValue');
  await page.keyboard.press('Shift+H');
  await expect(page.getByTestId('heatmap-legend')).toContainText('Air pollution');
  await page.keyboard.press('i');
  const tile = await viewport(page, AX + 3, AY + 2);
  await page.mouse.click(tile.px, tile.py);
  await expect(page.getByTestId('why-pollution')).toHaveText(/^Air pollution \d+/);
  await expect(page.getByTestId('query-why').locator('li').first()).toHaveAttribute(
    'data-testid',
    'why-pollution',
  );
  await page.getByTestId('heatmap').selectOption('');
  await expect(page.getByTestId('heatmap-legend')).toBeHidden();
  expect(await page.evaluate(() => window.__cityBuilder!.heatmapShown())).toBeNull();
});

test('high-density zones are painted with their own tint and price', async ({ page }) => {
  await page.keyboard.press('Shift+Z');
  await expect(page.getByTestId('high-density')).toBeChecked();
  const at = await viewport(page, AX + 2, AY + 1);
  await page.mouse.move(at.px, at.py);
  await expect(page.getByTestId('tool-cost')).toHaveText(/Cost £10/);
  await drag(page, [AX + 2, AY + 1], [AX + 4, AY + 2]);
  await expect
    .poll(() => page.evaluate(() => window.__cityBuilder!.countTiles('density', 1)))
    .toBe(6);
  await page.keyboard.press('z');
  await expect(page.getByTestId('high-density')).not.toBeChecked();
});

test('a city saved to a slot loads back after a reload', async ({ page }) => {
  test.setTimeout(90_000 * CI_SLOWDOWN);
  await buildVillage(page);
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.getByRole('dialog', { name: 'Save and load' })).toBeVisible();
  await page.getByTestId('save-name').fill('Lakeside');
  await page.getByTestId('save-new').click();
  await expect(page.getByTestId('save-slot')).toHaveCount(1);
  await expectNoViolations(page, 'dialog[open]');
  await expect(page.getByTestId('save-status')).toHaveText(/Saved/);
  const saved = await funds(page);

  await page.reload();
  await waitForGame(page);
  expect(await roads(page)).toBe(0);
  await page.getByTestId('open-saves').click();
  await page.getByRole('button', { name: 'Load Lakeside' }).click();
  await expect.poll(() => roads(page)).toBe(10);
  expect(await funds(page)).toBe(saved);
  await expect(page.getByRole('dialog', { name: 'Save and load' })).toBeHidden();
});

test('an exported file imports into another city', async ({ page }) => {
  test.setTimeout(90_000 * CI_SLOWDOWN);
  await buildVillage(page);
  await page.getByTestId('open-saves').click();
  const download = page.waitForEvent('download');
  await page.getByTestId('export').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('city-1665-year-1-jun.citybuilder');
  const bytes = readFileSync((await file.path())!);
  expect([bytes[0], bytes[1]]).toEqual([0x1f, 0x8b]); // gzip

  await page.goto('./?seed=777&size=128');
  await waitForGame(page);
  await page.getByTestId('open-saves').click();
  await page.getByTestId('import-file').setInputFiles({
    name: 'city.citybuilder',
    mimeType: 'application/gzip',
    buffer: bytes,
  });
  // Importing replaces the running city, so it asks first.
  await expect(page.getByRole('dialog', { name: 'Import this city?' })).toBeVisible();
  await expectNoViolations(page, 'dialog[open]');
  await page.getByTestId('import-confirm').click();
  await expect.poll(() => roads(page)).toBe(10);
  expect(await page.evaluate(() => window.__cityBuilder!.state.seed)).toBe(1665);
  expect(await page.evaluate(() => window.__cityBuilder!.mapSize.width)).toBe(64);

  // A file that is not a city says why.
  await page.getByTestId('open-saves').click();
  await page.getByTestId('import-file').setInputFiles({
    name: 'notes.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"hello": 1}'),
  });
  await expect(page.getByTestId('save-error')).toHaveText('Not a City Builder save');
});

test('the city autosaves, and the game offers to continue it', async ({ page }) => {
  test.setTimeout(90_000 * CI_SLOWDOWN);
  await buildVillage(page);
  await page.getByTestId('speed-4x').click();
  await expect(page.getByTestId('save-status')).toHaveText(/Autosaved/, {
    timeout: 40_000 * CI_SLOWDOWN,
  });
  await page.getByTestId('speed-paused').click();

  await page.goto('./?size=64');
  await waitForGame(page);
  // The welcome page offers the autosaved city.
  await expect(page.getByTestId('intro')).toBeVisible();
  await page.getByTestId('intro-continue').click();
  await expect(page.getByTestId('intro')).toBeHidden();
  await expect.poll(() => roads(page)).toBe(10);
  expect(await page.evaluate(() => window.__cityBuilder!.state.seed)).toBe(1665);
});

test('a notification says what went wrong, and Show me jumps to it', async ({ page }) => {
  test.setTimeout(90_000 * CI_SLOWDOWN);
  await buildVillage(page);
  await page.getByTestId('speed-4x').click();
  await expect
    .poll(() => page.evaluate(() => window.__cityBuilder!.buildingCount()), {
      timeout: 30_000 * CI_SLOWDOWN,
    })
    .toBeGreaterThan(3);
  await page.getByTestId('speed-paused').click();
  // Losing the power plant leaves the Buildings unpowered.
  await pickTool(page, 'bulldoze');
  await drag(page, [AX + 11, AY + 1], [AX + 12, AY + 2]);
  await page.getByTestId('speed-4x').click();
  const note = page.getByTestId('notification').filter({ hasText: 'no power' });
  await expect(note).toBeVisible({ timeout: 30_000 * CI_SLOWDOWN });
  await page.getByTestId('speed-paused').click();
  const tile = await page.evaluate(
    () => window.__cityBuilder!.state.notifications.find((n) => n.key === 'power')!.tile!,
  );
  // Pan away, then jump back.
  await page.getByTestId('pan-left').click();
  await page.getByTestId('pan-left').click();
  await note.getByTestId('show-me').click();
  const centre = await viewport(page, tile.x, tile.y);
  const size = page.viewportSize()!;
  const canvas = await page.getByTestId('world-canvas').boundingBox();
  expect(Math.abs(centre.px - (canvas!.x + canvas!.width / 2))).toBeLessThan(80);
  expect(Math.abs(centre.py - (canvas!.y + canvas!.height / 2))).toBeLessThan(80);
  expect(size.width).toBeGreaterThan(0);
  await expectNoViolations(page, '[data-testid="notifications"]');
  await expectNoViolations(page, '[data-testid="heatmap-legend"], .topbar');
  await note.getByTestId('dismiss-notification').click();
  await expect(note).toBeHidden();
});
