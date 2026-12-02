import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';

/**
 * Vehicles and people at Buildings in Explore: a Police station's patrol cars are parked for the
 * player to take, a bicycle at a Building can be ridden, and people walk round the city's
 * Buildings. Uses a Planned city, which lays out police stations, clinics and parks.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

const debug = (page: Page) => page.evaluate(() => window.__cityBuilder!.explore()!);

async function plannedCity(page: Page): Promise<void> {
  await page.goto('./?seed=77&size=64&planned=1');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 60_000 * CI_SLOWDOWN,
  });
}

async function enterAt(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(([tx, ty]) => window.__cityBuilder!.exploreAt(tx!, ty!), [x, y]);
  await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
    timeout: 120_000 * CI_SLOWDOWN,
  });
}

/** The first tile of a Building of `kind` (BuildingKind) on the map. */
async function findBuilding(page: Page, kind: number): Promise<{ x: number; y: number }> {
  const at = await page.evaluate((k) => {
    const g = window.__cityBuilder!;
    for (let y = 0; y < g.mapSize.height; y++)
      for (let x = 0; x < g.mapSize.width; x++) if (g.buildingAt(x, y) === k) return { x, y };
    return null;
  }, kind);
  expect(at, `a Building of kind ${kind}`).not.toBeNull();
  return at!;
}

test('drives a police station patrol car and rides a bicycle from a Building', async ({ page }) => {
  test.setTimeout(300_000 * CI_SLOWDOWN);
  await plannedCity(page);
  const station = await findBuilding(page, 13); // BuildingKind.PoliceStation
  await enterAt(page, station.x + 1, station.y + 1);
  await expect
    .poll(async () => (await debug(page)).parked, { timeout: 30_000 * CI_SLOWDOWN })
    .toBeGreaterThan(2);

  // The patrol car in its bay: get in, drive off, get out.
  expect(
    await page.evaluate(() => window.__cityBuilder!.exploreStandBeside('parked', 'car-police')),
  ).toBe(true);
  await expect(page.getByTestId('explore-prompt')).toContainText('get in', {
    timeout: 20_000 * CI_SLOWDOWN,
  });
  await page.screenshot({ path: 'test-results/explore-police-station.png' });
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page)).mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('driving');
  // That car, or another police car parked beside it (the kerbs park police cars too).
  expect((await debug(page)).vehicle).toMatch(/^car-police/);
  const start = (await debug(page)).position;
  await page.keyboard.down('KeyW');
  await expect
    .poll(
      async () => {
        const p = (await debug(page)).position;
        return Math.hypot(p.x - start.x, p.z - start.z);
      },
      { timeout: 60_000 * CI_SLOWDOWN },
    )
    .toBeGreaterThan(1);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('Space');
  await page.waitForTimeout(2000);
  await page.keyboard.up('Space');
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page)).mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('walking');

  // A bicycle at the station's stands: the Explorer rides it.
  expect(
    await page.evaluate(() => window.__cityBuilder!.exploreStandBeside('parked', 'bicycle-')),
  ).toBe(true);
  await expect(page.getByTestId('explore-prompt')).toContainText('get in', {
    timeout: 20_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page)).mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('driving');
  expect((await debug(page)).vehicle).toMatch(/^bicycle-/);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'test-results/explore-bicycle.png' });
  await page.keyboard.up('KeyW');
});

test('people walk round the Buildings near the Explorer', async ({ page }) => {
  test.setTimeout(300_000 * CI_SLOWDOWN);
  await plannedCity(page);
  const station = await findBuilding(page, 13);
  await enterAt(page, station.x, station.y);
  const d = await debug(page);
  expect(d.crowd.movers).toBeGreaterThan(0);
  // Go to where the first of them is: they are drawn round the Explorer, and they move.
  const first = d.crowd.first!;
  // The hook takes tile coordinates (13 m tiles, the tile's centre at +0.5).
  await page.evaluate(
    ([x, z]) => window.__cityBuilder!.exploreTeleport(x!, z!, 0, -0.2),
    [first.x / 13 - 0.5 + 0.3, first.z / 13 - 0.5 + 0.3],
  );
  await expect
    .poll(async () => (await debug(page)).crowd.drawn, { timeout: 30_000 * CI_SLOWDOWN })
    .toBeGreaterThan(0);
  const a = (await debug(page)).crowd.first!;
  // Polled rather than read once after a wait: a software-drawn frame of this city can take
  // seconds, and nothing moves between frames.
  await expect
    .poll(
      async () => {
        const b = (await debug(page)).crowd.first!;
        return Math.hypot(b.x - a.x, b.z - a.z);
      },
      { timeout: 30_000 * CI_SLOWDOWN },
    )
    .toBeGreaterThan(0.5);
  await page.screenshot({ path: 'test-results/explore-crowd.png' });
});
