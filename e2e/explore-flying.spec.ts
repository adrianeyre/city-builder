import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';
import { AIR_AMBULANCE, AIRPORT, airCity, HOSPITAL, POLICE_HQ } from './fixtures/airCity';

/**
 * Flying in Explore: the light aircraft at the airport taxis, takes off and climbs; the air
 * ambulance lifts off its pad, flies and lands, and the player gets out; an airliner at its stand
 * can be boarded. Screenshots go to the test output for review.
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
    name: 'air.citybuilder',
    mimeType: 'application/octet-stream',
    buffer: await airCity(),
  });
  await page.getByTestId('import-confirm').click();
  await expect
    .poll(() =>
      page.evaluate(
        ([x, y]) => window.__cityBuilder!.buildingAt(x!, y!),
        [AIRPORT.x + 1, AIRPORT.y + 1],
      ),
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

async function board(page: Page, model: string): Promise<void> {
  await expect
    .poll(
      () => page.evaluate((m) => window.__cityBuilder!.exploreStandBeside('parked', m), model),
      {
        timeout: 30_000 * CI_SLOWDOWN,
      },
    )
    .toBe(true);
  await expect(page.getByTestId('explore-prompt')).toContainText('get in', {
    timeout: 20_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page)).mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('flying');
  expect((await debug(page)).vehicle).toMatch(new RegExp(`^${model}`));
}

test('flies the light aircraft from the airport', async ({ page }, info) => {
  test.setTimeout(400_000 * CI_SLOWDOWN);
  await openCity(page);
  await enterAt(page, AIRPORT.x + 3, AIRPORT.y + 8);
  await board(page, 'aircraft-light');
  await page.screenshot({ path: info.outputPath('light-aircraft-boarded.png') });
  await expect(page.getByTestId('explore-throttle')).toBeVisible();
  // A card lists the keys that fly it.
  const keys = page.getByTestId('explore-flight-keys');
  await expect(keys).toHaveAttribute('data-aircraft', 'plane');
  await expect(keys).toContainText('Throttle up / down');

  // Full throttle, then the nose up once it is fast enough: it lifts off and climbs.
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => (await debug(page)).flight!.throttle, { timeout: 60_000 * CI_SLOWDOWN })
    .toBeGreaterThan(0.95);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('ArrowUp');
  await expect
    .poll(async () => (await debug(page)).flight!.airborne, { timeout: 180_000 * CI_SLOWDOWN })
    .toBe(true);
  await expect
    .poll(async () => (await debug(page)).flight!.altitude, { timeout: 120_000 * CI_SLOWDOWN })
    .toBeGreaterThan(15);
  await page.keyboard.up('ArrowUp');
  await expect(page.getByTestId('explore-airborne')).toHaveText('Flying');
  await page.screenshot({ path: info.outputPath('light-aircraft-flying.png') });
  // A bank turns it.
  const before = (await debug(page)).yaw;
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(3000);
  await page.keyboard.up('KeyD');
  expect((await debug(page)).yaw).not.toBeCloseTo(before, 1);
  await page.screenshot({ path: info.outputPath('light-aircraft-turning.png') });
});

test('flies the air ambulance off its pad, lands and gets out', async ({ page }, info) => {
  test.setTimeout(400_000 * CI_SLOWDOWN);
  await openCity(page);
  await enterAt(page, AIR_AMBULANCE.x, AIR_AMBULANCE.y + 2);
  await board(page, 'heli-air-ambulance');
  await expect(page.getByTestId('explore-flight-keys')).toHaveAttribute(
    'data-aircraft',
    'helicopter',
  );
  await expect(page.getByTestId('explore-flight-keys')).toContainText('Climb / descend');
  // The rotor runs up, then it climbs.
  await expect
    .poll(async () => (await debug(page)).flight!.rotor, { timeout: 60_000 * CI_SLOWDOWN })
    .toBeGreaterThan(0.95);
  await page.keyboard.down('ArrowUp');
  await expect
    .poll(async () => (await debug(page)).flight!.altitude, { timeout: 120_000 * CI_SLOWDOWN })
    .toBeGreaterThan(20);
  await page.keyboard.up('ArrowUp');
  await page.screenshot({ path: info.outputPath('helicopter-hovering.png') });
  const start = (await debug(page)).position;
  await page.keyboard.down('KeyW');
  await expect
    .poll(
      async () => {
        const p = (await debug(page)).position;
        return Math.hypot(p.x - start.x, p.z - start.z);
      },
      { timeout: 120_000 * CI_SLOWDOWN },
    )
    .toBeGreaterThan(30);
  await page.keyboard.up('KeyW');
  await page.screenshot({ path: info.outputPath('helicopter-flying.png') });
  // Down onto the grass, and out.
  await page.waitForTimeout(3000);
  await page.keyboard.down('ArrowDown');
  await expect
    .poll(async () => (await debug(page)).flight!.airborne, { timeout: 180_000 * CI_SLOWDOWN })
    .toBe(false);
  await page.keyboard.up('ArrowDown');
  await expect(page.getByTestId('explore-prompt')).toContainText('get out', {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page)).mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('walking');
  await page.screenshot({ path: info.outputPath('helicopter-landed.png') });
});

test('boards an airliner at its stand and the police helicopter on the hangar apron', async ({
  page,
}, info) => {
  test.setTimeout(300_000 * CI_SLOWDOWN);
  await openCity(page);
  await enterAt(page, AIRPORT.x + 2, AIRPORT.y + 3);
  await board(page, 'airliner-');
  await expect(page.getByTestId('explore-airborne')).toHaveText('On the ground');
  await page.screenshot({ path: info.outputPath('airliner-boarded.png') });
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page)).mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('walking');
  await board(page, 'heli-police');
  await page.screenshot({ path: info.outputPath('police-helicopter-boarded.png') });
});

/**
 * From the road beside a Building, walks towards it until the stairs to its rooftop helicopter are
 * offered, then goes up and gets in.
 */
