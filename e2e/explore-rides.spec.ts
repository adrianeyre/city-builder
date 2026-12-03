import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';
import { AMPHITHEATRE, FUNFAIR, GARDEN, ridesCity, VELODROME, WHEEL } from './fixtures/ridesCity';

/**
 * Rides and ways in, in Explore: the observation wheel carries the Explorer up and round, and the
 * funfair's coaster, drop tower, carousel and helter-skelter take them for a ride; the velodrome
 * and the amphitheatre ruins can be walked into, and the Japanese garden's bridge walked over.
 * Screenshots go to the test output for review.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

const debug = (page: Page) => page.evaluate(() => window.__cityBuilder!.explore()!);

async function openCity(page: Page): Promise<void> {
  await page.goto('./?seed=11&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('Control+s');
  await page.getByTestId('import-file').setInputFiles({
    name: 'rides.citybuilder',
    mimeType: 'application/octet-stream',
    buffer: await ridesCity(),
  });
  await page.getByTestId('import-confirm').click();
  await expect
    .poll(() =>
      page.evaluate(([x, y]) => window.__cityBuilder!.buildingAt(x!, y!), [FUNFAIR.x, FUNFAIR.y]),
    )
    .toBeGreaterThan(0);
  await page.keyboard.press('Escape');
}

async function enterAt(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(([tx, ty]) => window.__cityBuilder!.exploreAt(tx!, ty!), [x, y]);
  await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
    timeout: 120_000 * CI_SLOWDOWN,
  });
}

/** Stands at a ride's boarding point, waits until it can be boarded, and gets on. */
async function board(page: Page, kind: string, prompt: RegExp): Promise<void> {
  expect(await page.evaluate((k) => window.__cityBuilder!.exploreStandAtRide(k), kind)).toBe(true);
  await expect(page.getByTestId('explore-prompt')).toContainText(prompt, {
    timeout: 60_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page)).ride?.kind, { timeout: 10_000 * CI_SLOWDOWN })
    .toBe(kind);
}

/**
 * Puts the Explorer at a point given in tiles from a Building's corner (a fraction of a tile is
 * fine) facing `yaw`, then runs forwards for `seconds`. Returns the highest they stood and where
 * they ended, in tiles from the corner.
 */
