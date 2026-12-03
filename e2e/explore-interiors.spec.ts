import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';
import { NIGHTCLUB, ROAD_Y, visitorsCity } from './fixtures/visitorsCity';

/**
 * Going inside Buildings in Explore: up against a Building's wall, E goes in. Inside is a room of
 * the Building's kind with people in it, seats, things to do, and the door back out. Screenshots
 * of a room of each kind go to the test output for review.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

const debug = (page: Page) => page.evaluate(() => window.__cityBuilder!.explore()!);
const prompt = (page: Page) => page.getByTestId('explore-prompt');

async function openCity(page: Page): Promise<void> {
  await page.goto('./?seed=11&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('Control+s');
  await page.getByTestId('import-file').setInputFiles({
    name: 'visitors.citybuilder',
    mimeType: 'application/octet-stream',
    buffer: await visitorsCity(),
  });
  await page.getByTestId('import-confirm').click();
  await expect
    .poll(() =>
      page.evaluate(
        ([x, y]) => window.__cityBuilder!.buildingAt(x!, y!),
        [NIGHTCLUB.x, NIGHTCLUB.y],
      ),
    )
    .toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await page.evaluate(
    ([x, y]) => window.__cityBuilder!.exploreAt(x!, y!),
    [NIGHTCLUB.x, NIGHTCLUB.y + 2],
  );
  await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
    timeout: 120_000 * CI_SLOWDOWN,
  });
}

/** Holds a move key for a moment (a step). */
async function step(page: Page, key: string): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(250);
  await page.keyboard.up(key);
}

/** Spot `kind` in the room: the Explorer stands at it and presses E. */
async function use(page: Page, kind: string): Promise<void> {
  expect(await page.evaluate((k) => window.__cityBuilder!.exploreToSpot(k), kind)).toBe(true);
  await page.waitForTimeout(400);
  await page.keyboard.press('KeyE');
}

test('walk into the Nightclub, dance, sit, chat and go back out', async ({ page }) => {
  test.setTimeout(300_000 * CI_SLOWDOWN);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openCity(page);

  // From the road in front, walk up to the club's wall (north, away from the camera).
  await page.evaluate(
    ([x, y]) => window.__cityBuilder!.exploreTeleport(x!, y!, Math.PI, -0.1),
    [NIGHTCLUB.x + 1.2, ROAD_Y - 0.3],
  );
  await page.keyboard.down('KeyW');
  await expect(prompt(page)).toContainText('go into the Nightclub', {
    timeout: 20_000 * CI_SLOWDOWN,
  });
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await debug(page)).inside?.name).toBe('Nightclub');
  const before = (await debug(page)).inside!;
  expect(before.kind).toBe('club');
  expect(before.people).toBeGreaterThan(6);
  expect(before.spots).toEqual(expect.arrayContaining(['dance', 'buy', 'sit', 'exit']));
  await expect
    .poll(async () => (await debug(page)).inside!.drawn, { timeout: 60_000 * CI_SLOWDOWN })
    .toBeGreaterThan(6);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/explore-inside-nightclub.png' });
  // The people inside are dancing.
  expect((await debug(page)).visitors.acts['dance'] ?? 0).toBeGreaterThan(0);

  // Dance on the dance floor; any move key stops.
  await use(page, 'dance');
  await expect.poll(async () => (await debug(page)).inside!.doing).toBe('dance');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/explore-inside-dancing.png' });
  await step(page, 'KeyS');
  await expect.poll(async () => (await debug(page)).inside!.doing).toBeNull();

  // Order at the bar: told what they get.
  await use(page, 'buy');
  await expect(prompt(page)).toContainText('lemonade');

  // Sit down, and stand up with E.
  await use(page, 'sit');
  await expect.poll(async () => (await debug(page)).inside!.doing).toBe('sit');
  await expect(prompt(page)).toContainText('stand up');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/explore-inside-sitting.png' });
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await debug(page)).inside!.doing).toBeNull();

  // Out of the door: back on the street.
  await use(page, 'exit');
  await expect.poll(async () => (await debug(page)).inside).toBeNull();
  const out = await debug(page);
  expect(out.position.z).toBeGreaterThan(NIGHTCLUB.y * 13);
  expect(out.position.z).toBeLessThan((ROAD_Y + 1) * 13);
});

/** One Building of each kind of room. */
const ROOMS = [
  'buildings/casino_l1_3x3_a',
  'buildings/bowlingalley_l1_2x2_a',
  'buildings/theatre_l1_3x2_a',
  'buildings/cinema_l1_2x2_a',
  'buildings/church_l1_2x2_a',
  'buildings/mosque_l1_3x3_a',
  'buildings/shop_l1_1x1_a',
  'buildings/offices_l1_3x3_a',
  'buildings/house_l1_1x1_a',
  'buildings/clinic_l1_2x2_a',
  'buildings/school_l1_3x3_a',
  'buildings/library_l1_2x2_a',
  'buildings/museum_l1_3x3_a',
  'buildings/aquarium_l1_3x3_a',
  'buildings/station_l1_1x1_x',
  'buildings/firestation_l1_2x2_a',
  'buildings/factory_l1_2x2_a',
  'buildings/sportscentre_l1_3x3_a',
  'buildings/castle_l1_4x4_a',
];

test('every kind of room has people, something to do and a way out', async ({ page }) => {
  test.setTimeout(600_000 * CI_SLOWDOWN);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openCity(page);
  for (const frame of ROOMS) {
    expect(await page.evaluate((f) => window.__cityBuilder!.exploreRoom(f), frame), frame).toBe(
      true,
    );
    const room = (await debug(page)).inside!;
    expect(room.people, frame).toBeGreaterThan(0);
    expect(room.spots.filter((s) => s !== 'exit').length, frame).toBeGreaterThan(0);
    await expect
      .poll(async () => (await debug(page)).inside!.drawn, { timeout: 60_000 * CI_SLOWDOWN })
      .toBeGreaterThan(0);
    // Look in from just inside the door.
    await page.waitForTimeout(1200);
    const name = frame.replace(/^buildings\//, '').split('_')[0];
    await page.screenshot({ path: `test-results/explore-room-${name}.png` });
    // Something to do there: whatever its first spot is (besides the door).
    const kind = room.spots.find((s) => s !== 'exit' && s !== 'sit') ?? 'sit';
    await use(page, kind);
    await expect(prompt(page)).not.toHaveText('');
    await step(page, 'KeyS');
  }
  // And out again.
  await use(page, 'exit');
  await expect.poll(async () => (await debug(page)).inside).toBeNull();
});