async function boardOnRoof(page: Page, x: number, y: number, model: string): Promise<void> {
  // On the road north of the Building, facing it (+z is south on the map).
  await page.evaluate(([tx, ty]) => window.__cityBuilder!.exploreTeleport(tx!, ty!, 0), [x, y]);
  await page.keyboard.down('KeyW');
  await expect(page.getByTestId('explore-prompt')).toContainText('up to the helicopter', {
    timeout: 20_000 * CI_SLOWDOWN,
  });
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page)).mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('flying');
  const d = await debug(page);
  expect(d.vehicle).toMatch(new RegExp(`^${model}`));
  // Up on the roof, not on the ground under it.
  expect(d.position.y).toBeGreaterThan(15);
  expect(d.flight!.altitude).toBeLessThan(1);
}

test('flies the police helicopter off the headquarters roof, lands back and comes down', async ({
  page,
}, info) => {
  test.setTimeout(400_000 * CI_SLOWDOWN);
  await openCity(page);
  await enterAt(page, POLICE_HQ.x + 1, POLICE_HQ.y - 1);
  await boardOnRoof(page, POLICE_HQ.x + 1, POLICE_HQ.y - 1, 'heli-police');
  await page.screenshot({ path: info.outputPath('police-hq-helicopter-boarded.png') });
  const roof = (await debug(page)).position.y;
  // The rotor runs up, then it lifts off the roof.
  await expect
    .poll(async () => (await debug(page)).flight!.rotor, { timeout: 60_000 * CI_SLOWDOWN })
    .toBeGreaterThan(0.95);
  await page.keyboard.down('ArrowUp');
  await expect
    .poll(async () => (await debug(page)).flight!.altitude, { timeout: 120_000 * CI_SLOWDOWN })
    .toBeGreaterThan(10);
  await page.keyboard.up('ArrowUp');
  await page.screenshot({ path: info.outputPath('police-hq-helicopter-hovering.png') });
  // Straight back down onto the pad, and out: down the stairs to the ground beside it.
  await page.keyboard.down('ArrowDown');
  await expect
    .poll(async () => (await debug(page)).flight!.airborne, { timeout: 180_000 * CI_SLOWDOWN })
    .toBe(false);
  await page.keyboard.up('ArrowDown');
  expect((await debug(page)).position.y).toBeCloseTo(roof, 0);
  await expect(page.getByTestId('explore-prompt')).toContainText('get out', {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page)).mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('walking');
  expect((await debug(page)).position.y).toBeLessThan(2);
  await page.screenshot({ path: info.outputPath('police-hq-came-down.png') });
  // The helicopter waits on the roof: the stairs lead back up to it.
  await expect(page.getByTestId('explore-prompt')).toContainText('up to the helicopter', {
    timeout: 20_000 * CI_SLOWDOWN,
  });
});

