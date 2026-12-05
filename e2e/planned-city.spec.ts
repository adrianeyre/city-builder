/**
 * M8 Planned city end to end (ADR-0015): "Create City" on the Free city tab founds a city whose
 * roads, rail, zones, utilities and services are laid out from the Seed, and the share link says so.
 */
import { AxeBuilder } from './axe';
import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function waitForGame(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
}

async function count(page: Page, layer: string, value: number): Promise<number> {
  return page.evaluate(([l, v]) => window.__cityBuilder!.countTiles(l as never, v as number), [
    layer,
    value,
  ] as const);
}

test.describe('Create City', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
  });

  test('founds a laid-out Planned city from the New City panel', async ({ page }) => {
    await page.goto('./?seed=1665&size=64');
    await waitForGame(page);
    expect(await page.evaluate(() => window.__cityBuilder!.roadCount())).toBe(0);
    await page.getByTestId('open-saves').click();
    await page.getByTestId('new-city').click();
    const dialog = page.getByRole('dialog', { name: 'New city' });
    await expect(dialog).toBeVisible();
    const create = page.getByTestId('new-city-create');
    await expect(create).not.toBeChecked();
    await create.check();
    const { violations } = await new AxeBuilder({ page })
      .withTags(WCAG_22_AA)
      .include('dialog[open]')
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await page.getByTestId('new-city-seed').fill('77');
    await page.getByTestId('new-city-start').click();
    await page.waitForURL(/planned=1/);
    await waitForGame(page);
    expect(page.url()).toMatch(/seed=77/);
    // Roads, rail and every zone are on the map, with nothing yet grown on them.
    expect(await page.evaluate(() => window.__cityBuilder!.roadCount())).toBeGreaterThan(100);
    expect(await count(page, 'rail', 1)).toBeGreaterThan(10);
    for (const zone of [1, 2, 3]) expect(await count(page, 'zone', zone)).toBeGreaterThan(10);
    expect(await count(page, 'level', 1)).toBe(0);
    // Nothing to undo: the layout came with the map.
    await expect(page.getByTestId('undo')).toBeDisabled();
  });

  test('opens on a map that a left drag moves, and a click still inspects', async ({ page }) => {
    await page.goto('./?seed=77&size=64&planned=1');
    await waitForGame(page);
    // A city opens on the Query tool: a drag with it must look around the laid-out city.
    expect(await page.evaluate(() => window.__cityBuilder!.state.tool)).toBe('query');
    const centre = await page.evaluate(() => {
      const { width, height } = window.__cityBuilder!.mapSize;
      return { x: width >> 1, y: height >> 1 };
    });
    await page.evaluate(({ x, y }) => window.__cityBuilder!.centreOn(x, y), centre);
    const at = () =>
      page.evaluate(({ x, y }) => window.__cityBuilder!.tileToViewport(x, y), centre);
    const before = await at();
    await page.mouse.move(before.px, before.py);
    await page.mouse.down();
    await page.mouse.move(before.px + 120, before.py + 60, { steps: 6 });
    await page.mouse.up();
    const after = await at();
    expect(after.px - before.px).toBeCloseTo(120, 0);
    expect(after.py - before.py).toBeCloseTo(60, 0);
    // A drag is not a click: nothing was inspected.
    expect(await page.evaluate(() => window.__cityBuilder!.state.queried)).toBeNull();
    await page.mouse.click(after.px, after.py);
    await expect
      .poll(() => page.evaluate(() => window.__cityBuilder!.state.queried))
      .toEqual(centre);
  });

  test('is not offered for Scenarios', async ({ page }) => {
    await page.goto('./?seed=1665&size=64');
    await waitForGame(page);
    await page.getByTestId('open-saves').click();
    await page.getByTestId('new-city').click();
    await expect(page.getByTestId('new-city-create')).toBeVisible();
    await page.getByTestId('new-city-scenario-tab').check();
    await expect(page.getByTestId('new-city-create')).toHaveCount(0);
  });
});
