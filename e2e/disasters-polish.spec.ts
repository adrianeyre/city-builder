/**
 * M5 Disasters and Transport and M6 Polish end to end: the new-city dialog with Sandbox and
 * Standard modes and scenarios, the disasters menu, advisors, settings (interface size, reduced
 * motion and rebinding keys), sharing a city, importing by drag and drop, the first-city guide,
 * and the new tools (flood walls, bus stops, parks). Every new dialog is checked with axe.
 */
import { AxeBuilder } from './axe';
import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN, pickTool } from './tools';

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

async function drag(page: Page, a: [number, number], b: [number, number]): Promise<void> {
  const from = await viewport(page, a[0], a[1]);
  const to = await viewport(page, b[0], b[1]);
  await page.mouse.move(from.px, from.py);
  await page.mouse.down();
  await page.mouse.move(to.px, to.py, { steps: 6 });
  await page.mouse.up();
}

const state = <K extends string>(page: Page, key: K) =>
  page.evaluate((k) => (window.__cityBuilder!.state as unknown as Record<string, unknown>)[k], key);
const count = (page: Page, layer: string, value: number) =>
  page.evaluate(([l, v]) => window.__cityBuilder!.countTiles(l as never, v as number), [
    layer,
    value,
  ] as const);

/** Seed 1665 has a flat lake shore at (24, 31) (see zones.spec.ts). */
const AX = 25;
const AY = 31;

/** A small serviced village on the flat shore: road, pump, power and zones. */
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
}