async function runFrom(
  page: Page,
  corner: { x: number; y: number },
  u: number,
  v: number,
  yaw: number,
  seconds: number,
): Promise<{ u: number; v: number; top: number }> {
  await page.evaluate(
    ([x, y, a]) => window.__cityBuilder!.exploreTeleport(x!, y!, a!, -0.25),
    [corner.x + u - 0.5, corner.y + v - 0.5, yaw],
  );
  // The highest point is kept in the page every frame: reads from here, a quarter of a second
  // apart on a slow runner, can fall either side of a bridge's crown.
  await page.evaluate(() => {
    const w = window as unknown as { __runTop: number; __running: boolean };
    w.__runTop = 0;
    w.__running = true;
    const frame = (): void => {
      const y = window.__cityBuilder?.explore()?.position.y ?? 0;
      w.__runTop = Math.max(w.__runTop, y);
      if (w.__running) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyW');
  // Paced as before (each read takes a moment), so each run goes as far as it did.
  for (let t = 0; t < seconds * 4; t++) {
    await page.waitForTimeout(250);
    await debug(page);
  }
  await page.keyboard.up('KeyW');
  await page.keyboard.up('Shift');
  const top = await page.evaluate(() => {
    const w = window as unknown as { __runTop: number; __running: boolean };
    w.__running = false;
    return w.__runTop;
  });
  const p = (await debug(page)).position;
  return { u: p.x / 13 - corner.x, v: p.z / 13 - corner.y, top };
}

test('rides the observation wheel up and round', async ({ page }, info) => {
  test.setTimeout(300_000 * CI_SLOWDOWN);
  await openCity(page);
  await enterAt(page, WHEEL.x + 2, WHEEL.y + 4);
  expect((await debug(page)).rides).toBeGreaterThanOrEqual(5);
  await board(page, 'wheel', /observation wheel/);
  const start = (await debug(page)).ride!.height;
  await page.keyboard.press('KeyV');
  // Headless rendering is slow, and Explore's clock runs slower with it: a few metres up will do.
  await expect
    .poll(async () => (await debug(page)).ride!.height - start, { timeout: 120_000 * CI_SLOWDOWN })
    .toBeGreaterThan(2);
  await page.screenshot({ path: info.outputPath('wheel-first-person.png') });
  await page.keyboard.press('KeyV');
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath('wheel-third-person.png') });
  // Not off until it comes back down.
  await page.keyboard.press('KeyE');
  expect((await debug(page)).mode).toBe('ride');
});

test('rides the funfair: coaster, drop tower, carousel and helter-skelter', async ({
  page,
}, info) => {
  // Not scaled: a try and its retry must fit in the 40-minute CI job, so a hang is reported.
  test.setTimeout(900_000);
  await openCity(page);
  await enterAt(page, FUNFAIR.x + 2, FUNFAIR.y + 4);

  // The helter-skelter: up the tower and down the slide, then off at the bottom.
  await board(page, 'slide', /helter-skelter/);
  // The highest point of the ride, not the height now: the whole ride is over in seconds, which
  // can pass between two reads of the debug state on a software-drawn runner.
  await expect
    .poll(async () => (await debug(page)).ridden?.top ?? 0, { timeout: 60_000 * CI_SLOWDOWN })
    .toBeGreaterThan(10);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: info.outputPath('helter-skelter.png') });
  await expect
    .poll(async () => (await debug(page)).mode, { timeout: 150_000 * CI_SLOWDOWN })
    .toBe('walking');

  // The carousel: on a horse, round, and off.
  await board(page, 'carousel', /carousel/);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: info.outputPath('carousel.png') });
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page)).mode, { timeout: 10_000 * CI_SLOWDOWN })
    .toBe('walking');

  // The drop tower: hauled up the mast.
  await board(page, 'drop', /drop tower/);
  await expect
    .poll(async () => (await debug(page)).ridden?.top ?? 0, { timeout: 200_000 * CI_SLOWDOWN })
    .toBeGreaterThan(20);
  await page.screenshot({ path: info.outputPath('drop-tower-top.png') });
  await expect
    .poll(async () => (await debug(page)).mode, { timeout: 150_000 * CI_SLOWDOWN })
    .toBe('walking');

  // The roller coaster: up the lift hill, round the track and back to the station.
  await board(page, 'coaster', /roller coaster/);
  await page.keyboard.press('KeyV');
  // Up the lift hill: the highest point reached, as for the other rides (a slow runner can read
  // the debug state either side of the top).
  await expect
    .poll(async () => (await debug(page)).ridden?.top ?? 0, { timeout: 200_000 * CI_SLOWDOWN })
    .toBeGreaterThan(18);
  expect((await debug(page)).ridden?.kind).toBe('coaster');
  await page.screenshot({ path: info.outputPath('coaster-lift-hill.png') });
  // Over the top and down (the full lap is the unit tests'). On a slow runner the rest of the lap
  // can pass between two reads, back to the station and off: that is down too.
  await expect
    .poll(
      async () => {
        const d = await debug(page);
        return d.mode !== 'ride' || (d.ride?.height ?? 0) < 10;
      },
      { timeout: 120_000 * CI_SLOWDOWN },
    )
    .toBe(true);
  await page.screenshot({ path: info.outputPath('coaster-running.png') });
});

test('walks into the velodrome and the amphitheatre ruins, and over the Japanese garden bridge', async ({
  page,
}, info) => {
  test.setTimeout(300_000 * CI_SLOWDOWN);
  await openCity(page);
  await enterAt(page, VELODROME.x + 2, VELODROME.y + 4);

  // From the road, north through the pavilion's passage, over the track to the infield.
  const vel = await runFrom(page, VELODROME, 2.5, 4.4, Math.PI, 7);
  await page.screenshot({ path: info.outputPath('velodrome-infield.png') });
  expect(vel.v).toBeLessThan(2.6);

  // Through the ruined front of the amphitheatre along its passage, into the arena.
  const d = [0.767, 0.641];
  const amph = await runFrom(
    page,
    AMPHITHEATRE,
    2 + d[0]! * 2.1,
    2 + d[1]! * 2.1,
    Math.atan2(-d[0]!, -d[1]!),
    5,
  );
  await page.screenshot({ path: info.outputPath('amphitheatre-arena.png') });
  expect(Math.hypot((amph.u - 2) / 0.78, (amph.v - 2) / 0.52)).toBeLessThan(1);

  // Over the drum bridge, from its west end to its east.
  const bridge = await runFrom(page, GARDEN, 1.35, 1.6, Math.PI / 2, 4);
  await page.screenshot({ path: info.outputPath('japanese-garden-bridge.png') });
  expect(bridge.top).toBeGreaterThan(2);
  expect(bridge.u).toBeGreaterThan(2.3);
});
