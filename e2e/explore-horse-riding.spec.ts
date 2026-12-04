import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';
import { ATTRACTIONS, attractionsCity } from './fixtures/attractionsCity';

/**
 * Riding a horse at the racecourse: the one standing by the rail beside the stables can be got on
 * and ridden every way, and the gap in the course's outer rail lets the Explorer ride off the
 * course and out of the racecourse into the city. Screenshots go to the test output for review.
 */

const RACECOURSE = ATTRACTIONS.racecourse;
const M = 13;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

const debug = (page: Page) => page.evaluate(() => window.__cityBuilder!.explore()!);

async function openRacecourse(page: Page): Promise<void> {
  await page.goto('./?seed=11&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('Control+s');
  await page.getByTestId('import-file').setInputFiles({
    name: 'attractions.citybuilder',
    mimeType: 'application/octet-stream',
    buffer: await attractionsCity(),
  });
  await page.getByTestId('import-confirm').click();
  await expect
    .poll(() =>
      page.evaluate(
        ([x, y]) => window.__cityBuilder!.buildingAt(x!, y!),
        [RACECOURSE.x, RACECOURSE.y],
      ),
    )
    .toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await page.evaluate(
    ([x, y]) => window.__cityBuilder!.exploreAt(x!, y!),
    [RACECOURSE.x + 4, RACECOURSE.y - 1],
  );
  await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
    timeout: 120_000 * CI_SLOWDOWN,
  });
}

/** Puts the Explorer at a point in world metres (teleport takes tiles), facing `yaw`. */
async function teleportTo(page: Page, x: number, z: number, yaw: number): Promise<void> {
  await page.evaluate(
    ([tx, ty, a]) => window.__cityBuilder!.exploreTeleport(tx!, ty!, a!, -0.2),
    [x / M - 0.5, z / M - 0.5, yaw],
  );
}

/** How far the Explorer goes holding `keys` for `ms` milliseconds (metres). */
async function ride(page: Page, keys: string[], ms: number): Promise<number> {
  const from = (await debug(page)).position;
  for (const k of keys) await page.keyboard.down(k);
  await page.waitForTimeout(ms);
  for (const k of [...keys].reverse()) await page.keyboard.up(k);
  // Pulling up takes a stride or two.
  await page.waitForTimeout(600 * CI_SLOWDOWN);
  const to = (await debug(page)).position;
  return Math.hypot(to.x - from.x, to.z - from.z);
}

test('rides the racecourse horse every way and off the course through the rail gap', async ({
  page,
}, info) => {
  test.setTimeout(600_000 * CI_SLOWDOWN);
  await openRacecourse(page);

  // The horse standing by the rail beside the stables, closer to it than a rider can stand.
  await teleportTo(page, 72, 548, 0);
  expect(await page.evaluate(() => window.__cityBuilder!.exploreStandByAnimal('horse'))).toBe(true);
  await expect(page.getByTestId('explore-prompt')).toContainText(/ride the horse/, {
    timeout: 20_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page)).fauna.mounted, { timeout: 10_000 * CI_SLOWDOWN })
    .toBe('horse');
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath('mounted.png') });

  // It goes wherever it is steered: on, back, and to either side.
  for (const key of ['KeyW', 'KeyS', 'KeyA', 'KeyD'])
    expect(await ride(page, [key], 1500 * CI_SLOWDOWN), key).toBeGreaterThan(0.5);

  // The gap in the outer rail: from the middle of the course, straight out through it.
  const gap = (await debug(page)).fauna.races[0]?.gap;
  expect(gap).toBeTruthy();
  await teleportTo(page, gap!.x, gap!.z, gap!.out);
  await page.evaluate((g) => window.__cityBuilder!.exploreLook(g.out, -0.2, 7), gap!);
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath('rail-gap.png') });
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyW');
  // Out past the rail and the hedge, and on off the racecourse's ground into the city.
  const outside = (p: { x: number; z: number }) =>
    p.x < RACECOURSE.x * M ||
    p.x > (RACECOURSE.x + RACECOURSE.w) * M ||
    p.z < RACECOURSE.y * M ||
    p.z > (RACECOURSE.y + RACECOURSE.h) * M;
  await expect
    .poll(async () => outside((await debug(page)).position), {
      timeout: 60_000 * CI_SLOWDOWN,
      intervals: [500],
    })
    .toBe(true);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('Shift');
  const p = (await debug(page)).position;
  // Straight out through the gap, not round some other way.
  const along = (p.x - gap!.x) * Math.sin(gap!.out) + (p.z - gap!.z) * Math.cos(gap!.out);
  expect(along).toBeGreaterThan(8);
  expect((await debug(page)).fauna.mounted).toBe('horse');
  await page.screenshot({ path: info.outputPath('out-in-the-city.png') });
});
