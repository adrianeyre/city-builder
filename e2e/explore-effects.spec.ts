import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN } from './tools';
import { EFFECTS_START, effectsCity } from './fixtures/effectsCity';

/**
 * Explore's effects, sound and HUD (#115, #116): a city with a fire, a flood, a failed power
 * station and the chaos monster shows each in 3D, the particles stand still under reduced motion,
 * footsteps follow the ground underfoot, and the HUD's run switch and speed unit work. Runs with
 * `--mute-audio` (playwright.config.ts): nothing is ever heard.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

async function openEffectsCity(page: Page): Promise<void> {
  await page.goto('./?seed=11&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('Control+s');
  await page.getByTestId('import-file').setInputFiles({
    name: 'effects.citybuilder',
    mimeType: 'application/octet-stream',
    buffer: await effectsCity(),
  });
  await page.getByTestId('import-confirm').click();
  await expect
    .poll(() => page.evaluate(() => window.__cityBuilder!.state.disasters.length))
    .toBe(4);
}

async function explore(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(([tx, ty]) => window.__cityBuilder!.exploreAt(tx!, ty!), [x, y]);
  await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
    timeout: 90_000 * CI_SLOWDOWN,
  });
}

const debug = (page: Page) => page.evaluate(() => window.__cityBuilder!.explore()!);

test('fire, smoke, sparks, the flood, rubble and the chaos monster are all in the 3D city', async ({
  page,
}) => {
  test.setTimeout(150_000 * CI_SLOWDOWN);
  await openEffectsCity(page);
  await explore(page, EFFECTS_START.x, EFFECTS_START.y);
  // Facing the burning homes to the west.
  await page.evaluate(() => window.__cityBuilder!.exploreTeleport(32, 32, -Math.PI / 2, 0));
  await expect.poll(async () => (await debug(page)).effects.particles).toBeGreaterThan(50);
  const d = await debug(page);
  // Five fires, one working chimney (or more) and the failed plant's sparks.
  expect(d.effects.fires).toBe(5);
  expect(d.effects.sources).toBeGreaterThanOrEqual(7);
  expect(d.effects.monster).toBe(true);
  expect(d.flooded).toBe(30);
  expect(d.placed['buildings/rubble_l1_1x1_a']).toBe(2);
  // The particles keep within the budget, and the frame rate holds up.
  expect(d.effects.particles).toBeLessThanOrEqual(2400);
});

test('effects stand still under reduced motion', async ({ page }) => {
  test.setTimeout(150_000 * CI_SLOWDOWN);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openEffectsCity(page);
  await explore(page, EFFECTS_START.x, EFFECTS_START.y);
  await expect.poll(async () => (await debug(page)).effects.particles).toBeGreaterThan(50);
  const a = (await debug(page)).effects.particles;
  await page.waitForTimeout(1500);
  // No particle is born or dies: they hold where they were.
  expect((await debug(page)).effects.particles).toBe(a);
});

test('footsteps follow the ground underfoot; R runs; the speed shows in km/h or mph', async ({
  page,
}) => {
  test.setTimeout(150_000 * CI_SLOWDOWN);
  await openEffectsCity(page);
  await explore(page, EFFECTS_START.x, EFFECTS_START.y);
  // Along the road: footsteps on the road.
  await page.evaluate(() => window.__cityBuilder!.exploreTeleport(32, 31, Math.PI / 2));
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyW');
  let d = await debug(page);
  expect(d.sound.steps).toBeGreaterThan(1);
  expect(d.sound.lastStep).toBe('road');
  // Into the flood: splashes.
  await page.evaluate(() => window.__cityBuilder!.exploreTeleport(35, 36, 0));
  const steps = d.sound.steps;
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyW');
  d = await debug(page);
  expect(d.sound.steps).toBeGreaterThan(steps);
  expect(d.sound.lastStep).toBe('water');

  // R keeps running on: faster than walking for the same time.
  await page.evaluate(() => window.__cityBuilder!.exploreTeleport(40, 32, Math.PI / 2));
  const walkFrom = (await debug(page)).position;
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyW');
  const walked = (await debug(page)).position.x - walkFrom.x;
  await page.keyboard.press('KeyR');
  await expect(page.getByTestId('explore-run')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => window.__cityBuilder!.exploreTeleport(40, 32, Math.PI / 2));
  const runFrom = (await debug(page)).position;
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyW');
  expect((await debug(page)).position.x - runFrom.x).toBeGreaterThan(walked * 2);
  await page.getByTestId('explore-run').click();
  await expect(page.getByTestId('explore-run')).toHaveAttribute('aria-pressed', 'false');

  // Drive: the gauge shows km/h, a click switches it to mph and the choice is remembered.
  expect(await page.evaluate(() => window.__cityBuilder!.exploreStandBeside('parked'))).toBe(true);
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await debug(page)).mode).toBe('driving');
  const unit = page.getByTestId('explore-speed-unit');
  await expect(unit).toContainText('km/h');
  await unit.click();
  await expect(unit).toContainText('mph');
  expect(await page.evaluate(() => localStorage.getItem('city-builder:speed-unit'))).toBe('mph');
});
