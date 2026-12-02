import { expect, test, type Locator, type Page } from '@playwright/test';
import { AxeBuilder } from './axe';
import { CI_SLOWDOWN, pickTool } from './tools';

// A returning player: the first-city guide was already finished.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
  await page.goto('./?seed=1665&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.getByTestId('edge-scroll').uncheck();
});

async function tileAt(page: Page, x: number, y: number): Promise<{ px: number; py: number }> {
  return page.evaluate(([tx, ty]) => window.__cityBuilder!.tileToViewport(tx!, ty!), [x, y]);
}

/** Clicks tile (x, y) with the current tool. */
async function clickTile(page: Page, x: number, y: number): Promise<void> {
  const at = await tileAt(page, x, y);
  await page.mouse.move(at.px, at.py);
  await page.mouse.down();
  await page.mouse.up();
}

/** Drags `locator` by `dx`, `dy` pixels, holding it by its middle. */
async function dragBy(page: Page, locator: Locator, dx: number, dy: number): Promise<void> {
  const box = (await locator.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

async function box(locator: Locator): Promise<{ x: number; y: number }> {
  const b = (await locator.boundingBox())!;
  return { x: Math.round(b.x), y: Math.round(b.y) };
}

const savedLayout = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('city-builder:layout') ?? 'null'));

// Seed 1665 has a flat lake shore at (24, 31) near the middle of a 64x64 map.
const AX = 25;
const AY = 31;

test('the view options can be dragged, and stay where they were left', async ({ page }) => {
  const options = page.getByTestId('view-options');
  const optionsBefore = await box(options);
  await dragBy(page, options.locator('[data-drag-grip]'), -200, -150);
  const optionsAfter = await box(options);
  expect(optionsBefore.x - optionsAfter.x).toBeGreaterThan(180);
  expect(optionsBefore.y - optionsAfter.y).toBeGreaterThan(130);
  expect((await savedLayout(page)).offsets.viewOptions).toBeDefined();

  await page.reload();
  await page.waitForFunction(() => window.__cityBuilder?.ready === true);
  expect(await box(options)).toEqual(optionsAfter);

  // The grip moves its panel from the keyboard too, and Home puts it back.
  const grip = options.locator('[data-drag-grip]');
  await grip.focus();
  await page.keyboard.press('ArrowDown');
  expect((await box(options)).y).toBe(optionsAfter.y + 16);
  await page.keyboard.press('Home');
  expect(await box(options)).toEqual(optionsBefore);

  // A panel never leaves the screen.
  await dragBy(page, grip, 5000, 5000);
  const viewport = page.viewportSize()!;
  const edge = (await options.boundingBox())!;
  expect(edge.x + edge.width).toBeLessThanOrEqual(viewport.width);
  expect(edge.y + edge.height).toBeLessThanOrEqual(viewport.height);

  // Settings puts every panel back.
  await page.getByTestId('open-settings').click();
  await page.getByTestId('reset-layout').click();
  await page.keyboard.press('Escape');
  expect(await box(options)).toEqual(optionsBefore);
});

test('the tool menu can be closed and reopened, and remembers it', async ({ page }) => {
  await page.getByTestId('tools-close').click();
  await expect(page.getByTestId('tool-palette')).toBeHidden();
  await expect(page.getByTestId('tools-open')).toBeVisible();
  expect((await savedLayout(page)).toolsOpen).toBe(false);
  await page.reload();
  await page.waitForFunction(() => window.__cityBuilder?.ready === true);
  await expect(page.getByTestId('tool-palette')).toBeHidden();
  await page.getByTestId('tools-open').click();
  await expect(page.getByTestId('tool-palette')).toBeVisible();
  expect((await savedLayout(page)).toolsOpen).toBe(true);
});

test('closed panels can still be dragged, and a press without a drag still opens them', async ({
  page,
}) => {
  // The view options, closed.
  await page.getByTestId('view-options-close').click();
  const view = page.getByTestId('view-options-open');
  await expect(view).toBeVisible();
  const viewBefore = await box(view);
  await dragBy(page, view, -300, -200);
  const viewAfter = await box(view);
  expect(viewBefore.x - viewAfter.x).toBeGreaterThan(280);
  expect(viewBefore.y - viewAfter.y).toBeGreaterThan(180);
  await expect(page.getByTestId('view-options')).toBeHidden();
  await view.click();
  await expect(page.getByTestId('view-options')).toBeVisible();
  // Out of the way again: dragged up into the map, it can lie over the tile clicked next.
  await page.getByTestId('view-options-close').click();

  // The information panel, closed.
  await pickTool(page, 'waterPump');
  await clickTile(page, AX + 4, AY + 2);
  await page.getByTestId('info-close').click();
  const info = page.getByTestId('info-open');
  await expect(info).toBeVisible();
  const infoBefore = await box(info);
  await dragBy(page, info, -200, -150);
  const infoAfter = await box(info);
  expect(infoBefore.x - infoAfter.x).toBeGreaterThan(180);
  expect(infoBefore.y - infoAfter.y).toBeGreaterThan(130);
  await expect(page.getByTestId('build-problems')).toBeHidden();
});

