import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';
import { ATTRACTIONS, attractionsCity } from './fixtures/attractionsCity';
import { VENUES, venuesCity } from './fixtures/venuesCity';

/**
 * The ten attraction venues in Explore: their vehicles can be got into and driven (or flown) off
 * where they stand, the tank's gun fires, and the zip wire and miniature railway are ridden. At the
 * racecourse the motorhomes and horse van drive, and the water park's slides are gone down.
 * Screenshots go to the test output for review.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

const debug = (page: Page) => page.evaluate(() => window.__cityBuilder!.explore()!);

/** Loads `city` and opens Explore at tile (x, y). */
async function explore(page: Page, city: Buffer, x: number, y: number): Promise<void> {
  await page.goto('./?seed=11&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('Control+s');
  await page.getByTestId('import-file').setInputFiles({
    name: 'city.citybuilder',
    mimeType: 'application/octet-stream',
    buffer: city,
  });
  await page.getByTestId('import-confirm').click();
  await expect
    .poll(() => page.evaluate(([tx, ty]) => window.__cityBuilder!.buildingAt(tx!, ty!), [x, y]))
    .toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await page.evaluate(([tx, ty]) => window.__cityBuilder!.exploreAt(tx!, ty!), [x, y]);
  await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
    timeout: 180_000 * CI_SLOWDOWN,
  });
}

/**
 * Gets into the parked `model` nearest the Explorer, holds `key` for `ms` and returns how far it
 * went (metres) and how far it rose; then stops and gets out (on the ground).
 */
async function drive(
  page: Page,
  model: string,
  key = 'KeyW',
  ms = 2500,
): Promise<{ moved: number; rose: number }> {
  // Beside it, until E offers to get in (not to chat to a passer-by or mount something else).
  await expect
    .poll(
      async () => {
        await page.evaluate((m) => window.__cityBuilder!.exploreStandBeside('parked', m), model);
        await page.waitForTimeout(400);
        const prompt = page.getByTestId('explore-prompt');
        return (await prompt.count()) ? await prompt.innerText() : '';
      },
      { timeout: 20_000 * CI_SLOWDOWN, intervals: [500] },
    )
    .toMatch(/get in|board|fly|ride/i);
  // One press of E at a time, waiting to see it take effect (a second press would get out again).
  for (let tries = 0; tries < 4; tries++) {
    await page.keyboard.press('KeyE');
    const inside = await page
      .waitForFunction(
        (m) => window.__cityBuilder!.explore()!.vehicle?.startsWith(m) === true,
        model,
        { timeout: 5000 * CI_SLOWDOWN },
      )
      .then(() => true)
      .catch(() => false);
    if (inside) break;
  }
  expect((await debug(page)).vehicle ?? '').toMatch(new RegExp(`^${model}`));
  const from = (await debug(page)).position;
  await page.keyboard.down(key);
  await page.waitForTimeout(ms * CI_SLOWDOWN);
  await page.keyboard.up(key);
  const to = (await debug(page)).position;
  return { moved: Math.hypot(to.x - from.x, to.z - from.z), rose: to.y - from.y };
}

/**
 * Brakes to a stop and gets out: one press of E at a time, waiting to see it take effect (a second
 * press landing after the first would get straight back in).
 */
async function getOut(page: Page): Promise<void> {
  await page.keyboard.down('Space');
  await page.waitForTimeout(1500 * CI_SLOWDOWN);
  await page.keyboard.up('Space');
  for (let tries = 0; tries < 5; tries++) {
    await page.keyboard.press('KeyE');
    const out = await page
      .waitForFunction(() => window.__cityBuilder!.explore()!.mode === 'walking', undefined, {
        timeout: 4000 * CI_SLOWDOWN,
      })
      .then(() => true)
      .catch(() => false);
    if (out) return;
  }
  expect((await debug(page)).mode).toBe('walking');
}

test('drives a tank and fires its gun, and drives the other venues vehicles off', async ({
  page,
}, info) => {
  test.setTimeout(1_200_000 * CI_SLOWDOWN);
  const t = VENUES.tankMuseum;
  await explore(page, await venuesCity(), t.x + 2, t.y + 2);
  // Among the tanks, the place is named as the player knows it.
  await page.evaluate(() => window.__cityBuilder!.exploreStandBeside('parked', 'tank-'));
  await expect(page.getByTestId('explore-place')).toContainText('Tank museum', {
    timeout: 20_000 * CI_SLOWDOWN,
  });

  // Every one of the eight tanks drives.
  for (const tank of [
    'mark4',
    'renault',
    'sherman',
    'tiger',
    't34',
    'centurion',
    'challenger',
    'abrams',
  ]) {
    // A short way forward; if another tank or a visitor is in the way, backward instead.
    let { moved } = await drive(page, `tank-${tank}`, 'KeyW', 1500);
    if (moved < 1) {
      const from = (await debug(page)).position;
      await page.keyboard.down('KeyS');
      await page.waitForTimeout(1500 * CI_SLOWDOWN);
      await page.keyboard.up('KeyS');
      const to = (await debug(page)).position;
      moved = Math.hypot(to.x - from.x, to.z - from.z);
    }
    expect(moved, tank).toBeGreaterThan(1);
    if (tank === 'tiger') {
      // H fires the gun (not a horn): smoke at the muzzle, and the HUD says so.
      await expect(page.getByTestId('explore-horn')).toContainText('Fire');
      await page.keyboard.press('KeyH');
      await expect
        .poll(async () => (await debug(page)).effects.particles, { timeout: 5_000 * CI_SLOWDOWN })
        .toBeGreaterThan(0);
      await page.screenshot({ path: info.outputPath('tank-fires.png') });
    }
    await getOut(page);
  }

  // The dodgems, quads, monster trucks and the aerodrome's heritage car drive off where they stand.
  for (const [venue, model] of [
    [VENUES.dodgems, 'dodgem-car-red'],
    [VENUES.motocross, 'quad-bike-red'],
    [VENUES.monsterTruckArena, 'monster-truck-blue'],
    [VENUES.aerodrome, 'car-heritage'],
  ] as const) {
    // Parked vehicles are about only near the Explorer: go to the venue first.
    await page.evaluate(
      ([x, y]) => window.__cityBuilder!.exploreTeleport(x!, y!, 0, -0.2),
      [venue.x + venue.w / 2, venue.y + venue.h / 2],
    );
    await page.waitForTimeout(1500 * CI_SLOWDOWN);
    expect((await drive(page, model)).moved, model).toBeGreaterThan(1);
    await getOut(page);
  }
});