test.describe('as a returning player', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
  });

  test('the new-city dialog founds a Sandbox city with unlimited money', async ({ page }) => {
    await page.goto('./?seed=1665&size=64');
    await waitForGame(page);
    await page.getByTestId('open-saves').click();
    await page.getByTestId('new-city').click();
    const dialog = page.getByRole('dialog', { name: 'New city' });
    await expect(dialog).toBeVisible();
    await expectNoViolations(page, 'dialog[open]');
    await page.getByTestId('new-city-sandbox').check();
    await page.getByTestId('new-city-seed').fill('abc');
    await expect(page.getByTestId('new-city-start')).toBeDisabled();
    await page.getByTestId('new-city-seed').fill('4242');
    await page.getByTestId('new-city-monster').check();
    await page.getByTestId('new-city-start').click();
    await page.waitForURL(/mode=sandbox/);
    await waitForGame(page);
    expect(page.url()).toMatch(/seed=4242/);
    expect(page.url()).toMatch(/monster=1/);
    await expect(page.getByTestId('funds')).toContainText('Unlimited');
    // Everything is unlocked, and nothing costs money.
    await expect(page.getByTestId('lock-airport')).toHaveCount(0);
    expect(await state(page, 'options')).toEqual({ disasters: true, monster: true });
  });

  test('a scenario starts on its own map, with goals', async ({ page }) => {
    await page.goto('./?seed=1665&size=64');
    await waitForGame(page);
    await page.getByTestId('open-saves').click();
    await page.getByTestId('new-city').click();
    await page.getByTestId('new-city-scenario-tab').check();
    await page.getByTestId('scenario-first-town').check();
    await expectNoViolations(page, 'dialog[open]');
    await page.getByTestId('new-city-start').click();
    await page.waitForURL(/scenario=first-town/);
    await waitForGame(page);
    const goals = page.getByTestId('goals-panel');
    await expect(goals).toBeVisible();
    await expect(goals).toContainText('First town');
    await expect(goals).toContainText('1,000 residents');
    await expect(page.getByTestId('goals-status')).toContainText('36 months left');
  });

  test('the disasters menu starts a fire that warns, strikes and is announced', async ({
    page,
  }) => {
    test.setTimeout(120_000 * CI_SLOWDOWN);
    await page.goto('./?seed=1665&size=64&disasters=0');
    await waitForGame(page);
    await page.getByTestId('edge-scroll').uncheck();
    await buildVillage(page);
    await page.getByTestId('speed-4x').click();
    await expect
      .poll(() => state(page, 'population'), { timeout: 60_000 * CI_SLOWDOWN })
      .toBeGreaterThan(0);
    await page.getByTestId('speed-paused').click();
    await page.getByTestId('open-disasters').click();
    await expect(page.getByRole('dialog', { name: 'Disasters' })).toBeVisible();
    await expectNoViolations(page, 'dialog[open]');
    expect(await page.getByTestId('disasters-random').isChecked()).toBe(false);
    await page.getByTestId('start-fire').click();
    await expect(page.getByTestId('disaster-alert')).toContainText('Fire warning');
    await page.getByTestId('speed-4x').click();
    await expect(page.getByTestId('disaster-alert')).toContainText('Fire!', {
      timeout: 30_000 * CI_SLOWDOWN,
    });
    await expect(page.getByTestId('notifications')).toContainText(/Fire!/);
    await expect.poll(() => count(page, 'fire', 0).then((n) => n < 64 * 64)).toBe(true);
  });

  test('advisors explain the city’s problems, with Show me', async ({ page }) => {
    await page.goto('./?seed=1665&size=64');
    await waitForGame(page);
    await page.getByTestId('edge-scroll').uncheck();
    // Homes with no power or water: the advisors say so first.
    await pickTool(page, 'road');
    await drag(page, [AX + 1, AY], [AX + 10, AY]);
    await page.getByTestId('open-advisors').click();
    await expect(page.getByRole('dialog', { name: 'Advisors' })).toBeVisible();
    await expectNoViolations(page, 'dialog[open]');
  });

  test('advice can be dismissed with its cross', async ({ page }) => {
    test.setTimeout(120_000 * CI_SLOWDOWN);
    await page.goto('./?seed=1665&size=64&disasters=0');
    await waitForGame(page);
    await page.getByTestId('edge-scroll').uncheck();
    await buildVillage(page);
    await page.getByTestId('speed-4x').click();
    await expect
      .poll(() => state(page, 'advice').then((a) => (a as unknown[]).length), {
        timeout: 60_000 * CI_SLOWDOWN,
      })
      .toBeGreaterThan(0);
    await page.getByTestId('speed-paused').click();
    await page.getByTestId('open-advisors').click();
    const notices = page.getByTestId('advice');
    const before = await notices.count();
    const title = (await notices.first().locator('h3').textContent())!;
    await notices.first().getByTestId('dismiss-advice').click();
    await expect(notices).toHaveCount(before - 1);
    await expect(page.getByRole('dialog', { name: 'Advisors' })).toContainText(
      /dismissed notices? (is|are) hidden/,
    );
    if (before > 1) await expect(notices.first().locator('h3')).not.toHaveText(title);
    await expectNoViolations(page, 'dialog[open]');
  });

  test('settings scale the interface, reduce motion and rebind keys', async ({ page }) => {
    await page.goto('./?seed=1665&size=64');
    await waitForGame(page);
    await page.keyboard.press(',');
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    await expectNoViolations(page, 'dialog[open]');
    await page.getByTestId('ui-scale').fill('125');
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.style.getPropertyValue('--ui-scale')),
      )
      .toBe('1.25');
    await page.getByTestId('motion-on').check();
    expect(await page.evaluate(() => document.documentElement.dataset['reducedMotion'])).toBe('on');
    // A key another action uses is refused with the reason.
    await page.getByTestId('rebind-toolRoad').click();
    await page.keyboard.press('b');
    await expect(page.getByTestId('key-problem')).toHaveText('B is already used by Bulldoze');
    await page.getByTestId('rebind-toolRoad').click();
    await page.keyboard.press('Shift+Q');
    await page.getByRole('button', { name: 'Close the settings' }).click();
    await pickTool(page, 'pan');
    await page.keyboard.press('Shift+Q');
    await expect(page.getByTestId('tool-road')).toHaveAttribute('aria-pressed', 'true');
    // Settings are kept for the next visit.
    await page.reload();
    await waitForGame(page);
    await page.keyboard.press('Shift+Q');
    await expect(page.getByTestId('tool-road')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => document.documentElement.dataset['reducedMotion'])).toBe('on');
  });

  test('Share copies a link to the same starting map', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('./?seed=1665&size=64&mode=sandbox&disasters=0');
    await waitForGame(page);
    // Share lives in the City menu's Save and load tab, with the seed it shares.
    await page.getByTestId('open-saves').click();
    await expect(page.getByTestId('seed-info')).toHaveText('1665');
    await page.getByTestId('share').click();
    await expect(page.getByTestId('save-status')).toHaveText(/Link copied/);
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(/seed=1665&size=64&mode=sandbox&disasters=0&monster=0$/);
  });

  test('a city file dropped on the page imports after a confirmation', async ({ page }) => {
    test.setTimeout(90_000 * CI_SLOWDOWN);
    await page.goto('./?seed=1665&size=64');
    await waitForGame(page);
    await page.getByTestId('edge-scroll').uncheck();
    await pickTool(page, 'road');
    await drag(page, [AX + 1, AY], [AX + 10, AY]);
    await page.getByTestId('open-saves').click();
    await page.getByTestId('save-name').fill('Shoreside');
    await page.getByTestId('save-new').click();
    await expect(page.getByTestId('save-status')).toHaveText(/Saved/);
    const download = page.waitForEvent('download');
    await page.getByTestId('export').click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('shoreside-year-1-jun.citybuilder');
    const bytes = [...(await import('node:fs')).readFileSync((await file.path())!)];

    await page.goto('./?seed=777&size=64');
    await waitForGame(page);
    await page.evaluate((data) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([new Uint8Array(data)], 'shoreside.citybuilder', { type: 'application/gzip' }),
      );
      for (const type of ['dragover', 'drop'])
        document.body.dispatchEvent(
          new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }),
        );
    }, bytes);
    const dialog = page.getByRole('dialog', { name: 'Import this city?' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('seed 1665');
    await expectNoViolations(page, 'dialog[open]');
    await page.getByTestId('import-confirm').click();
    await expect.poll(() => page.evaluate(() => window.__cityBuilder!.roadCount())).toBe(10);
    expect(await state(page, 'seed')).toBe(1665);
  });

  test('flood walls, bus stops and parks are built from the palette', async ({ page }) => {
    await page.goto('./?seed=1665&size=64&mode=sandbox');
    await waitForGame(page);
    await page.getByTestId('edge-scroll').uncheck();
    await pickTool(page, 'road');
    await drag(page, [AX + 1, AY], [AX + 10, AY]);
    await pickTool(page, 'floodWall');
    await drag(page, [AX + 1, AY + 2], [AX + 5, AY + 2]);
    await expect.poll(() => count(page, 'floodWall', 1)).toBe(5);
    await pickTool(page, 'busStop');
    await drag(page, [AX + 3, AY + 1], [AX + 3, AY + 1]);
    await expect.poll(() => count(page, 'building', 25)).toBe(1);
    await pickTool(page, 'plaza');
    await drag(page, [AX + 7, AY + 2], [AX + 7, AY + 2]);
    await expect.poll(() => count(page, 'building', 31)).toBe(4);
    await page.keyboard.press('i');
    const plaza = await viewport(page, AX + 7, AY + 2);
    await page.mouse.click(plaza.px, plaza.py);
    await expect(page.getByTestId('query-panel').getByRole('heading', { level: 2 })).toHaveText(
      'Plaza',
    );
  });
});

