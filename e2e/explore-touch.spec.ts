import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';
import { EFFECTS_START, effectsCity } from './fixtures/effectsCity';

/**
 * Explore by touch (#117), on a phone-sized screen with touch emulation: the Explorer pin is shown
 * and dragged onto the map by finger, the twin-stick controls walk and look round, and the
 * buttons get in and out of a car, which the stick then drives. Every control is big enough to
 * tap and inside the screen.
 */

const { defaultBrowserType: _ignored, ...pixel } = devices['Pixel 7'];
test.use({ ...pixel });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

type Point = { x: number; y: number };

/** Touches by Chrome's DevTools protocol: one or more fingers, moved together. */
async function touch(
  cdp: CDPSession,
  type: 'touchStart' | 'touchMove' | 'touchEnd',
  points: Point[],
): Promise<void> {
  await cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: type === 'touchEnd' ? [] : points.map((p, id) => ({ x: p.x, y: p.y, id })),
  });
}

async function drag(cdp: CDPSession, from: Point, to: Point, steps = 10): Promise<void> {
  await touch(cdp, 'touchStart', [from]);
  for (let k = 1; k <= steps; k++)
    await touch(cdp, 'touchMove', [
      { x: from.x + ((to.x - from.x) * k) / steps, y: from.y + ((to.y - from.y) * k) / steps },
    ]);
}

const debug = (page: Page) => page.evaluate(() => window.__cityBuilder!.explore()!);

test('touch: drag the pin onto the map, walk, look round and switch the camera', async ({
  page,
}) => {
  test.setTimeout(180_000 * CI_SLOWDOWN);
  await page.goto('./?seed=1665&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  const cdp = await page.context().newCDPSession(page);
  // On a phone the tool menu covers the map: put it away first, as a player would.
  await page.getByTestId('tools-close').tap();
  // The map must hold still while the pin is dragged, as in the desktop test.
  await page.getByTestId('edge-scroll').uncheck();

  // The pin is there on a touch screen, big enough to drag with a finger.
  const pin = page.getByTestId('explorer-pin');
  await expect(pin).toBeVisible();
  const box = (await pin.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await page.evaluate(() => window.__cityBuilder!.centreOn(34, 27));
  const target = await page.evaluate(() => window.__cityBuilder!.tileToViewport(34, 27));
  await drag(
    cdp,
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    { x: target.px, y: target.py },
  );
  await expect
    .poll(() => page.evaluate(() => window.__cityBuilder!.state.pin?.tile ?? null))
    .toEqual({ x: 34, y: 27 });
  await touch(cdp, 'touchEnd', []);
  await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
    timeout: 90_000 * CI_SLOWDOWN,
  });

  // The touch controls show, every button inside the screen and at least 48 px.
  await expect(page.getByTestId('explore-touch')).toBeVisible();
  const view = page.viewportSize()!;
  for (const id of ['touch-use', 'touch-camera', 'touch-run']) {
    const b = (await page.getByTestId(id).boundingBox())!;
    expect(b.width, id).toBeGreaterThanOrEqual(48);
    expect(b.height, id).toBeGreaterThanOrEqual(48);
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.y + b.height).toBeLessThanOrEqual(view.height);
    expect(b.x + b.width).toBeLessThanOrEqual(view.width);
  }

  // The left stick walks.
  const move = (await page.getByTestId('touch-move').boundingBox())!;
  const before = (await debug(page)).position;
  const thumb = { x: move.x + move.width / 2, y: move.y + move.height - 120 };
  await drag(cdp, thumb, { x: thumb.x, y: thumb.y - 60 }, 4);
  await page.waitForTimeout(1200);
  await touch(cdp, 'touchEnd', []);
  const after = (await debug(page)).position;
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(1);

  // A drag on the right looks round.
  const look = (await page.getByTestId('touch-look').boundingBox())!;
  const yaw = (await debug(page)).yaw;
  const start = { x: look.x + look.width / 2, y: look.y + look.height / 2 };
  await drag(cdp, start, { x: start.x + 120, y: start.y });
  await touch(cdp, 'touchEnd', []);
  await expect.poll(async () => Math.abs((await debug(page)).yaw - yaw)).toBeGreaterThan(0.3);

  // The camera button switches to first person and back.
  await page.getByTestId('touch-camera').tap();
  await expect.poll(async () => (await debug(page)).camera).toBe('first');
  await page.getByTestId('touch-camera').tap();
  await expect.poll(async () => (await debug(page)).camera).toBe('third');
});

test('touch: get in a parked car, drive with the stick, brake and get out', async ({ page }) => {
  test.setTimeout(180_000 * CI_SLOWDOWN);
  // A built-up street with cars parked along it.
  await page.goto('./?seed=11&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('Control+s');
  await page.getByTestId('import-file').setInputFiles({
    name: 'city.citybuilder',
    mimeType: 'application/octet-stream',
    buffer: await effectsCity(),
  });
  await page.getByTestId('import-confirm').tap();
  await expect
    .poll(() => page.evaluate(() => window.__cityBuilder!.state.disasters.length))
    .toBe(4);
  await page.evaluate(
    ([x, y]) => window.__cityBuilder!.exploreAt(x!, y!),
    [EFFECTS_START.x, EFFECTS_START.y],
  );
  await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
    timeout: 90_000 * CI_SLOWDOWN,
  });
  const cdp = await page.context().newCDPSession(page);
  // The first touch switches the HUD to touch controls (a phone shows them from the start).
  await expect(page.getByTestId('explore-touch')).toBeVisible();
  const move = (await page.getByTestId('touch-move').boundingBox())!;
  const thumb = { x: move.x + move.width / 2, y: move.y + move.height - 120 };

  // Beside a parked car the main button gets in; the stick drives; the button gets out again.
  expect(await page.evaluate(() => window.__cityBuilder!.exploreStandBeside('parked'))).toBe(true);
  await expect(page.getByTestId('touch-use')).toBeEnabled();
  await expect(page.getByTestId('touch-use')).toContainText('Get in');
  await page.getByTestId('touch-use').tap();
  await expect.poll(async () => (await debug(page)).mode).toBe('driving');
  await expect(page.getByTestId('touch-handbrake')).toBeVisible();
  const parked = (await debug(page)).position;
  await drag(cdp, thumb, { x: thumb.x, y: thumb.y - 60 }, 4);
  await page.waitForTimeout(1500);
  await touch(cdp, 'touchEnd', []);
  const driven = (await debug(page)).position;
  expect(Math.hypot(driven.x - parked.x, driven.z - parked.z)).toBeGreaterThan(2);
  // Stop (hold the handbrake), then get out.
  await expect
    .poll(
      async () => {
        await page.getByTestId('touch-handbrake').tap();
        return /^\s*0\s*(km\/h|mph)/.test(
          (await page.getByTestId('explore-speed').textContent()) ?? '',
        );
      },
      { timeout: 15_000 * CI_SLOWDOWN },
    )
    .toBe(true);
  await page.getByTestId('touch-use').tap();
  await expect.poll(async () => (await debug(page)).mode).toBe('walking');
});