test('flies the rocket and a balloon, and rides a jet ski', async ({ page }, info) => {
  test.setTimeout(600_000 * CI_SLOWDOWN);
  const r = VENUES.rocketPad;
  await explore(page, await venuesCity(), r.x + 2, r.y + 2);

  for (const craft of ['rocket-', 'balloon-']) {
    const { rose } = await drive(page, craft, 'ArrowUp', 5000);
    expect(rose, craft).toBeGreaterThan(5);
    const card = page.getByRole('heading', {
      name: craft === 'rocket-' ? 'Flying the rocket' : 'Flying the balloon',
    });
    await expect(card).toBeVisible();
    await page.screenshot({ path: info.outputPath(`${craft}flying.png`) });
    // Back down to the ground, then out.
    await page.keyboard.down('ArrowDown');
    await expect
      .poll(async () => (await debug(page)).flight?.airborne, { timeout: 60_000 * CI_SLOWDOWN })
      .toBe(false);
    await page.keyboard.up('ArrowDown');
    await page.keyboard.press('KeyE');
    await expect
      .poll(async () => (await debug(page)).mode, { timeout: 10_000 * CI_SLOWDOWN })
      .toBe('walking');
  }

  // A jet ski rides out across the lake (afloat: it stays on the water).
  const { moved } = await drive(page, 'boat-jetski-red');
  expect(moved).toBeGreaterThan(5);
  expect((await debug(page)).position.y).toBeCloseTo(0.32, 1);
  await page.screenshot({ path: info.outputPath('jetski.png') });
});

test('rides the zip wire and the miniature railway', async ({ page }, info) => {
  test.setTimeout(600_000 * CI_SLOWDOWN);
  const z = VENUES.zipWire;
  await explore(page, await venuesCity(), z.x + 2, z.y + 1);

  for (const [kind, label] of [
    ['slide', /Wheee|zip wire/i],
    ['coaster', /miniature railway|train/i],
  ] as const) {
    expect(await page.evaluate((k) => window.__cityBuilder!.exploreStandAtRide(k), kind)).toBe(
      true,
    );
    await page.keyboard.press('KeyE');
    await expect
      .poll(async () => (await debug(page)).ride?.label ?? '', { timeout: 30_000 * CI_SLOWDOWN })
      .toMatch(label);
    await page.screenshot({ path: info.outputPath(`${kind}.png`) });
    // Each ride ends by itself: the zip wire at the landing, the train back at the station.
    await expect
      .poll(async () => (await debug(page)).mode, {
        timeout: 180_000 * CI_SLOWDOWN,
        intervals: [1000],
      })
      .toBe('walking');
  }
});

test('drives the racecourse motorhomes and horse van, and goes down a water slide', async ({
  page,
}, info) => {
  test.setTimeout(600_000 * CI_SLOWDOWN);
  const rc = ATTRACTIONS.racecourse;
  await explore(page, await attractionsCity(), rc.x + 4, rc.y + 3);

  for (const model of [
    'van-motorhome-racecourse',
    'motorhome-coachbuilt-gold',
    'truck-horsebox-racecourse',
  ]) {
    expect((await drive(page, model, 'KeyW', 3000)).moved, model).toBeGreaterThan(5);
    await page.screenshot({ path: info.outputPath(`${model}.png`) });
    await getOut(page);
  }

  // The water park's slides: climb the tower and slide down to the pool.
  const wp = ATTRACTIONS.waterPark;
  await page.evaluate(
    ([x, y]) => window.__cityBuilder!.exploreTeleport(x!, y!, 0, -0.2),
    [wp.x + 2, wp.y + 2],
  );
  expect(await page.evaluate(() => window.__cityBuilder!.exploreStandAtRide('slide'))).toBe(true);
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page)).ridden?.top ?? 0, { timeout: 30_000 * CI_SLOWDOWN })
    .toBeGreaterThan(8);
  await page.screenshot({ path: info.outputPath('water-slide.png') });
  await expect
    .poll(async () => (await debug(page)).mode, { timeout: 60_000 * CI_SLOWDOWN })
    .toBe('walking');
});