test('boards the air ambulance on the hospital roof', async ({ page }, info) => {
  test.setTimeout(300_000 * CI_SLOWDOWN);
  await openCity(page);
  await enterAt(page, HOSPITAL.x + 1, HOSPITAL.y - 1);
  await boardOnRoof(page, HOSPITAL.x + 1, HOSPITAL.y - 1, 'heli-air-ambulance');
  await page.screenshot({ path: info.outputPath('hospital-helicopter-boarded.png') });
});

test('drives the airport’s fuel tanker, and the baggage tug with its carts, off the apron', async ({
  page,
}, info) => {
  test.setTimeout(300_000 * CI_SLOWDOWN);
  await openCity(page);
  // Both stand on the apron in front of the terminal (model metres / 13 m tiles).
  await enterAt(page, AIRPORT.x + 3, AIRPORT.y + 3);
  for (const model of ['truck-airport-fuel', 'tractor-airport-tug']) {
    await expect
      .poll(
        () => page.evaluate((m) => window.__cityBuilder!.exploreStandBeside('parked', m), model),
        { timeout: 30_000 * CI_SLOWDOWN },
      )
      .toBe(true);
    await expect(page.getByTestId('explore-prompt')).toContainText('get in', {
      timeout: 20_000 * CI_SLOWDOWN,
    });
    await page.keyboard.press('KeyE');
    await expect
      .poll(async () => (await debug(page)).mode, { timeout: 20_000 * CI_SLOWDOWN })
      .toBe('driving');
    expect((await debug(page)).vehicle).toMatch(new RegExp(`^${model}`));
    const start = (await debug(page)).position;
    // The tug brings its three baggage carts; the tanker tows nothing.
    const carts = (await debug(page)).towing;
    expect(carts).toHaveLength(model === 'tractor-airport-tug' ? 3 : 0);
    await page.keyboard.down('KeyW');
    await expect
      .poll(
        async () => {
          const p = (await debug(page)).position;
          return Math.hypot(p.x - start.x, p.z - start.z);
        },
        { timeout: 30_000 * CI_SLOWDOWN },
      )
      .toBeGreaterThan(4);
    await page.keyboard.up('KeyW');
    if (carts.length > 0) {
      // The carts came along behind it, still hitched (a cart's length apart).
      const now = await debug(page);
      expect(
        Math.hypot(now.towing[2]!.x - carts[2]!.x, now.towing[2]!.z - carts[2]!.z),
      ).toBeGreaterThan(3);
      let ahead: { x: number; z: number } = now.position;
      for (const c of now.towing) {
        expect(Math.hypot(c.x - ahead.x, c.z - ahead.z)).toBeLessThan(4);
        ahead = c;
      }
    }
    await page.screenshot({ path: info.outputPath(`${model}-driving.png`) });
    // Brake to a stop: a vehicle can only be left once it has (nearly) stopped.
    await page.keyboard.down('Space');
    await expect(page.locator('[data-testid="explore-speed"] .speed')).toHaveText('0', {
      timeout: 30_000 * CI_SLOWDOWN,
    });
    await page.keyboard.up('Space');
    await page.keyboard.press('KeyE');
    await expect
      .poll(async () => (await debug(page)).mode, { timeout: 20_000 * CI_SLOWDOWN })
      .toBe('walking');
  }
});