test('the City menu holds the panels as tabs, moved between without closing', async ({ page }) => {
  const funds = page.getByTestId('funds');
  await funds.click();
  const menu = page.getByTestId('city-menu');
  await expect(page.getByRole('dialog', { name: 'Budget' })).toBeVisible();
  await expect(menu.getByRole('tab', { name: 'Budget' })).toHaveAttribute('aria-selected', 'true');
  await expect(menu.getByRole('button', { name: 'Close the budget' })).toBeFocused();

  // A tab shows its section, and the dialog takes its name.
  await menu.getByRole('tab', { name: 'Advisors' }).click();
  await expect(page.getByRole('dialog', { name: 'Advisors' })).toBeVisible();
  await expect(page.getByTestId('budget-funds')).toBeHidden();

  // The arrow keys move along the tabs, wrapping round; Home and End go to the ends.
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('dialog', { name: 'Budget' })).toBeVisible();
  await expect(menu.getByRole('tab', { name: 'Budget' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('dialog', { name: 'City overview' })).toBeVisible();

  // It docks to the right edge, leaving the map in view beside it.
  const viewport = page.viewportSize()!;
  const sheet = (await menu.boundingBox())!;
  expect(Math.round(sheet.x + sheet.width)).toBe(viewport.width);
  expect(sheet.width).toBeLessThan(viewport.width * 0.75);

  // Esc closes it and gives focus back to what opened it.
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(funds).toBeFocused();
});

test('the information panel says why a water pump cannot go somewhere, and can be moved and closed', async ({
  page,
}) => {
  const info = page.getByTestId('build-problems');
  await expect(info).toBeHidden();
  await pickTool(page, 'waterPump');
  await clickTile(page, AX + 4, AY + 2);
  await expect(info).toBeVisible();
  const problem = info.getByTestId('build-problem');
  await expect(problem).toHaveCount(1);
  await expect(problem).toContainText("Can't build a water pump here");
  await expect(problem).toContainText('Water pumps must be next to water');
  await expect(problem).toContainText('river, lake or sea');
  await page.screenshot({ path: 'test-results/info-panel.png' });
  const results = await new AxeBuilder({ page })
    .include('[data-testid="build-problems"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  const before = await box(info);
  await dragBy(page, info.locator('h2'), 0, -200);
  expect(before.y - (await box(info)).y).toBeGreaterThan(180);

  // Closed, it leaves a button with the number of messages.
  await page.getByTestId('info-close').click();
  await expect(info).toBeHidden();
  await expect(page.getByTestId('info-open')).toContainText('1');
  expect((await savedLayout(page)).infoOpen).toBe(false);
  // It opens again by itself for the next problem, unless that is turned off.
  await clickTile(page, AX + 4, AY + 3);
  await expect(info).toBeVisible();
  await page.getByTestId('info-auto-open').uncheck();
  await page.getByTestId('info-close').click();
  await clickTile(page, AX + 5, AY + 3);
  await expect(page.getByTestId('info-open')).toBeVisible();
  await expect(info).toBeHidden();
  expect((await savedLayout(page)).infoAutoOpen).toBe(false);
});

const WATER = 1;
const GRASS = 0;

test('raising water fills it in as land, and lowering it digs it out again', async ({ page }) => {
  const terrain = (x: number, y: number) =>
    page.evaluate(([tx, ty]) => window.__cityBuilder!.terrainAt(tx!, ty!), [x, y]);
  // The nearest lake tile west of the shore at (24, 31).
  let lake = AX - 1;
  while ((await terrain(lake, AY)) !== WATER) lake -= 1;
  await pickTool(page, 'raiseLand');
  await clickTile(page, lake, AY);
  await expect.poll(() => terrain(lake, AY)).toBe(GRASS);
  await pickTool(page, 'lowerLand');
  await clickTile(page, lake, AY);
  await expect.poll(() => terrain(lake, AY)).toBe(WATER);
});

test('a dragged panel follows the pointer exactly at a larger interface size', async ({ page }) => {
  await page.evaluate(() =>
    localStorage.setItem('city-builder:settings', JSON.stringify({ uiScale: 150 })),
  );
  await page.reload();
  await page.waitForFunction(() => window.__cityBuilder?.ready === true);
  const options = page.getByTestId('view-options');
  const before = await box(options);
  await dragBy(page, options.locator('[data-drag-grip]'), -100, -60);
  const after = await box(options);
  expect(Math.abs(before.x - after.x - 100)).toBeLessThanOrEqual(2);
  expect(Math.abs(before.y - after.y - 60)).toBeLessThanOrEqual(2);
});

/** Drags panel `locator`'s resize corner by `dx`, `dy` pixels. */
async function resizeBy(page: Page, locator: Locator, dx: number, dy: number): Promise<void> {
  const grip = (await locator.locator('[data-resize-grip]').first().boundingBox())!;
  const x = grip.x + grip.width / 2;
  const y = grip.y + grip.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

async function size(locator: Locator): Promise<{ x: number; y: number; w: number; h: number }> {
  const b = (await locator.boundingBox())!;
  return {
    x: Math.round(b.x),
    y: Math.round(b.y),
    w: Math.round(b.width),
    h: Math.round(b.height),
  };
}

test('menus and panels resize by their bottom-right corner, and remember it', async ({ page }) => {
  // The tool list: its corner makes it wider, never taller (it is full height).
  const drawer = page.getByTestId('tool-drawer');
  const before = await size(drawer);
  await resizeBy(page, drawer, 120, -80);
  const after = await size(drawer);
  expect(after.w - before.w).toBeGreaterThan(100);
  expect(after.h).toBe(before.h);
  expect(after.x).toBe(before.x);
  expect((await savedLayout(page)).sizes['tools-drawer'].width).toBe(after.w);

  // The view options sit in the bottom-right corner, yet grow from their top-left too.
  const options = page.getByTestId('view-options');
  const optionsBefore = await size(options);
  await resizeBy(page, options, -200, -30);
  const optionsAfter = await size(options);
  expect(optionsBefore.w - optionsAfter.w).toBeGreaterThan(180);
  expect(optionsAfter.x).toBe(optionsBefore.x);
  expect(optionsAfter.y).toBe(optionsBefore.y);

  // Kept between visits.
  await page.reload();
  await page.waitForFunction(() => window.__cityBuilder?.ready === true);
  expect(await size(page.getByTestId('tool-drawer'))).toEqual(after);
  expect(await size(page.getByTestId('view-options'))).toEqual(optionsAfter);

  // From the keyboard: the arrow keys on the corner, and Home puts the natural size back.
  const grip = page.getByTestId('view-options').locator('[data-resize-grip]');
  await grip.focus();
  await page.keyboard.press('ArrowRight');
  expect((await size(options)).w).toBe(optionsAfter.w + 16);
  await page.keyboard.press('Home');
  expect((await size(options)).w).toBe(optionsBefore.w);

  // Settings puts every panel back at its natural size.
  await page.getByTestId('open-settings').click();
  await page.getByTestId('reset-layout').click();
  await page.keyboard.press('Escape');
  expect((await savedLayout(page)).sizes).toEqual({});
  expect((await size(page.getByTestId('tool-drawer'))).w).toBe(before.w);
});

test('the tool menu is docked full height on the left, with a group always shown beside it', async ({
  page,
}) => {
  const rail = page.getByTestId('tool-groups');
  const drawer = page.getByTestId('tool-drawer');
  // The game's area: the window above the site footer.
  const area = { height: Math.round((await page.locator('.hud').boundingBox())!.height) };

  // Both columns run the full height from the left edge; the HUD makes room for them.
  const railBox = await size(rail);
  const drawerBox = await size(drawer);
  expect(railBox).toMatchObject({ x: 0, y: 0, h: area.height });
  expect(drawerBox).toMatchObject({ x: railBox.w, y: 0, h: area.height });
  expect((await box(page.locator('header.topbar'))).x).toBeGreaterThanOrEqual(
    drawerBox.x + drawerBox.w,
  );
  // It cannot be dragged.
  await expect(page.getByTestId('tool-palette').locator('[data-drag-grip]')).toHaveCount(0);

  // A group's tools are always shown: the group of the tool in hand (Query) to start with.
  await expect(page.getByTestId('tool-menu-basics')).toBeVisible();
  await expect(rail.getByRole('tab', { name: 'Basics' })).toHaveAttribute('aria-selected', 'true');
  // A tab switches the list, and picking a tool keeps it open.
  await page.getByTestId('tool-group-parks').click();
  await expect(page.getByTestId('tool-menu-basics')).toBeHidden();
  const parks = page.getByTestId('tool-menu-parks');
  await expect(parks).toBeVisible();
  await page.getByTestId('tool-smallPark').click();
  await expect(parks).toBeVisible();
  // The arrow keys move along the tabs.
  await page.getByTestId('tool-group-parks').focus();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByTestId('tool-menu-leisure')).toBeVisible();
  // A tool key shows its group.
  await page.locator('canvas').first().hover();
  await page.keyboard.press('r');
  await expect(page.getByTestId('tool-menu-transport')).toBeVisible();

  const results = await new AxeBuilder({ page }).include('[data-testid="tool-palette"]').analyze();
  expect(results.violations).toEqual([]);
});

test('a click on the season shows the map in the next season, round all four', async ({ page }) => {
  const season = page.getByTestId('season');
  // The city opens on 1 June: summer.
  await expect(season).toHaveAttribute('data-season', 'summer');
  for (const next of ['autumn', 'winter', 'spring', 'summer']) {
    await season.click();
    await expect(season).toHaveAttribute('data-season', next);
    await expect(season).toContainText(next[0]!.toUpperCase() + next.slice(1));
  }
  // The clock was not touched.
  await expect(page.getByTestId('date')).toContainText('1 Jun, Year 1');
});

test('sound effects can be switched off in Settings, and stay off', async ({ page }) => {
  await page.getByTestId('open-settings').click();
  const effects = page.getByTestId('sound-effects');
  await expect(effects).toBeChecked();
  await effects.uncheck();
  await expect(page.getByTestId('volume-effects')).toBeDisabled();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('city-builder:volumes') ?? 'null'),
  );
  expect(saved.effectsOn).toBe(false);
  await page.reload();
  await page.waitForFunction(() => window.__cityBuilder?.ready === true);
  await page.getByTestId('open-settings').click();
  await expect(page.getByTestId('sound-effects')).not.toBeChecked();
});