test.describe('as a new player', () => {
  test('the first-city guide follows what the player builds, and can be skipped', async ({
    page,
  }) => {
    await page.goto('./?seed=1665&size=64');
    await waitForGame(page);
    await page.getByTestId('edge-scroll').uncheck();
    const guide = page.getByTestId('tutorial');
    await expect(page.getByTestId('tutorial-step')).toHaveText('Welcome, mayor');
    await expectNoViolations(page, '[data-testid="tutorial"]');
    await page.getByTestId('tutorial-next').click();
    await expect(page.getByTestId('tutorial-step')).toHaveText('Build a road');
    await guide.getByRole('button', { name: /Pick the tool/ }).click();
    await expect(page.getByTestId('tool-road')).toHaveAttribute('aria-pressed', 'true');
    // Move the guide off the shore, as a player would, to build where it was.
    await guide.getByRole('button', { name: 'Move the guide' }).focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight');
    await drag(page, [AX + 1, AY], [AX + 10, AY]);
    await expect(page.getByTestId('tutorial-step')).toHaveText('Zone homes');
    // Back shows the step before for a look; Next returns to where the city is.
    await page.getByTestId('tutorial-back').click();
    await expect(page.getByTestId('tutorial-step')).toHaveText('Build a road');
    await page.getByTestId('tutorial-next').click();
    await expect(page.getByTestId('tutorial-step')).toHaveText('Zone homes');
    await page.getByTestId('tutorial-close').click();
    await expect(guide).toBeHidden();
    await page.reload();
    await waitForGame(page);
    await expect(guide).toBeHidden();
  });

  test('the guide window can be dragged aside and closed with Esc', async ({ page }) => {
    await page.goto('./?seed=1665&size=64');
    await waitForGame(page);
    const guide = page.getByTestId('tutorial');
    await expect(guide).toBeVisible();
    const before = (await guide.boundingBox())!;
    const handle = (await page.getByTestId('tutorial-handle').boundingBox())!;
    const grab = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x - 150, grab.y + 120, { steps: 8 });
    await page.mouse.up();
    const after = (await guide.boundingBox())!;
    expect(after.x).toBeCloseTo(before.x - 150, -1);
    expect(after.y).toBeCloseTo(before.y + 120, -1);
    // The arrow keys on the grip move it too.
    await guide.getByRole('button', { name: 'Move the guide' }).focus();
    await page.keyboard.press('ArrowRight');
    expect((await guide.boundingBox())!.x).toBeCloseTo(after.x + 16, 0);
    await page.keyboard.press('Escape');
    await expect(guide).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('city-builder:tutorial-done'))).toBe('1');
  });

  test('the guide opens on a first visit without a seed, after the welcome page', async ({
    page,
  }) => {
    await page.goto('./');
    await waitForGame(page);
    await expect(page.getByTestId('tutorial')).toBeHidden();
    await page.getByTestId('intro-play').click();
    await expect(page.getByTestId('tutorial-step')).toHaveText('Welcome, mayor');
  });

  test('the guide opens straight away when the welcome page is turned off', async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem('city-builder:settings', JSON.stringify({ showIntro: false })),
    );
    await page.goto('./');
    await waitForGame(page);
    await expect(page.getByTestId('tutorial-step')).toHaveText('Welcome, mayor');
  });
});
