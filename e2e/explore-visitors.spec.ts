import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';
import { BANDSTAND, CRICKET, NIGHTCLUB, visitorsCity } from './fixtures/visitorsCity';

/**
 * Visitors at Buildings in Explore: the people the art modelled standing about are alive. The
 * Nightclub's queue moves up, people dance and chat, and they chat back to the Explorer.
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
}

async function enterAt(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(([tx, ty]) => window.__cityBuilder!.exploreAt(tx!, ty!), [x, y]);
  await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
    timeout: 120_000 * CI_SLOWDOWN,
  });
}

test('the Nightclub queue moves up, and people dance and chat back', async ({ page }) => {
  test.setTimeout(300_000 * CI_SLOWDOWN);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openCity(page);
  await enterAt(page, NIGHTCLUB.x, NIGHTCLUB.y + 2);
  const start = await debug(page);
  expect(start.visitors.total).toBeGreaterThan(20);
  expect(start.visitors.queues).toBeGreaterThan(0);
  const front = start.visitors.queueFront!;
  // Stand on the pavement just past the queue's front, looking back along it.
  await page.evaluate(
    ([x, z]) => window.__cityBuilder!.exploreTeleport(x!, z!, -Math.PI / 2, -0.15),
    [front.x / 13 - 0.5 + 0.35, front.z / 13 - 0.5 + 0.12],
  );
  await expect
    .poll(async () => (await debug(page)).visitors.drawn, { timeout: 60_000 * CI_SLOWDOWN })
    .toBeGreaterThan(8);
  await page.screenshot({ path: 'test-results/explore-nightclub-queue.png' });
  // They are doing things: dancing at the club, and the queue steps up (someone walks).
  await expect
    .poll(async () => (await debug(page)).visitors.walking, { timeout: 60_000 * CI_SLOWDOWN })
    .toBeGreaterThan(0);
  await page.screenshot({ path: 'test-results/explore-nightclub-queue-moving.png' });
  const acts = (await debug(page)).visitors.acts;
  expect(acts['dance'] ?? 0).toBeGreaterThan(0);

  // Chat to whoever is nearest: they say something back.
  await expect(page.getByTestId('explore-prompt')).toContainText('chat', {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('KeyE');
  // What they said (it shows over the prompt for a few seconds of game time, which a slow runner
  // can pass before the prompt is read, so the answer itself is checked).
  await expect
    .poll(async () => (await debug(page)).visitors.said, { timeout: 15_000 * CI_SLOWDOWN })
    .toMatch(/\w/);
  await page.screenshot({ path: 'test-results/explore-nightclub-chat.png' });
});

test('people sit and play at the bandstand, and cheer at the cricket', async ({ page }) => {
  test.setTimeout(300_000 * CI_SLOWDOWN);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openCity(page);
  await enterAt(page, BANDSTAND.x + 1, BANDSTAND.y + 1);
  await page.evaluate(
    ([x, z]) => window.__cityBuilder!.exploreTeleport(x!, z!, Math.PI, -0.25),
    [BANDSTAND.x + 0.6, BANDSTAND.y + 0.9],
  );
  await expect
    .poll(async () => (await debug(page)).visitors.drawn, { timeout: 60_000 * CI_SLOWDOWN })
    .toBeGreaterThan(4);
  await expect
    .poll(async () => (await debug(page)).visitors.acts['play'] ?? 0, {
      timeout: 30_000 * CI_SLOWDOWN,
    })
    .toBeGreaterThan(0);
  await page.screenshot({ path: 'test-results/explore-bandstand.png' });

  await page.evaluate(
    ([x, z]) => window.__cityBuilder!.exploreTeleport(x!, z!, 0, -0.1),
    [CRICKET.x + 2.5, CRICKET.y + 0.3],
  );
  await expect
    .poll(async () => (await debug(page)).visitors.acts['cheer'] ?? 0, {
      timeout: 60_000 * CI_SLOWDOWN,
    })
    .toBeGreaterThan(0);
  await page.screenshot({ path: 'test-results/explore-cricket.png' });
});
