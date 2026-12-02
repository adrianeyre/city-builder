import { expect, test, type Page } from '@playwright/test';
import { AxeBuilder } from './axe';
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

/** Drags from tile `a` to tile `b` with the current tool. */
async function drag(page: Page, a: [number, number], b: [number, number]): Promise<void> {
  const from = await page.evaluate(([x, y]) => window.__cityBuilder!.tileToViewport(x!, y!), a);
  const to = await page.evaluate(([x, y]) => window.__cityBuilder!.tileToViewport(x!, y!), b);
  await page.mouse.move(from.px, from.py);
  await page.mouse.down();
  await page.mouse.move(to.px, to.py, { steps: 6 });
  await page.mouse.up();
}

async function hover(page: Page, x: number, y: number): Promise<void> {
  const at = await page.evaluate(
    ([tx, ty]) => window.__cityBuilder!.tileToViewport(tx!, ty!),
    [x, y],
  );
  await page.mouse.move(at.px, at.py);
}

const count = (page: Page, layer: 'waterPipe' | 'powerCable' | 'building', value: number) =>
  page.evaluate(([l, v]) => window.__cityBuilder!.countTiles(l, v), [layer, value] as const);

async function expectNoViolations(page: Page, include: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .include(include)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

// Seed 1665 has a flat lake shore at (24, 31) near the middle of a 64x64 map.
const AX = 25;
const AY = 31;

test('the tool menu shows one group at a time and says what each tool does', async ({ page }) => {
  const water = page.getByTestId('tool-menu-water');
  await expect(water).toBeHidden();
  await page.getByTestId('tool-group-water').click();
  await expect(water).toBeVisible();
  await expect(page.getByTestId('tool-group-water')).toHaveAttribute('aria-selected', 'true');
  await expect(water).toContainText('Water pipe');
  await expect(water).toContainText('beside water');
  await expectNoViolations(page, '.palette');
  await page.screenshot({ path: 'test-results/menu-water.png' });
  // Another group replaces it, keeping the tool in hand.
  await page.getByTestId('tool-group-power').click();
  await expect(water).toBeHidden();
  await expect(page.getByTestId('tool-menu-power')).toBeVisible();
  await expect(page.getByTestId('tool-query')).toHaveAttribute('aria-pressed', 'true');
  // Picking a tool keeps the list shown, and the rail shows the group in hand.
  await pickTool(page, 'powerPlant');
  await expect(page.getByTestId('tool-menu-power')).toBeVisible();
  await expect(page.getByTestId('tool-group-power').locator('img[data-icon]')).toHaveAttribute(
    'data-icon',
    'powerPlant',
  );
  await expect(page.getByTestId('tool-status')).toContainText('Coal power station');
});

test('a click that builds nothing says why and how to fix it', async ({ page }) => {
  await pickTool(page, 'waterPump');
  await hover(page, AX + 4, AY + 2);
  await expect(page.getByTestId('tool-hint')).toHaveText('Water pumps must be next to water');
  await expect(page.getByTestId('tool-tip')).toContainText('river, lake or sea');
  await expect(page.getByTestId('cursor-hint')).toContainText('Water pumps must be next to water');
  await drag(page, [AX + 4, AY + 2], [AX + 4, AY + 2]);
  const problem = page.getByTestId('build-problem');
  await expect(problem).toHaveCount(1);
  await expect(problem).toContainText("Can't build a water pump here");
  await expect(problem).toContainText('river, lake or sea');
  await page.screenshot({ path: 'test-results/build-problem.png' });
  await expectNoViolations(page, '[data-testid="build-problems"]');
  expect(await count(page, 'building', 11)).toBe(0);

  // Stations explain where they go too.
  await pickTool(page, 'station');
  await drag(page, [AX + 4, AY + 2], [AX + 4, AY + 2]);
  await expect(problem.filter({ hasText: "Can't build a station here" })).toContainText(
    'Lay rail first',
  );
  await problem
    .first()
    .getByRole('button', { name: /Dismiss/ })
    .click();
  await expect(problem).toHaveCount(1);
});

test('underground pipes and cables serve a town, and Show me points at what lost power', async ({
  page,
}) => {
  test.setTimeout(120_000 * CI_SLOWDOWN);
  // A pipe from the shore to the town's road, with the pump on it: no road reaches the pump.
  await pickTool(page, 'waterPipe');
  await expect(page.getByTestId('underground-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.undergroundShown())).toBe(true);
  await drag(page, [AX, AY], [AX + 8, AY]);
  await expect.poll(() => count(page, 'waterPipe', 1)).toBe(9);
  await pickTool(page, 'road');
  // Picking a surface tool leaves the underground view.
  await expect(page.getByTestId('underground-toggle')).toHaveAttribute('aria-pressed', 'false');
  await drag(page, [AX + 9, AY - 3], [AX + 9, AY + 3]);
  await pickTool(page, 'waterPump');
  await drag(page, [AX, AY], [AX, AY]);
  await expect.poll(() => count(page, 'building', 11)).toBe(1);
  // A plant fed to the zones by a buried cable, which the zones are painted over.
  await pickTool(page, 'powerPlant');
  await drag(page, [AX + 11, AY + 1], [AX + 11, AY + 1]);
  await expect.poll(() => count(page, 'building', 10)).toBe(4);
  await pickTool(page, 'powerCable');
  await drag(page, [AX + 10, AY + 1], [AX + 10, AY - 3]);
  await expect.poll(() => count(page, 'powerCable', 1)).toBe(5);
  await expect(page.getByTestId('cursor-hint')).toHaveCount(0);
  // The underground layer batches redraws, a quarter of a second apart.
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/underground.png' });
  await page.getByTestId('underground-toggle').click();
  await pickTool(page, 'residential');
  await drag(page, [AX + 10, AY - 3], [AX + 12, AY - 1]);
  await drag(page, [AX + 6, AY + 1], [AX + 8, AY + 3]);

  await page.getByTestId('speed-4x').click();
  await expect
    .poll(() => page.evaluate(() => window.__cityBuilder!.buildingCount()), {
      timeout: 45_000 * CI_SLOWDOWN,
    })
    .toBeGreaterThan(2);
  await page.getByTestId('speed-paused').click();

  // Losing the plant: the notification's Show me spotlights the Buildings without power.
  await pickTool(page, 'bulldoze');
  await drag(page, [AX + 11, AY + 1], [AX + 12, AY + 2]);
  await page.getByTestId('speed-4x').click();
  const note = page.getByTestId('notification').filter({ hasText: 'no power' });
  await expect(note).toBeVisible({ timeout: 30_000 * CI_SLOWDOWN });
  await page.getByTestId('speed-paused').click();
  await page.getByTestId('pan-left').click();
  await note.getByTestId('show-me').click();
  const spot = await page.evaluate(() => window.__cityBuilder!.spotlight());
  const tile = await page.evaluate(
    () => window.__cityBuilder!.state.notifications.find((n) => n.key === 'power')!.tile!,
  );
  expect(spot.shown).toContainEqual(tile);
  await expect(note).toHaveClass(/spotlit/);
  await page.screenshot({ path: 'test-results/show-me.png' });
});