test('the City menu opens on the Overview, with charts of the land the city needs', async ({
  page,
}) => {
  await page.getByTestId('open-overview').click();
  const menu = page.getByTestId('city-menu');
  await expect(page.getByRole('dialog', { name: 'City overview' })).toBeVisible();
  // The first tab.
  await expect(menu.getByRole('tab').first()).toHaveAccessibleName(/Overview/);
  await expect(menu.getByRole('tab', { name: 'Overview' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  for (const id of ['stats', 'demand', 'land', 'history', 'utilities', 'buildings', 'conditions'])
    await expect(page.getByTestId(`overview-${id}`)).toBeVisible();
  for (const zone of ['residential', 'commercial', 'industrial'])
    await expect(page.getByTestId(`overview-demand-${zone}`)).toBeVisible();
  await expect(page.getByTestId('overview-zoned')).toHaveText('0');

  // Zoned land shows up at once, even while paused.
  await page.keyboard.press('Escape');
  await pickTool(page, 'residential');
  const from = await tileAt(page, AX + 2, AY + 1);
  const to = await tileAt(page, AX + 4, AY + 2);
  await page.mouse.move(from.px, from.py);
  await page.mouse.down();
  await page.mouse.move(to.px, to.py, { steps: 6 });
  await page.mouse.up();
  await page.getByTestId('open-overview').click();
  await expect(page.getByTestId('overview-zoned')).toHaveText('6');
  await expect(page.getByTestId('overview-land-residential')).toContainText('0 / 6');
  expect(
    (await new AxeBuilder({ page }).include('[data-testid="city-menu"]').analyze()).violations,
  ).toEqual([]);
});

test('the hidden tool menu leaves its Tools button in the bottom-left corner', async ({ page }) => {
  await page.getByTestId('tools-close').click();
  const reopen = page.getByTestId('tools-open');
  await expect(reopen).toBeVisible();
  const b = (await reopen.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(b.x).toBeLessThan(40);
  expect(viewport.height - (b.y + b.height)).toBeLessThan(80);
});

test('every tool group name fits on one line, the shown one too', async ({ page }) => {
  await page.getByTestId('tool-group-landmarks').click();
  const label = page.getByTestId('tool-group-landmarks').locator('.short');
  const lineHeight = await label.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
  expect((await label.boundingBox())!.height).toBeLessThan(lineHeight * 1.5);
});
